const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const { ApkBuilder } = require('../src/apk_builder');

function fixture(t, options = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lumex-build-check-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const saved = Object.fromEntries(
    ['DT_APK_BUILDER_DIR', 'DT_APK_ORIG', 'DT_APK_SIGNING_KEY_PASS'].map(key => [key, process.env[key]])
  );
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const certsDir = path.join(root, 'public-keys');
  const keysDir = path.join(root, 'private-keys');
  const builderDir = path.join(root, 'builder');
  const signingConfigFile = path.join(root, 'build.env');
  const base = path.join(builderDir, 'apk', 'LumeX-VPN-5.0.7.apk');
  const script = path.join(builderDir, 'build_apk.sh');
  for (const dir of [certsDir, keysDir, path.dirname(base), path.join(builderDir, 'patch')]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  for (const file of ['select_base.py', 'stable-bases.json']) {
    fs.copyFileSync(path.join(__dirname, '..', '..', 'lumex-apk-builder', 'patch', file),
      path.join(builderDir, 'patch', file));
  }
  for (const file of ['ca.pem', 'server_reply_key.json']) fs.writeFileSync(path.join(certsDir, file), 'test');
  fs.writeFileSync(signingConfigFile, 'DT_APK_SIGNING_KEY_PASS=\n', { mode: 0o640 });
  process.env.DT_APK_BUILDER_DIR = builderDir;
  delete process.env.DT_APK_ORIG;
  delete process.env.DT_APK_SIGNING_KEY_PASS;
  const builder = new ApkBuilder({
    certsDir, keysDir, publicHost: 'vpn.example.test', grpcPort: 8443, panelPort: 8080,
    tls: true, signingConfigFile, ...options,
  });
  return { builder, base, script, builderDir, signingConfigFile, certsDir, keysDir };
}

test('separates missing compiler, base and signing prerequisites and blocks each on POST path', async t => {
  const { builder, base, script, builderDir, signingConfigFile } = fixture(t);
  assert.deepEqual(builder.info().requirements, {
    compiler: false, baseApk: false, signing: false, validHost: true,
  });
  assert.throws(() => builder.startBuild(), /Compilador APK não instalado/);
  fs.writeFileSync(script, 'test "$#" -eq 2 || exit 2\necho "Base selecionada: LumeX-VPN-5.0.7.apk"\nprintf fixture > "$LUMEX_BUILD_JOB_DIR/LumeX-VPN.apk"\n');
  fs.writeFileSync(path.join(builderDir, 'patch', 'patch_apk.py'), '# test fixture\n');
  assert.equal(builder.info().requirements.compiler, true);
  assert.throws(() => builder.startBuild(), /APK base não encontrado/);
  fs.writeFileSync(base, 'fixture base');
  assert.equal(builder.info().requirements.baseApk, true);
  assert.equal(builder.info().buildReady, false);
  assert.throws(() => builder.startBuild(), /Senha de assinatura não configurada/);
  assert.equal(builder.getCurrentJob(), null);

  fs.writeFileSync(signingConfigFile, "export DT_APK_SIGNING_KEY_PASS='testing secret only'\n");
  const info = builder.info();
  assert.equal(info.buildReady, true);
  assert.equal(JSON.stringify(info).includes('testing secret only'), false);

  const job = builder.startBuild();
  for (let i = 0; i < 100 && job.status === 'running'; i++) await delay(10);
  assert.equal(job.status, 'done', job.log);
  assert.match(job.log, /Base selecionada: LumeX-VPN-5\.0\.7\.apk/);
  assert.equal(fs.readFileSync(job.apkPath, 'utf8'), 'fixture');
});

test('prefers readable configuration as the builder does and falls back to service environment', t => {
  const { builder, signingConfigFile } = fixture(t);
  process.env.DT_APK_SIGNING_KEY_PASS = 'env-only-test';
  assert.equal(builder.info().requirements.signing, false, 'blank file assignment overrides environment');

  fs.writeFileSync(signingConfigFile, 'DT_APK_SIGNING_KEY_PASS=first\nDT_APK_SIGNING_KEY_PASS=""\n');
  assert.equal(builder.info().requirements.signing, false, 'last assignment wins');

  fs.writeFileSync(signingConfigFile, 'DT_APK_SIGNING_KEY_PASS=xyz # comment\n');
  assert.equal(builder.info().requirements.signing, true);

  fs.writeFileSync(signingConfigFile, 'DT_APK_SIGNING_KEY_PASS=$(touch /never-execute-for-a-readiness-check)\n');
  assert.equal(builder.info().requirements.signing, false);

  fs.rmSync(signingConfigFile);
  assert.equal(builder.info().requirements.signing, true);
});

test('reports an invalid host without advertising readiness', t => {
  const { builder, base, script, builderDir, signingConfigFile } = fixture(t);
  fs.writeFileSync(base, '');
  fs.writeFileSync(script, '');
  fs.writeFileSync(path.join(builderDir, 'patch', 'patch_apk.py'), '');
  fs.writeFileSync(signingConfigFile, 'DT_APK_SIGNING_KEY_PASS=testvalueonly\n');
  builder.publicHost = 'localhost';
  assert.equal(builder.info().requirements.validHost, false);
  assert.equal(builder.info().buildReady, false);
  assert.throws(() => builder.startBuild(), /DT_PUBLIC_HOST não está configurado/);
});

test('SDK 36 base requires explicit selection and does not displace stable bases', t => {
  const { builder, base } = fixture(t);
  const experiment = path.join(path.dirname(base), 'LumeX-VPN-5.0.7-SDK36-debug.apk');
  fs.writeFileSync(experiment, 'SDK 36 fixture');
  assert.equal(builder.info().requirements.baseApk, false);
  fs.writeFileSync(base, 'stable fixture');
  assert.equal(builder._baseApk(), base);
  process.env.DT_APK_ORIG = experiment;
  assert.equal(builder._baseApk(), experiment);
  fs.writeFileSync(path.join(path.dirname(base), 'LumeX-VPN-5.0.8.apk'), 'future stable fixture');
  assert.equal(builder._baseApk(), experiment);
});


function prepare(f, scriptText) {
  fs.writeFileSync(f.base, 'fixture base');
  fs.writeFileSync(f.script, scriptText);
  fs.writeFileSync(path.join(f.builderDir, 'patch', 'patch_apk.py'), '# fake for fixture');
  fs.writeFileSync(f.signingConfigFile, 'DT_APK_SIGNING_KEY_PASS=testvalueonly\n');
  const dist = path.join(f.builderDir, 'dist');
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(path.join(dist, 'LumeX-VPN.apk'), 'APK CLI anterior');
  return path.join(dist, 'LumeX-VPN.apk');
}

async function finished(job) {
  for (let tries = 0; tries < 200 && job.status === 'running'; tries++) await delay(10);
  assert.notEqual(job.status, 'running', job.log);
  return job;
}

test('downloads preserve their original artifact across newer builds and service restart', async t => {
  const f = fixture(t);
  const cli = prepare(f, 'printf primeiro > "$LUMEX_BUILD_JOB_DIR/LumeX-VPN.apk"');
  const first = f.builder.startBuild();
  assert.equal(f.builder.startBuild().id, first.id, 'no second overlapping panel build');
  assert.equal((await finished(first)).status, 'done');
  fs.writeFileSync(f.script, 'printf segundo > "$LUMEX_BUILD_JOB_DIR/LumeX-VPN.apk"');
  const second = await finished(f.builder.startBuild());
  assert.equal(second.status, 'done');
  assert.notEqual(first.downloadUrl, second.downloadUrl);
  assert.equal(fs.readFileSync(cli, 'utf8'), 'APK CLI anterior');

  const restarted = new ApkBuilder({ certsDir: f.certsDir, keysDir: f.keysDir });
  assert.equal(restarted.getCurrentJob().id, second.id);
  assert.equal(fs.readFileSync(restarted.getJob(first.id).apkPath, 'utf8'), 'primeiro');
  assert.equal(fs.readFileSync(restarted.getJob(second.id).apkPath, 'utf8'), 'segundo');
  assert.equal(restarted.getJob('../LumeX-VPN.apk'), null);
  assert.deepEqual(fs.readdirSync(path.dirname(first.apkPath)).sort(), ['LumeX-VPN.apk', 'job.json']);
});

test('a successful exit without a fresh APK does not expose the CLI artifact', async t => {
  const f = fixture(t);
  const cli = prepare(f, 'exit 0');
  const job = await finished(f.builder.startBuild());
  assert.equal(job.status, 'failed');
  assert.match(job.error, /não foi gerado/);
  assert.equal(fs.existsSync(job.apkPath), false);
  assert.equal(fs.readFileSync(cli, 'utf8'), 'APK CLI anterior');
});

test('a hung build is stopped as a group and releases the next panel job', async t => {
  const f = fixture(t, { timeoutMs: 160, killGraceMs: 40 });
  prepare(f, 'trap "" TERM\n(sleep 0.50; printf leaked > descendant-survived) &\nprintf partial > "$LUMEX_BUILD_JOB_DIR/LumeX-VPN.apk"\nwait');
  const timed = await finished(f.builder.startBuild());
  assert.equal(timed.status, 'failed');
  assert.match(timed.error, /Tempo limite/);
  assert.equal(fs.existsSync(timed.apkPath), false);

  fs.writeFileSync(f.script, 'printf certo > "$LUMEX_BUILD_JOB_DIR/LumeX-VPN.apk"');
  const fresh = await finished(f.builder.startBuild());
  assert.notEqual(fresh.id, timed.id);
  assert.equal(fresh.status, 'done');
  await delay(380);
  assert.equal(fs.existsSync(path.join(f.builderDir, 'descendant-survived')), false);
});

test('only the latest five successful artifacts are kept; CLI output is never pruned', async t => {
  const f = fixture(t);
  const cli = prepare(f, 'printf result > "$LUMEX_BUILD_JOB_DIR/LumeX-VPN.apk"');
  const ids = [];
  for (let i = 0; i < 6; i++) {
    const job = await finished(f.builder.startBuild());
    assert.equal(job.status, 'done');
    ids.push(job.id);
  }
  assert.equal(f.builder.getJob(ids[0]), null);
  for (const id of ids.slice(1)) assert.equal(f.builder.getJob(id).status, 'done');
  assert.equal(fs.readFileSync(cli, 'utf8'), 'APK CLI anterior');
});

test('ARM64 is opt-in and independent of the universal base', async t => {
  const { builder, builderDir, script, signingConfigFile } = fixture(t);
  const universal = path.join(builderDir, 'apk', 'LumeX-VPN-5.0.49.apk');
  const arm64 = path.join(builderDir, 'apk', 'LumeX-VPN-5.0.49-arm64.apk');
  const catalogPath = path.join(builderDir, 'patch', 'stable-bases.json');
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  catalog['5.0.49'].bytes = 9;
  catalog['5.0.49'].arm64.bytes = 8;
  fs.writeFileSync(catalogPath, JSON.stringify(catalog));
  fs.writeFileSync(path.join(builderDir, 'patch', 'patch_apk.py'), '');
  fs.writeFileSync(signingConfigFile, 'DT_APK_SIGNING_KEY_PASS=testvalueonly\n');
  fs.writeFileSync(script, 'printf "%s" "$LUMEX_BUILD_EDITION" > "$LUMEX_BUILD_JOB_DIR/LumeX-VPN.apk"\n');
  fs.writeFileSync(arm64, 'ARM64APK');
  assert.deepEqual(builder.editions(), { universal: false, arm64: true });
  assert.throws(() => builder.startBuild(), /APK base não encontrado/);
  assert.throws(() => builder.startBuild('../apk'), /Edição de APK inválida/);
  fs.writeFileSync(universal, 'UNIVERSAL');
  assert.deepEqual(builder.editions(), { universal: true, arm64: true });
  process.env.DT_APK_ORIG = '/manual/pinned.apk';
  assert.equal(builder.editions().arm64, false);
  delete process.env.DT_APK_ORIG;
  const job = builder.startBuild('arm64');
  assert.throws(() => builder.startBuild(), /Aguarde o build da outra edição/);
  for (let i = 0; i < 100 && job.status === 'running'; i++) await delay(10);
  assert.equal(job.status, 'done', job.log);
  assert.equal(builder.getJob(job.id).edition, 'arm64');
  assert.equal(fs.readFileSync(job.apkPath, 'utf8'), 'arm64');
});
