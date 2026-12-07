'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function describeReplyKey(privateKey) {
  const publicKey = crypto.createPublicKey(privateKey);
  const jwk = publicKey.export({ format: 'jwk' });
  if (jwk.kty !== 'EC' || jwk.crv !== 'P-256') {
    throw new Error('A chave de resposta do LumeX precisa ser ECDSA P-256.');
  }
  return {
    alg: 'ES256', ...jwk,
    spki_base64: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
  };
}

function verifyReplyKey(publicFile, expected) {
  const installed = JSON.parse(fs.readFileSync(publicFile, 'utf8'));
  const jwkFields = ['kty', 'crv', 'x', 'y'];
  const spkiFields = ['spki_base64', 'pub_b64'];
  const anyJwk = jwkFields.some(field => installed[field] !== undefined);
  const anySpki = spkiFields.some(field => installed[field] !== undefined);
  if ((!anyJwk && !anySpki) ||
      (anyJwk && !jwkFields.every(field => installed[field] === expected[field])) ||
      spkiFields.some(field => installed[field] !== undefined && installed[field] !== expected.spki_base64)) {
    throw new Error('O arquivo público não corresponde à chave privada de resposta. Restaure o par original, sem gerar outro.');
  }
}

function ensureReplyKey(keysDir, certsDir) {
  const canonical = path.join(keysDir, 'server_reply_key.pem');
  const legacy = path.join(keysDir, 'reply_private.pem');
  const publicFile = path.join(certsDir, 'server_reply_key.json');
  let existing = [canonical, legacy].find(file => exists(file));
  if (!existing) {
    if (exists(publicFile)) {
      throw new Error('Chave privada de resposta ausente para uma chave pública existente. Restaure o backup; não foi gerada outra chave.');
    }
    const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    // Publica sem substituir um arquivo já existente.
    publish(canonical, privateKey.export({ format: 'pem', type: 'pkcs8' }), 0o600);
    existing = canonical;
  }
  const descriptor = describeReplyKey(fs.readFileSync(existing));
  if (exists(publicFile)) verifyReplyKey(publicFile, descriptor);
  else publish(publicFile, JSON.stringify(descriptor, null, 2) + '\n', 0o644);
  return descriptor;
}

function exists(file) {
  try { fs.lstatSync(file); return true; }
  catch (err) { if (err.code === 'ENOENT') return false; throw err; }
}

function publish(file, contents, mode) {
  const tempDir = fs.mkdtempSync(path.join(path.dirname(file), '.lumex-key-'));
  const tempFile = path.join(tempDir, 'key');
  try {
    fs.writeFileSync(tempFile, contents, { mode, flag: 'wx' });
    fs.linkSync(tempFile, file);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

if (require.main === module) {
  try {
    if (process.argv.length !== 4) throw new Error('Informe os diretórios de chaves e certificados.');
    ensureReplyKey(process.argv[2], process.argv[3]);
    console.log('Chave de resposta verificada; chaves já existentes foram preservadas.');
  } catch (err) {
    console.error('Chave de resposta:', err.message);
    process.exitCode = 1;
  }
}

module.exports = { describeReplyKey, ensureReplyKey, verifyReplyKey };
