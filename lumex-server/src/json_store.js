const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

class DataError extends Error {
  constructor(status, message, revision) {
    super(message);
    this.status = status;
    this.revision = revision;
  }
}

function writeAtomic(file, content) {
  const dir = path.dirname(file);
  const temp = path.join(dir, '.lumex-json-' + crypto.randomBytes(12).toString('hex') + '.tmp');
  let fd;
  try {
    fd = fs.openSync(temp, 'wx', 0o600);
    fs.writeFileSync(fd, content);
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    fs.renameSync(temp, file);
    const dirFd = fs.openSync(dir, 'r');
    try { fs.fsyncSync(dirFd); } finally { fs.closeSync(dirFd); }
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
    try { fs.unlinkSync(temp); } catch (err) { if (err.code !== 'ENOENT') throw err; }
  }
}

function snapshot(file) {
  let raw;
  try { raw = fs.readFileSync(file, 'utf8'); }
  catch (err) { if (err.code !== 'ENOENT') throw err; raw = null; }
  const revision = crypto.createHash('sha256').update(path.resolve(file) + '\0').update(raw === null ? 'missing' : 'present\0' + raw).digest('hex');
  return { raw, revision };
}

function parse(snap, fallback, check) {
  if (snap.raw === null) return fallback;
  try {
    const data = JSON.parse(snap.raw);
    if (!check(data)) throw new Error('Formato inválido');
    return data;
  } catch (_) {
    throw new DataError(422, 'Os dados armazenados estão inválidos. Restaure um backup válido.', snap.revision);
  }
}

function requireRevision(header, revision) {
  if (!header) throw new DataError(428, 'Recarregue o painel antes de editar: falta a revisão dos dados.');
  if (header !== '"' + revision + '"') {
    throw new DataError(412, 'Outra aba ou sessão alterou estes dados. Recarregue para revisar a versão atual.');
  }
}

function encode(data) { return JSON.stringify(data, null, 2) + '\n'; }
function commit(file, snap, data, previousIsValid) {
  const encoded = encode(data);
  if (snap.raw !== null && previousIsValid && snap.raw !== encoded) writeAtomic(file + '.bak', snap.raw);
  if (snap.raw !== encoded) writeAtomic(file, encoded);
  return snapshot(file).revision;
}

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isRowList = value => Array.isArray(value) && value.every(isRecord);
const unsafeKeys = new Set(['__proto__', 'constructor', 'prototype']);

function validateJson(value, depth = 0) {
  if (depth > 48) throw new DataError(400, 'O JSON tem níveis de aninhamento em excesso.');
  if (typeof value === 'number' && !Number.isFinite(value)) throw new DataError(400, 'Número inválido no JSON.');
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) validateJson(item, depth + 1);
  } else {
    for (const key of Object.keys(value)) {
      if (unsafeKeys.has(key)) throw new DataError(400, 'O JSON contém um campo não permitido.');
      validateJson(value[key], depth + 1);
    }
  }
}

const stringFields = {
  configs: ['name', 'mode', 'type', 'status', 'payload', 'description', 'sni'],
  categories: ['name', 'color', 'status'],
  cdns: ['name', 'type', 'value'],
  texts: ['label', 'text'],
  app_configs: ['name', 'type'],
};

function validateRows(resource, rows) {
  if (!isRowList(rows)) throw new DataError(400, 'Informe uma lista de objetos JSON válidos.');
  validateJson(rows);
  if(resource==='vps')require('./vps').validate(rows,reason=>{throw new DataError(400,reason);});
  for (const [index, row] of rows.entries()) {
    const badField = field => {
      throw new DataError(400, 'Item ' + (index + 1) + ': campo "' + field + '" inválido.');
    };
    for (const name of stringFields[resource] || []) {
      if (row[name] != null && typeof row[name] !== 'string') badField(name);
    }
    if (resource === 'app_configs' && !(row.name || '').trim()) badField('name');
    if (row.id != null && typeof row.id !== 'string' && typeof row.id !== 'number') badField('id');
    if (resource === 'configs') {
      for (const name of ['server', 'proxy', 'auth', 'category']) {
        const value = row[name];
        const legacyId = name === 'category' && typeof value === 'number';
        if (value != null && !isRecord(value) && typeof value !== 'string' && !legacyId) badField(name);
      }
      const mode = String(row.mode || row.type || '').trim().toUpperCase();
      require("./protocols602").validate(row,mode,badField);
      if (mode === 'DRAGON_DNSST') {
        const { error } = require('./dragon_dnsst').format(row);
        if (error) badField(error);
      }
      // Legacy profiles may lack a pin; keep them editable without blocking other rows.
      if (mode === 'DNSTT' && row.ssh_fingerprint != null && row.ssh_fingerprint !== '' &&
          (typeof row.ssh_fingerprint !== 'string' ||
            !/^SHA256:[A-Za-z0-9+/]{43}$/.test(row.ssh_fingerprint.trim()))) badField('ssh_fingerprint');
      if (['SSH_HCR_GAME', 'SSH_HCR_FORJADO'].includes(mode)) {
        const host = row.server?.host ?? row.server_host ?? row.host;
        const port = row.server?.port ?? row.server_port ?? row.port;
        if (typeof host !== 'string' || host.trim().length > 253 ||
            !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(host.trim())) badField('server.host');
        const validPort = (value, min) =>
          ['string', 'number'].includes(typeof value) && /^\d{1,5}$/.test(String(value)) &&
          Number(value) >= min && Number(value) <= 65535;
        if (!validPort(port, 1)) badField('server.port');
        if (typeof row.ssh_fingerprint !== 'string' ||
            !/^SHA256:[A-Za-z0-9+/]{43}$/.test(row.ssh_fingerprint.trim())) badField('ssh_fingerprint');
        if (!['plain', 'tls'].includes(row.hcr_transport ?? 'plain')) badField('hcr_transport');
        if (!['', 'ecdsa', 'ed25519', 'rsa'].includes(row.ssh_host_key_algorithm ?? '')) badField('ssh_host_key_algorithm');
        if (row.udp_port != null && !validPort(row.udp_port, 0)) badField('udp_port');
      }
      for (const key of ['server', 'proxy']) {
        if (!isRecord(row[key])) continue;
        const { host, port } = row[key];
        if (host != null && typeof host !== 'string') badField(key + '.host');
        if (port != null && port !== '') {
          const numeric = typeof port === 'number' ? port : typeof port === 'string' && /^\d+$/.test(port) && Number(port);
          if (!Number.isInteger(numeric) || numeric < 0 || numeric > 65535) badField(key + '.port');
        }
      }
    }
  }
  return rows;
}

module.exports = { DataError, writeAtomic, snapshot, parse, requireRevision, encode, commit, isRecord, isRowList, validateRows };
