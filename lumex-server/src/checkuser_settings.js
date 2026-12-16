const path = require('node:path');
const { DataError, commit, parse, requireRevision, snapshot, isRecord } = require('./json_store');

const FLAG = 'CHECKUSER_ENABLED';
const valid = value => isRecord(value) && Object.keys(value).length === 1 &&
  Object.hasOwn(value, 'checkUserEnabled') && typeof value.checkUserEnabled === 'boolean';

class CheckUserSettings {
  constructor(dataDir) {
    this.file = path.join(dataDir, 'checkuser.json');
  }

  read() {
    const snap = snapshot(this.file);
    const data = parse(snap, { checkUserEnabled: false }, valid);
    return { ...data, revision: snap.revision };
  }

  enabled() {
    // Uma configuração indisponível ou inválida nunca ativa a consulta no app.
    try { return this.read().checkUserEnabled; }
    catch (_) { return false; }
  }

  update(data, revision) {
    if (!valid(data)) throw new DataError(400, 'Informe checkUserEnabled como verdadeiro ou falso.');
    const snap = snapshot(this.file);
    requireRevision(revision, snap.revision);
    let previousValid = true;
    try { parse(snap, { checkUserEnabled: false }, valid); }
    catch (_) { previousValid = false; }
    return { ...data, revision: commit(this.file, snap, data, previousValid) };
  }

  mobileAppConfigs(rows) {
    // O controle administrativo prevalece mesmo se um tema importado usar o mesmo nome.
    return [
      ...rows.filter(row => String(row.name || '').trim().toUpperCase() !== FLAG),
      { name: FLAG, type: 'BOOLEAN', value: this.enabled() },
    ];
  }
}

module.exports = { CheckUserSettings };
