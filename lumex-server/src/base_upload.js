const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { randomBytes, createHash } = require('node:crypto');

const CHUNK = 4 * 1024 * 1024;
const MAX = 128 * 1024 * 1024;
const IDLE = 10 * 60 * 1000;
const TEMP = /^\.lumex-upload-[a-f0-9]{32}\.part$/;
const VERSION = /^\d{1,6}\.\d{1,6}\.\d{1,6}$/;

class UploadError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

class BaseUpload {
  constructor(builder, { idleMs = IDLE } = {}) {
    this.builder = builder;
    this.idleMs = idleMs;
    this.active = null;
  }

  _paths() {
    const dir = path.resolve(this.builder._builderDir());
    const apkDir = path.join(dir, 'apk');
    const configured = process.env.DT_APK_ORIG || 'auto';
    const match = /^LumeX-VPN-(\d+\.\d+\.\d+)\.apk$/.exec(path.basename(configured));
    if (configured !== 'auto' && !(match && path.dirname(configured) === apkDir)) {
      throw new UploadError(409, 'A base está fixada manualmente. Use a opção 14 para habilitar a seleção automática.');
    }
    return { apkDir, catalog: path.join(dir, 'patch', 'stable-bases.json'), floor: match?.[1] };
  }

  _catalog(file) {
    try {
      return Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')))
        .filter(([v]) => VERSION.test(v))
        .flatMap(([v, e]) => [
          [v, e, 'universal', ''],
          [v, e?.arm64, 'arm64', '-arm64'],
          [v, e?.arm64Compact, 'arm64', '-arm64-compact'],
        ])
        .filter(([, e]) => typeof e?.sha256 === 'string'
          && /^[a-f0-9]{64}$/.test(e.sha256) && (e.bytes == null || Number.isSafeInteger(e.bytes)));
    } catch {
      throw new UploadError(503, 'Catálogo de APK indisponível. Atualize o painel na opção 13 e confira a opção 14.');
    }
  }

  info() {
    try {
      const { apkDir, catalog } = this._paths();
      this._catalog(catalog);
      if (!this.builder.info().requirements.compiler ||
          !fs.lstatSync(apkDir).isDirectory()) throw new Error('APK dir unavailable');
      fs.accessSync(apkDir, fs.constants.W_OK);
      return { enabled: true, limit: MAX };
    } catch (err) {
      return { enabled: false, reason: err instanceof UploadError ? err.message
        : 'Prepare o compilador e a pasta de APK na opção 14 antes do primeiro envio.' };
    }
  }

  _discard(upload) {
    if (this.active !== upload) return;
    clearTimeout(upload.timer);
    try { fs.unlinkSync(upload.file); } catch (err) {
      if (err.code !== 'ENOENT') console.error('Falha ao limpar APK temporário:', err.code);
    }
    this.active = null;
  }

  _arm(upload) {
    clearTimeout(upload.timer);
    upload.timer = setTimeout(() => {
      if (!upload.busy) this._discard(upload);
    }, this.idleMs);
    upload.timer.unref();
  }

  start(owner, size) {
    if (!Number.isSafeInteger(size) || size < 1 || size > MAX) {
      throw new UploadError(413, 'Escolha um APK base de até 128 MiB.');
    }
    if (this.active) throw new UploadError(409, 'Já existe um envio em andamento.');
    const info = this.info();
    if (!info.enabled) throw new UploadError(409, info.reason);
    const { apkDir } = this._paths();
    // On the first new upload after a restart, remove only orphaned spool files.
    for (const name of fs.readdirSync(apkDir)) {
      if (!TEMP.test(name)) continue;
      const file = path.join(apkDir, name);
      const st = fs.lstatSync(file, { throwIfNoEntry: false });
      if (st?.isFile() && Date.now() - st.mtimeMs >= IDLE) fs.unlinkSync(file);
    }
    const id = randomBytes(16).toString('hex');
    const file = path.join(apkDir, `.lumex-upload-${id}.part`);
    fs.closeSync(fs.openSync(file, 'wx', 0o600));
    const upload = { id, owner, file, size, offset: 0, hash: createHash('sha256'), busy: false };
    this.active = upload;
    this._arm(upload);
    return { id, chunkSize: CHUNK };
  }

  _get(id, owner) {
    const upload = this.active;
    if (!upload || upload.id !== id || upload.owner !== owner) {
      throw new UploadError(404, 'Envio não encontrado ou expirado. Selecione o arquivo novamente.');
    }
    if (upload.busy) throw new UploadError(409, 'Aguarde o bloco anterior.');
    return upload;
  }

  cancel(id, owner) {
    this._discard(this._get(id, owner));
  }

  async _publish(upload) {
    const sha = upload.hash.digest('hex');
    const { apkDir, catalog, floor } = this._paths();
    const match = this._catalog(catalog).find(([, e]) =>
      e.sha256 === sha && (e.bytes == null || e.bytes === upload.size));
    if (!match) {
      throw new UploadError(422, 'SHA-256 não consta no catálogo. Envie o APK base oficial (não o APK assinado). Para bases novas, atualize na opção 13.');
    }
    const [version, , edition, suffix] = match;
    if (floor && version.localeCompare(floor, 'en', { numeric: true }) < 0) {
      throw new UploadError(409, 'A base é anterior à versão selecionada na opção 14.');
    }
    const name = `LumeX-VPN-${version}${suffix}.apk`;
    const destination = path.join(apkDir, name);
    let alreadyPresent = false;
    try {
      await fsp.link(upload.file, destination);
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
      // No replacement, even when the file was added through FTP mid-upload.
      const st = await fsp.lstat(destination);
      if (!st.isFile() || st.size !== upload.size) {
        throw new UploadError(409, 'Já existe um arquivo diferente com esse nome na VPS. Nada foi substituído.');
      }
      const digest = createHash('sha256');
      for await (const data of fs.createReadStream(destination, { flags: fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW })) {
        digest.update(data);
      }
      if (digest.digest('hex') !== sha) {
        throw new UploadError(409, 'Já existe um arquivo diferente com esse nome na VPS. Nada foi substituído.');
      }
      alreadyPresent = true;
    }
    return { version, edition, name, sha256: sha, alreadyPresent };
  }

  async append(id, owner, offset, size, source) {
    const upload = this._get(id, owner);
    if (!Number.isSafeInteger(offset) || offset !== upload.offset) {
      throw new UploadError(409, 'O bloco não está na posição esperada. Recomece o envio.');
    }
    if (!Number.isSafeInteger(size) || size < 1 || size > CHUNK || offset + size > upload.size) {
      throw new UploadError(413, 'Tamanho de bloco inválido.');
    }
    upload.busy = true;
    clearTimeout(upload.timer);
    try {
      let received = 0;
      const file = await fsp.open(upload.file, fs.constants.O_WRONLY | fs.constants.O_APPEND | fs.constants.O_NOFOLLOW);
      try {
        for await (const data of source) {
          received += data.length;
          if (received > size) throw new UploadError(413, 'Bloco excede o tamanho declarado.');
          let written = 0;
          while (written < data.length) {
            const result = await file.write(data, written, data.length - written);
            if (result.bytesWritten === 0) throw new Error('Temporary file write failed.');
            written += result.bytesWritten;
          }
          upload.hash.update(data);
        }
        if (received !== size) throw new UploadError(400, 'Bloco incompleto. Recomece o envio.');
        upload.offset += received;
        if (upload.offset === upload.size) await file.sync();
      } finally {
        await file.close();
      }

      if (upload.offset < upload.size) return { received: upload.offset };
      const result = await this._publish(upload);
      this._discard(upload);
      return { received: upload.offset, ...result };
    } catch (err) {
      this._discard(upload);
      throw err;
    } finally {
      upload.busy = false;
      if (this.active === upload) this._arm(upload);
    }
  }
}

module.exports = { BaseUpload, UploadError };
