#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C.UTF-8 2>/dev/null || true

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo -e "\e[1;91mERRO: EXECUTE COMO ROOT (SUDO ./MENU.SH)\e[0m" >&2
  exit 1
fi

# ==============================================================================
# PALETA DE CORES ANSI (NEGRITO BRILHANTE)
# ==============================================================================
C="\e[1;96m"   # AZUL CIANO BRILHANTE NEGRITO (TEXTO PRINCIPAL E BORDAS)
Y="\e[1;93m"   # AMARELO BRILHANTE NEGRITO (COLCHETES E DESTAQUES)
W="\e[1;97m"   # BRANCO BRILHANTE NEGRITO (NÚMEROS E VALORES)
G="\e[1;92m"   # VERDE BRILHANTE NEGRITO (STATUS ONLINE / SUCESSO)
R="\e[1;91m"   # VERMELHO BRILHANTE NEGRITO (STATUS PARADO / ERRO)
NC="\e[0m"

# ==============================================================================
# CAMINHOS DO PROJETO LUMEX
# ==============================================================================
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="/opt/lumex-repo"
APP_DIR="/opt/lumex-server"
ENV_FILE="/etc/lumex-server.env"
BUILD_ENV_FILE="/etc/lumex-apk-build.env"
CERTS_DIR="${APP_DIR}/certs"
DATA_DIR="${APP_DIR}/data"
SERVICE_USER="lumex"
# Chaves do serviço (server.key etc.). Instalações antigas ainda podem tê-las em /root/lumex-secure
# até rodar a reinstalação (opção 01), que migra tudo.
KEYS_DIR="/var/lib/lumex/secure"
LEGACY_KEYS_DIR="/root/lumex-secure"
# Chave privada da CA: fica apenas com o root.
CA_KEY_DIR="/root/lumex-secure"
NGINX_SITE="/etc/nginx/sites-available/lumex-panel"
LOG_FILE="/var/log/lumex-server.log"

# REGISTRA ATALHO GLOBAL 'lumex' NO SISTEMA
if [[ -f "${SCRIPT_DIR}/menu.sh" && "${SCRIPT_DIR}" != "/usr/local/bin" ]]; then
  mkdir -p "${REPO_DIR}"
  if [[ "${SCRIPT_DIR}" != "${REPO_DIR}" ]]; then
    cp -rf "${SCRIPT_DIR}/." "${REPO_DIR}/"
  fi
  chmod +x "${REPO_DIR}/menu.sh"
  ln -sf "${REPO_DIR}/menu.sh" /usr/local/bin/lumex
fi

# ==============================================================================
# FUNÇÕES DE INTERFACE E UTILITÁRIOS
# ==============================================================================
BOX_WIDTH=60

box_top() {
  local line
  line=$(printf '═%.0s' $(seq 1 ${BOX_WIDTH}))
  echo -e "${C}╔${line}╗${NC}"
}

box_sep() {
  local line
  line=$(printf '═%.0s' $(seq 1 ${BOX_WIDTH}))
  echo -e "${C}╠${line}╣${NC}"
}

box_subsep() {
  local line
  line=$(printf '─%.0s' $(seq 1 ${BOX_WIDTH}))
  echo -e "${C}╟${line}╢${NC}"
}

box_bottom() {
  local line
  line=$(printf '═%.0s' $(seq 1 ${BOX_WIDTH}))
  echo -e "${C}╚${line}╝${NC}"
}

box_center() {
  local text="$1"
  local plain
  plain=$(echo -e "${text}" | sed -E 's/\x1B\[[0-9;]*[mK]//g')
  local len=${#plain}
  local total_pad=$((BOX_WIDTH - len))
  (( total_pad < 0 )) && total_pad=0
  local left_pad=$((total_pad / 2))
  local right_pad=$((total_pad - left_pad))
  printf "${C}║%*s%b%*s║${NC}\n" "${left_pad}" "" "${text}" "${right_pad}" ""
}

box_line() {
  local text="$1"
  local plain
  plain=$(echo -e "${text}" | sed -E 's/\x1B\[[0-9;]*[mK]//g')
  local inner=$((BOX_WIDTH - 2))
  local pad=$((inner - ${#plain}))
  (( pad < 0 )) && pad=0
  printf "${C}║ %b%*s ║${NC}\n" "${text}" "${pad}" ""
}

box_opt() {
  local num="$1"
  local label="$2"
  box_line "${Y}[${W}${num}${Y}] ${C}${label}"
}

pause() {
  echo ""
  read -rp "$(echo -e "${Y}[${W}ENTER${Y}] ${C}PRESSIONE ENTER PARA VOLTAR AO MENU...${NC}")" _
}

load_env() {
  DT_PUBLIC_HOST="NÃO CONFIGURADO"
  DT_GRPC_PORT="8443"
  DT_PANEL_PORT="8080"
  DT_TLS="1"
  DT_PANEL_USER="admin"
  DT_PANEL_PASS="***"
  if [[ -f "${ENV_FILE}" ]]; then
    set -a
    # shellcheck disable=SC1090
    source "${ENV_FILE}"
    set +a
  fi
}

set_env_var() {
  local key="$1"
  local val="$2"
  touch "${ENV_FILE}"
  chmod 600 "${ENV_FILE}"
  if grep -qE "^${key}=" "${ENV_FILE}"; then
    sed -i "s|^${key}=.*|${key}=${val}|" "${ENV_FILE}"
  else
    echo "${key}=${val}" >> "${ENV_FILE}"
  fi
}

get_status_label() {
  if systemctl is-active --quiet lumex-server 2>/dev/null; then
    echo -e "${G}ONLINE${NC}"
  elif [[ -d "${APP_DIR}" ]]; then
    echo -e "${R}PARADO${NC}"
  else
    echo -e "${Y}NÃO INSTALADO${NC}"
  fi
}

NGINX_HTTPS_SITE="/etc/nginx/sites-available/lumex-panel-https"

get_nginx_label() {
  if [[ -f /etc/nginx/sites-enabled/lumex-panel || -f /etc/nginx/sites-enabled/lumex-panel-https ]] && systemctl is-active --quiet nginx 2>/dev/null; then
    echo -e "${G}ATIVO${NC}"
  else
    echo -e "${Y}INATIVO${NC}"
  fi
}

get_ram_usage() {
  free -m | awk '/^Mem:/ {printf "%sMB / %sMB", $3, $2}'
}

ufw_active() {
  command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q "Status: active"
}

# true quando o painel só escuta em localhost (atrás do Nginx + SSL).
panel_is_private() {
  grep -qE '^DT_PANEL_BIND=(127\.0\.0\.1|::1)$' "${ENV_FILE}" 2>/dev/null
}

panel_url() {
  local site port domain scheme
  for scheme in https http; do
    site="$NGINX_HTTPS_SITE"
    [[ "$scheme" == https ]] || site="$NGINX_SITE"
    [[ -f "/etc/nginx/sites-enabled/${site##*/}" ]] && systemctl is-active --quiet nginx || continue
    port=$(site_port "$site" "$scheme")
    domain=$(awk '$1=="server_name" {sub(/;$/, "", $2); print $2; exit}' "$site")
    if [[ -n "$domain" && -n "$port" ]]; then
      [[ "$scheme:$port" != https:443 && "$scheme:$port" != http:80 ]] || port=""
      echo "${scheme}://${domain}${port:+:$port}"
      return
    fi
  done
  if panel_is_private; then echo "http://127.0.0.1:${DT_PANEL_PORT} (LOCAL)"
  else echo "http://${DT_PUBLIC_HOST}:${DT_PANEL_PORT}"; fi
}

# Caminho da server.key (novo local; cai para o antigo se ainda não migrou).
server_key_path() {
  if [[ -f "${KEYS_DIR}/server.key" ]]; then
    echo "${KEYS_DIR}/server.key"
  else
    echo "${LEGACY_KEYS_DIR}/server.key"
  fi
}

# ==============================================================================
# AÇÕES DO GERENCIADOR
# ==============================================================================
install_panel() {
  clear
  box_top
  box_center "${C}INSTALAR / REINSTALAR PAINEL LUMEX"
  box_bottom
  echo ""

  local default_ip
  default_ip="$(curl -4 -fsS --max-time 4 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')"

  read -rp "$(echo -e "${C}IP OU DOMÍNIO PÚBLICO ${Y}[${W}${default_ip}${Y}]${C}: ${W}")" host
  echo -en "${NC}"
  host="${host:-$default_ip}"

  read -rp "$(echo -e "${C}PORTA DO SERVIDOR GRPC ${Y}[${W}8443${Y}]${C}: ${W}")" grpc_port
  echo -en "${NC}"
  grpc_port="${grpc_port:-8443}"

  read -rp "$(echo -e "${C}PORTA DO PAINEL WEB ${Y}[${W}8080${Y}]${C}: ${W}")" panel_port
  echo -en "${NC}"
  panel_port="${panel_port:-8080}"

  read -rp "$(echo -e "${C}INSTALAR AMBIENTE DE BUILD APK NA VPS? ${Y}(${W}S${Y}/${W}N${Y})${C}: ${W}")" with_apk
  echo -en "${NC}"

  local repo_base="${SCRIPT_DIR}"
  [[ -d "${REPO_DIR}/lumex-server" ]] && repo_base="${REPO_DIR}"

  if [[ ! -f "${repo_base}/lumex-server/install.sh" ]]; then
    echo -e "${R}ERRO: ARQUIVOS DO INSTALADOR NÃO ENCONTRADOS EM ${W}${repo_base}${R}.${NC}"
    pause
    return
  fi

  echo ""
  local multiport_answer
  local -x LUMEX_MULTIPORT=${LUMEX_MULTIPORT:-0}
  if ! ufw_active && [[ ! -f /etc/lumex-multiport.interface ]]; then
    read -rp "Liberar TCP 80,81,443,2053,2083,2087,2096,8080,8081,8443,8888 para qualquer IPv4 após reiniciar? [s/N] " multiport_answer
    if [[ ${multiport_answer,,} == s ]]; then LUMEX_MULTIPORT=1; fi
  fi
  if [[ "${with_apk,,}" == "s" && -f "${repo_base}/install-all.sh" ]]; then
    chmod +x "${repo_base}/install-all.sh"
    if ! "${repo_base}/install-all.sh" "${host}" "${grpc_port}" "${panel_port}"; then
      echo -e "${R}INSTALAÇÃO INCOMPLETA. CONFIRA O ERRO ACIMA.${NC}"
      pause
      return
    fi
  else
    chmod +x "${repo_base}/lumex-server/install.sh"
    if ! "${repo_base}/lumex-server/install.sh" "${host}" "${grpc_port}" "${panel_port}"; then
      echo "Instalação incompleta. Confira o erro acima."
      pause
      return 1
    fi
  fi

  if ufw_active; then
    ufw allow "${grpc_port}/tcp" >/dev/null 2>&1 || true
    # Com Nginx na frente (painel só em localhost) a porta do painel não deve ficar aberta.
    if ! panel_is_private; then
      ufw allow "${panel_port}/tcp" >/dev/null 2>&1 || true
    fi
  fi

  echo -e "${G}INSTALAÇÃO CONCLUÍDA COM SUCESSO!${NC}"
  pause
}

service_action() {
  local action="$1"
  local label="$2"
  if [[ ! -f /etc/systemd/system/lumex-server.service ]]; then
    echo -e "${R}O SERVIÇO LUMEX-SERVER AINDA NÃO ESTÁ INSTALADO.${NC}"
    pause
    return
  fi
  echo -e "${C}==> ${label} SERVIÇO LUMEX-SERVER...${NC}"
  systemctl "${action}" lumex-server
  sleep 1
  echo -e "${C}STATUS ATUAL: $(get_status_label)"
  pause
}

site_port() {
  [[ -f "$1" ]] || return 0
  awk -v scheme="$2" '$1=="listen" && $2 ~ /^[0-9]+;?$/ {
    if ((scheme=="https") == ($0 ~ /[[:space:]]ssl[[:space:];]/)) {
      sub(/;$/, "", $2); print $2; exit
    }
  }' "$1"
}

change_proxy_port() (
  local scheme=$1 site=$NGINX_SITE port old domain enabled busy candidate backup
  local had_site=0 had_link=0
  [[ "$scheme" != https ]] || site=$NGINX_HTTPS_SITE
  enabled="/etc/nginx/sites-enabled/${site##*/}"
  if [[ "$scheme" == https && ! -f "$site" ]]; then
    echo "Ative um certificado primeiro."
    return 1
  fi
  old=$(site_port "$site" "$scheme") || return 1
  if [[ "$scheme" == https ]]; then
    echo "HTTPS CLOUDFLARE • 443 / 2053 / 2083 / 2087 / 2096 / 8443"
  fi
  read -rp "PORTA ${scheme^^} [${old:-81}]: " port || return 1
  port=${port:-${old:-81}}
  [[ "$port" =~ ^[1-9][0-9]{0,4}$ ]] && (( port <= 65535 )) || { echo "Porta inválida."; return 1; }
  if [[ "$scheme" == https && ! "$port" =~ ^(443|2053|2083|2087|2096|8443)$ ]]; then
    echo "Escolha uma das portas HTTPS listadas."
    return 1
  fi
  if [[ "$port" == "$DT_GRPC_PORT" || "$port" == "$DT_PANEL_PORT" ]]; then
    echo "Porta reservada pelo serviço LumeX."
    return 1
  fi
  busy=$(ss -H -ltn "sport = :$port") || return 1
  if [[ -n "$busy" && ( "$port" != "$old" || ! -f "$enabled" ) ]]; then
    echo "Essa porta já está em uso."
    return 1
  fi
  candidate=$(mktemp) || return 1
  backup=$(mktemp) || { rm -f "$candidate"; return 1; }
  trap 'rm -f "$candidate" "$backup"' EXIT
  if [[ -f "$site" ]]; then
    if [[ -z "$old" || $(awk '$1=="listen"{n++} END{print n+0}' "$site") != 1 ]]; then
      echo "Este site tem diretivas listen personalizadas. Confira $site antes de editar."
      return 1
    fi
    cp -p "$site" "$backup" || return 1
    had_site=1
    sed -E "s/^([[:space:]]*listen[[:space:]]+)$old([;[:space:]])/\\1$port\\2/" "$site" > "$candidate" || return 1
  else
    read -rp "DOMÍNIO DO PAINEL [$DT_PUBLIC_HOST]: " domain || return 1
    domain=${domain:-$DT_PUBLIC_HOST}
    [[ "$domain" =~ ^([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z0-9]{1,63}$ ]] || { echo "Host inválido."; return 1; }
    if ! command -v nginx >/dev/null; then
      apt-get update -qq && apt-get install -y nginx || return 1
    fi
    cat > "$candidate" <<EOF
server {
    listen ${port};
    server_name ${domain};
    client_max_body_size 25M;
    location / {
        proxy_pass http://127.0.0.1:${DT_PANEL_PORT};
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF
  fi
  if [[ -e "$enabled" || -L "$enabled" ]]; then
    [[ -L "$enabled" && $(readlink -f "$enabled") == "$site" ]] || { echo "Site ativo personalizado: $enabled"; return 1; }
    had_link=1
  fi
  install -m 644 "$candidate" "$site" || return 1
  if ln -sfn "$site" "$enabled" && nginx -t && systemctl reload-or-restart nginx; then
    if ufw_active; then ufw allow "$port/tcp" || return 1; fi
    echo "Porta ${scheme^^} configurada: $port. Confira a entrada TCP no firewall da hospedagem."
    echo "Painel: $(panel_url)"
  else
    if (( had_site )); then cp -p "$backup" "$site"; else rm -f "$site"; fi
    if (( ! had_link )); then rm -f "$enabled"; fi
    nginx -t && systemctl reload-or-restart nginx
    return 1
  fi
)

disable_proxy() {
  local enabled="/etc/nginx/sites-enabled/${1##*/}" consent
  [[ -L "$enabled" && $(readlink -f "$enabled") == "$1" ]] || { echo "Site gerenciado já desativado ou personalizado."; return 1; }
  if [[ "$1" == "$NGINX_SITE" && -n "$(site_port "$1" https)" ]]; then
    echo "O site legado também serve HTTPS. Revise $1 antes de desativá-lo."
    return 1
  fi
  read -rp "DESATIVAR O SITE ${1##*/} NO NGINX? [s/N] " consent
  [[ "${consent,,}" == s ]] || return 0
  rm "$enabled" || return 1
  if nginx -t && systemctl reload nginx; then
    echo "Site desativado. A configuração foi guardada para reativação."
  else
    ln -s "$1" "$enabled" && nginx -t && systemctl reload nginx
    return 1
  fi
}

restrict_panel_to_https() (
  load_env
  local site="$NGINX_HTTPS_SITE" enabled="/etc/nginx/sites-enabled/${NGINX_HTTPS_SITE##*/}"
  local domain port certificate backup confirm
  local -a trust=()
  [[ -f "$ENV_FILE" && -f "$site" && -f "$enabled" ]] && nginx -t || {
    echo "Primeiro configure e teste o site HTTPS do painel pela opção 3."
    return 1
  }
  domain=$(awk '$1=="server_name" {sub(/;$/, "", $2); print $2; exit}' "$site")
  port=$(site_port "$site" https)
  [[ "$domain" =~ ^([a-zA-Z0-9-]+\.)+[a-zA-Z0-9-]+$ && "$port" =~ ^[0-9]{1,5}$ ]] || {
    echo "Não foi possível identificar o domínio ou a porta do site HTTPS."
    return 1
  }
  certificate=$(awk '$1=="ssl_certificate" {sub(/;$/, "", $2); print $2; exit}' "$site")
  if [[ "$certificate" == /etc/nginx/ssl/lumex-panel/* ]]; then
    [[ -f "$certificate" ]] || return 1
    trust=(--cacert "$certificate")
  fi
  probe_https() {
    local body
    body=$(curl --noproxy '*' -fsS --connect-timeout 3 --max-time 6 "${trust[@]}" \
      --resolve "${domain}:${port}:127.0.0.1" "https://${domain}:${port}/") || return 1
    grep -Fq 'id="loginForm"' <<< "$body"
  }
  probe_https || { echo "O Nginx não apresentou a tela de login do LumeX por HTTPS. Nada foi alterado."; return 1; }
  echo "Confira se você consegue entrar em https://${domain}:${port} no navegador."
  read -rp "Login HTTPS confirmado? Fechar o acesso administrativo por HTTP? [s/N] " confirm || return 1
  [[ "${confirm,,}" == s ]] || return 0

  exec 9>/run/lumex-update.lock
  flock -n 9 || { echo "Conclua a atualização/configuração em andamento primeiro."; return 1; }
  backup=$(mktemp "${ENV_FILE}.https.XXXXXXXX") || return 1
  cp -p -- "$ENV_FILE" "$backup" || { rm -f -- "$backup"; return 1; }
  restore_panel_env() {
    if ! mv -f -- "$backup" "$ENV_FILE" || ! systemctl restart lumex-server; then
      echo "Não foi possível restaurar automaticamente. Confira $ENV_FILE e o serviço."
      return 1
    fi
    echo "A configuração anterior do painel foi restaurada."
  }
  if ! set_env_var DT_PANEL_BIND 127.0.0.1 ||
     ! set_env_var DT_PANEL_HTTPS_ONLY 1 ||
     ! systemctl restart lumex-server ||
     ! timeout 16 node "$APP_DIR/src/check_ready.js" "$(systemctl show -p MainPID --value lumex-server)" ||
     ! probe_https; then
    restore_panel_env
    return 1
  fi
  rm -f -- "$backup"
  echo "Painel restrito ao HTTPS; acesso HTTP direto ao LumeX desativado."
)

change_panel_username() (
  load_env
  local auth_file="${DT_DATA_DIR:-$DATA_DIR}/.panel_auth.json"
  local tool="$APP_DIR/src/panel_username.js" requested confirm current backup
  [[ -f "$ENV_FILE" && -f "$tool" ]] || { echo "Instale ou atualize o Painel LumeX primeiro."; return 1; }
  [[ ! -L "$ENV_FILE" && ! -L "$auth_file" ]] || { echo "Arquivos de credenciais inválidos."; return 1; }
  current=$(node "$tool" show "$auth_file") || return 1
  current=${current:-$DT_PANEL_USER}
  echo "Usuário atual: $current"
  read -rp "Novo usuário administrativo: " requested || return 1
  [[ "$requested" =~ ^[a-zA-Z0-9][a-zA-Z0-9._-]{2,31}$ ]] || {
    echo "Use de 3 a 32 letras, números, pontos, hífens ou sublinhados; comece com letra ou número."
    return 1
  }
  [[ "$requested" != "$current" ]] || { echo "O usuário já está configurado."; return 0; }
  read -rp "A alteração mantém a senha, reinicia o painel e encerra sessões abertas. Continuar? [s/N] " confirm || return 1
  [[ "${confirm,,}" == s ]] || return 0

  exec 9>/run/lumex-update.lock
  flock -n 9 || { echo "Conclua a atualização/configuração em andamento primeiro."; return 1; }
  backup=$(mktemp -d /etc/.lumex-username.XXXXXXXX) || return 1
  local was_active=0 saved=0 completed=0
  if systemctl is-active --quiet lumex-server; then was_active=1; fi
  rollback_username() {
    local code=$? restored=1
    trap - EXIT INT TERM
    if (( saved && !completed )); then
      cp -p -- "$backup/env" "$ENV_FILE" || restored=0
      if [[ -f "$backup/auth" ]]; then cp -p -- "$backup/auth" "$auth_file" || restored=0; fi
      if (( was_active )); then systemctl restart lumex-server || restored=0
      else systemctl stop lumex-server || restored=0; fi
      if (( restored )); then echo "A alteração falhou; as credenciais anteriores foram restauradas."
      else echo "Falha na restauração automática. O backup protegido permanece em $backup."; exit 1; fi
    fi
    rm -rf -- "$backup"
    exit "$code"
  }
  trap rollback_username EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM
  if (( was_active )); then systemctl stop lumex-server || return 1; fi
  if ! cp -p -- "$ENV_FILE" "$backup/env" ||
     { [[ -e "$auth_file" ]] && ! cp -p -- "$auth_file" "$backup/auth"; }; then
    if (( was_active )); then systemctl start lumex-server || true; fi
    return 1
  fi
  saved=1
  node "$tool" change "$ENV_FILE" "$auth_file" "$requested" || return 1
  if (( was_active )); then
    systemctl start lumex-server || return 1
    timeout 16 node "$APP_DIR/src/check_ready.js" "$(systemctl show -p MainPID --value lumex-server)" || return 1
  fi
  completed=1
  echo "Usuário alterado para $requested. A senha não mudou."
)

web_menu() {
  local choice confirm
  while true; do
    load_env
    clear
    box_top
    box_center "${C}PAINEL WEB • NGINX E CERTIFICADOS"
    box_sep
    box_line "${C}NGINX: $(get_nginx_label)"
    box_line "${C}ACESSO: ${W}$(panel_url)"
    box_sep
    box_opt "1" "VER ENDEREÇOS E DADOS DE ACESSO"
    box_opt "2" "ATIVAR OU ALTERAR PORTA HTTP DO NGINX"
    box_opt "3" "ATIVAR HTTPS / ESCOLHER CERTIFICADO"
    box_opt "4" "ATIVAR OU ALTERAR PORTA HTTPS"
    box_opt "5" "DESATIVAR SITE HTTP DO PAINEL"
    box_opt "6" "DESATIVAR SITE HTTPS DO PAINEL"
    box_subsep
    box_opt "7" "DESINSTALAR NGINX DA VPS"
    box_opt "8" "RESTRINGIR PAINEL AO HTTPS (APÓS TESTAR LOGIN)"
    box_opt "0" "VOLTAR AO MENU PRINCIPAL"
    box_bottom
    read -rp "$(echo -e "${C}DIGITE A OPÇÃO: ${NC}")" choice || return
    case "$choice" in
      1) show_credentials; continue ;;
      2) change_proxy_port http || echo "Confira a mensagem acima." ;;
      3) configure_panel_https || echo "Confira a mensagem acima." ;;
      4) change_proxy_port https || echo "Confira a mensagem acima." ;;
      5) disable_proxy "$NGINX_SITE" || echo "Confira a mensagem acima." ;;
      6) disable_proxy "$NGINX_HTTPS_SITE" || echo "Confira a mensagem acima." ;;
      7)
        echo "A remoção afeta TODOS os sites servidos pelo Nginx nesta VPS."
        read -rp "DIGITE DESINSTALAR PARA CONTINUAR: " confirm
        if [[ "$confirm" == DESINSTALAR ]]; then
          local -a packages=()
          mapfile -t packages < <(dpkg-query -W -f='${db:Status-Status} ${Package}\n' 'nginx*' 2>/dev/null | awk '$1=="installed" && $2 ~ /^nginx(-(core|common|full|light|extras))?$/ {print $2}')
          if (( ${#packages[@]} )); then apt-get remove "${packages[@]}" || echo "Remoção não concluída."
          else echo "Nenhum pacote Nginx instalado pelo apt."; fi
        fi ;;
      8) restrict_panel_to_https || echo "Confira a mensagem acima." ;;
      0|00) return 0 ;;
      *) echo "Opção inválida." ;;
    esac
    pause
  done
}

configure_panel_https() (
  load_env
  local domain consent token credentials cert_dir candidate backup enabled
  read -rp "Domínio HTTPS do painel (ex.: painel.exemplo.com): " domain
  domain=${domain,,}
  if [[ ! "$domain" =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$ || ${#domain} -gt 253 ]]; then
    echo "Domínio inválido."
    return 1
  fi
  local mode cert_name listener
  local -a auth_args=() verify_args=()
  local port
  port=$(site_port "$NGINX_HTTPS_SITE" https)
  port=${port:-443}
  clear
  box_top
  box_center "${C}CERTIFICADO HTTPS DO PAINEL"
  box_sep
  box_opt "1" "LET'S ENCRYPT VIA HTTP • SEM TOKEN"
  box_line "${W}O DESAFIO USA A PORTA 80 PÚBLICA."
  box_opt "2" "AUTOASSINADO LOCAL"
  box_line "${W}EXIGE CONFIANÇA MANUAL NO CERTIFICADO."
  box_opt "3" "LET'S ENCRYPT VIA DNS • TOKEN CLOUDFLARE"
  box_sep
  box_opt "0" "VOLTAR"
  box_bottom
  read -rp "$(echo -e "${C}TIPO DE CERTIFICADO: ${NC}")" mode
  case "$mode" in
    0|"") return 0 ;;
    1|2|3) ;;
    *) echo "Opção inválida."; return 1 ;;
  esac
  echo "PORTAS HTTPS • 443 / 2053 / 2083 / 2087 / 2096 / 8443"
  local selected
  read -rp "PORTA HTTPS [$port]: " selected || return 1
  port=${selected:-$port}
  if [[ ! "$port" =~ ^(443|2053|2083|2087|2096|8443)$ || "$port" == "$DT_PANEL_PORT" || "$port" == "$DT_GRPC_PORT" ]]; then
    echo "Porta incompatível ou reservada pelo serviço LumeX."
    return 1
  fi
  listener=$(ss -H -ltnp "sport = :$port") || return 1
  if [[ -n "$listener" ]] && grep -qv '"nginx"' <<< "$listener"; then
    echo "Outro processo ocupa a porta $port."
    return 1
  fi
  case "$mode" in
    1|3) read -rp "Aceita os termos do Let's Encrypt e deseja ativar HTTPS na porta ${port}? [s/N] " consent ;;
    2) read -rp "Deseja gerar o certificado autoassinado e ativar HTTPS na porta ${port}? [s/N] " consent ;;
    *) echo "Opção inválida."; return 1 ;;
  esac
  [[ "${consent,,}" == s ]] || return 0

  if [[ "$mode" == 1 ]]; then
    listener=$(ss -H -ltnp 'sport = :80') || return 1
    if [[ -n "$listener" ]] && grep -qv '"nginx"' <<< "$listener"; then
      echo "Outro serviço ocupa a porta 80. Use DNS ou disponibilize a porta ao Nginx."
      return 1
    fi
  fi
  apt-get update -qq || return 1
  case "$mode" in
    1)
      apt-get install -y nginx certbot python3-certbot-nginx || return 1
      auth_args=(--authenticator nginx)
      cert_name="lumex-panel-http-${domain}"
      if ufw_active; then ufw allow 80/tcp || return 1; fi
      ;;
    2)
      apt-get install -y nginx openssl || return 1
      local private_dir="/etc/nginx/ssl/lumex-panel"
      install -d -m 700 "$private_dir" || return 1
      cert_dir=$(mktemp -d "${private_dir}/${domain}.XXXXXX") || return 1
      (umask 077; openssl req -x509 -nodes -newkey rsa:2048 -sha256 -days 365 \
        -subj "/CN=${domain}" -addext "subjectAltName=DNS:${domain}" \
        -keyout "$cert_dir/privkey.pem" -out "$cert_dir/fullchain.pem") || return 1
      verify_args=(--cacert "$cert_dir/fullchain.pem")
      ;;
    3)
      apt-get install -y nginx certbot python3-certbot-dns-cloudflare || return 1
      credentials="/etc/letsencrypt/lumex-dns-${domain}.ini"
      if [[ ! -s "$credentials" ]]; then
        read -rsp "Token Cloudflare com permissão DNS Edit para a zona: " token
        echo
        [[ -n "$token" ]] || { echo "Token vazio."; return 1; }
        (umask 077; printf 'dns_cloudflare_api_token = %s\n' "$token" > "$credentials") || return 1
        unset token
      fi
      chmod 600 "$credentials" || return 1
      auth_args=(--dns-cloudflare --dns-cloudflare-credentials "$credentials")
      cert_name="lumex-panel-${domain}"
      ;;
  esac
  if [[ "$mode" != 2 ]]; then
    certbot certonly "${auth_args[@]}" \
      --cert-name "$cert_name" -d "$domain" --non-interactive --agree-tos \
      --register-unsafely-without-email --keep-until-expiring \
      --deploy-hook '/bin/sh -c "if systemctl is-active --quiet nginx; then nginx -t && systemctl reload nginx; fi"' || {
      echo "Falha na emissão. Confira a mensagem do Certbot antes de tentar novamente."
      return 1
    }
    cert_dir="/etc/letsencrypt/live/$cert_name"
  fi
  enabled="/etc/nginx/sites-enabled/lumex-panel-https"
  candidate=$(mktemp) || return 1
  backup=$(mktemp) || { rm -f "$candidate"; return 1; }
  trap 'rm -f "$candidate" "$backup"' EXIT
  local had_site=0 had_link=0
  if [[ -f "$NGINX_HTTPS_SITE" ]]; then
    cp -p "$NGINX_HTTPS_SITE" "$backup" || return 1
    had_site=1
  fi
  [[ ! -L "$enabled" ]] || had_link=1
  cat > "$candidate" <<EOF
server {
    listen ${port} ssl;
    server_name ${domain};
    ssl_certificate ${cert_dir}/fullchain.pem;
    ssl_certificate_key ${cert_dir}/privkey.pem;
    client_max_body_size 25M;

    location / {
        proxy_pass http://127.0.0.1:${DT_PANEL_PORT};
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF
  install -m 644 "$candidate" "$NGINX_HTTPS_SITE" || return 1
  if ln -sfn "$NGINX_HTTPS_SITE" "$enabled" && nginx -t && systemctl reload-or-restart nginx &&
     curl --retry 4 --retry-delay 1 --retry-all-errors --retry-max-time 15 "${verify_args[@]}" --noproxy '*' -fsS -o /dev/null --connect-timeout 5 --max-time 10 \
       --resolve "${domain}:${port}:127.0.0.1" "https://${domain}:${port}/"; then
    if ufw_active; then ufw allow "$port/tcp" || return 1; fi
    echo "HTTPS do painel ativo: $(panel_url)"
    if [[ "$mode" == 2 ]]; then
      echo "Certificado local válido por 365 dias: $cert_dir/fullchain.pem"
    else
      systemctl enable --now certbot.timer || return 1
      echo "Na Cloudflare, aponte o registro do painel para a VPS e use Full (strict)."
    fi
  else
    echo "Certificado configurado em $cert_dir/fullchain.pem:"
    openssl x509 -in "$cert_dir/fullchain.pem" -noout -issuer -subject -fingerprint -sha256 || true
    echo "Certificado apresentado localmente na $port para $domain, antes da restauração:"
    timeout 5 openssl s_client -connect "127.0.0.1:$port" -servername "$domain" </dev/null 2>/dev/null |
      openssl x509 -noout -issuer -subject -fingerprint -sha256 || true
    if (( had_site )); then cp -p "$backup" "$NGINX_HTTPS_SITE"; else rm -f "$NGINX_HTTPS_SITE"; fi
    if (( ! had_link )); then rm -f "$enabled"; fi
    nginx -t && systemctl reload-or-restart nginx
    echo "Falha ao ativar HTTPS. Configuração anterior restaurada."
    return 1
  fi
)

configure_domain() (
  clear
  load_env
  [[ -f "$ENV_FILE" ]] || { echo "Instale o painel primeiro."; pause; return; }
  box_top
  box_center "${C}HOST PÚBLICO DO APP • GRPC"
  box_line "${W}Host atual: ${DT_PUBLIC_HOST}:${DT_GRPC_PORT}"
  box_opt "1" "CONFIGURAR DOMÍNIO / SUBDOMÍNIO"
  box_opt "2" "REMOVER DOMÍNIO DO APP E USAR IPV4 DA VPS"
  box_opt "0" "VOLTAR"
  box_bottom
  local choice host kind server_key tmp
  read -rp "Opção: " choice
  case "$choice" in
    1)
      echo "Para gRPC direto na 8443, use DNS Only na Cloudflare."
      read -rp "Domínio ou subdomínio do app: " host
      host=${host,,}
      host=${host#https://}; host=${host#http://}; host=${host%/}
      if [[ ! "$host" =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$ || ${#host} -gt 253 ]]; then
        echo "Domínio inválido."; pause; return
      fi
      kind=DNS ;;
    2)
      echo "O painel web e os registros DNS continuam sob sua administração."
      read -rp "IPv4 público da VPS: " host
      if ! python3 -c 'import ipaddress, sys; ipaddress.IPv4Address(sys.argv[1])' "$host" 2>/dev/null; then
        echo "IPv4 inválido."; pause; return
      fi
      kind=IP ;;
    *) return ;;
  esac
  server_key=$(server_key_path)
  tmp=$(mktemp -d "$CERTS_DIR/.host.XXXXXXXX") || return 1
  trap 'rm -rf -- "$tmp"' EXIT
  cp -p "$ENV_FILE" "$tmp/env" || return 1
  if [[ ${DT_TLS:-1} == 1 ]]; then
    cp -p "$CERTS_DIR/server.pem" "$tmp/old.pem" || return 1
    openssl req -new -key "$server_key" -subj "/CN=$host" -out "$tmp/server.csr" || return 1
    printf 'subjectAltName=%s:%s\nextendedKeyUsage=serverAuth\n' "$kind" "$host" > "$tmp/ext.cnf"
    openssl x509 -req -in "$tmp/server.csr" -CA "$CERTS_DIR/ca.pem" -CAkey "$CA_KEY_DIR/ca.key" \
      -set_serial "0x$(openssl rand -hex 16)" -out "$tmp/new.pem" -days 3650 -sha256 -extfile "$tmp/ext.cnf" || return 1
    openssl verify -CAfile "$CERTS_DIR/ca.pem" "$tmp/new.pem" || return 1
    chmod 644 "$tmp/new.pem" && mv -f "$tmp/new.pem" "$CERTS_DIR/server.pem" || return 1
  fi
  if ! set_env_var DT_PUBLIC_HOST "$host" || ! systemctl restart lumex-server; then
    cp -p "$tmp/env" "$ENV_FILE" || return 1
    if [[ -f "$tmp/old.pem" ]]; then mv -f "$tmp/old.pem" "$CERTS_DIR/server.pem" || return 1; fi
    systemctl restart lumex-server || return 1
    echo "Falha na alteração. Host anterior restaurado."; pause; return
  fi
  echo "Destino para as próximas builds: $host:$DT_GRPC_PORT"
  pause
)

change_panel_port() {
  clear
  load_env
  box_top
  box_center "${C}ALTERAR PORTA PADRÃO DO PAINEL WEB"
  box_bottom
  echo ""
  echo -e "${C}PORTA ATUAL DO PAINEL : ${W}${DT_PANEL_PORT}${NC}"
  echo -e "${C}PORTA ATUAL DO GRPC   : ${W}${DT_GRPC_PORT}${NC}"
  echo ""

  read -rp "$(echo -e "${C}NOVA PORTA PARA O PAINEL WEB ${Y}(${W}1-65535${Y})${C}: ${W}")" new_port
  echo -en "${NC}"

  if [[ ! "${new_port}" =~ ^[0-9]+$ ]] || (( new_port < 1 || new_port > 65535 )); then
    echo -e "${R}PORTA INVÁLIDA.${NC}"
    pause
    return
  fi

  if [[ "${new_port}" == "${DT_GRPC_PORT}" ]]; then
    echo -e "${R}A PORTA DO PAINEL NÃO PODE SER IGUAL À PORTA GRPC (${W}${DT_GRPC_PORT}${R}).${NC}"
    pause
    return
  fi

  if ss -tuln | grep -qE ":${new_port}\b" && [[ "${new_port}" != "${DT_PANEL_PORT}" ]]; then
    echo -e "${R}A PORTA ${W}${new_port}${R} JÁ ESTÁ EM USO POR OUTRO SERVIÇO.${NC}"
    pause
    return
  fi

  set_env_var "DT_PANEL_PORT" "${new_port}"

  local site
  for site in "$NGINX_SITE" "$NGINX_HTTPS_SITE"; do
    [[ -f "$site" ]] || continue
    sed -i "s|proxy_pass http://127.0.0.1:[0-9]\+;|proxy_pass http://127.0.0.1:${new_port};|g" "$site"
  done
  if [[ -f "$NGINX_SITE" || -f "$NGINX_HTTPS_SITE" ]]; then
    nginx -t && systemctl reload nginx
  fi

  if ufw_active && ! panel_is_private; then
    ufw allow "${new_port}/tcp" >/dev/null 2>&1 || true
  fi

  systemctl restart lumex-server 2>/dev/null || true
  echo -e "${G}PORTA DO PAINEL ALTERADA PARA ${W}${new_port}${G} COM SUCESSO!${NC}"
  if panel_is_private; then
    echo -e "${C}ACESSO: ${W}$(panel_url)${C}${NC}"
  else
    echo -e "${C}NOVO ACESSO: ${W}http://${DT_PUBLIC_HOST}:${new_port}${NC}"
  fi
  pause
}

change_grpc_port() {
  clear
  load_env
  box_top
  box_center "${C}ALTERAR PORTA DO SERVIDOR GRPC"
  box_bottom
  echo ""
  echo -e "${C}PORTA ATUAL DO GRPC   : ${W}${DT_GRPC_PORT}${NC}"
  echo -e "${C}PORTA ATUAL DO PAINEL : ${W}${DT_PANEL_PORT}${NC}"
  echo ""

  read -rp "$(echo -e "${C}NOVA PORTA PARA O SERVIDOR GRPC ${Y}(${W}1-65535${Y})${C}: ${W}")" new_grpc
  echo -en "${NC}"

  if [[ ! "${new_grpc}" =~ ^[0-9]+$ ]] || (( new_grpc < 1 || new_grpc > 65535 )); then
    echo -e "${R}PORTA INVÁLIDA.${NC}"
    pause
    return
  fi

  if [[ "${new_grpc}" == "${DT_PANEL_PORT}" ]]; then
    echo -e "${R}A PORTA GRPC NÃO PODE SER IGUAL À PORTA DO PAINEL (${W}${DT_PANEL_PORT}${R}).${NC}"
    pause
    return
  fi

  if ss -tuln | grep -qE ":${new_grpc}\b" && [[ "${new_grpc}" != "${DT_GRPC_PORT}" ]]; then
    echo -e "${R}A PORTA ${W}${new_grpc}${R} JÁ ESTÁ EM USO POR OUTRO SERVIÇO.${NC}"
    pause
    return
  fi

  set_env_var "DT_GRPC_PORT" "${new_grpc}"

  if ufw_active; then
    ufw allow "${new_grpc}/tcp" >/dev/null 2>&1 || true
  fi

  systemctl restart lumex-server 2>/dev/null || true
  echo -e "${G}PORTA GRPC ALTERADA PARA ${W}${new_grpc}${G} COM SUCESSO!${NC}"
  echo -e "${Y}LEMBRETE: GERE UM NOVO APK APONTANDO PARA A PORTA ${W}${new_grpc}${Y}.${NC}"
  pause
}

show_credentials() {
  clear
  load_env
  box_top
  box_center "${C}CREDENCIAIS E ENDPOINTS DO SISTEMA"
  box_sep
  box_line "${C}STATUS   : $(get_status_label)"
  box_line "${C}NGINX    : $(get_nginx_label)"
  box_line "${C}HOST     : ${W}${DT_PUBLIC_HOST}"
  box_line "${C}PAINEL   : ${W}$(panel_url)"
  box_line "${C}GRPC     : ${W}${DT_PUBLIC_HOST}:${DT_GRPC_PORT} ${Y}(${W}TLS=${DT_TLS}${Y})"
  local panel_user
  panel_user=$(node "$APP_DIR/src/panel_username.js" show "${DT_DATA_DIR:-$DATA_DIR}/.panel_auth.json") || panel_user=
  box_line "${C}USUÁRIO  : ${W}${panel_user:-$DT_PANEL_USER}"
  # Se a senha foi trocada no painel, DT_PANEL_PASS do .env está desatualizada e não vale mais.
  if [[ -f "${DATA_DIR}/.panel_auth.json" ]]; then
    box_line "${C}SENHA    : ${W}PERSONALIZADA ${Y}(DEFINIDA NO PAINEL)"
    box_line "${C}ESQUECEU? ${Y}USE ${W}11 → 2${Y} PARA REDEFINIR."
  else
    box_line "${C}SENHA    : ${W}${DT_PANEL_PASS}"
  fi
  box_bottom
  pause
}

reset_panel_password() {
  clear
  load_env
  box_top
  box_center "${C}REDEFINIR SENHA DO PAINEL"
  box_bottom
  echo ""
  if [[ ! -f "${ENV_FILE}" ]]; then
    echo -e "${R}O SERVIDOR AINDA NÃO ESTÁ INSTALADO.${NC}"
    pause
    return
  fi

  read -rp "$(echo -e "${Y}GERAR UMA NOVA SENHA ALEATÓRIA E ENCERRAR TODAS AS SESSÕES? ${Y}(${W}S${Y}/${W}N${Y})${C}: ${W}")" confirm
  echo -en "${NC}"
  if [[ "${confirm,,}" != "s" ]]; then
    return
  fi

  local new_pass
  new_pass="$(openssl rand -base64 18 | tr -dc 'A-Za-z0-9' | head -c 16)"
  rm -f "${DATA_DIR}/.panel_auth.json"
  set_env_var "DT_PANEL_PASS" "${new_pass}"
  systemctl restart lumex-server 2>/dev/null || true

  echo -e "${G}SENHA REDEFINIDA!${NC}"
  echo -e "${C}USUÁRIO : ${W}${DT_PANEL_USER}${NC}"
  echo -e "${C}SENHA   : ${W}${new_pass}${NC}"
  echo -e "${Y}ALTERE-A NO PAINEL (ALTERAR SENHA) APÓS O PRIMEIRO ACESSO.${NC}"
  pause
}

credentials_menu() {
  local choice
  while true; do
    clear
    box_top
    box_center "${C}CREDENCIAIS DO PAINEL ADMINISTRATIVO"
    box_sep
    box_opt "1" "ALTERAR USUÁRIO DO PAINEL"
    box_opt "2" "REDEFINIR SENHA DO PAINEL"
    box_opt "0" "VOLTAR AO MENU PRINCIPAL"
    box_bottom
    read -rp "$(echo -e "${C}DIGITE A OPÇÃO: ${NC}")" choice || return 0
    case "$choice" in
      1|01) change_panel_username || echo "Confira a mensagem acima."
            pause ;;
      2|02) reset_panel_password ;;
      0|00) return 0 ;;
      *) echo "Opção inválida."; pause ;;
    esac
  done
}

uninstall_panel() {
  clear
  box_top
  box_center "${R}DESINSTALAR PAINEL E SERVIDOR LUMEX"
  box_bottom
  echo ""

  read -rp "$(echo -e "${Y}CONFIRMA A DESINSTALAÇÃO DO LUMEX-SERVER? ${Y}(${W}S${Y}/${W}N${Y})${C}: ${W}")" confirm
  echo -en "${NC}"
  if [[ "${confirm,,}" != "s" ]]; then
    return
  fi

  read -rp "$(echo -e "${C}APAGAR TAMBÉM BANCO JSON, TEMAS E CERTIFICADOS? ${Y}(${W}S${Y}/${W}N${Y})${C}: ${W}")" wipe_data
  echo -en "${NC}"

  systemctl stop lumex-server 2>/dev/null || true
  systemctl disable lumex-server 2>/dev/null || true
  rm -f /etc/systemd/system/lumex-server.service
  systemctl daemon-reload

  rm -f "${NGINX_SITE}" /etc/nginx/sites-enabled/lumex-panel "$NGINX_HTTPS_SITE" /etc/nginx/sites-enabled/lumex-panel-https
  systemctl reload nginx 2>/dev/null || true

  if [[ "${wipe_data,,}" == "s" ]]; then
    rm -rf "${APP_DIR}"
    rm -f "${ENV_FILE}" "${LOG_FILE}"
    echo -e "${G}PAINEL E DADOS REMOVIDOS. CHAVES EM ${W}${KEYS_DIR}${G}, ${W}${CA_KEY_DIR}${G} E CONFIGURAÇÃO DE ASSINATURA PRESERVADAS.${NC}"
  else
    rm -rf "${APP_DIR}/src" "${APP_DIR}/public" "${APP_DIR}/protos" "${APP_DIR}/node_modules" "${APP_DIR}/package.json"
    echo -e "${G}SERVIÇO REMOVIDO. DADOS EM ${W}${APP_DIR}/data${G} E CHAVES EM ${W}${KEYS_DIR}${G} MANTIDOS.${NC}"
  fi

  if [[ -f /etc/lumex-multiport.interface ]]; then
    bash "$REPO_DIR/lumex-server/multiport.sh" uninstall || return 1
  fi
  rm -f /etc/logrotate.d/lumex-server
  rm -f /usr/local/bin/lumex
  rm -rf "${REPO_DIR}"
  pause
}

# ==============================================================================
# LOOP PRINCIPAL DO MENU
# ==============================================================================
while true; do
  load_env
  clear
  box_top
  box_center "${C}LUMEX • GERENCIADOR OFICIAL DE SERVIDOR"
  box_sep
  box_line "${C}STATUS : $(get_status_label)   ${C}│ NGINX : $(get_nginx_label)   ${C}│ RAM: ${W}$(get_ram_usage)"
  box_line "${C}HOST   : ${W}${DT_PUBLIC_HOST}"
  box_line "${C}PAINEL : ${W}:${DT_PANEL_PORT}        ${C}│ GRPC  : ${W}:${DT_GRPC_PORT} ${Y}(${W}TLS=${DT_TLS}${Y})"
  box_sep
  box_opt "01" "INSTALAR / REINSTALAR PAINEL E SERVIDOR"
  box_opt "02" "INICIAR SERVIÇO DO PAINEL"
  box_opt "03" "PARAR SERVIÇO DO PAINEL"
  box_opt "04" "REINICIAR SERVIÇO DO PAINEL"
  box_subsep
  box_opt "05" "HOST DO APP • CONFIGURAR DOMÍNIO OU USAR IP"
  box_opt "06" "MUDAR PORTA PADRÃO DO PAINEL WEB"
  box_opt "07" "MUDAR PORTA DO SERVIDOR GRPC"
  box_subsep
  box_opt "08" "PAINEL WEB • NGINX, CERTIFICADOS E ACESSO"
  box_opt "09" "MONITORAR LOGS EM TEMPO REAL (CTRL+C SAI)"
  box_opt "10" "DESINSTALAR PAINEL COMPLETAMENTE"
  box_opt "11" "CREDENCIAIS DO PAINEL ADMINISTRATIVO"
  box_opt "13" "ATUALIZAR GERENCIADOR, PAINEL E COMPILADOR"
  box_opt "14" "CONFIGURAR BUILD APK (SEM REINSTALAR PAINEL)"
  box_subsep
  box_opt "00" "SAIR DO GERENCIADOR"
  box_bottom
  echo ""
  read -rp "$(echo -e "${Y}[${W}►${Y}] ${C}DIGITE A OPÇÃO DESEJADA: ${W}")" opt
  echo -en "${NC}"

  case "${opt}" in
    1|01) install_panel ;;
    2|02) service_action "start" "INICIANDO" ;;
    3|03) service_action "stop" "PARANDO" ;;
    4|04) service_action "restart" "REINICIANDO" ;;
    5|05) configure_domain ;;
    6|06) change_panel_port ;;
    7|07) change_grpc_port ;;
    8|08|12) web_menu ;;
    9|09) clear; tail -n 50 -f "${LOG_FILE}" || true ;;
    10)   uninstall_panel ;;
    11)   credentials_menu ;;
    13)   if bash "$REPO_DIR/atualizar.sh"; then exec bash "$REPO_DIR/menu.sh"; fi
          pause ;;
    14)   clear
          if ! bash "$REPO_DIR/configurar-build-apk.sh"; then
            echo -e "${R}NÃO FOI POSSÍVEL CONCLUIR A CONFIGURAÇÃO DO BUILD APK.${NC}"
          fi
          pause ;;
    0|00) clear; exit 0 ;;
    *)    echo -e "${R}OPÇÃO INVÁLIDA! TENTE NOVAMENTE.${NC}"; sleep 1 ;;
  esac
done
