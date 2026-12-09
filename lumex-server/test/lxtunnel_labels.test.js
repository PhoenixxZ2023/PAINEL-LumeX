const test = require('node:test');
const assert = require('node:assert/strict');
const { modes } = require('../src/schema');

test('LXTUNNEL muda apenas o nome exibido, mantendo as três chaves de conexão', () => {
  for (const transport of ['TCP', 'BHTTP', 'XHTTP']) {
    assert.equal(modes['DTPROTO_' + transport].label, 'LXTUNNEL · ' + transport);
    assert.equal(modes['LXTUNNEL_' + transport], undefined);
  }
  assert.equal(modes.SSH_BHTTP.label, 'SSH BHTTP');
});
