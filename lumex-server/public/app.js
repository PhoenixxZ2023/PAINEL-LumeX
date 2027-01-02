/* Painel LumeX - edicao dos JSONs servidos via gRPC */
(() => {
  window.LumeXLocale?.mount();
  const t = window.LumeXLocale?.t ?? ((message) => message);
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));

  const TITLES = {
    home: 'Visão geral',
    vps:'Servidores VPS',
    configs: 'Conexões',
    categories: 'Categorias',
    cdns: 'Endpoints',
    app_configs: 'Aplicativo',
    texts: 'Textos',
    performance: 'Modo Gamer e DNS',
    recovery: 'Reconexão',
    checkuser: 'CheckUser LumeX',
    logs: 'Logs',
    build: 'Build APK',
  };

  const SUBTITLES = {
    home: 'Resumo do painel.',
    vps:'Grupos, prioridade e alternativas para SSH direto',
    configs: 'Gerencie as conexões entregues ao aplicativo.',
    categories: 'Organize as conexões em grupos visíveis no app.',
    cdns: 'Cadastre os domínios/CDNs usados como endpoints.',
    app_configs: 'Crie temas, edite a interface e escolha qual será entregue ao aplicativo.',
    texts: 'Importe ou edite os textos compatíveis com o LumeX. Para usar os dez rótulos, atualize para a versão 5.0.24 ou posterior.',
    performance: 'Perfis SSH • LumeX VPN 6.0.1 ou posterior',
    recovery: 'Aplicativo LumeX 6.0 • As alterações valem após atualizar os servidores e iniciar uma nova conexão.',
    checkuser: 'Controle a exibição de informações da conta no aplicativo.',
    logs: 'Acompanhe o log do servidor gRPC em tempo real.',
    build: 'Gere o APK nesta VPS e baixe o arquivo pronto.',
  };

  const PRIMARY = {
    configs: 'name',
    categories: 'name',
    cdns: 'name',
    app_configs: 'name',
    texts: 'label',
  };

  const SUBTITLE = {
    configs: 'id',
    categories: 'id',
    cdns: 'value',
    app_configs: 'type',
    texts: 'text',
  };

  const HTML_LAYOUT_PRIORITIES = [
    'APP_LAYOUT_WEBVIEW',
    'APP_WEB_HOME_CONTENT',
    'APP_WEB_PAGE_CONTENT',
    'APP_WEB_VIEW',
  ];

  const SAFE_IMAGE_SRC = /^(https?:\/\/|data:image\/(png|jpe?g|gif|webp|avif|svg\+xml);base64,)/i;

  const ICON_EDIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9a2.8 2.8 0 10-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/></svg>';
  const ICON_TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/><path d="M10 11v5M14 11v5"/></svg>';
  const ICON_CHEVRON = '<svg class="chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
  const ICON_EMPTY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16v12H4z"/><path d="M4 7l8 6 8-6"/></svg>';
  const ICON_EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.5"/></svg>';

  let current = 'home';
  let rows = [], vpsEntries = [];
  let dirty = false;
  let loadedRevision = null;
  let themeListRevision = null;
  let saveInFlight = false;
  let appThemes = [];
  let activeThemeId = null;
  let editingThemeId = null;
  let editingThemeName = '';
  let schema = null;
  let categories = [];
  let cdns = [];
  const SCHEMA_FIELDS = new Map();
  let editIdx = null;
  let editorOpener = null;
  let editorDraft = null;
  let editorIsNew = false;
  let buildWatchToken = 0;

  function toast(msg, kind = '') {
    const t = $('#toast');
    t.textContent = window.LumeXLocale?.t(msg) ?? msg;
    t.className = `toast show ${kind}`;
    clearTimeout(t._t);
    t._t = setTimeout(() => (t.className = 'toast'), 3200);
  }

  let returningToLogin = false;
  async function api(url, opts) {
    const res = await fetch(url, opts);
    if (res.status === 401) {
      if (!returningToLogin) {
        returningToLogin = true;
        location.replace('/?sessao=expirada');
      }
      throw new Error(t('Sessão expirada'));
    }
    if (!res.ok) {
      let body;
      try { body = await res.json(); } catch (_) {}
      const error = new Error(t(body?.error || res.statusText));
      error.status = res.status;
      error.revision = body?.revision;
      throw error;
    }
    return res.json();
  }

  function revisionHeaders(revision) {
    if (!revision) throw new Error(t('Use Atualizar para carregar a versão atual antes de alterar.'));
    return { 'Content-Type': 'application/json', 'If-Match': '"' + revision + '"' };
  }

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
    );
  }

  function fmt(v) {
    if (Array.isArray(v)) return v.join(', ');
    if (v === null || v === undefined) return '';
    if (typeof v === 'object') return JSON.stringify(v);
    return String(v);
  }

  const deepClone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

  function getPath(obj, path) {
    if (!path || path.indexOf('.') < 0) return obj ? obj[path] : undefined;
    let cur = obj;
    for (const p of path.split('.')) {
      if (cur === null || cur === undefined) return undefined;
      cur = cur[p];
    }
    return cur;
  }

  function setPath(obj, path, valor) {
    if (!path || path.indexOf('.') < 0) { obj[path] = valor; return; }
    const partes = path.split('.');
    let cur = obj;
    for (let i = 0; i < partes.length - 1; i++) {
      const p = partes[i];
      if (cur[p] === null || typeof cur[p] !== 'object') cur[p] = {};
      cur = cur[p];
    }
    cur[partes[partes.length - 1]] = valor;
  }

  function modeLabel(mode) {
    if (schema && schema.modes && schema.modes[mode]) return schema.modes[mode].label;
    return mode || '—';
  }

  function categoryOf(c) {
    const raw = c && c.category;
    const id = (c && c.category_id) ?? (raw && typeof raw === 'object' ? raw.id : typeof raw === 'number' ? raw : undefined);
    const found = categories.find((x) => String(x.id) === String(id));
    const name = found?.name || (raw && typeof raw === 'object' ? raw.name : typeof raw === 'string' ? raw : '') || '';
    const color = found?.color || (raw && typeof raw === 'object' && raw.color) || '#5b8cff';
    return { id, name, color };
  }

  function endpointValue(entry) {
    const raw = String((entry && entry.value) || '').trim();
    if (!raw) return '';
    return raw.includes(':') ? raw : `${raw}:443`;
  }

  function normalizeEndpoint(value) {
    const raw = String(value || '').trim();
    if (!raw) return '';
    return raw.includes(':') ? raw : `${raw}:443`;
  }

  function filtered() {
    const q = $('#search').value.trim().toLowerCase();
    if (current === 'configs') return rows.filter((row) => connectionMatches(row, q));
    if (current === 'categories') {
      const status = $('#categoryStatus').value;
      return rows.filter((row) => JSON.stringify(row).toLowerCase().includes(q)
        && (!status || (status === 'active') === categoryActive(row)));
    }
    if (!q) return rows;
    return rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q));
  }

  function updateDirtyBar() {
    const bar = $('#dirtyBar');
    if (bar) bar.classList.toggle('show', !!dirty && current !== 'logs' && current !== 'build');
  }

  function updateCount() {
    const list = filtered();
    const suffix = dirty ? ' • não salvo' : '';
    $('#count').textContent = `${list.length} de ${rows.length} itens${suffix}`;
    updateDirtyBar();
  }

  let homeUrlHint = 'https://seu-dominio.com';
  async function loadStatus() {
    const el = $('#status');
    try {
      const s = await api('/api/status');
      if (s.host && s.host !== '0.0.0.0' && s.host !== '::') {
        homeUrlHint = 'https://' + s.host;
      }
      const grpc = s.grpc;
      const active = typeof grpc === 'object' && grpc !== null
        ? !!grpc.active
        : !!(grpc && String(grpc).trim() && !/^(false|0|inactive|off)$/i.test(String(grpc).trim()));
      const portInfo = grpc && typeof grpc === 'object' && grpc.port ? ` :${grpc.port}` : '';
      el.innerHTML = `<span class="dot ${active ? 'ok' : 'err'}"></span><span>${active ? `gRPC ativo${esc(portInfo)}` : 'gRPC inativo'}</span>`;
      el.title = s.dataDir || '';
    } catch (e) {
      el.innerHTML = `<span class="dot err"></span><span>${esc(e.message)}</span>`;
      el.title = '';
    }
  }

  async function loadOverview(token) {
    const editor = $('#editor');
    editor.textContent = 'Carregando resumo…';
    $('#count').textContent = '';
    const [configs, categories, build] = await Promise.allSettled([
      api('/api/configs'), api('/api/categories'), api('/api/build/current'),
    ]);
    if (token !== buildWatchToken || current !== 'home') return;
    const count = result => Array.isArray(result.value?.data) ? result.value.data.length : 'Indisponível';
    const job = build.value?.job;
    const states = { running: 'Em andamento', done: 'Concluído', failed: 'Falhou' };
    const status = build.status === 'rejected' ? 'Indisponível' : job ? states[job.status] || 'Em preparação' : 'Nenhum build registrado';
    const profiles = Array.isArray(configs.value?.data) ? configs.value.data : [];
    const distribution = new Map();
    for (const profile of profiles) {
      const name = modeLabel(connMode(profile));
      distribution.set(name, (distribution.get(name) || 0) + 1);
    }
    const bars = [...distribution].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const cards = [['configs', 'Perfis de conexão', count(configs)], ['categories', 'Categorias', count(categories)], ['build', 'Última compilação', status]];
    const shortcuts = [['configs','Gerenciar conexões'],['vps','Servidores VPS'],['checkuser','Configurar CheckUser'],['build','Gerar APK']];
    const icon = file => document.querySelector('#tabs [data-file="' + file + '"] svg')?.outerHTML || '';
    editor.innerHTML = `
      <div class="overview-grid">${cards.map(([file, title, value]) =>
        `<button type="button" class="card overview-link" data-section="${file}">${icon(file)}<span>${title}</span><strong>${value}</strong></button>`
      ).join('')}</div>
      <div class="web-summary">
        <section class="card"><h2>${t("Perfis por protocolo")}</h2>
          ${bars.length ? bars.map(([name, n]) =>
            `<div class="web-bar"><span>${esc(name)}</span><b>${n}</b><progress aria-label="${esc(name)}" max="${profiles.length}" value="${n}"></progress></div>`
          ).join('') : `<p>${configs.status === 'rejected' ? 'Não foi possível carregar os perfis.' : 'Cadastre uma conexão para ver os protocolos.'}</p>`}
        </section>
        <section class="card"><h2>${t("Ações rápidas")}</h2>
          ${shortcuts.map(([file, label]) => `<button type="button" data-section="${file}">${icon(file)}${label}<span aria-hidden="true">›</span></button>`).join('')}
        </section>
      </div>
      ${profiles.length ? `<section class="card web-profiles">
        <div><h2>${t("Conexões cadastradas")}</h2><button class="btn ghost" type="button" data-section="configs">${t("Ver todas")}</button></div>
        <table><thead><tr><th>${t("Nome")}</th><th>${t("Protocolo")}</th><th>${t("Status")}</th></tr></thead>
        <tbody>${profiles.slice(0,5).map(row => `<tr><td>${esc(row.name || 'Sem nome')}</td><td>${esc(modeLabel(connMode(row)))}</td><td><span class="${connActive(row)?'web-on':'web-off'}">${connActive(row)?'Ativa':'Inativa'}</span></td></tr>`).join('')}</tbody></table>
      </section>` : ''}`;
    editor.querySelectorAll('[data-section]').forEach(button =>
      button.addEventListener('click', () => selectTab(button.dataset.section))
    );
    if (job?.status === 'done' && job.downloadUrl) {
      const link = document.createElement('a');
      link.href = job.downloadUrl;
      link.className = 'btn primary';
      link.textContent = t("Baixar APK gerado");
      editor.append(link);
    }
  }

  async function loadVps(token){
    $('#count').textContent = '';
    const [state,connections]=await Promise.all([api('/api/vps'),api('/api/configs')]);
    if(token!==buildWatchToken||current!=='vps')return;
    const entries=state.data;
    const modesFor=r=>Array.from(new Set(connections.data.filter(p=>String(p.server?.host||p.lx_host||p.server_host||p.host||'').toLowerCase()===r.host.toLowerCase()).map(p=>p.mode||p.type))).join(' · ');
    const input=(key,label,value='',type='text',extra='')=>`<label>${label}<input required name="${key}" type="${type}" value="${esc(String(value))}" ${extra}></label>`;
    editor.innerHTML=`<section class="card recovery-card vps610">
      <aside class="vps-directory">
        <header><h2>${t("Servidores SSH")}</h2><span>${entries.filter(r=>r.active).length} de ${entries.length} no app</span></header>
        <div class="vlist"></div>
        ${entries.length ? '' : `<div class="vps-empty">
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2" y="3" width="20" height="7" rx="2"/><rect x="2" y="14" width="20" height="7" rx="2"/><path d="M5 6.5h3m-3 11h3"/></svg>
          <strong>${t("Nenhum servidor cadastrado")}</strong><p>${t("Use o formulário para adicionar uma VPS. Seus perfis de conexão continuam disponíveis.")}</p></div>`}
        <details><summary>${t("Como funcionam os grupos?")}</summary>
      <p>Cadastro opcional para SSH direto. As conexões tradicionais continuam independentes. Reúna até seis VPS ativas por grupo, com o mesmo login SSH. A prioridade 1 é a mais alta.</p>
      <p>${t("O aplicativo mede a disponibilidade TCP na rede do usuário. Abra o perfil no LumeX 6.1 e toque em")} <strong>${t("Testar VPS e escolher modo")}</strong>.</p>
        </details>
      <details><summary>${t("Transferência de perfis e diagnóstico da VPS")}</summary>
      <p>${t("Confira o endereço e a impressão digital antes de confirmar. A importação acrescenta VPS ao cadastro.")}</p>
      <button class="btn" id="saveVps">${t("Exportar JSON")}</button>
      <label>${t("Importar VPS ou abrir relatório do roteador")}<input type="file" id="loadVps" accept=".json"></label>
      <pre id="routerReport" style="white-space:pre-wrap;overflow-wrap:anywhere"></pre></details>
        <details><summary>${t("Backup do cadastro")}</summary>
      <p>${t("Cada alteração guarda a versão anterior das VPS. Restaurar substitui apenas esta lista. Uma nova restauração desfaz a última troca.")}</p>
      <button class="btn" id="vrestore">${t("Restaurar versão anterior")}</button>
        </details>
      </aside>
      <form autocomplete="off">
        <h3 id="vtitle">${t("Nova VPS")}</h3>
        <div class="vfields">
        ${input('name','Nome','', 'text','maxlength="60"')}${input('host','IP ou domínio')}
        ${input('pool','Grupo de alternativas','principal','text','pattern="[A-Za-z0-9_\\-]{1,32}"')}
        ${input('port','Porta SSH',22,'number','min="1" max="65535"')}
        ${input('priority','Prioridade',1,'number','min="1" max="99"')}
        ${input('udp','Porta UDPGW • 0 desliga',0,'number','min="0" max="65535"')}
        </div>
        ${input('fingerprint','Fingerprint SHA256 do servidor SSH','','text','placeholder="SHA256:…"')}
        <label><input type="checkbox" name="active" checked> ${t("Publicar no app")}</label>
        <p>${t("Confirme a identidade SSH diretamente na VPS. Nunca informe a senha da VPS aqui.")}</p>
        <button class="btn primary" type="submit">${t("Salvar VPS")}</button>
        <button type="reset" class="btn">${t("Limpar")}</button>
      </form>
      <dialog id="vconfirm"><form autocomplete="off"><h3></h3>
        <label>${t("Senha do administrador")}<input name="current" type="password" autocomplete="current-password" required></label>
        <p role="alert"></p><button type="submit" class="btn primary">${t("Confirmar")}</button>
        <button type="button" class="btn">${t("Cancelar")}</button></form></dialog></section>`;
    const form=editor.querySelector('.vps610 > form'),list=editor.querySelector('.vlist'),box=editor.querySelector('#vconfirm');
    let index=-1;
    const confirmChange=(title,data)=>{
      const f=box.querySelector('form');
      f.reset();box.querySelector('h3').textContent=title;box.querySelector('p').textContent='';
      box.querySelector('[type=button]').onclick=()=>box.close();
      box.onclose=()=>f.reset();
      f.onsubmit=async ev=>{
        ev.preventDefault();
        if(token!==buildWatchToken||current!=='vps')return;
        const btn=f.querySelector('[type=submit]');btn.disabled=true;
        try{
          const restore=data===null;
          await api('/api/vps'+(restore?'/restore':''),{method:restore?'POST':'PUT',headers:revisionHeaders(state.revision),
            body:JSON.stringify({data,force:true,current:f.elements.current.value})});
          box.close();dirty=false;
          if(current==='vps'&&token===buildWatchToken){await load();toast('Cadastro de VPS atualizado.');}
        }catch(e){box.querySelector('p').textContent=e.message;f.reset();}
        finally{btn.disabled=false;}
      };
      box.showModal();
    };
    editor.querySelector('#saveVps').onclick=()=>{
      const a=document.createElement('a');a.download='lumex-vps.json';
      a.href=URL.createObjectURL(new Blob([JSON.stringify({format:'lumex-vps-1',vps:entries},null,2)],{type:'application/json'}));
      a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
    };
    editor.querySelector('#loadVps').onchange=async ev=>{
      const file=ev.target.files[0];ev.target.value='';if(!file)return;
      const report=editor.querySelector('#routerReport');
      try{
        if(file.size>256*1024)throw Error('Limite de 256 KiB.');
        const obj=JSON.parse(await file.text());
        if(obj.format==='lumex-router-1'&&Array.isArray(obj.routes)){
          report.textContent='Relatório local • '+String(obj.time||'')+'\n'+obj.routes.map(r=>r.kind+' '+r.name+' • '+r.port+' → '+r.target+' • '+r.status).join('\n');return;
        }
        if(obj.format!=='lumex-vps-1'||!Array.isArray(obj.vps)||!obj.vps.length||entries.length+obj.vps.length>100)throw Error('Revise o formato ou a quantidade de VPS.');
        const rows=obj.vps;
        if(!rows.every(r=>r&&typeof r.host==='string'&&typeof r.fingerprint==='string'))throw Error('Cadastro incompleto.');
        confirmChange('Adicionar '+rows.length+' VPS? '+rows.map(r=>r.host+':'+r.port+' '+r.fingerprint).join(' • '),[...entries,...rows]);
      }catch(e){report.textContent='Falha na leitura. '+e.message;}
    };
    entries.forEach((r,n)=>{
      const item=document.createElement('article');
      item.innerHTML=`<strong>${esc(r.name)} · ${r.active?'Ativa':'Pausada'}</strong><p>${esc(r.host)} · SSH ${Number(r.port)} · ${esc(r.pool)} · prioridade ${Number(r.priority)}</p>
        <small>Outros perfis no endereço · ${esc(modesFor(r)||'nenhum')}</small>
        <div><button class="btn">${t("Editar")}</button> <button class="btn">${t("Excluir")}</button></div>`;
      const [edit,remove]=item.querySelectorAll('button');
      edit.onclick=()=>{
        index=n;editor.querySelector('#vtitle').textContent='Editar VPS';
        for(const k of Object.keys(r))if(k!=='id'&&form.elements.namedItem(k))form.elements.namedItem(k).value=r[k];
        form.elements.active.checked=r.active;form.elements.namedItem('name').focus();
      };
      remove.onclick=()=>confirmChange('Excluir '+r.name+'?',entries.filter((_,i)=>i!==n));
      list.append(item);
    });
    form.onreset=()=>{index=-1;editor.querySelector('#vtitle').textContent=t("Nova VPS");};
    form.onsubmit=ev=>{
      ev.preventDefault();
      const row=Object.fromEntries(new FormData(form));
      for(const k of ['port','priority','udp'])row[k]=Number(row[k]);
      for(const k of ['name','host','pool','fingerprint'])row[k]=row[k].trim();
      row.active=form.elements.active.checked;
      row.id=index<0?Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join(''):entries[index].id;
      const next=entries.slice();next[index<0?next.length:index]=row;
      confirmChange('Salvar '+row.name+'?',next);
    };
    editor.querySelector('#vrestore').onclick=()=>confirmChange('Restaurar o cadastro anterior?',null);
  }

  async function load() {
    if (current === 'categories' && categoryBusy) return;
    const loadToken = ++buildWatchToken;
    loadedRevision = null;
    themeListRevision = null;
    if (current === 'logs') return loadLogs();
    if (current === 'build') return loadBuild();
    $('#logs').parentElement.classList.add('hidden');
    $('#editor').classList.remove('hidden');
    if (current === 'home') return loadOverview(buildWatchToken);
    try {
      if(current==='vps'){await loadVps(loadToken);return;}
      if (current === 'performance') { await loadPerformance(loadToken); return; }
      if (current === 'recovery') { await loadRecovery(loadToken); return; }
      if (current === 'checkuser') {
        await loadCheckUser(loadToken);
        return;
      }
      if (current === 'app_configs') {
        if (editingThemeId) {
          const theme = await api(`/api/app-themes/${encodeURIComponent(editingThemeId)}`);
          if (loadToken !== buildWatchToken) return;
          editingThemeName = theme.name;
          loadedRevision = theme.revision;
          rows = theme.appConfigs || [];
          dirty = false;
          render();
        } else {
          const result = await api('/api/app-themes');
          if (loadToken !== buildWatchToken) return;
          appThemes = result.themes || [];
          themeListRevision = result.revision;
          activeThemeId = result.activeId || null;
          rows = [];
          dirty = false;
          render();
        }
        return;
      }
      if (current === 'configs') {
        const res = await Promise.allSettled([api('/api/categories'), api('/api/cdns'),api('/api/vps')]);
        if (loadToken !== buildWatchToken) return;
        if (res[0].status === 'fulfilled') categories = res[0].value.data || [];
        vpsEntries=res[2]?.status==='fulfilled'?res[2].value.data.filter(v=>v.active):[];
        if (res[1].status === 'fulfilled') cdns = res[1].value.data || [];
      }
      const { data, revision } = await api(`/api/${current}`);
      if (loadToken !== buildWatchToken) return;
      rows = data;
      if (current === 'configs') connectionSelection.clear();
      if (current === 'categories') categorySelection.clear();
      loadedRevision = revision;
      dirty = false;
      render();
    } catch (e) {
      if (loadToken !== buildWatchToken) return;
      rows = [];
      loadedRevision = e.revision || null;
      themeListRevision = null;
      $('#editor').innerHTML = emptyState('Não foi possível carregar', e.message, false);
      $('#count').textContent = '';
      toast('Erro ao carregar: ' + e.message, 'err');
    }
  }

  const checkUserPresets = {
    default: 'Padrão', aurora: 'Aurora', cartao_lx: 'Cartão LX', orbita: 'Órbita', custom: 'Personalizar',
  };
  const checkUserTiles = {
    default: ['Clássico', '≡'], aurora: ['Ciano', '✓'],
    cartao_lx: ['Dourado', 'LX'], orbita: ['Lilás', '◉'],
  };
  const checkUserFonts = {
    system: ['Sistema', 'system-ui, sans-serif'], sans: ['Sem serifa', 'Arial, sans-serif'],
    serif: ['Serifada', 'Georgia, serif'], mono: ['Monoespaçada', '"Courier New", monospace'],
    condensed: ['Condensada', '"Arial Narrow", "Liberation Sans Narrow", sans-serif'],
  };
  const checkUserColors = {
    background: ['Fundo do modal', '#101b2c'], title: ['Título', '#f8fafc'],
    text: ['Rótulos e dias restantes', '#cdd6e5'], username: ['Nome do usuário', '#cdd6e5'],
    date: ['Data de vencimento', '#6ef1ef'], limit: ['Limite de conexões', '#cdd6e5'],
    button: ['Fundo do botão OK', '#32dde7'], buttonText: ['Texto do botão OK', '#071323'],
  };
  const checkUserPreviewMarkup = {
    default: '<div class="cu-head">CheckUser LumeX</div><div class="cu-demo-list"><div><span>Usuário</span><strong class="cu-user">cliente01</strong></div><div><span>Vencimento</span><strong class="cu-date">07/10/2027<small>Faltam 25 dias</small></strong></div><div><span>Limite</span><strong class="cu-limit">4 conexões</strong></div></div>',
    aurora: '<div class="cu-aurora-icon" aria-hidden="true">✓</div><div class="cu-head">Conectado</div><div class="cu-demo-list"><div><span>Usuário</span><strong class="cu-user">cliente01</strong></div><div><span>Vencimento</span><strong class="cu-date">07/10/2027<small>Faltam 25 dias</small></strong></div><div><span>Limite</span><strong class="cu-limit">4 conexões</strong></div></div>',
    cartao_lx: '<div class="cu-monogram" aria-hidden="true">LX</div><div class="cu-head">Minha conta</div><div class="cu-lx-date">Vencimento<strong class="cu-date">07/10/2027<small>Faltam 25 dias</small></strong></div><div class="cu-lx-grid"><div><span>Usuário</span><strong class="cu-user">cliente01</strong></div><div><span>Limite</span><strong class="cu-limit">4 conexões</strong></div></div>',
    orbita: '<div class="cu-grip" aria-hidden="true"></div><div class="cu-head">Conta conectada</div><div class="cu-ring cu-limit"><strong>4</strong><span>conexões</span></div><div class="cu-demo-list"><div><span>Usuário</span><strong class="cu-user">cliente01</strong></div><div><span>Vencimento</span><strong class="cu-date">07/10/2027<small>Faltam 25 dias</small></strong></div></div>',
  };

  function setupCheckUserAppearance(form, initial, changed) {
    const choices = [...form.querySelectorAll('[data-cu-preset]')];
    const customChoice = $('#checkuserCustomize', form);
    const done = $('.cu-done', form);
    const swatches = [...form.querySelectorAll('[data-cu-swatch]')];
    let preset = 'default';
    let editing = false;
    const custom = $('.cu-custom', form);
    const font = $('#checkuserFont', form);
    const width = $('#checkuserWidth', form);
    const height = $('#checkuserHeight', form);
    const preview = $('.cu-preview', form);
    const colorInputs = Object.fromEntries(Object.keys(checkUserColors).map(key => [key, $('[data-cu-color="' + key + '"]', form)]));
    const controls = [...choices, font, width, height, ...Object.values(colorInputs), $('.cu-reset', form), done];
    const hex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
    function load(value = {}, keepOpen = false) {
      if (!keepOpen) editing = false;
      preset = Object.hasOwn(checkUserPresets, value.preset) ? value.preset : 'default';
      font.value = Object.hasOwn(checkUserFonts, value.font) ? value.font : 'system';
      width.value = value.width ?? 90;
      height.value = value.minHeight ?? 300;
      for (const [key, el] of Object.entries(colorInputs)) {
        const color = value.colors?.[key] ?? (['username', 'limit'].includes(key) ? value.colors?.text : undefined);
        el.value = hex(color) ? color : checkUserColors[key][1];
      }
      render();
    }
    const read = () => ({
      preset, font: font.value, width: Number(width.value), minHeight: Number(height.value),
      colors: Object.fromEntries(Object.entries(colorInputs).map(([key, el]) => [key, el.value])),
    });
    const luminance = hexColor => {
      const channels = [1, 3, 5].map(i => Number.parseInt(hexColor.slice(i, i + 2), 16) / 255)
        .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
      return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2];
    };
    const contrast = (foreground, background) => {
      const a = luminance(foreground), b = luminance(background);
      return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    };
    const readable = (foreground, background) => contrast(foreground, background) >= 4.5 ? foreground :
      contrast('#000000', background) >= contrast('#ffffff', background) ? '#000000' : '#ffffff';
    function render() {
      const design = read();
      const personalized = design.preset === 'custom';
      custom.hidden = !personalized || !editing;
      for (const choice of choices) choice.setAttribute('aria-pressed', String(choice.dataset.cuPreset === preset));
      customChoice.setAttribute('aria-expanded', String(!custom.hidden));
      for (const swatch of swatches) swatch.style.backgroundColor = design.colors[swatch.dataset.cuSwatch];
      $('#checkuserWidthValue', form).textContent = design.width + '%';
      $('#checkuserHeightValue', form).textContent = design.minHeight + ' dp';
      preview.dataset.preset = design.preset;
      preview.setAttribute('aria-label', 'Prévia do CheckUser: ' + checkUserPresets[design.preset]);
      const body = checkUserPreviewMarkup[design.preset] || checkUserPreviewMarkup.default;
      preview.innerHTML = '<div class="cu-sample">' + body + '<div class="cu-demo-ok" aria-hidden="true">OK</div></div>';
      preview.removeAttribute('style');
      if (personalized) {
        preview.style.setProperty('--cu-font', checkUserFonts[design.font][1]);
        preview.style.setProperty('--cu-width', design.width + '%');
        // A tela de comparação tem escala reduzida: um dp do modal corresponde a .7 px aqui.
        preview.style.setProperty('--cu-height', Math.round(design.minHeight * .7) + 'px');
        const { colors } = design;
        for (const [key, color] of Object.entries(colors)) {
          const reference = key === 'buttonText' ? colors.button : colors.background;
          if (hex(color)) preview.style.setProperty('--cu-' + key,
            key === 'background' || key === 'button' ? color : readable(color, reference));
        }
      }
    }
    for (const choice of choices) choice.addEventListener('click', () => {
      preset = choice.dataset.cuPreset;
      editing = preset === 'custom';
      render();
      changed();
    });
    for (const el of [font, width, height, ...Object.values(colorInputs)]) {
      el.addEventListener('input', () => { render(); changed(); });
    }
    done.addEventListener('click', () => {
      editing = false;
      render();
      $('#checkuserPreviewTitle', form).focus();
    });
    $('.cu-reset', form).addEventListener('click', () => { load({ preset: 'custom' }, true); changed(); });
    load(initial);
    return { read, load, disable: state => { controls.forEach(el => { el.disabled = state; }); } };
  }

  async function loadPerformance(token) {
    const editor = $('#editor');
    $('#count').textContent = '';
    editor.textContent = 'Carregando opções…';
    const state = await api('/api/vpn-performance');
    if (token !== buildWatchToken || current !== 'performance') return;
    editor.innerHTML = `<section class="card recovery-card vpn-settings">
      <h2>${t("Preferências de desempenho")}</h2>
      <p>${t("Os usuários podem mudar esses padrões em Motor VPN. As alterações valem após atualizar a lista de servidores e reconectar.")}</p>
      <form><fieldset>
        <section><label>${t("Motor SSH • Android 6.1.2+")}
          <select name="engine">
            <option value="btun">${t("BTUN • padrão")}</option>
            <option value="hev">HEV</option>
            <option value="gvisor">${t("gVisor Netstack • experimental IPv4")}</option>
          </select>
        </label>
        <p data-gvisor-notice role="note" aria-live="polite" hidden><strong>${t("gVisor experimental")}</strong><br>${t("O gVisor pode melhorar a estabilidade da conexão, mas também pode consumir mais bateria e usar mais memória RAM. O efeito varia conforme o aparelho e a rede.")}</p><p>${t("Aplica-se a perfis SSH quando o celular usa Automático. A seleção manual tem prioridade. Se o gVisor não iniciar, o app tenta o HEV.")}</p>
        <label><input type="checkbox" name="gamer"> ${t("Ativar Modo Gamer por padrão")}</label>
        <p>Confere a porta UDPGW do perfil, mantém o canal a cada 10 segundos de inatividade e descarta os pacotes mais antigos em caso de fila cheia. O UDP continua desligado se o usuário o desativou.</p>
        <p>${t("O MTU automático fica entre 1280 e 1400. Buffers automáticos usam 8 KiB. Os valores manuais do aplicativo têm prioridade.")}</p>
        <label>${t("DNS pelo SSH")}
          <select name="dns">
            <option value="tcp">${t("TCP • DNS do perfil")}</option>
            <option value="cf-dot">Cloudflare • DoT</option>
            <option value="cf-doh">Cloudflare • DoH</option>
            <option value="google-dot">Google • DoT</option>
            <option value="google-doh">Google • DoH</option>
          </select>
        </label>
        <p>DoH e DoT encaminham as consultas DNS da porta 53 ao provedor escolhido. Se ele falhar, a consulta falha sem retornar ao DNS comum. O DNS manual ou da rede no celular prevalece sobre o padrão do painel.</p>
        </section>
        <button type="submit" class="btn primary">${t("Salvar alterações")}</button>
      </fieldset><p role="status" aria-live="polite"></p></form></section>`;
    const form = $('form', editor), fields = form.elements;
    fields.gamer.checked = state.gamer;
    fields.engine.value = state.engine || 'btun';
    const showCost=()=>form.querySelector('[data-gvisor-notice]').hidden=fields.engine.value!=='gvisor';
    fields.engine.addEventListener('change',showCost);showCost();
    const extra=document.createElement('section');
    extra.innerHTML=`<h3>${t("Jogos e redes • 6.2.0")}</h3>
      <label>${t("Jogos sugeridos • um pacote Android por linha")}<textarea name="games" rows="3" placeholder="com.exemplo.jogo"></textarea></label>
      <p>${t("A lista complementa os jogos identificados no celular. O usuário escolhe quais apps entram na VPN.")}</p>
      <label>${t("Rede = ID do perfil")}<textarea name="networks" rows="4" placeholder="wifi=perfil-casa&#10;mobile=perfil-movel"></textarea></label>
      <p>${t("Use wifi, mobile, 4g, 5g ou o código MCC+MNC da operadora. A operadora tem prioridade. O usuário confirma a troca em Motor VPN.")}</p>
      <details><summary>${t("Consultar IDs dos perfis")}</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere"></pre></details>
      <label>${t("Aviso no app")}<input name="event" maxlength="140"></label>
      <label>${t("Código da versão disponível • 0 desliga o aviso")}<input name="latest" type="number" min="0" max="2100000000"></label>`;
    form.querySelector('fieldset').insertBefore(extra,form.querySelector('[type=submit]'));
    fields.games.value=(state.games||[]).join('\n');
    fields.networks.value=Object.entries(state.networks||{}).map(([k,v])=>k+'='+v).join('\n');
    fields.latest.value=state.latest||0;fields.event.value=state.event||'';
    Promise.all([api('/api/configs'),api('/api/vps')]).then(([c,v])=>{
      extra.querySelector('pre').textContent=[...c.data,...v.data.filter(x=>x.active).map(x=>({...x,id:'vps-'+x.id}))].map(x=>x.name+' • '+x.id).join('\n')||'Nenhum perfil.';
    }).catch(()=>extra.querySelector('pre').textContent='Não foi possível carregar os IDs.');
    function read620(){
      const networks=Object.create(null);
      for(const raw of fields.networks.value.split('\n')){
        if(!raw.trim())continue;
        const pair=raw.toLowerCase().split('=');
        const key=pair[0].trim();
        if(pair.length!==2||!key||Object.hasOwn(networks,key))throw Error('Use uma rede por linha, sem repetições.');
        networks[key]=raw.split('=')[1].trim();
      }
      return {games:[...new Set(fields.games.value.split(/\s+/).filter(Boolean))],networks,event:fields.event.value.trim(),latest:Number(fields.latest.value)};
    }
    fields.dns.value = state.dns;
    form.onsubmit = async e => {
      e.preventDefault();
      const note = $('[role=status]', form);
      $('fieldset', form).disabled = true;
      note.textContent = t("Salvando…");
      try {
        const saved = await api('/api/vpn-performance', { method:'PUT', headers:revisionHeaders(state.revision),
          body: JSON.stringify({ gamer:fields.gamer.checked, dns:fields.dns.value, engine:fields.engine.value,...read620() }) });
        state.revision = saved.revision;
        note.textContent = 'Configuração salva. Atualize os servidores no aplicativo.';
      } catch (err) { note.textContent = err.message; }
      finally { $('fieldset', form).disabled = false; }
    };
  }

  async function loadRecovery(token) {
    const editor = $('#editor');
    $('#count').textContent = '';
    editor.textContent = 'Carregando opções…';
    const state = await api('/api/vpn-recovery');
    const active = () => token === buildWatchToken && current === 'recovery';
    if (!active()) return;
    editor.innerHTML = `<section class="card recovery-card vpn-settings">
      <h2>${t("Recuperação automática")}</h2>
      <p>${t("O aplicativo continua tentando recuperar quedas do motor. Desconectar cancela a recuperação.")}</p>
      <form><fieldset>
        <section class="vpn-events"><h3>${t("Quando reconectar")}</h3><label><input type="checkbox" name="handover"> ${t("Reconectar ao mudar de rede")}</label>
        <label><input type="checkbox" name="wake"> ${t("Verificar a rede ao desbloquear a tela")}</label>
        </section><section><h3>${t("Diagnóstico SSH")}</h3>
        <label><input type="checkbox" name="probe"> ${t("Testar a saída TCP pelo túnel")}</label>
        <p>${t("O servidor abre conexões TCP na porta 443 de 1.1.1.1 e, se necessário, 8.8.8.8. Esses destinos veem o IP de saída da VPS. Nenhuma credencial é enviada.")}</p>
        <div class="vpn-limits"><label>${t("Intervalo")} <select name="interval"><option value="15">15 segundos</option><option value="30">30 segundos</option><option value="60">60 segundos</option></select></label>
        <label>${t("Falhas consecutivas")} <select name="failures"><option>2</option><option>3</option><option>4</option><option>5</option></select></label></div>
        <p>${t("O teste só inicia a recuperação após uma resposta anterior e sem novos dados recebidos. Não mede a velocidade.")}</p>
        </section>
        <button type="submit" class="btn primary">${t("Salvar alterações")}</button>
      </fieldset><p role="status" aria-live="polite"></p></form>
      <details class="lx-report" id="lx-session">
        <summary>${t("Diagnóstico da sessão • LumeX 8.0")}</summary>
        <p>${t("No app, abra Diagnóstico da sessão e toque em Copiar LX8. O painel lê os números neste navegador.")}</p>
        <label for="lx-metrics">${t("Cole a linha LX8")}</label>
        <input type="text" id="lx-metrics" autocomplete="off" spellcheck="false" maxlength="192" placeholder="LX8 inicio=…">
        <div role="status" aria-live="polite" id="lx-results"></div>
        <p>${t("O tempo inclui períodos sem rede. A mediana e o P95 consideram até 64 retomadas. O tráfego SSH pode incluir DNS.")}</p>
      </details>
      <details class="lx-report" id="lx-vps">
        <summary>${t("Conferir portas do VPS-MANAGER")}</summary>
        <p>${t("Na VPS de teste, execute")} <code>menussh --resumo-lumex</code></p>
        <label for="lx-summary">${t("Cole apenas a linha LX1. A leitura é local.")}</label>
        <input type="text" id="lx-summary" autocomplete="off" spellcheck="false" maxlength="160"
          placeholder="LX1 tcp22=…">
        <div role="status" aria-live="polite" id="lx-ports"></div>
        <p>${t("As portas são referências. A escuta não identifica o serviço nem confirma acesso externo ou autenticação.")}</p>
      </details>
      </section>`;
    const metrics = $('#lx-metrics',editor);
    metrics.addEventListener('input', () => {
      const results=$('#lx-results',editor);
      results.replaceChildren();
      const line=metrics.value.trim();
      if(!line)return;
      const keys=['inicio','quedas','rede','voltas','ultima','p50','p95','ssh'];
      const tokens=line.split(/\s+/);
      const invalid=()=>{results.textContent=t("Resumo inválido. Copie a linha LX8 completa.");};
      if(tokens.shift()!=='LX8' || tokens.length!==keys.length)return invalid();
      const values=[];
      for (const [idx,key] of keys.entries()){
        const pair=tokens[idx].split('=');
        if(pair.length!==2 || pair[0]!==key || !/^(?:-1|0|[1-9][0-9]{0,11})$/.test(pair[1]))return invalid();
        values.push(Number(pair[1]));
      }
      const [initial,losses,network,completed,last,median,p95,ssh]=values;
      if(network<0 || network>losses || completed<0 || completed>losses || losses-completed>1 ||
          (initial<0 && (losses!==0 || ssh!==-1)) || median>p95 ||
          [last,median,p95].some(ms=>completed===0?ms!==-1:ms<0) ||
          (completed===1 && (median!==last || p95!==last)))return invalid();
      const labels=[t("Conexão inicial"),t("Interrupções"),t("Rede como primeiro sinal"),t("Retomadas concluídas"),
                    t("Última retomada"),t("Mediana"),"P95",t("Primeiros dados SSH após ativação")];
      const list=document.createElement('dl');
      values.forEach((value,i)=>{
        const dt=document.createElement('dt'), dd=document.createElement('dd');
        dt.textContent=labels[i];
        dd.textContent=value<0?'—':String(value)+((i===0||i>=4)?' ms':'');
        list.append(dt,dd);
      });
      results.append(list);
      const note=document.createElement('p');
      note.textContent=losses>completed?t("Há uma interrupção sem retomada registrada."):
          (completed<20?t("Poucas amostras para avaliar o P95."):t("P95 é o tempo em que pelo menos 95% das retomadas terminaram."));
      results.append(note);
    });
    const report = $('#lx-summary',editor);
    report.addEventListener('input', () => {
      const output = $('#lx-ports',editor);
      output.replaceChildren();
      const line = report.value.trim();
      if (!line) return;
      const ports=['tcp22','tcp80','tcp81','tcp443','tcp2053','tcp7300','udp53'];
      const labels=['SSH','VPN / HTTP','Web SSH','HTTPS','CheckUser','UDPGW','DNS / SlowDNS'];
      const states={S:t('Escuta em interface de rede'), L:t('Somente local'), N:t('Sem escuta'), U:t('Consulta indisponível')};
      const tokens=line.split(/\s+/);
      if(tokens.shift()!=='LX1' || tokens.length!==ports.length ||
          !ports.every((p,i)=>tokens[i].slice(0,-1)===p+'=' && Object.hasOwn(states,tokens[i].slice(-1)))){
        output.textContent=t('Resumo inválido. Copie a linha LX1 completa.');
        return;
      }
      ports.forEach((port,i)=>{
        const row=document.createElement('p');
        const title=document.createElement('strong');
        title.textContent=labels[i]+' · '+port.slice(0,3).toUpperCase()+' '+port.slice(3);
        row.append(title,document.createElement('br'),states[tokens[i].slice(-1)]);
        output.append(row);
      });
    });
    const form = $('form', editor), fields = form.elements;
    for (const k of ['handover','wake','probe']) fields[k].checked = state[k];
    for (const k of ['interval','failures']) fields[k].value = state[k];
    function sync() { fields.interval.disabled = fields.failures.disabled = !fields.probe.checked; }
    fields.probe.onchange = sync;
    sync();
    form.onsubmit = async e => {
      e.preventDefault();
      const note = $('[role=status]', form);
      $('fieldset', form).disabled = true;
      note.textContent = t("Salvando…");
      try {
        const saved = await api('/api/vpn-recovery', { method:'PUT', headers:revisionHeaders(state.revision),
          body: JSON.stringify({ handover:fields.handover.checked, wake:fields.wake.checked,
            probe:fields.probe.checked, interval:Number(fields.interval.value), failures:Number(fields.failures.value) }) });
        state.revision = saved.revision;
        note.textContent = 'Configuração salva. Atualize os servidores no aplicativo.';
      } catch (err) { note.textContent = err.message; }
      finally { $('fieldset', form).disabled = false; }
    };
  }

  async function loadCheckUser(token) {
    const editor = $('#editor');
    editor.innerHTML = '<p class="muted" role="status">Carregando CheckUser…</p>';
    $('#count').textContent = '';
    const state = await api('/api/checkuser');
    if (token !== buildWatchToken || current !== 'checkuser') return;
    let saved = state.checkUserEnabled === true;
    let savedLxprotoUrl = state.checkUserLxprotoUrl || '';
    let revision = state.revision;
    editor.innerHTML = `<section class="card checkuser-card" aria-labelledby="checkuserTitle">
      <h2 id="checkuserTitle">CheckUser LumeX</h2>
      <p class="muted">${t("Mostre usuário, vencimento e limite de conexões no app.")}</p>
      <form class="checkuser-form">
        <details class="cu-help" id="cuV2">
          <summary>${t("Minha conta • CheckUser 2.0 (app 6.3.0)")}</summary>
          <p><label><input type="checkbox" id="cuAuto"> ${t("Abrir automaticamente após autenticação SSH ou LXPROTO BHTTP/XHTTP")}</label></p>
          <p><label><input type="checkbox" id="cuDetails"> ${t("Mostrar servidor e modo no aplicativo")}</label></p>
          <p><label>${t("API opcional de contas vinculadas")} <input style="width:100%" id="cuApi" type="url" placeholder="https://vpn.exemplo.com:2053/v2/account"></label></p>
          <p class="muted">${t("A consulta por código é manual. O código é individual e deve ficar fora do painel. O serviço mantém um cadastro separado na VPS.")}</p>
          <p><label>${t("Avisar quando faltarem até")} <input id="cuDays" type="number" min="0" max="30" required> ${t("dias (0 desativa)")}</label></p>
          <p><label>${t("Aviso de vencimento")} <input style="width:100%" id="cuMessage" maxlength="100" required></label></p>
          <p><label>${t("Modos excluídos, separados por vírgula")} <input style="width:100%" id="cuModes" placeholder="SSH_PROXY, VLESS"></label></p>
          <p><label>${t("IDs de perfis excluídos")} <input style="width:100%" id="cuProfiles" placeholder="vps-1, vps-2"></label></p>
        </details>
        <label class="checkuser-control" for="checkuserEnabled">
          <span>${t("Permitir CheckUser no aplicativo")}</span>
          <span class="cu-switch">
            <input type="checkbox" role="switch" id="checkuserEnabled" ${saved ? 'checked' : ''}>
            <span class="cu-switch-track" aria-hidden="true"></span>
          </span>
        </label>
        <section class="cu-lxproto" aria-labelledby="checkuserLxprotoTitle">
          <div class="cu-section-head">
            <h3 id="checkuserLxprotoTitle">LXPROTO · BHTTP e XHTTP</h3>
            <span class="cu-version">App 5.0.57+</span>
          </div>
          <div class="cu-field">
            <label for="checkuserLxprotoUrl">${t("URL HTTPS do CheckUser")}</label>
            <input id="checkuserLxprotoUrl" type="url" maxlength="320" inputmode="url" autocapitalize="none"
              autocomplete="off" spellcheck="false" placeholder="https://vpn.exemplo.com:2053/v1/checkuser"
              aria-describedby="checkuserLxprotoHint">
            <p class="muted" id="checkuserLxprotoHint">${t("Use a URL do serviço configurado no VPS-MANAGER. Deixe em branco para desativar só o LXPROTO. Não insira senha nem token aqui.")}</p>
          </div>
        </section>
        <section class="cu-appearance" aria-labelledby="checkuserGalleryTitle">
          <div class="cu-section-head">
            <h3 id="checkuserGalleryTitle">${t("Estilos do aviso")}</h3>
            <span class="cu-version">App 5.0.54+</span>
          </div>
          <div class="cu-choices" role="group" aria-label="Estilo do aviso">
            ${Object.entries(checkUserTiles).map(([id, [detail, symbol]]) => `<button type="button" class="cu-tile" data-cu-preset="${id}" aria-pressed="false">
              <span class="cu-tile-art" aria-hidden="true"><b>${symbol}</b><i></i><i></i></span>
              <span class="cu-tile-copy"><strong>${checkUserPresets[id]}</strong><small>${detail}</small></span>
              <span class="cu-tile-check" aria-hidden="true">✓</span>
            </button>`).join('')}
            <button type="button" class="cu-tile cu-personal" id="checkuserCustomize" data-cu-preset="custom" aria-pressed="false" aria-controls="checkuserCustom" aria-expanded="false">
              <span class="cu-tile-copy"><strong>${t("Personalizar")}</strong><small>${t("Cores, fonte e tamanho")}</small></span>
              <span class="cu-swatches" aria-hidden="true">${['background', 'title', 'date', 'button'].map(key => '<i data-cu-swatch="' + key + '"></i>').join('')}</span>
              <span class="cu-tile-check" aria-hidden="true">✓</span>
            </button>
          </div>
          <fieldset id="checkuserCustom" class="cu-custom" hidden>
            <legend>${t("Personalizar modal")}</legend>
            <div class="cu-custom-fields">
              <div class="cu-field cu-font">
                <label for="checkuserFont">${t("Fonte")}</label>
                <select id="checkuserFont">${Object.entries(checkUserFonts).map(([id, [name]]) => '<option value="' + id + '">' + name + '</option>').join('')}</select>
              </div>
              <div class="cu-field">
                <label for="checkuserWidth">${t("Largura")} <output id="checkuserWidthValue" for="checkuserWidth"></output></label>
                <input id="checkuserWidth" type="range" min="80" max="96" step="1">
              </div>
              <div class="cu-field">
                <label for="checkuserHeight">${t("Altura mín.")} <output id="checkuserHeightValue" for="checkuserHeight"></output></label>
                <input id="checkuserHeight" type="range" min="240" max="480" step="1">
              </div>
            </div>
            <div class="cu-colors">${Object.entries(checkUserColors).map(([key, [label]]) => '<label><input type="color" data-cu-color="' + key + '"><span>' + label + '</span></label>').join('')}</div>
            <p class="muted">${t("A prévia ajusta textos com pouco contraste para manter a leitura.")}</p>
            <div class="cu-custom-actions">
              <button type="button" class="btn cu-reset">${t("Restaurar visual")}</button>
              <button type="button" class="btn cu-done">OK</button>
            </div>
          </fieldset>
        </section>
          <section class="cu-apply" aria-labelledby="checkuserApplyTitle">
            <div class="cu-section-head"><h3 id="checkuserApplyTitle">${t("Aplicar tema")}</h3></div>
            <figure class="cu-figure">
              <figcaption id="checkuserPreviewTitle" tabindex="-1">${t("Prévia ao vivo")} <span class="muted">· Dados de exemplo</span></figcaption>
              <div class="cu-preview" role="group"></div>
            </figure>
            <div class="checkuser-actions">
              <button type="submit" class="btn primary" disabled>${t("Aplicar tema")}</button>
              <span class="muted checkuser-status" role="status"></span>
            </div>
          </section>
        <details class="cu-help muted">
          <summary>${t("Compatibilidade e funcionamento")}</summary>
          <p>${t("Confira se o CheckUser está habilitado no VPS-MANAGER e no aplicativo. Funciona com")} <strong>${t("SSH direto")}</strong>, <strong>${t("SSH + BHTTP clássico")}</strong> ${t("e, desde a versão 5.0.53,")} <strong>SSH HCR 2.0</strong>, <strong>HCR Forjado</strong> e <strong>HCR Game</strong>. Na 6.3.0 também aceita BHTTP v2, SSH proxy, SSL, SSH XHTTP e túneis DNS que autenticam por SSH. Os estilos exigem o app 5.0.54 ou superior; versões anteriores mantêm o Padrão.</p>
          <p>Em SSH, usa a sessão do perfil sem enviar a senha ao CheckUser. Não abre outra porta para a consulta SSH. Em LXPROTO, o app 5.0.58 ou superior usa a sessão conectada para autorizar a consulta HTTPS. Só o app 5.0.57 precisa de token manual. O painel não instala serviços na VPS.</p>
        </details>
      </form>
    </section>`;
    const toggle = $('#checkuserEnabled', editor);
    const lxprotoUrl = $('#checkuserLxprotoUrl', editor);
    lxprotoUrl.value = savedLxprotoUrl; // Valor validado pelo servidor, não interpolado no HTML.
    const form = $('.checkuser-form', editor);
    const v2 = state.checkUserV2 || {};
    const field = id => $('#cu'+id,form);
    field('Auto').checked = v2.auto !== false;
    field('Details').checked = v2.details !== false;
    field('Api').value = v2.url || '';
    field('Days').value = v2.days ?? 3;
    field('Message').value = v2.message || 'Vencimento próximo';
    field('Modes').value = (v2.blockedModes || []).join(', ');
    field('Profiles').value = (v2.blockedProfiles || []).join(', ');
    const entries = id => field(id).value.split(',').map(x=>x.trim()).filter(Boolean);
    const readV2 = () => ({
      auto:field('Auto').checked, details:field('Details').checked, url:field('Api').value.trim(),
      days:Number(field('Days').value), message:field('Message').value.trim(),
      blockedModes:entries('Modes').map(x=>x.toUpperCase()), blockedProfiles:entries('Profiles')
    });
    let savedV2 = JSON.stringify(readV2());
    const button = $('button[type=submit]', form);
    const status = $('.checkuser-status', form);
    const showState = () => { status.textContent = saved ? 'Status: ativado' : 'Status: desativado'; };
    showState();
    let saving = false;
    let savedAppearance;
    const changed = () => {
      const urlChanged = lxprotoUrl.value.trim() !== savedLxprotoUrl;
      const dirty = JSON.stringify(readV2()) !== savedV2 || toggle.checked !== saved || urlChanged || JSON.stringify(appearance.read()) !== savedAppearance;
      if (!saving) button.textContent = urlChanged || JSON.stringify(readV2()) !== savedV2 ? t("Salvar configuração") : t("Aplicar tema");
      button.disabled = saving || !dirty;
      if (!dirty) showState();
      else if (!saving) status.textContent = 'Alteração não salva.';
    };
    const appearance = setupCheckUserAppearance(form, state.checkUserAppearance, changed);
    savedAppearance = JSON.stringify(appearance.read());
    toggle.addEventListener('change', changed);
    field("V2").addEventListener("input",changed);
    lxprotoUrl.addEventListener('input', changed);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (button.disabled) return;
      const enabled = toggle.checked;
      const url = lxprotoUrl.value.trim();
      saving = true;
      button.disabled = toggle.disabled = lxprotoUrl.disabled = true;
      appearance.disable(true);
      try {
        const next = await api('/api/checkuser', {
          method: 'PUT', headers: revisionHeaders(revision),
          body: JSON.stringify({ checkUserEnabled: enabled, checkUserAppearance: appearance.read(),
            checkUserLxprotoUrl: url || null, checkUserV2:readV2() }),
        });
        if (token !== buildWatchToken || current !== 'checkuser') return;
        saved = next.checkUserEnabled === true;
        savedLxprotoUrl = next.checkUserLxprotoUrl || '';
        savedV2 = JSON.stringify(next.checkUserV2 || readV2());
        revision = next.revision;
        toggle.checked = saved;
        lxprotoUrl.value = savedLxprotoUrl;
        appearance.load(next.checkUserAppearance);
        savedAppearance = JSON.stringify(appearance.read());
        showState();
        changed();
        toast('Configuração do CheckUser salva.', 'ok');
      } catch (e) {
        if (token !== buildWatchToken || current !== 'checkuser') return;
        toast('Não foi possível salvar: ' + e.message, 'err');
        status.textContent = 'Alteração não salva.';
        if (e.status === 412) return load();
      } finally {
        saving = false;
        toggle.disabled = lxprotoUrl.disabled = false;
        appearance.disable(false);
        changed();
      }
    });
  }

  async function loadLogs() {
    try {
      const token = buildWatchToken;
      const { lines } = await api('/api/logs?n=300');
      if (token !== buildWatchToken) return;
      $('#logs').textContent = (lines || []).join('\n') || '(sem logs)';
      $('#logs').scrollTop = $('#logs').scrollHeight;
      $('#editor').classList.add('hidden');
      $('#logs').parentElement.classList.remove('hidden');
      $('#count').textContent = `${(lines || []).length} linhas`;
    } catch (e) {
      toast('Erro ao carregar logs: ' + e.message, 'err');
    }
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(() => toast('Copiado.', 'ok')).catch(() => fallbackCopy(text));
    }
    return fallbackCopy(text);
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      toast('Copiado.', 'ok');
    } catch (_) {
      toast('Não foi possível copiar.', 'err');
    }
    document.body.removeChild(ta);
  }

  async function loadBuild(uploadMessage = "", preferredEdition = null) {
    const token = ++buildWatchToken;
    $('#logs').parentElement.classList.add('hidden');
    $('#editor').classList.remove('hidden');
    $('#count').textContent = '';
    dirty = false;
    updateDirtyBar();
    try {
      const info = await api('/api/build-info');
      if (token !== buildWatchToken || current !== 'build') return;
      const host = String(info.host || '').trim();
      const port = info.grpcPort || 8443;
      const syncCmd = `./sync_keys.sh ${host || 'SEU_IP'} root`;
      const buildCmd = `./build_apk.sh ${host || 'SEU_IP'} ${port}`;
      const ok = (v) => v
        ? '<span class="badge mode">OK</span>'
        : '<span class="badge inactive">ausente</span>';
      const requirements = info.requirements || {};
      const editions = info.editions || { universal: info.buildReady === true, arm64: false };
      let edition = preferredEdition && editions[preferredEdition] ? preferredEdition
        : !editions.universal && editions.arm64 ? 'arm64' : 'universal';
      const canBuild = editions.universal || editions.arm64;
      const buildHint = canBuild ? 'Pronto para iniciar.'
        : !info.ready ? 'Confira as chaves públicas no status abaixo.'
        : !requirements.validHost ? 'Configure o IP ou domínio do servidor no menu lumex.'
        : 'Confira os itens pendentes abaixo e use Configurar Build APK no menu lumex.';
      const requirementBadge = (ready, problem) => ready
        ? '<span class="badge mode">OK</span>'
        : `<span class="badge inactive">${esc(problem)}</span>`;
      $('#editor').innerHTML = `
        <div class="build-panel">
          <article class="card build-card">
            <div class="build-head"><h3>${t("Enviar APK base")}</h3></div>
            <p class="build-hint">${t("Escolha o APK base oficial (até 128 MiB). O painel confere o SHA-256 antes de guardar o arquivo; o envio por FTP e a opção 14 continuam disponíveis.")}</p>
            <div class="build-actions">
              <button type="button" class="btn primary" id="chooseApkBase" ${info.baseUpload?.enabled ? '' : 'disabled'}>${t("Escolher APK base")}</button>
              <input type="file" id="apkBaseFile" class="hidden" accept=".apk,application/vnd.android.package-archive" aria-label="APK base oficial">
            </div>
            <progress id="apkUploadProgress" class="apk-upload-progress hidden" max="100" value="0" aria-label="Progresso do envio"></progress>
            <p class="build-hint apk-upload-status" id="apkUploadStatus" role="status">${esc(uploadMessage || info.baseUpload?.reason || 'Selecione o arquivo em Downloads.')}</p>
          </article>

          <article class="card build-card">
            <div class="build-head">
              <h3>${t("Gerar APK nesta VPS")}</h3>
              ${canBuild ? '<span class="badge mode">pronto para gerar</span>' : '<span class="badge inactive">verifique os requisitos</span>'}
            </div>
            <p class="build-hint">${t("O APK será compilado apontando para")} <strong>${esc(host || 'endereço não configurado')}:${esc(port)}</strong>. A compilação pode levar alguns minutos.</p>
            <div class="build-actions">
              <label for="buildEdition">${t("Edição:")}</label>
              <select id="buildEdition" aria-label="Edição do APK">
                <option value="universal" ${edition === 'universal' ? 'selected' : ''} ${editions.universal ? '' : 'disabled'}>${t("Universal · 32 e 64 bits")}</option>
                <option value="arm64" ${edition === 'arm64' ? 'selected' : ''} ${editions.arm64 ? '' : 'disabled'}>${t("ARM64 · APK leve (64 bits)")}</option>
              </select>
              <button class="btn primary" id="generateApk" type="button" ${canBuild ? '' : 'disabled'}>${t("Gerar APK agora")}</button>
              <a class="btn primary hidden" id="downloadBuildApk" href="#">${t("Baixar APK gerado")}</a>
            </div>
            <p class="build-hint">${t("Envie a base da edição desejada. Se não souber a arquitetura do aparelho, use Universal.")}</p>
            <p class="build-hint" id="buildProgress" role="status">${esc(buildHint)}</p>
            <details id="buildDetails" class="build-details hidden">
              <summary>${t("Detalhes da compilação")}</summary>
              <pre id="buildLog" class="build-log"></pre>
            </details>
          </article>

          <article class="card build-card">
            <div class="build-head">
              <h3>${t("Status do servidor")}</h3>
              ${info.ready ? '<span class="badge mode">chaves prontas</span>' : '<span class="badge inactive">chaves incompletas</span>'}
            </div>
            <div class="build-grid">
              <div class="build-stat"><span>${t("Host no APK")}</span><strong>${esc(host || 'não configurado')}</strong></div>
              <div class="build-stat"><span>${t("Porta gRPC")}</span><strong>${esc(port)}</strong></div>
              <div class="build-stat"><span>${t("Painel")}</span><strong>${esc(info.panelPort || '')}</strong></div>
              <div class="build-stat"><span>TLS</span><strong>${info.tls ? 'sim' : 'não (h2c)'}</strong></div>
              <div class="build-stat"><span>ca.pem</span>${ok(info.files && info.files.caPem)}</div>
              <div class="build-stat"><span>server_reply_key.json</span>${ok(info.files && info.files.replyPub)}</div>
              <div class="build-stat"><span>server.pem</span>${ok(info.files && info.files.serverPem)}</div>
              <div class="build-stat"><span>${t("chave privada reply")}</span>${ok(info.files && info.files.replyPriv)}</div>
              <div class="build-stat"><span>${t("Compilador na VPS")}</span>${requirementBadge(requirements.compiler, 'Compilador não instalado ou inacessível')}</div>
              <div class="build-stat"><span>${t("APK base")}</span>${requirementBadge(requirements.baseApk || editions.arm64, 'APK base não encontrado ou inacessível')}</div>
              <div class="build-stat"><span>${t("Senha de assinatura")}</span>${requirementBadge(requirements.signing, 'Senha de assinatura não configurada')}</div>
            </div>
          </article>

          <article class="card build-card">
            <div class="build-head"><h3>${t("Chaves públicas")}</h3></div>
            <p class="build-hint">${t("Disponíveis para o fluxo manual em um PC. A chave privada não é exposta pelo painel.")}</p>
            <div class="build-actions">
              <a class="btn primary" href="/api/build-keys/ca.pem">${t("Baixar ca.pem")}</a>
              <a class="btn primary" href="/api/build-keys/server_reply_key.json">${t("Baixar server_reply_key.json")}</a>
            </div>
          </article>

          <article class="card build-card">
            <div class="build-head"><h3>${t("Compilação manual opcional (PC)")}</h3></div>
            <p class="build-hint">${t("Se preferir compilar fora da VPS, use estes comandos na pasta")} <code>lumex-apk-builder</code> ${t("com o SDK Android e as dependências instaladas:")}</p>
            <div class="cmd-block">
              <code id="cmdSync">${esc(syncCmd)}</code>
              <button class="btn ghost" type="button" data-copy="${esc(syncCmd)}">${t("Copiar")}</button>
            </div>
            <div class="cmd-block">
              <code id="cmdBuild">${esc(buildCmd)}</code>
              <button class="btn ghost" type="button" data-copy="${esc(buildCmd)}">${t("Copiar")}</button>
            </div>
            <div class="cmd-block">
              <code>adb install -r dist/LumeX-VPN.apk</code>
              <button class="btn ghost" type="button" data-copy="adb install -r dist/LumeX-VPN.apk">${t("Copiar")}</button>
            </div>
          </article>

          <article class="card build-card">
            <div class="build-head"><h3>${t("Observações")}</h3></div>
            <ul class="build-notes">
              <li>${t("O APK embute o host, a porta, a CA e a chave pública de assinatura.")}</li>
              <li>${t("Se as chaves do servidor forem regeneradas, gere um novo APK antes de distribuir o app.")}</li>
              <li>${t("O painel sincroniza somente as chaves públicas para o compilador; a chave privada do servidor nunca é copiada.")}</li>
              <li>${t("Após instalar, limpe os dados do app se a lista de conexões não atualizar.")}</li>
            </ul>
          </article>
        </div>`;

      $('#editor').querySelectorAll('[data-copy]').forEach((btn) => {
        btn.addEventListener('click', () => copyText(btn.getAttribute('data-copy') || ''));
      });

      const buildButton = $('#generateApk');
      const editionSelect = $('#buildEdition');
      editionSelect?.addEventListener('change', () => { edition = editionSelect.value; });
      const progress = $('#buildProgress');
      const details = $('#buildDetails');
      const log = $('#buildLog');
      const download = $('#downloadBuildApk');
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const isWatcherAlive = () => token === buildWatchToken && current === 'build';

      const chooseApk = $('#chooseApkBase');
      const apkFile = $('#apkBaseFile');
      const apkStatus = $('#apkUploadStatus');
      const apkProgress = $('#apkUploadProgress');
      const uploadHeaders = { 'X-LumeX-Upload': 'apk-base' };

      chooseApk.addEventListener('click', () => apkFile.click());
      apkFile.addEventListener('change', async () => {
        const file = apkFile.files?.[0];
        if (!file) return;
        if (!/\.apk$/i.test(file.name) || file.size < 1 || file.size > info.baseUpload?.limit) {
          apkStatus.textContent = 'Escolha um arquivo .apk de até 128 MiB.';
          apkFile.value = '';
          return;
        }
        chooseApk.disabled = true;
        apkProgress.value = 0;
        apkProgress.classList.remove('hidden');
        apkStatus.textContent = t("Preparando envio…");
        let route;
        try {
          const upload = await api('/api/build-base-upload', {
            method: 'POST',
            headers: { ...uploadHeaders, 'Content-Type': 'application/json' },
            body: JSON.stringify({ size: file.size }),
          });
          route = '/api/build-base-upload/' + encodeURIComponent(upload.id);
          let result;
          for (let offset = 0; offset < file.size; offset = result.received) {
            if (!isWatcherAlive()) throw new Error('Envio interrompido ao sair do Build APK.');
            const end = Math.min(file.size, offset + upload.chunkSize);
            result = await api(route, {
              method: 'PUT',
              headers: { ...uploadHeaders, 'Content-Type': 'application/octet-stream', 'X-LumeX-Offset': String(offset) },
              body: file.slice(offset, end, 'application/octet-stream'),
            });
            if (result.received !== end) throw new Error('Resposta inesperada ao enviar o arquivo.');
            apkProgress.value = Math.floor(result.received * 100 / file.size);
            apkStatus.textContent = `Enviando ${file.name}: ${apkProgress.value}%`;
          }
          const message = result.alreadyPresent
            ? `${result.name} já estava na VPS e foi verificado.`
            : `${result.name} enviado e verificado.`;
          toast(message, 'ok');
          if (isWatcherAlive()) await loadBuild(message, result.edition);
        } catch (error) {
          if (route) fetch(route, { method: 'DELETE', headers: uploadHeaders }).catch(() => {});
          if (isWatcherAlive()) apkStatus.textContent = error.status === 413
            ? 'Este arquivo ou bloco excede o limite do painel ou do proxy. Você ainda pode usar FTP e a opção 14.'
            : `Envio não concluído: ${error.message}`;
        } finally {
          chooseApk.disabled = false;
          apkProgress.classList.add('hidden');
          apkFile.value = '';
        }
      });

      let previousStatus;

      const showJob = (job) => {
        if (!isWatcherAlive()) return;
        details.classList.remove('hidden');
        if (job.status !== previousStatus) {
          if (job.status === 'running' && !previousStatus) details.open = true;
          if (job.status === 'done') details.open = false;
          if (job.status === 'failed' && previousStatus) details.open = true;
          previousStatus = job.status;
        }
        if (progress) {
          const labels = { running: 'Compilando APK…', done: 'Build concluído.', failed: 'A compilação falhou.' };
          progress.textContent = labels[job.status] || 'Preparando compilação…';
        }
        if (log) {
          log.textContent = job.log || (job.status === 'running' ? 'Compilando… aguarde.' : 'Sem saída do compilador.');
          log.scrollTop = log.scrollHeight;
        }
        if (job.status === 'done' && download && job.downloadUrl) {
          download.href = job.downloadUrl;
          download.textContent = job.edition === 'arm64' ? t("Baixar APK ARM64") : t("Baixar APK universal");
          download.classList.remove('hidden');
        }
        if (job.status === 'failed' && progress) {
          progress.textContent = `Falha: ${job.error || 'verifique o log da compilação.'}`;
        }
      };

      const watchJob = async (id) => {
        if (buildButton && isWatcherAlive()) {
          buildButton.disabled = true;
          buildButton.textContent = t("Compilando…");
        }
        try {
          while (isWatcherAlive()) {
            const job = await api(`/api/build/${encodeURIComponent(id)}`);
            if (!isWatcherAlive()) return;
            showJob(job);
            if (job.status === 'done') {
              toast(t("APK gerado. Use o botão para baixar."), 'ok');
              break;
            }
            if (job.status === 'failed') {
              toast(`Build falhou: ${job.error || 'consulte o log.'}`, 'err');
              break;
            }
            await sleep(2000);
          }
        } finally {
          if (buildButton && isWatcherAlive()) {
            buildButton.disabled = !canBuild;
            buildButton.textContent = t("Gerar outro APK");
          }
        }
      };

      download.addEventListener('click', () => { details.open = false; });

      if (buildButton && canBuild) {
        buildButton.addEventListener('click', async () => {
          buildButton.disabled = true;
          buildButton.textContent = t("Iniciando…");
          if (progress) progress.textContent = `Solicitando compilação para ${host}:${port}…`;
          previousStatus = 'starting';
          details.classList.remove('hidden');
          details.open = true;
          if (log) log.textContent = 'Iniciando build_apk.sh…';
          if (download) download.classList.add('hidden');
          try {
            const started = await api('/api/build', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ edition }),
            });
            await watchJob(started.id);
          } catch (e) {
            if (!isWatcherAlive()) return;
            if (progress) progress.textContent = `Falha ao iniciar/acompanhar o build: ${e.message}`;
            details.open = true;
            if (log) log.textContent = e.message;
            toast('Erro no build: ' + e.message, 'err');
            buildButton.disabled = false;
            buildButton.textContent = t("Gerar APK agora");
          }
        });
      }

      try {
        const currentJob = await api('/api/build/current');
        if (!isWatcherAlive()) return;
        if (currentJob.job) {
          showJob(currentJob.job);
          if (currentJob.job.status === 'running' && buildButton && canBuild) {
            watchJob(currentJob.job.id).catch((e) => {
              if (isWatcherAlive()) toast('Erro ao acompanhar build: ' + e.message, 'err');
            });
          }
        }
      } catch (_) {}
    } catch (e) {
      if (token !== buildWatchToken || current !== 'build') return;
      $('#editor').innerHTML = emptyState('Não foi possível carregar o Build APK', e.message, false);
      toast('Erro no Build APK: ' + e.message, 'err');
    }
  }

  function emptyState(title, text, withAction = true) {
    return `<div class="empty">
      <div class="empty-icon">${ICON_EMPTY}</div>
      <h3>${esc(title)}</h3>
      <p>${esc(text)}</p>
      ${withAction ? '<button class="btn primary" data-new type="button">+ Criar agora</button>' : ''}
    </div>`;
  }

  function render() {
    $('#logs').parentElement.classList.add('hidden');
    $('#editor').classList.remove('hidden');
    if (current === 'categories') renderCategories();
    else if (current === 'configs') renderConfigs();
    else if (current === 'app_configs') editingThemeId ? renderAppConfigs() : renderAppThemes();
    else renderGeneric();
  }

  function themeColor(preview, names, fallback) {
    for (const name of names) {
      const value = preview && preview[name];
      if (typeof value === 'string' && /^#[0-9a-f]{3,8}$/i.test(value.trim())) return value.trim();
    }
    return fallback;
  }

  function themeLayoutHtml(theme) {
    const configs = Array.isArray(theme && theme.appConfigs) ? theme.appConfigs : [];
    const preview = theme && theme.preview && typeof theme.preview === 'object' ? theme.preview : {};
    const enabledRow = configs.find((row) => String(row && row.name || '').trim().toUpperCase() === 'APP_LAYOUT_WEBVIEW_ENABLED');
    const webviewEnabled = enabledRow ? !!enabledRow.value : preview.APP_LAYOUT_WEBVIEW_ENABLED;
    if (webviewEnabled === false) return '';

    for (const name of HTML_LAYOUT_PRIORITIES) {
      const item = configs.find((row) => String(row && row.name || '').trim().toUpperCase() === name);
      const value = item && item.value;
      if (typeof value === 'string' && value.trim()) return value;
      const summarized = preview[name];
      if (typeof summarized === 'string' && summarized.trim()) return summarized;
    }
    const fallback = configs.find((row) => String(row && row.type || '').toUpperCase() === 'HTML' && typeof row.value === 'string' && row.value.trim());
    return fallback ? fallback.value : '';
  }

  function themePhone(theme) {
    const p = theme.preview || {};
    const bg = themeColor(p, ['APP_NATIVE_BACKGROUND_COLOR', 'APP_BACKGROUND_COLOR', 'APP_NATIVE_BACKGROUND_GRADIENT_START_COLOR'], '#111318');
    const card = themeColor(p, ['APP_NATIVE_CARD_COLOR', 'APP_NATIVE_MENU_CARD_COLOR'], '#1c2028');
    const button = themeColor(p, ['APP_NATIVE_BUTTON_COLOR'], '#7157f2');
    const text = themeColor(p, ['APP_NATIVE_TEXT_COLOR', 'APP_NATIVE_MENU_ITEM_TITLE_COLOR'], '#f3f4f6');
    const logo = typeof p.APP_LOGO === 'string' && SAFE_IMAGE_SRC.test(p.APP_LOGO.trim())
      ? `<img class="theme-phone-logo" src="${esc(p.APP_LOGO.trim())}" alt="">`
      : '<div class="theme-phone-logo-fallback"><img src="/lumex.svg" alt="" width="36" height="36"></div>';
    const hasHtml = !!themeLayoutHtml(theme);
    return `<div class="theme-phone" style="--theme-phone-bg:${bg};--theme-phone-card:${card};--theme-phone-button:${button};--theme-phone-text:${text}"><div class="theme-phone-notch"></div><div class="theme-phone-status"><span>9:41</span><span>● ● ▰</span></div><div class="theme-phone-content">${logo}<div class="theme-phone-brand">LumeX</div>${hasHtml ? '<iframe class="theme-phone-webview-frame" title="Prévia HTML do tema" sandbox=""></iframe>' : `<div class="theme-phone-panel"><div class="theme-phone-select">▤　Selecione uma configuração　⌄</div><div class="theme-phone-field">${t("Usuário")}</div><div class="theme-phone-field">Senha　　◉</div><button type="button">Conectar</button><div class="theme-phone-status-card">Status da conexão</div></div>`}</div><div class="theme-phone-home"></div></div>`;
  }

  function renderAppThemes() {
    const q = $('#search').value.trim().toLowerCase();
    const list = appThemes.filter((theme) => !q || `${theme.name} ${theme.id}`.toLowerCase().includes(q));
    $('#count').textContent = `${list.length} de ${appThemes.length} temas`;
    updateDirtyBar();
    if (!list.length) {
      $('#editor').innerHTML = `<div class="app-config-page"><div class="app-config-intro"><div><span class="app-config-kicker">${t("PERSONALIZAÇÃO")}</span><h2>${t("Temas do aplicativo")}</h2><p>${t("Crie layouts visuais, edite o HTML e escolha qual interface será servida ao APK.")}</p></div><button class="btn primary" type="button" data-theme-new>${t("+ Criar tema")}</button></div><div class="theme-empty">${esc(q ? 'Nenhum tema corresponde à busca.' : 'Ainda não há temas.')}</div></div>`;
      return;
    }
    $('#editor').innerHTML = `<div class="app-config-page"><div class="app-config-intro"><div><span class="app-config-kicker">${t("PERSONALIZAÇÃO · APP CONFIG")}</span><h2>${t("Temas do aplicativo")}</h2><p>${t("Gerencie os layouts do app. Edite um tema, confira a prévia e ative o que será entregue ao APK.")}</p></div><div class="theme-gallery-top-actions"><button class="btn ghost" type="button" data-theme-build>▣ Gerar APK</button><button class="btn primary" type="button" data-theme-new>${t("+ Criar tema")}</button></div></div><div class="theme-gallery">${list.map((theme) => `<article class="theme-card ${theme.active ? 'is-active' : ''}"><header class="theme-card-head"><div><h3>${esc(theme.name)}</h3><code>${esc(theme.id)}</code></div>${theme.active ? '<span class="theme-active-badge">ATIVO NO APK</span>' : ''}</header><div class="theme-card-preview">${themePhone(theme)}</div><footer class="theme-card-actions"><button class="theme-icon-action" type="button" data-theme-action="edit" data-theme-id="${esc(theme.id)}" title="Editar configurações" aria-label="Editar configurações">✎</button><button class="theme-icon-action" type="button" data-theme-action="preview" data-theme-id="${esc(theme.id)}" title="Pré-visualizar no celular" aria-label="Pré-visualizar">▣</button><button class="theme-icon-action" type="button" data-theme-action="html" data-theme-id="${esc(theme.id)}" title="Editar layout HTML" aria-label="Editar HTML">‹›</button>${theme.active ? '<span class="theme-icon-action is-active-icon" title="Tema ativo no APK" aria-label="Ativo">✓</span>' : `<button class="theme-icon-action" type="button" data-theme-action="activate" data-theme-id="${esc(theme.id)}" title="Ativar no APK" aria-label="${esc(t("Ativar"))}">✓</button>`}<button class="theme-icon-action" type="button" data-theme-action="export" data-theme-id="${esc(theme.id)}" title="Exportar tema" aria-label="${esc(t("Exportar"))}">⇧</button><button class="theme-icon-action danger" type="button" data-theme-action="delete" data-theme-id="${esc(theme.id)}" title="Excluir tema" aria-label="Excluir" ${theme.active ? 'disabled' : ''}>▤</button><button class="mini-btn theme-more-action" type="button" data-theme-action="duplicate" data-theme-id="${esc(theme.id)}">${t("Duplicar")}</button><button class="mini-btn theme-more-action" type="button" data-theme-action="rename" data-theme-id="${esc(theme.id)}">${t("Renomear")}</button></footer></article>`).join('')}</div></div>`;
    $('#editor').querySelectorAll('.theme-card').forEach((card) => {
      const id = card.querySelector('[data-theme-id]')?.dataset.themeId;
      const theme = list.find((item) => String(item.id) === String(id));
      const frame = card.querySelector('.theme-phone-webview-frame');
      if (frame && theme) frame.srcdoc = themeLayoutHtml(theme);
    });
  }

  function updateAppThemeToolbar() {
    const editing = !!editingThemeId;
    $('#add').classList.toggle('hidden', editing);
    $('#add').textContent = t("+ Criar tema");
    $('#save').classList.add('hidden');
    $('#import').classList.toggle('hidden', editing);
    $('#export').classList.toggle('hidden', editing);
    $('#restore').classList.toggle('hidden', true);
  }

  async function editAppTheme(id) {
    editingThemeId = id;
    updateAppThemeToolbar();
    await load();
  }

  async function previewAppTheme(id) {
    try {
      const theme = await api(`/api/app-themes/${encodeURIComponent(id)}`);
      const host = document.createElement('div');
      host.className = 'theme-preview-overlay';
      host.innerHTML = `<section class="theme-preview-dialog"><header><strong>${esc(theme.name)}</strong><button class="icon-btn" type="button" aria-label="${esc(t("Fechar"))}">✕</button></header><div class="theme-preview-stage">${themePhone(theme)}</div></section>`;
      const frame = host.querySelector('.theme-phone-webview-frame');
      if (frame) frame.srcdoc = themeLayoutHtml(theme);
      host.addEventListener('click', (ev) => { if (ev.target === host || ev.target.closest('button')) host.remove(); });
      document.body.appendChild(host);
    } catch (e) { toast('Erro ao abrir prévia: ' + e.message, 'err'); }
  }

  async function editAppThemeHtml(id) {
    try {
      const theme = await api(`/api/app-themes/${encodeURIComponent(id)}`);
      editingThemeId = id;
      editingThemeName = theme.name;
      loadedRevision = theme.revision;
      rows = theme.appConfigs || [];
      dirty = false;
      updateAppThemeToolbar();
      render();
      let index = -1;
      for (const name of HTML_LAYOUT_PRIORITIES) {
        index = rows.findIndex((row) => String(row && row.name || '').trim().toUpperCase() === name);
        if (index >= 0) break;
      }
      if (index < 0) {
        index = rows.findIndex((row) => String(row && row.type || '').toUpperCase() === 'HTML');
      }
      if (index < 0) return toast('Este tema não tem campo HTML de layout.', 'err');
      openHtmlConfig(index, false);
    } catch (e) { toast('Erro ao abrir editor HTML: ' + e.message, 'err'); }
  }

  async function createAppTheme(sourceId) {
    const name = prompt('Nome do novo tema:', `Tema ${appThemes.length + 1}`);
    if (name === null || !name.trim()) return;
    try {
      const theme = await api('/api/app-themes', { method: 'POST', headers: revisionHeaders(themeListRevision), body: JSON.stringify({ name: name.trim(), sourceId }) });
      await load();
      editingThemeId = theme.id;
      updateAppThemeToolbar();
      await load();
      toast('Tema criado. Edite e salve; ele não fica ativo até você escolher Ativar.', 'ok');
    } catch (e) { toast('Erro ao criar tema: ' + e.message, 'err'); }
  }

  async function activateAppTheme(id) {
    try {
      const result = await api(`/api/app-themes/${encodeURIComponent(id)}/activate`, { method: 'POST', headers: revisionHeaders(themeListRevision) });
      appThemes = result.themes || [];
      themeListRevision = result.revision;
      activeThemeId = result.activeId;
      render();
      toast('Tema ativado. O servidor entregará essa configuração ao APK na próxima atualização.', 'ok');
    } catch (e) { toast('Erro ao ativar tema: ' + e.message, 'err'); }
  }

  async function renameAppTheme(id) {
    const item = appThemes.find((theme) => theme.id === id);
    if (!item) return;
    const name = prompt('Nome do tema:', item.name);
    if (name === null || !name.trim() || name.trim() === item.name) return;
    try {
      await api(`/api/app-themes/${encodeURIComponent(id)}`, { method: 'PUT', headers: revisionHeaders(themeListRevision), body: JSON.stringify({ name: name.trim() }) });
      await load();
      toast('Nome do tema atualizado.', 'ok');
    } catch (e) { toast('Erro ao renomear tema: ' + e.message, 'err'); }
  }

  async function exportAppTheme(id) {
    try {
      const theme = await api(`/api/app-themes/${encodeURIComponent(id)}`);
      const blob = new Blob([JSON.stringify({ name: theme.name, appConfigs: theme.appConfigs }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `lumex-tema-${String(theme.name || 'tema').toLowerCase().replace(/[^a-z0-9-]+/g, '-')}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) { toast('Erro ao exportar tema: ' + e.message, 'err'); }
  }

  async function importAppTheme(file) {
    try {
      const contents = await file.text();
      const name = file.name.replace(/\.(html?|json)$/i, '') || 'Tema';
      let payload;
      if (/\.html?$/i.test(file.name)) {
        if (!contents.trim()) throw new Error('O arquivo HTML está vazio.');
        payload = { name, appConfigs: [
          { name: 'APP_LAYOUT_WEBVIEW_ENABLED', type: 'BOOLEAN', value: true },
          { name: 'APP_LAYOUT_WEBVIEW', type: 'HTML', value: contents }
        ] };
      } else {
        const parsed = JSON.parse(contents);
        payload = Array.isArray(parsed) ? { name, appConfigs: parsed } : parsed;
      }
      const theme = await api('/api/app-themes/import', { method: 'POST', headers: revisionHeaders(themeListRevision), body: JSON.stringify(payload) });
      await load();
      toast(`Tema “${theme.name}” importado.`, 'ok');
    } catch (e) { toast('Erro ao importar tema: ' + e.message, 'err'); }
  }

  function appConfigLabel(row) {
    const name = String(row.name || 'Opção sem nome');
    if (name === 'APP_HOME_URL') return 'URL da página inicial';
    if (name === 'APP_TERMS_URL') return 'URL dos termos de uso';
    const clean = name.replace(/^APP_(NATIVE_)?/, '').replace(/_/g, ' ').trim();
    return clean ? clean.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : name;
  }

  function appConfigControl(row, idx) {
    const type = String(row.type || '').toUpperCase();
    const value = row.value;
    const key = 'value';
    if (row.name === 'APP_HOME_URL' || row.name === 'APP_TERMS_URL') {
      const hint = row.name === 'APP_HOME_URL' ? homeUrlHint : homeUrlHint + '/termos';
      return `<label><input class="app-value-input" type="url" data-key="value" data-kind="string" aria-label="${esc(appConfigLabel(row))}" placeholder="${esc(hint)}" value="${esc(value || '')}"><small>${t("Opcional. Deixe vazio para ocultar no tema padrão.")}</small></label>`;
    }
    if (type === 'BOOLEAN' || typeof value === 'boolean') {
      return `<label class="app-toggle"><input type="checkbox" data-key="${key}" data-kind="bool" ${value ? 'checked' : ''}><span class="app-toggle-track"></span><span class="app-toggle-label">${value ? 'Ativado' : 'Desativado'}</span></label>`;
    }
    if (type === 'COLOR') {
      const color = /^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value) : '#202123';
      return `<div class="app-color-control"><input class="app-color-picker" type="color" aria-label="Selecionar cor" data-key="${key}" data-kind="color" value="${esc(color)}"><input class="app-value-input" type="text" aria-label="Valor hexadecimal da cor" data-key="${key}" data-kind="color" value="${esc(fmt(value))}" spellcheck="false"><span class="app-type">COR</span></div>`;
    }
    if (type === 'INTEGER' || typeof value === 'number') {
      return `<div class="app-value-control"><input class="app-value-input" type="number" data-key="${key}" data-kind="number" value="${esc(fmt(value))}"><span class="app-type">${t("NÚMERO")}</span></div>`;
    }
    if (type === 'SELECT' && value && typeof value === 'object' && Array.isArray(value.options)) {
      return `<select class="app-value-input app-select-input" data-key="${key}" data-kind="select">${value.options.map((option) => `<option value="${esc(option.value)}" ${String(option.value) === String(value.selected) ? 'selected' : ''}>${esc(option.label ?? option.value)}</option>`).join('')}</select>`;
    }
    if (type === 'IMAGE') {
      const trimmed = typeof value === 'string' ? value.trim() : '';
      const src = trimmed && SAFE_IMAGE_SRC.test(trimmed) ? trimmed : '';
      return `<div class="app-image-control"><input class="app-value-input" type="url" data-key="${key}" data-kind="string" value="${esc(fmt(value))}" placeholder="https://..." aria-label="URL da imagem">${src ? `<img src="${esc(src)}" alt="Prévia da imagem">` : '<small>Informe uma URL de imagem hospedada para visualizar.</small>'}</div>`;
    }
    if (type === 'HTML') {
      return `<div class="app-html-control"><textarea class="app-value-input app-value-area" data-key="${key}" data-kind="string" rows="3" aria-label="Conteúdo HTML">${esc(fmt(value))}</textarea><div class="app-html-actions"><button class="mini-btn" type="button" data-html-action="edit" data-idx="${idx}">‹› Editar HTML</button><button class="mini-btn" type="button" data-html-action="preview" data-idx="${idx}">${t("Visualizar")}</button><button class="mini-btn" type="button" data-html-action="import" data-idx="${idx}">${t("Importar")}</button><button class="mini-btn" type="button" data-html-action="clear" data-idx="${idx}">${t("Limpar")}</button><input class="hidden" type="file" accept=".html,.htm,text/html" data-html-import="${idx}"></div></div>`;
    }
    if (type === 'TEXT' || (typeof value === 'string' && value.length > 90)) {
      return `<textarea class="app-value-input app-value-area" data-key="${key}" data-kind="string" rows="3">${esc(fmt(value))}</textarea>`;
    }
    return `<div class="app-value-control"><input class="app-value-input" type="text" data-key="${key}" data-kind="string" value="${esc(fmt(value))}"><span class="app-type">${esc(type || 'TEXTO')}</span></div>`;
  }

  function renderAppConfigs() {
    const list = filtered();
    updateCount();
    if (!rows.length) {
      $('#editor').innerHTML = emptyState('Nenhuma opção do aplicativo', 'As configurações do aplicativo aparecerão aqui quando forem carregadas.');
      return;
    }
    if (!list.length) {
      $('#editor').innerHTML = emptyState('Nenhuma opção encontrada', 'Ajuste a busca para localizar outra configuração.', false);
      return;
    }

    $('#editor').innerHTML = `<div class="theme-config-overlay"><section class="theme-config-dialog" role="dialog" aria-modal="true" aria-labelledby="themeConfigTitle">
      <header class="theme-config-head"><h2 id="themeConfigTitle">${t("Configurações")} <small>${esc(editingThemeName || 'Tema')}</small></h2><button class="icon-btn" type="button" data-theme-back aria-label="${esc(t("Fechar"))}">✕</button></header>
      <div class="theme-config-body"><div class="app-config-grid">${list.map((row) => {
        const idx = rows.indexOf(row);
        const type = String(row.type || '').toUpperCase();
        return `<article class="card app-config-option" data-idx="${idx}"><div class="app-option-head"><div class="app-option-title"><h4>${esc(appConfigLabel(row))}</h4></div>${type === 'COLOR' ? `<span class="app-color-preview" style="--preview:${/^#[0-9a-f]{6}$/i.test(String(row.value || '')) ? esc(row.value) : '#202123'}"></span>` : ''}</div><div class="app-fields">${appConfigControl(row, idx)}</div></article>`;
      }).join('')}</div></div>
      <footer class="theme-config-foot"><button class="btn ghost" type="button" data-theme-back>${t("Sair")}</button><button class="btn success" type="button" data-theme-save>${t("Salvar")}</button></footer>
    </section></div>`;
    $('#editor').querySelectorAll('.app-color-picker').forEach((picker) => {
      picker.addEventListener('input', () => {
        const text = picker.parentElement.querySelector('.app-value-input');
        if (text) { text.value = picker.value; text.dispatchEvent(new Event('input', { bubbles: true })); }
        const preview = picker.closest('.app-config-option').querySelector('.app-color-preview');
        if (preview) preview.style.setProperty('--preview', picker.value);
      });
    });
    $('#editor').querySelectorAll('.app-toggle input').forEach((toggle) => {
      toggle.addEventListener('change', () => {
        const label = toggle.closest('.app-toggle').querySelector('.app-toggle-label');
        if (label) label.textContent = toggle.checked ? t("Ativado") : t("Desativado");
      });
    });
    $('#editor').querySelectorAll('.app-image-control input').forEach((input) => {
      input.addEventListener('input', () => {
        const holder = input.parentElement;
        let image = holder.querySelector('img');
        let note = holder.querySelector('small');
        const trimmed = input.value.trim();
        if (SAFE_IMAGE_SRC.test(trimmed)) {
          if (!image) { image = document.createElement('img'); image.alt = 'Prévia da imagem'; holder.appendChild(image); }
          image.src = trimmed;
          if (note) note.remove();
        } else {
          if (image) image.remove();
          if (!note) { note = document.createElement('small'); note.textContent = 'Informe uma URL de imagem hospedada para visualizar.'; holder.appendChild(note); }
        }
      });
    });
  }

  function openHtmlConfig(idx, previewOnly = false) {
    const row = rows[idx];
    if (!row) return;
    const old = $('#htmlConfigModal');
    if (old) old.remove();
    const host = document.createElement('div');
    host.id = 'htmlConfigModal';
    host.className = 'html-config-overlay';
    host.innerHTML = `<section class="html-config-dialog" role="dialog" aria-modal="true" aria-labelledby="htmlConfigTitle"><header class="html-config-head"><div><span>APLICATIVO · HTML</span><h2 id="htmlConfigTitle">${esc(appConfigLabel(row))}</h2><code>${esc(row.name || '')}</code></div><button class="icon-btn" type="button" data-html-close aria-label="${esc(t("Fechar"))}">✕</button></header><div class="html-config-body"><div class="html-code-pane ${previewOnly ? 'preview-only' : ''}"><label for="htmlConfigSource">${t("Código HTML")}</label><textarea id="htmlConfigSource" spellcheck="false" ${previewOnly ? 'readonly' : ''}>${esc(fmt(row.value))}</textarea></div><div class="html-preview-pane"><div class="html-preview-title">${t("PRÉ-VISUALIZAÇÃO")}</div><iframe title="Pré-visualização segura de HTML" sandbox=""></iframe></div></div><footer class="html-config-foot"><div class="html-config-tools">${previewOnly ? '' : '<button class="btn ghost" type="button" data-html-empty>Limpar</button><button class="btn ghost" type="button" data-html-file>Importar HTML</button><input class="hidden" type="file" accept=".html,.htm,text/html" data-html-file-input>'}</div><div class="html-config-actions"><button class="btn ghost" type="button" data-html-close>${t("Fechar")}</button>${previewOnly ? '' : '<button class="btn primary" type="button" data-html-apply>Aplicar</button>'}</div></footer></section>`;
    document.body.appendChild(host);
    const source = $('#htmlConfigSource', host);
    const frame = $('iframe', host);
    const refreshPreview = () => { frame.srcdoc = source.value; };
    refreshPreview();
    source.addEventListener('input', refreshPreview);
    host.addEventListener('click', (ev) => {
      if (ev.target === host || ev.target.closest('[data-html-close]')) { host.remove(); return; }
      if (ev.target.closest('[data-html-empty]')) { source.value = ''; refreshPreview(); source.focus(); return; }
      if (ev.target.closest('[data-html-file]')) { $('[data-html-file-input]', host).click(); return; }
      if (ev.target.closest('[data-html-apply]')) {
        rows[idx].value = source.value;
        dirty = true;
        host.remove();
        render();
        toast('HTML atualizado. Clique em Salvar para enviar ao aplicativo.', 'ok');
      }
    });
    const fileInput = $('[data-html-file-input]', host);
    if (fileInput) fileInput.addEventListener('change', async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      source.value = await file.text();
      refreshPreview();
      toast('HTML importado no editor. Clique em Aplicar e depois em Salvar.', 'ok');
    });
    if (!previewOnly) setTimeout(() => source.focus(), 30);
  }

  const connectionSelection = new Set();
  const connActive = (row) => (row.status || 'ACTIVE') === 'ACTIVE';
  const connMode = (row) => String(row.mode || row.type || '');
  const connGroup = (row) => {
    const cat = categoryOf(row);
    return String(cat.id != null && String(cat.id) !== '0' ? cat.id : cat.name || '__sem_categoria__');
  };
  const connOrder = (row) => Number(row.sorter ?? row.order) || 1;

  function syncConnectionFilters() {
    const fill = (id, values, label) => {
      const el = $(id), previous = el.value;
      el.replaceChildren(new Option(label, ''), ...Array.from(values, ([key, name]) => new Option(name, key)));
      el.value = values.has(previous) ? previous : '';
    };
    const groups = new Map(categories.map((cat) => [String(cat.id), String(cat.name || cat.id)]));
    for (const row of rows) {
      const key = connGroup(row);
      if (!groups.has(key)) groups.set(key, categoryOf(row).name || 'Sem categoria');
    }
    fill('#connCategory', groups, 'Todas as categorias');
    fill('#connMode', new Map(rows.map(connMode).filter(Boolean).map((mode) => [mode, modeLabel(mode)])), 'Todos os protocolos');
  }

  function connectionMatches(row, query) {
    const status = $('#connStatus').value, mode = $('#connMode').value, group = $('#connCategory').value;
    return String(row.name || '').toLowerCase().includes(query)
      && (!status || (status === 'active') === connActive(row))
      && (!mode || mode === connMode(row))
      && (!group || group === connGroup(row));
  }

  function connEndpoint(host, port) {
    // Profiles may contain credentials inside URI-formatted values. Only render hosts.
    const text = String(host ?? '').trim();
    if (!/^(?:[\w.-]+|\[[a-f\d:]+\]|[a-f\d:]+)(?::\d+)?$/i.test(text)) return '';
    const ipv6 = !text.startsWith('[') && (text.match(/:/g) || []).length > 1;
    const embeddedPort = /^\[.+\]:\d+$/.test(text) || /^[\w.-]+:\d+$/.test(text);
    const authority = ipv6 ? '[' + text + ']' : text;
    return port && !embeddedPort && /^\d+$/.test(String(port)) ? authority + ':' + port : authority;
  }

  function connectionDetails(row) {
    const mode = connMode(row);
    const srv = row.server && typeof row.server === 'object' ? row.server : {};
    const proxy = row.proxy && typeof row.proxy === 'object' && !Array.isArray(row.proxy) ? row.proxy : {};
    const addr = connEndpoint(row.lx_host || row.resolver || srv.host || row.server_host || row.host || row.servers || (typeof row.server === 'string' ? row.server : ''), row.lx_port ?? srv.port ?? row.server_port ?? row.port);
    const via = connEndpoint(proxy.host || row.proxy_host || (Array.isArray(row.proxy) ? row.proxy[0] : typeof row.proxy === 'string' ? row.proxy : ''), proxy.port ?? row.proxy_port);
    const explicit = String(proxy.protocol || row.proxy_protocol || row.network || '').toUpperCase();
    const transport = ['TCP', 'UDP', 'HTTP', 'HTTPS', 'WS', 'WSS', 'TLS', 'XHTTP', 'BHTTP', 'GRPC'].includes(explicit) ? explicit
      : mode.includes('XHTTP') ? 'XHTTP' : mode === 'SSH_BHTTP2' ? 'BHTTP v2' : mode.includes('BHTTP') ? 'BHTTP' : mode === 'SSH_HCR_FORJADO' ? (row.hcr_transport === 'tls' ? 'HCR FORJADO · TLS' : 'HCR FORJADO · plain') : mode === 'SSH_HCR_GAME' ? (row.hcr_transport === 'tls' ? 'HCR GAME · TLS' : 'HCR GAME · plain') : mode === 'SSH_HCR2' ? (row.hcr_transport === 'tls' ? 'HCR 2.0 · TLS' : 'HCR 2.0 · plain') : '';
    const details = [];
    if (addr) details.push(['Servidor', addr, 'server']);
    if (via || transport) details.push([via ? 'Proxy' : 'Transporte', [via, transport].filter(Boolean).join(' · '), 'proxy']);
    return details;
  }

  const connIcon = (kind) => {
    const paths = {
      server: '<rect x="4" y="4" width="16" height="7" rx="2"/><rect x="4" y="13" width="16" height="7" rx="2"/><path d="M8 7.5h.01M8 16.5h.01"/>',
      proxy: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4a12 12 0 0 1 0 16 12 12 0 0 1 0-16z"/>',
      phone: '<rect x="6" y="3" width="12" height="18" rx="2"/><path d="M11 17.5h2"/>',
      copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 4H6a2 2 0 0 0-2 2v10"/>',
    };
    return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[kind]}</svg>`;
  };

  function connDetailsHtml(row) {
    const fields = connectionDetails(row);
    return fields.length ? `<dl class="connection-facts">${fields.map(([name, value, icon]) =>
      `<div><i>${connIcon(icon)}</i><dt>${name}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>` : '';
  }

  function renderConfigs() {
    syncConnectionFilters();
    const visible = filtered().slice().sort((a, b) => connOrder(a) - connOrder(b));
    const peers = new Map();
    for (const row of rows.slice().sort((a, b) => connOrder(a) - connOrder(b))) {
      const key = connGroup(row);
      if (!peers.has(key)) peers.set(key, []);
      peers.get(key).push(row);
    }
    updateCount();
    const active = visible.filter(connActive).length;
    $('#connTotal').textContent = rows.length + (rows.length === 1 ? ' configuração' : ' configurações');
    $('#connActive').textContent = active + (active === 1 ? ' ativa na lista' : ' ativas na lista');
    const inactive = visible.length - active;
    $('#connInactive').textContent = inactive + (inactive === 1 ? ' desativada na lista' : ' desativadas na lista');
    $('#connCats').textContent = categories.length + (categories.length === 1 ? ' categoria' : ' categorias');
    const filters = ['#connStatus', '#connCategory', '#connMode'].filter((id) => $(id).value).length;
    $('#connFilterCount').textContent = filters || '';
    const count = visible.filter((row) => connectionSelection.has(row)).length;
    const root = $('#editor');
    root.innerHTML = `<section class="connection-list-frame" aria-label="${esc(t("Lista de configurações"))}">
      <h2>${t("Lista de configurações")} <span class="chip">${visible.length}</span></h2>
      ${!visible.length ? (rows.length
        ? emptyState('Nada encontrado', 'Ajuste a pesquisa ou os filtros.', false)
        : emptyState('Nenhuma conexão', 'Adicione a primeira configuração para entregá-la ao aplicativo.')) : `
        <div class="category-toolbar">
          <label><input type="checkbox" data-conn-select-all ${count === visible.length ? 'checked' : ''}>
            <span>${t("Selecionar tudo")} <small>${visible.length} ${visible.length === 1 ? 'item' : 'itens'}</small></span></label>
          <div class="category-bulk" ${count ? '' : 'hidden'}>
            <small>${count} ${count === 1 ? 'selecionada' : 'selecionadas'}</small>
            <button class="btn ghost" type="button" data-conn-action="activate">${t("Ativar")}</button>
            <button class="btn ghost" type="button" data-conn-action="deactivate">${t("Desativar")}</button>
          </div>
        </div>
        <div class="category-list">${visible.map((row) => {
          const idx = rows.indexOf(row), cat = categoryOf(row);
          const color = String(cat.color).trim();
          const safeColor = isCategoryHex(color) ? color : '#5b8cff';
          const name = String(row.name || 'Sem nome');
          const group = peers.get(connGroup(row)), pos = group.indexOf(row);
          return `<article class="card category-card connection-card" aria-label="${esc(name)}" data-idx="${idx}" style="--category-card:${safeColor}">
            <div class="category-card-head">
              <input type="checkbox" data-conn-select aria-label="Selecionar ${esc(name)}" ${connectionSelection.has(row) ? 'checked' : ''}>
              <div class="connection-card-id">
                <div class="category-card-name"><h3>${esc(name)}</h3>${row.id != null ? `<span class="chip">#${esc(row.id)}</span>` : ''}</div>
                <div class="connection-tags">${cat.name ? `<span class="chip connection-category">● ${esc(cat.name)}</span>` : ''}<span class="chip"><code>${esc(modeLabel(connMode(row)))}</code></span></div>
              </div>
              <button class="category-switch" role="switch" type="button" aria-label="Ativar ${esc(name)}" aria-checked="${connActive(row)}" data-conn-action="toggle"></button>
            </div>
            ${connDetailsHtml(row)}
            <div class="category-card-foot">
              <div class="category-rank" role="group" aria-label="Ordem na categoria">
                <button type="button" class="icon-btn" aria-label="Subir ${esc(name)}" data-conn-action="up" ${pos === 0 ? 'disabled' : ''}>↑</button>
                <span>${connOrder(row)}</span>
                <button type="button" class="icon-btn" aria-label="Descer ${esc(name)}" data-conn-action="down" ${pos === group.length - 1 ? 'disabled' : ''}>↓</button>
              </div>
              <div class="category-card-actions">
                <button class="icon-btn" type="button" data-edit="${idx}" title="Editar" aria-label="Editar ${esc(name)}">${ICON_EDIT}</button>
                <button class="icon-btn" type="button" data-conn-action="preview" title="Prévia" aria-label="Prévia de ${esc(name)}">${connIcon('phone')}</button>
                <button class="icon-btn" type="button" data-conn-action="duplicate" title="${esc(t("Duplicar"))}" aria-label="Duplicar ${esc(name)}">${connIcon('copy')}</button>
                <button class="icon-btn danger" type="button" data-del="${idx}" title="Excluir" aria-label="Excluir ${esc(name)}">${ICON_TRASH}</button>
              </div>
            </div>
          </article>`;
        }).join('')}</div>`}
    </section>`;
    const master = $('[data-conn-select-all]', root);
    if (master) master.indeterminate = count > 0 && count < visible.length;
  }

  function handleConnectionAction(button) {
    if (saveInFlight || !loadedRevision) return;
    const action = button.dataset.connAction;
    const row = rows[button.closest('[data-idx]')?.dataset.idx];
    if (action === 'activate' || action === 'deactivate') {
      const targets = filtered().filter((entry) => connectionSelection.has(entry));
      if (!targets.length) return;
      for (const target of targets) target.status = action === 'activate' ? 'ACTIVE' : 'INACTIVE';
    } else if (!row) return;
    else if (action === 'preview') {
      const dialog = $('#connectionPreview');
      const cat = categoryOf(row);
      dialog.innerHTML = `<form method="dialog" class="category-form">
        <div class="modal-head"><div class="modal-title"><h2 id="connectionPreviewTitle">${t("Prévia da conexão")}</h2><small>${t("Resumo sem credenciais ou conteúdo privado do túnel.")}</small></div></div>
        <div class="modal-body"><h3>${esc(row.name || 'Sem nome')}</h3>
          <p>${esc([cat.name, modeLabel(connMode(row)), connActive(row) ? 'Ativa' : 'Inativa'].filter(Boolean).join(' · '))}</p>${connDetailsHtml(row)}</div>
        <div class="modal-foot"><button class="btn primary" autofocus>${t("Fechar")}</button></div></form>`;
      fitPanelDialog(dialog);
      dialog.showModal();
      return;
    } else if (action === 'duplicate') {
      openEditor(-1, row);
      return;
    } else if (action === 'toggle') row.status = connActive(row) ? 'INACTIVE' : 'ACTIVE';
    else if (action === 'up' || action === 'down') {
      const peers = rows.filter((entry) => connGroup(entry) === connGroup(row)).sort((a, b) => connOrder(a) - connOrder(b));
      const from = peers.indexOf(row), to = from + (action === 'up' ? -1 : 1);
      if (to < 0 || to >= peers.length) return;
      [peers[from], peers[to]] = [peers[to], peers[from]];
      peers.forEach((entry, index) => { entry.sorter = index + 1; });
    } else return;
    dirty = true;
    renderConfigs();
    const idx = rows.indexOf(row);
    if (idx >= 0) $(`[data-idx="${idx}"] [data-conn-action="${action}"]`)?.focus({ preventScroll: true });
  }

  function renderGeneric() {
    const list = filtered();
    updateCount();
    if (!rows.length) {
      $('#editor').innerHTML = emptyState('Nenhum item', 'Use o botão “+ Novo” para criar o primeiro item.');
      return;
    }
    if (!list.length) {
      $('#editor').innerHTML = emptyState('Nada encontrado', 'Ajuste o filtro para ver os itens.', false);
      return;
    }

    $('#editor').innerHTML = list
      .map((row) => {
        const idx = rows.indexOf(row);
        const title = row[PRIMARY[current]] ?? row.name ?? row.label ?? `#${idx}`;
        const sub = row[SUBTITLE[current]];
        return `<article class="card gen" data-idx="${idx}">
          <div class="gen-head">
            <div class="gen-title">
              <h3>${esc(title)}</h3>
              ${sub !== undefined && sub !== '' ? `<span class="chip">${esc(fmt(sub))}</span>` : ''}
            </div>
            <div class="gen-actions">
              <button class="icon-btn danger" data-del="${idx}" type="button" title="Excluir item">${ICON_TRASH}</button>
              <button class="icon-btn" type="button" title="Expandir" aria-label="Expandir">${ICON_CHEVRON}</button>
            </div>
          </div>
          <div class="gen-body">${fieldsHtml(row)}</div>
        </article>`;
      })
      .join('');
  }

  function fieldsHtml(row) {
    const keys = Object.keys(row).filter((k) => k !== 'id');
    return `<div class="form-grid">${keys.map((k) => cellHtml(row, k)).join('')}</div>`;
  }

  const CATEGORY_COLORS = [
    ['Azul', '#5B8CFF'], ['Verde', '#14A678'], ['Roxo', '#895BDB'],
    ['Dourado', '#D99616'], ['Vermelho', '#D84C53'], ['Grafite', '#263349'],
  ];
  const DEFAULT_CATEGORY_COLOR = CATEGORY_COLORS[0][1];
  const isCategoryHex = (value) => /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value);
  const byteHex = (value) => Math.round(value).toString(16).padStart(2, '0');

  function categoryColorState(value) {
    let hex = value.slice(1);
    if (hex.length <= 4) hex = [...hex].map((n) => n + n).join('');
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const v = Math.max(r, g, b), delta = v - Math.min(r, g, b);
    const h = !delta ? 0 : v === r ? (g - b) / delta : v === g ? 2 + (b - r) / delta : 4 + (r - g) / delta;
    return {
      h: (h * 60 + 360) % 360, s: v ? delta / v : 0, v,
      a: hex.length === 8 ? parseInt(hex.slice(6), 16) : 255,
    };
  }

  function categoryColorHex({ h, s, v, a }) {
    const channel = (n) => {
      const k = (n + h / 60) % 6;
      return byteHex(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))));
    };
    return ('#' + channel(5) + channel(3) + channel(1) + (a === 255 ? '' : byteHex(a))).toUpperCase();
  }

  function categoryColorHtml(value) {
    return `<div class="category-color wide" data-category-color>
      <label class="fld"><span>${t("Cor da categoria (hexadecimal opcional)")}</span>
        <input type="text" data-category-hex value="${esc(fmt(value))}" placeholder="#RRGGBB ou #RRGGBBAA" autocomplete="off" spellcheck="false">
      </label>
      <div class="category-palette">
        <div class="category-sv" aria-hidden="true"><i></i></div>
        <label class="category-color-range"><span>${t("Matiz")}</span><input type="range" min="0" max="360" data-color-part="h" class="category-hue"></label>
        <label class="category-color-range"><span>${t("Opacidade")}</span><input type="range" min="0" max="255" data-color-part="a" class="category-alpha"></label>
        <div class="category-swatches" role="group" aria-label="Cores prontas">
          ${CATEGORY_COLORS.map(([name, color]) => `<button type="button" title="${name}" aria-label="${name}" data-color-preset="${color}" style="--swatch:${color}"></button>`).join('')}
        </div>
        <details class="category-color-fine"><summary>${t("Ajuste fino da cor")}</summary>
          <label class="category-color-range"><span>${t("Saturação")}</span><input type="range" min="0" max="100" data-color-part="s"></label>
          <label class="category-color-range"><span>${t("Brilho")}</span><input type="range" min="0" max="100" data-color-part="v"></label>
        </details>
      </div>
    </div>`;
  }

  function bindCategoryColor(root) {
    const hex = $('[data-category-hex]', root);
    const pad = $('.category-sv', root);
    let color = categoryColorState(isCategoryHex(hex.value.trim()) ? hex.value.trim() : DEFAULT_CATEGORY_COLOR);
    let updating = false;
    const ranges = $$('[data-color-part]', root);
    function paint() {
      const opaque = categoryColorHex({ ...color, a: 255 });
      const currentHex = categoryColorHex(color);
      root.style.setProperty('--category-hue', `hsl(${color.h} 100% 50%)`);
      root.style.setProperty('--category-opaque', opaque);
      root.style.setProperty('--category-current', currentHex);
      root.style.setProperty('--category-s', (color.s * 100) + '%');
      root.style.setProperty('--category-y', ((1 - color.v) * 100) + '%');
      for (const range of ranges) {
        const key = range.dataset.colorPart;
        range.value = String(Math.round(color[key] * (key === 's' || key === 'v' ? 100 : 1)));
      }
      for (const button of $$('[data-color-preset]', root)) {
        button.setAttribute('aria-pressed', String(button.dataset.colorPreset === currentHex));
      }
    }
    function apply() {
      updating = true;
      hex.value = categoryColorHex(color);
      hex.dispatchEvent(new Event('input', { bubbles: true }));
      updating = false;
      paint();
    }
    hex.addEventListener('input', () => {
      const value = hex.value.trim();
      if (!updating && isCategoryHex(value)) {
        color = categoryColorState(value);
        paint();
      }
    });
    for (const range of ranges) range.addEventListener('input', () => {
      const key = range.dataset.colorPart;
      color[key] = Number(range.value) / (key === 's' || key === 'v' ? 100 : 1);
      apply();
    });
    root.addEventListener('click', (event) => {
      const button = event.target.closest('[data-color-preset]');
      if (button) {
        color = categoryColorState(button.dataset.colorPreset);
        apply();
      }
    });
    function place(event) {
      const rect = pad.getBoundingClientRect();
      const clamp = (n) => Math.max(0, Math.min(1, n));
      color.s = clamp((event.clientX - rect.left) / rect.width);
      color.v = 1 - clamp((event.clientY - rect.top) / rect.height);
      apply();
    }
    pad.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0) return;
      pad.setPointerCapture(event.pointerId);
      place(event);
    });
    pad.addEventListener('pointermove', (event) => {
      if (pad.hasPointerCapture(event.pointerId)) place(event);
    });
    paint();
  }

  const categorySelection = new Set();
  let categoryBusy = false;
  const categoryOrder = (row) => {
    const order = Number(row.sorter ?? row.order);
    return Number.isSafeInteger(order) && order >= 1 ? order : Number.MAX_SAFE_INTEGER;
  };
  const categoryActive = (row) => (row.status || 'ACTIVE') === 'ACTIVE';
  const orderedCategories = (list) => [...list].sort((a, b) => categoryOrder(a) - categoryOrder(b));
  const categoryIdx = (row) => rows.indexOf(row);

  function renderCategories() {
    updateCount();
    const ordered = orderedCategories(rows);
    const matching = new Set(filtered());
    const visible = ordered.filter((row) => matching.has(row));
    const root = $('#editor');
    const active = rows.filter(categoryActive).length;
    const inactive = rows.length - active;
    $('#categoryTotal').textContent = rows.length + (rows.length === 1 ? ' categoria' : ' categorias');
    $('#categoryActive').textContent = active + (active === 1 ? ' ativa' : ' ativas');
    $('#categoryInactive').textContent = inactive + (inactive === 1 ? ' desativada' : ' desativadas');
    const frame = '<section class="connection-list-frame" aria-label="Lista de categorias"><h2>Lista de categorias <span class="chip">' + visible.length + '</span></h2>';
    if (!visible.length) {
      root.innerHTML = frame + (rows.length
        ? emptyState('Nada encontrado', 'Ajuste a busca ou selecione outro status.', false)
        : emptyState('Nenhuma categoria', 'Use “Nova categoria” para adicionar a primeira.')) + '</section>';
      return;
    }
    const count = visible.filter((row) => categorySelection.has(row)).length;
    const checked = count === visible.length;
    const disabled = categoryBusy || !loadedRevision ? 'disabled' : '';
    const orders = new Map(ordered.map((row, index) => [row, index]));
    const moveDisabled = matching.size !== rows.length;
    const title = moveDisabled ? 'Limpe o filtro para alterar a ordem' : 'Alterar ordem';
    root.innerHTML = frame + `<div class="category-toolbar">
      <label><input type="checkbox" data-category-select-all ${checked ? 'checked' : ''} ${disabled}>
        <span>${t("Selecionar tudo")} <small>${visible.length} ${visible.length === 1 ? 'item' : 'itens'}</small></span></label>
      <div class="category-bulk" ${count ? '' : 'hidden'}>
        <small>${count} ${count === 1 ? 'selecionada' : 'selecionadas'}</small>
        <button class="btn ghost" type="button" data-category-action="activate" ${disabled}>${t("Ativar")}</button>
        <button class="btn ghost" type="button" data-category-action="deactivate" ${disabled}>${t("Desativar")}</button>
      </div>
    </div><div class="category-list">${visible.map((row) => {
      const idx = categoryIdx(row), index = orders.get(row), position = categoryOrder(row);
      const active = categoryActive(row);
      const color = String(row.color ?? '').trim();
      const valid = isCategoryHex(color);
      const name = String(row.name || 'Sem nome');
      return `<article class="card category-card" data-category-index="${idx}" aria-label="${esc(name)}" style="--category-card:${valid ? color : 'var(--line)'}">
        <div class="category-card-head">
          <input type="checkbox" data-category-select aria-label="Selecionar ${esc(name)}" ${categorySelection.has(row) ? 'checked' : ''} ${disabled}>
          <div class="category-card-name"><h3>${esc(name)}</h3>${row.id != null ? `<span class="chip">#${esc(row.id)}</span>` : ''}</div>
          <button class="category-switch" role="switch" type="button" aria-label="Ativar ${esc(name)}" aria-checked="${active}" title="${active ? 'Ativa' : 'Inativa'}" data-category-action="toggle" ${disabled}></button>
        </div>
        <div class="category-preview"><span class="category-color-chip" aria-hidden="true"></span><code>${esc(color || 'Sem cor definida')}</code></div>
        <div class="category-card-foot">
          <div class="category-rank" role="group" aria-label="${esc(t("Ordem"))}" title="${title}">
            <button type="button" class="icon-btn" aria-label="Subir ${esc(name)}" data-category-action="up" ${moveDisabled || index === 0 ? 'disabled' : disabled}>↑</button>
            <span>${position === Number.MAX_SAFE_INTEGER ? index + 1 : position}</span>
            <button type="button" class="icon-btn" aria-label="Descer ${esc(name)}" data-category-action="down" ${moveDisabled || index === ordered.length - 1 ? 'disabled' : disabled}>↓</button>
          </div>
          <div class="category-card-actions">
            <button class="icon-btn" type="button" data-category-action="edit" title="${esc(t("Editar"))}" aria-label="Editar ${esc(name)}" ${disabled}>${ICON_EDIT}</button>
            <button class="icon-btn danger" type="button" data-category-action="remove" title="${esc(t("Excluir"))}" aria-label="Excluir ${esc(name)}" ${disabled}>${ICON_TRASH}</button>
          </div>
        </div>
      </article>`;
    }).join('')}</div></section>`;
    $('[data-category-select-all]', root).indeterminate = count > 0 && !checked;
  }

  async function persistCategories(next, message, { form, force = false, clearFilter = false } = {}) {
    if (current !== 'categories' || categoryBusy || !loadedRevision) return false;
    const revision = loadedRevision, view = buildWatchToken;
    const dialog = $('#categoryDialog');
    categoryBusy = true;
    if (form) {
      form.setAttribute('aria-busy', 'true');
      for (const control of form.elements) control.disabled = true;
    } else renderCategories();
    let success = false;
    try {
      const result = await api('/api/categories', {
        method: 'PUT', headers: revisionHeaders(revision),
        body: JSON.stringify({ data: next, ...(force ? { force: true } : {}) }),
      });
      if (current !== 'categories' || view !== buildWatchToken) return false;
      loadedRevision = result.revision;
      rows = next;
      categories = deepClone(rows);
      categorySelection.clear();
      if (clearFilter) {
        $('#search').value = '';
        const filter = $('#categoryStatus');
        if (filter.value && (filter.value === 'active') !== categoryActive(next[next.length - 1])) filter.value = '';
      }
      success = true;
      if (form) dialog.close();
      toast(message, 'ok');
      return true;
    } catch (error) {
      if (current !== 'categories' || view !== buildWatchToken) return false;
      const message = error.status === 412
        ? 'Outra sessão alterou as categorias. Recarregue a lista antes de tentar novamente.'
        : 'Não foi possível salvar: ' + error.message;
      if (form) {
        const notice = $('.form-error', form);
        notice.textContent = message;
        notice.classList.remove('hidden');
        notice.focus();
      } else toast(message, 'err');
      return false;
    } finally {
      categoryBusy = false;
      if (form) {
        form.removeAttribute('aria-busy');
        for (const control of form.elements) control.disabled = false;
      }
      if (current === 'categories' && view === buildWatchToken && (!form || success)) renderCategories();
    }
  }

  function fitPanelDialog(dialog) {
    const view = window.visualViewport;
    if (!view || view.width <= 0 || view.height <= 0) return;
    dialog.style.setProperty('--dialog-view-width', view.width + 'px');
    dialog.style.setProperty('--dialog-view-height', view.height + 'px');
    dialog.style.setProperty('--dialog-center-x', (view.offsetLeft + view.width / 2) + 'px');
    dialog.style.setProperty('--dialog-center-y', (view.offsetTop + view.height / 2) + 'px');
  }

  function openCategoryDialog(row) {
    if (categoryBusy || !loadedRevision) return;
    const dialog = $('#categoryDialog');
    const isNew = !row;
    const title = isNew ? 'Nova categoria' : 'Editar categoria';
    const maxOrder = rows.reduce((highest, entry) => {
      const order = categoryOrder(entry);
      return order === Number.MAX_SAFE_INTEGER ? highest : Math.max(highest, order);
    }, 0);
    const nextOrder = Math.min(Number.MAX_SAFE_INTEGER - 1, maxOrder + 1);
    const order = isNew ? nextOrder : categoryOrder(row) === Number.MAX_SAFE_INTEGER ? 1 : categoryOrder(row);
    const color = isNew ? DEFAULT_CATEGORY_COLOR : row.color;
    const opener = document.activeElement;
    dialog.innerHTML = `<form class="category-form">
      <div class="modal-head">
        <div class="modal-title"><h2 id="categoryDialogTitle" tabindex="-1" autofocus>${title}</h2>
          <small>${t("Defina nome, ordem, status e cor.")}</small></div>
        <button class="icon-btn" type="button" data-category-close aria-label="${esc(t("Fechar"))}">✕</button>
      </div>
      <div class="modal-body">
        <div class="category-form-grid">
          <label class="fld"><span>${t("Nome")}</span><input name="name" type="text" required placeholder="Ex.: Premium" value="${esc(row?.name ?? '')}"></label>
          <label class="fld"><span>${t("Ordem")}</span><input name="order" type="number" required min="1" max="9007199254740990" step="1" value="${order}"></label>
          <label class="fld wide"><span>${t("Status")}</span><select name="status">
            <option value="ACTIVE" ${isNew || categoryActive(row) ? 'selected' : ''}>${t("Ativo")}</option>
            <option value="INACTIVE" ${!isNew && !categoryActive(row) ? 'selected' : ''}>${t("Inativo")}</option>
          </select></label>
          ${categoryColorHtml(color)}
        </div>
      </div>
      <p class="form-error category-error hidden" role="alert" tabindex="-1"></p>
      <div class="modal-foot">
        <button class="btn ghost" type="button" data-category-close>${t("Cancelar")}</button>
        <button class="btn primary" type="submit">${isNew ? 'Criar categoria' : 'Salvar categoria'}</button>
      </div>
    </form>`;
    const form = $('form', dialog);
    const name = form.elements.namedItem('name');
    const hex = $('[data-category-hex]', form);
    bindCategoryColor($('[data-category-color]', form));
    const originalColor = hex.value;
    function validateColor() {
      const value = hex.value.trim();
      const invalid = value && !isCategoryHex(value) && hex.value !== originalColor;
      hex.setCustomValidity(invalid ? 'Use uma cor como #5B8CFF ou #5B8CFFCC.' : '');
      if (invalid) hex.setAttribute('aria-invalid', 'true');
      else hex.removeAttribute('aria-invalid');
    }
    hex.addEventListener('input', validateColor);
    name.addEventListener('input', () => name.setCustomValidity(''));
    for (const button of $$('[data-category-close]', dialog)) {
      button.addEventListener('click', () => { if (!categoryBusy) dialog.close(); });
    }
    dialog.oncancel = (event) => { if (categoryBusy) event.preventDefault(); };
    dialog.onclose = () => {
      document.body.classList.remove('category-dialog-open');
      // A successful write re-renders the list; use its stable toolbar as fallback.
      if (opener?.isConnected) opener.focus();
      else if (current === 'categories') $('#add').focus();
    };
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      name.setCustomValidity(name.value.trim() ? '' : 'Informe o nome da categoria.');
      validateColor();
      if (!form.reportValidity()) return;
      const category = {
        ...(row || { id: nextCategoryId() }),
        name: name.value.trim(),
        color: hex.value === originalColor && !isNew ? row.color : hex.value.trim(),
        sorter: Number(form.elements.namedItem('order').value),
        status: form.elements.namedItem('status').value,
      };
      const next = isNew ? [...rows, category] : rows.map((entry) => entry === row ? category : entry);
      persistCategories(next, isNew ? 'Categoria criada.' : 'Categoria atualizada.', { form, clearFilter: isNew });
    });
    document.body.classList.add('category-dialog-open');
    fitPanelDialog(dialog);
    dialog.showModal();
  }

  function handleCategoryAction(button) {
    if (categoryBusy || !loadedRevision) return;
    const action = button.dataset.categoryAction;
    const row = rows[button.closest('[data-category-index]')?.dataset.categoryIndex];
    if (action === 'activate' || action === 'deactivate') {
      const status = action === 'activate' ? 'ACTIVE' : 'INACTIVE';
      const selected = new Set(filtered().filter((entry) => categorySelection.has(entry)));
      if (selected.size) persistCategories(rows.map((entry) => selected.has(entry) ? { ...entry, status } : entry), 'Status das categorias atualizado.');
    } else if (!row) return;
    else if (action === 'edit') openCategoryDialog(row);
    else if (action === 'toggle') {
      const status = categoryActive(row) ? 'INACTIVE' : 'ACTIVE';
      persistCategories(rows.map((entry) => entry === row ? { ...entry, status } : entry), 'Status da categoria atualizado.');
    } else if (action === 'remove') {
      const next = rows.filter((entry) => entry !== row);
      if (confirm(`Excluir a categoria “${row.name || 'Sem nome'}”?`)) {
        persistCategories(next, 'Categoria excluída.', { force: next.length === 0 });
      }
    } else if (action === 'up' || action === 'down') {
      if (filtered().length !== rows.length) return;
      const ordered = orderedCategories(rows), from = ordered.indexOf(row);
      const to = from + (action === 'up' ? -1 : 1);
      if (to < 0 || to >= ordered.length) return;
      [ordered[from], ordered[to]] = [ordered[to], ordered[from]];
      persistCategories(ordered.map((entry, index) => ({ ...entry, sorter: index + 1 })), 'Ordem das categorias atualizada.');
    }
  }

  function cellHtml(row, key) {
    const value = row[key];
    const kind = Array.isArray(value) ? 'json' : value === null ? 'json' : typeof value;
    const wide = kind === 'json' || kind === 'object' ||
      (typeof value === 'string' && (value.includes('\n') || value.length > 70)) ||
      ['text', 'description', 'value', 'label'].includes(key);

    if (kind === 'boolean') {
      return `<label class="fld chk"><input type="checkbox" data-key="${esc(key)}" data-kind="bool" ${value ? 'checked' : ''}><span>${esc(key)}</span></label>`;
    }
    if (kind === 'json' || kind === 'object') {
      const text = value === undefined ? '' : JSON.stringify(value, null, 2);
      return `<label class="fld wide"><span>${esc(key)}</span><textarea data-key="${esc(key)}" data-kind="json" rows="${kind === 'object' ? 5 : 3}">${esc(text)}</textarea></label>`;
    }
    if (typeof value === 'string' && (value.includes('\n') || ['text', 'description'].includes(key) || value.length > 90)) {
      return `<label class="fld wide"><span>${esc(key)}</span><textarea data-key="${esc(key)}" data-kind="string" rows="3">${esc(value)}</textarea></label>`;
    }
    return `<label class="fld ${wide ? 'wide' : ''}"><span>${esc(key)}</span>
      <input type="${kind === 'number' ? 'number' : 'text'}" data-key="${esc(key)}" data-kind="${esc(kind)}" value="${esc(fmt(value))}">
    </label>`;
  }

  async function save() {
    if (saveInFlight || current === 'categories' || current === 'home' || current === 'logs' || current === 'build') return false;
    const invalidJson = $$('#editor [data-kind="json"]').find((el) => el.dataset.invalid === '1');
    if (invalidJson) {
      invalidJson.focus();
      toast(`JSON inválido no campo "${invalidJson.dataset.key || 'JSON'}". Corrija antes de salvar.`, 'err');
      return false;
    }
    const loadToken = buildWatchToken;
    const sourceTheme = editingThemeId;
    const sentRows = JSON.stringify(rows);
    const sameView = () => loadToken === buildWatchToken && sourceTheme === editingThemeId;
    saveInFlight = true;
    try {
      if (current === 'app_configs' && editingThemeId) {
        const saved = await api(`/api/app-themes/${encodeURIComponent(editingThemeId)}`, {
          method: 'PUT',
          headers: revisionHeaders(loadedRevision),
          body: JSON.stringify({ appConfigs: rows }),
        });
        if (!sameView()) return false;
        loadedRevision = saved.revision;
        dirty = JSON.stringify(rows) !== sentRows;
        try {
          const list = await api('/api/app-themes');
          if (!sameView()) return false;
          appThemes = list.themes || [];
          themeListRevision = list.revision;
          activeThemeId = list.activeId || null;
        } catch (_) {}
        render();
        if (dirty) {
          toast('A versão enviada foi salva. As alterações feitas durante o envio continuam pendentes.', 'ok');
          return false;
        }
        toast(editingThemeId === activeThemeId ? 'Tema ativo salvo; o APK o receberá na próxima atualização.' : 'Tema salvo. Ative-o na galeria quando quiser entregá-lo ao APK.', 'ok');
        return true;
      }
      const body = { data: rows };
      if (!rows.length) {
        if (!confirm(t('Você removeu todos os itens. Confirma apagar tudo?'))) return false;
        body.force = true;
      }
      const r = await api(`/api/${current}`, {
        method: 'PUT',
        headers: revisionHeaders(loadedRevision),
        body: JSON.stringify(body),
      });
      if (!sameView()) return false;
      loadedRevision = r.revision;
      dirty = JSON.stringify(rows) !== sentRows;
      if (current === 'cdns') {
        cdns = deepClone(rows);
      } else if (current === 'configs') {
        try {
          const next = await api('/api/categories');
          if (!sameView()) return false;
          categories = next.data || [];
        } catch (_) {}
      }
      if (!sameView()) return false;
      dirty = JSON.stringify(rows) !== sentRows;
      render();
      if (dirty) {
        toast('A versão enviada foi salva. As alterações feitas durante o envio continuam pendentes.', 'ok');
        return false;
      }
      toast(`Salvo no servidor: ${r.count} itens. O app recebe na próxima atualização.`, 'ok');
      return true;
    } catch (e) {
      if (!sameView()) return false;
      if (e.status === 412) {
        alert('Outra aba ou sessão salvou uma versão mais recente. Suas alterações continuam abertas nesta aba, mas não foram gravadas. Revise os dados antes de atualizar.');
      } else {
        toast('Erro ao salvar: ' + e.message, 'err');
      }
      return false;
    } finally { saveInFlight = false; }
  }

  async function add() {
    if (current === 'configs') {
      openEditor(-1);
      return;
    }
    if (current === 'app_configs' && !editingThemeId) {
      await createAppTheme();
      return;
    }
    if (current === 'categories') return openCategoryDialog();
    if (current === 'cdns') {
      rows.push({ id: randomId(), name: 'Novo endpoint', value: '' });
    } else if (current === 'app_configs') {
      rows.push({ name: 'NOVO_ITEM', type: 'STRING', value: '' });
    } else if (current === 'texts') {
      rows.push({ label: 'NOVO_TEXTO', text: '' });
    }
    dirty = true;
    render();
    const card = $(`.card.gen[data-idx="${rows.length - 1}"]`);
    if (card) card.classList.add('open');
  }

  function randomId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID().replace(/-/g, '');
    return String(Date.now());
  }

  function nextCategoryId() {
    const used = new Set(rows.map((row) => String(row.id)));
    let id = Math.floor(Date.now() % 900000000) + 100000000;
    while (used.has(String(id))) id++;
    return id;
  }

  function nextConnectionId() {
    const used = new Set(rows.map((r) => String(r.id)));
    let id;
    do { id = Math.floor(Math.random() * 900000000) + 100000000; } while (used.has(String(id)));
    return id;
  }

  function deleteRow(idx) {
    const row = rows[idx];
    const label = row ? (row.name || row.label || row.value || `#${idx}`) : `#${idx}`;
    if (!confirm(`Excluir "${label}"?`)) return;
    rows.splice(idx, 1);
    dirty = true;
    render();
  }

  function fieldValue(c, f) {
    const vazio = (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
    for (const p of (f.paths || (f.path ? [f.path] : []))) {
      const v = getPath(c, p);
      if (!vazio(v)) return v;
    }
    for (const k of (f.keys || [f.k])) {
      const v = c[k];
      if (!vazio(v)) return v;
    }
    return '';
  }

  function profilePng(value){
    if(typeof value!=='string'||value.length>2048)return '';
    try{
      const url=new URL(value.trim());
      if(url.protocol!=='https:'||url.username||url.password||!/[.]png$/i.test(url.pathname))return '';
      url.hash='';
      return url.href;
    }catch{return '';}
  }
  function bindIconPreview(){
    const input=$('#f_icon');
    if(!input)return;
    const preview=$('#lxIconPreview'),message=$('#lxIconStatus');
    let timer;
    function update(){
      clearTimeout(timer);
      preview.replaceChildren();
      const src=profilePng(input.value);
      message.textContent=!input.value.trim()?'Sem imagem. O app usará o ícone do tema.':
        !src?'Use um endereço HTTPS direto com final .png.':'Carregando prévia…';
      if(!src)return;
      timer=setTimeout(()=>{
        if(!input.isConnected)return;
        const img=new Image();
        img.alt='Prévia do ícone';img.referrerPolicy='no-referrer';
        img.style.cssText='display:block;width:48px;height:48px;object-fit:contain;border-radius:10px';
        const fail=()=>{
          if(img.parentNode!==preview)return;
          img.remove();message.textContent='Imagem indisponível. O app usará o ícone do tema.';
        };
        img.onload=()=>{
          if(img.parentNode!==preview)return;
          if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth>2048||img.naturalHeight>2048)return fail();
          message.textContent='Prévia do servidor · '+img.naturalWidth+' × '+img.naturalHeight+' px';
        };
        img.onerror=fail;
        preview.append(img);img.src=src;
      },350);
    }
    input.addEventListener('input',update);update();
  }

  function fieldHtml(c, f) {
    const v = fieldValue(c, f);
    const id = `f_${f.k}`;
    if(f.k==='icon')return `<div class="fld wide">
      <label for="f_icon">${esc(f.l)}</label>
      <input type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" id="f_icon" data-k="icon" value="${esc(v??'')}" placeholder="https://exemplo.com/br.png" aria-describedby="lxIconHelp lxIconStatus">
      <small id="lxIconHelp">${t("Use um PNG público via HTTPS. Recomendado 128 × 128 px, máximo 2048 × 2048 px. A imagem será carregada pelo celular.")}</small>
      <div style="display:flex;gap:10px;align-items:center"><span id="lxIconPreview"></span><small role="status" id="lxIconStatus"></small></div>
    </div>`;
    let ft = f.t;
    if (ft === 'auto') {
      ft = typeof v === 'boolean' ? 'bool'
        : typeof v === 'number' ? 'number'
        : Array.isArray(v) ? 'json'
        : (v && typeof v === 'object') ? 'json'
        : 'text';
    }

    if (ft === 'bool') {
      return `<label class="fld chk"><input type="checkbox" id="${id}" data-k="${f.k}" ${v ? 'checked' : ''}><span>${esc(f.l)}</span></label>`;
    }

    if (ft === 'category') {
      const catObj = c && typeof c.category === 'object' ? c.category : null;
      const nomeAtual = catObj ? (catObj.name || '') : (typeof c.category === 'string' ? c.category : '');
      let catId = c && c.category_id ? c.category_id : (catObj && catObj.id);
      if (!catId && nomeAtual) {
        const byName = categories.find((cat) => cat.name === nomeAtual);
        if (byName) catId = byName.id;
      }
      const atual = String(catId ?? '');
      const opts = categories
        .map((cat) => `<option value="${esc(cat.id)}" ${String(cat.id) === String(atual) ? 'selected' : ''}>${esc(cat.name || ('#' + cat.id))}</option>`)
        .join('');
      const extra = atual && !categories.some((cat) => String(cat.id) === atual)
        ? `<option value="${esc(atual)}" selected>${esc(nomeAtual || ('#' + atual))}</option>` : '';
      return `<label class="fld">
        <span>${esc(f.l)}</span>
        <select id="${id}" data-k="${f.k}" data-cat="1">
          <option value="">— sem categoria —</option>
          ${extra}
          ${opts}
          <option value="__new__">＋ nova categoria…</option>
        </select>
        <input type="text" id="${id}_new" class="hidden" placeholder="nome da nova categoria">
      </label>`;
    }

    if (ft === 'select') {
      const opts = (f.opts || []).map((o,i) => `<option value="${esc(o)}" ${String(v) === String(o) ? 'selected' : ''}>${esc(f.labels?.[i]??o)}</option>`).join('');
      const extra = v && !(f.opts || []).map(String).includes(String(v))
        ? `<option value="${esc(v)}" selected>${esc(v)}</option>` : '';
      return `<label class="fld"><span>${esc(f.l)}</span><select id="${id}" data-k="${f.k}">${extra}${opts}</select></label>`;
    }

    if (ft === 'textarea') {
      return `<label class="fld wide"><span>${esc(f.l)}</span><textarea id="${id}" data-k="${f.k}" rows="3" placeholder="${esc(f.h || '')}">${esc(v ?? '')}</textarea></label>`;
    }

    if (ft === 'dns') {
      const d = Array.isArray(v) ? v.join('\n') : (v || '');
      return `<label class="fld wide"><span>${esc(f.l)}</span><textarea id="${id}" data-k="${f.k}" data-dns="1" rows="2" placeholder="${esc(f.h || '')}">${esc(d)}</textarea></label>`;
    }

    if (ft === 'password') {
      return `<label class="fld"><span>${esc(f.l)}</span>
        <div class="input-wrap">
          <input type="password" id="${id}" data-k="${f.k}" value="${esc(v ?? '')}" placeholder="${esc(f.h || '')}" autocomplete="new-password">
          <button class="reveal" type="button" data-reveal title="Mostrar/ocultar">${ICON_EYE}</button>
        </div>
      </label>`;
    }

    if (ft === 'json') {
      const text = v === undefined || v === null || v === '' ? '' : JSON.stringify(v, null, 2);
      return `<label class="fld wide"><span>${esc(f.l)}</span><textarea id="${id}" data-k="${f.k}" data-json="1" rows="4" placeholder="${esc(f.h || '')}">${esc(text)}</textarea></label>`;
    }

    if (ft === 'cdn') {
      const selected = Array.isArray(v) ? v.map(String) : (v ? [String(v)] : []);
      const selectedNorm = new Set(selected.map(normalizeEndpoint));
      const known = new Set(cdns.map(endpointValue).filter(Boolean));
      const extras = selected.filter((item) => !known.has(normalizeEndpoint(item)));
      const opts = cdns.map((entry) => {
        const val = endpointValue(entry);
        const checked = selectedNorm.has(val) ? 'checked' : '';
        return `<label class="cdn-opt">
          <input type="checkbox" data-cdn-val="${esc(val)}" ${checked}>
          <span class="cdn-text"><strong>${esc(entry.name || 'Endpoint')}</strong><code>${esc(entry.value || '')}</code></span>
        </label>`;
      }).join('');
      return `<div class="fld wide" id="${id}" data-k="${f.k}" data-cdn="1">
        <div class="fld-head">
          <span>${esc(f.l)}</span>
          <div class="mini-actions">
            <button class="mini-btn" type="button" data-cdn-all>${t("Selecionar todos")}</button>
            <button class="mini-btn" type="button" data-cdn-none>${t("Limpar")}</button>
          </div>
        </div>
        <div class="cdn-box">
          ${opts ? `<div class="cdn-options">${opts}</div>` : '<p class="muted">Nenhum endpoint cadastrado. Cadastre na aba Endpoints ou digite abaixo.</p>'}
          <label class="cdn-extra">
            <span>${t("Outros endpoints (um por linha, host:porta)")}</span>
            <textarea data-cdn-extra rows="2" placeholder="exemplo.com:443">${esc(extras.join('\n'))}</textarea>
          </label>
        </div>
      </div>`;
    }

    return `<label class="fld"><span>${esc(f.l)}</span><input type="${ft === 'number' ? 'number' : 'text'}" id="${id}" data-k="${f.k}" value="${esc(v ?? '')}" placeholder="${esc(f.h || '')}"></label>`;
  }

  function openEditor(idx, copy) {
    if (saveInFlight || !loadedRevision) return;
    editorOpener = document.activeElement;
    editIdx = idx;
    editorIsNew = idx < 0;
    if (copy) {
      editorDraft = deepClone(copy);
      delete editorDraft.id;
      editorDraft.name = (copy.name || 'Conexão') + ' (cópia)';
    } else if (idx < 0) {
      const mode = schema ? schema.defaultMode : 'SSH_PROXY';
      editorDraft = { mode, type: mode };
      const cat = categories[0];
      if (cat) {
        editorDraft.category = { id: cat.id, name: cat.name, color: cat.color, sorter: cat.sorter };
        editorDraft.category_id = cat.id;
      }
    } else {
      editorDraft = deepClone(rows[idx]);
    }
    renderEditor();
  }

  function renderEditor() {
    const c = editorDraft;
    const mode = c.mode || c.type || (schema ? schema.defaultMode : 'SSH_PROXY');
    const def = (schema && schema.modes && schema.modes[mode]) || null;
    const groups = def ? def.groups : [['Campos', []]];

    const seen = new Set();
    const body = groups
      .map(([label, fields]) => {
        const visible = fields.filter((f) => {
          if (seen.has(f.k)) return false;
          seen.add(f.k);
          return true;
        });
        if (!visible.length) return '';
        if(label==='MasterDNS avançado')return `<details class="fld wide"><summary>${t("MasterDNS avançado")}</summary><p>${t("O motor testa o MTU automaticamente. Deixe os limites vazios para manter os padrões.")}</p><div class="form-grid">${visible.map(f=>fieldHtml(c,f)).join('')}</div></details>`;
        return `<fieldset>
          <legend>${esc(label)}</legend>
          <div class="form-grid">${visible.map((f) => fieldHtml(c, f)).join('')}</div>
        </fieldset>`;
      })
      .join('');

    const modeEntries = Object.entries((schema && schema.modes) || {});
    if (!modeEntries.some(([k]) => k === mode)) modeEntries.unshift([mode, { label: mode }]);
    const modeLabel = (def && def.label) || mode;
    const modes = modeEntries.map(([k, m]) => `<button type="button" class="mode-option"
      role="option" aria-selected="${k === mode}" tabindex="-1" data-mode="${esc(k)}">
      <span class="mode-check" aria-hidden="true">✓</span><span>${esc(m.label || k)}</span>
    </button>`).join('');

    $('#modal').innerHTML = `
    <section class="modal-box connection-dialog" role="dialog" aria-modal="true" aria-labelledby="connectionTitle">
      <div class="modal-head">
        <div class="modal-title">
          <h2 id="connectionTitle">${t("Configuração")}</h2>
          <small>${editorIsNew ? 'Cadastre uma nova conexão.' : 'Edite os dados desta conexão.'}</small>
        </div>
        <button class="icon-btn" id="mClose" type="button" aria-label="${esc(t("Fechar"))}">✕</button>
      </div>
      <div class="modal-body">
        <div class="mode-picker">
          <span class="mode-label" id="modeLabel">${t("Modo de conexão")}</span>
          <button class="mode-trigger" id="fMode" type="button" aria-haspopup="listbox"
            aria-expanded="false" aria-controls="modeOptions" aria-labelledby="modeLabel modeCurrent">
            <span id="modeCurrent">${esc(modeLabel)}</span><span class="mode-arrow" aria-hidden="true"></span>
          </button>
          <div class="mode-options hidden" id="modeOptions" role="listbox" aria-labelledby="modeLabel">${modes}</div>
          ${def && def.hint ? `<p class="mode-hint">${esc(def.hint)}</p>` : ''}
        </div>
        ${body || '<p class="muted">Nenhum campo disponível para este modo.</p>'}
      </div>
      <div class="modal-foot">
        <button class="btn ghost" id="mCancel" type="button">${t("Fechar")}</button>
        <button class="btn ghost" id="mDraft" type="button">Rascunho</button>
        <button class="btn primary" id="mSave" type="button">${t("Salvar")}</button>
      </div>
    </section>`;
    $('#modal').classList.remove('hidden');
    document.body.classList.add('connection-editor-open');
    const sourceHost=$('#modal input[data-k="server_host"],#modal input[data-k="lx_host"]');
    if(sourceHost&&vpsEntries.length){
      const label=document.createElement('label');
      label.className='mode-label';
      label.textContent='Usar endereço de VPS cadastrada';
      const picker=document.createElement('select');
      picker.id='vpsAddress';
      picker.style.cssText='width:100%;margin:6px 0 12px;padding:10px;border-radius:8px';
      picker.add(new Option('Manter endereço manual',''));
      vpsEntries.forEach(v=>picker.add(new Option(v.name+' • '+v.host,v.host)));
      picker.onchange=()=>{
        if(!picker.value)return;
        sourceHost.value=picker.value;
        sourceHost.dispatchEvent(new Event('input',{bubbles:true}));
        sourceHost.dispatchEvent(new Event('change',{bubbles:true}));
        picker.value='';
        toast('Endereço copiado. Confira a porta e a chave do protocolo.');
      };
      label.appendChild(picker);$('#modal .mode-picker').after(label);
    }

    $('#mClose').addEventListener('click', closeEditor);
    $('#mCancel').addEventListener('click', closeEditor);
    $('#mDraft').onclick=()=>saveEditor(true);
    $('#mSave').onclick=()=>saveEditor(false);
    bindModePicker(mode);
    bindIconPreview();
    $('#fMode').focus({ preventScroll: true });

    $$('#modal select[data-cat]').forEach((sel) => {
      const input = sel.parentElement.querySelector('input[type=text]');
      const toggle = () => {
        if (input) input.classList.toggle('hidden', sel.value !== '__new__');
      };
      sel.addEventListener('change', toggle);
      toggle();
    });

    $$('#modal [data-reveal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = btn.parentElement.querySelector('input');
        if (!input) return;
        input.type = input.type === 'password' ? 'text' : 'password';
      });
    });

    $$('#modal [data-cdn-all]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const box = btn.closest('[data-cdn]');
        if (box) $$('input[type=checkbox][data-cdn-val]', box).forEach((cb) => { cb.checked = true; });
      });
    });
    $$('#modal [data-cdn-none]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const box = btn.closest('[data-cdn]');
        if (box) $$('input[type=checkbox][data-cdn-val]', box).forEach((cb) => { cb.checked = false; });
      });
    });
  }

  function bindModePicker(mode) {
    const dialog = $('.connection-dialog');
    const picker = $('.mode-picker', dialog);
    const trigger = $('#fMode', picker);
    const list = $('#modeOptions', picker);
    const options = $$('.mode-option', list);
    const isOpen = () => trigger.getAttribute('aria-expanded') === 'true';
    const closeList = (restoreFocus = false) => {
      trigger.setAttribute('aria-expanded', 'false');
      list.classList.add('hidden');
      if (restoreFocus) trigger.focus({ preventScroll: true });
    };
    const focusOption = (idx) => {
      if (!options.length) return;
      const option = options[Math.max(0, Math.min(idx, options.length - 1))];
      option.focus({ preventScroll: true });
      if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
      else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) {
        list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
      }
    };
    const openList = () => {
      list.classList.remove('hidden');
      trigger.setAttribute('aria-expanded', 'true');
      focusOption(options.findIndex((option) => option.dataset.mode === mode));
    };
    trigger.addEventListener('click', () => {
      if (isOpen()) closeList(true);
      else openList();
    });
    trigger.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return;
      ev.preventDefault();
      openList();
    });
    list.addEventListener('keydown', (ev) => {
      const pos = options.indexOf(document.activeElement);
      const next = { ArrowDown: pos + 1, ArrowUp: pos - 1, Home: 0, End: options.length - 1 };
      if (Object.hasOwn(next, ev.key)) {
        ev.preventDefault();
        focusOption(next[ev.key]);
      }
    });
    list.addEventListener('click', (ev) => {
      const option = ev.target.closest('.mode-option');
      if (!option) return;
      const next = option.dataset.mode;
      if (next === mode) { closeList(true); return; }
      collectForm(editorDraft, true);
      editorDraft.mode = next;
      editorDraft.type = next;
      renderEditor();
    });
    picker.addEventListener('focusout', (ev) => {
      if (!picker.contains(ev.relatedTarget)) closeList();
    });
    dialog.addEventListener('click', (ev) => {
      if (isOpen() && !picker.contains(ev.target)) closeList();
    });
    dialog.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape' && isOpen()) {
        ev.preventDefault();
        ev.stopPropagation();
        closeList(true);
      }
      if (ev.key !== 'Tab') return;
      if (isOpen() && list.contains(document.activeElement)) {
        closeList(true);
      }
      const controls = $$('button, input, select, textarea', dialog)
        .filter((el) => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length > 0);
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (ev.shiftKey && document.activeElement === first) {
        ev.preventDefault(); last.focus();
      } else if (!ev.shiftKey && document.activeElement === last) {
        ev.preventDefault(); first.focus();
      }
    });
  }

  function closeEditor() {
    $('#modal').classList.add('hidden');
    $('#modal').innerHTML = '';
    document.body.classList.remove('connection-editor-open');
    if (editorOpener && editorOpener.isConnected) editorOpener.focus({ preventScroll: true });
    else $('#add')?.focus({ preventScroll: true });
    editorOpener = null;
    editIdx = null;
    editorDraft = null;
    editorIsNew = false;
  }

  function collectForm(target, silent = false) {
    let categoria = null;
    let invalid = false;

    $$('#modal [data-k]').forEach((el) => {
      const k = el.dataset.k;
      const f = SCHEMA_FIELDS.get(k) || { k };

      if (el.dataset.cat) {
        const input = el.parentElement.querySelector('input[type=text]');
        const nova = input && !input.classList.contains('hidden') ? input.value.trim() : '';
        if (el.value === '__new__') {
          if (!nova) {
            if (!silent) toast('Digite o nome da nova categoria', 'err');
            invalid = true;
            return;
          }
          categoria = { id: '__new__', name: nova };
        } else if (el.value === '') {
          categoria = { id: '', name: '' };
        } else {
          const cat = categories.find((x) => String(x.id) === String(el.value) || x.name === el.value);
          categoria = { id: el.value, name: cat ? cat.name : el.value, color: cat && cat.color, sorter: cat && cat.sorter };
        }
        return;
      }

      let val;
      if (el.dataset.cdn) {
        const vals = [];
        $$('input[type=checkbox][data-cdn-val]', el).forEach((cb) => {
          if (cb.checked) vals.push(cb.dataset.cdnVal);
        });
        const extra = $('[data-cdn-extra]', el);
        if (extra) {
          extra.value.split('\n').map((s) => s.trim()).filter(Boolean)
            .forEach((s) => vals.push(normalizeEndpoint(s)));
        }
        val = [...new Set(vals)];
      } else if (el.dataset.json) {
        const raw = el.value.trim();
        if (!raw) {
          val = null;
        } else {
          try { val = JSON.parse(raw); } catch (_) {
            if (!silent) toast(`JSON inválido em ${f.l || k}`, 'err');
            invalid = true;
            return;
          }
        }
      } else if (el.type === 'checkbox') {
        val = el.checked;
      } else if (el.dataset.dns) {
        val = el.value.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
      } else if (el.type === 'number') {
        val = el.value === '' ? 0 : Number(el.value);
      } else {
        val = el.value;
      }

      const paths = f.paths || (f.path ? [f.path] : []);
      if (paths.length) {
        let destino = paths[0];
        for (const p of paths) {
          if (getPath(target, p) !== undefined) { destino = p; break; }
        }
        for (const alt of (f.keys || [f.k])) {
          if (alt !== k && !destino.startsWith(alt + '.')) delete target[alt];
        }
        if (destino !== k && !paths.some((p) => p.startsWith(k + '.'))) delete target[k];
        setPath(target, destino, val);
      } else {
        for (const alt of (f.keys || [f.k])) {
          if (alt !== k) delete target[alt];
        }
        target[k] = val;
      }
    });

    if (invalid) return false;

    if (categoria) {
      if (!categoria.id) {
        delete target.category;
        target.category_id = 0;
      } else {
        const cat = target.category && typeof target.category === 'object' ? Object.assign({}, target.category) : {};
        if (categoria.id === '__new__') {
          cat.id = nextCategoryId();
          cat.name = categoria.name;
          cat.color = cat.color || '#5b8cff';
          cat.sorter = Number(cat.sorter) || (rows.length + 1);
        } else {
          const id = Number(categoria.id);
          cat.id = Number.isFinite(id) ? id : categoria.id;
          cat.name = categoria.name;
          cat.color = categoria.color || cat.color || '#5b8cff';
          cat.sorter = Number(categoria.sorter ?? cat.sorter) || 1;
        }
        target.category = cat;
        target.category_id = cat.id;
        delete target.category_name;
      }
    }

    return true;
  }

  async function saveEditor(asDraft=false) {
    const iconField=$('#f_icon');
    if(iconField){
      iconField.value=iconField.value.trim();
      if(iconField.value && !profilePng(iconField.value) && iconField.value!==String(iconField.defaultValue).trim()){
        toast('Informe um link HTTPS direto para um PNG ou deixe o campo vazio.','err');
        iconField.focus();return;
      }
    }
    if (!collectForm(editorDraft)) return;
    if (['DNSTT','SLIPSTREAM','VAYDNS','MASTERDNS','SOAR'].includes(String(editorDraft.mode || editorDraft.type || '').toUpperCase())) {
      const fingerprint = String(editorDraft.ssh_fingerprint || '').trim();
      if (!/^SHA256:[A-Za-z0-9+/]{43}$/.test(fingerprint)) {
        toast('Informe o fingerprint SHA256 da chave do servidor SSH.', 'err');
        $('#modal [data-k="ssh_fingerprint"]')?.focus();
        return;
      }
      editorDraft.ssh_fingerprint = fingerprint;
    }
    if(asDraft){
      const origin=editorDraft;
      const rev=loadedRevision;
      const draftRows=deepClone(rows);
      if(editorIsNew)draftRows.push({...origin,id:nextConnectionId()});
      else draftRows[editIdx]=origin;
      const submit=$('#mDraft'),saveNow=$('#mSave');
      submit.disabled=saveNow.disabled=true;
      try{
        const summary=await api('/api/manage/summary');
        if(editorDraft!==origin || !confirm(summary.draft?'Substituir o rascunho compartilhado com toda a lista atual?':'Guardar a lista atual como rascunho sem publicar?'))return;
        await api('/api/manage/draft',{method:'POST',headers:revisionHeaders(rev),
          body:JSON.stringify({id:summary.draft?.id||null,rows:draftRows})});
        if(editorDraft===origin)closeEditor();
        toast('Rascunho guardado em Publicações e dispositivos.','ok');
      }catch(err){toast(err.message,'err');}
      finally{submit.disabled=saveNow.disabled=false;}
      return;
    }
    if (editorIsNew) {
      editorDraft.id = nextConnectionId();
      rows.push(editorDraft);
      editIdx = rows.length - 1;
      editorIsNew = false;
    } else {
      rows[editIdx] = editorDraft;
    }
    dirty = true;
    render();
    const ok = await save();
    if (ok) closeEditor();
  }

  async function exportJson() {
    if (current === 'app_configs') {
      const id = editingThemeId || activeThemeId;
      if (!id) return toast('Não há tema para exportar.', 'err');
      return exportAppTheme(id);
    }
    if (current !== 'configs') { toast('A exportação é só da aba Conexões', 'err'); return; }
    try {
      const formato = confirm('OK = formato da API de configurações (aninhado)\nCancelar = formato plano que o app usa') ? 'api' : 'app';
      const data = await api('/api/configs/export?formato=' + formato);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `lumex-conexoes-${formato}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      toast(`Exportado: ${data.length} conexões (${formato})`, 'ok');
    } catch (e) {
      toast('Erro ao exportar: ' + e.message, 'err');
    }
  }

  async function importAppTexts(file) {
    const loadToken = buildWatchToken;
    if (!loadedRevision || saveInFlight) return toast('Aguarde o carregamento dos textos.', 'err');
    try {
      if (file.size > 256 * 1024) throw new Error('O JSON de textos deve ter até 256 KB.');
      const parsed = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
      if (current !== 'texts' || buildWatchToken !== loadToken || saveInFlight) return;
      const { labels, prepare } = window.LumeXTextImport;
      const { additions, skipped, preserved } = prepare(parsed, rows);
      const summary = `${skipped} item(ns) incompatível(is) ignorado(s); ${preserved} já existente(s) ou repetido(s) preservado(s).`;
      if (!additions.length) return toast('Nenhum texto novo. ' + summary, 'ok');
      const preview = additions.map(({ label, text }) => `${labels[label]}: ${text}`).join('\n');
      if (!confirm(`Prévia dos novos textos:\n\n${preview}\n\n${summary}\n\nAdicionar à lista? As mudanças só serão aplicadas ao salvar.`)) return;
      rows = [...rows, ...additions];
      dirty = true;
      render();
      toast(`${additions.length} texto(s) adicionado(s). Clique em Salvar para aplicar.`, 'ok');
    } catch (e) {
      toast('Erro ao importar textos: ' + e.message, 'err');
    }
  }

  async function importJson(file) {
    const loadToken = buildWatchToken;
    const revision = loadedRevision;
    try {
      const texto = await file.text();
      if (loadToken !== buildWatchToken) return;
      let payload = JSON.parse(texto);
      if (!Array.isArray(payload)) payload = payload?.data ?? payload?.configs;
      if (!Array.isArray(payload)) throw new Error('O arquivo não contém uma lista de conexões.');
      if (!payload.length && !confirm('A lista está vazia. Confirma apagar todas as conexões?')) return;
      const r = await api('/api/configs/import', {
        method: 'POST',
        headers: revisionHeaders(revision),
        body: JSON.stringify({ data: payload, force: !payload.length }),
      });
      if (loadToken !== buildWatchToken) return;
      toast(`Importado: ${r.count} conexões (formato ${r.formato}).`, 'ok');
      await load();
    } catch (e) {
      toast('Erro ao importar: ' + e.message, 'err');
    }
  }

  async function restore() {
    if (current === 'logs' || current === 'build' || (current === 'categories' && categoryBusy)) return;
    if (!confirm(t('Restaurar o backup (.bak) do arquivo atual?'))) return;
    const loadToken = buildWatchToken;
    try {
      const r = await api(`/api/${current}/restore`, { method: 'POST', headers: revisionHeaders(loadedRevision) });
      if (loadToken !== buildWatchToken) return;
      toast(`Restaurado: ${r.count} itens`, 'ok');
      load();
    } catch (e) {
      toast('Erro: ' + e.message, 'err');
    }
  }

  async function openPasswordModal() {
    $('#passError').classList.add('hidden');
    $('#passError').textContent = '';
    $('#passCurrent').value = '';
    $('#passNew').value = '';
    $('#passConfirm').value = '';
    $('#passModal').classList.remove('hidden');
    setTimeout(() => $('#passCurrent').focus(), 40);
    try {
      const s = await api('/api/auth/state');
      $('#passHint').textContent = s.custom
        ? 'Senha personalizada ativa. Informe a senha atual para trocá-la.'
        : 'O painel está usando a senha padrão do servidor. Defina uma senha própria.';
    } catch (_) {
      $('#passHint').textContent = t('Informe a senha atual para definir uma nova senha.');
    }
  }

  function closePasswordModal() {
    $('#passModal').classList.add('hidden');
  }

  async function savePassword() {
    const err = $('#passError');
    const atual = $('#passCurrent').value;
    const nova = $('#passNew').value;
    const conf = $('#passConfirm').value;
    const fail = (msg) => {
      err.textContent = msg;
      err.classList.remove('hidden');
    };
    if (!atual) return fail('Informe a senha atual.');
    if (nova.length < 8) return fail('A nova senha precisa ter pelo menos 8 caracteres.');
    if (nova !== conf) return fail('A confirmação não confere com a nova senha.');
    try {
      await api('/api/auth/change', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ current: atual, newPassword: nova }),
      });
      toast(t('Senha alterada com sucesso.'), 'ok');
      closePasswordModal();
    } catch (e) {
      fail(e.message);
    }
  }

  function selectTab(file) {
    if (current === 'categories' && categoryBusy) return;
    if (current === 'categories' || file === 'categories') categorySelection.clear();
    if (current === 'app_configs' && editingThemeId) {
      if (dirty && !confirm(t('Descartar as alterações não salvas deste tema?'))) return;
      editingThemeId = null;
      dirty = false;
    } else if (file !== current && dirty) {
      if (!confirm(t('Existem alterações não salvas nesta aba. Descartar?'))) return;
      dirty = false;
    }
    if (file !== 'app_configs') editingThemeId = null;
    if (current === 'configs' || file === 'configs') connectionSelection.clear();
    current = file;
    $('.toolbar').classList.toggle('connection-toolbar', file === 'configs');
    $('.toolbar').classList.toggle('category-overview', file === 'categories');
    $('#categoryGuide').classList.toggle('hidden', file !== 'categories');
    $('#categoryStatus').value = '';
    $('#categoryActions').open = false;
    $('#connectionGuide').classList.toggle('hidden', file !== 'configs');
    $('#search').placeholder = file === 'configs' ? 'Pesquisar por nome' : file === 'categories' ? 'Pesquisar categorias' : 'Filtrar itens…';
    for (const id of ['#connStatus', '#connCategory', '#connMode']) $(id).value = '';
    $('#connFilters').open = false;
    $('#connActions').open = false;
    $$('#tabs .tab').forEach((t) => t.classList.toggle('active', t.dataset.file === file));
    $('#pageTitle').textContent = t(TITLES[file] || file);
    $('#pageSub').textContent = t(SUBTITLES[file] || '');
    $('#search').value = '';
    const isLogs = file === 'logs';
    const isBuild = file === 'build';
    const isReadonly = isLogs || isBuild || file === 'home' || file === 'checkuser' || file === 'recovery' || file === 'performance' || file === 'vps';
    $('.search-wrap').classList.toggle('hidden', file === 'home' || file === 'checkuser' || file === 'recovery' || file === 'performance' || file === 'vps');
    const group = $('#tabs .active')?.closest('details');
    if (group) group.open = true;
    updateDirtyBar();
    $('#search').disabled = isReadonly;
    const isConfigs = file === 'configs';
    const isThemes = file === 'app_configs';
    const isThemeList = isThemes && !editingThemeId;
    $('#export').classList.toggle('hidden', !(isConfigs || isThemes));
    $('#import').classList.toggle('hidden', !(isConfigs || isThemeList || file === 'texts'));
    $('#import').textContent = t(file === 'texts' ? 'Importar JSON' : 'Importar');
    $('#add').classList.toggle('hidden', isReadonly || (isThemes && !isThemeList));
    $('#add').textContent = t(file === 'categories' ? '+ Nova categoria' : isThemeList ? '+ Criar tema' : isConfigs ? '+ Adicionar' : '+ Novo');
    $('#save').classList.toggle('hidden', isReadonly || isThemeList || file === 'categories');
    $('#save').innerHTML = isThemes && editingThemeId ? 'Salvar tema' : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/></svg> Salvar';
    $('#restore').classList.toggle('hidden', isReadonly || isThemes);
    load();
  }

  async function loadSchema() {
    try {
      schema = await api('/api/config-schema');
      SCHEMA_FIELDS.clear();
      for (const m of Object.values(schema.modes || {})) {
        for (const [, fields] of m.groups) {
          for (const f of fields) SCHEMA_FIELDS.set(f.k, f);
        }
      }
    } catch (_) {
      schema = null;
    }
  }

  async function loadMeta() {
    const res = await Promise.allSettled([api('/api/categories'), api('/api/cdns'),api('/api/vps')]);
    if (res[0].status === 'fulfilled') categories = res[0].value.data || [];
    if (res[1].status === 'fulfilled') cdns = res[1].value.data || [];
  }

  const sidebarMobile = window.matchMedia('(max-width: 900px)');

  function setSidebar(requestedOpen) {
    const drawer = $('#sidebar');
    const toggle = $('#menuToggle');
    const workspace = $('.workspace');
    const wasOpen = drawer.classList.contains('open');
    const open = requestedOpen && sidebarMobile.matches;
    const hadFocus = drawer.contains(document.activeElement);
    drawer.classList.toggle('open', open);
    $('#sidebarOverlay').classList.toggle('show', open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');

    if (open) {
      drawer.inert = false;
      const brand = $('.brand', drawer);
      if (toggle.parentElement !== brand) brand.append(toggle);
      toggle.focus({ preventScroll: true });
      workspace.inert = true;
    } else {
      workspace.inert = false;
      const topbar = $('.topbar');
      if (toggle.parentElement !== topbar) topbar.prepend(toggle);
      if (sidebarMobile.matches && (wasOpen || hadFocus)) toggle.focus({ preventScroll: true });
      else if (wasOpen) $('.tab.active', drawer)?.focus({ preventScroll: true });
      drawer.inert = sidebarMobile.matches;
    }
  }

  function closeSidebar() {
    setSidebar(false);
  }

  function bind() {
    let viewportFrame = 0;
    const resizeDialogs = () => {
      if (viewportFrame) return;
      viewportFrame = requestAnimationFrame(() => {
        viewportFrame = 0;
        $$('.category-dialog[open]').forEach(fitPanelDialog);
      });
    };
    window.addEventListener('resize', resizeDialogs);
    window.visualViewport?.addEventListener('resize', resizeDialogs);
    window.visualViewport?.addEventListener('scroll', resizeDialogs);
    if (window.matchMedia('(min-width: 1200px)').matches) {
      $$('#tabs .nav-group').forEach(group => { group.open = true; });
    }
    $$('#tabs .tab').forEach((t) =>
      t.addEventListener('click', () => {
        selectTab(t.dataset.file);
        closeSidebar();
      })
    );

    const manager = $('#releaseManager');
    let state, managing=false;
    async function renderManager(){
      state=await api('/api/manage/summary');
      const when=x=>esc(new Date(x.at).toLocaleString());
      const btn=(op,title,x)=>'<button type="button" data-op="'+op+'" data-id="'+esc(x?.id||'')+'">'+title+'</button>';
      const row=(label,actions='')=>'<div class="relRow"><span>'+label+'</span>'+actions+'</div>';
      const d=state.draft;
      const sync=state.sync;
      const bytes=n=>Number(n).toLocaleString('pt-BR')+' bytes';
      const usage=sync ? '<h3>Sincronização do app · 4 MiB</h3><p>Publicação atual com revisão · '+
        bytes(sync.bytes)+' de '+bytes(sync.limit)+' · '+
        (sync.excess?'Excesso de '+bytes(sync.excess):'Disponíveis '+bytes(sync.limit-sync.bytes))+'</p>' : '';
      $('#relBody').innerHTML = usage +
        '<h3>Conexões · '+esc(state.revision.slice(0,8))+'</h3><p>Salvar publica imediatamente. O rascunho é compartilhado e guarda apenas as conexões.</p>'+
        (current==='configs'?btn('draft',d?'Substituir rascunho':'Guardar rascunho',d):'<p>Abra Conexões para criar um rascunho.</p>')+
        (d?row(when(d)+' · '+d.count+' perfis'+(d.revision!==state.revision?' · versão antiga':''),(d.revision===state.revision?btn('publish','Publicar',d):'')+btn('discard','Excluir',d)):'')+
        '<h3>Versões anteriores</h3>'+(state.history.map(x=>row(when(x)+' · '+x.count+' perfis · '+esc(x.revision.slice(0,8)),btn('restore','Restaurar',x))).join('')||'Nenhuma publicação anterior.')+
        '<h3>Instalações · '+state.devices.length+'/500</h3><p>Registro opcional. A revisão é informada na sincronização seguinte. Suspender afeta apenas novas sincronizações com esse identificador.</p>'+
        state.devices.map(x=>row(esc(x.display||x.id.slice(0,8))+' · build '+esc(x.build)+' · '+when(x)+'<br>'+(x.blocked?'Suspensa':x.applied==='none'?'Sem confirmação':x.applied===state.revision?'Versão atual':'Outra versão'),btn(x.blocked?'allow':'block',x.blocked?'Liberar':'Suspender',x)+btn('remove','Remover',x))).join('')+
        '<details><summary>Atividade administrativa</summary>'+state.audit.map(x=>row(when(x)+' · '+esc(x.method)+' '+esc(x.action)+' · '+esc(x.status))).join('')+'</details>';
    }
    $('#releaseOpen').onclick=async()=>{
      closeSidebar();
      try {await renderManager();manager.showModal();}
      catch(e){toast(e.message,'err');}
    };
    $('#relBody').onclick=async e=>{
      const b=e.target.closest('[data-op]');
      if (!b || managing) return;
      const op=b.dataset.op, id=b.dataset.id||null;
      const changes=['restore','publish'].includes(op);
      if(saveInFlight || (changes && dirty))return alert('Finalize ou descarte as alterações locais antes de publicar.');
      if(op==='draft' && (current!=='configs'||$('#editor [data-invalid="1"]')))return alert('Confira os dados das conexões.');
      const item=op==='restore'?state.history.find(x=>x.id===id):state.draft;
      const force=changes && item?.count===0;
      if(!confirm(force?'Apagar todas as conexões publicadas?':changes?'Publicar '+item.count+' perfis no lugar das conexões atuais?':b.textContent+'?'))return;
      managing=true;
      try {
        await api('/api/manage/'+op,{method:'POST',headers:revisionHeaders(op==='draft'?loadedRevision:state.revision),
          body:JSON.stringify({id,force,rows:op==='draft'?rows:undefined})});
        if(changes && ['configs','home'].includes(current))await load();
        await renderManager();
        if(op==='draft')alert('Rascunho guardado. As edições locais continuam abertas. Para publicar depois, descarte as edições locais ao sair de Conexões.');
      }catch(err){alert(err.message);}finally{managing=false;}
    };
    $('#logout').addEventListener('click', async () => {
      if (dirty && !confirm(t('Sair e descartar alterações não salvas?'))) return;
      try {
        await api('/api/auth/logout', { method: 'POST' });
        dirty = false;
        location.reload();
      } catch (e) { toast(e.message, 'err'); }
    });
    $('#menuToggle').addEventListener('click', () => setSidebar(!$('#sidebar').classList.contains('open')));
    $('#sidebarOverlay').addEventListener('click', closeSidebar);
    sidebarMobile.addEventListener('change', closeSidebar);
    closeSidebar();

    $('#save').addEventListener('click', save);
    const dirtySave = $('#dirtySave');
    if (dirtySave) dirtySave.addEventListener('click', save);
    $('#export').addEventListener('click', exportJson);
    $('#import').addEventListener('click', () => {
      const picker = $('#importFile');
      picker.accept = current === 'app_configs' ? '.json,.html,.htm,application/json,text/html' : '.json,application/json';
      picker.click();
    });
    $('#importFile').addEventListener('change', (ev) => {
      const f = ev.target.files && ev.target.files[0];
      if (f) {
        if (current === 'texts') importAppTexts(f);
        else if (current === 'app_configs') importAppTheme(f);
        else if (current === 'configs') importJson(f);
      }
      ev.target.value = '';
    });
    $('#add').addEventListener('click', add);
    $('#reload').addEventListener('click', () => {
      if (!dirty || confirm(t('Descartar as alterações locais e carregar a versão do servidor?'))) load();
    });
    $('#restore').addEventListener('click', restore);
    $('#search').addEventListener('input', render);
    for (const id of ['#connStatus', '#connCategory', '#connMode']) $(id).addEventListener('change', renderConfigs);
    $('#connReset').addEventListener('click', () => {
      for (const id of ['#connStatus', '#connCategory', '#connMode']) $(id).value = '';
      renderConfigs();
    });
    $('#categoryStatus').addEventListener('change', () => {
      if (current === 'categories') renderCategories();
    });
    for (const [section, menu] of [['configs', '#connActions'], ['categories', '#categoryActions']]) {
      $(menu).addEventListener('click', (event) => {
        const button = event.target.closest('[data-conn-tool]');
        if (!button || current !== section) return;
        $(menu).open = false;
        $('#' + button.dataset.connTool).click();
      });
    }
    $('#changePass').addEventListener('click', () => {
      closeSidebar();
      openPasswordModal();
    });
    $('#passClose').addEventListener('click', closePasswordModal);
    $('#passCancel').addEventListener('click', closePasswordModal);
    $('#passSave').addEventListener('click', savePassword);

    $('#modal').addEventListener('click', (ev) => {
      if (ev.target === $('#modal')) closeEditor();
    });
    $('#passModal').addEventListener('click', (ev) => {
      if (ev.target === $('#passModal')) closePasswordModal();
    });

    $('#editor').addEventListener('click', (ev) => {
      const connAction = ev.target.closest('[data-conn-action]');
      if (current === 'configs' && connAction) {
        handleConnectionAction(connAction);
        return;
      }
      const categoryAction = ev.target.closest('[data-category-action]');
      if (current === 'categories' && categoryAction) {
        handleCategoryAction(categoryAction);
        return;
      }
      if (ev.target.closest('[data-theme-save]')) { save(); return; }
      if (ev.target.closest('[data-theme-build]')) { selectTab('build'); return; }
      if (ev.target.closest('[data-theme-new]')) { createAppTheme(); return; }
      if (ev.target.closest('[data-theme-back]')) {
        if (dirty && !confirm(t('Descartar as alterações não salvas deste tema?'))) return;
        editingThemeId = null;
        dirty = false;
        updateAppThemeToolbar();
        load();
        return;
      }
      const themeButton = ev.target.closest('[data-theme-action]');
      if (themeButton) {
        const id = themeButton.dataset.themeId;
        const action = themeButton.dataset.themeAction;
        if (action === 'edit') editAppTheme(id);
        else if (action === 'preview') previewAppTheme(id);
        else if (action === 'html') editAppThemeHtml(id);
        else if (action === 'activate') activateAppTheme(id);
        else if (action === 'duplicate') createAppTheme(id);
        else if (action === 'rename') renameAppTheme(id);
        else if (action === 'export') exportAppTheme(id);
        else if (action === 'delete' && confirm(t('Excluir este tema? Essa ação não pode ser desfeita.'))) {
          Promise.resolve().then(() => api(`/api/app-themes/${encodeURIComponent(id)}`, {
            method: 'DELETE', headers: revisionHeaders(themeListRevision),
          }))
            .then(() => load())
            .then(() => toast(t('Tema excluído.'), 'ok'))
            .catch((e) => toast('Erro ao excluir tema: ' + e.message, 'err'));
        }
        return;
      }
      const htmlAction = ev.target.closest('[data-html-action]');
      if (htmlAction) {
        const idx = Number(htmlAction.dataset.idx);
        const action = htmlAction.dataset.htmlAction;
        const card = htmlAction.closest('.app-config-option');
        const textarea = card && card.querySelector('textarea[data-key="value"]');
        if (action === 'edit') openHtmlConfig(idx, false);
        else if (action === 'preview') openHtmlConfig(idx, true);
        else if (action === 'import') card.querySelector(`[data-html-import="${idx}"]`).click();
        else if (action === 'clear' && textarea) { textarea.value = ''; textarea.dispatchEvent(new Event('input', { bubbles: true })); }
        return;
      }
      const edit = ev.target.closest('[data-edit]');
      if (edit) { openEditor(Number(edit.dataset.edit)); return; }
      const del = ev.target.closest('[data-del]');
      if (del) { deleteRow(Number(del.dataset.del)); return; }
      if (ev.target.closest('[data-new]')) { add(); return; }
      const head = ev.target.closest('.gen-head');
      if (head && !ev.target.closest('[data-del]')) {
        head.parentElement.classList.toggle('open');
      }
    });

    $('#editor').addEventListener('change', async (ev) => {
      if (current === 'configs' && ev.target.matches('[data-conn-select], [data-conn-select-all]')) {
        const control = ev.target, all = control.matches('[data-conn-select-all]');
        const idx = control.closest('[data-idx]')?.dataset.idx;
        for (const row of all ? filtered() : [rows[idx]]) {
          if (!row) continue;
          if (control.checked) connectionSelection.add(row);
          else connectionSelection.delete(row);
        }
        renderConfigs();
        (all ? $('[data-conn-select-all]') : $(`[data-idx="${idx}"] [data-conn-select]`))?.focus({ preventScroll: true });
        return;
      }
      if (current === 'categories' && ev.target.matches('[data-category-select], [data-category-select-all]')) {
        const control = ev.target;
        const all = control.matches('[data-category-select-all]');
        const index = control.closest('[data-category-index]')?.dataset.categoryIndex;
        for (const row of all ? filtered() : [rows[index]]) {
          if (!row) continue;
          if (control.checked) categorySelection.add(row);
          else categorySelection.delete(row);
        }
        renderCategories();
        (all ? $('[data-category-select-all]') : $(`[data-category-index="${index}"] [data-category-select]`))?.focus();
        return;
      }
      const input = ev.target.closest('[data-html-import]');
      const file = input && input.files && input.files[0];
      if (!input || !file) return;
      const card = input.closest('.app-config-option');
      const textarea = card && card.querySelector('textarea[data-key="value"]');
      if (!textarea) return;
      textarea.value = await file.text();
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
      input.value = '';
      toast('HTML importado. Clique em Salvar para aplicar no app.', 'ok');
    });

    const onCell = (ev) => {
      const el = ev.target.closest('[data-key]');
      if (!el || !(el.closest('.gen-body') || el.closest('.app-fields'))) return;
      const card = el.closest('.card');
      const idx = Number(card && card.dataset.idx);
      if (!Number.isInteger(idx) || !rows[idx]) return;
      const key = el.dataset.key;
      let val;
      switch (el.dataset.kind) {
        case 'bool': val = el.checked; break;
        case 'number': val = el.value === '' ? 0 : Number(el.value); break;
        case 'select': {
          const previous = rows[idx][key];
          val = previous && typeof previous === 'object' && !Array.isArray(previous)
            ? { ...previous, selected: el.value }
            : el.value;
          break;
        }
        case 'json':
          try {
            val = JSON.parse(el.value);
            delete el.dataset.invalid;
            el.style.borderColor = '';
            el.title = '';
          } catch (_) {
            el.dataset.invalid = '1';
            el.style.borderColor = 'var(--red)';
            el.title = 'JSON inválido';
            return;
          }
          break;
        default: val = el.value;
      }
      rows[idx][key] = val;
      dirty = true;
      updateCount();
    };
    $('#editor').addEventListener('input', onCell);
    $('#editor').addEventListener('change', onCell);

    document.addEventListener('lumex:before-language-change', (e) => {
      if (!dirty) return;
      if (!confirm(t('Alterar o idioma e descartar as alterações não salvas?'))) { e.preventDefault(); return; }
      dirty = false;
    });

    window.addEventListener('beforeunload', (e) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    document.addEventListener('keydown', (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '');
      if ($('#connectionPreview').open) return;
      if (e.key === 'Escape') {
        if (!$('#passModal').classList.contains('hidden')) closePasswordModal();
        else if ($('#htmlConfigModal')) $('#htmlConfigModal').remove();
        else if (!$('#modal').classList.contains('hidden')) closeEditor();
        else closeSidebar();
      }
      if (e.key === '/' && !typing && $('#modal').classList.contains('hidden') && current !== 'logs' && current !== 'build') {
        e.preventDefault();
        $('#search').focus();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        save();
      }
    });
  }

  function bindSessionActivity() {
    let nextReportAt = 0;
    const report = event => {
      if (!event.isTrusted || returningToLogin) return;
      const now = performance.now();
      if (now < nextReportAt) return;
      nextReportAt = now + 3000;
      api('/api/auth/activity', { method: 'POST' }).catch(() => {});
    };
    for (const name of ['pointerdown', 'keydown', 'input', 'wheel', 'touchmove']) {
      document.addEventListener(name, report, { capture: true, passive: true });
    }
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) loadStatus(); // verifica, sem estender o prazo
    });
  }

  async function boot() {
    bind();
    bindSessionActivity();
    await Promise.all([loadSchema(), loadMeta()]);
    selectTab('home');
    loadStatus();
    setInterval(loadStatus, 15000);
  }

  boot();
})();

