#!/usr/bin/env bash
set -euo pipefail

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "Erro: execute como root (sudo ./install.sh)" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVICE_USER="lumex"
STATE_DIR="/var/lib/lumex"
APP_DIR="/opt/lumex-server"
DATA_DIR="${APP_DIR}/data"
CERTS_DIR="${APP_DIR}/certs"
# Chaves usadas pelo serviço (server.key, chave de assinatura das respostas, keystore do APK).
KEYS_DIR="${STATE_DIR}/secure"
# A chave privada da CA fica SOMENTE com o root: o serviço nunca precisa dela.
CA_KEY_DIR="/root/lumex-secure"
BUILD_ROOT="${STATE_DIR}/apk-build"
LEGACY_KEYS_DIR="/root/lumex-secure"
LEGACY_BUILD_ROOT="/root/lumex-apk-build"
ENV_FILE="/etc/lumex-server.env"
BUILD_ENV_FILE="/etc/lumex-apk-build.env"
LOG_FILE="/var/log/lumex-server.log"

PUBLIC_HOST="${1:-}"
GRPC_PORT="${2:-8443}"
PANEL_PORT="${3:-8080}"

if [[ -z "$PUBLIC_HOST" ]]; then
  PUBLIC_HOST="$(curl -4 -fsS --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')"
fi

echo "==> Instalando dependências do sistema..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl openssl ca-certificates gnupg jq logrotate

# Node.js: repositório apt oficial da NodeSource com chave GPG verificada pelo apt
# (método manual documentado), em vez de executar um script remoto com `curl | bash`.
if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | sed 's/v//' | cut -d. -f1)" -lt 18 ]]; then
  echo "==> Instalando Node.js 20 LTS (repositório NodeSource assinado)..."
  mkdir -p /etc/apt/keyrings
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_20.x nodistro main" \
    > /etc/apt/sources.list.d/nodesource.list
  apt-get update -qq
  apt-get install -y -qq nodejs
fi

# --- Usuário de serviço sem privilégios ---------------------------------------
if ! id -u "${SERVICE_USER}" >/dev/null 2>&1; then
  echo "==> Criando usuário de serviço '${SERVICE_USER}'..."
  useradd --system --user-group --home-dir "${STATE_DIR}" --create-home \
    --shell /usr/sbin/nologin "${SERVICE_USER}"
fi
mkdir -p "${STATE_DIR}" "${KEYS_DIR}" "${BUILD_ROOT}" "${CA_KEY_DIR}"
chmod 750 "${STATE_DIR}"
chmod 700 "${KEYS_DIR}" "${CA_KEY_DIR}"

# --- Migração de instalações antigas (rodavam como root em /root/...) ---------
for f in server.key server_reply_key.pem lumex-signing.jks; do
  if [[ -f "${LEGACY_KEYS_DIR}/${f}" && ! -f "${KEYS_DIR}/${f}" ]]; then
    echo "==> Migrando ${f} para ${KEYS_DIR}..."
    mv "${LEGACY_KEYS_DIR}/${f}" "${KEYS_DIR}/${f}"
  fi
done
if [[ -d "${LEGACY_BUILD_ROOT}/lumex-apk-builder" && ! -d "${BUILD_ROOT}/lumex-apk-builder" ]]; then
  echo "==> Migrando ambiente de build APK para ${BUILD_ROOT}..."
  mv "${LEGACY_BUILD_ROOT}/lumex-apk-builder" "${BUILD_ROOT}/lumex-apk-builder"
fi
for envf in "${ENV_FILE}" "${BUILD_ENV_FILE}"; do
  if [[ -f "${envf}" ]]; then
    sed -i "s|${LEGACY_KEYS_DIR}|${KEYS_DIR}|g; s|${LEGACY_BUILD_ROOT}|${BUILD_ROOT}|g" "${envf}"
  fi
done

echo "==> Copiando arquivos do servidor para ${APP_DIR}..."
mkdir -p "${APP_DIR}" "${DATA_DIR}" "${CERTS_DIR}"

cp -r "${SCRIPT_DIR}/src" "${APP_DIR}/"
cp -r "${SCRIPT_DIR}/public" "${APP_DIR}/"
cp -r "${SCRIPT_DIR}/protos" "${APP_DIR}/"
cp -r "${SCRIPT_DIR}/templates" "${APP_DIR}/"
cp "${SCRIPT_DIR}/package.json" "${APP_DIR}/"
# Só vale o lockfile que vem do repositório. Um package-lock.json que sobrou em ${APP_DIR}
# (gerado por um `npm install` de instalação anterior) fica fora de sincronia e quebra o `npm ci`.
if [[ -f "${SCRIPT_DIR}/package-lock.json" ]]; then
  cp "${SCRIPT_DIR}/package-lock.json" "${APP_DIR}/"
else
  rm -f "${APP_DIR}/package-lock.json"
fi

for f in configs.json categories.json cdns.json app_configs.json texts.json; do
  if [[ ! -f "${DATA_DIR}/${f}" ]]; then
    cp "${SCRIPT_DIR}/templates/data/${f}" "${DATA_DIR}/${f}"
  fi
done

echo "==> Instalando pacotes Node.js..."
cd "${APP_DIR}"
if [[ -f package-lock.json ]]; then
  if ! npm ci --omit=dev --no-audit --no-fund; then
    echo "AVISO: package-lock.json fora de sincronia com o package.json; usando npm install." >&2
    rm -f package-lock.json
    npm install --omit=dev --no-audit --no-fund
  fi
else
  npm install --omit=dev --no-audit --no-fund
fi

if [[ ! -f "${CERTS_DIR}/ca.pem" || ! -f "${CERTS_DIR}/server.pem" ]]; then
  echo "==> Gerando CA e certificado TLS para ${PUBLIC_HOST}..."
  TMP_DIR="$(mktemp -d)"
  trap 'rm -rf "${TMP_DIR}"' EXIT
  if [[ ! -f "${CA_KEY_DIR}/ca.key" ]]; then
    openssl genrsa -out "${CA_KEY_DIR}/ca.key" 4096 2>/dev/null
  fi
  openssl req -x509 -new -nodes -key "${CA_KEY_DIR}/ca.key" -sha256 -days 3650 \
    -subj "/CN=LumeX Root CA" -out "${CERTS_DIR}/ca.pem" 2>/dev/null

  openssl genrsa -out "${KEYS_DIR}/server.key" 2048 2>/dev/null
  openssl req -new -key "${KEYS_DIR}/server.key" -subj "/CN=${PUBLIC_HOST}" -out "${TMP_DIR}/server.csr" 2>/dev/null

  SAN_TYPE="DNS"
  if [[ "${PUBLIC_HOST}" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    SAN_TYPE="IP"
  fi
  printf "subjectAltName=%s:%s\nextendedKeyUsage=serverAuth\n" "${SAN_TYPE}" "${PUBLIC_HOST}" > "${TMP_DIR}/ext.cnf"
  openssl x509 -req -in "${TMP_DIR}/server.csr" -CA "${CERTS_DIR}/ca.pem" -CAkey "${CA_KEY_DIR}/ca.key" \
    -CAcreateserial -out "${CERTS_DIR}/server.pem" -days 3650 -sha256 -extfile "${TMP_DIR}/ext.cnf" 2>/dev/null
  chmod 600 "${CA_KEY_DIR}/ca.key" "${KEYS_DIR}/server.key"
fi

node "${APP_DIR}/src/reply_keys.js" "${KEYS_DIR}" "${CERTS_DIR}"

if [[ ! -f "${ENV_FILE}" ]]; then
  DEFAULT_PASS="$(openssl rand -base64 12 | tr -dc 'A-Za-z0-9' | head -c 14)"
  cat > "${ENV_FILE}" <<EOF
DT_PUBLIC_HOST=${PUBLIC_HOST}
DT_GRPC_PORT=${GRPC_PORT}
DT_PANEL_PORT=${PANEL_PORT}
DT_PANEL_BIND=127.0.0.1
DT_TLS=1
DT_DATA_DIR=${DATA_DIR}
DT_CERTS_DIR=${CERTS_DIR}
DT_KEYS_DIR=${KEYS_DIR}
DT_PANEL_USER=admin
DT_PANEL_PASS=${DEFAULT_PASS}
EOF
  chmod 600 "${ENV_FILE}"
elif ! grep -q '^DT_PANEL_BIND=' "${ENV_FILE}"; then
  echo "DT_PANEL_BIND=0.0.0.0" >> "${ENV_FILE}" # reinstalação de ambiente antigo
fi

if [[ ! -f "${BUILD_ENV_FILE}" ]]; then
  cp "${SCRIPT_DIR}/templates/lumex-apk-build.env.example" "${BUILD_ENV_FILE}"
fi
# root:lumex 640 -> o painel (usuário lumex) consegue rodar o build_apk.sh sem ser root.
chown root:"${SERVICE_USER}" "${BUILD_ENV_FILE}"
chmod 640 "${BUILD_ENV_FILE}"

# --- Permissões ---------------------------------------------------------------
chmod 644 "${CERTS_DIR}"/*.pem "${CERTS_DIR}"/*.json 2>/dev/null || true
chown -R "${SERVICE_USER}:${SERVICE_USER}" "${DATA_DIR}" "${KEYS_DIR}" "${STATE_DIR}"
chmod 700 "${KEYS_DIR}"
chmod -R go-rwx "${KEYS_DIR}"
chmod 750 "${STATE_DIR}"
touch "${LOG_FILE}"
chown root:"${SERVICE_USER}" "${LOG_FILE}"
chmod 640 "${LOG_FILE}"

cat > /etc/logrotate.d/lumex-server <<EOF
${LOG_FILE} {
    weekly
    rotate 4
    size 10M
    compress
    missingok
    notifempty
    copytruncate
    create 640 root ${SERVICE_USER}
}
EOF

cat > /etc/systemd/system/lumex-server.service <<EOF
[Unit]
Description=LumeX gRPC & Admin Panel Server
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=${SERVICE_USER}
Group=${SERVICE_USER}
WorkingDirectory=${APP_DIR}
EnvironmentFile=-${ENV_FILE}
EnvironmentFile=-${BUILD_ENV_FILE}
ExecStart=/usr/bin/node ${APP_DIR}/src/server.js
Restart=always
RestartSec=3
StandardOutput=append:${LOG_FILE}
StandardError=append:${LOG_FILE}

# Hardening: o serviço não é mais root e só escreve em ${DATA_DIR} e ${STATE_DIR}.
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
PrivateDevices=true
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictSUIDSGID=true
LockPersonality=true
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
ReadWritePaths=${DATA_DIR} ${STATE_DIR}
# Permite portas < 1024 (ex.: gRPC em 443) sem ser root.
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
if [[ ${LUMEX_MULTIPORT:-0} == 1 || -f /etc/lumex-multiport.interface ]]; then
  bash "$SCRIPT_DIR/multiport.sh" install
fi
systemctl enable lumex-server
systemctl restart lumex-server
node "${APP_DIR}/src/check_ready.js" "$(systemctl show -p MainPID --value lumex-server)"

# shellcheck disable=SC1090
source "${ENV_FILE}"
echo ""
echo "======================================================"
echo " LumeX Server instalado com sucesso!"
if [[ ${DT_PANEL_BIND:-} == 127.0.0.1 ]]; then
  echo " Painel Web : local (127.0.0.1:${DT_PANEL_PORT}); ative HTTPS no menu lumex > 08."
else
  echo " Painel Web : http://${DT_PUBLIC_HOST}:${DT_PANEL_PORT} (acesso legado)"
fi
echo " Usuário    : ${DT_PANEL_USER:-admin}"
if [[ -f "${DATA_DIR}/.panel_auth.json" ]]; then
  echo " Senha      : (personalizada, definida no painel)"
else
  echo " Senha      : ${DT_PANEL_PASS}"
fi
echo " gRPC       : ${DT_PUBLIC_HOST}:${DT_GRPC_PORT} (TLS=${DT_TLS})"
echo " Serviço    : usuário '${SERVICE_USER}' (sem root)"
echo " AVISO      : publique o painel somente via HTTPS (lumex > 08)."
echo "======================================================"
