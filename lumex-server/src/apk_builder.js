const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const JOB_ID = /^build-[a-f0-9]{12}$/;
const DEFAULT_TIMEOUT_MS = 10 * 60 * 1000;
const MAX_LOG_LENGTH = 60000;
const RETAIN_PER_STATUS = 5;
const MAX_JOB_AGE_MS = 7 * 24 * 60 * 60 * 1000;

class ApkBuilder {
  constructor({
    certsDir, keysDir, publicHost, grpcPort, panelPort, tls,
    signingConfigFile = '/etc/lumex-apk-build.env',
    timeoutMs,
    killGraceMs = 1000,
  }) {
    this.certsDir = certsDir;
    this.keysDir = keysDir;
    this.publicHost = publicHost;
    this.grpcPort = grpcPort;
    this.panelPort = panelPort;
    this.tls = tls;
    this.signingConfigFile = signingConfigFile;
    const seconds = Number(process.env.DT_APK_BUILD_TIMEOUT_SECONDS);
    this.timeoutMs = timeoutMs ?? (Number.isInteger(seconds) && seconds >= 30 && seconds <= 3600
      ? seconds * 1000 : DEFAULT_TIMEOUT_MS);
    this.killGraceMs = killGraceMs;
    this.runningJob = null;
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
      return edition === 'universal' ? configured : null;
    }
    for (const line of contents.split('\n')) {
      const assignment = /^\s*(?:export[ \t]+)?DT_APK_SIGNING_KEY_PASS=(.*)$/.exec(line);
      if (!assignment) continue;
      const literal = /^(?:'([^']*)'|"((?:\\.|[^"\\$`])*)"|((?:\\.|[^\s\\'"$`;|&<>()])+))?(?:[ \t]+(?:#.*)?)?$/.exec(assignment[1]);
      configured = Boolean(literal && (literal[1] || literal[2] || literal[3]));
    }
    return configured;
  }

  _baseApk(edition = 'universal') {
    const dir = path.join(this._builderDir(), 'apk');
    const configured = process.env.DT_APK_ORIG || 'auto';
    const canonical = /^LumeX-VPN-([0-9]+\.[0-9]+\.[0-9]+)\.apk$/;
    const floor = canonical.exec(path.basename(configured))?.[1];
    if (configured !== 'auto'
        && !(path.dirname(configured) === dir && floor)) {
      return edition === 'universal' ? configured : null;
    }

    // A tela verifica a presença. O compilador confere a integridade fora do
    // processo web e pode descartar uma base incompleta sem bloquear o painel.
    try {
      const catalog = JSON.parse(fs.readFileSync(
        path.join(this._builderDir(), 'patch', 'stable-bases.json'), 'utf8'));
      for (const version of Object.keys(catalog).filter(v => /^\d+\.\d+\.\d+$/.test(v))
        .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))) {
        if (floor && version.localeCompare(floor, 'en', { numeric: true }) < 0) continue;
        const item = catalog[version];
        const choices = edition === 'arm64'
          ? [['-arm64-compact', item?.arm64Compact], ['-arm64', item?.arm64]]
          : [['', item]];
        for (const [suffix, entry] of choices) {
          if (!entry) continue;
          const candidate = path.join(dir, `LumeX-VPN-${version}${suffix}.apk`);
          if (!this._isReadableFile(candidate)) continue;
          const stat = fs.lstatSync(candidate, { throwIfNoEntry: false });
          if (stat?.isFile() && (entry.bytes == null || stat.size === entry.bytes)) return candidate;
        }
      }
    } catch {
      // Instalação anterior ou arquivos removidos durante a consulta.
    }
    return null;
  }

  info(origApk = this._baseApk()) {
    const caPem = fs.existsSync(path.join(this.certsDir, 'ca.pem'));
    const replyPub = fs.existsSync(path.join(this.certsDir, 'server_reply_key.json'));
    const serverPem = fs.existsSync(path.join(this.certsDir, 'server.pem'));
    const replyPriv = fs.existsSync(path.join(this.keysDir, 'server_reply_key.pem'));
    const compiler = this._isReadableFile(this._makeScript())
      && ['patch_apk.py', 'stable-bases.json', 'select_base.py'].every(file =>
        this._isReadableFile(path.join(this._builderDir(), 'patch', file)));
    const baseApk = Boolean(origApk) && this._isReadableFile(origApk);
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

  editions(universal = this.info()) {
    const arm64 = this.info(this._baseApk('arm64'));
    return { universal: universal.buildReady, arm64: arm64.buildReady };
  }

  _jobsDir() {
    return path.join(this._builderDir(), 'dist', '.lumex-jobs');
  }

  _jobDir(id) {
    return path.join(this._jobsDir(), id);
  }

  _jobIds() {
    try {
      return fs.readdirSync(this._jobsDir(), { withFileTypes: true })
        .filter(entry => entry.isDirectory() && JOB_ID.test(entry.name))
        .map(entry => entry.name);
    } catch (err) {
      if (err.code !== 'ENOENT') console.warn('[Build APK] Não foi possível listar os builds:', err.message);
      return [];
    }
  }

  _writeJob(job, status, error) {
    const file = path.join(this._jobDir(job.id), 'job.json');
    const temp = file + '.tmp';
    try {
      fs.writeFileSync(temp, JSON.stringify({
        status, startedAt: job.startedAt, log: job.log, error, edition: job.edition,
      }), { mode: 0o600, flag: 'wx' });
      fs.renameSync(temp, file);
    } finally {
      fs.rmSync(temp, { force: true });
    }
  }

  _newJob(id, saved) {
    return {
      id, ...saved, edition: saved.edition === 'arm64' ? 'arm64' : 'universal',
      apkPath: path.join(this._jobDir(id), 'LumeX-VPN.apk'),
      downloadUrl: `/api/build/${id}/download`,
    };
  }

  _isArtifact(file) {
    try {
      const stat = fs.lstatSync(file);
      return stat.isFile() && stat.size > 0;
    } catch { return false; }
  }

  _retainedJobs() {
    return this._jobIds().map(id => this.getJob(id)).filter(Boolean).sort(
      (a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt)
    );
  }

  _cleanJobFiles(job) {
    const dir = this._jobDir(job.id);
    for (const entry of fs.readdirSync(dir)) {
      if (entry === 'job.json' || (entry === 'LumeX-VPN.apk' && job.status === 'done')) continue;
      fs.rmSync(path.join(dir, entry), { recursive: true, force: true });
    }
  }

  _pruneJobs() {
    const counts = { done: 0, failed: 0 };
    const keep = new Map(this._retainedJobs().filter(job =>
      job.status === 'running' || ++counts[job.status] <= RETAIN_PER_STATUS).map(job => [job.id, job]));
    for (const id of this._jobIds()) {
      const job = keep.get(id);
      try {
        if (!job) fs.rmSync(this._jobDir(id), { recursive: true, force: true });
        else if (job.status !== 'running') this._cleanJobFiles(job);
      } catch (err) { console.warn('[Build APK] Não foi possível limpar temporários ou builds antigos:', err.message); }
    }
  }

  getCurrentJob() {
    if (this.runningJob) return this.runningJob;
    const last = this.currentJobId && this.getJob(this.currentJobId);
    if (last) return last;
    return this._retainedJobs()[0] || null;
  }

  getJob(id) {
    if (typeof id !== 'string' || !JOB_ID.test(id)) return null;
    if (this.runningJob?.id === id) return this.runningJob;
    try {
      if (!fs.lstatSync(this._jobDir(id)).isDirectory()) return null;
      const saved = JSON.parse(fs.readFileSync(path.join(this._jobDir(id), 'job.json'), 'utf8'));
      const created = Date.parse(saved.startedAt);
      if (!['done', 'failed'].includes(saved.status) || !Number.isFinite(created) ||
          Date.now() - created > MAX_JOB_AGE_MS) return null;
      const job = this._newJob(id, {
        status: saved.status, startedAt: saved.startedAt, log: saved.log ?? '', error: saved.error ?? null, edition: saved.edition,
      });
      if (job.status === 'done' && !this._isArtifact(job.apkPath)) return null;
      return job;
    } catch { return null; }
  }

  startBuild(edition = 'universal') {
    if (edition !== 'universal' && edition !== 'arm64') throw new Error('Edição de APK inválida.');
    if (this.runningJob) {
      if (this.runningJob.edition === edition) return this.runningJob;
      throw new Error('Aguarde o build da outra edição terminar.');
    }
    const origApk = this._baseApk(edition);
    const status = this.info(origApk);
    if (!status.ready) throw new Error('Chaves públicas do servidor (ca.pem / server_reply_key.json) ausentes.');
    if (!status.requirements.compiler) throw new Error('Compilador APK não instalado ou ilegível. Use Configurar Build APK no menu lumex.');
    if (!status.requirements.baseApk) throw new Error(edition === 'arm64' ? 'Envie a base oficial ARM64 ou habilite a seleção automática na opção 14.'
      : 'APK base não encontrado ou ilegível. Use Configurar Build APK no menu lumex.');
    if (!status.requirements.signing) throw new Error('Senha de assinatura não configurada. Use Configurar Build APK no menu lumex.');
    if (!status.requirements.validHost) {
      throw new Error('DT_PUBLIC_HOST não está configurado com um IP ou domínio válido.');
    }

    this._pruneJobs();
    const builderDir = this._builderDir();
    const id = 'build-' + crypto.randomBytes(6).toString('hex');
    const jobDir = this._jobDir(id);
    const job = this._newJob(id, {
      status: 'running', startedAt: new Date().toISOString(), log: '', error: null, edition,
    });
    fs.mkdirSync(this._jobsDir(), { recursive: true, mode: 0o700 });
    fs.mkdirSync(jobDir, { mode: 0o700 });
    try {
      const certs = path.join(jobDir, 'certs');
      fs.mkdirSync(certs, { mode: 0o700 });
      for (const file of ['ca.pem', 'server_reply_key.json']) {
        fs.copyFileSync(path.join(this.certsDir, file), path.join(certs, file));
      }
      // Após um restart, um build incompleto nunca é servido como concluído.
      this._writeJob(job, 'failed', 'Compilação interrompida; gere o APK novamente.');
    } catch (err) {
      fs.rmSync(jobDir, { recursive: true, force: true });
      throw err;
    }

    const child = spawn('bash', [this._makeScript(), String(this.publicHost), String(this.grpcPort)], {
      cwd: builderDir,
      env: { ...this._childEnv(), LUMEX_BUILD_JOB_DIR: jobDir, LUMEX_BUILD_EDITION: edition },
      detached: true, // grupo próprio para encerrar Bash, apktool, Java e validador juntos
    });
    this.runningJob = job;
    this.currentJobId = id;

    const append = (chunk) => {
      job.log = (job.log + chunk.toString('utf8')).slice(-MAX_LOG_LENGTH);
    };
    let timedOut = false;
    let timer;
    const finish = error => {
      if (job.status !== 'running') return;
      clearTimeout(timer);
      job.error = error;
      job.status = error ? 'failed' : 'done';
      try {
        // Só confirma a publicação se o registro final também puder ser gravado.
        this._writeJob(job, job.status, job.error);
      } catch (err) {
        job.status = 'failed';
        job.error = 'Não foi possível registrar o APK gerado.';
        append(err.message);
      }
      if (this.runningJob === job) this.runningJob = null;
      try { this._cleanJobFiles(job); }
      catch (err) { console.warn('[Build APK] Não foi possível limpar os temporários:', err.message); }
      this._pruneJobs();
    };

    const signalGroup = signal => {
      if (!child.pid) return;
      try { process.kill(-child.pid, signal); }
      catch (err) {
        if (err.code !== 'ESRCH') console.warn('[Build APK] Falha ao encerrar o compilador:', err.message);
      }
    };

    timer = setTimeout(() => {
      timedOut = true;
      const error = `Tempo limite excedido (${this.timeoutMs / 1000} s). Gere o APK novamente.`;
      append('\n' + error + '\n');
      signalGroup('SIGTERM');
      // Mesmo se o Bash sair, processos filhos que ignoram TERM precisam ser encerrados.
      setTimeout(() => {
        signalGroup('SIGKILL');
        finish(error);
      }, this.killGraceMs);
    }, this.timeoutMs);

    child.stdout.on('data', append);
    child.stderr.on('data', append);
    child.once('error', err => { if (!timedOut) finish(err.message); });
    child.once('close', (code, signal) => {
      if (timedOut) return;
      if (code === 0 && this._isArtifact(job.apkPath)) finish(null);
      else if (code === 0) finish('APK assinado não foi gerado para este build.');
      else finish(`build_apk.sh terminou com ${signal || 'código ' + code}`);
    });

    return job;
  }
}

module.exports = { ApkBuilder };
