const {test}=require('node:test');
const assert=require('node:assert/strict');
const {modes, mobile}=require('../src/protocols602');
const schema=require('../src/schema');
const {validateRows}=require('../src/json_store');
const base={lx_host:'vpn.example.test',lx_port:443,server:{host:'vpn.example.test',port:443},wg_address:'10.0.0.2',
  wg_public:Buffer.alloc(32,1).toString('base64'),ss_cipher:'aes-256-gcm',resolver:'1.1.1.1',nameserver:'t.example.test',
  public_key:'bb'.repeat(32),ssh_fingerprint:'SHA256:'+'b'.repeat(43),config_openvpn:'client\nremote-cert-tls server'};
for(const mode of modes)test(mode+' • esquema e campos enviados',()=>{
  const profile={...base,mode,...(mode==='SOAR'?{public_key:base.wg_public,soar_target:'127.0.0.1:22'}:{}),auth:{password:'secret'},username:'stale',password:'secret',private_key:'never',uuid:'stale'};
  assert.ok(schema.modes[mode]);
  validateRows('configs',[profile]);
  const out=mobile(profile,mode);
  assert.ok(!/secret|never|stale/.test(JSON.stringify(out)));
  assert.equal(out.mode,mode);
  assert.throws(()=>validateRows('configs',[{mode}]));
});
test('rejeita dados inválidos',()=>{
  for(const item of [{mode:'MASTERDNS',encryption_key:'secret'},{mode:'SOAR',public_key:base.wg_public,soar_target:'invalid'},{mode:'WIREGUARD',wg_public:'x'},{mode:'VLESS',lx_port:65536},{mode:'OVPN_WS',lx_path:'x\r\n'},{mode:'OVPN_TCP',config_openvpn:'<key>private</key>'},{mode:'VMESS',lx_net:'grpc',lx_path:''},{mode:'VAYDNS',public_key:'0'},{mode:'SLIPSTREAM',resolver:'bad:66000'}])
    assert.throws(()=>validateRows('configs',[{...base,...item}]));
});
test('MasterDNS sem credenciais e com IPs distintos',()=>{
 const mode='MASTERDNS_SOCKS5',p={mode,resolver:'1.1.1.1',nameserver:'ns.example.test',md_cipher:'5',md_extra:'8.8.8.8:53',md_strategy:'5'};
 validateRows('configs',[p]);
 assert.deepEqual(mobile({...p,password:'stale',ssh_fingerprint:'x',auth:{password:'x'}},mode),{...p,type:mode});
 for(const bad of [{md_cipher:'1'},{md_extra:'1.1.1.1:54'},{md_strategy:9},{md_timeout:20},{md_up:4},{md_down:99999},{encryption_key:'never'}])
 assert.throws(()=>validateRows('configs',[{...p,...bad}]));
});
