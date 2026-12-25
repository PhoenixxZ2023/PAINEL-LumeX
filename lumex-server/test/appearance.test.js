const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const { PanelAuth } = require('../src/panel_auth');

const script = fs.readFileSync(path.join(__dirname, '../public/appearance.js'), 'utf8');

function start({ saved, dark = false, blocked = false, login = false } = {}) {
  const select = new EventTarget();
  const media = Object.assign(new EventTarget(), { matches: !dark });
  const window = Object.assign(new EventTarget(), { matchMedia: () => media });
  const document = Object.assign(new EventTarget(), {
    documentElement: { dataset: {} },
    getElementById: () => login ? null : select,
  });
  function checkStorage() {
    if (blocked) throw new Error('Storage indisponível');
  }
  vm.runInNewContext(script, {
    window, document,
    localStorage: {
      getItem() { checkStorage(); return saved; },
      setItem(key, value) { checkStorage(); saved = value; },
    },
  });
  const theme = () => document.documentElement.dataset.panelTheme;
  const firstPaint = theme();
  document.dispatchEvent(new Event('DOMContentLoaded'));
  return {
    theme, select, firstPaint, skin: () => document.documentElement.dataset.panelSkin, saved: () => saved,
    choose(value) {
      select.value = value;
      select.dispatchEvent(new Event('change'));
    },
    changeOtherTab(value, key = 'lumex.panel.appearance') {
      saved = value;
      window.dispatchEvent(Object.assign(new Event('storage'), { key }));
    },
  };
}

test('Carbono por padrão e preferências anteriores', () => {
  for (const saved of [undefined, 'invalid', 'dark']) assert.equal(start({ saved }).skin(), 'carbono');
  assert.equal(start({ saved: 'light' }).skin(), 'essencial');
  assert.equal(start({ saved: 'system', dark: true }).skin(), 'carbono');
  assert.equal(start({ saved: 'system' }).skin(), 'essencial');
});

test('Três temas persistem e sincronizam entre abas', () => {
  const panel = start();
  for (const skin of ['orbita', 'essencial', 'carbono']) {
    panel.choose(skin);
    assert.equal(panel.saved(), skin);
    assert.equal(panel.skin(), skin);
    assert.equal(panel.theme(), skin === 'essencial' ? 'light' : 'dark');
  }
  panel.changeOtherTab('orbita', 'unrelated');
  assert.equal(panel.skin(), 'carbono');
  panel.changeOtherTab('orbita');
  assert.equal(panel.select.value, 'orbita');
  assert.equal(panel.skin(), 'orbita');
});

test('Login herda o tema e o seletor funciona sem armazenamento', () => {
  assert.equal(start({ saved: 'essencial', login: true }).firstPaint, 'light');
  assert.equal(start({ saved: 'orbita', login: true }).skin(), 'orbita');
  const panel = start({ blocked: true });
  panel.choose('essencial');
  assert.equal(panel.theme(), 'light');
});

test('Somente o script estático de aparência passa sem autenticação', () => {
  const auth = new PanelAuth({ dataDir: '/unused' });
  const middleware = auth.middleware('/login.html');
  const ignore = () => assert.fail('A rota não deveria responder com HTML');
  middleware({ path: '/appearance.js' }, { sendFile: ignore }, () => {});
  middleware({ path: '/app.js', headers: {} }, {
    sendFile: file => assert.equal(file, '/login.html'),
  }, () => assert.fail('O script do painel deve permanecer protegido'));
});
