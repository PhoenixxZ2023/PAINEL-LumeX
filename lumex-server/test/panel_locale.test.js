'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../public/panel-locale.js'), 'utf8');

function start(saved, mayNavigate = true) {
  const calls = [];
  const select = { value: '', addEventListener(type, fn) { if (type === 'change') this.change = fn; } };
  const ctx = { window: {}, NodeFilter: { SHOW_TEXT: 4 }, Event,
    localStorage: { getItem: () => saved, setItem: (k, v) => calls.push([k,v]) },
    location: { reload: () => calls.push('reload') },
    document: { documentElement: { querySelectorAll: () => [] },
      createTreeWalker: () => ({ nextNode: () => false }),
      getElementById: () => select, dispatchEvent: () => mayNavigate } };
  vm.runInNewContext(source, ctx);
  ctx.window.LumeXLocale.mount();
  return { select, calls, lang: ctx.document.documentElement.lang, locale: ctx.window.LumeXLocale };
}

test('PT-BR default and allowlisted localized UI labels', () => {
  assert.equal(start(null).lang, 'pt-BR');
  assert.equal(start('arbitrary').select.value, 'pt-BR');
  assert.equal(start('en').locale.t('Visão geral'), 'Overview');
  assert.equal(start('es').locale.t('Senha'), 'Contraseña');
  assert.equal(start('es').locale.t('fixture.example.com'), 'fixture.example.com');
  assert.equal(start('en').locale.loginError('Muitas tentativas. Tente novamente em 2 min.'), 'Too many attempts. Try again in 2 min.');
});

test('valid language persists; rejected or invalid language does not reload', () => {
  const canceled = start('pt-BR', false);
  canceled.select.value = 'en'; canceled.select.change();
  assert.equal(canceled.select.value, 'pt-BR');
  assert.deepEqual(canceled.calls, []);
  const selected = start('pt-BR');
  selected.select.value = 'en'; selected.select.change();
  assert.deepEqual(selected.calls, [['lumex-panel-locale', 'en'], 'reload']);
  selected.select.value = '<bad>'; selected.select.change();
  assert.equal(selected.calls.length, 2);
});
