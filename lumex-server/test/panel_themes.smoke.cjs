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
  const configs=[
    {id:1,name:'São Paulo 01',mode:'SSH_BHTTP',sorter:1,status:'ACTIVE',category_id:12,server:{host:'vps.example.test',port:80},auth:{username:'fixture-user',password:'fixture-secret'}},
    {id:2,name:'Fortaleza 02',mode:'SSH_HCR2',sorter:2,status:'ACTIVE',category_id:12,server:{host:'relay.example.test',port:80},hcr_transport:'plain'},
    {id:3,name:'Miami 01',mode:'V2RAY',sorter:1,status:'INACTIVE',category_id:22,server:{host:'secret://fixture-uri@hidden.example.test'}},
  ];
  fs.writeFileSync(path.join(data,'configs.json'),JSON.stringify(configs));
  fs.writeFileSync(path.join(data,'categories.json'),JSON.stringify([
    {id:12,name:'Banda larga',color:'#145EA7CC',sorter:1,status:'ACTIVE'},
    {id:22,name:'Fibra',color:'#895BDB',sorter:2,status:'ACTIVE'},
  ]));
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
    const context=await browser.newContext({viewport:{width:1440,height:940},colorScheme:'light'});
    const page=await context.newPage();
    page.setDefaultTimeout(6500);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(origin);
    await page.waitForSelector('#loginForm');
    await page.evaluate(()=>localStorage.setItem('lumex.panel.appearance','orbita'));
    await page.reload();
    const current=()=>page.evaluate(()=>document.documentElement.dataset.panelSkin);
    assert.equal(await current(),'orbita');
    await page.evaluate(()=>localStorage.removeItem('lumex.panel.appearance'));
    const anonymous=await context.request.get(origin+'/api/manage/summary');
    assert.equal(anonymous.status(),401);
    assert.equal(anonymous.headers()['cache-control'],'no-store');
    assert.equal((await context.request.post(origin+'/api/manage/publish',{data:{}})).status(),401);
    const login=await context.request.post(origin+'/api/auth/login',{data:{username:'admin',password:'senha-fixture-apenas'}});
    assert.equal(login.status(),200);
    await page.goto(origin);
    await page.waitForSelector('.web-profiles');
    assert.equal(await current(),'carbono');
    await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/configs')),page.click('[data-file="configs"]')]);
    await page.click('#releaseOpen');
    await page.waitForSelector('#relBody [data-op=draft]');
    page.on('dialog', d=>d.accept());
    await page.click('#relBody [data-op=draft]');
    await page.waitForSelector('#relBody [data-op=publish]');
    await page.click('#relBody [data-op=discard]');
    await page.waitForSelector('#relBody [data-op=publish]',{state:'detached'});
    await page.click('#releaseManager form button');
    const summary=async()=> (await context.request.get(origin+'/api/manage/summary')).json();
    const post=async(op,body,rev)=>context.request.post(origin+'/api/manage/'+op,{data:body,headers:{'If-Match':'"'+rev+'"'}});
    const initial=await summary();
    assert.equal((await post('draft',{id:null,rows:configs.slice(0,2)},initial.revision)).status(),200);
    const draftState=await summary();
    assert(!JSON.stringify(draftState).includes('fixture-secret'));
    const attempts=await Promise.all(Array.from({length:8},()=>
        post('publish',{id:draftState.draft.id},initial.revision)));
    assert.equal(attempts.filter(r=>r.status()===200).length,1);
    assert.equal(attempts.filter(r=>r.status()===412).length,7);
    for(let i=0;i<5;i++){
      const pages=await Promise.all(Array.from({length:20},()=>summary()));
      assert(pages.every(p=>p.history.length===1 && p.draft===null && p.revision===pages[0].revision));
    }
    console.log('Publicação simultânea e 100 leituras confirmadas');
    const published=await summary();
    assert.notEqual(initial.revision,published.revision);
    assert.equal((await post('restore',{id:published.history[0].id},initial.revision)).status(),412);
    assert.equal((await post('restore',{id:published.history[0].id},published.revision)).status(),200);
    assert((await summary()).audit.some(x=>x.action==='/api/manage/publish'));
    page.removeAllListeners('dialog');
    await page.click('[data-file="home"]');
    await page.waitForSelector('.web-profiles');
    const palettes=new Set();
    for(const skin of ['carbono','orbita','essencial']){
      await page.setViewportSize({width:1440,height:940});
      await page.locator('#skinButton').click();
      await page.locator('[data-skin='+skin+']').click();
      assert.equal(await current(),skin);
      await page.reload();
      await page.waitForSelector('.web-profiles');
      assert.equal(await current(),skin);
      assert.equal(await page.inputValue('#panelAppearance'),skin);
      assert.equal(await page.locator('.web-profiles tbody tr').count(),3);
      palettes.add(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--brand-rgb')));
      for(const width of [1440,900,390,320]){
        await page.setViewportSize({width,height:width>900?940:844});
        await delay(320);
        await page.locator('#skinButton').click();
        assert.equal(await page.locator('#skinPicker [aria-pressed=true]').getAttribute('data-skin'),skin);
        assert.ok(await page.locator('#skinPicker').evaluate(el=>el.scrollWidth<=el.clientWidth));
        if(process.env.LUMEX_SHOTS)await page.screenshot({path:path.join(process.env.LUMEX_SHOTS,'tema-'+skin+'-'+width+'.png')});
        if(width===390) await page.locator('#skinClose').click();
        else await page.keyboard.press('Escape');
        await page.waitForSelector('#skinPicker',{state:'hidden'});
        assert.equal(await current(),skin);
        if(process.env.LUMEX_SHOTS)await page.screenshot({path:path.join(process.env.LUMEX_SHOTS,skin+'-'+width+'.png'),fullPage:true});
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),skin+' '+width);
      }
    }
    assert.equal(palettes.size,3);
    await page.locator('.web-summary [data-section=configs]').click();
    await page.waitForSelector('.connection-card');
    assert.equal(await current(),'essencial');
    assert.equal(await page.locator('.connection-card').count(),3);
    assert.deepEqual(errors,[]);
    console.log('OK 3 temas, login, persistência e 4 larguras');
  }finally{
    if(browser)await browser.close();
    child.kill();
    fs.rmSync(d,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
