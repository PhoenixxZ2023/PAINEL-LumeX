'use strict';
const { isIPv4 } = require('node:net');

const MODE = 'DRAGON_DNSST';
const CAPABILITY = 'dragon-dnsst';

function format(row) {
  const domain = typeof row.nameserver === 'string' ? row.nameserver.trim() : '';
  const raw = row.resolver ?? row.dns_server?.dns1;
  const match = typeof raw === 'string' && /^(\d{1,3}(?:\.\d{1,3}){3})(?::([1-9]\d{0,4}))?$/.exec(raw.trim());
  if (!match || !isIPv4(match[1]) || match[1] === '0.0.0.0' || Number(match[2] || 53) > 65535) return { error: 'resolver' };
  if (domain.length > 253 || !domain.includes('.') || !domain.split('.').every(p => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(p))) return { error: 'nameserver' };
  const key = typeof row.public_key === 'string' ? row.public_key.trim() : '';
  if (!/^[0-9a-f]{64}$/i.test(key) || /^0+$/.test(key)) return { error: 'public_key' };
  const pin = typeof row.ssh_fingerprint === 'string' ? row.ssh_fingerprint.trim() : '';
  if (!/^SHA256:[A-Za-z0-9+/]{43}$/.test(pin)) return { error: 'ssh_fingerprint' };
  const data = {};
  for (const k of ['id', 'name', 'status', 'sorter', 'description', 'category_id', 'icon']) {
    if (['string','number'].includes(typeof row[k])) data[k] = row[k];
  }
  if (['string','number'].includes(typeof row.category?.id)) data.category_id = row.category.id;
  return { data: { ...data, mode: MODE, type: MODE, resolver: match[1] + ':' + (match[2] || '53'),
    nameserver: domain.toLowerCase(), public_key: key.toLowerCase(), ssh_fingerprint: pin } };
}

function published(row, capabilities, enabled) {
  return enabled === true && capabilities.has(CAPABILITY) && !!format(row).data;
}

module.exports = { MODE, CAPABILITY, format, published };
