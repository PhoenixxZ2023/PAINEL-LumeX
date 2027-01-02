# Painel LumeX

Servidor gRPC completo, Painel Administrativo Web, Gerenciador CLI interativo e automação de patch/assinatura de APK para o cliente nativo **LumeX**.

Repositório oficial: [`PhoenixxZ2023/PAINEL-LumeX`](https://github.com/PhoenixxZ2023/PAINEL-LumeX)

---

## LumeX VPN 8.0.1 • Base oficial ARM64 compacta

A versão **8.0.1** (código **801**) mantém o pacote `com.phoenixxz2023.lumex.vpn` e requer Android 10 ou posterior em ARM64. Ela ajusta a recuperação do BHTTP, a retomada após a volta da rede e o controle de tentativas repetidas. O resumo LX8 mantém os oito campos da 8.0.0.

1. Faça backup das configurações e da chave de assinatura. No menu `lumex`, atualize o painel e o compilador pela opção **13**. Se a base estiver fixada, habilite a seleção automática na opção **14**.
2. No painel por HTTPS, abra **Build APK** e envie a base sem assinatura `LumeX-VPN-8.0.1-arm64-compact.apk`. O painel confere o tamanho e o SHA-256. O APK e a source Android são distribuídos separadamente.
3. Escolha **ARM64** e confirme a seleção da 8.0.1. O painel usa a versão válida mais alta disponível. Sem o novo arquivo, uma base anterior válida, como a 8.0.0, continua disponível.
4. Gere o instalador assinado no painel. Para instalar sobre a versão anterior, use a mesma chave de assinatura. Teste a atualização, a sincronização e a reconexão em aparelho antes da distribuição.

A base sem assinatura tem **56.764.960 bytes**. SHA-256 da base

```text
5e3a33a1f355bc1c64a237550099ee7e98d5dd4bdf901637e9db12e7240a40db
```

### Limite da sincronização com o Android

Em **Publicações e dispositivos**, confira o tamanho da publicação atual e o espaço disponível. O limite de **4 MiB (4.194.304 bytes)** vale para a resposta Protobuf completa do LumeX 8.0, incluindo a revisão das conexões, perfis ativos, VPS, tema, categorias, endpoints, textos e preferências. A assinatura viaja nos metadados gRPC.

Ao salvar, ativar um tema, importar, publicar um rascunho ou restaurar dados, o painel mede o resultado antes de gravar. Se exceder o limite, a API devolve HTTP 413 e informa quantos bytes precisam ser removidos. A publicação anterior continua disponível. Reduza imagens incorporadas no tema, textos ou perfis ativos e tente novamente. Rascunhos e temas inativos podem ser editados sem entrar na sincronização.

Se uma instalação antiga já ultrapassar o limite, o teste de prontidão falha. A opção 13 pode restaurar a versão anterior nesse caso. Reduza os dados ativos no painel anterior antes de repetir a atualização. Ao iniciar diretamente a versão nova, o painel administrativo permanece acessível para correção e repete a verificação assinada após a gravação.

### Conferir a reconexão

No app, abra **Diagnóstico da sessão** pelo menu nativo ou por **Proteção contra quedas**. Toque em **Copiar LX8**. No painel, abra **Reconexão → Diagnóstico da sessão** e cole a linha. A leitura ocorre no navegador e o painel não grava esses dados. A linha contém contagens e tempos em milissegundos, sem credenciais ou endereços.

O tempo de retomada vai da interrupção detectada até o túnel voltar ao estado ativo e inclui a espera sem rede. A mediana e o P95 usam as últimas 64 retomadas concluídas, ou todas se houver menos. O traço representa uma medida ausente. Os primeiros dados SSH podem incluir DNS. Confirme o acesso à internet no aparelho.

Para conferir a escuta local na VPS, use `menussh --resumo-lumex` em uma versão compatível do VPS-MANAGER. Cole a linha LX1 em **Reconexão → Conferir portas do VPS-MANAGER**. Verifique à parte o firewall, a autenticação e o tráfego externo.

### Recursos do painel

Em **CheckUser LumeX → Minha conta**, configure a abertura automática, o aviso de vencimento e os modos e perfis excluídos. A consulta SSH usa a sessão autenticada. LXPROTO BHTTP e XHTTP continuam em /v1/checkuser. Para os demais modos habilitados, a consulta manual exige código individual e cadastro separado no [VPS-MANAGER](https://github.com/PhoenixxZ2023/VPS-MANAGER/tree/release/6.3.0). Use HTTPS com o caminho /v2/account. Os códigos ficam fora do painel. Faça backup do checkuser.json antes de atualizar e restaure o arquivo antigo se voltar à 6.2.0.

Em **Aplicativo → Modo Gamer**, configure as sugestões de jogos, perfis por rede, avisos e código da versão disponível. O aparelho confirma a seleção dos apps e do perfil. O motor gVisor é opcional e experimental para SSH IPv4. O padrão SSH permanece BTUN.

Em **Servidores VPS**, importe ou exporte o JSON de VPS e consulte o relatório da opção 25 do VPS-MANAGER. O relatório representa o momento da exportação. Confira o destino e a impressão digital SSH antes de ativar.

O cadastro manual por protocolo continua disponível. O vínculo com uma VPS é opcional. Para MasterDNS, selecione SSH ou SOCKS5 e informe o domínio, o método e até seis resolvedores IPv4 distintos. Comece com MTU automática. O usuário informa a chave no aplicativo. No modo SOCKS5 não há conta SSH individual nem CheckUser SSH. No VPS-MANAGER, abra `menussh` → 02 → 24.

Antes de distribuir, confira o tráfego real no aparelho, a troca entre redes e a reconexão.

## Instalação 

```bash
curl -fsSL https://raw.githubusercontent.com/PhoenixxZ2023/PAINEL-LumeX/main/install.sh -o /tmp/lumex-install.sh && bash /tmp/lumex-install.sh
```

Escolha a opção 01. O menu copia os arquivos locais para /opt/lumex-repo.
O install.sh incluído no ZIP também abre o menu local.

O instalador mostra o commit que será executado como root e pede confirmação. Para instalar uma
versão específica (recomendado: um commit que você revisou), baixe o `install.sh` desse mesmo commit
e informe a referência:

```bash
REF=<hash-do-commit>
curl -fsSL https://raw.githubusercontent.com/PhoenixxZ2023/PAINEL-LumeX/$REF/install.sh -o /tmp/lumex-install.sh \
  && LUMEX_REF=$REF bash /tmp/lumex-install.sh
```

Após a primeira execução, você pode abrir o gerenciador interativo de qualquer diretório da VPS digitando apenas:

```bash
lumex
```

---

## Estrutura do Repositório

```text
Painel LumeX/
├── install.sh                   # Instalador rápido do repositório e do comando global 'lumex'
├── menu.sh                      # Gerenciador interativo CLI (instalar, domínio Cloudflare, portas, status, logs)
├── install-all.sh               # Instalação completa (Servidor gRPC/Painel + ambiente de build Android APK)
├── configurar-build-apk.sh       # Configura só o compilador e sua assinatura em um painel instalado
├── lumex-server/              # Servidor gRPC + Painel Administrativo Web (Node.js)
│   ├── install.sh               # Instalador do serviço systemd (usuário `lumex`), TLS e chaves ECDSA
│   ├── package.json
│   ├── protos/                  # Definições gRPC (ConfigService, AppConfigService, TextService, DeviceService)
│   ├── public/                  # Interface web do painel (conexões, temas, preview mobile, logs e build APK)
│   ├── src/                     # Backend gRPC/HTTP, autenticação, criptografia e builder
│   └── templates/               # Modelos de ambiente (.env) e dados iniciais (JSON)
└── lumex-apk-builder/                 # Ferramentas de patch e assinatura do APK Android
    ├── apk/                     # Coloque aqui o APK base (LumeX-VPN-5.0.8.apk)
    ├── patch/patch_apk.py       # Patch de endpoint, Network Security Config, CA e chave pública ECDSA
    ├── sync_keys.sh             # Sincronização das chaves públicas da VPS via SCP
    └── build_apk.sh              # Descompilação, patch, zipalign e assinatura com apksigner
```

---

## Acesso administrativo e continuidade dos APKs

- A sessão administrativa termina após **10 minutos sem interação**, mesmo com o painel ou uma compilação abertos. Consultas automáticas não renovam a sessão. O limite absoluto permanece em 12 horas desde o login. Um build em andamento no servidor não é cancelado pelo fim da sessão.
- Para trocar o nome de login, use **lumex → 11 → 1**. A senha atual é mantida. Se o serviço estiver ativo, o menu o reinicia para invalidar sessões anteriores; evite executar a troca durante um build.

- Em instalações novas, a porta interna do painel escuta apenas em `127.0.0.1`. Use **lumex → 08 → 3** para publicar o painel por HTTPS. A opção **08 → 8** confirma o acesso HTTPS antes de bloquear o painel administrativo por HTTP e mantém a configuração anterior se o teste falhar. A atualização não muda automaticamente o endereço de escuta de instalações existentes.
- Não há senha embutida de fallback. Senhas já configuradas e senhas personalizadas são mantidas. Se uma instalação antiga não tiver senha, use **lumex → 11 → 2** pelo SSH para configurar uma.
- Preserve a chave privada de resposta, a CA e a keystore Android. Se o JSON público de resposta for perdido, reconstrua-o sem trocar a chave: o instalador reaproveita o PEM existente. Se houver material inconsistente ou estiver faltando a chave privada, restaure os arquivos do backup em vez de criar outro par.
- O painel só abre após comprovar localmente que o gRPC entrega uma resposta assinada e que a assinatura confere. A opção **13** valida essa prontidão antes de confirmar a atualização. Isso não muda a autenticação dos perfis no gRPC.

## Aparência do Painel Web

No cabeçalho, use **Tema do painel** para escolher **Carbono Premium** (padrão), **Órbita Pro** ou **Essencial Pro**. A escolha fica salva no navegador, vale para o login e sincroniza entre abas da mesma origem. Os temas do APK permanecem independentes.

---

## Recursos do Gerenciador (`menu.sh` / `lumex`)

* **`[01]` Instalar / Reinstalar Painel e Servidor:** instala o servidor gRPC + painel web e, opcionalmente, todo o ambiente Android (`openjdk`, `apktool`, `apksigner`, `zipalign`).
* **`[02]` / `[03]` / `[04]` Controle de Serviço:** iniciar, parar e reiniciar o `lumex-server` via `systemd`.
* **`[05]` Adicionar Domínio / Subdomínio (Cloudflare):** atualiza `DT_PUBLIC_HOST`, regenera o certificado TLS do servidor gRPC com SAN (`DNS:seu-dominio`) mantendo a mesma CA raiz e configura Nginx + SSL Let's Encrypt opcionalmente.
* **`[06]` / `[07]` Alterar Portas:** troca a porta padrão do Painel Web (`8080`) ou do servidor gRPC (`8443`), atualizando Nginx e UFW automaticamente.
* **`[08]` / `[09]` / `[10]` Credenciais, Logs e Desinstalação:** exibe URL e usuário (a senha só aparece se ainda for a inicial), monitora `/var/log/lumex-server.log` em tempo real e permite desinstalação limpa.
* **`[11]` Credenciais do painel administrativo:** escolha **1** para alterar o usuário sem mudar a senha ou **2** para gerar uma nova senha e encerrar as sessões.
* **`[14]` Configurar Build APK:** instala ou prepara apenas o compilador, sem reinstalar o painel.

---

## Edição e recuperação dos dados

Conexões, categorias, endpoints, textos e temas continuam em JSON. O painel
valida os registros antes de gravar e publica cada arquivo com uma troca
atômica, sem deixar a versão anterior truncada quando a escrita é interrompida.
O botão **Restaurar** valida o backup antes de trocar os dados.

Se outra aba salvar a mesma lista ou os temas primeiro, o painel recusa a
edição desatualizada em vez de sobrescrever a versão mais recente. Copie as
alterações que deseja manter antes de atualizar a tela e reaplicá-las.

---

## Compilação e Assinatura do APK (`lumex-apk-builder`)

### Opção 1: Direto pelo Painel Web (na própria VPS)
1. Em uma instalação nova, escolha **S** quando a opção **01** oferecer o ambiente de Build APK. Se o LumeX já estiver instalado, use **`lumex` → 14 — Configurar Build APK**. Não reinstale o painel só para adicionar o compilador.
2. Informe o caminho do APK base se ele já estiver na VPS (por exemplo, em `/root/apk-build/`), ou envie a base para a pasta `apk/` indicada pelo configurador. O diretório padrão é `/var/lib/lumex/apk-build/lumex-apk-builder/apk/`. O configurador não sobrescreve uma base existente.
3. Se ainda não houver senha de assinatura, configure-a no terminal; a entrada fica oculta. Se a keystore já existir, use a senha original. Guarde a senha e faça backup privado da keystore para assinar atualizações futuras.
4. No painel web, abra **Build APK → Atualizar**. A tela indica separadamente se falta o compilador, a base ou a configuração da assinatura. Clique em **Gerar APK agora** quando todos os requisitos estiverem prontos.

A configuração do Build APK não importa arquivos de instalações anteriores nem altera perfis, temas ou certificados do servidor.

Cada build feito no painel guarda seu próprio APK: um link de download não passa
a entregar o arquivo de uma compilação nova. A compilação web tem limite de
10 minutos por padrão e libera a fila em caso de timeout. Para ajustar esse
limite, defina `DT_APK_BUILD_TIMEOUT_SECONDS` no ambiente do serviço.
Os downloads recentes continuam disponíveis após reiniciar o painel, até o
limite de 5 builds concluídos e por até 7 dias. Guarde uma cópia do APK se
precisar mantê-lo por mais tempo.

### Opção 2: Manualmente em um PC Linux / WSL
```bash
cd lumex-painel/lumex-apk-builder
chmod +x sync_keys.sh build_apk.sh
./sync_keys.sh SEU_IP_OU_DOMINIO root
./build_apk.sh SEU_IP_OU_DOMINIO 8443
```
O APK final assinado será gerado em `lumex-apk-builder/dist/LumeX-VPN.apk`.

---

## Segurança e Boas Práticas

* **Serviço sem root:** o `lumex-server` roda como o usuário de sistema `lumex`, com `NoNewPrivileges`, `ProtectSystem=strict` e `ProtectHome`. Dados em `/opt/lumex-server/data`; chaves do serviço e ambiente de build em `/var/lib/lumex`. A chave privada da CA fica só em `/root/lumex-secure/ca.key` (o serviço não tem acesso).
* **Painel atrás de HTTPS:** pelo menu `[05]`, após emitir o SSL, o painel passa a escutar apenas em `127.0.0.1` (`DT_PANEL_BIND`) e a porta dele é fechada no UFW. Sem isso o painel usa HTTP puro. O cookie de sessão recebe `Secure` automaticamente quando o acesso é por HTTPS.
* **Proteção de login:** 5 tentativas erradas bloqueiam o IP por 15 minutos (HTTP 429). Atrás do Cloudflare com proxy laranja o Nginx enxerga o IP da Cloudflare; nesse caso configure `real_ip` no Nginx.
* **Configurações são públicas no gRPC:** o app não se autentica, então qualquer cliente que alcance `host:porta` baixa todas as conexões, **incluindo usuário/senha/UUID preenchidos**. Use credenciais que possam ser públicas (ex.: contas de teste limitadas). O servidor limita a `DT_GRPC_RATE_LIMIT` requisições/min por IP (padrão 300; `0` desativa) para dificultar varredura em massa.
* **Senha da keystore:** só por ambiente (`env:`), nunca na linha de comando, e sem senha padrão embutida. O build recebe um ambiente mínimo (sem `DT_PANEL_PASS`).
* **Nunca envie chaves privadas para o GitHub:** arquivos `.pem`, `.key`, `.jks` e `.env` devem permanecer exclusivamente na VPS (`/var/lib/lumex/secure`, `/root/lumex-secure` e `/etc/`).
* **Altere a senha inicial do painel:** use o botão **Alterar senha** no rodapé do menu lateral do painel web logo após o primeiro acesso.
* **Logs:** `/var/log/lumex-server.log` é rotacionado semanalmente (ou a cada 10 MB) pelo logrotate.

### Instalação LumeX

O painel usa sua própria conta de serviço, diretórios, credenciais e certificados. Uma instalação anterior continua com seus próprios dados. Para testar os dois painéis na mesma VPS, escolha portas web e gRPC livres. A base LumeX VPN 5.0.5 usa o pacote Android com.phoenixxz2023.lumex.vpn. Gere o APK no painel para vinculá-lo ao servidor.

### Atualizar uma VPS já instalada

No gerenciador, use **13 — Atualizar gerenciador, painel e compilador**.
A atualização usa a branch `main`. Se o atualizador antigo recusar a atualização
por não encontrar o compilador, ou se o menu instalado não tiver a opção 13,
baixe a versão atual do atualizador com o comando abaixo. Execute como root.

```bash
curl -fsSL https://raw.githubusercontent.com/PhoenixxZ2023/PAINEL-LumeX/main/atualizar.sh -o /tmp/lumex-atualizar.sh && bash /tmp/lumex-atualizar.sh
```

O serviço ativo faz uma breve pausa durante a troca. A atualização preserva
dados, certificados, configurações da VPS e bases APK. Se o compilador ainda não
tiver sido instalado, use a opção 14 para prepará-lo depois. Ao concluir, informa o
commit e o diretório do backup. Em caso de falha na troca ou na inicialização,
tenta restaurar a versão anterior. Para testar uma branch, defina
`LUMEX_REF` ao executar o atualizador.

## Identidade SSH em perfis SlowDNS (DNSTT)

Ao editar uma conexão **SlowDNS (DNSTT)**, informe o fingerprint SHA-256 da
chave do servidor SSH, obtido por um acesso administrativo confiável à VPS.
Esse campo é independente da chave pública DNSTT. Por exemplo, para consultar
a chave ED25519 do OpenSSH:

```bash
ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
```

Copie o valor completo iniciado por `SHA256:` para **Servidor SSH e
Credenciais**. Salve a conexão e sincronize os perfis no aplicativo. Os perfis
antigos continuam disponíveis para edição; a verificação de identidade SSH
no aplicativo não é desativada.

## Perfis BTUN no LumeX VPN 5.0.7

Em Conexões, selecione SSH BHTTP, SSH XHTTP ou um dos transportes DTPROTO (TCP, BHTTP, XHTTP). Cadastre a conta no servidor de destino. O usuário pode informar suas credenciais no app. Nos perfis SSH, copie o fingerprint SHA256 da chave pública do sshd para o painel.

Em XHTTP, configure o Host HTTP que o servidor encaminha ao destino, o endereço e a porta do proxy e o SNI do certificado. O serviço precisa oferecer XHTTP sobre TLS com HTTP/2. SSH XHTTP encaminha ao SSH e DTPROTO XHTTP encaminha ao núcleo BTUN. O transporte XHTTP do Xray/VLESS tem configuração própria.

Na configuração dedicada de exemplo do servidor BTUN 1.0.44, DTPROTO recebe TCP em 7300, BHTTP em 7080 e XHTTP em 7443. Use as portas reais da sua instalação. O protocolo BTUN envia a autenticação no fluxo de transporte. Para proteger as credenciais em redes públicas, use XHTTP com TLS ou TCP com um terminador TLS e SNI correspondente. A instalação do painel não instala nem modifica esses serviços.


### Base estável LumeX VPN 5.0.12

Ao editar usuário ou senha, a borda arredondada da caixa inteira recebe
a cor do tema ativo. Não há mais contorno retangular dentro do campo.
O ícone do Android e os modos de conexão não mudaram.

Na VPS, atualize pela opção **13**, coloque `LumeX-VPN-5.0.12.apk` em
`apk/` e gere o APK com a mesma chave de assinatura já usada.

### Base estável LumeX VPN 5.0.11

Registros acompanha o tema ativo (Carbono, Órbita ou Essencial Marfim).
O X de fechar fica centralizado em Registros e no menu do app.
O ícone do Android e os modos de conexão não mudaram.

Na VPS, atualize pela opção **13**, coloque `LumeX-VPN-5.0.11.apk` em
`apk/` e gere o APK com a mesma chave de assinatura já usada.

### Base estável LumeX VPN 5.0.10

A versão 5.0.10 traz a tela inicial com o seletor **Escolha um visual**
recolhido por padrão, a marca LumeX VPN maior no rodapé e o ícone LX VPN
da versão anterior. Os modos de conexão e a sincronização não mudaram.

Atualize pela opção **13**, coloque `LumeX-VPN-5.0.10.apk` em `apk/` e
gere o APK pelo painel. Para instalar sobre a versão anterior, use o
APK gerado com a mesma chave da VPS.

### Base estável LumeX VPN 5.0.9

A versão 5.0.9 traz o ícone **LX VPN** para a tela inicial do Android, sem
alterar os temas ou protocolos. Mantém compileSdk 36, targetSdk 35 e minSdk 29.

Na VPS, atualize pela opção **13** e coloque `LumeX-VPN-5.0.9.apk` na pasta
`apk/` do compilador (a opção **14** pode copiar o arquivo). Na seleção
automática, a base oficial será validada sem precisar digitar SHA-256.
Gere o APK no painel e instale-o sobre a versão anterior usando a mesma
chave de assinatura da VPS. Não instale o APK base sobre o app já assinado.

### Base estável LumeX VPN 5.0.8

Em uma VPS existente, atualize pela opção **13**. Para usar a 5.0.8,
coloque `LumeX-VPN-5.0.8.apk` em `apk/` (a opção **14** também copia
o arquivo se ele já está em outro local da VPS). O APK base não vem embutido
no instalador. Abra **Build APK** no painel e gere normalmente. A base usa
compileSdk 36, targetSdk 35 e minSdk 29.

Instalações novas usam seleção automática. Instalações existentes que já
apontam para um nome oficial padrão na pasta `apk/` também entram nesse
modo, sem baixar da versão já configurada. Se a sua estiver fixada em uma base experimental ou personalizada,
use a opção **14** e responda **s** à pergunta sobre usar a base oficial
mais recente. Quem quiser manter a base fixada pode responder **N**.

O compilador escolhe a versão oficial mais alta disponível e verifica o
SHA-256 por conta própria. Se a mais recente estiver incompleta ou alterada,
registra o motivo e usa uma oficial anterior válida, se houver. Builds de
teste e arquivos que não estão no catálogo não entram na seleção automática.
A versão realmente usada aparece em `Base selecionada:` no log.

**Para publicar uma futura base oficial:** registre seu número de versão,
SHA-256, descrição e, opcionalmente, tamanho em bytes no
[`stable-bases.json`](lumex-apk-builder/patch/stable-bases.json). Entram nesse
catálogo somente versões já compatíveis com o formato de configuração do
painel. Em instalações atualizadas pela opção **13**, basta colocar a base
oficial com o nome `LumeX-VPN-X.Y.Z.apk` em `apk/` e gerar novamente:
não há SHA para digitar, nem alteração de configuração ou reinício para
selecionar o arquivo. Continue assinando com a mesma keystore da VPS.

### Enviar a base pelo navegador

Abra o Painel LumeX por HTTPS e vá a **Build APK → Enviar APK base → Escolher APK base**.
Selecione o APK base oficial; o painel valida o tamanho e o SHA-256 pelo catálogo,
guarda o arquivo sem substituir uma base já existente e atualiza o estado da tela.
Depois use **Gerar APK agora**. Não envie o APK já assinado pelo painel.

O envio é feito em blocos de 4 MiB (até 128 MiB no total), sem aumentar o limite
geral do proxy do LumeX. Se o menu indicar que o compilador ainda não está pronto
ou está fixado numa base manual, prepare-o pela **opção 14**. FTP/SFTP e a opção 14
continuam disponíveis. Quando há mais de uma base válida, continua valendo a seleção
da versão compatível mais recente.

### Base experimental com SDK 36

O compilador reconhece a base de teste `LumeX-VPN-5.0.7-SDK36-debug.apk` com SHA-256
`177f656dacfba841cc50e6b4480c75f6ee3b115c26ca5a7fdd8204a3232ca925`.
Isso não altera a seleção da base estável. A base foi compilada com `compileSdk 36`,
mantendo `targetSdk 35` e `minSdk 29`; não substitua um APK em produção para testá-la.

Em uma instalação de teste atualizada, copie a base para o diretório `apk/` do
compilador sem renomeá-la sobre outro arquivo. No `/etc/lumex-apk-build.env`
**da instalação de teste**, selecione a base pelo caminho absoluto em
`DT_APK_ORIG` e mantenha a keystore e a senha da própria instalação. Exemplo para o caminho padrão:

```ini
DT_APK_ORIG=/var/lib/lumex/apk-build/lumex-apk-builder/apk/LumeX-VPN-5.0.7-SDK36-debug.apk
```

Reinicie o serviço de teste e use **Build APK → Gerar APK**. Instale o APK
gerado pelo painel, não a base. Verifique se **Atualizar** traz um perfil de
teste e se a VPN navega e reconecta. Um APK assinado por outra chave não
atualiza uma instalação existente com o mesmo identificador.

### Teste integrado do gerador

Em um ambiente de desenvolvimento isolado, sem `/etc/lumex-apk-build.env`,
instale as dependências Node.js em `lumex-server` e coloque `aapt`,
`apksigner`, `zipalign`, `keytool`, `openssl` e `python3` no `PATH`. A partir da raiz:

```bash
LUMEX_TEST_APK_508=/caminho/LumeX-VPN-5.0.8.apk node --test lumex-server/test/*.test.js
```

O teste gera chaves temporárias, baixa o APK pelo painel autenticado e
verifica assinatura, identificação do pacote, arquivos embutidos e
resposta gRPC assinada sobre TLS. Para exercitar a base experimental,
informe também `LUMEX_TEST_APK_507_SDK36` com o caminho correspondente.
Se o diretório temporário padrão estiver cheio, use `TMPDIR` com espaço livre.

## Perfil SSH HCR 2.0

A partir da base Android LumeX 5.0.22, selecione **SSH HCR 2.0** ao
adicionar uma conexão. Use o host e a porta do serviço HCR 2.0 do
VPS Manager (não a porta SSH de destino). Em **Transporte HCR 2.0**,
selecione `plain` para HCR sem TLS externo ou `tls` para HCR com
certificado confiável para o host informado. O modo `auto` do servidor
aceita ambos; no painel, escolha qual o aplicativo deve usar.

Informe o fingerprint SHA256 da chave do OpenSSH de destino. Digite
usuário e senha SSH apenas no app. Não há payload HTTP nesse modo.
Os perfis HCR 2.0 são omitidos da sincronização assinada para clientes
que não anunciam suporte. Os demais protocolos continuam disponíveis.

## Textos do aplicativo

Abra **Aplicativo → Textos → Importar JSON**. O painel mostra os novos
textos antes de adicioná-los. Ele não substitui chaves existentes;
para editar uma personalização, altere a linha existente e salve.
A importação aceita `LBL_BTN_START`, `LBL_BTN_STOP`, `LBL_RECORD`,
`LBL_USERNAME` e `LBL_PASSWORD` no LumeX 5.0.23 ou posterior.
O LumeX 5.0.24 também aplica `LBL_STATE_CONNECTED`,
`LBL_STATE_DISCONNECTED`, `LBL_STATE_CONNECTING`, `LBL_SERVERS`
e `LBL_REFRESH`. O JSON deve conter uma lista de objetos com
as propriedades `label` e `text`. Use texto simples
de até 80 caracteres, sem HTML ou parâmetros. Cliques em **Salvar**
publicam as alterações; elas são aplicadas depois de **Atualizar**
no LumeX. Sem personalização, o APK continua
usando os textos originais.

## CheckUser LumeX

Em **Aplicativo → CheckUser**, marque **Permitir CheckUser no aplicativo**
e salve. O controle é global, fica desligado por padrão e não depende do
tema ativo. Depois de sincronizar, um APK compatível mostra o aviso se a
preferência local estiver ativada e a consulta estiver habilitada no
VPS-MANAGER para a conta autenticada.

- **SSH direto (`SSH_DIRECT`):** usa a sessão na porta SSH configurada no perfil
  (normalmente 22).
- **SSH + BHTTP clássico (`SSH_BHTTP`):** usa a sessão SSH dentro da conexão
  BHTTP, na porta BHTTP já configurada no perfil.
- **HCR 2.0, HCR Forjado e HCR Game:** suportados a partir do LumeX VPN
  5.0.53. A consulta usa a sessão SSH dentro da conexão HCR.
- **LXPROTO BHTTP e XHTTP:** no app 5.0.57+, use a API HTTPS de CheckUser
  instalada à parte no VPS-MANAGER. Em **Aplicativo → CheckUser**, mantenha a
  permissão ativa e preencha **URL HTTPS do CheckUser**, por exemplo
  `https://vpn.exemplo.com:2053/v1/checkuser`. Use **Salvar configuração**.
  O app recebe somente a URL no pacote do painel. A partir da versão 5.0.58,
  a consulta usa a sessão LXPROTO já autenticada: o cliente não cadastra token,
  e os dados acompanham a conta na próxima conexão manual. A versão 5.0.57
  ainda precisa do token individual legado. Remova a URL para desativar apenas
  a consulta LXPROTO.
- **BHTTP v2 (`SSH_BHTTP2`) e demais modos:** não suportados pelo CheckUser.

Em **Aparência do modal**, o administrador escolhe **Padrão**, **Aurora**,
**Cartão LX**, **Órbita** ou **Personalizar**. A última opção libera cinco
fontes, largura, altura mínima e cores do modal, inclusive data, usuário,
limite e botão OK. A prévia usa dados fictícios. Salve e atualize os perfis
no app; a aparência não altera a autorização da consulta. O app 5.0.54 ou
mais recente aplica a aparência; versões anteriores continuam com o layout
original.

O painel exibe os quatro temas em cartões e mantém a prévia abaixo. Em
**Personalizar**, ajuste fonte, largura, altura e cores; **OK** recolhe os
ajustes sem publicar. Use **Aplicar tema** para salvar a escolha e o estado do
CheckUser. Mudanças no seletor não exigem gerar outro APK a partir da 5.0.54.

Para atualizar uma instalação, execute **`lumex` → 13**, envie a base ARM64
8.0.1 em **Build APK** e gere o instalável com a chave do seu painel. Use a
mesma chave da instalação anterior para instalar por cima.

O pacote móvel assinado (`GetMobileBundle`) inclui a autorização e a
aparência do CheckUser e, quando habilitada, a URL para LXPROTO. O painel não
recebe os dados da conta. A consulta SSH continua sem porta extra, URL pública ou
senha separada. O controle do painel não instala nem ativa o serviço no VPS e
não altera as regras de vencimento ou limite.
Se a consulta não estiver disponível, a VPN permanece funcionando sem mostrar
o aviso.
