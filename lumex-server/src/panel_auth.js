const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const COOKIE_NAME = 'dt_panel_session';
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const SESSION_IDLE_MS = 10 * 60 * 1000;

class PanelAuth {
  constructor({ dataDir, defaultUser = 'admin', defaultPass = '', now = Date.now }) {
    this.authFile = path.join(dataDir, '.panel_auth.json');
    this.defaultUser = defaultUser;
    this.defaultPass = defaultPass;
    this.sessions = new Map();
    this.now = now;
  }

  _readCustom() {
    try {
      if (!fs.existsSync(this.authFile)) return null;
      return JSON.parse(fs.readFileSync(this.authFile, 'utf8'));
    } catch (_) {
      return null;
    }
  }

  state() {
    const custom = this._readCustom();
    return {
      custom: !!(custom && custom.hash && custom.salt),
      user: (custom && custom.user) || this.defaultUser,
    };
  }

  _hashPassword(password, saltHex) {
    const salt = saltHex ? Buffer.from(saltHex, 'hex') : crypto.randomBytes(16);
    const derived = crypto.scryptSync(String(password), salt, 64);
    return { salt: salt.toString('hex'), hash: derived.toString('hex') };
  }

  verify(user, password) {
    const st = this.state();
    if (String(user || '').trim() !== st.user) return false;
    const custom = this._readCustom();
    if (custom && custom.hash && custom.salt) {
      const check = this._hashPassword(password, custom.salt);
      const a = Buffer.from(check.hash, 'hex');
      const b = Buffer.from(custom.hash, 'hex');
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    }
    if (!this.defaultPass) return false;
    const a = Buffer.from(String(password || ''));
    const b = Buffer.from(String(this.defaultPass || ''));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  changePassword(currentPassword, newPassword) {
    const st = this.state();
    if (!this.verify(st.user, currentPassword)) {
      throw new Error('Senha atual incorreta.');
    }
    if (!newPassword || String(newPassword).length < 8) {
      throw new Error('A nova senha precisa ter pelo menos 8 caracteres.');
    }
    const { salt, hash } = this._hashPassword(newPassword);
    const tempFile = path.join(
      path.dirname(this.authFile),
      `.panel_auth.${process.pid}.${crypto.randomBytes(8).toString('hex')}.tmp`
    );
    try {
      fs.writeFileSync(
        tempFile,
        JSON.stringify({ user: st.user, salt, hash, updatedAt: new Date().toISOString() }, null, 2) + '\n',
        { mode: 0o600, flag: 'wx' }
      );
      fs.renameSync(tempFile, this.authFile);
    } finally {
      try { fs.unlinkSync(tempFile); } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
    this.sessions.clear();
  }

  createSession(user) {
    const token = crypto.randomBytes(32).toString('hex');
    const now = this.now();
    for (const [id, session] of this.sessions) {
      if (now >= session.expiresAt || now >= session.idleUntil) this.sessions.delete(id);
    }
    this.sessions.set(token, { user, expiresAt: now + SESSION_TTL_MS, idleUntil: now + SESSION_IDLE_MS });
    return token;
  }

  destroySession(token) {
    if (token) this.sessions.delete(token);
  }

  parseCookies(req) {
    const header = req.headers.cookie || '';
    const out = Object.create(null);
    for (const part of header.split(';')) {
      const idx = part.indexOf('=');
      if (idx > 0) {
        const key = part.slice(0, idx).trim();
        const value = part.slice(idx + 1).trim();
        if (!key) continue;
        try {
          out[key] = decodeURIComponent(value);
        } catch (_) {
          // Ignore malformed cookie values instead of failing the whole request.
        }
      }
    }
    return out;
  }

  getSession(req) {
    const cookies = this.parseCookies(req);
    const token = cookies[COOKIE_NAME];
    if (!token) return null;
    const sess = this.sessions.get(token);
    if (!sess) return null;
    const now = this.now();
    if (now >= sess.expiresAt || now >= sess.idleUntil) {
      this.sessions.delete(token);
      return null;
    }
    return { token, ...sess };
  }

  touchSession(req) {
    const session = this.getSession(req);
    if (!session) return false;
    this.sessions.get(session.token).idleUntil = this.now() + SESSION_IDLE_MS;
    return true;
  }

  middleware(loginPagePath) {
    return (req, res, next) => {
      if (
        req.path === '/login' ||
        req.path === '/api/auth/login' ||
        req.path === '/lumex.svg' ||
        req.path === '/style.css' ||
        req.path === '/appearance.js' ||
        req.path === '/panel-locale.js' ||
        req.path === '/theme.css'
      ) {
        return next();
      }
      if (req.path.startsWith('/api/') || req.path === '/' || req.path.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-store');
      }
      const sess = this.getSession(req);
      if (sess) {
        req.panelUser = sess.user;
        req.sessionToken = sess.token;
        return next();
      }
      if (req.path.startsWith('/api/')) {
        return res.status(401).json({ error: 'Não autenticado.' });
      }
      return res.sendFile(loginPagePath);
    };
  }
}

module.exports = { PanelAuth, COOKIE_NAME, SESSION_TTL_MS };
