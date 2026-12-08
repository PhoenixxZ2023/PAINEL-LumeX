'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { labels, prepare } = require('../public/app-text-import.js');

test('importa apenas os dez rótulos usados pelo LumeX, preserva existentes', () => {
  const existing = [{ label: 'LBL_BTN_START', text: 'Conectar editado' }];
  const input = [
    { label: 'LBL_BTN_START', text: 'INICIAR' },
    { label: 'LBL_BTN_STOP', text: 'PARAR' },
    { label: 'LBL_RECORD', text: 'REGISTRO' },
    { label: 'LBL_USERNAME', text: ' Nome de usuário ' },
    { label: 'LBL_PASSWORD', text: 'Senha' },
    { label: 'LBL_PASSWORD', text: 'duplicado' },
    { label: 'LBL_STATE_UNKNOWN', text: 'Desconhecido' },
  ];
  assert.equal(Object.keys(labels).length, 10);
  const result = prepare({ texts: input }, existing);
  assert.deepEqual(result.additions.map(row => row.text), ['PARAR', 'REGISTRO', 'Nome de usuário', 'Senha']);
  assert.equal(result.skipped, 1);
  assert.equal(result.preserved, 2);
  assert.equal(existing[0].text, 'Conectar editado');
});

test('ignora HTML, parâmetros, controles e rótulos longos sem remover nada', () => {
  const values = ['<b>Parar</b>', 'Olá {name}', '%1$s', 'antes\u2028depois', '\ntexto', 'a'.repeat(81), '   ', null];
  const result = prepare(values.map(text => ({ label: 'LBL_BTN_STOP', text })), []);
  assert.deepEqual(result, { additions: [], skipped: values.length, preserved: 0 });
  assert.throws(() => prepare({ nope: [] }, []), /lista de textos/);
  assert.deepEqual(prepare([], [{ label: 'LBL_BTN_STOP', text: 'Pare' }]).additions, []);
});

test('aceita os cinco estados e controles adicionais, sem importar rótulos não suportados', () => {
  const labels = ['LBL_STATE_CONNECTED','LBL_STATE_DISCONNECTED','LBL_STATE_CONNECTING','LBL_SERVERS','LBL_REFRESH'];
  const rows = labels.map(label => ({ label, text: 'Personalizado' }));
  const result = prepare([...rows, { label: 'LBL_STATE_STOPPING', text: 'parando' }], [rows[0]]);
  assert.deepEqual(result, { additions: rows.slice(1), skipped: 1, preserved: 1 });
});
