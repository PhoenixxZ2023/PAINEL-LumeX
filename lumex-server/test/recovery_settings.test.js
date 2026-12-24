const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { RecoverySettings } = require('../src/recovery_settings');
test('política de recuperação com validação e revisão', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumex-recovery-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const settings = new RecoverySettings(dir);
  const { revision, ...initial } = settings.read();
  assert.equal(initial.probe,false);
  const next = {...initial,probe:true,interval:30};
  const header = '"' + revision + '"';
  for(const extra of [{interval:1},{failures:6},{probe:'true'},{url:'other'}])
    assert.throws(()=>settings.update({...next,...extra},header));
  settings.update(next,header);
  assert.deepEqual(new RecoverySettings(dir).mobile(),next);
  assert.throws(()=>settings.update(initial,header));
  fs.writeFileSync(settings.file,'{');
  assert.deepEqual(settings.mobile(),initial);
});
