'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createPublicKey, verify } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const { CheckUserSettings, defaultAppearance } = require('../src/checkuser_settings');
const { ensureReplyKey } = require('../src/reply_keys');

const temp = t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumex-checkuser-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test('CheckUser padrão desligado, controle global persistente e revisão concorrente', t => {
  const dir = temp(t);
  const store = new CheckUserSettings(dir);
  const initial = store.read();
  assert.equal(initial.checkUserEnabled, false);
  assert.equal(store.enabled(), false);
  const etag = '"' + initial.revision + '"';
  for (const input of [{}, { checkUserEnabled: 'true' }, { checkUserEnabled: 1 },
    { checkUserEnabled: true, url: 'https://example.org' }]) {
    assert.throws(() => store.update(input, etag), { status: 400 });
  }
  assert.throws(() => store.update({ checkUserEnabled: true }), { status: 428 });
  const enabled = store.update({ checkUserEnabled: true }, etag);
  assert.notEqual(enabled.revision, initial.revision);
  const restarted = new CheckUserSettings(dir);
  assert.deepEqual(restarted.read(), enabled);
  assert.equal(restarted.enabled(), true);
  assert.throws(() => restarted.update({ checkUserEnabled: false }, etag), { status: 412 });
  restarted.update({ checkUserEnabled: false }, '"' + enabled.revision + '"');
  assert.equal(store.enabled(), false);
  assert.equal(fs.statSync(store.file).mode & 0o777, 0o600);
});

test('A aparência permite somente presets, fontes, dimensões e cores válidos', t => {
  const store = new CheckUserSettings(temp(t));
  fs.writeFileSync(store.file, '{"checkUserEnabled":true}', { mode: 0o600 });
  const legacy = store.read();
  assert.equal(legacy.checkUserEnabled, true);
  assert.deepEqual(legacy.checkUserAppearance, defaultAppearance());
  const appearance = { ...defaultAppearance(), preset: 'custom', minHeight: 480, width: 82 };
  appearance.colors.username = '#a1b2c3';
  appearance.colors.limit = '#defABC';
  const revision = '"' + legacy.revision + '"';
  for (const changes of [{ preset: 'glass' }, { font: 'remote-ttf' }, { width: '92' }, { width: 97 },
    { minHeight: 239 }, { minHeight: 300.5 }, { colors: { ...appearance.colors, date: 'red' } },
    { colors: { ...appearance.colors, username: 'url(/)' } }, { colors: { ...appearance.colors, arbitrary: '#ffffff' } }]) {
    assert.throws(() => store.update({ checkUserEnabled: true, checkUserAppearance: { ...appearance, ...changes } }, revision), { status: 400 });
  }
  const saved = store.update({ checkUserEnabled: true, checkUserAppearance: appearance }, revision);
  assert.deepEqual(saved.checkUserAppearance, appearance);
  const toggle = store.update({ checkUserEnabled: false }, '"' + saved.revision + '"');
  assert.deepEqual(toggle.checkUserAppearance, appearance);
  assert.deepEqual(store.mobileSettings(), { checkUserEnabled: false, checkUserAppearance: appearance });
});

test('URL LXPROTO é estrita, padrão ausente, sem token e independente da aparência', t => {
  const store = new CheckUserSettings(temp(t));
  const url = 'https://vpn.example.org:2053/v1/checkuser';
  const initial = store.read();
  const rev = state => '"' + state.revision + '"';
  assert.ok(!Object.hasOwn(initial, 'checkUserLxprotoUrl'));
  for (const candidate of [
    '', 42, {}, 'http://vpn.example.org:2052/v1/checkuser',
    'https://user:pass@vpn.example.org/v1/checkuser',
    'https://vpn.example.org/v1/checkuser?token=secret', 'https://vpn.example.org/v1/checkuser#fragment',
    'https://vpn.example.org/v1/checkuser?', 'https://vpn.example.org:0/v1/checkuser',
    'https://vpn.example.org:65536/v1/checkuser', 'https://vpn.example.org:02053/v1/checkuser',
    'https://vpn.example.org/test/../v1/checkuser', 'https://vpn.example.org/v1/%63heckuser',
    'https://vpn.example.org/v1/checkuser/', 'https://vpn.example.org/v1/checkuser\n',
    'https://vpn.example.org/ v1/checkuser', 'https://-vpn.example.org/v1/checkuser',
    'https://127.1/v1/checkuser', 'https://%76pn.example.org/v1/checkuser',
  ]) assert.throws(() => store.update({ checkUserEnabled: true, checkUserLxprotoUrl: candidate }, rev(initial)), { status: 400 });
  assert.throws(() => store.update({ checkUserEnabled: true, checkUserLxprotoUrl: url, token: 'not-allowed' }, rev(initial)), { status: 400 });

  const pending = store.update({ checkUserEnabled: false, checkUserLxprotoUrl: url }, rev(initial));
  assert.equal(pending.checkUserLxprotoUrl, url);
  assert.ok(!Object.hasOwn(store.mobileSettings(), 'checkUserLxprotoUrl'));
  const enabled = store.update({ checkUserEnabled: true }, rev(pending));
  assert.equal(store.mobileSettings().checkUserLxprotoUrl, url);
  const appearance = { ...defaultAppearance(), preset: 'aurora' };
  const styled = store.update({ checkUserEnabled: true, checkUserAppearance: appearance }, rev(enabled));
  assert.equal(styled.checkUserLxprotoUrl, url);
  const cleared = store.update({ checkUserEnabled: true, checkUserLxprotoUrl: null }, rev(styled));
  assert.ok(!Object.hasOwn(cleared, 'checkUserLxprotoUrl'));
  assert.ok(!Object.hasOwn(store.mobileSettings(), 'checkUserLxprotoUrl'));
  assert.deepEqual(cleared.checkUserAppearance, appearance);
  assert.equal(cleared.checkUserEnabled, true);
});

test('Tema não pode sobrescrever CheckUser e configuração inválida não ativa o app', t => {
  const dir = temp(t);
  const store = new CheckUserSettings(dir);
  fs.writeFileSync(store.file, '{"checkUserEnabled":"true"}');
  assert.equal(store.enabled(), false);
  const rows = [{ name: ' checkuser_enabled ', type: 'BOOLEAN', value: true },
    { name: 'APP_LOGO', type: 'IMAGE', value: 'logo' }];
  assert.deepEqual(store.mobileAppConfigs(rows), [
    rows[1], { name: 'CHECKUSER_ENABLED', type: 'BOOLEAN', value: false },
  ]);
  assert.equal(rows.length, 2);
  assert.throws(() => store.read(), { status: 422 });
});

test('Painel autenticado entrega CheckUser como booleano assinado e atualiza o hash gRPC', { timeout: 10_000 }, async t => {
  const grpc = require('@grpc/grpc-js');
  const protoLoader = require('@grpc/proto-loader');
  const root = temp(t);
  const dirs = Object.fromEntries(['data', 'keys', 'certs'].map(name => {
    const dir = path.join(root, name);
    fs.mkdirSync(dir, { mode: 0o700 });
    return [name, dir];
  }));
  const modes = ['SSH_DIRECT', 'SSH_BHTTP', 'SSH_BHTTP2'];
  fs.writeFileSync(path.join(dirs.data, 'configs.json'),
    JSON.stringify(modes.map((mode, i) => ({ id: i + 1, name: mode, mode, status: 'ACTIVE' }))));
  ensureReplyKey(dirs.keys, dirs.certs);
  const publicKey = createPublicKey(fs.readFileSync(path.join(dirs.keys, 'server_reply_key.pem')));
  const socket = net.createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  const child = spawn(process.execPath, [path.join(__dirname, '../src/server.js')], {
    env: {
      ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('DT_'))),
      DT_PANEL_BIND: '127.0.0.1', DT_PANEL_PORT: String(port), DT_GRPC_PORT: '0', DT_TLS: '0',
      DT_DATA_DIR: dirs.data, DT_KEYS_DIR: dirs.keys, DT_CERTS_DIR: dirs.certs,
      DT_PANEL_USER: 'teste', DT_PANEL_PASS: 'isolado-apenas-local', DT_LOG_FILE: path.join(root, 'server.log'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => child.kill());
  let logs = '';
  for (const source of [child.stdout, child.stderr]) source.on('data', chunk => { logs += chunk; });
  const origin = `http://127.0.0.1:${port}`;
  let login;
  for (let i = 0; i < 60 && !login; i++) {
    login = await fetch(origin + '/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'teste', password: 'isolado-apenas-local' }),
    }).catch(() => null);
    if (!login) await delay(60);
  }
  assert.equal(login?.status, 200, logs);
  const Cookie = login.headers.get('set-cookie').split(';')[0];
  const request = (method, body, revision, cookie = Cookie) =>
    fetch(origin + '/api/checkuser', {
      method,
      headers: {
        ...(cookie ? { Cookie: cookie } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(revision ? { 'If-Match': '"' + revision + '"' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  assert.equal((await request('GET', null, null, '')).status, 401);
  assert.equal((await request('PUT', { checkUserEnabled: true }, null, '')).status, 401);
  const initial = await (await request('GET')).json();
  assert.equal(initial.checkUserEnabled, false);
  for (let i = 0; i < 60 && !(logs.includes('sincronização assinada verificada')); i++) await delay(50);
  const grpcPort = Number(logs.match(/\[gRPC\] Escutando na porta (\d+)/)?.[1]);
  assert.ok(grpcPort, logs);

  const clientFor = (file, name, service) => {
    const definition = protoLoader.loadSync(path.join(__dirname, '../protos', file), { keepCase: true });
    const Client = grpc.loadPackageDefinition(definition).com.app[name][service];
    const client = new Client(`127.0.0.1:${grpcPort}`, grpc.credentials.createInsecure(), { 'grpc.enable_http_proxy': 0 });
    t.after(() => client.close());
    return client;
  };
  const config = clientFor('config.proto', 'config', 'ConfigService');
  const appConfig = clientFor('appconfig.proto', 'appConfig', 'AppConfigService');
  const capabilities = new grpc.Metadata();
  capabilities.set('x-lumex-capabilities', 'ssh-bhttp2');
  const call = (client, method) => new Promise((resolve, reject) => {
    let metadata;
    const rpc = client[method]({}, capabilities, { deadline: Date.now() + 1500 }, (error, value) => {
      if (error) return reject(error);
      resolve({ value, metadata });
    });
    rpc.on('metadata', value => { metadata = value; });
  });
  const bundle = async (expected, appearance = defaultAppearance(), lxprotoUrl) => {
    const { value, metadata } = await call(config, 'getMobileBundle');
    assert.ok(verify('sha256', Buffer.from(value.data), publicKey,
      Buffer.from(metadata.get('x-reply-sig')[0], 'base64')));
    const payload = JSON.parse(value.data);
    assert.equal(payload.checkUserEnabled, expected);
    assert.deepEqual(payload.checkUserAppearance, appearance);
    assert.equal(Object.hasOwn(payload, 'checkUserLxprotoUrl'), Boolean(lxprotoUrl));
    assert.equal(payload.checkUserLxprotoUrl, lxprotoUrl);
    assert.ok(!Object.hasOwn(payload, 'checkUserLxprotoToken'));
    // 5.0.53 lê os campos conhecidos do envelope e ignora extensões de aparência.
    const { profiles, theme, categories, endpoints, texts, checkUserEnabled } = payload;
    assert.ok([profiles, theme, categories, endpoints, texts].every(Array.isArray));
    assert.equal(checkUserEnabled, expected);
    // A opção não altera a lista de perfis nem ativa BHTTP v2 como transporte do CheckUser.
    assert.deepEqual(payload.profiles.map(profile => profile.mode), modes);
    const { value: legacy } = await call(appConfig, 'getAppConfig');
    assert.equal(legacy.data.find(row => row.name === 'CHECKUSER_ENABLED').bool_value, expected);
    assert.ok(!legacy.data.some(row => row.name === 'CHECKUSER_APPEARANCE'));
  };
  await bundle(false);
  const earlierHash = (await call(config, 'getHash')).value.hash;
  const response = await request('PUT', { checkUserEnabled: true }, initial.revision);
  assert.equal(response.status, 200);
  const enabled = await response.json();
  await bundle(true);
  assert.notEqual((await call(config, 'getHash')).value.hash, earlierHash);
  assert.equal((await request('PUT', { checkUserEnabled: false }, initial.revision)).status, 412);
  assert.equal((await request('PUT', { checkUserEnabled: 'false' }, enabled.revision)).status, 400);
  const beforeStyle = (await call(config, 'getHash')).value.hash;
  const appearance = { ...defaultAppearance(), preset: 'custom', font: 'serif', width: 91, minHeight: 342 };
  appearance.colors.username = '#ffd588';
  appearance.colors.limit = '#e8b6ff';
  const styled = await request('PUT', { checkUserEnabled: true, checkUserAppearance: appearance }, enabled.revision);
  assert.equal(styled.status, 200);
  const styledState = await styled.json();
  await bundle(true, appearance);
  assert.notEqual((await call(config, 'getHash')).value.hash, beforeStyle);

  const themes = await (await fetch(origin + '/api/app-themes', { headers: { Cookie } })).json();
  const themeEdit = await fetch(origin + '/api/app-themes', {
    method: 'POST',
    headers: { Cookie, 'Content-Type': 'application/json', 'If-Match': '"' + themes.revision + '"' },
    body: JSON.stringify({ name: 'Tema de teste', appConfigs: [{ name: 'CHECKUSER_APPEARANCE', type: 'STRING', value: 'não substitui' }] }),
  });
  assert.equal(themeEdit.status, 200, await themeEdit.clone().text());
  await bundle(true, appearance);
  const url = 'https://vpn.example.org:2053/v1/checkuser';
  const beforeLxproto = (await call(config, 'getHash')).value.hash;
  assert.equal((await request('PUT', { checkUserEnabled: true, checkUserLxprotoUrl: url }, styledState.revision, '')).status, 401);
  const endpoint = await request('PUT', { checkUserEnabled: true, checkUserLxprotoUrl: url }, styledState.revision);
  assert.equal(endpoint.status, 200);
  const endpointState = await endpoint.json();
  await bundle(true, appearance, url);
  assert.notEqual((await call(config, 'getHash')).value.hash, beforeLxproto);
  const disabled = await request('PUT', { checkUserEnabled: false }, endpointState.revision);
  assert.equal(disabled.status, 200);
  const disabledState = await disabled.json();
  assert.equal(disabledState.checkUserLxprotoUrl, url);
  await bundle(false, appearance);
  const cleared = await request('PUT', { checkUserEnabled: true, checkUserLxprotoUrl: null }, disabledState.revision);
  assert.equal(cleared.status, 200);
  await bundle(true, appearance);
});
