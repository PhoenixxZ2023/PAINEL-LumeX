#!/usr/bin/env bash
set -euo pipefail

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "Erro: execute como root (sudo ./install-all.sh)" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PUBLIC_HOST="${1:-}"
GRPC_PORT="${2:-8443}"
PANEL_PORT="${3:-8080}"

echo "==> Instalando e iniciando o LumeX Server..."
bash "${SCRIPT_DIR}/lumex-server/install.sh" "${PUBLIC_HOST}" "${GRPC_PORT}" "${PANEL_PORT}"
echo "==> Configurando o ambiente de Build APK..."
exec bash "${SCRIPT_DIR}/configurar-build-apk.sh"
