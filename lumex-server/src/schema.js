const COMMON_BASE = [
  { k: 'name', l: 'Nome da conexão', t: 'text', h: 'Ex: BR Vivo 01' },
  { k: 'category_id', l: 'Categoria', t: 'category' },
  { k: 'status', l: 'Status', t: 'select', opts: ['ACTIVE', 'INACTIVE'] },
  { k: 'sorter', l: 'Ordem', t: 'number', h: '1' },
  { k: 'description', l: 'Descrição (opcional)', t: 'text', h: 'Detalhes exibidos no app' },
];

const SERVER_FIELDS = [
  { k: 'server_host', paths: ['server.host', 'host'], l: 'Host / IP do servidor', t: 'text', h: 'br1.seudominio.com' },
  { k: 'server_port', paths: ['server.port', 'port'], l: 'Porta do servidor', t: 'number', h: '443' },
];

const PROXY_FIELDS = [
  { k: 'proxy_host', paths: ['proxy.host', 'proxy_host'], l: 'Proxy / CDN Host', t: 'text', h: 'cdn.operadora.com.br' },
  { k: 'proxy_port', paths: ['proxy.port', 'proxy_port'], l: 'Porta Proxy', t: 'number', h: '80' },
  { k: 'payload', l: 'Payload HTTP', t: 'textarea', h: 'GET / HTTP/1.1[crlf]Host: [app_host][crlf]Upgrade: websocket[crlf][crlf]' },
];

const TLS_FIELDS = [
  { k: 'sni', l: 'SNI (Server Name Indication)', t: 'text', h: 'sni.operadora.com.br' },
  { k: 'tls_version', keys: ['tls_version', 'tls'], l: 'Versão TLS', t: 'select', opts: ['TLSv1.2', 'TLSv1.3', 'TLSv1.1', 'TLSv1'] },
];

const AUTH_FIELDS = [
  // Atenção: o gRPC entrega as conexões a qualquer cliente que alcance o servidor (o app não se autentica).
  { k: 'username', paths: ['auth.username', 'username'], l: 'Usuário (opcional · público no gRPC)', t: 'text' },
  { k: 'password', paths: ['auth.password', 'password'], l: 'Senha (opcional · público no gRPC)', t: 'password' },
  { k: 'uuid', paths: ['auth.v2ray_uuid', 'uuid'], l: 'UUID V2Ray (opcional · público no gRPC)', t: 'text' },
];

const EXTRA_FIELDS = [
  { k: 'udp_servers', l: 'Endpoints / CDNs vinculados', t: 'cdn' },
  { k: 'dns', paths: ['dns', 'dns_server.dns1'], l: 'Servidores DNS', t: 'dns', h: '1.1.1.1\n8.8.8.8' },
  { k: 'udp_port', l: 'Porta UDPGW (BadVPN)', t: 'number', h: '7300' },
  { k: 'icon', l: 'Bandeira ou ícone PNG (opcional)', t: 'text', h: 'https://exemplo.com/br.png' },
];

const SSH_KEY = { k: 'ssh_fingerprint', l: 'Fingerprint SHA256 da chave do servidor SSH', t: 'text', h: 'SHA256:...' };

const MODES = {
  SSH_PROXY: {
    label: 'SSH + Proxy (WebSocket / HTTP)',
    hint: 'Túnel SSH passando por proxy HTTP/CDN com payload customizado.',
    groups: [
      ['Identificação', COMMON_BASE],
      ['Servidor SSH', SERVER_FIELDS],
      ['Proxy e Payload', PROXY_FIELDS],
      ['Credenciais e Rede', [...AUTH_FIELDS, ...EXTRA_FIELDS]],
    ],
  },
  SSL_PROXY: {
    label: 'SSH + SSL/TLS + Payload',
    hint: 'Conexão TLS/SNI combinada com payload HTTP/WebSocket.',
    groups: [
      ['Identificação', COMMON_BASE],
      ['Servidor e TLS', [...SERVER_FIELDS, ...TLS_FIELDS]],
      ['Proxy e Payload', PROXY_FIELDS],
      ['Credenciais e Rede', [...AUTH_FIELDS, ...EXTRA_FIELDS]],
    ],
  },
  SSL_DIRECT: {
    label: 'SSH + SSL/TLS Direto (SNI)',
    hint: 'Túnel SSH encapsulado diretamente em TLS com SNI.',
    groups: [
      ['Identificação', COMMON_BASE],
      ['Servidor e TLS', [...SERVER_FIELDS, ...TLS_FIELDS]],
      ['Credenciais e Rede', [...AUTH_FIELDS, ...EXTRA_FIELDS]],
    ],
  },
  SSH_DIRECT: {
    label: 'SSH Direto',
    hint: 'Conexão direta ao servidor SSH com payload opcional.',
    groups: [
      ['Identificação', COMMON_BASE],
      ['Servidor SSH', [...SERVER_FIELDS, { k: 'payload', l: 'Payload (opcional)', t: 'textarea' }]],
      ['Credenciais e Rede', [...AUTH_FIELDS, ...EXTRA_FIELDS]],
    ],
  },
  V2RAY: {
    label: 'V2Ray / Xray (VMess / VLESS / Trojan)',
    hint: 'Configuração JSON completa do cliente Xray/V2Ray.',
    groups: [
      ['Identificação', COMMON_BASE],
      ['Configuração V2Ray', [
        { k: 'config_v2ray', l: 'JSON V2Ray / Link', t: 'textarea', h: '{"outbounds":[...]}' },
        ...TLS_FIELDS,
        ...AUTH_FIELDS,
      ]],
      ['Rede e Endpoints', EXTRA_FIELDS],
    ],
  },
  OVPN_PROXY: {
    label: 'OpenVPN + Proxy',
    hint: 'Cliente OpenVPN via proxy HTTP e payload.',
    groups: [
      ['Identificação', COMMON_BASE],
      ['Servidor e Proxy', [...SERVER_FIELDS, ...PROXY_FIELDS]],
      ['Perfil OpenVPN', [
        { k: 'config_openvpn', l: 'Arquivo .ovpn', t: 'textarea', h: 'client\ndev tun...' },
        ...AUTH_FIELDS,
      ]],
      ['Rede', EXTRA_FIELDS],
    ],
  },
  OVPN_SSL: {
    label: 'OpenVPN + SSL/TLS',
    hint: 'Cliente OpenVPN sobre túnel SSL/SNI.',
    groups: [
      ['Identificação', COMMON_BASE],
      ['Servidor e TLS', [...SERVER_FIELDS, ...TLS_FIELDS]],
      ['Perfil OpenVPN', [
        { k: 'config_openvpn', l: 'Arquivo .ovpn', t: 'textarea' },
        ...AUTH_FIELDS,
      ]],
      ['Rede', EXTRA_FIELDS],
    ],
  },
  DNSTT: {
    label: 'SlowDNS (DNSTT)',
    hint: 'Informe a chave pública DNSTT e o fingerprint da chave do servidor SSH, obtido diretamente na VPS. São valores distintos.',
    groups: [
      ['Identificação', COMMON_BASE],
      ['Parâmetros SlowDNS', [
        { k: 'dns_server', paths: ['dns_server.dns1', 'dns'], l: 'Servidor DNS Resolver', t: 'text', h: '8.8.8.8' },
        { k: 'nameserver', l: 'Nameserver (NS)', t: 'text', h: 'ns1.seudominio.com' },
        { k: 'public_key', l: 'Chave Pública DNSTT', t: 'text' },
      ]],
      ['Servidor SSH e Credenciais', [...SERVER_FIELDS, SSH_KEY, ...AUTH_FIELDS]],
      ['Rede e aparência', EXTRA_FIELDS.filter(f=>f.k==='icon')],
    ],
  },
};

MODES.DRAGON_DNSST = {
  label: 'DRAGON DNSST',
  hint: 'Experimental: use apenas um cliente compatível. A publicação permanece desativada por padrão. Informe separadamente a chave pública DNSTT e o fingerprint SSH.',
  groups: [
    ['Identificação', COMMON_BASE],
    ['DRAGON DNSST', [
      { k: 'resolver', l: 'Resolvedor principal • IPv4 ou IPv4:porta', t: 'text', h: '1.1.1.1:53' },
      { k: 'nameserver', l: 'Domínio delegado', t: 'text', h: 'ns.exemplo.com' },
      { k: 'public_key', l: 'Chave Pública DNSTT', t: 'text', h: '64 hexadecimais' },
      SSH_KEY,
    ]],
    ['Rede e aparência', EXTRA_FIELDS.filter(f => f.k === 'icon')],
  ],
};

MODES.SSH_HCR2 = {
  label: 'SSH HCR 2.0',
  hint: 'Use o host e a porta do VPS Manager HCR 2.0 e configure o fingerprint SSH. A opção plain não usa TLS externo. APKs antigos não recebem este perfil.',
  groups: [
    ['Identificação', COMMON_BASE],
    ['Servidor HCR 2.0', [
      { ...SERVER_FIELDS[0], l: 'Host / IP do HCR 2.0' },
      { ...SERVER_FIELDS[1], l: 'Porta do HCR 2.0', h: '8880' },
      { k: 'hcr_transport', l: 'Transporte HCR 2.0', t: 'select', opts: ['plain', 'tls'] },
    ]],
    ['Chave do servidor SSH', [SSH_KEY]],
    ['Rede e aparência', EXTRA_FIELDS],
  ],
};
MODES.SSH_HCR_GAME = {
  label: 'HCR GAME',
  hint: 'Use o IPv4 ou domínio acessível pelo app e a porta do HCR Gamer (opção 20 do VPS-MANAGER). O usuário e a senha SSH são informados no app. Use TLS somente com certificado válido para o host. Requer LumeX 5.0.37 ou posterior.',
  groups: [
    ['Identificação', COMMON_BASE],
    ['Servidor HCR GAME', [
      { ...SERVER_FIELDS[0], l: 'IPv4 ou domínio do HCR GAME' },
      { ...SERVER_FIELDS[1], l: 'Porta do HCR GAME', h: '80' },
      { k: 'hcr_transport', l: 'Transporte HCR GAME', t: 'select', opts: ['plain', 'tls'] },
    ]],
    ['Chave do servidor SSH', [SSH_KEY,
      { k: 'ssh_host_key_algorithm', l: 'Tipo da chave SSH (opcional)', t: 'select', opts: ['', 'ecdsa', 'ed25519', 'rsa'] },
    ]],
    ['Rede e aparência', EXTRA_FIELDS.map(f => f.k === 'udp_port'
      ? { ...f, l: 'Porta UDPGW (0 desativa)', h: '0' } : f)],
  ],
};
MODES.SSH_HCR_FORJADO = {
  label: 'HCR FORJADO',
  hint: 'Use o IPv4 ou domínio acessível pelo app e a porta do HCR Forjado (opção 19 do VPS-MANAGER). O usuário e a senha SSH são informados no app. Use TLS somente com certificado válido para o host. Requer LumeX 5.0.47 ou posterior.',
  groups: [
    ['Identificação', COMMON_BASE],
    ['Servidor HCR FORJADO', [
      { ...SERVER_FIELDS[0], l: 'IPv4 ou domínio do HCR FORJADO' },
      { ...SERVER_FIELDS[1], l: 'Porta do HCR FORJADO', h: '80' },
      { k: 'hcr_transport', l: 'Transporte HCR FORJADO', t: 'select', opts: ['plain', 'tls'] },
    ]],
    ['Chave do servidor SSH', [SSH_KEY,
      { k: 'ssh_host_key_algorithm', l: 'Tipo da chave SSH (opcional)', t: 'select', opts: ['', 'ecdsa', 'ed25519', 'rsa'] },
    ]],
    ['Rede e aparência', EXTRA_FIELDS.map(f => f.k === 'udp_port'
      ? { ...f, l: 'Porta UDPGW (0 desativa)', h: '0' } : f)],
  ],
};
MODES.SSH_HCR_TURBO = {
  label: 'SSH HCR TURBO (Laboratório)',
  hint: 'Exige uma build de teste compatível. Use loopback ou o endereço do host do emulador, e configure o fingerprint do SSH.',
  groups: [
    ['Identificação', COMMON_BASE],
    ['Servidor local', [
      { ...SERVER_FIELDS[0], l: 'IP local do HCR TURBO', h: '10.0.2.2' },
      { ...SERVER_FIELDS[1], l: 'Porta do HCR TURBO', h: '18880' },
    ]],
    ['Chave do servidor SSH', [SSH_KEY]],
    ['Rede e aparência', EXTRA_FIELDS],
  ],
};
MODES.SSH_BHTTP2 = {
  label: 'SSH BHTTP v2',
  hint: 'Use um serviço BTUN com BHTTP v2 nativo. SuperFlash 2.4.1/BHP1 permanece em SSH BHTTP. Preencha a porta do serviço e o fingerprint SSH. APKs antigos não recebem este perfil.',
  groups: [
    ['Identificação', COMMON_BASE],
    ['Servidor BHTTP v2', [
      { ...SERVER_FIELDS[0], l: 'Host / IP do BHTTP v2' },
      { ...SERVER_FIELDS[1], l: 'Porta do BHTTP v2', h: '7080' },
    ]],
    ['Chave do servidor SSH', [SSH_KEY]],
    ['Rede e aparência', EXTRA_FIELDS],
  ],
};
const btunModes = [
  ['SSH_BHTTP', 'SSH BHTTP', 'Use a porta do serviço BHTTP que encaminha para o SSH.'],
  ['SSH_XHTTP', 'SSH XHTTP', 'Informe o Host HTTP do perfil, o proxy TLS e o SNI do certificado.'],
  ['DTPROTO_TCP', 'LXTUNNEL · TCP', 'Use o servidor do protocolo BTUN. O SNI ativa TLS quando configurado.'],
  ['DTPROTO_BHTTP', 'LXTUNNEL · BHTTP', 'Use a porta BHTTP que encaminha para o núcleo BTUN.'],
  ['DTPROTO_XHTTP', 'LXTUNNEL · XHTTP', 'O proxy XHTTP deve encaminhar o Host HTTP ao núcleo BTUN.'],
];
for (const [mode, label, hint] of btunModes) {
  const ssh = mode.startsWith('SSH_');
  const xhttp = mode.endsWith('_XHTTP');
  const tcp = mode === 'DTPROTO_TCP';
  const groups = [['Identificação', COMMON_BASE], ['Servidor', xhttp
    ? [{ ...SERVER_FIELDS[0], l: 'Host HTTP do perfil' }]
    : SERVER_FIELDS]];
  if (xhttp) groups.push(['Proxy XHTTP e TLS', [...PROXY_FIELDS.slice(0, 2), TLS_FIELDS[0]]]);
  if (tcp) groups.push(['Proxy e TLS opcionais', [...PROXY_FIELDS, ...TLS_FIELDS]]);
  groups.push(['Autenticação', [...AUTH_FIELDS.slice(0, 2), ...(ssh ? [SSH_KEY] : [])]]);
  groups.push(['Rede e aparência', ssh ? EXTRA_FIELDS : EXTRA_FIELDS.filter(f => ['dns', 'icon'].includes(f.k))]);
  MODES[mode] = { label, hint, groups };
}

const newServer = [
  { k:'lx_host', l:'IP ou domínio', t:'text', h:'vpn.exemplo.com' },
  { k:'lx_port', l:'Porta', t:'number', h:'443' },
];
const serverName = { k:'lx_sni', l:'SNI do certificado • opcional', t:'text', h:'Mesmo domínio do servidor' };
const locationField = { k:'lx_path', l:'Caminho WS/XHTTP ou nome do serviço gRPC', t:'text', h:'/vpn ou meuServico' };
const appearance = EXTRA_FIELDS.filter(f=>['icon','dns'].includes(f.k));
function mode602(mode,label,fields,hint){
  MODES[mode]={label,hint:'LumeX 6.0.2+ • '+hint,groups:[['Identificação',COMMON_BASE],[label,fields],['Rede e aparência',appearance]]};
}
for(const [mode,label] of [['VLESS','VLESS'],['VMESS','VMess'],['TROJAN','Trojan']]){
  mode602(mode,'Xray • '+label,[...newServer,serverName,
    {k:'lx_net',l:'Transporte com TLS',t:'select',opts:['tcp','ws','grpc','xhttp']},locationField],
    'TLS obrigatório. A credencial será solicitada no celular. Para gRPC informe o nome do serviço.');
}
mode602('SHADOWSOCKS','Xray • Shadowsocks',[...newServer,
  {k:'ss_cipher',l:'Cifra',t:'select',opts:['aes-128-gcm','aes-256-gcm','chacha20-ietf-poly1305']}],
  'Escolha a mesma cifra do servidor. Digite a senha no celular.');
mode602('WIREGUARD','WireGuard • IPv4',[...newServer,
  {k:'wg_public',l:'Chave pública da VPS',t:'text'}, {k:'wg_address',l:'IPv4 atribuído ao cliente (sem /32)',t:'text',h:'10.9.0.2'}],
  'Um cliente por endereço. Cadastre sua chave pública na VPS. Digite a chave privada apenas no celular. Sem PSK.');
for(const [mode,label] of [['HYSTERIA1','Hysteria 1'],['HYSTERIA2','Hysteria 2'],['UDP_CUSTOM','UDP Custom']]){
  mode602(mode,label,[...newServer,serverName],
    'Porta UDP única e certificado TLS válido. '+(mode==='UDP_CUSTOM'?'Login usuário:senha no celular.':'Senha ou token no celular.'));
}
for(const [mode,label] of [['VAYDNS','VayDNS'],['SLIPSTREAM','Slipstream'],['SOAR','Soar']]){
  const args=[{k:'resolver',l:'Resolvedor DNS • UDP',t:'text',h:'1.1.1.1:53'},
    {k:'nameserver',l:'Domínio delegado',t:'text',h:'ns.exemplo.com'},SSH_KEY];
  if(mode==='SOAR')args.push({k:'public_key',l:'Chave pública Soar • Base64',t:'text'},
    {k:'soar_target',l:'Destino SSH definido no servidor Soar • IPv4:porta',t:'text',h:'127.0.0.1:22'});
  if(mode==='VAYDNS')args.push({k:'public_key',l:'Chave pública VayDNS • 64 hexadecimais',t:'text'},
    {k:'vay_record',l:'Registro DNS',t:'select',opts:['txt','aaaa','cname','null']});
  args.push({k:'udp_port',l:'Porta UDPGW • 0 para desligar',t:'number',h:'7300'});
  mode602(mode,label+' + SSH',args,mode==='MASTERDNS'?'Use o resolvedor IPv4 e o método 5. Digite a chave MasterDNS apenas no celular. Confira o fingerprint SSH na VPS.':'O serviço na VPS deve encaminhar para SSH. Confirme o fingerprint diretamente na VPS.');
}
for(const m of ['MASTERDNS','MASTERDNS_SOCKS5']){
  const ssh=m==='MASTERDNS';
  const args=[{k:'resolver',l:'Resolvedor principal • IPv4 ou IPv4:porta',t:'text',h:'1.1.1.1:53'},
    {k:'nameserver',l:'Domínio delegado',t:'text',h:'ns.exemplo.com'},
    {k:'md_extra',l:'Até 5 outros IPs • um por linha',t:'textarea',h:'IPv4 ou IPv4:porta'},
    {k:'md_cipher',l:'Criptografia da VPS',t:'select',opts:['5','2','3','4'],labels:['AES-256-GCM (5)','ChaCha20 (2)','AES-128-GCM (3)','AES-192-GCM (4)']}];
  if(ssh)args.push(SSH_KEY,{k:'udp_port',l:'Porta UDPGW • 0 desliga',t:'number'});
  const advanced=[
    {k:'md_strategy',l:'Seleção de resolvedor',t:'select',opts:['3','4','5','6','1','2','7','8'],labels:['Menor perda','Menor latência','Híbrida','Perda e latência','Aleatória','Rodízio','Aleatória entre os melhores','Rodízio entre os melhores']},
    {k:'md_retries',l:'Tentativas de MTU • 1 a 4',t:'number',h:'2'},
    {k:'md_timeout',l:'Tempo de teste em segundos • 1 a 5',t:'number',h:'2'},
    {k:'md_up',l:'Limite de envio • 38 a 150',t:'number',h:'Automático'},
    {k:'md_down',l:'Limite de recebimento • 200 a 4000',t:'number',h:'Automático'}];
  MODES[m]={label:ssh?'MasterDNS + SSH':'MasterDNS + SOCKS5',
    hint:'LumeX 6.1.1 • Use um IP por resolvedor. A chave é digitada no celular. '+(ssh?'Confirme o fingerprint na VPS.':'A VPS precisa estar em SOCKS5. Sem login SSH.'),
    groups:[['Identificação',COMMON_BASE],['MasterDNS',args],['MasterDNS avançado',advanced],['Rede e aparência',appearance]]};
}
for(const transport of ['TCP','UDP','WS','WSS']){
  const args=[...SERVER_FIELDS];
  if(transport.startsWith('W'))args.push({...locationField,l:'Caminho WebSocket',h:'/vpn'},TLS_FIELDS[0]);
  args.push({ k:'config_openvpn',l:'Configuração pública .ovpn',t:'textarea',h:'client\nremote-cert-tls server\nauth-user-pass\n<ca>…</ca>' });
  mode602('OVPN_'+transport,'OpenVPN • '+transport,args,
    'Host e porta do formulário prevalecem. Use certificado da CA e login no celular. Não inclua chaves privadas ou compartilhadas.');
}

module.exports = {
  defaultMode: 'SSH_PROXY',
  modes: MODES,
};
