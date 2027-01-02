const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const { createHash, createPublicKey, generateKeyPairSync, randomBytes, verify } = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(error => error ? reject(error) : resolve(port));
    });
  });
}

function run(command, ...args) {
  return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

async function poll(check, failure) {
  for (let i = 0; i < 200; i++) {
    const result = await check();
    if (result) return result;
    await delay(250);
  }
  assert.fail(typeof failure === 'function' ? failure() : failure);
}

function fixture(root, base, name) {
  const appRoot = path.resolve(__dirname, '..');
  const builderDir = path.join(root, 'builder');
  const certsDir = path.join(root, 'certs');
  const keysDir = path.join(root, 'keys');
  const dataDir = path.join(root, 'data');
  const installedBase = path.join(builderDir, 'apk', name);
  const signKey = path.join(keysDir, 'test-signing.p12');
  const ca = path.join(certsDir, 'ca.pem');
  const reply = path.join(certsDir, 'server_reply_key.json');
  const serverKey = path.join(keysDir, 'server.key');
  const serverCert = path.join(certsDir, 'server.pem');
  const csr = path.join(root, 'server.csr');
  const extension = path.join(root, 'server.ext');

  fs.cpSync(path.join(appRoot, '..', 'lumex-apk-builder'), builderDir, {
    recursive: true,
    filter: file => !['work', 'dist', 'certs'].includes(path.basename(file)) &&
      !file.endsWith('.apk'),
  });
  for (const dir of [certsDir, keysDir, dataDir, path.dirname(installedBase)]) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }
  fs.copyFileSync(base, installedBase);
  fs.writeFileSync(path.join(dataDir, 'configs.json'), JSON.stringify([{ id: 1, name: 'Perfil E2E', icon: 'https://icons.example.test/br.png', status: 'ACTIVE' }]));
  fs.writeFileSync(extension, 'subjectAltName=IP:127.0.0.1\nextendedKeyUsage=serverAuth\n');
  const caKey = path.join(root, 'ca.key');
  run('openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', caKey,
    '-out', ca, '-days', '1', '-subj', '/CN=LumeX Test CA');
  run('openssl', 'req', '-new', '-newkey', 'rsa:2048', '-nodes', '-keyout', serverKey,
    '-out', csr, '-subj', '/CN=127.0.0.1');
  run('openssl', 'x509', '-req', '-in', csr, '-CA', ca, '-CAkey', caKey, '-CAcreateserial',
    '-out', serverCert, '-days', '1', '-extfile', extension);
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  fs.writeFileSync(path.join(keysDir, 'server_reply_key.pem'), privateKey.export({ format: 'pem', type: 'pkcs8' }));
  fs.writeFileSync(reply, JSON.stringify({
    alg: 'ES256', ...publicKey.export({ format: 'jwk' }),
    spki_base64: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
  }));
  return { appRoot, builderDir, certsDir, keysDir, dataDir, signKey, ca, reply, installedBase };
}

const variants = [
  {
    title: 'base 8.0.1 oficial ARM64 compacta', env: 'LUMEX_TEST_APK_801_COMPACT', name: 'LumeX-VPN-8.0.1-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 8\.0\.1/, version: '8.0.1', versionCode: 801, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 8.0.0 Homologação ARM64 compacta', env: 'LUMEX_TEST_APK_800_COMPACT', name: 'LumeX-VPN-8.0.0-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 8\.0\.0/, version: '8.0.0', versionCode: 800, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 7.2.5 Homologação ARM64 compacta', env: 'LUMEX_TEST_APK_725_COMPACT', name: 'LumeX-VPN-7.2.5-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 7\.2\.5/, version: '7.2.5', versionCode: 725, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 7.2.4 Homologação ARM64 compacta', env: 'LUMEX_TEST_APK_724_COMPACT', name: 'LumeX-VPN-7.2.4-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 7\.2\.4/, version: '7.2.4', versionCode: 724, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 7.2.3 Estabilização ARM64 compacta', env: 'LUMEX_TEST_APK_723_COMPACT', name: 'LumeX-VPN-7.2.3-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 7\.2\.3/, version: '7.2.3', versionCode: 723, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 7.2.2 Recuperação de rede ARM64 compacta', env: 'LUMEX_TEST_APK_722_COMPACT', name: 'LumeX-VPN-7.2.2-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 7\.2\.2/, version: '7.2.2', versionCode: 722, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 7.2.0 Diagnóstico ARM64 compacta', env: 'LUMEX_TEST_APK_720_COMPACT', name: 'LumeX-VPN-7.2.0-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 7\.2\.0/, version: '7.2.0', versionCode: 720, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 7.1.0 Validação de saída ARM64 compacta', env: 'LUMEX_TEST_APK_710_COMPACT', name: 'LumeX-VPN-7.1.0-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 7\.1\.0/, version: '7.1.0', versionCode: 710, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 7.0.3 Registros compactos ARM64 compacta', env: 'LUMEX_TEST_APK_703_COMPACT', name: 'LumeX-VPN-7.0.3-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 7\.0\.3/, version: '7.0.3', versionCode: 703, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 7.0.2 Aparência ARM64 compacta', env: 'LUMEX_TEST_APK_702_COMPACT', name: 'LumeX-VPN-7.0.2-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 7\.0\.2/, version: '7.0.2', versionCode: 702, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 7.0.1 Ícones ARM64 compacta', env: 'LUMEX_TEST_APK_701_COMPACT', name: 'LumeX-VPN-7.0.1-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 7\.0\.1/, version: '7.0.1', versionCode: 701, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 7.0.0 Temas ARM64 compacta', env: 'LUMEX_TEST_APK_700_COMPACT', name: 'LumeX-VPN-7.0.0-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 7\.0\.0/, version: '7.0.0', versionCode: 700, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 6.3.3 Configurações ARM64 compacta', env: 'LUMEX_TEST_APK_633_COMPACT', name: 'LumeX-VPN-6.3.3-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 6\.3\.3/, version: '6.3.3', versionCode: 633, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 6.3.2 Menu ARM64 compacta', env: 'LUMEX_TEST_APK_632_COMPACT', name: 'LumeX-VPN-6.3.2-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 6\.3\.2/, version: '6.3.2', versionCode: 632, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 6.3.1 Motor VPN ARM64 compacta', env: 'LUMEX_TEST_APK_631_COMPACT', name: 'LumeX-VPN-6.3.1-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 6\.3\.1/, version: '6.3.1', versionCode: 631, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 6.3.0 Protocolos ARM64 compacta', env: 'LUMEX_TEST_APK_630_COMPACT', name: 'LumeX-VPN-6.3.0-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 6\.3\.0/, version: '6.3.0', versionCode: 630, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 6.2.0 Protocolos ARM64 compacta', env: 'LUMEX_TEST_APK_620_COMPACT', name: 'LumeX-VPN-6.2.0-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 6\.2\.0/, version: '6.2.0', versionCode: 620, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 6.1.2 Protocolos ARM64 compacta', env: 'LUMEX_TEST_APK_612_COMPACT', name: 'LumeX-VPN-6.1.2-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 6\.1\.2/, version: '6.1.2', versionCode: 612, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 6.1.1 Protocolos ARM64 compacta', env: 'LUMEX_TEST_APK_611_COMPACT', name: 'LumeX-VPN-6.1.1-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 6\.1\.1/, version: '6.1.1', versionCode: 611, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 6.1.0 Protocolos ARM64 compacta', env: 'LUMEX_TEST_APK_610_COMPACT', name: 'LumeX-VPN-6.1.0-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 6\.1\.0/, version: '6.1.0', versionCode: 610, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 6.0.4 Protocolos ARM64 compacta', env: 'LUMEX_TEST_APK_604_COMPACT', name: 'LumeX-VPN-6.0.4-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 6\.0\.4/, version: '6.0.4', versionCode: 604, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 6.0.3 Protocolos ARM64 compacta', env: 'LUMEX_TEST_APK_603_COMPACT', name: 'LumeX-VPN-6.0.3-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 6\.0\.3/, version: '6.0.3', versionCode: 603, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 6.0.2 Protocolos ARM64 compacta', env: 'LUMEX_TEST_APK_602_COMPACT', name: 'LumeX-VPN-6.0.2-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 6\.0\.2/, version: '6.0.2', versionCode: 602, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 6.0.1 Modo Gamer ARM64 compacta', env: 'LUMEX_TEST_APK_601_COMPACT', name: 'LumeX-VPN-6.0.1-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 6\.0\.1/, version: '6.0.1', versionCode: 601, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 6.0.0 CheckUser LXPROTO ARM64 compacta', env: 'LUMEX_TEST_APK_600_COMPACT', name: 'LumeX-VPN-6.0.0-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 6\.0\.0/, version: '6.0.0', versionCode: 600, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 5.0.58 CheckUser LXPROTO ARM64 compacta', env: 'LUMEX_TEST_APK_558_COMPACT', name: 'LumeX-VPN-5.0.58-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 5\.0\.58/, version: '5.0.58', versionCode: 558, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 5.0.57 CheckUser LXPROTO ARM64 compacta', env: 'LUMEX_TEST_APK_557_COMPACT', name: 'LumeX-VPN-5.0.57-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 5\.0\.57/, version: '5.0.57', versionCode: 557, optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true, checkUserLxproto: true,
  },
  {
    title: 'base 5.0.54 CheckUser estilos ARM64 compacta', env: 'LUMEX_TEST_APK_554_COMPACT', name: 'LumeX-VPN-5.0.54-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 5\.0\.54/, version: '5.0.54', optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true, checkUserAppearance: true,
  },
  {
    title: 'base 5.0.53 CheckUser HCR ARM64 compacta', env: 'LUMEX_TEST_APK_553_COMPACT', name: 'LumeX-VPN-5.0.53-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 5\.0\.53/, version: '5.0.53', optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true, checkUserHcr: true,
  },
  {
    title: 'base 5.0.52 CheckUser padrão ligado ARM64 compacta', env: 'LUMEX_TEST_APK_552_COMPACT', name: 'LumeX-VPN-5.0.52-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 5\.0\.52/, version: '5.0.52', optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true,
  },
  {
    title: 'base 5.0.51 Modal CheckUser ARM64 compacta', env: 'LUMEX_TEST_APK_551_COMPACT', name: 'LumeX-VPN-5.0.51-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 5\.0\.51/, version: '5.0.51', optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true,
  },
  {
    title: 'base 5.0.50 CheckUser ARM64 compacta', env: 'LUMEX_TEST_APK_550_COMPACT', name: 'LumeX-VPN-5.0.50-arm64-compact.apk', arm64: true,
    build: /Preparando LumeX VPN 5\.0\.50/, version: '5.0.50', optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true,
  },
  {
    title: 'base 5.0.49 universal', env: 'LUMEX_TEST_APK_549', name: 'LumeX-VPN-5.0.49.apk',
    build: /Preparando LumeX VPN 5\.0\.49/, version: '5.0.49', optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true,
  },
  {
    title: 'base 5.0.49 ARM64', env: 'LUMEX_TEST_APK_549_ARM64', name: 'LumeX-VPN-5.0.49-arm64.apk', arm64: true,
    build: /Preparando LumeX VPN 5\.0\.49/, version: '5.0.49', optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true,
  },
  {
    title: 'base 5.0.49 ARM64 compacta', env: 'LUMEX_TEST_APK_549_COMPACT', name: 'LumeX-VPN-5.0.49-arm64-compact.apk', arm64: true, compact: true,
    build: /Preparando LumeX VPN 5\.0\.49/, version: '5.0.49', optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true,
  },
  {
    title: 'base 5.0.48 com senha entre servidores', env: 'LUMEX_TEST_APK_548', name: 'LumeX-VPN-5.0.48.apk',
    build: /Preparando LumeX VPN 5\.0\.48/, version: '5.0.48', optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true,
  },
  {
    title: 'base 5.0.47 com HCR FORJADO', env: 'LUMEX_TEST_APK_547', name: 'LumeX-VPN-5.0.47.apk',
    build: /Preparando LumeX VPN 5\.0\.47/, version: '5.0.47', optimizedLauncher: true, dualEngines: true, hcrGame: true, forjado: true,
  },
  {
    title: 'base 5.0.39 com reconexão em todos os modos', env: 'LUMEX_TEST_APK_539', name: 'LumeX-VPN-5.0.39.apk',
    build: /Preparando LumeX VPN 5\.0\.39/, version: '5.0.39', optimizedLauncher: true, dualEngines: true, hcrGame: true,
  },
  {
    title: 'base 5.0.38 com reconexão SSH BHTTP', env: 'LUMEX_TEST_APK_538', name: 'LumeX-VPN-5.0.38.apk',
    build: /Preparando LumeX VPN 5\.0\.38/, version: '5.0.38', optimizedLauncher: true, dualEngines: true, hcrGame: true,
  },
  {
    title: 'base 5.0.37 com HCR GAME', env: 'LUMEX_TEST_APK_537', name: 'LumeX-VPN-5.0.37.apk',
    build: /Preparando LumeX VPN 5\.0\.37/, version: '5.0.37', optimizedLauncher: true, dualEngines: true, hcrGame: true,
  },
  {
    title: 'base 5.0.33 com SSH BHTTP v2 nativo', env: 'LUMEX_TEST_APK_533', name: 'LumeX-VPN-5.0.33.apk',
    build: /Preparando LumeX VPN 5\.0\.33/, version: '5.0.33', optimizedLauncher: true, dualEngines: true,
  },
  {
    title: 'base 5.0.32 com login compartilhado opcional', env: 'LUMEX_TEST_APK_532', name: 'LumeX-VPN-5.0.32.apk',
    build: /Preparando LumeX VPN 5\.0\.32/, version: '5.0.32', optimizedLauncher: true, dualEngines: true,
  },
  {
    title: 'base 5.0.31 mantém o usuário ao trocar de perfil', env: 'LUMEX_TEST_APK_531', name: 'LumeX-VPN-5.0.31.apk',
    build: /Preparando LumeX VPN 5\.0\.31/, version: '5.0.31', optimizedLauncher: true, dualEngines: true,
  },
  {
    title: 'base 5.0.30 com rótulos LXTUNNEL', env: 'LUMEX_TEST_APK_530', name: 'LumeX-VPN-5.0.30.apk',
    build: /Preparando LumeX VPN 5\.0\.30/, version: '5.0.30', optimizedLauncher: true, dualEngines: true,
  },
  {
    title: 'base 5.0.29 com atalhos do LumeX', env: 'LUMEX_TEST_APK_529', name: 'LumeX-VPN-5.0.29.apk',
    build: /Preparando LumeX VPN 5\.0\.29/, version: '5.0.29', optimizedLauncher: true, dualEngines: true,
  },
  {
    title: 'base 5.0.28 com latência TCP', env: 'LUMEX_TEST_APK_528', name: 'LumeX-VPN-5.0.28.apk',
    build: /Preparando LumeX VPN 5\.0\.28/, version: '5.0.28', optimizedLauncher: true, dualEngines: true,
  },
  {
    title: 'base 5.0.27 com retorno imediato no botão VPN', env: 'LUMEX_TEST_APK_527', name: 'LumeX-VPN-5.0.27.apk',
    build: /Preparando LumeX VPN 5\.0\.27/, version: '5.0.27', optimizedLauncher: true, dualEngines: true,
  },
  {
    title: 'base 5.0.26 com restauração de credenciais', env: 'LUMEX_TEST_APK_526', name: 'LumeX-VPN-5.0.26.apk',
    build: /Preparando LumeX VPN 5\.0\.26/, version: '5.0.26', optimizedLauncher: true, dualEngines: true,
  },
  {
    title: 'base 5.0.25 com ajuste HCR no Android', env: 'LUMEX_TEST_APK_525', name: 'LumeX-VPN-5.0.25.apk',
    build: /Preparando LumeX VPN 5\.0\.25/, version: '5.0.25', optimizedLauncher: true, dualEngines: true,
  },
  {
    title: 'base estável 5.0.24 com dez textos do painel', env: 'LUMEX_TEST_APK_524', name: 'LumeX-VPN-5.0.24.apk',
    build: /Preparando LumeX VPN 5\.0\.24/, version: '5.0.24', optimizedLauncher: true, dualEngines: true,
  },
  {
    title: 'base estável 5.0.23 com textos do painel', env: 'LUMEX_TEST_APK_523', name: 'LumeX-VPN-5.0.23.apk',
    build: /Preparando LumeX VPN 5\.0\.23/, version: '5.0.23', optimizedLauncher: true, dualEngines: true,
  },
  {
    title: 'base estável 5.0.22 com SSH HCR 2.0', env: 'LUMEX_TEST_APK_522', name: 'LumeX-VPN-5.0.22.apk',
    build: /Preparando LumeX VPN 5\.0\.22/, version: '5.0.22', optimizedLauncher: true, dualEngines: true,
  },
  {
    title: 'base estável 5.0.21 com DNS por TCP no SSH', env: 'LUMEX_TEST_APK_521', name: 'LumeX-VPN-5.0.21.apk',
    build: /Preparando LumeX VPN 5\.0\.21/, version: '5.0.21', optimizedLauncher: true, dualEngines: true,
  },
  {
    title: 'base estável 5.0.20 com os dois motores SSH', env: 'LUMEX_TEST_APK_520', name: 'LumeX-VPN-5.0.20.apk',
    build: /Preparando LumeX VPN 5\.0\.20/, version: '5.0.20', optimizedLauncher: true, dualEngines: true,
  },
  {
    title: 'base estável 5.0.19 com registros de conexão e UDPGW', env: 'LUMEX_TEST_APK_519', name: 'LumeX-VPN-5.0.19.apk',
    build: /Preparando LumeX VPN 5\.0\.19/, version: '5.0.19', optimizedLauncher: true,
  },
  {
    title: 'base estável 5.0.18 com gravação após conexão', env: 'LUMEX_TEST_APK_518', name: 'LumeX-VPN-5.0.18.apk',
    build: /Preparando LumeX VPN 5\.0\.18/, version: '5.0.18', optimizedLauncher: true,
  },
  {
    title: 'base estável 5.0.17 com login local e cronômetro', env: 'LUMEX_TEST_APK_517', name: 'LumeX-VPN-5.0.17.apk',
    build: /Preparando LumeX VPN 5\.0\.17/, version: '5.0.17', optimizedLauncher: true,
  },
  {
    title: 'base estável 5.0.16 com restauração de servidores', env: 'LUMEX_TEST_APK_516', name: 'LumeX-VPN-5.0.16.apk',
    build: /Preparando LumeX VPN 5\.0\.16/, version: '5.0.16', optimizedLauncher: true,
  },
  {
    title: 'base estável 5.0.15 com desligamento e login revisados', env: 'LUMEX_TEST_APK_515', name: 'LumeX-VPN-5.0.15.apk',
    build: /Preparando LumeX VPN 5\.0\.15/, version: '5.0.15', optimizedLauncher: true,
  },
  {
    title: 'base estável 5.0.14 com notificação de VPN', env: 'LUMEX_TEST_APK_514', name: 'LumeX-VPN-5.0.14.apk',
    build: /Preparando LumeX VPN 5\.0\.14/, version: '5.0.14', optimizedLauncher: true,
  },
  {
    title: 'base estável 5.0.12 com foco temático', env: 'LUMEX_TEST_APK_512', name: 'LumeX-VPN-5.0.12.apk',
    build: /Preparando LumeX VPN 5\.0\.12/, version: '5.0.12', launcher: 'ic_launcher_lx.xml',
  },
  {
    title: 'base estável 5.0.11 com Registros temáticos', env: 'LUMEX_TEST_APK_511', name: 'LumeX-VPN-5.0.11.apk',
    build: /Preparando LumeX VPN 5\.0\.11/, version: '5.0.11', launcher: 'ic_launcher_lx.xml',
  },
  {
    title: 'base estável 5.0.10 com seletor recolhível', env: 'LUMEX_TEST_APK_510', name: 'LumeX-VPN-5.0.10.apk',
    build: /Preparando LumeX VPN 5\.0\.10/, version: '5.0.10', launcher: 'ic_launcher_lx.xml',
  },
  {
    title: 'base estável 5.0.9 com ícone LX VPN', env: 'LUMEX_TEST_APK_509', name: 'LumeX-VPN-5.0.9.apk',
    build: /Preparando LumeX VPN 5\.0\.9/, version: '5.0.9', launcher: 'ic_launcher_lx.xml',
  },
  {
    title: 'base estável 5.0.8', env: 'LUMEX_TEST_APK_508', name: 'LumeX-VPN-5.0.8.apk',
    build: /Preparando LumeX VPN 5\.0\.8/, version: '5.0.8',
  },
  {
    title: 'base experimental SDK 36', env: 'LUMEX_TEST_APK_507_SDK36',
    name: 'LumeX-VPN-5.0.7-SDK36-debug.apk', pin: true,
    build: /Preparando LumeX VPN 5\.0\.7 BTUN \(SDK 36, teste\)/, version: '5.0.7',
  },
];

for (const variant of variants) test(variant.title + ': painel autenticado, assinatura e bundle gRPC verificado', {
  skip: !process.env[variant.env] && 'Defina ' + variant.env + ' com o APK base indicado para executar.',
  timeout: 90_000,
}, async t => {
  assert.ok(!fs.existsSync('/etc/lumex-apk-build.env'),
    'Execute o E2E em um ambiente isolado, sem /etc/lumex-apk-build.env.');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lumex-stable-e2e-'));
  const base = path.resolve(process.env[variant.env]);
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const { appRoot, builderDir, certsDir, keysDir, dataDir, signKey, ca, reply, installedBase } = fixture(root, base, variant.name);
  const sampleTexts = [{ label: 'LBL_BTN_START', text: 'Iniciar teste' },
    ...(['5.0.24', '5.0.25', '5.0.26', '5.0.27', '5.0.28', '5.0.29', '5.0.30', '5.0.31', '5.0.32', '5.0.33'].includes(variant.version) ? [{ label: 'LBL_STATE_CONNECTED', text: 'Conexão ativa' }] : [])];
  if (['5.0.23', '5.0.24', '5.0.25', '5.0.26', '5.0.27', '5.0.28', '5.0.29', '5.0.30', '5.0.31', '5.0.32', '5.0.33'].includes(variant.version)) fs.writeFileSync(path.join(dataDir, 'texts.json'), JSON.stringify(sampleTexts));
  if (!variant.pin) {
    // Simula uma nova versão publicada cujo upload ainda não terminou.
    const catalogPath = path.join(builderDir, 'patch', 'stable-bases.json');
    const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
    catalog['8.0.99'] = { ...catalog['5.0.8'], label: 'fixture 8.0.99' };
    fs.writeFileSync(catalogPath, JSON.stringify(catalog));
    fs.writeFileSync(path.join(builderDir, 'apk', 'LumeX-VPN-8.0.99.apk'), 'upload incompleto');
    if (variant.arm64) {
      catalog['8.0.99'].arm64 = catalog['5.0.49'].arm64;
      fs.writeFileSync(catalogPath, JSON.stringify(catalog));
      fs.writeFileSync(path.join(builderDir, 'apk', 'LumeX-VPN-8.0.99-arm64.apk'), 'upload incompleto');
    }
  }
  const grpcPort = await freePort();
  let panelPort = await freePort();
  while (panelPort === grpcPort) panelPort = await freePort();
  const panelPass = randomBytes(16).toString('hex');
  const signPass = randomBytes(20).toString('hex');
  const url = `http://127.0.0.1:${panelPort}`;
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('DT_')));
  const server = spawn(process.execPath, ['src/server.js'], {
    cwd: appRoot,
    env: {
      ...env,
      ...(variant.pin ? { DT_APK_ORIG: installedBase } : {}),
      DT_APK_BUILDER_DIR: builderDir, DT_APK_SIGNING_KEY: signKey,
      DT_APK_SIGNING_KEY_PASS: signPass, DT_DATA_DIR: dataDir, DT_CERTS_DIR: certsDir,
      DT_KEYS_DIR: keysDir, DT_PUBLIC_HOST: '127.0.0.1', DT_PANEL_BIND: '127.0.0.1',
      DT_PANEL_USER: 'e2e', DT_PANEL_PASS: panelPass, DT_TLS: '1',
      DT_GRPC_PORT: String(grpcPort), DT_PANEL_PORT: String(panelPort),
      DT_LOG_FILE: path.join(root, 'server.log'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { log += chunk; });
  t.after(() => server.kill());
  const login = await poll(async () => {
    try {
      return await fetch(`${url}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'e2e', password: panelPass }),
      });
    } catch { return null; }
  }, () => log);
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  async function request(route, options = {}) {
    const response = await fetch(url + route, { ...options, headers: { Cookie: cookie, ...options.headers } });
    assert.equal(response.status, 200, `HTTP ${response.status} em ${route}`);
    return response;
  }

  if (variant.forjado) {
    // Exercise the real browser API over the HTTPS proxy contract; then
    // build and sign the exact base received through this path.
    fs.unlinkSync(installedBase);
    const bytes = fs.readFileSync(base);
    const route = '/api/build-base-upload';
    const https = { 'X-Forwarded-Proto': 'https' };
    const uploadHeader = { 'X-LumeX-Upload': 'apk-base' };
    const startHeaders = { ...https, ...uploadHeader, 'Content-Type': 'application/json' };
    const start = (headers, size = bytes.length) => fetch(url + route, {
      method: 'POST', headers, body: JSON.stringify({ size }),
    });
    assert.equal((await start(startHeaders)).status, 401);
    assert.equal((await start({ ...uploadHeader, 'Content-Type': 'application/json', Cookie: cookie })).status, 403);
    assert.equal((await start({ ...startHeaders, 'X-LumeX-Upload': '', Cookie: cookie })).status, 403);
    assert.equal((await start({ ...startHeaders, 'Sec-Fetch-Site': 'cross-site', Cookie: cookie })).status, 403);
    assert.equal((await start({ ...startHeaders, Cookie: cookie }, 129 * 1024 * 1024)).status, 413);
    const browserInfo = await (await request('/api/build-info', { headers: https })).json();
    assert.equal(browserInfo.baseUpload.enabled, true);
    const rejectedUpload = await (await start({ ...startHeaders, Cookie: cookie }, 5)).json();
    const put = (id, offset, block) => fetch(`${url}${route}/${id}`, {
      method: 'PUT',
      headers: { ...https, ...uploadHeader, Cookie: cookie, 'Content-Type': 'application/octet-stream',
        'X-LumeX-Offset': String(offset) },
      body: block,
    });
    assert.equal((await put(rejectedUpload.id, 0, Buffer.from('dummy'))).status, 422);
    assert.equal(fs.existsSync(installedBase), false);

    const startedUpload = await start({ ...startHeaders, Cookie: cookie });
    assert.equal(startedUpload.status, 201);
    const { id, chunkSize } = await startedUpload.json();
    assert.ok(chunkSize <= 4 * 1024 * 1024);
    assert.equal((await put(id, 1, Buffer.from('dummy'))).status, 409);
    let received;
    for (let start = 0; start < bytes.length; start += chunkSize) {
      const end = Math.min(bytes.length, start + chunkSize);
      const response = await put(id, start, bytes.subarray(start, end));
      assert.equal(response.status, 200, await response.clone().text());
      received = await response.json();
      assert.equal(received.received, end);
      if (end < bytes.length) assert.equal(fs.existsSync(installedBase), false);
    }
    assert.equal(received.name, variant.name);
    assert.equal(received.edition, variant.arm64 ? 'arm64' : 'universal');
    assert.equal(received.sha256, createHash('sha256').update(bytes).digest('hex'));
    assert.equal(fs.statSync(installedBase).size, bytes.length);
    assert.ok(!fs.readdirSync(path.dirname(installedBase)).some(file => file.endsWith('.part')));
    assert.equal(fs.readFileSync(path.join(builderDir, 'apk', 'LumeX-VPN-8.0.99.apk'), 'utf8'), 'upload incompleto');
  }

  const performancePolicy = { gamer:true, dns:'cf-dot' };
  const { revision } = await (await request('/api/vpn-performance')).json();
  assert.equal((await request('/api/vpn-performance', { method:'PUT',
    headers:{ 'Content-Type':'application/json', 'If-Match':'"'+revision+'"' },
    body:JSON.stringify(performancePolicy) })).status,200);
  const policy = { handover:true, wake:false, probe:true, interval:30, failures:4 };
  const revisionRecovery = (await (await request('/api/vpn-recovery')).json()).revision;
  const savedRecovery = await request('/api/vpn-recovery', {
    method:'PUT', headers: { 'Content-Type':'application/json', 'If-Match':'"'+revisionRecovery+'"' },
    body: JSON.stringify(policy)
  });
  assert.equal(savedRecovery.status,200);
  const checkUserAppearance = {
    preset: 'custom', font: 'serif', width: 88, minHeight: 360,
    colors: { background: '#161e31', title: '#ffffff', text: '#e7edf9',
      date: '#ffd18f', button: '#31d5ff', buttonText: '#06102a',
      username: '#c3f7bd', limit: '#d9c7ff' },
  };
  let lxprotoUrl = 'https://checkuser.example.test:2053/v1/checkuser';
  let wireRun;
  if (variant.checkUserLxproto && process.env.LUMEX_LXPROTO_WIRE_FIXTURE) {
    wireRun = await require(process.env.LUMEX_LXPROTO_WIRE_FIXTURE)
      .prepare({ root, certsDir, keysDir, t, freePort, poll });
    lxprotoUrl = wireRun.url;
  }
  if (variant.checkUserHcr) {
    const current = await (await request('/api/checkuser')).json();
    assert.equal(current.checkUserEnabled, false);
    const enabled = await (await request('/api/checkuser', {
      method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': '"' + current.revision + '"' },
      body: JSON.stringify({ checkUserEnabled: true,
        ...(variant.checkUserAppearance ? { checkUserAppearance } : {}),
        ...(variant.checkUserLxproto ? { checkUserLxprotoUrl: lxprotoUrl } : {}) }),
    })).json();
    assert.equal(enabled.checkUserEnabled, true);
    if (variant.checkUserAppearance) {
      assert.equal(enabled.checkUserAppearance.preset, 'custom');
      assert.equal(enabled.checkUserAppearance.colors.date.toLowerCase(), checkUserAppearance.colors.date);
    }
  }

  if (variant.hcrGame) {
    const bank=await (await request('/api/vps')).json();
    await request('/api/vps',{method:'PUT',headers:{'If-Match':'"'+bank.revision+'"','Content-Type':'application/json'},
      body:JSON.stringify({current:panelPass,data:[{id:'abcdefgh',name:'SP',host:'sp.test',priority:1,port:22,pool:'br',fingerprint:'SHA256:'+'A'.repeat(43),active:true,udp:0}]})});
    const current = await (await request('/api/configs')).json();
    const game = { id: 2, name: 'HCR GAME E2E', mode: 'SSH_HCR_GAME', status: 'ACTIVE',
      server: { host: 'relay.example.test', port: 80 }, hcr_transport: 'plain',
      ssh_host_key_algorithm: 'ecdsa', ssh_fingerprint: 'SHA256:' + 'A'.repeat(43), udp_port: 0 };
    const additional = variant.forjado ? [{ ...game, id: 3, name: 'HCR FORJADO E2E', mode: 'SSH_HCR_FORJADO',
      server: { host: 'forjado.example.test', port: 18080 } }] : [];
    if (variant.checkUserHcr) additional.push({ ...game, id: 4, name: 'HCR 2.0 E2E', mode: 'SSH_HCR2' });
    for(const mode of ['MASTERDNS','SOAR'])additional.push({id:mode==='SOAR'?44:43,mode,name:mode,resolver:'1.1.1.1:53',nameserver:'d.example.test',ssh_fingerprint:game.ssh_fingerprint,public_key:Buffer.alloc(32,1).toString('base64'),soar_target:'127.0.0.1:22',auth:{password:'never-export'}});
    additional.push({id:45,name:'MasterDNS',mode:'MASTERDNS_SOCKS5',nameserver:'ns.example.test',resolver:'1.1.1.1',md_extra:'8.8.8.8',md_cipher:'5',md_strategy:'5'});
    additional.push({id:42,mode:'HYSTERIA2',name:'Hysteria teste',lx_host:'hy.example.test',lx_port:443,auth:{password:'stale'}});
    if (variant.checkUserLxproto) {
      additional.push(
        { id: 5, name: 'LXPROTO BHTTP E2E', mode: 'DTPROTO_BHTTP', status: 'ACTIVE',
          server: { host: 'relay.example.test', port: 80 } },
        { id: 6, name: 'LXPROTO XHTTP E2E', mode: 'DTPROTO_XHTTP', status: 'ACTIVE',
          server: { host: 'relay.example.test', port: 443 }, dtproto_host: 'relay.example.test' },
      );
    }
    await request('/api/configs', {
      method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': '"' + current.revision + '"' },
      body: JSON.stringify({ data: [...current.data, game, ...additional] }),
    });
    const exported = await (await request('/api/configs/export?formato=api')).json();
    assert.equal(exported[1].server.port, 80);
    assert.equal(exported[1].ssh_host_key_algorithm, 'ecdsa');
    assert.equal(exported[1].udp_port, 0);
    assert.equal(exported[1].auth, undefined);
    if (variant.forjado) {
      assert.equal(exported[2].mode, 'SSH_HCR_FORJADO');
      assert.equal(exported[2].server.port, 18080);
      assert.equal(exported[2].auth, undefined);
    }
  }

  if (variant.compact) {
    // Same version, two trusted files. Test preference and failure fallback.
    const regular = process.env.LUMEX_TEST_APK_549_ARM64;
    if (regular) {
      const dir = path.dirname(installedBase);
      const regularName = 'LumeX-VPN-5.0.49-arm64.apk';
      fs.copyFileSync(regular, path.join(dir, regularName));
      const resolve = edition => run('python3', path.join(builderDir, 'patch', 'select_base.py'), dir, 'auto', '', edition).split('\n')[0];
      assert.equal(path.basename(resolve('arm64')), variant.name);
      fs.renameSync(installedBase, installedBase + '.saved');
      fs.writeFileSync(installedBase, 'wrong SHA');
      assert.equal(path.basename(resolve('arm64')), regularName);
      fs.renameSync(installedBase + '.saved', installedBase);
      assert.equal(fs.readFileSync(path.join(dir, regularName)).compare(fs.readFileSync(regular)), 0);
    }
  }
  const info = await (await request('/api/build-info')).json();
  assert.equal(info.buildReady, !variant.arm64);
  assert.equal(info.editions.arm64, !!variant.arm64);
  assert.ok(!JSON.stringify(info).includes(signPass));
  const buildRequest = variant.arm64 ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ edition: 'arm64' }),
  } : { method: 'POST' };
  const started = await (await request('/api/build', buildRequest)).json();
  assert.equal(started.edition, variant.arm64 ? 'arm64' : 'universal');
  const job = await poll(async () => {
    const status = await (await request(`/api/build/${started.id}`)).json();
    return status.status !== 'running' && status;
  }, () => log);
  assert.equal(job.status, 'done', job.log);
  assert.ok(job.log.includes('Base selecionada: ' + variant.name), job.log);
  assert.match(job.log, variant.build);
  if (!variant.pin) assert.ok(job.log.includes(`Ignorando LumeX-VPN-8.0.99${variant.arm64 ? '-arm64' : ''}.apk`));
  assert.ok(!job.log.includes(signPass));

  const apk = path.join(root, 'download.apk');
  const download = await request(`/api/build/${started.id}/download`);
  assert.ok(download.headers.get('content-disposition').includes(variant.arm64 ? 'LumeX-VPN-ARM64.apk' : 'LumeX-VPN.apk'));
  fs.writeFileSync(apk, Buffer.from(await download.arrayBuffer()));
  assert.match(run('apksigner', 'verify', '--verbose', '--print-certs', apk), /^Verifies/m);
  run('zipalign', '-c', '-P', '16', '4', apk);
  const badging = run('aapt', 'dump', 'badging', apk);
  assert.match(badging, /^package: name='com\.phoenixxz2023\.lumex\.vpn'/m);
  assert.ok(badging.split('\n')[0].includes("versionName='" + variant.version + "'"));
  assert.match(badging, /^package: .*compileSdkVersion='36'/m);
  if (variant.checkUserAppearance) assert.ok(badging.split('\n')[0].includes("versionCode='" + (variant.versionCode ?? 554) + "'"));
  if (variant.launcher) {
    const app = badging.split('\n').find(line => line.startsWith('application: '));
    assert.ok(app && app.includes(variant.launcher), badging);
  }
  if (variant.optimizedLauncher) {
    // Release APKs can shorten filenames without changing the logical resource.
    const resources = run('aapt', 'dump', 'resources', apk);
    const iconId = resources.match(/spec resource (0x[0-9a-f]+) com\.phoenixxz2023\.lumex\.vpn:mipmap\/ic_launcher_lx:/)?.[1];
    assert.ok(iconId, 'O recurso de ícone LX está ausente');
    const manifest = run('aapt', 'dump', 'xmltree', apk, 'AndroidManifest.xml');
    assert.ok(manifest.split('\n').some(line => line.includes('android:icon(') && line.endsWith('=@' + iconId)));
    assert.ok(!badging.includes('application-debuggable'));
  }
  if (variant.version === '5.0.49' || variant.checkUserAppearance) {
    const abi = badging.split('\n').find(line => line.startsWith('native-code:'));
    assert.ok(abi.includes('arm64-v8a'));
    assert.equal(abi.includes('armeabi-v7a'), !variant.arm64);
    run('python3', '-c', `
import sys
from zipfile import ZIP_DEFLATED, ZipFile
with ZipFile(sys.argv[1]) as original, ZipFile(sys.argv[2]) as signed:
    for f in original.infolist():
        if not f.is_dir() and (f.filename.startswith('lib/') or f.filename.endswith('.dex')):
            assert signed.read(f.filename) == original.read(f.filename), f.filename
            if f.filename.endswith('.dex'):
                assert signed.getinfo(f.filename).compress_type == ZIP_DEFLATED
`, base, apk);
    console.log('APK assinado:', variant.name, fs.statSync(apk).size);
  }
  if (variant.dualEngines) {
    run('python3', '-c', `
import sys
from zipfile import ZipFile
with ZipFile(sys.argv[1]) as original, ZipFile(sys.argv[2]) as signed:
    for abi in (${variant.arm64 ? "'arm64-v8a'," : "'arm64-v8a', 'armeabi-v7a'"}):
        for name in ('libtun2socks.so', 'libhev-socks5-tunnel.so'):
            lib = f'lib/{abi}/{name}'
            assert signed.read(lib) == original.read(lib), lib
`, base, apk);
  }
  if (variant.hcrGame) run('python3', '-c', `
import sys
from zipfile import ZipFile
with ZipFile(sys.argv[1]) as original, ZipFile(sys.argv[2]) as signed:
    for abi in (${variant.arm64 ? "'arm64-v8a'," : "'arm64-v8a', 'armeabi-v7a'"}):
        lib = f'lib/{abi}/liblumexhcrcustom.so'
        assert signed.read(lib) == original.read(lib), lib
`, base, apk);
  const extracted = JSON.parse(run('python3', '-c', `
import json, sys
from zipfile import ZipFile
assets = ['panel.json', 'ca.pem', 'server_reply_key.json']
with ZipFile(sys.argv[1]) as z:
    assert all(z.namelist().count('assets/' + name) == 1 for name in assets)
    print(json.dumps({name: z.read('assets/' + name).decode() for name in assets}))
`, apk));
  const endpoint = JSON.parse(extracted['panel.json']);
  assert.deepEqual(endpoint, { host: '127.0.0.1', port: grpcPort });
  assert.equal(extracted['ca.pem'], fs.readFileSync(ca, 'utf8'));
  assert.equal(extracted['server_reply_key.json'], fs.readFileSync(reply, 'utf8'));

  const grpc = require('@grpc/grpc-js');
  const protoLoader = require('@grpc/proto-loader');
  const Service = grpc.loadPackageDefinition(protoLoader.loadSync(path.join(appRoot, 'protos/config.proto')))
    .com.app.config.ConfigService;
  const client = new Service(`${endpoint.host}:${endpoint.port}`,
    grpc.credentials.createSsl(Buffer.from(extracted['ca.pem'])));
  t.after(() => client.close());
  const { bundle, sig } = await new Promise((resolve, reject) => {
    let md;
    const metadata = new grpc.Metadata();
    if(variant.versionCode>=720)metadata.set('x-lumex-install','a'.repeat(32)+'.'+variant.versionCode+'.none');
    if (variant.forjado) metadata.set('x-lumex-capabilities', 'ssh-hcr2,ssh-bhttp2,ssh-hcr-game,ssh-hcr-forjado');
    else if (variant.hcrGame) metadata.set('x-lumex-capabilities', 'ssh-hcr2,ssh-bhttp2,ssh-hcr-game');
    if(variant.versionCode>=611)metadata.add('x-lumex-capabilities','lx-master-611');
    if(variant.versionCode>=610)metadata.add('x-lumex-capabilities','lx-vps-610');
    if(variant.versionCode>=603)metadata.add('x-lumex-capabilities','lx-dns-603');
    if(variant.versionCode>=602)metadata.add('x-lumex-capabilities','lx-protocols-602');
    const call = client.getMobileBundle({}, metadata, { deadline: new Date(Date.now() + 10_000) }, (error, bundle) => {
      if (error) return reject(error);
      resolve({ bundle, sig: md?.get('x-reply-sig')[0] });
    });
    call.on('metadata', value => { md = value; });
  });
  assert.ok(sig);
  if(variant.versionCode>=720)assert.match(JSON.parse(bundle.data).profilesRevision,/^[a-f0-9]{64}$/);
  const embeddedKey = createPublicKey({
    key: Buffer.from(JSON.parse(extracted['server_reply_key.json']).spki_base64, 'base64'),
    format: 'der', type: 'spki',
  });
  assert.equal(verify('sha256', Buffer.from(bundle.data), embeddedKey, Buffer.from(sig, 'base64')), true);
  assert.deepEqual(JSON.parse(bundle.data).vpnPerformance,performancePolicy);
  assert.deepEqual(JSON.parse(bundle.data).vpnRecovery,policy);
  assert.equal(JSON.parse(bundle.data).profiles.filter(x=>['SOAR','MASTERDNS'].includes(x.mode)).length,variant.versionCode>=603?2:0);
  assert.ok(!bundle.data.includes('never-export'));
  assert.equal(JSON.parse(bundle.data).profiles.filter(p=>p.lx_pool==='br').length,variant.versionCode>=610?1:0);
  assert.equal(JSON.parse(bundle.data).profiles.find(p=>p.mode==='MASTERDNS_SOCKS5')?.md_extra,variant.versionCode>=611?'8.8.8.8':undefined);
  const hy = JSON.parse(bundle.data).profiles.find(x=>x.mode==='HYSTERIA2');
  if(variant.versionCode>=602){assert.equal(hy.lx_port,443);assert.equal(hy.auth,undefined);}
  else assert.equal(hy,undefined);
  assert.equal(JSON.parse(bundle.data).profiles[0].name, 'Perfil E2E');
  assert.equal(JSON.parse(bundle.data).profiles[0].icon, 'https://icons.example.test/br.png');
  if (variant.checkUserHcr) {
    const mobile = JSON.parse(bundle.data);
    assert.equal(mobile.checkUserEnabled, true);
    if (variant.checkUserLxproto) {
      assert.equal(mobile.checkUserLxprotoUrl, lxprotoUrl);
      assert.equal(mobile.checkUserLxprotoToken, undefined);
      assert.deepEqual(mobile.profiles.filter(p=>!p.lx_pool).slice(-2).map(profile => profile.mode), ['DTPROTO_BHTTP', 'DTPROTO_XHTTP']);
      if (wireRun) wireRun.verify(bundle.data, sig, JSON.parse(extracted['server_reply_key.json']).spki_base64);
    }
    assert.equal(mobile.profiles[3].mode, 'SSH_HCR2');
    if (variant.checkUserAppearance) {
      const style = mobile.checkUserAppearance;
      for (const prop of ['preset', 'font', 'width', 'minHeight']) assert.equal(style[prop], checkUserAppearance[prop]);
      for (const [name, color] of Object.entries(checkUserAppearance.colors)) assert.equal(style.colors[name].toLowerCase(), color, name);
    }
  }
  if (variant.hcrGame) {
    const profile = JSON.parse(bundle.data).profiles[1];
    assert.equal(profile.mode, 'SSH_HCR_GAME');
    assert.deepEqual(profile.server, { host: 'relay.example.test', port: 80 });
    assert.equal(profile.auth, undefined);
  }
  if (variant.forjado) {
    const profile = JSON.parse(bundle.data).profiles[2];
    assert.equal(profile.mode, 'SSH_HCR_FORJADO');
    assert.deepEqual(profile.server, { host: 'forjado.example.test', port: 18080 });
    assert.equal(profile.ssh_host_key_algorithm, 'ecdsa');
    assert.equal(profile.auth, undefined);
  }

  if (['5.0.23', '5.0.24', '5.0.25', '5.0.26', '5.0.27', '5.0.28', '5.0.29', '5.0.30', '5.0.31', '5.0.32', '5.0.33'].includes(variant.version)) assert.deepEqual(JSON.parse(bundle.data).texts, sampleTexts);
  if (variant.version === '5.0.12' && process.env.LUMEX_TEST_APK_508) {
    // Retire a base recente numa VPS de teste e gere um APK diferente na mesma sessão.
    // O primeiro link deve continuar entregando exatamente seu arquivo original.
    const previousHash = createHash('sha256').update(fs.readFileSync(apk)).digest('hex');
    fs.unlinkSync(installedBase);
    fs.copyFileSync(process.env.LUMEX_TEST_APK_508, path.join(builderDir, 'apk', 'LumeX-VPN-5.0.8.apk'));
    const second = await (await request('/api/build', { method: 'POST' })).json();
    assert.notEqual(second.id, started.id);
    const secondJob = await poll(async () => {
      const result = await (await request(`/api/build/${second.id}`)).json();
      return result.status !== 'running' && result;
    }, () => log);
    assert.equal(secondJob.status, 'done', secondJob.log);
    assert.match(secondJob.log, /Base selecionada: LumeX-VPN-5\.0\.8\.apk/);
    const downloadHash = async id => {
      const response = await request(`/api/build/${id}/download`);
      const hash = createHash('sha256');
      for await (const chunk of response.body) hash.update(chunk);
      return hash.digest('hex');
    };
    assert.notEqual(await downloadHash(second.id), previousHash);
    assert.equal(await downloadHash(started.id), previousHash);
  }
});
