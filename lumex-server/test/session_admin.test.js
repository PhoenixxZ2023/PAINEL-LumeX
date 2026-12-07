'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { PanelAuth, COOKIE_NAME, SESSION_TTL_MS } = require('../src/panel_auth');
const { changePanelUsername } = require('../src/panel_username');

const idle = 10 * 60 * 1000;
function clock() {
  let now = 0;
  const auth = new PanelAuth({ dataDir: '/unused', now: () => now });
  const token = auth.createSession('admin');
  const req = { headers: { cookie: `${COOKIE_NAME}=${token}` } };
  return { auth, req, set(time) { now = time; } };
}

test('consultas automáticas não renovam a sessão e ela expira no limite de dez minutos', () => {
  const { auth, req, set } = clock();
  for (let time = 0; time < idle; time += 15000) {
    set(time);
    assert.ok(auth.getSession(req));
  }
  set(idle);
  assert.equal(auth.getSession(req), null);
  assert.equal(auth.touchSession(req), false);
});

test('interação renova inatividade, mas 12 horas é o limite absoluto', () => {
  const { auth, req, set } = clock();
  const cadence = idle - 1000;
  for (let time = cadence; time < SESSION_TTL_MS; time += cadence) {
    set(time);
    assert.equal(auth.touchSession(req), true);
  }
  set(SESSION_TTL_MS - 1);
  assert.ok(auth.getSession(req));
  set(SESSION_TTL_MS);
  assert.equal(auth.getSession(req), null);
});

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lumex-panel-user-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const env = path.join(root, 'server.env');
  const authFile = path.join(root, '.panel_auth.json');
  const contents = '# comentários mantidos\nDT_PANEL_USER=admin\nDT_PANEL_PASS=original-local\nDT_PANEL_PORT=8080\n';
  fs.writeFileSync(env, contents, { mode: 0o600 });
  return { root, env, authFile, contents };
}

test('troca o usuário inicial sem mudar a senha nem outras opções', t => {
  const { root, env, authFile } = fixture(t);
  changePanelUsername(env, authFile, 'joao.painel');
  assert.equal(fs.existsSync(authFile), false);
  assert.equal(fs.readFileSync(env, 'utf8'),
    '# comentários mantidos\nDT_PANEL_PASS=original-local\nDT_PANEL_PORT=8080\nDT_PANEL_USER=joao.painel\n');
  assert.equal(fs.statSync(env).mode & 0o777, 0o600);
  const current = new PanelAuth({ dataDir: root, defaultUser: 'joao.painel', defaultPass: 'original-local' });
  assert.equal(current.verify('admin', 'original-local'), false);
  assert.equal(current.verify('joao.painel', 'original-local'), true);
});

test('mantém salt, hash e senha personalizada ao trocar o nome', t => {
  const { root, env, authFile } = fixture(t);
  new PanelAuth({ dataDir: root, defaultPass: 'original-local' }).changePassword('original-local', 'minha-senha-teste');
  const old = JSON.parse(fs.readFileSync(authFile, 'utf8'));
  changePanelUsername(env, authFile, 'joao-painel');
  assert.deepEqual(JSON.parse(fs.readFileSync(authFile, 'utf8')), { ...old, user: 'joao-painel' });
  const auth = new PanelAuth({ dataDir: root, defaultUser: 'joao-painel', defaultPass: 'original-local' });
  assert.equal(auth.verify('admin', 'minha-senha-teste'), false);
  assert.equal(auth.verify('joao-painel', 'minha-senha-teste'), true);
  assert.equal(auth.verify('joao-painel', 'original-local'), false);
});

test('não altera arquivos quando o nome ou a configuração personalizada é inválida', t => {
  const { env, authFile, contents } = fixture(t);
  assert.throws(() => changePanelUsername(env, authFile, 'nome inválido'), /Use de 3 a 32/);
  fs.writeFileSync(authFile, '{');
  assert.throws(() => changePanelUsername(env, authFile, 'joao-painel'), SyntaxError);
  assert.equal(fs.readFileSync(env, 'utf8'), contents);
  assert.equal(fs.readFileSync(authFile, 'utf8'), '{');
});
