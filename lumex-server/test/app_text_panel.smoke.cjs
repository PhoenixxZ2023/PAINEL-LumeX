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
  const d=fs.mkdtempSync(path.join(os.tmpdir(),'lumex-text-panel-'));
  const keys=path.join(d,'keys'),certs=path.join(d,'certs'),data=path.join(d,'data');
  for(const dir of [keys,certs,data])fs.mkdirSync(dir);
  const old={label:'LBL_BTN_START',text:'Conectar agora'};
  fs.writeFileSync(path.join(data,'texts.json'),JSON.stringify([old]));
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
    await page.goto(origin);
    await page.locator('#tabs summary').filter({hasText:'Aplicativo'}).click();
    await page.locator('button[data-file="texts"]').click();
    await page.getByText('LBL_BTN_START',{exact:true}).waitFor();
    const image=page.locator('.brand img');
    assert.equal(await image.getAttribute('src'),'/lumex-sidebar-lx.svg');
    assert(await image.evaluate(x=>x.complete&&x.naturalWidth===42));
    assert(await page.getByRole('button',{name:'Importar JSON'}).isVisible());
    let preview='';
    page.once('dialog',async dialog=>{preview=dialog.message();await dialog.dismiss();});
    const importFile=()=>page.locator('#importFile').setInputFiles({
      name:'textos.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify([
        {label:'LBL_BTN_START',text:'INICIAR'},
        {label:'LBL_BTN_STOP',text:'PARAR'},
        {label:'LBL_RECORD',text:'REGISTRO'},
        {label:'LBL_STATE_CONNECTED',text:'Conexão ativa'},
        {label:'LBL_SERVERS',text:'Locais'},
        {label:'LBL_USERNAME',text:'<b>Invalid</b>'},
        {label:'UNSUPPORTED',text:'descartar'},
      ])),
    });
    await importFile();
    await page.waitForFunction(()=>document.querySelector('#importFile').value==='');
    assert.match(preview,/Desconectar: PARAR/);
    assert.match(preview,/Conectado: Conexão ativa/);
    assert.equal(await page.getByText('LBL_BTN_STOP',{exact:true}).count(),0);
    page.once('dialog',dialog=>dialog.accept());
    await importFile();
    await page.getByText('LBL_BTN_STOP',{exact:true}).waitFor();
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(data,'texts.json'),'utf8')),[old]);
    await page.locator('#save').click();
    for(let i=0;i<50&&JSON.parse(fs.readFileSync(path.join(data,'texts.json'),'utf8')).length!==5;i++)await delay(40);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(data,'texts.json'),'utf8')),[old,
      {label:'LBL_BTN_STOP',text:'PARAR'},{label:'LBL_RECORD',text:'REGISTRO'},
      {label:'LBL_STATE_CONNECTED',text:'Conexão ativa'},{label:'LBL_SERVERS',text:'Locais'}]);
    assert.deepEqual(errors,[]);
    if(process.env.LUMEX_TEST_SCREENSHOT)await page.screenshot({path:process.env.LUMEX_TEST_SCREENSHOT});
    console.log('Painel: logo LX, prévia, cancelar, salvar e preservar textos passaram no Chromium.');
  }finally{
    if(browser)await browser.close();
    child.kill();
    fs.rmSync(d,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
