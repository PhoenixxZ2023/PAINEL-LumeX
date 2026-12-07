'use strict';

const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const { PanelAuth } = require('../src/panel_auth');
const { ensureReplyKey } = require('../src/reply_keys');
const { signPayload } = require('../src/crypto');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lumex-hardening-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const keys = path.join(root, 'keys');
  const certs = path.join(root, 'certs');
  const data = path.join(root, 'data');
  for (const dir of [keys, certs, data]) fs.mkdirSync(dir);
  return { keys, certs, data, publicFile: path.join(certs, 'server_reply_key.json'), privateFile: path.join(keys, 'server_reply_key.pem') };
}

test('sem senha embutida; senha do ambiente e senha personalizada permanecem válidas', t => {
  const { data } = fixture(t);
  assert.equal(new PanelAuth({ dataDir: data }).verify('admin', 'admin1234'), false);
  assert.equal(new PanelAuth({ dataDir: data }).verify('admin', ''), false);
  const auth = new PanelAuth({ dataDir: data, defaultPass: 'original-local' });
  assert.equal(auth.verify('admin', 'original-local'), true);
  auth.changePassword('original-local', 'personalizada-local');
  assert.equal(new PanelAuth({ dataDir: data }).verify('admin', 'personalizada-local'), true);
});

test('recupera o JSON público sem alterar o PEM, inclusive quando o PEM é legado', t => {
  const { keys, certs, publicFile, privateFile } = fixture(t);
  const original = ensureReplyKey(keys, certs);
  const pem = fs.readFileSync(privateFile);
  const legacy = path.join(keys, 'reply_private.pem');
  fs.renameSync(privateFile, legacy);
  fs.unlinkSync(publicFile);
  assert.deepEqual(ensureReplyKey(keys, certs), original);
  assert.deepEqual(fs.readFileSync(legacy), pem);
  assert.equal(fs.existsSync(privateFile), false);
  assert.deepEqual(JSON.parse(fs.readFileSync(publicFile)), original);
});

test('recusa material faltante ou incompatível em vez de girar as chaves', t => {
  const { keys, certs, publicFile, privateFile } = fixture(t);
  ensureReplyKey(keys, certs);
  const pem = fs.readFileSync(privateFile);
  const publicData = fs.readFileSync(publicFile);
  fs.unlinkSync(privateFile);
  assert.throws(() => ensureReplyKey(keys, certs), /Restaure/);
  assert.deepEqual(fs.readFileSync(publicFile), publicData);
  assert.equal(fs.existsSync(privateFile), false);
  fs.writeFileSync(privateFile, pem);
  fs.writeFileSync(publicFile, '{}');
  assert.throws(() => ensureReplyKey(keys, certs), /não corresponde/);
  assert.deepEqual(fs.readFileSync(privateFile), pem);
  assert.throws(() => signPayload('dados', null), /ausente/);
});

async function freePort() {
  const socket = net.createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return port;
}

function launch(t, f, port, extra = {}) {
  const child = spawn(process.execPath, [path.join(__dirname, '../src/server.js')], {
    env: {
      ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('DT_'))),
      DT_PANEL_PORT: String(port), DT_GRPC_PORT: '0', DT_TLS: '0', DT_PANEL_PASS: 'senha-local-teste',
      DT_CERTS_DIR: f.certs, DT_KEYS_DIR: f.keys, DT_DATA_DIR: f.data, ...extra,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => child.kill());
  let logs = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', d => { logs += d; });
  return { child, logs: () => logs };
}

test('só anuncia prontidão após sincronização assinada e, no modo HTTPS, exige proxy seguro', { timeout: 10000 }, async t => {
  const f = fixture(t);
  ensureReplyKey(f.keys, f.certs);
  const port = await freePort();
  const { child, logs } = launch(t, f, port, { DT_PANEL_HTTPS_ONLY: '1' });
  const origin = `http://127.0.0.1:${port}`;
  let ready;
  for (let i = 0; i < 50; i++) {
    ready = await fetch(origin + '/readyz').catch(() => null);
    if (ready?.status === 204) break;
    await delay(60);
  }
  assert.equal(ready?.status, 204, logs());
  assert.match(execFileSync(process.execPath, [path.join(__dirname, '../src/check_ready.js'), String(child.pid)], {
    encoding: 'utf8', timeout: 2500,
  }), /sincronização gRPC assinada/);
  assert.equal((await fetch(origin)).status, 403);
  const login = await fetch(origin + '/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-Proto': 'https' },
    body: JSON.stringify({ username: 'admin', password: 'senha-local-teste' }),
  });
  assert.equal(login.status, 200);
  assert.match(login.headers.get('set-cookie'), /; Secure/);
});

test('servidor não sobe com o JSON público divergente', { timeout: 6000 }, async t => {
  const f = fixture(t);
  ensureReplyKey(f.keys, f.certs);
  fs.writeFileSync(f.publicFile, '{}');
  const { child, logs } = launch(t, f, await freePort());
  const [code] = await once(child, 'close');
  assert.notEqual(code, 0);
  assert.match(logs(), /não corresponde à chave privada/);
});
