'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = name => fs.readFileSync(path.join(__dirname, '../public', name), 'utf8');
const app = read('app.js');
const start = app.indexOf("const metrics = $('#lx-metrics',editor)");
const end = app.indexOf("const report = $('#lx-summary',editor)", start);
const sample = 'LX8 inicio=1200 quedas=1 rede=0 voltas=1 ultima=2600 p50=2600 p95=2600 ssh=600';

// Executa o leitor LX8 e o dicionário reais, sem iniciar o servidor ou enviar o resumo.
function reader(language) {
  assert.ok(start >= 0 && end > start);
  const element = () => ({
    children: [],
    append(...items) { this.children.push(...items); },
    replaceChildren() { this.children = []; this.textContent = ''; },
    addEventListener(event, handler) { this[event] = handler; },
  });
  const metrics = element(), results = element();
  const ctx = {
    window: {}, localStorage: { getItem: () => language },
    document: { documentElement: {}, createElement: element },
    editor: {}, $: id => ({ '#lx-metrics': metrics, '#lx-results': results })[id],
  };
  vm.runInNewContext(read('panel-locale.js'), ctx);
  ctx.t = ctx.window.LumeXLocale.t;
  vm.runInNewContext(app.slice(start, end), ctx);
  return value => {
    metrics.value = value;
    metrics.input();
    return results;
  };
}

test('LX8 mantém os oito campos e identifica rede como primeiro sinal', () => {
  for (const [language, label] of [['pt-BR', 'Rede como primeiro sinal'],
    ['en', 'Network reported first'], ['es', 'Red como primera señal']]) {
    const parse = reader(language);
    for (const network of ['0', '1']) {
      const cells = parse(sample.replace('rede=0', 'rede=' + network)).children[0].children;
      assert.equal(cells[4].textContent, label);
      assert.deepEqual(cells.filter((_, i) => i % 2).map(cell => cell.textContent),
        ['1200 ms', '1', network, '1', '2600 ms', '2600 ms', '2600 ms', '600 ms']);
    }
  }
});

test('LX8 recusa rede maior que quedas e campos extras', () => {
  const parse = reader('pt-BR');
  for (const bad of [sample.replace('rede=0', 'rede=2'), sample + ' extra=0']) {
    assert.match(parse(bad).textContent, /inválido/);
  }
});
