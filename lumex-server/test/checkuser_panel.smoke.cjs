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
      const openCheckUser = async () => {
        if (mobile) await page.getByRole('button', { name: 'Abrir menu', exact: true }).click();
        const tab = page.getByRole('button', { name: 'CheckUser', exact: true });
        if (!await tab.isVisible()) await page.locator('summary').getByText('Aplicativo', { exact: true }).click();
        await tab.click();
      };
      await openCheckUser();
      await page.waitForSelector('.cu-apply');
      for(const skin of ['carbono','orbita','essencial']){
        if(mobile) await page.locator('#skinButton').tap(); else await page.locator('#skinButton').click();
        if(process.env.LUMEX_SHOTS && skin==='essencial') await page.screenshot({path:process.env.LUMEX_SHOTS+'/seletor-'+width+'.png'});
        await page.locator('[data-skin='+skin+']').click();
        await delay(200);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        if(process.env.LUMEX_SHOTS) await page.screenshot({path:process.env.LUMEX_SHOTS+'/checkuser_panel-'+skin+'-'+width+'.png',fullPage:true});
      }
      const control = page.getByRole('switch', { name: 'Permitir CheckUser no aplicativo' });
      const save = page.locator('.checkuser-form').getByRole('button', { name: 'Aplicar tema', exact: true });
      await control.waitFor();
      assert.equal(await control.isChecked(), false);
      const track = page.locator('.cu-switch-track');
      assert.ok(await track.isVisible());
      const thumb = () => track.evaluate(el => {
        const style = getComputedStyle(el, '::after');
        return { color: style.backgroundColor, position: Number.parseFloat(style.insetInlineStart) };
      });
      const off = await thumb();
      assert.equal(off.color, 'rgb(196, 203, 213)');
      await control.focus();
      await control.press('Space');
      assert.equal(await control.isChecked(), true);
      const on = await thumb();
      assert.equal(on.color, await page.locator('.eyebrow').evaluate(el => getComputedStyle(el).color));
      assert.ok(on.position > off.position);
      await page.locator('.checkuser-control > span').first().click();
      assert.equal(await control.isChecked(), false);
      assert.deepEqual(await thumb(), off);
      const help = page.getByText('Compatibilidade e funcionamento', { exact: true });
      assert.ok(!await page.getByText('SSH + BHTTP clássico', { exact: true }).isVisible());
      await help.click();
      assert.ok(await page.getByText('SSH + BHTTP clássico', { exact: true }).isVisible());
      await help.click();
      assert.match(await page.locator('.checkuser-card').textContent(), /aceita BHTTP v2/);
      assert.match(await page.locator('.checkuser-card').textContent(), /Não abre outra porta/);
      assert.equal(await save.isDisabled(), true);
      const lxproto = page.getByRole('textbox', { name: 'URL HTTPS do CheckUser' });
      const saveConfig = page.getByRole('button', { name: 'Salvar configuração', exact: true });
      assert.equal(await lxproto.inputValue(), '');
      await page.locator("#cuV2 summary").click();
      await page.locator("#cuApi").fill("https://vpn.example.org:2053/v2/account");
      await page.locator("#cuProfiles").fill("vps-1");
      await page.locator("#cuAuto").uncheck();
      await lxproto.fill('https://vpn.example.org:2053/v1/checkuser');
      await saveConfig.click();
      await page.getByText('Configuração do CheckUser salva.', { exact: true }).waitFor();
      await page.reload();
      await openCheckUser();
      assert.equal(await page.locator("#cuApi").inputValue(),"https://vpn.example.org:2053/v2/account");
      assert.equal(await page.locator("#cuProfiles").inputValue(),"vps-1");
      assert.equal(await page.locator("#cuAuto").isChecked(),false);
      assert.equal(await lxproto.inputValue(), 'https://vpn.example.org:2053/v1/checkuser');
      assert.equal(await control.isChecked(), false);
      await lxproto.fill('');
      await saveConfig.click();
      await save.waitFor();
      assert.equal(await lxproto.inputValue(), '');
      const styles = page.getByRole('group', { name: 'Estilo do aviso', exact: true });
      const preview = page.locator('.cu-preview');
      const picked = preset => styles.locator('[data-cu-preset="' + preset + '"]');
      assert.equal(await styles.getByRole('button').count(), 5);
      for (const style of ['default', 'aurora', 'cartao_lx', 'orbita', 'custom']) {
        assert.ok(await picked(style).isVisible());
      }
      assert.equal(await picked(width === 390 ? 'default' : 'custom').getAttribute('aria-pressed'), 'true');
      assert.equal(await picked('custom').getAttribute('aria-expanded'), 'false');
      for (const [style, label] of [['default', 'CheckUser LumeX'], ['aurora', 'Conectado'], ['cartao_lx', 'Minha conta'], ['orbita', 'Conta conectada']]) {
        await picked(style).click();
        assert.equal(await picked(style).getAttribute('aria-pressed'), 'true');
        assert.equal(await styles.locator('[aria-pressed=true]').count(), 1);
        assert.equal(await preview.getAttribute('data-preset'), style);
        await preview.getByText(label, { exact: true }).waitFor();
        assert.ok(!await page.getByLabel('Fonte', { exact: true }).isVisible());
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      }
      await picked('custom').click();
      assert.equal(await picked('custom').getAttribute('aria-expanded'), 'true');
      const font = page.getByLabel('Fonte', { exact: true });
      assert.equal(await font.locator('option').count(), 5);
      await font.selectOption(width === 390 ? 'serif' : 'mono');
      await page.locator('#checkuserWidth').fill('91');
      await page.locator('#checkuserHeight').fill('340');
      await page.getByLabel('Data de vencimento', { exact: true }).fill('#ffaa66');
      await page.getByLabel('Nome do usuário', { exact: true }).fill('#eeccee');
      assert.equal(await preview.locator('.cu-date').evaluate(el => getComputedStyle(el).color), 'rgb(255, 170, 102)');
      assert.equal(await preview.locator('.cu-user').evaluate(el => getComputedStyle(el).color), 'rgb(238, 204, 238)');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      const previous = await (await context.request.get(origin + '/api/checkuser')).json();
      await page.locator('.cu-custom').getByRole('button', { name: 'OK', exact: true }).click();
      assert.equal(await picked('custom').getAttribute('aria-expanded'), 'false');
      assert.ok(!await font.isVisible());
      assert.ok(await preview.isVisible());
      assert.equal(await preview.getAttribute('data-preset'), 'custom');
      assert.equal(await preview.locator('.cu-date').evaluate(el => getComputedStyle(el).color), 'rgb(255, 170, 102)');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'checkuserPreviewTitle');
      const unchanged = await (await context.request.get(origin + '/api/checkuser')).json();
      assert.deepEqual(unchanged, previous, 'OK recolhe sem gravar');
      await control.check();
      await save.click();
      await page.getByText('Status: ativado', { exact: true }).waitFor();
      await page.reload();
      await openCheckUser();
      await control.waitFor();
      assert.equal(await control.isChecked(), true);
      assert.deepEqual(await thumb(), on);
      assert.equal(await picked('custom').getAttribute('aria-pressed'), 'true');
      assert.ok(!await font.isVisible());
      await picked('custom').click();
      assert.equal(await font.inputValue(), width === 390 ? 'serif' : 'mono');
      assert.equal(await page.locator('#checkuserWidth').inputValue(), '91');
      assert.equal(await page.locator('#checkuserHeight').inputValue(), '340');
      assert.equal(await page.getByLabel('Data de vencimento', { exact: true }).inputValue(), '#ffaa66');
      await control.uncheck();
      await save.click();
      await page.getByText('Status: desativado', { exact: true }).waitFor();
      assert.equal(await picked('custom').getAttribute('aria-pressed'), 'true');
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('CheckUser: estilos, personalização, prévia ao vivo e persistência verificados em 320, 390 e 1366 px.');
  } finally {
    await browser?.close();
    child.kill();
    await once(child, 'exit').catch(() => {});
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
