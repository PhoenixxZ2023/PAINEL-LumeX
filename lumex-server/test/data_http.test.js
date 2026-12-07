'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');
const { ensureReplyKey } = require('../src/reply_keys');

test('API autenticada não sobrescreve outra aba e restaura apenas backup válido', { timeout: 10_000 }, async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lumex-data-http-'));
  const setup = Object.fromEntries(['data', 'keys', 'certs'].map(name => {
    const dir = path.join(root, name);
    fs.mkdirSync(dir, { mode: 0o700 });
    return [name, dir];
  }));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const records = (...names) => names.map((name, index) => ({
    id: index + 1, name, status: 'ACTIVE', color: '#5b8cff', order: index,
  }));
  const before = records('Anterior');
  const categoryFile = path.join(setup.data, 'categories.json');
  fs.writeFileSync(categoryFile, JSON.stringify(before));
  ensureReplyKey(setup.keys, setup.certs);
  const socket = net.createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  const child = spawn(process.execPath, [path.join(__dirname, '../src/server.js')], {
    env: {
      ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('DT_'))),
      DT_PANEL_BIND: '127.0.0.1', DT_PANEL_PORT: String(port), DT_GRPC_PORT: '0', DT_TLS: '0',
      DT_DATA_DIR: setup.data, DT_KEYS_DIR: setup.keys, DT_CERTS_DIR: setup.certs,
      DT_PANEL_USER: 'teste', DT_PANEL_PASS: 'isolado-apenas-local', DT_LOG_FILE: path.join(root, 'server.log'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  t.after(() => child.kill());
  let logs = '';
  for (const source of [child.stdout, child.stderr]) source.on('data', chunk => { logs += chunk; });
  const origin = `http://127.0.0.1:${port}`;
  let login;
  for (let i = 0; i < 40 && !login; i++) {
    login = await fetch(origin + '/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'teste', password: 'isolado-apenas-local' }),
    }).catch(() => null);
    if (!login) await delay(60);
  }
  assert.equal(login?.status, 200, logs);
  const Cookie = login.headers.get('set-cookie').split(';')[0];
  const request = (resource, method = 'GET', data, revision) =>
    fetch(origin + '/api/' + resource, {
      method,
      headers: {
        Cookie,
        ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(revision ? { 'If-Match': `"${revision}"` } : {}),
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
  const get = async () => (await request('categories')).json();
  const tabA = await get();
  const tabB = await get();
  assert.deepEqual(tabA.data, before);
  assert.match(tabA.revision, /^[a-f0-9]{64}$/);
  assert.equal(tabB.revision, tabA.revision);

  assert.equal((await request('categories', 'PUT', { data: records('Sem revisão') })).status, 428);
  const writing = await request('categories', 'PUT', { data: records('Primeira aba') }, tabA.revision);
  assert.equal(writing.status, 200, await writing.clone().text());
  const { revision } = await writing.json();
  assert.notEqual(revision, tabA.revision);
  assert.equal((await request('categories', 'PUT', { data: records('Segunda aba') }, tabB.revision)).status, 412);
  assert.equal((await request('categories', 'PUT', { data: [null] }, revision)).status, 400);
  assert.deepEqual((await get()).data, records('Primeira aba'));

  const restoring = await request('categories/restore', 'POST', undefined, revision);
  assert.equal(restoring.status, 200, await restoring.clone().text());
  assert.deepEqual((await get()).data, before);

  fs.writeFileSync(categoryFile + '.bak', '{ JSON interrompido');
  const corrupt = await request('categories/restore', 'POST', undefined, (await get()).revision);
  assert.ok(corrupt.status >= 400);
  assert.deepEqual((await get()).data, before);
});
