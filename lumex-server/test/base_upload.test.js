const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { BaseUpload } = require('../src/base_upload');

function setup(t, options) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumex-upload-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const apk = path.join(dir, 'apk');
  fs.mkdirSync(apk);
  fs.mkdirSync(path.join(dir, 'patch'));
  const data = Buffer.from('trusted fixture');
  const sha256 = createHash('sha256').update(data).digest('hex');
  fs.writeFileSync(path.join(dir, 'patch', 'stable-bases.json'), JSON.stringify({ '5.0.47': { sha256, bytes: data.length } }));
  const service = new BaseUpload({ _builderDir: () => dir, info: () => ({ requirements: { compiler: true } }) }, options);
  const name = path.join(apk, 'LumeX-VPN-5.0.47.apk');
  return { apk, data, service, name, sha256 };
}

test('publica somente após hash final, ignora nome do cliente e não substitui bases enviadas por FTP', async t => {
  const { apk, data, service, name, sha256 } = setup(t);
  const old = path.join(apk, 'LumeX-VPN-5.0.46.apk');
  fs.writeFileSync(old, 'old base');
  const { id } = service.start('admin', data.length);
  assert.throws(() => service.start('other', data.length), { status: 409 });
  await assert.rejects(service.append(id, 'other', 0, 3, [data.subarray(0, 3)]), { status: 404 });
  assert.deepEqual(await service.append(id, 'admin', 0, 3, [data.subarray(0, 3)]), { received: 3 });
  assert.equal(fs.existsSync(name), false);
  const result = await service.append(id, 'admin', 3, data.length - 3, [data.subarray(3)]);
  assert.equal(result.sha256, sha256);
  assert.deepEqual(fs.readFileSync(name), data);
  assert.equal(fs.readFileSync(old, 'utf8'), 'old base');
  assert.deepEqual(fs.readdirSync(apk).sort(), ['LumeX-VPN-5.0.46.apk', 'LumeX-VPN-5.0.47.apk']);

  const duplicate = service.start('admin', data.length);
  assert.equal((await service.append(duplicate.id, 'admin', 0, data.length, [data])).alreadyPresent, true);

  fs.writeFileSync(name, 'different FTP');
  const conflict = service.start('admin', data.length);
  await assert.rejects(service.append(conflict.id, 'admin', 0, data.length, [data]), { status: 409 });
  assert.equal(fs.readFileSync(name, 'utf8'), 'different FTP');
  assert.deepEqual(fs.readdirSync(apk).sort(), ['LumeX-VPN-5.0.46.apk', 'LumeX-VPN-5.0.47.apk']);
});

test('limite, tamanho incompleto, cancelamento e expiração não deixam arquivos parciais', async t => {
  const { apk, data, service } = setup(t, { idleMs: 50 });
  assert.throws(() => service.start('admin', 129 * 1024 * 1024), { status: 413 });
  const bad = service.start('admin', data.length);
  await assert.rejects(service.append(bad.id, 'admin', 0, data.length, [data.subarray(0, 2)]), { status: 400 });
  assert.deepEqual(fs.readdirSync(apk), []);
  const cancel = service.start('admin', data.length);
  assert.throws(() => service.cancel(cancel.id, 'other'), { status: 404 });
  service.cancel(cancel.id, 'admin');
  assert.deepEqual(fs.readdirSync(apk), []);
  service.start('admin', data.length);
  await delay(125);
  assert.deepEqual(fs.readdirSync(apk), []);
});
