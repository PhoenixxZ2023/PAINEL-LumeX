const path = require('node:path');
const { DataError, commit, parse, requireRevision, snapshot, isRecord } = require('./json_store');
const defaults = { handover: true, wake: true, probe: false, interval: 15, failures: 3 };
function valid(v) {
  return isRecord(v) && Object.keys(v).length === 5 &&
    ['handover', 'wake', 'probe'].every(k => typeof v[k] === 'boolean') &&
    [15, 30, 60].includes(v.interval) && [2, 3, 4, 5].includes(v.failures);
}
class RecoverySettings {
  constructor(dir) { this.file = path.join(dir, 'vpn-recovery.json'); }
  read() {
    const s = snapshot(this.file);
    return { ...parse(s, defaults, valid), revision: s.revision };
  }
  mobile() {
    try {
      const { revision, ...settings } = this.read();
      return settings;
    } catch { return { ...defaults }; }
  }
  update(data, revision, beforeCommit) {
    if (!valid(data)) throw new DataError(400, 'Opções de reconexão inválidas.');
    const s = snapshot(this.file);
    requireRevision(revision, s.revision);
    parse(s, defaults, valid);
    beforeCommit?.(data);
    return { ...data, revision: commit(this.file, s, data, true) };
  }
}
module.exports = { RecoverySettings };
