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
    const height=Number(process.env.LUMEX_TEST_HEIGHT)||810;
    const context=await browser.newContext({viewport:{width,height},isMobile:width<700,hasTouch:width<700,colorScheme:width<700?'dark':'light'});
    const page=await context.newPage();
    page.setDefaultTimeout(9000);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    const login=await context.request.post(origin+'/api/auth/login',{data:{username:'admin',password:'senha-fixture-apenas'}});
    assert.equal(login.status(),200);
    await page.goto(origin);
    async function openCategories() {
      if (width<700) await page.locator('#menuToggle').click();
      const menu=page.locator('#tabs details').filter({has:page.locator('[data-file="categories"]')});
      if(await menu.getAttribute('open')===null) await menu.locator('summary').click();
      await menu.locator('[data-file="categories"]').click();
    }
    await openCategories();
    const cards=page.locator('.category-card');
    const first=page.getByRole('article',{name:'Original',exact:true});
    await first.waitFor();
    assert.equal(await cards.count(),1);
    const actions=page.locator('#categoryActions');
    await actions.locator('summary').click();
    const menuBounds=await actions.locator('div').boundingBox();
    assert(menuBounds && menuBounds.x>=0 && menuBounds.x+menuBounds.width<=width+1);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
    assert(await actions.getByRole('button',{name:'Restaurar backup'}).isVisible());
    await actions.locator('summary').click();
    assert.equal(await page.locator('#categoryTotal').textContent(),'1 categoria');
    assert.equal(await page.locator('#categoryActive').textContent(),'1 ativa');
    assert.equal(await page.locator('#categoryInactive').textContent(),'0 desativadas');
    assert(await page.getByRole('heading',{name:/Lista de categorias/}).isVisible());
    const guide=page.locator('#categoryGuide');
    await guide.locator('summary').click();
    assert(await guide.getByText(/Vincule as conexões/).isVisible());
    await guide.locator('summary').click();
    const filter=page.getByRole('combobox',{name:'Filtrar categorias por status'});
    await filter.selectOption('inactive');
    assert.equal(await cards.count(),0);
    assert(await page.getByText('Nada encontrado',{exact:true}).isVisible());
    assert.equal(await page.locator('#categoryTotal').textContent(),'1 categoria');
    await filter.selectOption('active');
    assert.equal(await cards.count(),1);
    assert(await first.getByText('#145EA7CC',{exact:true}).isVisible());
    assert.equal(await page.locator('#save').isVisible(),false);
    const fresh=()=>JSON.parse(fs.readFileSync(path.join(data,'categories.json'),'utf8'));
    const dlg=page.locator('#categoryDialog');
    const hex=dlg.getByRole('textbox',{name:/Cor da categoria/});
    const name=dlg.getByRole('textbox',{name:'Nome',exact:true});
    const submit=dlg.getByRole('button',{name:'Criar categoria',exact:true});

    await page.getByRole('button',{name:'+ Nova categoria',exact:true}).click();
    await dlg.getByRole('heading',{name:'Nova categoria'}).waitFor();
    assert.equal(await name.inputValue(),'');
    const viewportFit=()=>page.waitForFunction(()=>{
      const view=window.visualViewport;
      const dialog=document.querySelector('#categoryDialog');
      const inside=(rect)=>rect.left>=view.offsetLeft-1 && rect.right<=view.offsetLeft+view.width+1
        && rect.top>=view.offsetTop-1 && rect.bottom<=view.offsetTop+view.height+1;
      return dialog.open && [dialog, ...dialog.querySelectorAll('.modal-head button, .modal-foot button')]
        .every(el=>inside(el.getBoundingClientRect()));
    });
    await viewportFit();
    if(width<700){
      const cdp=await context.newCDPSession(page);
      await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:1.35});
      await page.waitForFunction(()=>visualViewport.scale>1.2);
      await viewportFit();
      await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:1});
      await page.waitForFunction(()=>visualViewport.scale<1.05);
      await name.focus();
      await page.setViewportSize({width,height:Math.round(height*0.57)});
      await viewportFit();
      const inner=await dlg.locator('.modal-body').evaluate(el=>({client:el.clientHeight,scroll:el.scrollHeight,w:el.clientWidth,sw:el.scrollWidth}));
      assert(inner.client>0 && inner.scroll>inner.client && inner.sw<=inner.w+1);
      await page.setViewportSize({width,height});
      await viewportFit();
    }
    await name.fill('Rascunho');
    await dlg.getByRole('button',{name:'Verde',exact:true}).click();
    assert.equal(await hex.inputValue(),'#14A678');
    assert.equal(await cards.count(),1);
    assert.deepEqual(fresh(),[old]);
    await dlg.getByRole('button',{name:'Cancelar'}).click();
    await dlg.waitFor({state:'hidden'});
    assert.equal(await cards.count(),1);
    assert.deepEqual(fresh(),[old]);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'add');

    await page.locator('#add').click();
    await name.fill('Premium');
    await dlg.getByRole('button',{name:'Roxo',exact:true}).click();
    assert.equal(await hex.inputValue(),'#895BDB');
    await dlg.getByRole('slider',{name:'Opacidade'}).press('Home');
    assert.equal(await hex.inputValue(),'#895BDB00');
    await dlg.getByRole('slider',{name:'Opacidade'}).press('End');
    const pad=dlg.locator('.category-sv');
    if (width<700) await pad.tap({position:{x:20,y:25}});
    else await pad.click({position:{x:20,y:25}});
    assert.notEqual(await hex.inputValue(),'#895BDB');
    await hex.fill('não é cor');
    await submit.click();
    assert.equal(await hex.getAttribute('aria-invalid'),'true');
    assert.deepEqual(fresh(),[old]);
    await hex.fill('#EB11FF80');
    await dlg.getByRole('combobox',{name:'Status'}).selectOption('INACTIVE');
    assert.equal(await dlg.getByRole('slider',{name:'Opacidade'}).inputValue(),'128');
    if(process.env.LUMEX_TEST_SCREENSHOT)await page.screenshot({path:process.env.LUMEX_TEST_SCREENSHOT});

    // An unsuccessful save must keep the modal and draft, without touching the list.
    await page.route('**/api/categories', async (route) => {
      if (route.request().method()==='PUT') {
        assert.equal(fresh().length,1);
        await route.fulfill({status:500,json:{error:'falha simulada'}});
      } else await route.continue();
    });
    await submit.click();
    await dlg.getByRole('alert').getByText(/falha simulada/).waitFor();
    assert.equal(await name.inputValue(),'Premium');
    assert.equal(await cards.count(),1);
    assert.deepEqual(fresh(),[old]);
    await page.unroute('**/api/categories');
    await submit.click();
    await dlg.waitFor({state:'hidden'});
    const premium=page.getByRole('article',{name:'Premium',exact:true});
    await premium.waitFor();
    if(process.env.LUMEX_TEST_LIST_SCREENSHOT)await page.screenshot({path:process.env.LUMEX_TEST_LIST_SCREENSHOT});
    assert.equal(fresh().length,2);
    assert.equal(await filter.inputValue(),'');
    assert.equal(await page.locator('#categoryActive').textContent(),'1 ativa');
    assert.equal(await page.locator('#categoryInactive').textContent(),'1 desativada');
    await filter.selectOption('inactive');
    assert.equal(await cards.count(),1);
    assert(await premium.isVisible());
    await filter.selectOption('');
    await page.getByPlaceholder('Pesquisar categorias').fill('Original');
    assert.equal(await cards.count(),1);
    await page.getByPlaceholder('Pesquisar categorias').clear();
    assert.equal(await cards.count(),2);
    if(process.env.LUMEX_OVERVIEW_SCREENSHOT)await page.screenshot({path:process.env.LUMEX_OVERVIEW_SCREENSHOT,fullPage:true,animations:'disabled'});
    assert(await premium.getByText('#EB11FF80',{exact:true}).isVisible());
    assert.equal(fresh()[1].color,'#EB11FF80');
    assert.equal(fresh()[1].sorter,2);

    await premium.getByRole('button',{name:'Editar Premium'}).click();
    await hex.fill('#145EA7CC');
    await dlg.getByRole('combobox',{name:'Status'}).selectOption('INACTIVE');
    await dlg.getByRole('button',{name:'Salvar categoria'}).click();
    await dlg.waitFor({state:'hidden'});
    assert.equal(await premium.getByRole('switch').getAttribute('aria-checked'),'false');
    assert.equal(fresh()[1].color,'#145EA7CC');
    await premium.getByRole('switch').click();
    await page.waitForFunction(()=>document.querySelector('[aria-label="Ativar Premium"]')?.getAttribute('aria-checked')==='true');

    await premium.getByRole('button',{name:'Subir Premium'}).click();
    await page.waitForFunction(()=>document.querySelector('.category-card h3')?.textContent==='Premium');
    assert.deepEqual(fresh().map(r=>[r.name,r.sorter]),[['Premium',1],['Original',2]]);
    await page.getByRole('checkbox',{name:/Selecionar tudo/}).check();
    await page.getByRole('button',{name:'Desativar',exact:true}).click();
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('.category-card [role="switch"]')).every(x=>x.getAttribute('aria-checked')==='false'));
    assert(fresh().every(r=>r.status==='INACTIVE'));

    await page.reload();
    await openCategories();
    await premium.waitFor();
    assert.equal(await premium.getByRole('switch').getAttribute('aria-checked'),'false');
    page.once('dialog',dialog=>dialog.dismiss());
    await premium.getByRole('button',{name:'Excluir Premium'}).click();
    assert.equal(fresh().length,2);
    page.once('dialog',dialog=>dialog.accept());
    await premium.getByRole('button',{name:'Excluir Premium'}).click();
    await premium.waitFor({state:'hidden'});
    assert.deepEqual(fresh().map(r=>r.name),['Original']);
    // A stale panel must not overwrite a category from a parallel session.
    const parallel=await context.request.get(origin+'/api/categories');
    const snapshot=await parallel.json();
    const update=await context.request.put(origin+'/api/categories',{
      headers:{'If-Match':'"'+snapshot.revision+'"'},
      data:{data:[{...snapshot.data[0],name:'Atualizada por outra sessão'}]},
    });
    assert.equal(update.status(),200);
    await page.locator('#add').click();
    await name.fill('Rascunho após conflito');
    await submit.click();
    await dlg.getByText(/Outra sessão alterou/).waitFor();
    assert.equal(await name.inputValue(),'Rascunho após conflito');
    assert.deepEqual(fresh().map(r=>r.name),['Atualizada por outra sessão']);
    await page.keyboard.press('Escape');
    await dlg.waitFor({state:'hidden'});
    await page.locator('#categoryActions summary').click();
    await page.getByRole('button',{name:'Atualizar',exact:true}).click();
    await page.getByRole('article',{name:'Atualizada por outra sessão',exact:true}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('Categorias: janela, cancelar, salvar, paleta, edição, ordem, seleção e exclusão verificadas em '+width+'x'+height+' px.');
  }finally{
    if(browser)await browser.close();
    child.kill();
    fs.rmSync(d,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
