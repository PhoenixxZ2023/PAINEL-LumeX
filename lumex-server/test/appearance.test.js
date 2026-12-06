const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const { PanelAuth } = require('../src/panel_auth');

const script = fs.readFileSync(path.join(__dirname, '../public/appearance.js'), 'utf8');

function start({ saved, dark = false, blocked = false, login = false } = {}) {
  const select = new EventTarget();
  const media = Object.assign(new EventTarget(), { matches: dark });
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
    theme, select, firstPaint, saved: () => saved,
    choose(value) {
      select.value = value;
      select.dispatchEvent(new Event('change'));
    },
    changeSystem(matches) {
      media.matches = matches;
      media.dispatchEvent(new Event('change'));
    },
    changeOtherTab(value, key = 'lumex.panel.appearance') {
      saved = value;
      window.dispatchEvent(Object.assign(new Event('storage'), { key }));
    },
  };
}

test('Sistema é o padrão e acompanha mudanças sem recarregar', () => {
  const panel = start({ saved: 'invalid', dark: true });
  assert.equal(panel.firstPaint, 'dark');
  assert.equal(panel.select.value, 'system');
  panel.changeSystem(false);
  assert.equal(panel.theme(), 'light');
});

test('Claro e Escuro prevalecem sobre o sistema e a preferência é persistida', () => {
  const panel = start({ saved: 'light', dark: true });
  assert.equal(panel.firstPaint, 'light');
  panel.choose('dark');
  assert.equal(panel.saved(), 'dark');
  panel.changeSystem(false);
  assert.equal(panel.theme(), 'dark');
  panel.choose('system');
  assert.equal(panel.saved(), 'system');
  assert.equal(panel.theme(), 'light');
  panel.changeOtherTab('dark', 'unrelated-setting');
  assert.equal(panel.theme(), 'light');
  panel.changeOtherTab('dark');
  assert.equal(panel.select.value, 'dark');
  assert.equal(panel.theme(), 'dark');
});

test('Login usa a mesma aparência e o seletor funciona sem armazenamento', () => {
  assert.equal(start({ saved: 'dark', login: true }).firstPaint, 'dark');
  const panel = start({ blocked: true });
  panel.choose('dark');
  assert.equal(panel.theme(), 'dark');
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
