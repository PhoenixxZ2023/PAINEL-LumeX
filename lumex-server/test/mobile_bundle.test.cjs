'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { once } = require('node:events');
const { spawn } = require('node:child_process');
const { setTimeout: delay } = require('node:timers/promises');
const { createPublicKey, verify } = require('node:crypto');
const grpc = require('@grpc/grpc-js');
const loader = require('@grpc/proto-loader');
const { ensureReplyKey } = require('../src/reply_keys');

// Valores independentes da implementação do servidor, conforme PanelClient 8.0.
const limit = 4 * 1024 * 1024;
const caps = 'ssh-hcr2,ssh-bhttp2,ssh-hcr-game,ssh-hcr-forjado,lx-protocols-602,lx-dns-603,lx-vps-610,lx-master-611';
const { ConfigService } = grpc.loadPackageDefinition(
  loader.loadSync(path.join(__dirname, '../protos/config.proto'))).com.app.config;
const wireSize = reply => ConfigService.service.GetMobileBundle.responseSerialize(reply).length;
const logo = value => [{ name: 'APP_LOGO', type: 'STRING', value }];
const password = 'teste-apenas-local';

async function server(t, initial = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lumex-sync-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const [data, keys, certs] = ['data', 'keys', 'certs'].map(name => {
    const dir = path.join(root, name);
    fs.mkdirSync(dir, { mode: 0o700 });
    return dir;
  });
  const key = createPublicKey({ key: ensureReplyKey(keys, certs), format: 'jwk' });
  const file = name => path.join(data, name + '.json');
  for (const [name, rows] of Object.entries(initial)) fs.writeFileSync(file(name), JSON.stringify(rows));
  const reservation = net.createServer().listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  const child = spawn(process.execPath, [path.join(__dirname, '../src/server.js')], {
    env: {
      ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('DT_'))),
      DT_PANEL_BIND: '127.0.0.1', DT_PANEL_PORT: String(port), DT_GRPC_PORT: '0', DT_TLS: '0',
      DT_DATA_DIR: data, DT_KEYS_DIR: keys, DT_CERTS_DIR: certs,
      DT_PANEL_PASS: password, DT_LOG_FILE: path.join(root, 'server.log'),
    },
  });
  t.after(() => child.kill());
  let logs = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { logs += chunk; });
  const origin = 'http://127.0.0.1:' + port;
  const ready = () => fetch(origin + '/readyz').then(r => r.status);
  for (let i = 0; i < 120 && child.exitCode === null; i++) {
    if (await ready().catch(() => false)) break;
    await delay(50);
  }
  assert.equal(child.exitCode, null, logs);
  const login = await fetch(origin + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password }),
  });
  assert.equal(login.status, 200, logs);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  async function api(resource, method = 'GET', body, revision, expected = 200) {
    const headers = { cookie, 'Content-Type': 'application/json' };
    if (revision) headers['If-Match'] = '"' + revision + '"';
    const res = await fetch(origin + '/api/' + resource, { method, headers, body: JSON.stringify(body) });
    const result = await res.json();
    assert.equal(res.status, expected, resource + ' ' + (result.error || ''));
    return result;
  }
  const { grpc: status } = await api('status');
  const client = new ConfigService('127.0.0.1:' + status.port, grpc.credentials.createInsecure(),
    { 'grpc.max_receive_message_length': limit });
  t.after(() => client.close());
  async function sync() {
    const md = new grpc.Metadata();
    md.set('x-lumex-install', 'a'.repeat(32) + '.800.none');
    md.set('x-lumex-capabilities', caps);
    let signature;
    const reply = await new Promise((resolve, reject) => {
      const call = client.getMobileBundle({}, md, { deadline: Date.now() + 5000 },
        (err, value) => err ? reject(err) : resolve(value));
      call.on('metadata', m => { signature = m.get('x-reply-sig')[0]; });
    });
    assert.ok(verify('sha256', Buffer.from(reply.data), key, Buffer.from(signature, 'base64')));
    return reply;
  }
  return { api, sync, ready, file };
}

test('4 MiB exatos passam no gRPC assinado. Um byte a mais preserva tema, revisão e backup', async t => {
  const vps = { id: 'vps-teste', host: 'vpn.example.org', active: true, port: 22, udp: 0,
    name: 'São Paulo', fingerprint: 'SHA256:' + 'A'.repeat(43), pool: 'br', priority: 1 };
  const { api, sync, ready, file } = await server(t, {
    configs: [{ id: 'hcr', mode: 'SSH_HCR2' }, { id: 'off', status: 'INACTIVE' }],
    vps: [vps], texts: [{ label: 'Olá', text: 'Conexão 🌎' }],
  });
  assert.equal(await ready(), 204);
  assert.deepEqual((await api('manage/summary')).devices, []);
  const first = JSON.parse((await sync()).data);
  assert.deepEqual(first.profiles.map(p => p.id), ['hcr', 'vps-vps-teste']);
  const prefix = 'data:image/png;base64,';
  first.theme = logo(prefix);
  // Perto de 4 MiB o campo data ocupa um byte de tag e quatro de comprimento.
  const exact = prefix + 'A'.repeat(limit - 5 - Buffer.byteLength(JSON.stringify(first)));
  const put = (v, rev, status) => api('app_configs', 'PUT', { data: logo(v) }, rev, status);
  const initial = await api('app_configs');
  const { revision } = await put(exact, initial.revision, 200);
  const result = await sync();
  assert.equal(wireSize(result), limit);
  assert.equal(Buffer.byteLength(result.data), limit - 5);
  assert.deepEqual((await api('manage/summary')).sync, { bytes: limit, limit, excess: 0 });
  const backup = fs.readFileSync(file('app_themes') + '.bak', 'utf8');
  const rejected = await put(exact + 'A', revision, 413);
  assert.deepEqual(rejected.sync, { bytes: limit + 1, limit, excess: 1 });
  assert.match(rejected.error, /4194305.*4194304.*1 byte/);
  assert.equal((await put(exact + 'á🌎', revision, 413)).sync.excess, 6);
  assert.equal((await api('app_configs')).revision, revision);
  assert.equal(fs.readFileSync(file('app_themes') + '.bak', 'utf8'), backup);
  assert.equal((await sync()).data, result.data);
  for (const [resource, body] of [
    ['vpn-performance', { gamer: false, dns: 'google-doh' }],
    ['vpn-recovery', { handover: false, wake: true, probe: false, interval: 15, failures: 3 }],
    ['checkuser', { checkUserEnabled: true, checkUserLxprotoUrl: 'https://vpn.example.org/v1/checkuser' }],
    ['vps', { current: password, data: [{ ...vps, name: 'São Paulo 2' }] }],
    ['categories', { data: [{ name: 'Nova' }] }],
    ['cdns', { data: [{ name: 'Novo' }] }],
  ]) {
    const rev = (await api(resource)).revision;
    await api(resource, 'PUT', body, rev, 413);
    assert.equal((await api(resource)).revision, rev);
  }
  assert.equal((await sync()).data, result.data);
});

test('rascunho, importação, restauração e tema inativo não substituem uma publicação válida', async t => {
  const { api, sync, file } = await server(t);
  const original = await sync();
  const { revision } = await api('configs');
  const rows = [{ id: 'large', mode: 'SSH_BHTTP2', name: 'Conexão', payload: 'A'.repeat(limit) }];
  await api('manage/draft', 'POST', { rows, id: null }, revision);
  const { draft } = await api('manage/summary');
  await api('manage/publish', 'POST', { id: draft.id }, revision, 413);
  await api('configs/import', 'POST', { data: rows }, revision, 413);
  fs.writeFileSync(file('configs') + '.bak', JSON.stringify(rows));
  await api('configs/restore', 'POST', {}, revision, 413);
  const state = await api('manage/summary');
  assert.deepEqual(state.draft, draft);
  assert.equal(state.revision, revision);
  assert.deepEqual(state.history, []);
  const gallery = await api('app-themes');
  const big = { name: 'Ainda em edição', appConfigs: logo('A'.repeat(limit)) };
  await api('app-themes/' + gallery.activeId, 'PUT', big, gallery.revision, 413);
  const saved = await api('app-themes/import', 'POST', big, gallery.revision);
  await api('app-themes/' + saved.id + '/activate', 'POST', {}, saved.revision, 413);
  assert.equal((await api('app-themes')).activeId, gallery.activeId);
  assert.equal((await sync()).data, original.data);
});

test('base antiga acima do limite fica sem prontidão até o administrador reduzir a publicação', async t => {
  const { api, ready, sync } = await server(t, {
    configs: [{ id: 'large', mode: 'SSH_HCR2', payload: 'A'.repeat(limit) }],
  });
  assert.equal(await ready(), 503);
  assert.ok((await api('manage/summary')).sync.excess > 0);
  await assert.rejects(sync(), err => err.code === grpc.status.RESOURCE_EXHAUSTED);
  await api('configs', 'PUT', { data: [], force: true }, (await api('configs')).revision);
  for (let i = 0; i < 50 && (await ready()) !== 204; i++) await delay(60);
  assert.equal(await ready(), 204);
  assert.deepEqual(JSON.parse((await sync()).data).profiles, []);
  const state = await api('manage/summary');
  await api('manage/restore', 'POST', { id: state.history[0].id }, state.revision, 413);
  assert.equal((await api('configs')).revision, state.revision);
});
