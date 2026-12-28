'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PanelAuth, COOKIE_NAME } = require('../src/panel_auth');

test('malformed cookie does not abort request cookie parsing', () => {
  const auth = new PanelAuth({ dataDir: os.tmpdir(), defaultPass: 'not-used' });
  const cookies = auth.parseCookies({
    headers: { cookie: `${COOKIE_NAME}=bad%ZZ; theme=dark%20blue` },
  });
  assert.equal(cookies.theme, 'dark blue');
  assert.equal(Object.hasOwn(cookies, COOKIE_NAME), false);
});

test('cookie names cannot mutate the parser object prototype', () => {
  const auth = new PanelAuth({ dataDir: os.tmpdir(), defaultPass: 'not-used' });
  const cookies = auth.parseCookies({
    headers: { cookie: '__proto__=polluted; constructor=unexpected; theme=dark' },
  });
  assert.equal(Object.getPrototypeOf(cookies), null);
  assert.equal(cookies.theme, 'dark');
  assert.equal(Object.hasOwn(cookies, '__proto__'), true);
});

test('password changes replace auth file atomically with private permissions', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumex-panel-auth-'));
  try {
    const auth = new PanelAuth({ dataDir: dir, defaultUser: 'admin', defaultPass: 'old-password' });
    const token = auth.createSession('admin');
    auth.changePassword('old-password', 'new-password-123');
    assert.equal(auth.verify('admin', 'new-password-123'), true);
    assert.equal(auth.verify('admin', 'old-password'), false);
    assert.equal(auth.getSession({ headers: { cookie: `${COOKIE_NAME}=${token}` } }), null);
    assert.equal(fs.statSync(path.join(dir, '.panel_auth.json')).mode & 0o777, 0o600);
    assert.deepEqual(fs.readdirSync(dir), ['.panel_auth.json']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
