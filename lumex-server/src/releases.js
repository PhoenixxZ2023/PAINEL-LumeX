'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {DataError, writeAtomic, validateRows, encode} = require('./json_store');

module.exports = function releases(root) {
  const dir = path.join(root, 'releases720');
  fs.mkdirSync(dir, {recursive:true, mode:0o700});
  const file = key => {
    if (!/^(?:index|draft|audit|devices|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/.test(key))
      throw new DataError(409,'Identificador de publicação inválido.');
    return path.join(dir, key+'.json');
  };
  const digest = rows => crypto.createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  function checked(entry, rows) {
    if (!Array.isArray(rows) || rows.length!==entry.count ||
        (entry.digest!==undefined && digest(rows)!==entry.digest))
      throw new DataError(409,'Conteúdo da publicação inconsistente. Confira o backup.');
    validateRows('configs',rows);
    return rows;
  }
  function read(key, fallback = []) {
    try { return JSON.parse(fs.readFileSync(file(key), 'utf8')); }
    catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
  }
  const save = (key, data) => writeAtomic(file(key), JSON.stringify(data));
  const history = () => read('index');
  const draft = () => read('draft', null);
  const id = () => crypto.randomUUID();
  const meta = (rows, revision) => ({id:id(), count:rows.length, revision, at:Date.now(), digest:digest(rows)});
  function check(actual, expected) {
    if (actual !== expected) throw new DataError(409, 'A versão mudou. Reabra Publicações.');
  }
  function archive(snap, rows) {
    if (snap.raw === null || snap.raw === encode(rows)) return;
    const prev = JSON.parse(snap.raw);
    const list = history();
    if (list[0]?.revision === snap.revision) return;
    const entry = meta(prev, snap.revision);
    save(entry.id, prev);
    list.unshift(entry);
    save('index', list.slice(0,8));
    for (const old of list.slice(8)) fs.rmSync(file(old.id), {force:true});
  }
  function manage(op, body, revision, publish) {
    if (op === 'restore') {
      const item = history().find(x=>x.id===body.id);
      if (!item || !fs.existsSync(file(item.id))) throw new DataError(404,'Versão indisponível.');
      return publish(checked(item, read(item.id,null)));
    }
    if (['block','allow','remove'].includes(op)) {
      const devices = read('devices');
      const device = devices.find(x => x.id === body.id);
      if (!device) throw new DataError(404,'Instalação indisponível.');
      device.blocked = op === 'block';
      save('devices', op==='remove' ? devices.filter(x=>x!==device) : devices);
      return;
    }
    const d = draft();
    check(d?.id || null, body.id);
    if (op==='draft') {
      validateRows('configs',body.rows);
      save('draft',{...meta(body.rows,revision),rows:body.rows});
      return;
    }
    if (!d || !['discard','publish'].includes(op)) throw new DataError(400,'Operação inválida.');
    if (op==='publish') {
      check(d.revision,revision);
      publish(checked(d,d.rows));
    }
    fs.rmSync(file('draft'));
  }
  function register(value) {
    if (typeof value!=='string' || !/^[0-9a-f]{32}\.\d{1,8}\.(none|[0-9a-f]{64})$/.test(value)) return null;
    const [token,build,applied] = value.split('.');
    const key = crypto.createHash('sha256').update(token).digest('hex');
    const devices = read('devices');
    const prev = devices.find(x=>x.id===key);
    if (prev?.blocked) return 'blocked';
    if (prev && Date.now()-prev.at<60000 && prev.applied===applied && prev.build===build) return 'ok';
    if (!prev && devices.length>=500) return 'full';
    save('devices',[{id:key,display:token.slice(0,8),build,applied,at:Date.now(),blocked:false},...devices.filter(x=>x!==prev)]);
    return 'ok';
  }
  function audit(event) { save('audit',[{...event,at:Date.now()},...read('audit')].slice(0,150)); }
  function summary() {
    const d = draft();
    return {history:history().map(({id,count,revision,at})=>({id,count,revision,at})),draft:d && {id:d.id,count:d.count,at:d.at,revision:d.revision},
      devices:read('devices'),audit:read('audit')};
  }
  return {archive,manage,register,audit,summary};
};
