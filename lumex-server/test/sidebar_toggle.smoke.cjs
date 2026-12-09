'use strict';
const assert=require('node:assert/strict');
const { chromium }=require('playwright-core');
const fs=require('fs');
const os=require('os');
const path=require('path');
const net=require('net');
const { spawn }=require('child_process');
const { once }=require('events');
const { setTimeout: delay }=require('timers/promises');
const { ensureReplyKey }=require('../src/reply_keys');

async function port(){
  const s=net.createServer().listen(0,'127.0.0.1');await once(s,'listening');
  const {port}=s.address();await new Promise(resolve=>s.close(resolve));return port;
}
(async()=>{
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'lumex-category-panel-'));
  const keys=path.join(d,'keys'),certs=path.join(d,'certs'),data=path.join(d,'data');
  for(const dir of [keys,certs,data])fs.mkdirSync(dir);
  const old={id:12,name:'Original',color:'#145EA7CC',sorter:1,status:'ACTIVE'};
  fs.writeFileSync(path.join(data,'categories.json'),JSON.stringify([old]));
  ensureReplyKey(keys,certs);
  const origin='http://127.0.0.1:'+await port();
  const child=spawn(process.execPath,[path.join(__dirname,'../src/server.js')],{env:{
    ...Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('DT_'))),
    DT_KEYS_DIR:keys,DT_CERTS_DIR:certs,DT_DATA_DIR:data,DT_PANEL_PORT:new URL(origin).port,
    DT_PANEL_PASS:'senha-fixture-apenas',DT_GRPC_PORT:'0',DT_TLS:'0',
  }});
  let browser;
  try{
    for(let i=0;i<40;i++){
      if((await fetch(origin+'/readyz').catch(()=>null))?.status===204)break;
      await delay(100);
    }
    const lambda=require('@sparticuz/chromium').default;
    browser=await chromium.launch({executablePath:await lambda.executablePath(),args:lambda.args,headless:true});
    const width=Number(process.env.LUMEX_TEST_WIDTH)||390;
    const height=Number(process.env.LUMEX_TEST_HEIGHT)||810;
    const context=await browser.newContext({viewport:{width,height},isMobile:width<700,hasTouch:width<700,colorScheme:width<700?'dark':'light'});
    const page=await context.newPage();
    page.setDefaultTimeout(9000);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    const login=await context.request.post(origin+'/api/auth/login',{data:{username:'admin',password:'senha-fixture-apenas'}});
    assert.equal(login.status(),200);
    await page.goto(origin);
    const toggle=page.locator('#menuToggle');
    const open=page.getByRole('button',{name:'Abrir menu',exact:true});
    const close=page.getByRole('button',{name:'Fechar menu',exact:true});
    const drawer=page.locator('#sidebar');
    await open.waitFor();
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    assert(await drawer.evaluate(el=>el.inert));
    const originalButton=await toggle.elementHandle();
    for(let i=0;i<3;i++){
      await open.tap();
      await close.waitFor();
      assert.equal(await toggle.getAttribute('aria-expanded'),'true');
      assert.equal(await drawer.locator('#menuToggle').count(),1);
      assert(await toggle.evaluate((el,original)=>el===original,originalButton));
      assert.equal(await toggle.locator('.menu-close').evaluate(el=>getComputedStyle(el).display),'inline');
      assert.equal(await toggle.locator('.menu-bars').evaluate(el=>getComputedStyle(el).display),'none');
      assert(await page.locator('.workspace').evaluate(el=>el.inert));
      await close.tap();
      await open.waitFor();
      assert.equal(await toggle.getAttribute('aria-expanded'),'false');
      assert.equal(await page.evaluate(()=>document.activeElement.id),'menuToggle');
      assert(!(await page.locator('.workspace').evaluate(el=>el.inert)));
    }
    await open.press('Enter');
    await close.waitFor();
    await page.keyboard.press('Escape');
    await open.waitFor();
    await open.tap();
    await close.waitFor();
    await page.locator('#sidebarOverlay').tap({position:{x:width-8,y:100}});
    await open.waitFor();

    await open.tap();
    const cats=page.locator('[data-file="categories"]');
    const nav=page.locator('#tabs details').filter({has:cats});
    await nav.locator('summary').tap();
    await cats.tap();
    await page.getByRole('heading',{name:'Categorias',exact:true,level:1}).waitFor();
    await open.waitFor();

    await open.tap();
    await close.waitFor();
    await page.setViewportSize({width:1000,height:height});
    await toggle.waitFor({state:'hidden'});
    assert(!(await drawer.evaluate(el=>el.inert)));
    assert(!(await page.locator('.workspace').evaluate(el=>el.inert)));
    assert(!(await page.locator('#sidebarOverlay').isVisible()));
    await page.setViewportSize({width,height});
    await open.waitFor();
    assert(await drawer.evaluate(el=>el.inert));
    assert.deepEqual(errors,[]);
    console.log('Menu: abre e recolhe com o mesmo botão, Esc, toque fora, navegação e mudança de largura.');
  }finally{
    if(browser)await browser.close();
    child.kill();
    fs.rmSync(d,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
