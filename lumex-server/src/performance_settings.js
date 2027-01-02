const path = require('node:path');
const { DataError, commit, parse, requireRevision, snapshot, isRecord } = require('./json_store');
const defaults = { gamer:false, dns:'tcp' };
function valid(v) {
  return isRecord(v) && Object.keys(v).every(k=>['dns','gamer','engine','networks','games','event','latest'].includes(k))
    && (!Object.hasOwn(v,'games') || (Array.isArray(v.games)&&v.games.length<=100&&v.games.every(x=>typeof x==='string'&&x.length<=180&&/^[a-zA-Z][\w]*(?:\.[a-zA-Z][\w]*)+$/.test(x))))
    && (!Object.hasOwn(v,'networks') || (isRecord(v.networks)&&Object.keys(v.networks).length<=64&&Object.entries(v.networks).every(([k,x])=>/^(wifi|mobile|4g|5g|[0-9]{5,6})$/.test(k)&&typeof x==='string'&&/^[a-zA-Z0-9_.-]{1,100}$/.test(x))))
    && (!Object.hasOwn(v,'event') || (typeof v.event==='string'&&v.event.length<=140&&!/[<>\x00-\x1f]/.test(v.event)))
    && (!Object.hasOwn(v,'latest') || (Number.isSafeInteger(v.latest)&&v.latest>=0&&v.latest<=2100000000))
    && (!Object.hasOwn(v,'engine') || ['btun','hev','gvisor'].includes(v.engine)) && typeof v.gamer === 'boolean' &&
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
  update(data, revision, beforeCommit) {
    if (!valid(data)) throw new DataError(400, 'Opções de desempenho inválidas.');
    const s = snapshot(this.file);
    requireRevision(revision, s.revision);
    parse(s, defaults, valid);
    beforeCommit?.(data);
    return { ...data, revision: commit(this.file, s, data, true) };
  }
}
module.exports = { PerformanceSettings };
