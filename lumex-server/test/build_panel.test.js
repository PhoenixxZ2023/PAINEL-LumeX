const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const panel = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
const start = panel.indexOf('  async function loadBuild(');
const end = panel.indexOf('  function emptyState(', start);

async function renderBuild(info, uploadApi) {
  assert.ok(start >= 0 && end > start);
  let clickHandler, fileChanged;
  const fileInput = { addEventListener(event, handler) { if (event === "change") fileChanged = handler; } };
  const status = {};
  const editor = {
    classList: { remove() {} },
    querySelectorAll() { return []; },
  };
  const button = {
    addEventListener(event, handler) {
      assert.equal(event, 'click');
      clickHandler = handler;
    },
  };
  const selectors = {
    '#editor': editor,
    '#logs': { parentElement: { classList: { add() {} } } },
    '#count': {},
    '#generateApk': button,
    '#downloadBuildApk': { addEventListener() {} },
    '#chooseApkBase': { addEventListener() {} },
    '#apkBaseFile': fileInput,
    '#apkUploadProgress': { classList: { add() {}, remove() {} } },
    '#apkUploadStatus': status,
  };
  const hostSafe = value => String(value).replace(/[&<>"']/g, '_');
  await vm.runInNewContext(panel.slice(start, end) + '\nloadBuild()', {
    current: 'build',
    buildWatchToken: 0,
    dirty: false,
    updateDirtyBar() {},
    $: selector => selectors[selector],
    esc: hostSafe,
    t: (message) => message,
    toast() {},
    async api(route, opts) {
      if (route === '/api/build-info') return info;
      if (route === '/api/build/current') return { job: null };
      if (uploadApi) return uploadApi(route, opts);
      throw new Error(route);
    },
  });
  return { get html() { return editor.innerHTML; }, clickHandler, fileChanged, fileInput, status };
}

test('Build APK shows separate diagnostic labels and cannot submit while blocked', async () => {
  const { html, clickHandler } = await renderBuild({
    host: 'vpn.example.test', grpcPort: 8443, panelPort: 8080, ready: true, buildReady: false,
    requirements: { compiler: false, baseApk: false, signing: false, validHost: true },
  });
  assert.match(html, /Compilador não instalado ou inacessível/);
  assert.match(html, /APK base não encontrado ou inacessível/);
  assert.match(html, /Senha de assinatura não configurada/);
  assert.match(html, /id="generateApk" type="button" disabled/);
  assert.equal(clickHandler, undefined);
});

test('Build APK uses server readiness and registers generation when ready', async () => {
  const { html, clickHandler } = await renderBuild({
    host: 'vpn.example.test', grpcPort: 8443, panelPort: 8080, ready: true, buildReady: true,
    requirements: { compiler: true, baseApk: true, signing: true, validHost: true },
  });
  assert.match(html, /pronto para gerar/);
  assert.match(html, /<details id="buildDetails" class="build-details hidden">/);
  assert.doesNotMatch(html, /id="generateApk" type="button" disabled/);
  assert.equal(typeof clickHandler, 'function');
});


test('browser chooser uploads in blocks and refreshes build status after verification', async () => {
  const payload = Buffer.from('apk-data');
  const info = { ready: true, requirements: {}, baseUpload: { enabled: true, limit: 100 } };
  const observed = [];
  const view = await renderBuild(info, async (route, opts) => {
    assert.equal(opts.headers['X-LumeX-Upload'], 'apk-base');
    if (route === '/api/build-base-upload') {
      assert.equal(opts.method, 'POST');
      assert.deepEqual(JSON.parse(opts.body), { size: 8 });
      return { id: 'fixture', chunkSize: 4 };
    }
    assert.equal(route, '/api/build-base-upload/fixture');
    assert.equal(opts.method, 'PUT');
    const offset = Number(opts.headers['X-LumeX-Offset']);
    observed.push(Buffer.from(opts.body));
    if (offset === 0) return { received: 4 };
    info.buildReady = true;
    return { received: 8, name: 'LumeX-VPN-5.0.47.apk' };
  });
  assert.match(view.html, /id="chooseApkBase"/);
  view.fileInput.files = [{ name: 'oficial.apk', size: 8, slice: (a, b) => payload.subarray(a, b) }];
  await view.fileChanged();
  assert.deepEqual(Buffer.concat(observed), payload);
  assert.match(view.html, /LumeX-VPN-5.0.47.apk enviado e verificado/);
  assert.match(view.html, /pronto para gerar/);
});
