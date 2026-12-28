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
