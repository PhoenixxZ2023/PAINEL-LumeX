const protocols602 = require('./protocols602');
const fs = require('fs');
const path = require('path');
const { createPublicKey } = require('node:crypto');
const express = require('express');
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');

const { PanelAuth, COOKIE_NAME, SESSION_TTL_MS } = require('./panel_auth');
const { sha256Hex, loadPrivateKey, signPayload } = require('./crypto');
const { describeReplyKey, verifyReplyKey } = require('./reply_keys');
const { MOBILE_LIMIT, MOBILE_CAPABILITIES, verifyGrpcReadiness } = require('./grpc_readiness');
const schema = require('./schema');
const { ThemeStore } = require('./themes');
const { CheckUserSettings } = require('./checkuser_settings');
const { DataError, writeAtomic, snapshot, parse, requireRevision, encode, commit, isRowList, validateRows } = require('./json_store');
const { ApkBuilder } = require('./apk_builder');
const { BaseUpload, UploadError } = require('./base_upload');
const { LoginLimiter, RateLimiter, peerIp } = require('./limits');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = process.env.DT_DATA_DIR || path.join(ROOT_DIR, 'data');
const CERTS_DIR = process.env.DT_CERTS_DIR || path.join(ROOT_DIR, 'certs');
const KEYS_DIR = process.env.DT_KEYS_DIR || '/var/lib/lumex/secure';
const PROTOS_DIR = path.join(ROOT_DIR, 'protos');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const LOG_FILE = process.env.DT_LOG_FILE || '/var/log/lumex-server.log';

const PUBLIC_HOST = process.env.DT_PUBLIC_HOST || '0.0.0.0';
const GRPC_PORT = Number(process.env.DT_GRPC_PORT || 8443);
const PANEL_PORT = Number(process.env.DT_PANEL_PORT || 8080);
// Endereço de escuta do painel. Use 127.0.0.1 quando houver Nginx (HTTPS) na frente.
const PANEL_BIND = process.env.DT_PANEL_BIND || '127.0.0.1';
const PANEL_HTTPS_ONLY = process.env.DT_PANEL_HTTPS_ONLY === '1';
const USE_TLS = String(process.env.DT_TLS || '1') !== '0';
// Requisições gRPC por minuto por IP (0 desativa). Atenua varredura em massa das configurações.
const GRPC_RATE_LIMIT = Number(process.env.DT_GRPC_RATE_LIMIT ?? 300);
const LOG_TAIL_BYTES = 512 * 1024;

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(CERTS_DIR, { recursive: true });

const FILES = {
  vps: path.join(DATA_DIR,'vps.json'),
  configs: path.join(DATA_DIR, 'configs.json'),
  categories: path.join(DATA_DIR, 'categories.json'),
  cdns: path.join(DATA_DIR, 'cdns.json'),
  texts: path.join(DATA_DIR, 'texts.json'),
  app_configs: path.join(DATA_DIR, 'app_configs.json'),
};

for (const [key, target] of Object.entries(FILES)) {
  if (!fs.existsSync(target)) {
    const tpl = path.join(ROOT_DIR, 'templates', 'data', `${key}.json`);
    writeAtomic(target, fs.existsSync(tpl) ? fs.readFileSync(tpl, 'utf8') : '[]\n');
  }
}

function readResource(key) {
  if (key === 'app_configs') return themeStore.activeResource();
  const snap = snapshot(FILES[key]);
  return { data: parse(snap, [], isRowList), revision: snap.revision };
}

function readJsonArray(key) {
  return readResource(key).data;
}

function writeJsonArray(key, data, revision) {
  validateRows(key, data);
  if (key === 'app_configs') return themeStore.updateActive(data, revision);
  const file = FILES[key];
  const snap = snapshot(file);
  requireRevision(revision, snap.revision);
  parse(snap, [], isRowList);
  validatePublication({ [key]: data });
  if (key==='configs') releases.archive(snap,data);
  return commit(file, snap, data, true);
}

function restoreJsonArray(key, revision) {
  if (key === 'app_configs') return themeStore.restoreActive(revision);
  const file = FILES[key];
  const current = snapshot(file);
  requireRevision(revision, current.revision);
  const backup = snapshot(file + '.bak');
  if (backup.raw === null) throw new DataError(404, 'Nenhum arquivo de backup (.bak) disponível.');
  const data = parse(backup, [], isRowList);
  validateRows(key, data);
  validatePublication({ [key]: data });
  if(key==='configs') releases.archive(current,data);
  if(key==='vps')commit(file,current,data,true);
  else writeAtomic(file, encode(data));
  return readResource(key);
}

function jsonDataError(res, error, defaultStatus = 500) {
  if (!(error instanceof DataError) && defaultStatus === 500) console.error('[dados]', error.message);
  const status = error instanceof DataError ? error.status : defaultStatus;
  const body = { error: status >= 500 ? 'Não foi possível acessar os dados do painel.' : error.message };
  if (error instanceof DataError && error.revision) body.revision = error.revision;
  if (error.sync) body.sync = error.sync;
  return res.status(status).json(body);
}

const { RecoverySettings } = require('./recovery_settings');
const { PerformanceSettings } = require('./performance_settings');
const releases = require('./releases')(DATA_DIR);
const performanceSettings = new PerformanceSettings(DATA_DIR);
const recoverySettings = new RecoverySettings(DATA_DIR);
const checkUserSettings = new CheckUserSettings(DATA_DIR);

const themeStore = new ThemeStore({
  beforePublish: app_configs => validatePublication({ app_configs }),
  dataDir: DATA_DIR,
  templateAppConfigsFile: path.join(ROOT_DIR, 'templates', 'data', 'app_configs.json'),
});

const apkBuilder = new ApkBuilder({
  certsDir: CERTS_DIR,
  keysDir: KEYS_DIR,
  publicHost: PUBLIC_HOST,
  grpcPort: GRPC_PORT,
  panelPort: PANEL_PORT,
  tls: USE_TLS,
});

const auth = new PanelAuth({
  dataDir: DATA_DIR,
  defaultUser: process.env.DT_PANEL_USER || 'admin',
  defaultPass: process.env.DT_PANEL_PASS || '',
});

// ============================================================================
// gRPC Server
// ============================================================================
const loaderOpts = {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
};

function loadProto(fileName) {
  const pkgDef = protoLoader.loadSync(path.join(PROTOS_DIR, fileName), loaderOpts);
  return grpc.loadPackageDefinition(pkgDef);
}

const textProto = loadProto('text.proto');
const deviceProto = loadProto('device.proto');
const configProto = loadProto('config.proto');
const appConfigProto = loadProto('appconfig.proto');

const replyPrivateKey = loadPrivateKey(KEYS_DIR);

function attachSignature(call, payloadStr) {
  const sig = signPayload(payloadStr, replyPrivateKey);
  const md = new grpc.Metadata();
  md.set('x-reply-sig', sig);
  call.sendMetadata(md);
}

function clientCapabilities(call) {
  return new Set(call.metadata.get('x-lumex-capabilities')
    .filter(value => typeof value === 'string').flatMap(value => value.split(',').map(cap => cap.trim())));
}

function mobileProfiles(capabilities, changes = {}) {
  const published = (changes.configs ?? readJsonArray('configs')).filter(c => {
    if ((c.status || 'ACTIVE') !== 'ACTIVE') return false;
    const mode = String(c.mode || c.type || '').trim().toUpperCase();
    if(mode==='MASTERDNS_SOCKS5'||(mode==='MASTERDNS'&&Number(c.md_cipher||5)!==5))return capabilities.has('lx-master-611');
    if (mode==='SOAR'||mode==='MASTERDNS') return capabilities.has('lx-dns-603');
    if (protocols602.modes.has(mode)) return capabilities.has('lx-protocols-602');
    if (mode === 'SSH_HCR2') return capabilities.has('ssh-hcr2');
    if (mode === 'SSH_HCR_FORJADO') return capabilities.has('ssh-hcr-forjado');
    if (mode === 'SSH_HCR_GAME') return capabilities.has('ssh-hcr-game');
    if (mode === 'SSH_HCR_TURBO') {
      const host = String(c.server?.host || c.host || c.server_host || '').trim();
      return capabilities.has('ssh-hcr-turbo-lab') && ['127.0.0.1', '10.0.2.2'].includes(host);
    }
    if (mode === 'SSH_BHTTP2') return capabilities.has('ssh-bhttp2');
    return true;
  }).map(normalizeConfigForApp);
  for(const p of published){delete p.lx_pool;delete p.lx_priority;}
  if(capabilities.has('lx-vps-610')){
    const ids=new Set(published.map(p=>String(p.id)));
    for(const v of require('./vps').mobile(changes.vps ?? readJsonArray('vps')))if(!ids.has(v.id))published.push(v);
  }
  return published;
}

// Mesmo conteúdo para a simulação antes da gravação e para a resposta assinada.
function mobileBundle(capabilities, revision, changes = {}) {
  return JSON.stringify({
    ...(revision ? { profilesRevision: revision } : {}),
    profiles: mobileProfiles(capabilities, changes),
    theme: changes.app_configs ?? themeStore.getActiveConfigs(),
    categories: (changes.categories ?? readJsonArray('categories')).filter(c => (c.status || 'ACTIVE') === 'ACTIVE'),
    endpoints: changes.cdns ?? readJsonArray('cdns'),
    texts: changes.texts ?? readJsonArray('texts'),
    vpnPerformance: changes.vpnPerformance ?? performanceSettings.mobile(),
    vpnRecovery: changes.vpnRecovery ?? recoverySettings.mobile(),
    ...(changes.checkUser ?? checkUserSettings.mobileSettings()),
  });
}

const mobileCaps = new Set(MOBILE_CAPABILITIES.split(','));
const serializeBundle = configProto.com.app.config.ConfigService.service.GetMobileBundle.responseSerialize;

function publicationSize(changes = {}) {
  // Toda revisão é um SHA-256 hexadecimal de 64 bytes, inclusive após a gravação.
  const data = mobileBundle(mobileCaps, '0'.repeat(64), changes);
  const bytes = serializeBundle({ data }).length;
  return { bytes, limit: MOBILE_LIMIT, excess: Math.max(0, bytes - MOBILE_LIMIT) };
}

function validatePublication(changes) {
  const sync = publicationSize(changes);
  if (!sync.excess) return;
  const error = new DataError(413,
    `Sincronização de ${sync.bytes} bytes. Limite de ${sync.limit} bytes (4 MiB). ` +
    `Reduza pelo menos ${sync.excess} ${sync.excess === 1 ? 'byte' : 'bytes'} em imagens, textos ou perfis. ` +
    'A publicação anterior foi mantida.');
  error.sync = sync;
  throw error;
}

function normalizeConfigForApp(c) {
  const out = { ...c };
  if (['SSH_HCR2', 'SSH_BHTTP2', 'SSH_HCR_TURBO', 'SSH_HCR_GAME', 'SSH_HCR_FORJADO'].includes(String(out.mode || out.type || '').trim().toUpperCase())) {
    // These accounts are entered on the device; do not publish stale credentials
    // when an existing profile is converted by an admin.
    for (const key of ['auth', 'username', 'password']) delete out[key];
  }
  const mode = String(out.mode || out.type || '').trim().toUpperCase();
  if (protocols602.modes.has(mode)) return protocols602.mobile(out,mode);
  if (mode === 'DNSTT' && typeof out.ssh_fingerprint === 'string') {
    out.ssh_fingerprint = out.ssh_fingerprint.trim();
  }
  if (['SSH_HCR_GAME', 'SSH_HCR_FORJADO'].includes(mode)) {
    out.mode = mode;
    out.type = mode;
    out.server = {
      host: String(out.server?.host ?? out.server_host ?? out.host ?? '').trim(),
      port: Number(out.server?.port ?? out.server_port ?? out.port),
    };
    out.ssh_fingerprint = String(out.ssh_fingerprint || '').trim();
    out.hcr_transport = out.hcr_transport ?? 'plain';
    out.udp_port = Number(out.udp_port ?? 0);
  }
  if (out.category && typeof out.category === 'object') {
    out.category_id = out.category.id;
  }
  return out;
}

function toApiFormat(c) {
  const mode602=String(c.mode||c.type||'').trim().toUpperCase();
  if(protocols602.modes.has(mode602))return protocols602.mobile(c,mode602);
  const hcrDedicated = ['SSH_HCR_GAME', 'SSH_HCR_FORJADO'].includes(String(c.mode || c.type || '').trim().toUpperCase());
  return {
    id: c.id,
    name: c.name || '',
    mode: c.mode || c.type || 'SSH_PROXY',
    status: c.status || 'ACTIVE',
    sorter: Number(c.sorter || 1),
    description: c.description || '',
    category: c.category || (c.category_id ? { id: c.category_id } : null),
    server: c.server || { host: c.server_host || c.host || '', port: Number(c.server_port || c.port || 443) },
    proxy: c.proxy || { host: c.proxy_host || '', port: Number(c.proxy_port || 80) },
    payload: c.payload || '',
    sni: c.sni || '',
    tls_version: c.tls_version || c.tls || 'TLSv1.2',
    ...(!hcrDedicated ? { auth: c.auth || {
      username: c.username || '',
      password: c.password || '',
      v2ray_uuid: c.uuid || '',
    } } : {}),
    udp_servers: Array.isArray(c.udp_servers) ? c.udp_servers : [],
    dns: Array.isArray(c.dns) ? c.dns : [],
    udp_port: Number(hcrDedicated ? c.udp_port ?? 0 : c.udp_port || 7300),
    config_v2ray: c.config_v2ray || '',
    config_openvpn: c.config_openvpn || '',
    ...(c.hcr_transport ? { hcr_transport: c.hcr_transport } : {}),
    ...(hcrDedicated && c.ssh_host_key_algorithm ? { ssh_host_key_algorithm: c.ssh_host_key_algorithm } : {}),
    ...(c.ssh_fingerprint ? { ssh_fingerprint: c.ssh_fingerprint } : {}),
    icon: c.icon || '',
  };
}

let grpcServerState = { active: false, port: GRPC_PORT };

const grpcLimiter = new RateLimiter({ max: GRPC_RATE_LIMIT, windowMs: 60 * 1000 });

// Envolve cada método com limite de requisições por IP.
function guardService(handlers) {
  const out = {};
  for (const [name, fn] of Object.entries(handlers)) {
    out[name] = (call, callback) => {
      const ip = peerIp(call.getPeer && call.getPeer());
      if (!grpcLimiter.allow(ip)) {
        if (grpcLimiter.shouldWarn(ip)) {
          console.warn(`[gRPC] Limite de requisições excedido por ${ip} (${GRPC_RATE_LIMIT}/min).`);
        }
        return callback({ code: grpc.status.RESOURCE_EXHAUSTED, message: 'Too many requests' });
      }
      return fn(call, callback);
    };
  }
  return out;
}

let checkingSync = false;
async function checkSync(port) {
  if (checkingSync) return;
  checkingSync = true;
  try {
    // O teste gRPC não envia um ID. Confira também a variante com revisão.
    const sync = publicationSize();
    if (sync.excess) {
      // Uma instalação antiga pode precisar do painel HTTP para reduzir os dados.
      grpcServerState = { active: false, port, sync };
      console.warn(`[gRPC] Sincronização de ${sync.bytes} bytes acima do limite de ${sync.limit}. Reduza a publicação no painel.`);
      return;
    }
    await verifyGrpcReadiness({
      port, tlsEnabled: USE_TLS, host: PUBLIC_HOST, certsDir: CERTS_DIR,
      publicKey: createPublicKey(replyPrivateKey),
    });
    grpcServerState = { active: true, port };
    console.log(`[gRPC] Escutando na porta ${port} (${USE_TLS ? 'TLS' : 'h2c'}); sincronização assinada verificada`);
  } finally { checkingSync = false; }
}

async function startGrpc() {
  const server = new grpc.Server();
  const rawAddService = server.addService.bind(server);
  server.addService = (def, handlers) => rawAddService(def, guardService(handlers));

  server.addService(configProto.com.app.config.ConfigService.service, {
    GetMobileBundle(call, callback) {
      try {
        const registration = releases.register(call.metadata.get('x-lumex-install')[0]);
        if (registration==='blocked') return callback({code:grpc.status.PERMISSION_DENIED,message:'Sincronização suspensa para esta instalação.'});
        const revision = registration ? snapshot(FILES.configs).revision : null;
        const data = mobileBundle(clientCapabilities(call), revision);
        // Até 3 bytes UTF-8 por unidade UTF-16 e até 6 bytes de tag e tamanho.
        // Evite serializar duas vezes as respostas pequenas.
        if (data.length * 3 + 6 > MOBILE_LIMIT && serializeBundle({ data }).length > MOBILE_LIMIT) {
          return callback({ code: grpc.status.RESOURCE_EXHAUSTED, message: 'Sincronização acima de 4 MiB.' });
        }
        attachSignature(call, data);
        callback(null, { data });
      } catch (err) {
        callback({ code: grpc.status.INTERNAL, message: 'Não foi possível carregar os dados do painel.' });
      }
    },
    GetConfig(call, callback) {
      try {
        const list = mobileProfiles(clientCapabilities(call));
        const payload = JSON.stringify(list);
        attachSignature(call, payload);
        callback(null, { data: payload });
      } catch (err) {
        callback({ code: grpc.status.INTERNAL, message: 'Não foi possível carregar os dados do painel.' });
      }
    },
    getCategories(call, callback) {
      try {
        const cats = readJsonArray('categories')
          .filter((c) => (c.status || 'ACTIVE') === 'ACTIVE')
          .map((c, i) => ({
            id: Number(c.id || i + 1),
            name: String(c.name || ''),
            color: String(c.color || '#5b8cff'),
            order: Number(c.sorter ?? c.order ?? i + 1),
          }));
        attachSignature(call, JSON.stringify(cats));
        callback(null, { data: cats });
      } catch (err) {
        callback({ code: grpc.status.INTERNAL, message: 'Não foi possível carregar os dados do painel.' });
      }
    },
    getEndpoints(call, callback) {
      try {
        const endpoints = readJsonArray('cdns').map((e, i) => ({
          id: String(e.id || i + 1),
          name: String(e.name || ''),
          type: String(e.type || 'CDN'),
          value: String(e.value || ''),
        }));
        attachSignature(call, JSON.stringify(endpoints));
        callback(null, { data: endpoints });
      } catch (err) {
        callback({ code: grpc.status.INTERNAL, message: 'Não foi possível carregar os dados do painel.' });
      }
    },
    getHash(call, callback) {
      try {
        const combined = JSON.stringify({
          configs: readJsonArray('configs'),
          categories: readJsonArray('categories').filter(c => (c.status || 'ACTIVE') === 'ACTIVE'),
          cdns: readJsonArray('cdns'),
          vpnPerformance: performanceSettings.mobile(),
          vpnRecovery: recoverySettings.mobile(),
          ...checkUserSettings.mobileSettings(),
        });
        const hash = sha256Hex(combined);
        attachSignature(call, hash);
        callback(null, { hash });
      } catch (err) {
        callback({ code: grpc.status.INTERNAL, message: 'Não foi possível carregar os dados do painel.' });
      }
    },
  });

  server.addService(appConfigProto.com.app.appConfig.AppConfigService.service, {
    GetAppConfig(call, callback) {
      try {
        const activeConfigs = checkUserSettings.mobileAppConfigs(themeStore.getActiveConfigs());
        const items = activeConfigs.map((row) => {
          const type = String(row.type || 'STRING').toUpperCase();
          const base = { name: String(row.name || ''), type };
          if (type === 'BOOLEAN' || typeof row.value === 'boolean') {
            base.bool_value = Boolean(row.value);
          } else if (type === 'INTEGER' || typeof row.value === 'number') {
            base.int_value = Number(row.value || 0);
          } else if (row.value && typeof row.value === 'object' && 'selected' in row.value) {
            base.string_value = String(row.value.selected ?? '');
          } else {
            base.string_value = String(row.value ?? '');
          }
          return base;
        });
        attachSignature(call, JSON.stringify(items));
        callback(null, { data: items });
      } catch (err) {
        callback({ code: grpc.status.INTERNAL, message: 'Não foi possível carregar os dados do painel.' });
      }
    },
    getHash(call, callback) {
      try {
        const hash = sha256Hex(JSON.stringify(checkUserSettings.mobileAppConfigs(themeStore.getActiveConfigs())));
        attachSignature(call, hash);
        callback(null, { hash });
      } catch (err) {
        callback({ code: grpc.status.INTERNAL, message: 'Não foi possível carregar os dados do painel.' });
      }
    },
  });

  server.addService(textProto.com.app.appText.TextService.service, {
    getTexts(call, callback) {
      try {
        const texts = readJsonArray('texts').map((t) => ({
          label: String(t.label || ''),
          text: String(t.text || ''),
        }));
        attachSignature(call, JSON.stringify(texts));
        callback(null, { texts });
      } catch (err) {
        callback({ code: grpc.status.INTERNAL, message: 'Não foi possível carregar os dados do painel.' });
      }
    },
    getHash(call, callback) {
      try {
        const hash = sha256Hex(JSON.stringify(readJsonArray('texts')));
        attachSignature(call, hash);
        callback(null, { hash });
      } catch (err) {
        callback({ code: grpc.status.INTERNAL, message: 'Não foi possível carregar os dados do painel.' });
      }
    },
  });

  const noop = (call, callback) => callback(null, {});
  server.addService(deviceProto.com.app.device.DeviceService.service, {
    SaveDevice: noop,
    SaveUsername: noop,
    SaveFcmToken: noop,
    UpdateLastSeen: noop,
    UpdateLocation: noop,
  });

  let creds;
  const serverPemPath = path.join(CERTS_DIR, 'server.pem');
  const serverKeyPath = path.join(KEYS_DIR, 'server.key');
  if (USE_TLS) {
    const cert = fs.readFileSync(serverPemPath);
    const key = fs.readFileSync(serverKeyPath);
    require('tls').createSecureContext({ cert, key });
    creds = grpc.ServerCredentials.createSsl(
      null,
      [{ cert_chain: cert, private_key: key }],
      false
    );
  } else {
    creds = grpc.ServerCredentials.createInsecure();
  }

  try {
    const expected = describeReplyKey(replyPrivateKey);
    verifyReplyKey(path.join(CERTS_DIR, 'server_reply_key.json'), expected);
    const port = await new Promise((resolve, reject) => {
      server.bindAsync(`0.0.0.0:${GRPC_PORT}`, creds, (err, boundPort) =>
        err ? reject(err) : resolve(boundPort));
    });
    await checkSync(port);
  } catch (err) {
    server.forceShutdown();
    throw err;
  }
}

// ============================================================================
// HTTP Admin Panel
// ============================================================================
const app = express();
app.disable('x-powered-by');
// Só confia em X-Forwarded-* vindo do proxy local (Nginx). Necessário para req.ip e req.secure corretos.
app.set('trust proxy', 'loopback');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  if (req.secure) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  }
  next();
});

// Só confirma prontidão depois que o próprio serviço verificou a sincronização.
app.get('/readyz', (_req, res) => {
  if (!grpcServerState.active) return res.sendStatus(503);
  return res.set('X-LumeX-Ready', 'signed-grpc').status(204).end();
});
app.use((req, res, next) => {
  if (PANEL_HTTPS_ONLY && !req.secure) return res.status(403).send('Acesse o Painel LumeX pelo endereço HTTPS.');
  return next();
});
app.use((req,res,next)=>{
  res.set('X-Content-Type-Options','nosniff').set('Referrer-Policy','no-referrer').set('X-Frame-Options','DENY');
  if(req.path.startsWith('/api/'))res.set('Cache-Control','no-store');
  next();
});
app.use(express.json({ limit: '10mb' }));
app.use(auth.middleware(path.join(PUBLIC_DIR, 'login.html')));
app.use('/api', (req,res,next) => {
  if (['PUT','POST','DELETE','PATCH'].includes(req.method)) {
    res.once('finish', () => {
      if (!req.route) return;
      if (grpcServerState.sync?.excess && res.statusCode < 300 && !req.route.path.startsWith('/api/auth/')) {
        checkSync(grpcServerState.port).catch(err => console.error('[gRPC] Falha na verificação:', err.message));
      }
      const action = String(req.route.path)
        .replace(':resource',Object.hasOwn(FILES,req.params?.resource)?req.params.resource:'resource')
        .replace(':op',/^(draft|publish|restore|discard|allow|block|remove)$/.test(req.params?.op)?req.params.op:'operation');
      try { releases.audit({method:req.method, action, status:res.statusCode}); }
      catch { console.error('[auditoria] Falha ao registrar operação'); }
    });
  }
  next();
});
app.get('/api/manage/summary', (req,res) => {
  try {
    res.set('Cache-Control','no-store').json({revision:readResource('configs').revision,sync:publicationSize(),...releases.summary()});
  } catch(e){jsonDataError(res,e);}
});
app.post('/api/manage/:op', (req,res) => {
  try {
    if (!req.is('application/json')) throw new DataError(415,'Envie JSON.');
    const revision=readResource('configs').revision;
    requireRevision(req.get('If-Match'),revision);
    releases.manage(req.params.op,req.body,revision, data => {
      if (!data.length && req.body.force!==true) throw new DataError(400,'Confirme a publicação vazia.');
      return writeJsonArray('configs',data,req.get('If-Match'));
    });
    res.json({ok:true});
  } catch(e){jsonDataError(res,e);}
});
app.use(express.static(PUBLIC_DIR));

const loginLimiter = new LoginLimiter({ maxFails: 5, windowMs: 15 * 60 * 1000, lockMs: 15 * 60 * 1000 });

// A flag Secure só é enviada quando a conexão chegou por HTTPS (ou DT_COOKIE_SECURE=1),
// para não quebrar o acesso direto por HTTP em instalações sem Nginx.
function sessionCookie(req, token) {
  const flags = ['Path=/', 'HttpOnly', 'SameSite=Strict'];
  if (token) flags.push(`Max-Age=${SESSION_TTL_MS / 1000}`);
  else flags.push('Max-Age=0');
  if (req.secure || process.env.DT_COOKIE_SECURE === '1') flags.push('Secure');
  return `${COOKIE_NAME}=${token ? encodeURIComponent(token) : ''}; ${flags.join('; ')}`;
}

// Retorna true (e já responde 429) se o IP estiver bloqueado por excesso de falhas.
function rejectIfLocked(req, res) {
  const wait = loginLimiter.retryAfter(req.ip);
  if (!wait) return false;
  res.setHeader('Retry-After', String(wait));
  res.status(429).json({ error: `Muitas tentativas. Tente novamente em ${Math.ceil(wait / 60)} min.` });
  return true;
}

app.post('/api/auth/login', (req, res) => {
  if (rejectIfLocked(req, res)) return;
  const { username, password } = req.body || {};
  if (!auth.verify(username, password)) {
    loginLimiter.fail(req.ip);
    console.warn(`[Painel] Falha de login de ${req.ip}`);
    return res.status(401).json({ error: 'Usuário ou senha inválidos.' });
  }
  loginLimiter.success(req.ip);
  const token = auth.createSession(String(username || '').trim());
  res.setHeader('Set-Cookie', sessionCookie(req, token));
  res.json({ ok: true });
});

app.post('/api/auth/logout', (req, res) => {
  auth.destroySession(req.sessionToken);
  res.setHeader('Set-Cookie', sessionCookie(req, null));
  res.json({ ok: true });
});

// Atualizações automáticas e consultas normais não estendem a sessão.
app.post('/api/auth/activity', (req, res) => {
  if (!auth.touchSession(req)) return res.status(401).json({ error: 'Sessão expirada.' });
  return res.json({ ok: true });
});

app.get('/api/auth/state', (_req, res) => {
  res.json(auth.state());
});

app.post('/api/auth/change', (req, res) => {
  if (rejectIfLocked(req, res)) return;
  try {
    const { current, newPassword } = req.body || {};
    try {
      auth.changePassword(current, newPassword);
    } catch (e) {
      if (/atual incorreta/i.test(e.message)) loginLimiter.fail(req.ip);
      throw e;
    }
    const st = auth.state();
    const token = auth.createSession(st.user);
    res.setHeader('Set-Cookie', sessionCookie(req, token));
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get('/api/status', (_req, res) => {
  res.json({
    grpc: grpcServerState,
    dataDir: DATA_DIR,
    host: PUBLIC_HOST,
    tls: USE_TLS,
  });
});

app.get('/api/vpn-performance', (_req, res) => {
  try { res.json(performanceSettings.read()); }
  catch (e) { jsonDataError(res, e); }
});
app.put('/api/vpn-performance', (req, res) => {
  try { res.json(performanceSettings.update(req.body, req.get('If-Match'), vpnPerformance => validatePublication({ vpnPerformance }))); }
  catch (e) { jsonDataError(res, e); }
});

app.get('/api/vpn-recovery', (_req, res) => {
  try { res.json(recoverySettings.read()); }
  catch (e) { jsonDataError(res, e); }
});
app.put('/api/vpn-recovery', (req, res) => {
  try { res.json(recoverySettings.update(req.body, req.get('If-Match'), vpnRecovery => validatePublication({ vpnRecovery }))); }
  catch (e) { jsonDataError(res, e); }
});

app.get('/api/checkuser', (_req, res) => {
  try { res.json(checkUserSettings.read()); }
  catch (e) { jsonDataError(res, e); }
});

app.put('/api/checkuser', (req, res) => {
  try { res.json(checkUserSettings.update(req.body, req.get('If-Match'), checkUser => validatePublication({ checkUser }))); }
  catch (e) { jsonDataError(res, e); }
});

app.get('/api/config-schema', (_req, res) => {
  res.json(schema);
});

app.get('/api/configs/export', (req, res) => {
  try {
    const formato = String(req.query.formato || 'app');
    const list = readJsonArray('configs');
    res.json(formato === 'api' ? list.map(toApiFormat) : list.map(normalizeConfigForApp));
  } catch (e) { jsonDataError(res, e); }
});

app.post('/api/configs/import', (req, res) => {
  try {
    const raw = req.body && req.body.data;
    validateRows('configs', raw);
    if (!raw.length && req.body.force !== true) {
      throw new DataError(400, 'Confirme para apagar todos os itens.');
    }
    const isApi = raw.some(item => item.server && typeof item.server === 'object');
    const normalized = raw.map((item, idx) => ({
      ...item,
      id: item.id || Date.now() + idx,
      status: item.status || 'ACTIVE',
      mode: item.mode || item.type || 'SSH_PROXY',
      type: item.type || item.mode || 'SSH_PROXY',
    }));
    const revision = writeJsonArray('configs', normalized, req.get('If-Match'));
    res.json({ ok: true, count: normalized.length, formato: isApi ? 'api' : 'app', revision });
  } catch (e) { jsonDataError(res, e); }
});

// Temas do aplicativo: ações compartilham a revisão da galeria.
app.get('/api/app-themes', (_req, res) => {
  try { res.json(themeStore.list()); }
  catch (e) { jsonDataError(res, e); }
});

app.post('/api/app-themes', (req, res) => {
  try {
    const theme = themeStore.create(req.body || {}, req.get('If-Match'));
    res.json(theme);
  } catch (e) { jsonDataError(res, e, 400); }
});

app.post('/api/app-themes/import', (req, res) => {
  try {
    const { name, appConfigs } = req.body || {};
    validateRows('app_configs', appConfigs);
    const theme = themeStore.create({ name: name || 'Tema Importado', appConfigs }, req.get('If-Match'));
    res.json(theme);
  } catch (e) { jsonDataError(res, e, 400); }
});

app.get('/api/app-themes/:id', (req, res) => {
  try {
    const theme = themeStore.get(req.params.id);
    if (!theme) return res.status(404).json({ error: 'Tema não encontrado.' });
    res.json(theme);
  } catch (e) { jsonDataError(res, e); }
});

app.put('/api/app-themes/:id', (req, res) => {
  try {
    res.json(themeStore.update(req.params.id, req.body || {}, req.get('If-Match')));
  } catch (e) { jsonDataError(res, e, 400); }
});

app.post('/api/app-themes/:id/activate', (req, res) => {
  try {
    res.json(themeStore.activate(req.params.id, req.get('If-Match')));
  } catch (e) { jsonDataError(res, e, 400); }
});

app.delete('/api/app-themes/:id', (req, res) => {
  try {
    const revision = themeStore.remove(req.params.id, req.get('If-Match'));
    res.json({ ok: true, revision });
  } catch (e) { jsonDataError(res, e, 400); }
});

// Build APK endpoints
const baseUpload = new BaseUpload(apkBuilder);
app.get('/api/build-info', (req, res) => {
  const info = apkBuilder.info();
  res.json({ ...info, editions: apkBuilder.editions(info), baseUpload: req.secure ? baseUpload.info()
    : { enabled: false, reason: 'Acesse o painel por HTTPS para enviar uma base.' } });
});

function allowBaseUpload(req, res, next) {
  if (!req.secure) return res.status(403).json({ error: 'Use HTTPS para enviar a base.' });
  // A cross-site form cannot send this header. No CORS is enabled for these routes.
  if (req.get('X-LumeX-Upload') !== 'apk-base' || req.get('Sec-Fetch-Site') === 'cross-site') {
    return res.status(403).json({ error: 'Envie o arquivo pela tela Build APK.' });
  }
  if (!req.sessionToken) return res.status(401).json({ error: 'Não autenticado.' });
  auth.touchSession(req);
  next();
}

function uploadError(req, res, error) {
  if (req.destroyed && !req.complete) return;
  if (error instanceof UploadError) return res.status(error.status).json({ error: error.message });
  console.error('Falha no envio de APK base:', error.code || error.name);
  return res.status(500).json({ error: 'Não foi possível guardar o APK na VPS. Verifique espaço e permissões e tente novamente.' });
}

app.post('/api/build-base-upload', allowBaseUpload, (req, res) => {
  try {
    res.status(201).json(baseUpload.start(req.sessionToken, req.body?.size));
  } catch (error) { uploadError(req, res, error); }
});

app.put('/api/build-base-upload/:id', allowBaseUpload, async (req, res) => {
  const rawLength = req.get('Content-Length') || '';
  const rawOffset = req.get('X-LumeX-Offset') || '';
  if (req.get('Content-Type') !== 'application/octet-stream' ||
      req.get('Content-Encoding') || !/^\d{1,9}$/.test(rawLength) || !/^\d{1,9}$/.test(rawOffset)) {
    return res.status(400).json({ error: 'Bloco inválido.' });
  }
  try {
    req.setTimeout(45_000, () => req.destroy());
    const result = await baseUpload.append(req.params.id, req.sessionToken, Number(rawOffset), Number(rawLength), req);
    res.json(result);
  } catch (error) { uploadError(req, res, error); }
  finally { if (!req.destroyed) req.setTimeout(0); }
});

app.delete('/api/build-base-upload/:id', allowBaseUpload, (req, res) => {
  try {
    baseUpload.cancel(req.params.id, req.sessionToken);
    res.status(204).end();
  } catch (error) { uploadError(req, res, error); }
});

app.get('/api/build-keys/:name', (req, res) => {
  const allowed = new Set(['ca.pem', 'server_reply_key.json']);
  const name = req.params.name;
  if (!allowed.has(name)) return res.status(404).json({ error: 'Chave não disponível.' });
  const file = path.join(CERTS_DIR, name);
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'Arquivo ainda não gerado.' });
  res.download(file, name);
});

app.post('/api/build', (req, res) => {
  try {
    const job = apkBuilder.startBuild(req.body?.edition);
    res.json(job);
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.get('/api/build/current', (_req, res) => {
  res.json({ job: apkBuilder.getCurrentJob() });
});

app.get('/api/build/:id', (req, res) => {
  const job = apkBuilder.getJob(req.params.id);
  if (!job) return res.status(404).json({ error: 'Build não encontrado.' });
  res.json(job);
});

app.get('/api/build/:id/download', (req, res) => {
  const job = apkBuilder.getJob(req.params.id);
  if (!job || job.status !== 'done' || !fs.existsSync(job.apkPath)) {
    return res.status(404).json({ error: 'APK não disponível para download.' });
  }
  res.download(job.apkPath, job.edition === 'arm64' ? 'LumeX-VPN-ARM64.apk' : 'LumeX-VPN.apk');
});

// Logs
app.get('/api/logs', (req, res) => {
  const n = Math.min(Math.max(Number(req.query.n || 300), 10), 2000);
  if (!fs.existsSync(LOG_FILE)) {
    return res.json({ lines: ['(arquivo de log ainda não criado)'] });
  }
  try {
    // Lê só o final do arquivo (evita carregar logs enormes na memória).
    const fd = fs.openSync(LOG_FILE, 'r');
    try {
      const { size } = fs.fstatSync(fd);
      const len = Math.min(size, LOG_TAIL_BYTES);
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, size - len);
      let lines = buf.toString('utf8').split(/\r?\n/);
      if (size > len) lines = lines.slice(1); // primeira linha pode estar cortada
      res.json({ lines: lines.filter(Boolean).slice(-n) });
    } finally {
      fs.closeSync(fd);
    }
  } catch (e) {
    res.status(500).json({ error: `Não foi possível ler o log: ${e.message}` });
  }
});

// CRUD genérico dos JSONs (configs, categories, cdns, texts, app_configs)
function authorizeVps(req,res){
  if(req.params.resource!=='vps')return true;
  if(rejectIfLocked(req,res))return false;
  if(typeof req.body?.current!=='string'||!req.body.current||req.body.current.length>2048||!auth.verify(auth.state().user,req.body.current)){
    loginLimiter.fail(req.ip);
    res.status(403).json({error:'Confirme a senha do administrador.'});return false;
  }
  loginLimiter.success(req.ip);return true;
}
app.get('/api/:resource', (req, res) => {
  const { resource } = req.params;
  if (!Object.hasOwn(FILES, resource)) return res.status(404).json({ error: 'Recurso desconhecido.' });
  try { res.json(readResource(resource)); }
  catch (e) { jsonDataError(res, e); }
});

app.put('/api/:resource', (req, res) => {
  if(!authorizeVps(req,res))return;
  const { resource } = req.params;
  if (!Object.hasOwn(FILES, resource)) return res.status(404).json({ error: 'Recurso desconhecido.' });
  try {
    const { data, force } = req.body || {};
    if (Array.isArray(data) && !data.length && force !== true) {
      throw new DataError(400, 'Confirme para apagar todos os itens.');
    }
    const revision = writeJsonArray(resource, data, req.get('If-Match'));
    res.json({ ok: true, count: data.length, revision });
  } catch (e) { jsonDataError(res, e); }
});

app.post('/api/:resource/restore', (req, res) => {
  if(!authorizeVps(req,res))return;
  const { resource } = req.params;
  if (!Object.hasOwn(FILES, resource)) return res.status(404).json({ error: 'Recurso desconhecido.' });
  try {
    const { data, revision } = restoreJsonArray(resource, req.get('If-Match'));
    res.json({ ok: true, count: data.length, revision });
  } catch (e) { jsonDataError(res, e); }
});

if (!auth.state().custom && !process.env.DT_PANEL_PASS) {
  console.warn('[Painel] Login desativado: configure uma senha pelo menu lumex, opção 11 → 2.');
}
const panelIsLoopback = PANEL_BIND === '127.0.0.1' || PANEL_BIND === '::1';
if (!panelIsLoopback) {
  console.warn('[Painel] AVISO: painel acessível por HTTP sem criptografia. Use Nginx + SSL (menu 05) e DT_PANEL_BIND=127.0.0.1.');
}

startGrpc().then(() => {
  app.listen(PANEL_PORT, PANEL_BIND, () => {
    console.log(`[Painel] Escutando em http://${PANEL_BIND}:${PANEL_PORT}`);
  });
}).catch(err => {
  console.error('[LumeX] Falha na verificação inicial:', err.message);
  process.exitCode = 1;
});
