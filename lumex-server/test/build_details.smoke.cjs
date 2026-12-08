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
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'lumex-build-panel-'));
  const keys=path.join(d,'keys'),certs=path.join(d,'certs'),data=path.join(d,'data');
  for(const dir of [keys,certs,data])fs.mkdirSync(dir);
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
    const context=await browser.newContext({viewport:{width:980,height:810}});
    const page=await context.newPage();
    page.setDefaultTimeout(9000);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    const login=await context.request.post(origin+'/api/auth/login',{data:{username:'admin',password:'senha-fixture-apenas'}});
    assert.equal(login.status(),200);
    let job = null;
    await context.route('**/api/build-info', route => route.fulfill({json:{
      host:'vpn.example.test',grpcPort:8443,ready:true,buildReady:true,
      requirements:{compiler:true,baseApk:true,signing:true,validHost:true},
    }}));
    await context.route(/\/api\/build(?:\/.*)?$/, route => {
      const endpoint = new URL(route.request().url()).pathname;
      if(endpoint==='/api/build/current')return route.fulfill({json:{job}});
      if(endpoint.endsWith('/download'))return route.fulfill({
        headers:{'content-disposition':'attachment; filename="LumeX-VPN.apk"'},
        contentType:'application/vnd.android.package-archive',body:'APK fixture',
      });
      if(route.request().method()==='POST'){
        job={id:'fixture',status:'running',log:'Verificando assinatura…'};
        return route.fulfill({json:{id:job.id}});
      }
      return route.fulfill({json:job});
    });
    const buildTab=page.locator('button[data-file="build"]');
    const details=page.locator('#buildDetails');
    const summary=details.locator('summary');
    const log=page.locator('#buildLog');
    const progress=page.locator('#buildProgress');
    async function enterBuild(){
      await buildTab.click();
      await progress.waitFor();
    }
    await page.goto(origin);
    await enterBuild();
    assert.equal(await details.isVisible(),false);
    await page.locator('#generateApk').click();
    await log.filter({hasText:'Verificando assinatura…'}).waitFor();
    assert.equal(await details.getAttribute('open'),'');
    job={...job,status:'done',log:'Assinatura verificada.',downloadUrl:'/api/build/fixture/download'};
    await page.getByText('Build concluído.',{exact:true}).waitFor();
    assert.equal(await log.isVisible(),false);
    await summary.focus();
    await page.keyboard.press('Enter');
    await log.filter({hasText:'Assinatura verificada.'}).waitFor();
    const [download]=await Promise.all([
      page.waitForEvent('download'),page.locator('#downloadBuildApk').click(),
    ]);
    assert.equal(download.suggestedFilename(),'LumeX-VPN.apk');
    assert.equal(await log.isVisible(),false);
    assert.equal(await page.locator('#downloadBuildApk').isVisible(),true);

    await summary.click();
    assert.equal(await log.isVisible(),true);
    await page.locator('#tabs summary').filter({hasText:'Administração'}).click();
    const logout=page.waitForResponse(r=>r.url().endsWith('/api/auth/logout')&&r.request().method()==='POST');
    await page.locator('#logout').click();
    assert.equal((await logout).status(),200);
    await page.locator('#loginForm').waitFor();
    await page.locator('#user').fill('admin');
    await page.locator('#pass').fill('senha-fixture-apenas');
    await page.getByRole('button',{name:'Entrar no painel'}).click();
    await enterBuild();
    await page.locator('#downloadBuildApk').waitFor();
    assert.equal(await log.isVisible(),false);

    await page.locator('#generateApk').click();
    await log.filter({hasText:'Verificando assinatura…'}).waitFor();
    await summary.click();
    assert.equal(await log.isVisible(),false);
    job={...job,status:'failed',error:'Erro de teste',log:'Erro do compilador'};
    await progress.filter({hasText:'Falha: Erro de teste'}).waitFor();
    assert.equal(await log.isVisible(),true);
    assert.equal(await page.locator('#downloadBuildApk').isVisible(),false);
    await page.reload();
    await enterBuild();
    await progress.filter({hasText:'Falha: Erro de teste'}).waitFor();
    assert.equal(await log.isVisible(),false);
    await summary.click();
    await log.filter({hasText:'Erro do compilador'}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('Painel: log recolhido após conclusão, download e login; falhas disponíveis para diagnóstico.');
  }finally{
    if(browser)await browser.close();
    child.kill();
    fs.rmSync(d,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
