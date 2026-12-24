const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PerformanceSettings } = require('../src/performance_settings');
test('política de desempenho com validação e revisão', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumex-recovery-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const settings = new PerformanceSettings(dir);
  const { revision, ...initial } = settings.read();
  assert.equal(initial.gamer,false);
  const next = {...initial,gamer:true,dns:'cf-dot'};
  const header = '"' + revision + '"';
  for(const extra of [{dns:1},{dns:'invalid'},{gamer:'true'},{url:'other'}])
    assert.throws(()=>settings.update({...next,...extra},header));
  settings.update(next,header);
  assert.deepEqual(new PerformanceSettings(dir).mobile(),next);
  assert.throws(()=>settings.update(initial,header));
  fs.writeFileSync(settings.file,'{');
  assert.deepEqual(settings.mobile(),initial);
});
