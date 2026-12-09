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
    const width=Number(process.env.LUMEX_TEST_WIDTH)||980;
    const context=await browser.newContext({viewport:{width,height:810},isMobile:width<700,hasTouch:width<700,colorScheme:width<700?'dark':'light'});
    const page=await context.newPage();
    page.setDefaultTimeout(9000);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    const login=await context.request.post(origin+'/api/auth/login',{data:{username:'admin',password:'senha-fixture-apenas'}});
    assert.equal(login.status(),200);
    await page.goto(origin);
    if (width < 700) await page.locator('#menuToggle').click();
    await page.locator('#tabs details').filter({has:page.locator('[data-file="categories"]')}).locator('summary').click();
    await page.locator('[data-file="categories"]').click();
    const card=page.locator('.card.gen').first();
    await card.getByRole('button',{name:'Expandir'}).click();
    const first=card.getByRole('textbox',{name:/Cor da categoria/});
    assert.equal(await first.inputValue(),'#145EA7CC');
    const picker=card.locator('.category-palette');
    const bounds=await picker.boundingBox();
    assert(bounds&&bounds.x>=0&&bounds.x+bounds.width<=width);
    assert.equal(await picker.getByRole('slider',{name:'Opacidade'}).inputValue(),'204');

    const fresh=async()=>JSON.parse(fs.readFileSync(path.join(data,'categories.json'),'utf8'));
    await first.fill('não é cor');
    await page.locator('#save').click();
    assert.equal(await first.getAttribute('aria-invalid'),'true');
    assert.deepEqual(await fresh(),[old]);
    await card.getByRole('button',{name:'Verde',exact:true}).click();
    assert.equal(await first.inputValue(),'#14A678');
    await picker.getByRole('slider',{name:'Opacidade'}).press('Home');
    assert.equal(await first.inputValue(),'#14A67800');
    await picker.getByRole('slider',{name:'Opacidade'}).press('End');
    assert.equal(await first.inputValue(),'#14A678');
    await picker.getByRole('slider',{name:'Matiz'}).press('Home');
    assert.equal(await first.inputValue(),'#A61414');
    const pad=picker.locator('.category-sv');
    if (width<700) await pad.tap({position:{x:20,y:25}});
    else await pad.click({position:{x:20,y:25}});
    assert.notEqual(await first.inputValue(),'#A61414');
    await first.fill('#145EA7CC');
    assert.equal(await picker.getByRole('slider',{name:'Opacidade'}).inputValue(),'204');

    await page.locator('#add').click();
    const added=page.locator('.card.gen').last();
    assert(await added.getByText('Nova categoria',{exact:true}).isVisible());
    const second=added.getByRole('textbox',{name:/Cor da categoria/});
    assert.equal(await second.inputValue(),'#5B8CFF');
    await added.getByRole('button',{name:'Roxo',exact:true}).click();
    assert.equal(await second.inputValue(),'#895BDB');
    assert.equal(await card.locator('[data-kind=category-color]').inputValue(),'#145EA7CC');
    if(process.env.LUMEX_TEST_SCREENSHOT)await added.screenshot({path:process.env.LUMEX_TEST_SCREENSHOT});

    await page.locator('#save').click();
    await page.getByText(/Salvo no servidor: 2 itens/).waitFor();
    assert.deepEqual((await fresh()).map(({name,color})=>({name,color})),[
      {name:'Original',color:'#145EA7CC'},{name:'Nova categoria',color:'#895BDB'},
    ]);
    await page.reload();
    if (width<700) await page.locator('#menuToggle').click();
    const menu=page.locator('#tabs details').filter({has:page.locator('[data-file="categories"]')});
    if(await menu.getAttribute('open')===null) await menu.locator('summary').click();
    await menu.locator('[data-file="categories"]').click();
    await page.locator('.card.gen').last().getByRole('button',{name:'Expandir'}).click();
    assert.equal(await second.inputValue(),'#895BDB');
    assert.deepEqual(errors,[]);
    console.log('Paleta: edição, nova categoria, opacidade, teclado, persistência e largura '+width+' passaram no Chromium.');
  }finally{
    if(browser)await browser.close();
    child.kill();
    fs.rmSync(d,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
