const path = require('node:path');
const { DataError, commit, parse, requireRevision, snapshot, isRecord } = require('./json_store');

const FLAG = 'CHECKUSER_ENABLED';
const PRESETS = ['default', 'aurora', 'cartao_lx', 'orbita', 'custom'];
const FONTS = ['system', 'sans', 'serif', 'mono', 'condensed'];
const DEFAULT_COLORS = {
  background: '#101b2c', title: '#f8fafc', text: '#cdd6e5',
  date: '#6ef1ef', button: '#32dde7', buttonText: '#071323',
};
const colorKeys = Object.keys(DEFAULT_COLORS);
const extraColors = ['username', 'limit'];
const validColors = value => isRecord(value) &&
  colorKeys.every(key => Object.hasOwn(value, key)) &&
  Object.keys(value).every(key => (colorKeys.includes(key) || extraColors.includes(key)) &&
    typeof value[key] === 'string' && /^#[0-9a-f]{6}$/i.test(value[key]));
function defaultAppearance() {
  return { preset: 'default', font: 'system', width: 90, minHeight: 300, colors: { ...DEFAULT_COLORS } };
}
const ownKeys = (value, keys) => isRecord(value) && Object.keys(value).length === keys.length &&
  keys.every(key => Object.hasOwn(value, key));
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const validAppearance = value => ownKeys(value, ['preset', 'font', 'width', 'minHeight', 'colors']) &&
  PRESETS.includes(value.preset) && FONTS.includes(value.font) &&
  integer(value.width, 80, 96) && integer(value.minHeight, 240, 480) &&
  validColors(value.colors);
function validLxprotoUrl(value) {
  if (typeof value !== 'string' || value.length > 320 || /[^!-~]/.test(value)) return false;
  // Valide a entrada bruta antes do URL: o parser normaliza caminhos, barras e portas.
  const match = /^https:\/\/(\[[0-9a-fA-F:.]+\]|[a-zA-Z0-9.-]+)(?::([1-9][0-9]{0,4}))?\/v1\/checkuser$/.exec(value);
  if (!match || (match[2] && Number(match[2]) > 65535)) return false;
  const [, host] = match;
  if (!host.startsWith('[') &&
      (host.length > 253 || !host.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part)))) {
    return false;
  }
  try {
    const url = new URL(value);
    return host.startsWith('[') || url.hostname === host.toLowerCase();
  } catch (_) {
    return false;
  }
}
const settingsKeys = ['checkUserV2', 'checkUserEnabled', 'checkUserAppearance', 'checkUserLxprotoUrl'];
const validV2 = v => ownKeys(v, ['auto','details','url','days','message','blockedModes','blockedProfiles']) &&
  typeof v.auto === 'boolean' && typeof v.details === 'boolean' &&
  (v.url === '' || (typeof v.url === 'string' && v.url.endsWith('/v2/account') &&
    validLxprotoUrl(v.url.slice(0,-11) + '/v1/checkuser'))) &&
  integer(v.days,0,30) && typeof v.message === 'string' && v.message.trim().length > 0 &&
  v.message.length <= 100 && !/[\x00-\x1f]/.test(v.message) &&
  [v.blockedModes,v.blockedProfiles].every(list => Array.isArray(list) && list.length <= 256 &&
    list.every(id => typeof id === 'string' && /^[A-Za-z0-9_.-]{1,96}$/.test(id)));
const valid = value => isRecord(value) && Object.hasOwn(value, 'checkUserEnabled') &&
  (!Object.hasOwn(value, 'checkUserV2') || validV2(value.checkUserV2)) &&
  typeof value.checkUserEnabled === 'boolean' &&
  Object.keys(value).every(key => settingsKeys.includes(key)) &&
  (!Object.hasOwn(value, 'checkUserAppearance') || validAppearance(value.checkUserAppearance)) &&
  (!Object.hasOwn(value, 'checkUserLxprotoUrl') || value.checkUserLxprotoUrl === null ||
    validLxprotoUrl(value.checkUserLxprotoUrl));

class CheckUserSettings {
  constructor(dataDir) {
    this.file = path.join(dataDir, 'checkuser.json');
  }

  read() {
    const snap = snapshot(this.file);
    const data = parse(snap, { checkUserEnabled: false }, valid);
    return { checkUserAppearance: defaultAppearance(), ...data, revision: snap.revision };
  }

  mobileSettings(candidate) {
    // Uma configuração indisponível ou inválida nunca ativa a consulta no app.
    try {
      const { revision, checkUserLxprotoUrl, ...settings } = candidate
        ? { checkUserAppearance: defaultAppearance(), ...candidate } : this.read();
      if (settings.checkUserEnabled && checkUserLxprotoUrl) settings.checkUserLxprotoUrl = checkUserLxprotoUrl;
      return settings;
    } catch (_) {
      return { checkUserEnabled: false, checkUserAppearance: defaultAppearance() };
    }
  }

  enabled() { return this.mobileSettings().checkUserEnabled; }

  update(data, revision, beforeCommit) {
    if (!valid(data)) throw new DataError(400, 'Configuração do CheckUser inválida. Use uma URL HTTPS terminada em /v1/checkuser, sem credenciais ou parâmetros. Para contas vinculadas use HTTPS com /v2/account. Confira o aviso, os IDs e o estilo.');
    const snap = snapshot(this.file);
    requireRevision(revision, snap.revision);
    let previous = {};
    let previousValid = true;
    try { previous = parse(snap, { checkUserEnabled: false }, valid); }
    catch (_) { previousValid = false; }
    // Um painel antigo pode salvar apenas a chave ou o tema; mantenha a URL nesse caso.
    const next = { ...previous, ...data };
    if (next.checkUserLxprotoUrl === null) delete next.checkUserLxprotoUrl;
    beforeCommit?.(this.mobileSettings(next));
    return { checkUserAppearance: defaultAppearance(), ...next,
      revision: commit(this.file, snap, next, previousValid) };
  }

  mobileAppConfigs(rows) {
    // O controle administrativo prevalece mesmo se um tema importado usar o mesmo nome.
    return [
      ...rows.filter(row => String(row.name || '').trim().toUpperCase() !== FLAG),
      { name: FLAG, type: 'BOOLEAN', value: this.enabled() },
    ];
  }
}

module.exports = { CheckUserSettings, defaultAppearance };
