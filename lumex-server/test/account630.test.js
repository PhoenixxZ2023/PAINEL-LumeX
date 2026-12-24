const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const {CheckUserSettings}=require('../src/checkuser_settings');
test('Consulta vinculada • regras, HTTPS e preservação',t=>{
 const dir=fs.mkdtempSync(os.tmpdir()+'/cu630-');
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const store=new CheckUserSettings(dir);
 const v={auto:false,details:true,days:3,message:'Renove',blockedProfiles:['vps-1'],blockedModes:['VLESS'],url:'https://vpn.example.com:2053/v2/account'};
 const save=opt=>store.update({checkUserEnabled:true,checkUserV2:opt},JSON.stringify(store.read().revision));
 for(const url of ['http://vpn.example.com/v2/account',v.url+'?token=a','https://a:b@example.com/v2/account','https://example.com/v1/checkuser'])
    assert.throws(()=>save({...v,url}));
 for(const change of [{days:31},{blockedProfiles:['*']},{auto:1},{token:'a'}])assert.throws(()=>save({...v,...change}));
 save(v);
 store.update({checkUserEnabled:true},JSON.stringify(store.read().revision));
 assert.deepEqual(store.mobileSettings().checkUserV2,v);
});
