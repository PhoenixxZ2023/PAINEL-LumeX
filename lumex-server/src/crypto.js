const fs = require('fs');
const crypto = require('crypto');

function sha256Hex(input) {
  return crypto.createHash('sha256').update(String(input)).digest('hex');
}

function loadPrivateKey(keysDir) {
  const candidates = [
    `${keysDir}/server_reply_key.pem`,
    `${keysDir}/reply_private.pem`,
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) {
      return fs.readFileSync(file, 'utf8');
    }
  }
  return null;
}

function signPayload(payloadStr, privateKeyPem) {
  if (!privateKeyPem) throw new Error('Chave privada de resposta ausente.');
  return crypto.sign('sha256', Buffer.from(String(payloadStr), 'utf8'), privateKeyPem).toString('base64');
}

module.exports = { sha256Hex, loadPrivateKey, signPayload };
