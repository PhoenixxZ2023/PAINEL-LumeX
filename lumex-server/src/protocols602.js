'use strict';
const xray = ['VLESS','VMESS','TROJAN'];
const dns = ['SLIPSTREAM','VAYDNS','MASTERDNS','MASTERDNS_SOCKS5','SOAR'];
const ovpn = ['OVPN_TCP','OVPN_UDP','OVPN_WS','OVPN_WSS'];
const modes = new Set([...xray,...dns,...ovpn,'HYSTERIA1','UDP_CUSTOM','HYSTERIA2','WIREGUARD','SHADOWSOCKS']);
const fields = ['id','name','category_id','status','sorter','description','icon','dns'];
const host = x => typeof x==='string' && x.length<=253 && x.split('.').every(part=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part));
const port = n => ['string','number'].includes(typeof n) && /^\d{1,5}$/.test(String(n)) && +n>=1 && +n<=65535;
const text = x => typeof x==='string' && /^[!-~]{1,1024}$/.test(x);
function validate(row,m,bad){
  if (!modes.has(m)) return;
  if (dns.includes(m)) {
    const [address,n=53,...extra]=String(row.resolver||'').split(':');
    if (!host(address)||!port(n)||extra.length) bad('resolver');
    if (!host(row.nameserver)||!row.nameserver.includes('.')) bad('nameserver');
    if (m!=='MASTERDNS_SOCKS5' && !/^SHA256:[A-Za-z0-9+/]{43}$/.test(row.ssh_fingerprint||'')) bad('ssh_fingerprint');
    if (['SOAR','MASTERDNS','MASTERDNS_SOCKS5'].includes(m)){
      if(require('node:net').isIP(address)!==4)bad('resolver IPv4');
      if(row.encryption_key || row.master_key || row.ENCRYPTION_KEY)bad('informe a chave privada no celular');
    }
    if(m.startsWith('MASTERDNS')){
      if(typeof row.resolver!=='string'||typeof (row.md_extra??'')!=='string'||(row.md_extra||'').length>256)bad('resolvedores');
      const ips=new Set();
      for(const v of (row.resolver+' '+(row.md_extra||'')).trim().split(/[,;\s]+/)){
        const [ip,p='53',...rest]=v.split(':');
        if(require('node:net').isIP(ip)!==4||!port(p)||p.startsWith('0')||rest.length||ips.has(ip)||ips.size>=6)bad('resolvedores distintos (até seis IPv4)');
        ips.add(ip);
      }
      for(const [k,min,max] of [['md_cipher',2,5],['md_strategy',1,8],['md_retries',1,4],['md_timeout',1,5],['md_up',38,150],['md_down',200,4000]]){
        const x=row[k];if(x==null||x===''||x===0)continue;
        if(!['string','number'].includes(typeof x)||!/^\d{1,5}$/.test(String(x))||+x<min||+x>max)bad(k);
      }
    }
    if(m==='SOAR'){
      const [ip,p,...rest]=String(row.soar_target||'').split(':');
      if(require('node:net').isIP(ip)!==4||!port(p)||rest.length)bad('soar_target');
      if(row.nameserver.length>45)bad('nameserver');
      const key=Buffer.from(String(row.public_key||''),'base64');
      if(key.length!==32||!key.some(Boolean)||key.toString('base64')!==row.public_key)bad('public_key');
    }
    if (m==='VAYDNS') {
      if (!/^[0-9a-f]{64}$/i.test(row.public_key||'')) bad('public_key');
      if (!['txt','null','cname','aaaa'].includes(row.vay_record??'txt')) bad('vay_record');
    }
    return;
  }
  if (ovpn.includes(m)) {
    if (!host(row.server?.host??row.server_host??row.host)) bad('server.host');
    if (!port(row.server?.port??row.server_port??row.port)) bad('server.port');
    const conf=row.config_openvpn;
    if (typeof conf!=='string'||!conf.trim() || /<(?:key|pkcs12|tls-auth|tls-crypt(?:-v2)?|auth-user-pass)>|BEGIN [^\n]*PRIVATE KEY/i.test(conf)) bad('config_openvpn (use somente material público)');
    if (m==='OVPN_WSS' && row.sni && !host(row.sni)) bad('sni');
    if (row.lx_path && m.startsWith('OVPN_W') && (!text(row.lx_path)||!row.lx_path.startsWith('/'))) bad('lx_path');
    return;
  }
  if (!host(row.lx_host)) bad('lx_host');
  if (!port(row.lx_port)) bad('lx_port');
  if (row.lx_sni && !host(row.lx_sni)) bad('lx_sni');
  if (xray.includes(m)){
    if (!['tcp','ws','xhttp','grpc'].includes(row.lx_net??'tcp')) bad('lx_net');
    if (row.lx_net==='grpc' && !text(row.lx_path)) bad('lx_path');
    if (['ws','xhttp'].includes(row.lx_net) && row.lx_path && (!text(row.lx_path)||!row.lx_path.startsWith('/'))) bad('lx_path');
  }
  if(m==='WIREGUARD'){
    const b=Buffer.from(String(row.wg_public||''),'base64');
    if(b.length!==32||!b.some(Boolean)||b.toString('base64')!==row.wg_public)bad('wg_public');
    if(require('node:net').isIP(row.wg_address)!==4 || /^(0|127|22[4-9]|23\d|24\d|25\d)\.|^169\.254\.|^198\.1[89]\./.test(row.wg_address))bad('wg_address');
  }
  if(m==='SHADOWSOCKS' && !['aes-128-gcm','aes-256-gcm','chacha20-ietf-poly1305'].includes(row.ss_cipher)) bad('ss_cipher');
}
function mobile(c,m){
  const out={ mode:m,type:m };
  const copy = names => { for(const k of names) if(Object.hasOwn(c,k)) out[k]=c[k]; };
  copy(fields);
  if(c.category?.id!=null)out.category_id=c.category.id;
  if(dns.includes(m)){
    copy(['resolver','nameserver']);
    if(m!=='MASTERDNS_SOCKS5')copy(['ssh_fingerprint','udp_port']);
    if(m.startsWith('MASTERDNS'))copy(['md_extra','md_cipher','md_strategy','md_retries','md_timeout','md_up','md_down']);
    if(m==='SOAR')copy(['public_key','soar_target']);
    if(m==='VAYDNS')copy(['public_key','vay_record']);
  } else if(ovpn.includes(m)){
    out.server={host:c.server?.host??c.server_host??c.host,port:Number(c.server?.port??c.server_port??c.port)};
    copy(['config_openvpn']);
    if(m.startsWith('OVPN_W'))copy(['lx_path','sni']);
  } else {
    copy(['lx_host','lx_port']);
    if(xray.includes(m))copy(['lx_net','lx_path','lx_sni']);
    if(['HYSTERIA1','HYSTERIA2','UDP_CUSTOM'].includes(m))copy(['lx_sni']);
    if(m==='SHADOWSOCKS')copy(['ss_cipher']);
    if(m==='WIREGUARD')copy(['wg_public','wg_address']);
  }
  return out;
}
module.exports={ modes,validate,mobile };
