'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright-core');
const { ensureReplyKey } = require('../src/reply_keys');

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lumex-checkuser-ui-'));
  const [data, certs, keys] = ['data', 'certs', 'keys'].map(key => {
    const dir = path.join(root, key);
    fs.mkdirSync(dir, { mode: 0o700 });
    return dir;
  });
  ensureReplyKey(keys, certs);
  const reservation = net.createServer().listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  const origin = 'http://127.0.0.1:' + port;
  const child = spawn(process.execPath, [path.join(__dirname, '../src/server.js')], {
    env: {
      ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('DT_'))),
      DT_PANEL_BIND: '127.0.0.1', DT_PANEL_PORT: String(port), DT_GRPC_PORT: '0', DT_TLS: '0',
      DT_DATA_DIR: data, DT_CERTS_DIR: certs, DT_KEYS_DIR: keys, DT_PANEL_PASS: 'senha-isolada-local',
      DT_LOG_FILE: path.join(root, 'server.log'),
    },
  });
  let browser;
  try {
    let ready = false;
    for (let i = 0; i < 50 && !ready; i++) {
      ready = (await fetch(origin + '/readyz').catch(() => null))?.status === 204;
      if (!ready) await delay(70);
    }
    assert.ok(ready, 'Painel local não ficou pronto');
    const lambda = process.env.CHROMIUM_PATH ? null : require('@sparticuz/chromium').default;
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || await lambda.executablePath(),
      headless: true,
      args: lambda ? lambda.args : ['--no-sandbox'],
    });
    for (const width of [390, 320, 1366]) {
      const mobile = width < 900;
      const context = await browser.newContext({ viewport: { width, height: 810 }, isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce' });
      const login = await context.request.post(origin + '/api/auth/login', {
        data: { username: 'admin', password: 'senha-isolada-local' },
      });
      assert.equal(login.status(), 200);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.setDefaultTimeout(5000);
      await page.goto(origin);
      const openPerformance = async () => {
        if (mobile) await page.getByRole('button', { name: 'Abrir menu', exact: true }).click();
        const tab = page.getByRole('button', { name: 'Modo Gamer', exact: true });
        if (!await tab.isVisible()) await page.locator('summary').getByText('Aplicativo', { exact: true }).click();
        await tab.click();
      };
      await openPerformance();
      await page.waitForSelector('.vpn-settings button.primary');
      for (const skin of ['carbono','essencial','orbita']) {
        await page.locator('#skinButton').click();
        await page.locator('[data-skin='+skin+']').click();
        await delay(220);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        assert.ok(await page.locator('.vpn-settings select').evaluateAll(list=>list.length>0 && list.every(el=>el.offsetHeight>=44)));
        assert.equal(await page.locator('.vpn-settings fieldset > section').count(),2);
        if(process.env.LUMEX_SHOTS) await page.screenshot({path:process.env.LUMEX_SHOTS+'/performance-'+skin+'-'+width+'.png',fullPage:true});
      }
      await page.locator('select[name=engine]').selectOption('gvisor');
      assert.equal(await page.locator('[data-gvisor-notice]').isVisible(),true);
      await page.locator('[name=games]').fill('com.example.game');
      await page.locator('[name=networks]').fill('wifi=br01\n72405=br02');
      await page.locator('[name=event]').fill('Teste jogos');
      await page.locator('[name=latest]').fill('620');
      const probe = page.locator('input[name=gamer]');
      const next = !await probe.isChecked();
      await probe.setChecked(next);
      if(next) await page.locator('select[name=dns]').selectOption('google-doh');
      await page.getByRole('button',{name:'Salvar alterações'}).click();
      await page.getByText('Configuração salva.',{exact:false}).waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      const saved = await (await context.request.get(origin+'/api/vpn-performance')).json();
      assert.equal(saved.gamer,next);assert.equal(saved.networks.wifi,'br01');assert.equal(saved.latest,620);assert.equal(saved.games[0],'com.example.game');
      assert.equal(saved.engine,'gvisor');
      if(next) assert.equal(saved.dns,'google-doh');
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('Modo Gamer: controles e persistência verificados em 320, 390 e 1366 px.');
  } finally {
    await browser?.close();
    child.kill();
    await once(child, 'exit').catch(() => {});
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
