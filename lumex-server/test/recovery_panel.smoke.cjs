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
      const openRecovery = async () => {
        if (mobile) await page.getByRole('button', { name: 'Abrir menu', exact: true }).click();
        const tab = page.getByRole('button', { name: 'Reconexão', exact: true });
        if (!await tab.isVisible()) await page.locator('summary').getByText('Aplicativo', { exact: true }).click();
        await tab.click();
      };
      await openRecovery();
      await page.waitForSelector('.vpn-settings button.primary');
      await page.locator('#lx-session summary').click();
      const field = page.locator('#lx-metrics');
      const results = page.locator('#lx-results');
      const sample=process.env.LUMEX_LX8_SAMPLE || 'LX8 inicio=1200 quedas=1 rede=1 voltas=1 ultima=2600 p50=2600 p95=2600 ssh=600';
      const outbound=[];
      page.on('request', req=>outbound.push([req.url(),req.postData() || '']));
      for(const bad of ['LX8 <b>exemplo</b>',sample+' extra=1',sample.replace('rede=1','rede=2'),
          sample.replace('voltas=1','voltas=0'),sample.replace('p50=2600','p50=3000'),
          sample.replace('ssh=600','ssh=-2'),sample.replace('rede=1','rede=1e8')]){
        await field.fill(bad);
        assert.match(await results.innerText(),/inválido/);
        assert.equal(await results.locator('b').count(),0);
      }
      await field.fill('LX8 inicio=-1 quedas=0 rede=0 voltas=0 ultima=-1 p50=-1 p95=-1 ssh=-1');
      assert.equal(await results.locator('dd').first().innerText(),'—');
      await field.fill(sample);
      assert.deepEqual(await results.locator('dd').allTextContents(),
          ['1200 ms','1','1','1','2600 ms','2600 ms','2600 ms','600 ms']);
      await page.locator('#lx-vps summary').click();
      const summary=page.locator('#lx-summary');
      await summary.fill('LX1 <img src=x onerror=alert(1)>');
      assert.match(await page.locator('#lx-ports').innerText(),/inválido/);
      assert.equal(await page.locator('#lx-ports img').count(),0);
      await summary.fill('LX1 tcp22=L tcp80=N tcp81=U tcp443=S tcp2053=S tcp7300=L udp53=L');
      assert.equal(await page.locator('#lx-ports strong').count(),7);
      assert.match(await page.locator('#lx-ports').innerText(),/UDP 53\s+Somente local/);
      for (const skin of ['carbono','essencial','orbita']) {
        await page.locator('#skinButton').click();
        await page.locator('[data-skin='+skin+']').click();
        await delay(220);
        await page.evaluate(()=>window.scrollTo(0,0));
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        assert.ok(await page.locator('.vpn-settings select').evaluateAll(list=>list.length>0 && list.every(el=>el.offsetHeight>=44)));
        assert.equal(await page.locator('.vpn-settings fieldset > section').count(),2);
        if(process.env.LUMEX_SHOTS) await page.screenshot({path:process.env.LUMEX_SHOTS+'/recovery-'+skin+'-'+width+'.png',fullPage:true});
      }
      const probe = page.locator('input[name=probe]');
      const next = !await probe.isChecked();
      await probe.setChecked(next);
      if(next) await page.locator('select[name=interval]').selectOption('30');
      await page.getByRole('button',{name:'Salvar alterações'}).click();
      await page.getByText('Configuração salva.',{exact:false}).waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      const saved = await (await context.request.get(origin+'/api/vpn-recovery')).json();
      assert.equal(saved.probe,next);
      if(next) assert.equal(saved.interval,30);
      assert.ok(outbound.every(row=>!row.join(' ').includes('LX8') && !row.join(' ').includes('inicio=1200')));
      assert.ok(await page.evaluate(()=>![localStorage,sessionStorage].some(store=>JSON.stringify(store).includes('LX8 inicio='))));
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('Reconexão: controles e persistência verificados em 320, 390 e 1366 px.');
  } finally {
    await browser?.close();
    child.kill();
    await once(child, 'exit').catch(() => {});
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
