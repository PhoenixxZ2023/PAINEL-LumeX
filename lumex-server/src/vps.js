'use strict';
const {isIP}=require('node:net');
const fields=new Set(['id','host','name','port','priority','pool','fingerprint','active','udp']);
function validate(rows,bad){
  const ids=new Set(),addresses=new Set(),groups=new Map();
  if(rows.length>100)bad('máximo de 100 VPS');
  rows.forEach((r,i)=>{
    const fail=k=>bad('VPS '+(i+1)+' • '+k);
    if(Object.keys(r).some(k=>!fields.has(k)))fail('campo não permitido');
    if(typeof r.id!=='string'||!/^[a-z0-9-]{8,48}$/.test(r.id)||ids.has(r.id))fail('ID');
    ids.add(r.id);
    if(typeof r.name!=='string'||!r.name.trim()||r.name.length>60||/[<>\x00-\x1f]/.test(r.name))fail('nome');
    if(typeof r.host!=='string'||r.host.length>253||(!isIP(r.host)&&(!r.host.includes('.')||/^[.0-9]+$/.test(r.host)||!r.host.split('.').every(p=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(p)))))fail('IP ou domínio');
    if(typeof r.active!=='boolean'||typeof r.pool!=='string'||!/^[a-zA-Z0-9_-]{1,32}$/.test(r.pool))fail('grupo ou estado');
    if(typeof r.fingerprint!=='string'||!/^SHA256:[A-Za-z0-9+/]{43}$/.test(r.fingerprint))fail('fingerprint');
    for(const [key,min,max] of [['port',1,65535],['udp',0,65535],['priority',1,99]])
      if(!Number.isInteger(r[key])||r[key]<min||r[key]>max)fail(key);
    const address=r.host.toLowerCase()+'@'+r.port;
    if(addresses.has(address))fail('endereço e porta repetidos');
    addresses.add(address);
    if(r.active){
      const count=(groups.get(r.pool)||0)+1;
      if(count>6)fail('máximo de 6 VPS ativas por grupo');
      groups.set(r.pool,count);
    }
  });
}
function mobile(rows){
  validate(rows,()=>{throw new Error('Cadastro de VPS inválido');});
  return rows.filter(r=>r.active).map(r=>({id:'vps-'+r.id,name:r.name,mode:'SSH_DIRECT',type:'SSH_DIRECT',
    server:{host:r.host,port:r.port},ssh_fingerprint:r.fingerprint,udp_port:r.udp,lx_priority:r.priority,lx_pool:r.pool}));
}
module.exports={validate,mobile};
