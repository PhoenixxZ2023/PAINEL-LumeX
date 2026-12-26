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
    {id:1,name:'Vivo Tim',mode:'SSH_BHTTP',sorter:1,status:'ACTIVE',category_id:12,server:{host:'vps.example.test',port:80},auth:{username:'fixture-user',password:'fixture-secret'}},
    {id:2,name:'Premium',mode:'SSH_HCR2',sorter:2,status:'ACTIVE',category_id:12,server:{host:'relay.example.test',port:80},hcr_transport:'plain'},
    {id:3,name:'XRay',mode:'V2RAY',sorter:1,status:'INACTIVE',category_id:22,server:{host:'secret://fixture-uri@hidden.example.test'}},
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
    const width=Number(process.env.LUMEX_TEST_WIDTH)||980;
    const context=await browser.newContext({viewport:{width,height:810},isMobile:width<700,hasTouch:width<700,colorScheme:width<700?'dark':'light'});
    const page=await context.newPage();
    page.setDefaultTimeout(9000);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    const login=await context.request.post(origin+'/api/auth/login',{data:{username:'admin',password:'senha-fixture-apenas'}});
    assert.equal(login.status(),200);
    await page.goto(origin);
    async function openConnections() {
      if (width<700) await page.locator('#menuToggle').click();
      const tab=page.locator('[data-file="configs"]');
      const section=page.locator('#tabs details').filter({has:tab});
      if(await section.getAttribute('open')===null) await section.locator('summary').click();
      await tab.click();
    }
    await openConnections();
    const cards=page.locator('.connection-card');
    const vivo=page.getByRole('article',{name:'Vivo Tim',exact:true});
    const premium=page.getByRole('article',{name:'Premium',exact:true});
    const xray=page.getByRole('article',{name:'XRay',exact:true});
    await vivo.waitFor();
    assert.equal(await cards.count(),3);
    assert.equal(await page.locator('#connTotal').textContent(),'3 configurações');
    assert.equal(await page.locator('#connActive').textContent(),'2 ativas na lista');
    assert.equal(await page.locator('#connCats').textContent(),'2 categorias');
    assert(await vivo.getByText('vps.example.test:80',{exact:true}).isVisible());
    assert(await premium.getByText('HCR 2.0 · plain',{exact:true}).isVisible());
    assert(!(await xray.textContent()).includes('fixture-uri'));
    assert(!(await vivo.textContent()).includes('fixture-secret'));
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
    if(process.env.LUMEX_TEST_SCREENSHOT)await page.screenshot({path:process.env.LUMEX_TEST_SCREENSHOT,fullPage:true,animations:"disabled"});

    await page.locator('#connectionGuide summary').click();
    assert(await page.getByText(/Use as setas para organizar/).isVisible());
    await page.locator('#connectionGuide summary').click();
    await page.locator('#connActions summary').click();
    assert(await page.getByRole('button',{name:'Exportar JSON',exact:true}).isVisible());
    await page.locator('#connActions summary').click();
    await page.locator('#add').click();
    await page.getByText('Cadastre uma nova conexão.').waitFor();
    await page.locator('#modeCurrent').click();
    for (const transport of ['TCP', 'BHTTP', 'XHTTP']) {
      assert(await page.getByRole('option', {name: 'LXTUNNEL · ' + transport, exact: true}).isVisible());
    }
    assert(await page.locator('#modeOptions').getByRole('option',{name:'SSH BHTTP',exact:true}).isVisible());
    await page.locator('#modeOptions').getByRole('option',{name:'SSH BHTTP v2',exact:true}).click();
    assert(await page.getByText('Servidor BHTTP v2',{exact:true}).isVisible());
    assert(await page.getByText('Fingerprint SHA256 da chave do servidor SSH',{exact:true}).isVisible());
    await page.locator('#modeCurrent').click();
    await page.locator('#modeOptions').getByRole('option',{name:'SlowDNS (DNSTT)',exact:true}).click();
    assert(await page.locator('#modal [data-k="public_key"]').isVisible());
    const pin = page.locator('#modal [data-k="ssh_fingerprint"]');
    assert(await pin.isVisible());
    await pin.fill('chave-invalida');
    await page.locator('#mSave').click();
    assert(await pin.isVisible(), 'fingerprint inválido não deve fechar o editor');
    assert.equal(await pin.evaluate(el => document.activeElement === el), true);
    await page.locator('#mClose').click();

    const search=page.getByPlaceholder('Pesquisar por nome');
    await search.fill('vivo');
    assert.equal(await cards.count(),1);
    await search.fill('fixture-user');
    assert.equal(await cards.count(),0);
    await search.clear();
    await page.locator('#connFilters summary').click();
    await page.getByRole('combobox',{name:'Status',exact:true}).selectOption('inactive');
    assert.equal(await cards.count(),1);
    assert(await xray.isVisible());
    await page.getByRole('button',{name:'Limpar filtros'}).click();
    await page.getByRole('combobox',{name:'Categoria',exact:true}).selectOption('12');
    assert.equal(await cards.count(),2);
    await page.getByRole('combobox',{name:'Protocolo',exact:true}).selectOption('SSH_HCR2');
    assert.equal(await cards.count(),1);
    assert(await premium.isVisible());
    await page.getByRole('button',{name:'Limpar filtros'}).click();
    await page.locator('#connFilters summary').click();

    await vivo.getByRole('button',{name:'Prévia de Vivo Tim'}).click();
    const preview=page.locator('#connectionPreview');
    assert(await preview.getByText('vps.example.test:80').isVisible());
    assert(!(await preview.textContent()).includes('fixture-secret'));
    await preview.getByRole('button',{name:'Fechar'}).click();
    await vivo.getByRole('button',{name:'Duplicar Vivo Tim'}).click();
    assert.equal(await page.getByRole('textbox',{name:'Nome da conexão'}).inputValue(),'Vivo Tim (cópia)');
    await page.locator('#mClose').click();
    assert.equal(await cards.count(),3);
    await vivo.getByRole('button',{name:'Editar Vivo Tim'}).click();
    assert.equal(await page.getByRole('textbox',{name:'Nome da conexão'}).inputValue(),'Vivo Tim');
    await page.locator('#mClose').click();

    await premium.getByRole('button',{name:'Subir Premium'}).click();
    assert.equal(await cards.first().getAttribute('aria-label'),'Premium');
    await vivo.getByRole('switch').click();
    assert.equal(await vivo.getByRole('switch').getAttribute('aria-checked'),'false');
    const fresh=()=>JSON.parse(fs.readFileSync(path.join(data,'configs.json'),'utf8'));
    assert.deepEqual(fresh(),configs);
    await page.locator('#save').click();
    await page.getByText(/Salvo no servidor: 3 itens/).waitFor();
    assert.deepEqual(fresh().map(r=>[r.mode,r.status,r.sorter]),[
      ['SSH_BHTTP','INACTIVE',2],['SSH_HCR2','ACTIVE',1],['V2RAY','INACTIVE',1],
    ]);
    assert.deepEqual(fresh()[0].auth,configs[0].auth);
    await page.getByRole('checkbox',{name:/Selecionar tudo/}).check();
    await page.getByRole('button',{name:'Ativar',exact:true}).click();
    await page.locator('#save').click();
    await page.waitForFunction(()=>document.querySelector('#count').textContent==='3 de 3 itens');
    assert(fresh().every(row=>row.status==='ACTIVE'));
    await page.locator('#add').click();
    await page.locator('#modeCurrent').click();
    await page.locator('#modeOptions').getByRole('option',{name:'SlowDNS (DNSTT)',exact:true}).click();
    await page.locator('#modal [data-k="name"]').fill('DNSTT fixture');
    await page.locator('#modal [data-k="server_host"]').fill('vpn.example.test');
    await page.locator('#modal [data-k="server_port"]').fill('22');
    await page.locator('#modal [data-k="public_key"]').fill('b'.repeat(64));
    await page.locator('#modal [data-k="ssh_fingerprint"]').fill(' SHA256:'+'A'.repeat(43)+' ');
    await page.locator('#mSave').click();
    await page.locator('#modal').waitFor({state:'hidden'});
    const saved = fresh().find(row => row.name === 'DNSTT fixture');
    assert.equal(saved.ssh_fingerprint,'SHA256:'+'A'.repeat(43));
    assert.equal(saved.public_key,'b'.repeat(64));
    await page.getByRole('button',{name:'Editar DNSTT fixture'}).click();
    assert.equal(await page.locator('#modal [data-k="ssh_fingerprint"]').inputValue(),saved.ssh_fingerprint);
    await page.locator('#mClose').click();
    await page.locator('#add').click();
    await page.locator('#modeCurrent').click();
    await page.locator('#modeOptions').getByRole('option',{name:'DRAGON DNSST',exact:true}).click();
    const dragonField = key => page.locator('#modal [data-k="' + key + '"]');
    await dragonField('name').fill('Dragon fixture');
    await dragonField('resolver').fill('999.0.0.1');
    await dragonField('nameserver').fill('dns.example.test');
    await dragonField('public_key').fill('c'.repeat(64));
    await dragonField('ssh_fingerprint').fill('SHA256:'+'B'.repeat(43));
    await page.locator('#mSave').click();
    assert(await dragonField('resolver').isVisible(), 'resolvedor inválido não deve salvar');
    assert.equal(await dragonField('resolver').evaluate(el => document.activeElement === el), true);
    await dragonField('resolver').fill('192.0.2.12:5353');
    await page.locator('#mSave').click();
    await page.locator('#modal').waitFor({state:'hidden'});
    const dragon = fresh().find(row => row.name === 'Dragon fixture');
    assert.equal(dragon.mode,'DRAGON_DNSST');
    assert.equal(dragon.resolver,'192.0.2.12:5353');
    assert.equal(dragon.public_key,'c'.repeat(64));
    assert.equal(dragon.ssh_fingerprint,'SHA256:'+'B'.repeat(43));
    assert(!Object.hasOwn(dragon,'auth'));
    await page.getByRole('button',{name:'Editar Dragon fixture'}).click();
    assert.equal(await dragonField('resolver').inputValue(),dragon.resolver);
    await page.locator('#mClose').click();
    assert.deepEqual(errors,[]);
    console.log('Conexões: resumo, busca, filtros, ações, prévia sem segredos, ordem e persistência em '+width+' px.');
  }finally{
    if(browser)await browser.close();
    child.kill();
    fs.rmSync(d,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
