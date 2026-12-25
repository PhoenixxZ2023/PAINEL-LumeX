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
    await page.route('https://icons.example.test/**',route=>{
      assert.equal(route.request().headers().referer,undefined);
      if(route.request().url().includes('missing'))return route.fulfill({status:404,body:''});
      return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAIAAAABaCAMAAABHRa6wAAABd1BMVEUWm1JCp0v/2zAanFGJukE8pUzx1zEYm1GAuEI3pE3k0zMXm1F3tUMyok3X0DUWm1Fus0UtoU7LzDdmsEYpoE+/yTlerkcln0+zxjpWrEginlCowzxPqkny0jTMt0OalFZncGk7UnofPoUVN4gfnVCdwD6toU8VN4lJqUrqzDd+gWAcnFCTvT/51zGUkFjZwD6zpUxQaaZfd65qgLRvhLZug7ZnfbJbc6xMZqUZO4v////Q1+eQoMdZcasvTZa+x95ofrMsS5Xh5fD9/v6FlsE0UplFYKFUbalrgbSMncW6xNz4+fvw8vdsgbQbPIwhQY9acqucqs38/P2dq80wTpZcdK21v9k2U5kePo1VbqnGzuKptdMqSZQqSZODlcB7jrwZOoscPYxpf7P09vk+Wp4aO4ttgrV/kb4WOIkgQY6Uo8nK0uQkRJE9WZ3x8/g5VpuPn8ZLZaRVbalQaqcnRpLs7/VBXZ/n6vMkRJD6+/yOkHMuTZYiQo+DSnevAAADFElEQVRo3u2a53faMBTFH8ree7PsJAhIgHQ3pLtJ06Yj3enee+/9x7d2gFqyZMvznfbw+8QBSfcijHX9JIAmTZr84yRIAlO+pZUQ0tqCpt/WTgza23DkOzpJnc4OBP2ubvKX7q645Xt6CUtvT6z6ff2Ep78vPvmBQSJicCAm/aFhImZ4KJavP0LkjEQ/CaNjxImx0Yj1x4kb41HKT0y66hMyORGZ/pSCvMFUNPLTM4r6hMxMR6Cf5FVS6UxW02d1LZtJp/gPk2HLz81z6jmNWtFynIf5uVD18+zohSK1UyywjfLhyS8sMiOXylRMucS0W1wIST/BfrOKTmXoFbZpKHHNjF0WlqgTS2zjEOJaLXY1yFBnMmzzoHHNErvU9G0OgsU1Jna5z7/wVwgQ12yxi1QU9Cmt8N18xjV77CrpSgb0Et/RT1wTxa6ykv6f+4G9q+e4JopdBUV9Sgv2zt7imjh2FZUNFEXdPcQ1cexKKetTmhINoBzXJLErt2Pnrt179u7bv+xuICceQimuSWOXVrWwcuDgIQcDmmQMhbgmjV0pWuU5fOSop9/AwCWuOcSuND1WtXN8dU1oIC0dxzGuJYmc+ipwYv3kqY3TFg9nzp6zG8g4jCSNa3zsYsmyCpvnL1xseLh0mTeQdRpKEtfyxBFNMNFXNuoWrm6pXYU1BHGNi112xOvAtes3ahZu3rK+r7uMZo9rxI1Z2QV/+07Nwt17lnddxwtpBkzuP9h28PBRgBnwdQ00ePxk28LTZ76vAa//Ap7nL0wHL1/5/xco3gekvH5jWnjr/z7gdid0Y/md6eC98drnndB5LXDng+lgnfpfC8BpNVRwsGU6+BhkNQR5HlAwQD99Nhx8CZIHIFgi2vxqOAiWiIJlwm/fq9Ufou7eSngBUvHPlV+BUzHgPxcA+pMR4D8bAvrTMeDXBwC9QgL4NSJAr5IBfp0Q0CulgF8rBmm1nMZULQf8/QJA3zEB/D0jQN81A/x9Q/ydU0DfOwb83XNAPz8A+CcoAP0MCeCfogH0c0SAf5IK0M+SNWnyP/AbD1lO6+iQaI0AAAAASUVORK5CYII=','base64')});
    });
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
    const icon=page.locator('#f_icon');
    await icon.fill('https://icons.example.test/br.PNG?v=2');
    await page.locator('#lxIconStatus').getByText(/128 × 90/).waitFor();
    if(process.env.LUMEX_ICON_PREVIEW)await page.locator('#lxIconPreview').locator('..').locator('..').screenshot({path:process.env.LUMEX_ICON_PREVIEW});
    await icon.fill('https://icons.example.test/missing.png');
    await page.locator('#lxIconStatus').getByText(/indisponível/).waitFor();
    await icon.fill('http://icons.example.test/unsafe.png');
    assert.equal(await page.locator('#lxIconPreview img').count(),0);
    await icon.fill('');
    for (const mode of require('../src/protocols602').modes) {
      await page.locator('#modeCurrent').click();
      await page.locator('#modeOptions [data-mode="'+mode+'"]').click({timeout:3000});
      const key=mode.startsWith('OVPN_')?'config_openvpn':['VAYDNS','SLIPSTREAM','MASTERDNS','MASTERDNS_SOCKS5','SOAR'].includes(mode)?'resolver':'lx_host';
      await page.locator('#modal [data-k="'+key+'"]').first().waitFor({timeout:3000});
      console.log(mode,width);
    }
    assert.deepEqual(errors,[]);
  }finally{
    if(browser)await browser.close();
    child.kill();
    fs.rmSync(d,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
