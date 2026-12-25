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
        const tab = page.locator('#tabs').getByRole('button', { name: 'Servidores VPS', exact: true });
        if (!await tab.isVisible()) await page.locator('summary').getByText('Conexões', { exact: true }).click();
        await tab.click();
      };
      await openPerformance();
      await page.waitForSelector('.vps610 > form');
      for(const skin of ['carbono','orbita','essencial']){
        await page.locator('#skinButton').click();
        await page.locator('[data-skin='+skin+']').click();
        await delay(200);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        if(process.env.LUMEX_SHOTS) await page.screenshot({path:process.env.LUMEX_SHOTS+'/vps-'+skin+'-'+width+'.png',fullPage:true});
      }
      const form=page.locator('.vps610 > form');
      await form.locator('[name=name]').fill('SP '+width);
      await form.locator('[name=host]').fill('sp'+width+'.test');
      await form.locator('[name=fingerprint]').fill('SHA256:'+'A'.repeat(43));
      await form.locator('button[type=submit]').click();
      const confirm=async pass=>{
        await page.locator('#vconfirm [name=current]').fill(pass);
        await page.locator('#vconfirm [type=submit]').click();
      };
      await confirm('incorrect');
      await page.locator('#vconfirm [role=alert]').getByText(/Confirme/).waitFor();
      await confirm('senha-isolada-local');
      await page.locator('.vlist article').first().waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      if (mobile) await page.getByRole('button', { name: 'Abrir menu', exact: true }).click();
      await page.locator('[data-file="configs"]').click();
      await page.locator('#add').click();
      await page.locator('#modeCurrent').click();
      await page.locator('#modeOptions [data-mode="SSH_DIRECT"]').click();
      await page.locator('#vpsAddress').selectOption('sp'+width+'.test');
      assert.equal(await page.locator('#modal input[data-k="server_host"]').inputValue(),'sp'+width+'.test');
      await page.locator('#mClose').click();
      await openPerformance();
      await page.locator('summary').filter({hasText:'Transferência de perfis'}).click();
      const download=page.waitForEvent('download');
      await page.locator('#saveVps').click();
      const json=JSON.parse(fs.readFileSync(await (await download).path(),'utf8'));
      assert.equal(json.format,'lumex-vps-1');assert.equal(json.vps.length,1);
      const upload=async obj=>page.locator('#loadVps').setInputFiles({name:'data.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(obj))});
      await upload({format:'lumex-router-1',routes:[{kind:'dns',name:'test.example',port:53,target:2054,status:'local'}]});
      await page.locator('#routerReport').getByText(/test.example/).waitFor();
      await upload(json);await page.locator('#vconfirm').waitFor();
      await page.locator('#vconfirm [type=button]').click();
      await page.getByText('Backup do cadastro',{exact:true}).click();
      await page.locator('#vrestore').click();
      await confirm('senha-isolada-local');
      await page.locator('.vlist article').first().waitFor({state:'detached'});
      assert.deepEqual((await (await context.request.get(origin+'/api/vps')).json()).data,[]);
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('VPS: confirmação e backup verificados em 320, 390 e 1366 px.');
  } finally {
    await browser?.close();
    child.kill();
    await once(child, 'exit').catch(() => {});
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
