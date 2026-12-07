'use strict';

const fs = require('node:fs');
const http = require('node:http');
const { setTimeout: delay } = require('node:timers/promises');

// Lê somente a configuração de escuta real do processo; não exporta o ambiente.
function readListenSettings(pid) {
  if (!/^[1-9][0-9]*$/.test(pid)) throw new Error('PID do serviço inválido.');
  const settings = new Map();
  for (const item of fs.readFileSync(`/proc/${pid}/environ`, 'utf8').split('\0')) {
    const cut = item.indexOf('=');
    const name = item.slice(0, cut);
    if (['DT_PANEL_BIND', 'DT_PANEL_PORT'].includes(name)) settings.set(name, item.slice(cut + 1));
  }
  const bind = settings.get('DT_PANEL_BIND') || '127.0.0.1';
  const host = bind === '0.0.0.0' ? '127.0.0.1' : bind === '::' ? '::1' : bind;
  const port = Number(settings.get('DT_PANEL_PORT') || 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Porta do painel inválida.');
  return { host, port };
}

async function main() {
  const { host, port } = readListenSettings(process.argv[2]);
  for (let tries = 0; tries < 12; tries++) {
    const ok = await new Promise(resolve => {
      const req = http.get({ host, port, path: '/readyz', timeout: 700 }, res => {
        res.resume();
        resolve(res.statusCode === 204 && res.headers['x-lumex-ready'] === 'signed-grpc');
      });
      req.on('timeout', () => req.destroy());
      req.on('error', () => resolve(false));
    });
    if (ok) {
      console.log('Painel local e sincronização gRPC assinada verificados.');
      return;
    }
    await delay(350);
  }
  throw new Error('Painel não confirmou uma resposta gRPC assinada.');
}
main().catch(err => {
  console.error('Verificação do LumeX:', err.message);
  process.exitCode = 1;
});
