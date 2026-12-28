const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'release-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return require('../src/releases')(dir);
}
test('Rascunho privado e conflito de publicação',t=>{
  const r=fixture(t),rows=[{name:'privado'}];
  r.manage('draft',{id:null,rows},'a');
  const {id}=r.summary().draft;
  assert(!JSON.stringify(r.summary()).includes('privado'));
  assert.throws(()=>r.manage('draft',{id:null,rows},'a'),{status:409});
  assert.throws(()=>r.manage('publish',{id},'b',()=>{}),{status:409});
  r.manage('publish',{id},'a',items=>assert.deepEqual(items,rows));
  assert.equal(r.summary().draft,null);
});
test('Histórico limitado e restauração por identificador',t=>{
  const r=fixture(t);
  for(let i=0;i<12;i++)r.archive({raw:JSON.stringify([{name:String(i)}]),revision:String(i)},[]);
  const list=r.summary().history;
  assert.equal(list.length,8);
  assert.throws(()=>r.manage('restore',{id:'../index'},'x',()=>{}),{status:404});
  r.manage('restore',list[0],'x',items=>assert.equal(items[0].name,'11'));
});
test('Sincronização opcional, bloqueio e remoção',t=>{
  const r=fixture(t),key='b'.repeat(32)+'.720.none';
  assert.equal(r.register(),null);assert.equal(r.register('bogus'),null);
  assert.equal(r.register(key),'ok');
  const [device]=r.summary().devices;
  assert.equal(device.display,'bbbbbbbb');
  assert(!JSON.stringify(device).includes(key.slice(0,32)));
  r.manage('block',device);assert.equal(r.register(key),'blocked');
  r.manage('allow',device);assert.equal(r.register(key),'ok');
  r.manage('remove',device);assert.equal(r.summary().devices.length,0);
});
test('Histórico e rascunho inconsistentes não substituem a publicação',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'integrity-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const r=require('../src/releases')(dir);
  const rows=[{name:'inicial'}],next=[{name:'novo'}];
  const write=(key,obj)=>fs.writeFileSync(path.join(dir,'releases720',key+'.json'),JSON.stringify(obj));
  r.archive({raw:JSON.stringify(rows),revision:'0'},next);
  const [item]=r.summary().history;
  assert.equal(item.digest,undefined);
  assert.equal(fs.statSync(path.join(dir,'releases720',item.id+'.json')).mode&0o777,0o600);
  write(item.id,next);
  assert.throws(()=>r.manage('restore',item,'a',()=>assert.fail()),{status:409});
  r.manage('draft',{id:null,rows},'a');
  const draft=JSON.parse(fs.readFileSync(path.join(dir,'releases720','draft.json')));
  write('draft',{...draft,rows:next});
  assert.throws(()=>r.manage('publish',draft,'a',()=>assert.fail()),{status:409});
  assert.equal(r.summary().draft.id,draft.id);
  write(item.id,rows);write('index',[item]);
  r.manage('restore',item,'b',saved=>assert.deepEqual(saved,rows));
});
test('Retenção limitada e leitura após reiniciar',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'retention-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const make=require('../src/releases'),r=make(dir);
  for(let i=0;i<160;i++)r.audit({method:'PUT',action:'/api/configs',status:200});
  for(let i=0;i<50;i++)r.archive({raw:JSON.stringify([{name:String(i)}]),revision:String(i)},[]);
  const after=make(dir).summary();
  assert.equal(after.audit.length,150);assert.equal(after.history.length,8);
  assert.equal(fs.readdirSync(path.join(dir,'releases720')).filter(name=>name.length===41).length,8);
});
