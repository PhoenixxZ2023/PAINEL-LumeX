const path = require('node:path');
const { DataError, commit, parse, requireRevision, snapshot, isRecord } = require('./json_store');
const defaults = { gamer:false, dns:'tcp' };
function valid(v) {
  return isRecord(v) && Object.keys(v).length === 2 && typeof v.gamer === 'boolean' &&
    ['tcp','cf-dot','cf-doh','google-dot','google-doh'].includes(v.dns);
}
class PerformanceSettings {
  constructor(dir) { this.file = path.join(dir, 'vpn-performance.json'); }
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
  update(data, revision) {
    if (!valid(data)) throw new DataError(400, 'Opções de desempenho inválidas.');
    const s = snapshot(this.file);
    requireRevision(revision, s.revision);
    parse(s, defaults, valid);
    return { ...data, revision: commit(this.file, s, data, true) };
  }
}
module.exports = { PerformanceSettings };
