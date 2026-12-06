const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const { ApkBuilder } = require('../src/apk_builder');

function fixture(t) {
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
    tls: true, signingConfigFile,
  });
  return { builder, base, script, builderDir, signingConfigFile };
}

test('separates missing compiler, base and signing prerequisites and blocks each on POST path', async t => {
  const { builder, base, script, builderDir, signingConfigFile } = fixture(t);
  assert.deepEqual(builder.info().requirements, {
    compiler: false, baseApk: false, signing: false, validHost: true,
  });
  assert.throws(() => builder.startBuild(), /Compilador APK não instalado/);
  fs.writeFileSync(script, 'test "$#" -eq 2 || exit 2\necho "Base selecionada: LumeX-VPN-5.0.7.apk"\nmkdir -p dist\nprintf fixture > dist/LumeX-VPN.apk\n');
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
