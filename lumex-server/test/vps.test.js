const {test}=require('node:test'),assert=require('node:assert/strict');
const {validateRows}=require('../src/json_store');
const {mobile}=require('../src/vps');
const v={id:'abcdefgh',name:'SP',host:'sp.test',priority:1,port:22,pool:'br',fingerprint:'SHA256:'+'A'.repeat(43),active:true,udp:0};
test('VPS • perfil explícito, sem credenciais',()=>{
 validateRows('vps',[v]);assert.equal(mobile([v])[0].mode,'SSH_DIRECT');
 assert.deepEqual(mobile([{...v,active:false}]),[]);
 for(const props of [{password:'x'},{fingerprint:''},{host:'a/b'},{host:'999.0.0.1'},{port:65536},{priority:-1},{pool:'<script>'}])
  assert.throws(()=>validateRows('vps',[{...v,...props}]));
});
test('VPS • duplicação e limite de alternativas',()=>{
 assert.throws(()=>validateRows('vps',[v,v]));
 const group=Array.from({length:7},(_,i)=>({...v,id:v.id+i,port:22+i}));
 validateRows('vps',group.slice(0,6));assert.throws(()=>validateRows('vps',group));
});
