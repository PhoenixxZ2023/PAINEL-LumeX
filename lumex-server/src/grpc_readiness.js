'use strict';

const fs = require('node:fs');
const path = require('node:path');
const tls = require('node:tls');
const crypto = require('node:crypto');
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');

async function verifyGrpcReadiness({ port, tlsEnabled, host, certsDir, publicKey, timeoutMs = 2200 }) {
  const definition = protoLoader.loadSync(path.join(__dirname, '../protos/config.proto'));
  const { ConfigService } = grpc.loadPackageDefinition(definition).com.app.config;
  const credentials = tlsEnabled
    ? grpc.credentials.createSsl(fs.readFileSync(path.join(certsDir, 'ca.pem')), null, null, {
      checkServerIdentity: (_name, certificate) => tls.checkServerIdentity(host, certificate),
    })
    : grpc.credentials.createInsecure();
  const client = new ConfigService(`127.0.0.1:${port}`, credentials, {
    'grpc.enable_http_proxy': 0,
    'grpc.max_receive_message_length': 32 * 1024 * 1024,
  });
  try {
    await new Promise((resolve, reject) => {
      let metadata;
      const call = client.getMobileBundle({}, { deadline: Date.now() + timeoutMs }, (error, response) => {
        if (error) return reject(new Error(`A sincronização gRPC não respondeu (código ${error.code}).`));
        const signature = metadata?.get('x-reply-sig')[0];
        try {
          if (typeof response?.data !== 'string' || typeof signature !== 'string' ||
              !crypto.verify('sha256', Buffer.from(response.data), publicKey, Buffer.from(signature, 'base64'))) {
            throw new Error('A sincronização gRPC não apresentou uma assinatura válida.');
          }
          resolve();
        } catch (err) { reject(err); }
      });
      call.on('metadata', value => { metadata = value; });
    });
  } finally { client.close(); }
}

module.exports = { verifyGrpcReadiness };
