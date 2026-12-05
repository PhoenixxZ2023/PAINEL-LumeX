const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

class ApkBuilder {
  constructor({
    certsDir, keysDir, publicHost, grpcPort, panelPort, tls,
    signingConfigFile = '/etc/lumex-apk-build.env',
  }) {
    this.certsDir = certsDir;
    this.keysDir = keysDir;
    this.publicHost = publicHost;
    this.grpcPort = grpcPort;
    this.panelPort = panelPort;
    this.tls = tls;
    this.signingConfigFile = signingConfigFile;
    this.jobs = new Map();
    this.currentJobId = null;
  }

  _builderDir() {
    return process.env.DT_APK_BUILDER_DIR || '/var/lib/lumex/apk-build/lumex-apk-builder';
  }

  // O build recebe apenas o que precisa. Antes o processo filho herdava todo o ambiente
  // do servidor (incluindo DT_PANEL_PASS e outros segredos).
  _childEnv() {
    const allowed = ['PATH', 'HOME', 'LANG', 'LC_ALL', 'TMPDIR', 'JAVA_HOME', 'JAVA_TOOL_OPTIONS'];
    const env = {};
    for (const [key, value] of Object.entries(process.env)) {
      if (allowed.includes(key) || key.startsWith('DT_APK_')) env[key] = value;
    }
    return env;
  }

  _makeScript() {
    return path.join(this._builderDir(), 'build_apk.sh');
  }

  _isReadableFile(file) {
    try {
      if (!fs.statSync(file).isFile()) return false;
      fs.accessSync(file, fs.constants.R_OK);
      return true;
    } catch {
      return false;
    }
  }

  _signingPasswordConfigured() {
    let configured = Boolean(process.env.DT_APK_SIGNING_KEY_PASS);
    if (!this._isReadableFile(this.signingConfigFile)) return configured;

    // build_apk.sh sources this file when readable, so its assignment wins
    // over the service environment. Check literal assignments without
    // executing the file or returning the value to the panel.
    let contents;
    try {
      contents = fs.readFileSync(this.signingConfigFile, 'utf8');
    } catch {
      return configured;
    }
    for (const line of contents.split('\n')) {
      const assignment = /^\s*(?:export[ \t]+)?DT_APK_SIGNING_KEY_PASS=(.*)$/.exec(line);
      if (!assignment) continue;
      const literal = /^(?:'([^']*)'|"((?:\\.|[^"\\$`])*)"|((?:\\.|[^\s\\'"$`;|&<>()])+))?(?:[ \t]+(?:#.*)?)?$/.exec(assignment[1]);
      configured = Boolean(literal && (literal[1] || literal[2] || literal[3]));
    }
    return configured;
  }

  _baseApk() {
    const dir = path.join(this._builderDir(), 'apk');
    const configured = process.env.DT_APK_ORIG || path.join(dir, 'LumeX-VPN-5.0.5.apk');
    // Builds experimentais com este sufixo só são usados via DT_APK_ORIG.
    const versionOf = name => /-SDK36-debug\.apk$/i.test(name) ? null
      : /^LumeX-VPN[-_](\d+\.\d+\.\d+)(?:-[a-zA-Z0-9-]+)?\.apk$/.exec(name)?.[1];
    const floor = versionOf(path.basename(configured));
    if (!floor || path.dirname(configured) !== dir) return configured;

    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      if (['ENOENT', 'ENOTDIR', 'EACCES', 'EPERM'].includes(err.code)) return configured;
      throw err;
    }
    const compare = (a, b) => a.localeCompare(b, 'en', { numeric: true });
    let selected = configured;
    let version = floor;
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const candidate = versionOf(entry.name);
      if (entry.isFile() && candidate && compare(candidate, version) > 0) {
        version = candidate;
        selected = path.join(dir, entry.name);
      }
    }
    return selected;
  }

  info(origApk = this._baseApk()) {
    const caPem = fs.existsSync(path.join(this.certsDir, 'ca.pem'));
    const replyPub = fs.existsSync(path.join(this.certsDir, 'server_reply_key.json'));
    const serverPem = fs.existsSync(path.join(this.certsDir, 'server.pem'));
    const replyPriv = fs.existsSync(path.join(this.keysDir, 'server_reply_key.pem'));
    const compiler = this._isReadableFile(this._makeScript())
      && this._isReadableFile(path.join(this._builderDir(), 'patch', 'patch_apk.py'));
    const baseApk = this._isReadableFile(origApk);
    const signing = this._signingPasswordConfigured();
    const validHost = Boolean(this.publicHost && this.publicHost.trim())
      && !/SEU_IP|DOMINIO|localhost|0\.0\.0\.0/i.test(this.publicHost);
    const ready = caPem && replyPub;
    const builderReady = compiler && baseApk;

    return {
      host: this.publicHost,
      grpcPort: this.grpcPort,
      panelPort: this.panelPort,
      tls: !!this.tls,
      ready,
      builderReady,
      buildReady: ready && builderReady && signing && validHost,
      requirements: { compiler, baseApk, signing, validHost },
      files: { caPem, replyPub, serverPem, replyPriv },
    };
  }

  getCurrentJob() {
    if (!this.currentJobId) return null;
    return this.jobs.get(this.currentJobId) || null;
  }

  getJob(id) {
    return this.jobs.get(id) || null;
  }

  startBuild() {
    const current = this.getCurrentJob();
    if (current && current.status === 'running') {
      return current;
    }
    const origApk = this._baseApk();
    const status = this.info(origApk);
    if (!status.ready) throw new Error('Chaves públicas do servidor (ca.pem / server_reply_key.json) ausentes.');
    if (!status.requirements.compiler) throw new Error('Compilador APK não instalado ou ilegível. Use Configurar Build APK no menu lumex.');
    if (!status.requirements.baseApk) throw new Error('APK base não encontrado ou ilegível. Use Configurar Build APK no menu lumex.');
    if (!status.requirements.signing) throw new Error('Senha de assinatura não configurada. Use Configurar Build APK no menu lumex.');
    if (!status.requirements.validHost) {
      throw new Error('DT_PUBLIC_HOST não está configurado com um IP ou domínio válido.');
    }

    const builderDir = this._builderDir();
    const builderCertsDir = path.join(builderDir, 'certs');
    fs.mkdirSync(builderCertsDir, { recursive: true });
    fs.copyFileSync(path.join(this.certsDir, 'ca.pem'), path.join(builderCertsDir, 'ca.pem'));
    fs.copyFileSync(
      path.join(this.certsDir, 'server_reply_key.json'),
      path.join(builderCertsDir, 'server_reply_key.json')
    );

    const id = 'build-' + crypto.randomBytes(6).toString('hex');
    const outApk = path.join(builderDir, 'dist', 'LumeX-VPN.apk');
    const job = {
      id,
      status: 'running',
      startedAt: new Date().toISOString(),
      log: `Base selecionada: ${path.basename(origApk)}\n`,
      error: null,
      apkPath: outApk,
      downloadUrl: `/api/build/${id}/download`,
    };
    this.jobs.set(id, job);
    this.currentJobId = id;

    const child = spawn('bash', [this._makeScript(), String(this.publicHost), String(this.grpcPort), origApk], {
      cwd: builderDir,
      env: this._childEnv(),
    });

    const append = (chunk) => {
      job.log += chunk.toString('utf8');
      if (job.log.length > 60000) {
        job.log = job.log.slice(-60000);
      }
    };

    child.stdout.on('data', append);
    child.stderr.on('data', append);

    child.on('error', (err) => {
      job.status = 'failed';
      job.error = err.message;
    });

    child.on('close', (code) => {
      if (code === 0 && fs.existsSync(outApk)) {
        job.status = 'done';
      } else {
        job.status = 'failed';
        job.error = code === 0 ? 'APK assinado não foi gerado em dist/.' : `build_apk.sh saiu com código ${code}`;
      }
    });

    return job;
  }
}

module.exports = { ApkBuilder };
