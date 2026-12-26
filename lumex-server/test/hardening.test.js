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

test('perfis HCR 2.0 e BHTTP v2 aparecem apenas para clientes que os anunciam, nas duas respostas assinadas', { timeout: 10000 }, async t => {
  const grpc = require('@grpc/grpc-js');
  const loader = require('@grpc/proto-loader');
  const { createPublicKey, verify } = require('node:crypto');
  const f = fixture(t);
  ensureReplyKey(f.keys, f.certs);
  const publicKey = createPublicKey(fs.readFileSync(f.privateFile));
  const grpcPort = await freePort();
  const panelPort = await freePort();
  fs.writeFileSync(path.join(f.data, 'configs.json'), JSON.stringify([
    { id: 'legacy', name: 'SSH direto', mode: 'SSH_DIRECT', status: 'ACTIVE' },
    { id: 'hcr', name: 'HCR', mode: 'SSH_HCR2', status: 'ACTIVE', hcr_transport: 'plain', auth: { username: 'fixture', password: 'not-for-sync' } },
    { id: 'bhttp1', name: 'BHTTP', mode: 'SSH_BHTTP', status: 'ACTIVE' },
    { id: 'bhttp2', name: 'BHTTP v2', mode: 'SSH_BHTTP2', status: 'ACTIVE', username: 'fixture', password: 'not-for-sync' },
    { id: 'turbo', name: 'HCR TURBO local', mode: 'SSH_HCR_TURBO', status: 'ACTIVE', server: { host: '10.0.2.2', port: 18880 }, auth: { username: 'fixture', password: 'not-for-sync' } },
    { id: 'turbo-public', name: 'HCR TURBO externo', mode: 'SSH_HCR_TURBO', status: 'ACTIVE', server: { host: '192.0.2.1', port: 18880 } },
    { id: 'game', name: 'HCR GAME', mode: ' ssh_hcr_game ', status: 'ACTIVE', server: { host: 'vpn.example.test', port: 80 }, hcr_transport: 'plain', ssh_host_key_algorithm: 'ecdsa', ssh_fingerprint: 'SHA256:' + 'A'.repeat(43), udp_port: 0, auth: { username: 'fixture', password: 'not-for-sync' } },
    { id: 'forjado', name: 'HCR FORJADO', mode: ' ssh_hcr_forjado ', status: 'ACTIVE', server: { host: 'forjado.example.test', port: 18080 }, ssh_host_key_algorithm: 'ed25519', ssh_fingerprint: 'SHA256:' + 'A'.repeat(43), auth: { username: 'fixture', password: 'not-for-sync' } },
    { id: 'game-off', name: 'HCR GAME inativo', mode: 'SSH_HCR_GAME', status: 'INACTIVE', server: { host: 'vpn.example.test', port: 80 } },
    { id: 'off2', name: 'BHTTP v2 inativo', type: 'SSH_BHTTP2', status: 'INACTIVE' },
    { id: 'off', name: 'HCR inativo', type: 'SSH_HCR2', status: 'INACTIVE' },
    { id: 'dns-pin', name: 'DNSTT fixado', mode: 'DNSTT', status: 'ACTIVE',
      ssh_fingerprint: ' SHA256:' + 'A'.repeat(43) + ' ', public_key: 'b'.repeat(64) },
    { id: 'dns-legacy', name: 'DNSTT antigo', mode: 'DNSTT', status: 'ACTIVE' },
  ]));
  launch(t, f, panelPort, { DT_GRPC_PORT: String(grpcPort) });
  const def = loader.loadSync(path.join(__dirname, '../protos/config.proto'));
  const { ConfigService } = grpc.loadPackageDefinition(def).com.app.config;
  const client = new ConfigService('127.0.0.1:' + grpcPort, grpc.credentials.createInsecure());
  t.after(() => client.close());
  await new Promise((resolve, reject) =>
    client.waitForReady(new Date(Date.now() + 4000), error => error ? reject(error) : resolve()));
  function get(method, capability) {
    return new Promise((resolve, reject) => {
      const md = new grpc.Metadata();
      if (capability) md.set('x-lumex-capabilities', capability);
      let sig;
      const call = client[method]({}, md, { deadline: Date.now() + 2000 }, (error, reply) => {
        if (error) { reject(error); return; }
        try {
          const data = Buffer.from(reply.data);
          assert.ok(sig, 'missing signature');
          assert.ok(verify('sha256', data, publicKey, Buffer.from(sig, 'base64')), 'invalid signature');
          assert.ok(!data.includes('not-for-sync'));
          const parsed = JSON.parse(data);
          const profiles = parsed.profiles || parsed;
          const game = profiles.find(x => x.id === 'game');
          if (game) {
            assert.equal(game.mode, 'SSH_HCR_GAME');
            assert.deepEqual(game.server, { host: 'vpn.example.test', port: 80 });
            assert.equal(game.ssh_host_key_algorithm, 'ecdsa');
            assert.equal(game.udp_port, 0);
            assert.equal(game.auth, undefined);
          }
          const forjado = profiles.find(x => x.id === 'forjado');
          if (forjado) {
            assert.equal(forjado.mode, 'SSH_HCR_FORJADO');
            assert.deepEqual(forjado.server, { host: 'forjado.example.test', port: 18080 });
            assert.equal(forjado.hcr_transport, 'plain');
            assert.equal(forjado.ssh_host_key_algorithm, 'ed25519');
            assert.equal(forjado.udp_port, 0);
            assert.equal(forjado.auth, undefined);
          }
          const dns = profiles.find(x => x.id === 'dns-pin');
          assert.equal(dns.ssh_fingerprint, 'SHA256:' + 'A'.repeat(43));
          assert.equal(dns.public_key, 'b'.repeat(64));
          assert.ok(profiles.find(x => x.id === 'dns-legacy'));
          resolve(profiles.filter(x => !['dns-pin', 'dns-legacy'].includes(x.id)).map(x => x.id));
        } catch (err) { reject(err); }
      });
      call.on('metadata', headers => { [sig] = headers.get('x-reply-sig'); });
    });
  }
  for (const method of ['GetConfig', 'GetMobileBundle']) {
    assert.deepEqual(await get(method), ['legacy', 'bhttp1']);
    assert.deepEqual(await get(method, 'ssh-hcr20, ssh-bhttp20'), ['legacy', 'bhttp1']);
    assert.deepEqual(await get(method, 'other, ssh-hcr2'), ['legacy', 'hcr', 'bhttp1']);
    assert.deepEqual(await get(method, 'ssh-bhttp2'), ['legacy', 'bhttp1', 'bhttp2']);
    assert.deepEqual(await get(method, 'ssh-hcr2, ssh-bhttp2'), ['legacy', 'hcr', 'bhttp1', 'bhttp2']);
    assert.deepEqual(await get(method, 'ssh-hcr-turbo-lab'), ['legacy', 'bhttp1', 'turbo']);
    assert.deepEqual(await get(method, 'ssh-hcr-game'), ['legacy', 'bhttp1', 'game']);
    assert.deepEqual(await get(method, 'ssh-hcr-forjado'), ['legacy', 'bhttp1', 'forjado']);
    assert.deepEqual(await get(method, 'ssh-hcr2,ssh-hcr-game,ssh-hcr-forjado'), ['legacy', 'hcr', 'bhttp1', 'game', 'forjado']);
    assert.deepEqual(await get(method, 'ssh-hcr2,ssh-hcr-game'), ['legacy', 'hcr', 'bhttp1', 'game']);
    assert.deepEqual(await get(method, 'ssh-hcr2, ssh-bhttp2, ssh-hcr-turbo-lab'), ['legacy', 'hcr', 'bhttp1', 'bhttp2', 'turbo']);
  }
  assert.equal(require('../src/schema').modes.SSH_HCR2.label, 'SSH HCR 2.0');
  assert.equal(require('../src/schema').modes.SSH_BHTTP2.label, 'SSH BHTTP v2');
});


for (const [mode, label] of [['SSH_HCR_GAME', 'HCR GAME'], ['SSH_HCR_FORJADO', 'HCR FORJADO']])
test(label + ' aparece no seletor e valida host, porta, chave e transporte sem alterar HCR 2.0', () => {
  const { modes } = require('../src/schema');
  const { validateRows } = require('../src/json_store');
  assert.equal(modes[mode].label, label);
  assert.equal(modes.SSH_HCR2.label, 'SSH HCR 2.0');
  const profile = { mode, server: { host: 'vpn.example.test', port: 80 },
    ssh_fingerprint: 'SHA256:' + 'A'.repeat(43), ssh_host_key_algorithm: 'ecdsa', hcr_transport: 'plain', udp_port: 0 };
  assert.doesNotThrow(() => validateRows('configs', [profile, { mode: 'SSH_HCR2' }]));
  for (const [key, invalid] of [
    ['ssh_fingerprint', ''], ['ssh_host_key_algorithm', 'other'], ['hcr_transport', 'insecure'],
    ['udp_port', -1], ['server', { host: 'https://vpn.example.test', port: 80 }],
    ['server', { host: 'vpn.example.test', port: 0 }],
  ]) assert.throws(() => validateRows('configs', [{...profile, [key]: invalid}]), /inválido/);
});


test('DNSTT expõe fingerprint SSH separado da chave DNSTT e aceita somente formato SHA256 válido', () => {
  const { modes } = require('../src/schema');
  const { validateRows } = require('../src/json_store');
  const fields = modes.DNSTT.groups.flatMap(([, fields]) => fields);
  assert.equal(fields.filter(f => f.k === 'ssh_fingerprint').length, 1);
  assert.equal(fields.filter(f => f.k === 'public_key').length, 1);
  const fingerprint = 'SHA256:' + 'A'.repeat(43);
  assert.doesNotThrow(() => validateRows('configs', [
    { mode: 'DNSTT', ssh_fingerprint: fingerprint, public_key: 'b'.repeat(64) },
    { mode: 'DNSTT' }, // não bloquear a edição de outros perfis antigos
  ]));
  for (const invalid of ['b'.repeat(64), 'SHA256:curto', 123, {}]) {
    assert.throws(() => validateRows('configs', [{ mode: 'DNSTT', ssh_fingerprint: invalid }]), /ssh_fingerprint/);
  }
});

test('DRAGON DNSST editor validates keys separately and does not change DNSTT', () => {
  const { modes } = require('../src/schema');
  const { validateRows } = require('../src/json_store');
  const row = { mode: 'DRAGON_DNSST', resolver: '192.0.2.53', nameserver: 'd.example.test', public_key: '1'.repeat(64), ssh_fingerprint: 'SHA256:'+'B'.repeat(43) };
  const fields = modes.DRAGON_DNSST.groups.flatMap(([, f]) => f).map(f => f.k);
  assert.equal(modes.DRAGON_DNSST.label, 'DRAGON DNSST');
  assert.ok(fields.includes('public_key') && fields.includes('ssh_fingerprint'));
  assert.ok(!fields.includes('username') && !fields.includes('password'));
  assert.doesNotThrow(() => validateRows('configs', [row, { mode: 'DNSTT' }]));
  for (const [key, val] of [['resolver', '::1'], ['resolver', '192.0.2.53:65536'],
    ['nameserver', 'https://d.example.test'], ['public_key', row.ssh_fingerprint], ['ssh_fingerprint', row.public_key], ['ssh_fingerprint', '']]) {
    assert.throws(() => validateRows('configs', [{ ...row, [key]: val }]), new RegExp(key));
  }
});

for (const enabled of [false, true])
test('DRAGON DNSST assinada, validada e isolada: flag '+enabled, { timeout: 10000 }, async t => {
  const grpc = require('@grpc/grpc-js');
  const loader = require('@grpc/proto-loader');
  const { createPublicKey, verify } = require('node:crypto');
  const f = fixture(t);
  ensureReplyKey(f.keys, f.certs);
  const publicKey = createPublicKey(fs.readFileSync(f.privateFile));
  const grpcPort = await freePort();
  const row = { id: 'dragon', mode: 'DRAGON_DNSST', status: 'ACTIVE', resolver: '192.0.2.53', nameserver: 'D.example.test',
    public_key: 'A'.repeat(64), ssh_fingerprint: 'SHA256:'+'B'.repeat(43), auth: { password: 'fixture-secret' } };
  fs.writeFileSync(path.join(f.data, 'configs.json'), JSON.stringify([
    { id: 'old', mode: 'DNSTT' }, row,
    { ...row, id: 'invalid', ssh_fingerprint: '' },
    { ...row, id: 'inactive', status: 'INACTIVE' },
  ]));
  launch(t, f, await freePort(), { DT_GRPC_PORT: String(grpcPort), DT_DRAGON_DNSST_ENABLED: enabled ? '1' : '0' });
  const { ConfigService } = grpc.loadPackageDefinition(
    loader.loadSync(path.join(__dirname, '../protos/config.proto'))).com.app.config;
  const client = new ConfigService('127.0.0.1:' + grpcPort, grpc.credentials.createInsecure());
  t.after(() => client.close());
  await new Promise((resolve, reject) => client.waitForReady(Date.now() + 4000, e => e ? reject(e) : resolve()));
  async function get(method, cap) {
    const md = new grpc.Metadata();
    if (cap) md.set('x-lumex-capabilities', cap);
    return new Promise((resolve, reject) => {
      let sig;
      const call = client[method]({}, md, { deadline: Date.now() + 2000 }, (err, reply) => {
        if (err) return reject(err);
        try {
          assert.ok(sig && verify('sha256', Buffer.from(reply.data), publicKey, Buffer.from(sig, 'base64')));
          assert.ok(!reply.data.includes('fixture-secret'));
          const json = JSON.parse(reply.data);
          resolve(json.profiles || json);
        } catch (e) { reject(e); }
      });
      call.on('metadata', m => { [sig] = m.get('x-reply-sig'); });
    });
  }
  for (const method of ['GetConfig', 'GetMobileBundle']) {
    assert.deepEqual((await get(method, '')).map(r => r.id), ['old']);
    assert.deepEqual((await get(method, 'dragon-dnsst-old')).map(r => r.id), ['old']);
    const all = await get(method, 'other, dragon-dnsst');
    assert.deepEqual(all.map(r => r.id), enabled ? ['old', 'dragon'] : ['old']);
    if (enabled) {
      const [, actual] = all;
      assert.equal(actual.resolver, '192.0.2.53:53');
      assert.equal(actual.nameserver, 'd.example.test');
      assert.equal(actual.public_key, 'a'.repeat(64));
      assert.equal(actual.ssh_fingerprint, row.ssh_fingerprint);
      assert.equal(actual.type, 'DRAGON_DNSST');
      assert.equal(actual.auth, undefined);
    }
  }
});
