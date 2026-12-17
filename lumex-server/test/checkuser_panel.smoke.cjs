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
    for (const width of [390, 1366]) {
      const mobile = width < 900;
      const context = await browser.newContext({ viewport: { width, height: 810 }, isMobile: mobile, hasTouch: mobile });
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
      const control = page.getByRole('switch', { name: 'Permitir CheckUser no aplicativo' });
      const save = page.locator('.checkuser-form').getByRole('button', { name: 'Salvar' });
      await control.waitFor();
      assert.equal(await control.isChecked(), false);
      assert.ok(await page.getByText('SSH + BHTTP clássico', { exact: true }).isVisible());
      assert.match(await page.locator('.checkuser-card').textContent(), /BHTTP v2 não é compatível/);
      assert.match(await page.locator('.checkuser-card').textContent(), /Não abre outra porta/);
      assert.equal(await save.isDisabled(), true);
      const styles = page.getByLabel('Estilo do aviso');
      const preview = page.locator('.cu-preview');
      assert.equal(await styles.inputValue(), width === 390 ? 'default' : 'custom');
      for (const [style, label] of [['aurora', 'Conectado'], ['cartao_lx', 'Minha conta'], ['orbita', 'Conta conectada']]) {
        await styles.selectOption(style);
        assert.equal(await preview.getAttribute('data-preset'), style);
        await preview.getByText(label, { exact: true }).waitFor();
        assert.ok(!await page.getByLabel('Fonte', { exact: true }).isVisible());
      }
      await styles.selectOption('custom');
      const font = page.getByLabel('Fonte', { exact: true });
      assert.equal(await font.locator('option').count(), 5);
      await font.selectOption('serif');
      await page.locator('#checkuserWidth').fill('91');
      await page.locator('#checkuserHeight').fill('340');
      await page.getByLabel('Data de vencimento', { exact: true }).fill('#ffaa66');
      await page.getByLabel('Nome do usuário', { exact: true }).fill('#eeccee');
      assert.equal(await preview.locator('.cu-date').evaluate(el => getComputedStyle(el).color), 'rgb(255, 170, 102)');
      assert.equal(await preview.locator('.cu-user').evaluate(el => getComputedStyle(el).color), 'rgb(238, 204, 238)');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      await control.check();
      await save.click();
      await page.getByText('Status: ativado', { exact: true }).waitFor();
      await page.reload();
      await openCheckUser();
      await control.waitFor();
      assert.equal(await control.isChecked(), true);
      assert.equal(await styles.inputValue(), 'custom');
      assert.equal(await font.inputValue(), 'serif');
      assert.equal(await page.locator('#checkuserWidth').inputValue(), '91');
      assert.equal(await page.locator('#checkuserHeight').inputValue(), '340');
      assert.equal(await page.getByLabel('Data de vencimento', { exact: true }).inputValue(), '#ffaa66');
      await control.uncheck();
      await save.click();
      await page.getByText('Status: desativado', { exact: true }).waitFor();
      assert.equal(await styles.inputValue(), 'custom');
      assert.deepEqual(errors, []);
      await context.close();
    }
    console.log('CheckUser: estilos, personalização, prévia ao vivo e persistência verificados em 390 e 1366 px.');
  } finally {
    await browser?.close();
    child.kill();
    await once(child, 'exit').catch(() => {});
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
