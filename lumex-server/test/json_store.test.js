'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { snapshot, requireRevision, writeAtomic, commit, parse, isRowList, validateRows } = require('../src/json_store');
const { ThemeStore } = require('../src/themes');

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumex-data-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('atomic replacement stores old bytes as the backup with private permissions', t => {
  const dir = temp(t);
  const file = path.join(dir, 'configs.json');
  const original = '[{"id":1,"name":"Antes"}]\\n'.replace('\\n', '\n');
  writeAtomic(file, original);
  const old = snapshot(file);
  const revision = commit(file, old, [{ id: 1, name: 'Depois' }], true);
  assert.notEqual(revision, old.revision);
  assert.equal(snapshot(file + '.bak').raw, original);
  assert.deepEqual(parse(snapshot(file), [], isRowList), [{ id: 1, name: 'Depois' }]);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.equal(fs.statSync(file + '.bak').mode & 0o777, 0o600);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['configs.json', 'configs.json.bak']);
  assert.throws(() => requireRevision('"' + old.revision + '"', revision), { status: 412 });
  assert.throws(() => requireRevision(undefined, revision), { status: 428 });
});

test('structured data validation keeps legacy modes/layouts and rejects malformed records', () => {
  assert.doesNotThrow(() => validateRows('configs', [{
    id: 4, name: 'Antigo', mode: 'MODO_PERSONALIZADO', category: 4,
    host: 'example.test', server: { host: 'example.test', port: '443' },
    dns: ['1.1.1.1'], arbitraryClientOption: { legacy: true },
  }]));
  assert.doesNotThrow(() => validateRows('app_configs', [
    { name: 'APP_LAYOUT_WEBVIEW', type: 'HTML', value: '<main>Olá</main>' },
    { name: 'APP_LAYOUT_WEBVIEW_ENABLED', type: 'BOOLEAN', value: true },
  ]));
  assert.throws(() => validateRows('configs', [null]), { status: 400 });
  assert.throws(() => validateRows('configs', [{ server: { port: 65536 } }]), { status: 400 });
  assert.throws(() => validateRows('texts', [{ text: {} }]), { status: 400 });
  assert.throws(() => validateRows('app_configs', [{ type: 'HTML', value: '' }]), { status: 400 });
});

test('theme edits share a revision, retain a gallery backup, and serve the active theme', t => {
  const dir = temp(t);
  const appConfigsFile = path.join(dir, 'app_configs.json');
  writeAtomic(appConfigsFile, '[{"name":"APP_HOME_URL","type":"STRING","value":"https://example.test/"}]');
  const store = new ThemeStore({ dataDir: dir });
  const { revision, activeId } = store.list();
  assert.equal(store.get(activeId).revision, revision);
  const created = store.create({ name: 'Segundo' }, '"' + revision + '"');
  assert.throws(() => store.update(activeId, { name: 'Desatualizado' }, '"' + revision + '"'), { status: 412 });
  assert.equal(store.get(activeId).name, 'Tema Padrão');
  const activated = store.activate(created.id, '"' + created.revision + '"');
  assert.equal(activated.activeId, created.id);
  const configs = [{ name: 'NOVO_TEXT', type: 'STRING', value: 'Olá' }];
  const next = store.updateActive(configs, '"' + activated.revision + '"');
  assert.deepEqual(store.getActiveConfigs(), configs);
  assert.deepEqual(JSON.parse(fs.readFileSync(appConfigsFile)), configs);
  assert.ok(fs.existsSync(path.join(dir, 'app_themes.json.bak')));
  assert.notEqual(store.restoreActive('"' + next + '"').revision, next);
  assert.equal(store.getActiveConfigs()[0].name, 'APP_HOME_URL');
});

test('corrupt data is never silently replaced with defaults', t => {
  const dir = temp(t);
  const file = path.join(dir, 'app_themes.json');
  writeAtomic(file, '{oops');
  const store = new ThemeStore({ dataDir: dir });
  const before = snapshot(file);
  assert.throws(() => store.list(), { status: 422, revision: before.revision });
  assert.equal(snapshot(file).raw, '{oops');
});
