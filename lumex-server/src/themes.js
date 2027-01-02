const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DataError, writeAtomic, snapshot, parse, requireRevision, encode, commit, isRowList, isRecord, validateRows } = require('./json_store');

const PREVIEW_KEYS = new Set([
  'APP_LOGO',
  'APP_BACKGROUND_COLOR',
  'APP_NATIVE_BACKGROUND_COLOR',
  'APP_NATIVE_BACKGROUND_GRADIENT_START_COLOR',
  'APP_NATIVE_CARD_COLOR',
  'APP_NATIVE_MENU_CARD_COLOR',
  'APP_NATIVE_BUTTON_COLOR',
  'APP_NATIVE_TEXT_COLOR',
  'APP_NATIVE_MENU_ITEM_TITLE_COLOR',
  'APP_LAYOUT_WEBVIEW_ENABLED',
  'APP_LAYOUT_WEBVIEW',
  'APP_WEB_HOME_CONTENT',
  'APP_WEB_PAGE_CONTENT',
  'APP_WEB_VIEW',
]);

const linkKeys = ['APP_HOME_URL', 'APP_TERMS_URL'];

function withLinkFields(rows) {
  const missing = linkKeys.filter(key => !rows.some(row => row?.name === key));
  return [...rows, ...missing.map(name => ({ name, type: 'STRING', value: '' }))];
}

function validateLinks(rows) {
  for (const row of rows) {
    if (!linkKeys.includes(row?.name)) continue;
    const text = String(row.value ?? '').trim();
    if (!text) { row.value = ''; continue; }
    let url;
    try { url = new URL(text); } catch (_) {}
    if (!/^https?:\/\//i.test(text) || !url || !url.hostname || url.username || url.password || /[\\\s]/.test(text)) {
      throw new Error('Informe uma URL completa http:// ou https:// sem credenciais, ou deixe o campo vazio.');
    }
    row.value = url.href;
  }
  return rows;
}

class ThemeStore {
  constructor({ dataDir, templateAppConfigsFile, beforePublish }) {
    this.beforePublish = beforePublish;
    this.dataDir = dataDir;
    this.themesFile = path.join(dataDir, 'app_themes.json');
    this.activeFile = path.join(dataDir, 'app_configs.json');
    this.templateFile = templateAppConfigsFile;
    this._ensureInitialized();
  }

  _defaultConfigs() {
    try {
      if (this.templateFile && fs.existsSync(this.templateFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.templateFile, 'utf8'));
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
    } catch (_) {}
    return [];
  }

  _ensureInitialized() {
    const current = snapshot(this.themesFile);
    if (current.raw !== null) return;
    const initialConfigs = parse(snapshot(this.activeFile), this._defaultConfigs(), isRowList);
    const defaultTheme = {
      id: 'default',
      name: 'Tema Padrão',
      updatedAt: new Date().toISOString(),
      appConfigs: initialConfigs,
    };
    this._saveStore({ activeId: 'default', themes: [defaultTheme] }, current);
  }

  _readStore() {
    this._ensureInitialized();
    const snap = snapshot(this.themesFile);
    const store = parse(snap, null, raw =>
      isRecord(raw) && isRowList(raw.themes) && raw.themes.length > 0 &&
      raw.themes.every(theme => typeof theme.id === 'string' && isRowList(theme.appConfigs)) &&
      raw.themes.some(theme => theme.id === raw.activeId));
    if (!store) throw new DataError(422, 'Não foi possível carregar a galeria de temas.', snap.revision);
    return { store, snap };
  }

  _saveStore(store, snap) {
    const revision = commit(this.themesFile, snap, store, true);
    // app_themes.json é a fonte de verdade. O espelho legado não participa da revisão.
    const active = store.themes.find(theme => theme.id === store.activeId);
    try {
      const mirror = snapshot(this.activeFile);
      if (mirror.raw !== encode(active.appConfigs)) {
        let valid = false;
        try { parse(mirror, [], isRowList); valid = true; } catch (err) {
          if (!(err instanceof DataError)) throw err;
        }
        commit(this.activeFile, mirror, active.appConfigs, valid);
      }
    } catch (err) {
      console.warn('[temas] Não foi possível atualizar o espelho legado:', err.message);
    }
    return revision;
  }

  _buildPreview(appConfigs) {
    const preview = {};
    for (const item of appConfigs || []) {
      const name = String((item && item.name) || '').trim().toUpperCase();
      if (PREVIEW_KEYS.has(name)) {
        preview[name] = item.value;
      }
    }
    return preview;
  }

  list() {
    const { store, snap } = this._readStore();
    const themes = store.themes.map((t) => ({
      id: t.id,
      name: t.name,
      active: t.id === store.activeId,
      updatedAt: t.updatedAt,
      preview: this._buildPreview(t.appConfigs),
    }));
    return { activeId: store.activeId, themes, revision: snap.revision };
  }

  get(id) {
    const { store, snap } = this._readStore();
    const theme = store.themes.find((t) => String(t.id) === String(id));
    if (!theme) return null;
    return {
      ...theme,
      appConfigs: withLinkFields(theme.appConfigs || []),
      active: theme.id === store.activeId,
      revision: snap.revision,
      preview: this._buildPreview(theme.appConfigs),
    };
  }

  getActiveConfigs() {
    return this.activeResource().data;
  }

  activeResource() {
    const { store, snap } = this._readStore();
    const active = store.themes.find(t => t.id === store.activeId);
    return { data: active.appConfigs, revision: snap.revision };
  }

  updateActive(appConfigs, revision) {
    const { store, snap } = this._readStore();
    requireRevision(revision, snap.revision);
    const active = store.themes.find(t => t.id === store.activeId);
    active.appConfigs = validateLinks(validateRows('app_configs', appConfigs));
    this.beforePublish?.(active.appConfigs);
    active.updatedAt = new Date().toISOString();
    return this._saveStore(store, snap);
  }

  restoreActive(revision) {
    const { store, snap } = this._readStore();
    requireRevision(revision, snap.revision);
    const backup = snapshot(this.themesFile + '.bak');
    if (backup.raw === null) throw new DataError(404, 'Nenhum arquivo de backup (.bak) disponível.');
    const active = store.themes.find(t => t.id === store.activeId);
    const previous = parse(backup, null, raw => isRecord(raw) && isRowList(raw.themes));
    const candidate = previous.themes.find(t => t.id === active.id);
    if (!candidate) throw new DataError(404, 'O backup não contém o tema ativo atual.');
    this.updateActive(candidate.appConfigs, revision);
    return this.activeResource();
  }

  create({ name, sourceId, appConfigs }, revision) {
    const { store, snap } = this._readStore();
    requireRevision(revision, snap.revision);
    if (appConfigs !== undefined) validateRows('app_configs', appConfigs);
    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanName) throw new Error('Informe o nome do tema.');

    let baseConfigs = Array.isArray(appConfigs) ? JSON.parse(JSON.stringify(appConfigs)) : null;
    if (!baseConfigs && sourceId) {
      const src = store.themes.find((t) => String(t.id) === String(sourceId));
      if (src) baseConfigs = JSON.parse(JSON.stringify(src.appConfigs));
    }
    if (!baseConfigs) {
      const active = store.themes.find((t) => t.id === store.activeId) || store.themes[0];
      baseConfigs = active ? JSON.parse(JSON.stringify(active.appConfigs)) : this._defaultConfigs();
    }

    const id = 'theme-' + crypto.randomBytes(4).toString('hex');
    const created = {
      id,
      name: cleanName,
      updatedAt: new Date().toISOString(),
      appConfigs: validateLinks(validateRows('app_configs', baseConfigs)),
    };
    store.themes.push(created);
    const next = this._saveStore(store, snap);
    return { ...created, active: false, preview: this._buildPreview(created.appConfigs), revision: next };
  }

  update(id, { name, appConfigs }, revision) {
    const { store, snap } = this._readStore();
    requireRevision(revision, snap.revision);
    const theme = store.themes.find((t) => String(t.id) === String(id));
    if (!theme) throw new DataError(404, 'Tema não encontrado.');

    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim()) throw new DataError(400, 'Informe o nome do tema.');
      theme.name = name.trim();
    }
    if (appConfigs !== undefined) {
      theme.appConfigs = validateLinks(validateRows('app_configs', appConfigs));
      if (theme.id === store.activeId) this.beforePublish?.(theme.appConfigs);
    }
    theme.updatedAt = new Date().toISOString();
    const next = this._saveStore(store, snap);
    return { ...theme, active: theme.id === store.activeId, preview: this._buildPreview(theme.appConfigs), revision: next };
  }

  activate(id, revision) {
    const { store, snap } = this._readStore();
    requireRevision(revision, snap.revision);
    const theme = store.themes.find((t) => String(t.id) === String(id));
    if (!theme) throw new Error('Tema não encontrado.');
    this.beforePublish?.(theme.appConfigs);
    store.activeId = theme.id;
    this._saveStore(store, snap);
    return this.list();
  }

  remove(id, revision) {
    const { store, snap } = this._readStore();
    requireRevision(revision, snap.revision);
    if (String(id) === String(store.activeId)) {
      throw new Error('Não é possível excluir o tema ativo no APK.');
    }
    const idx = store.themes.findIndex((t) => String(t.id) === String(id));
    if (idx < 0) throw new Error('Tema não encontrado.');
    store.themes.splice(idx, 1);
    return this._saveStore(store, snap);
  }
}

module.exports = { ThemeStore };
