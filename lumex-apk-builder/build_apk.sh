#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Parâmetro interno do painel, capturado antes de importar a configuração CLI.
readonly PANEL_JOB_DIR="${LUMEX_BUILD_JOB_DIR:-}"
readonly PANEL_EDITION="${LUMEX_BUILD_EDITION:-universal}"
# Quando chamado pelo painel (usuário "lumex"), as variáveis DT_APK_* já vêm no ambiente.
# O arquivo só é lido se o usuário atual tiver permissão (root ou grupo lumex).
if [[ -r /etc/lumex-apk-build.env ]]; then
  set -a
  # shellcheck disable=SC1091
  source /etc/lumex-apk-build.env
  set +a
fi

HOST="${1:-${DT_PUBLIC_HOST:-}}"
PORT="${2:-${DT_GRPC_PORT:-8443}}"
ORIG_APK="${3:-${DT_APK_ORIG:-auto}}"
CERTS_DIR="${SCRIPT_DIR}/certs"
WORK_DIR="${SCRIPT_DIR}/work"
DIST_DIR="${SCRIPT_DIR}/dist"
if [[ -n "$PANEL_JOB_DIR" ]]; then
  if [[ ! -d "$PANEL_JOB_DIR" || "${PANEL_JOB_DIR%/*}" != "$DIST_DIR/.lumex-jobs" ||
        ! "${PANEL_JOB_DIR##*/}" =~ ^build-[a-f0-9]{12}$ ]]; then
    echo "Diretório de build do painel inválido." >&2
    exit 1
  fi
  CERTS_DIR="$PANEL_JOB_DIR/certs"
  WORK_DIR="$PANEL_JOB_DIR/work"
  DIST_DIR="$PANEL_JOB_DIR"
fi
OUT_ALIGNED="${WORK_DIR}/dt_patched_aligned.apk"
OUT_SIGNED="${DIST_DIR}/LumeX-VPN.apk"

KEYSTORE="${DT_APK_SIGNING_KEY:-/var/lib/lumex/secure/lumex-signing.jks}"
KEY_ALIAS="${DT_APK_SIGNING_KEY_ALIAS:-dt}"
KEY_PASS="${DT_APK_SIGNING_KEY_PASS:-}"
# A senha é repassada às ferramentas por variável de ambiente (env:), nunca na linha de
# comando, para não aparecer em `ps` / /proc/<pid>/cmdline.
export DT_APK_SIGNING_KEY_PASS="${KEY_PASS}"

if [[ -z "${HOST}" ]]; then
  echo "Uso: $0 <IP_OU_DOMINIO> [PORTA_GRPC]" >&2
  exit 1
fi

if [[ ! -f "${CERTS_DIR}/ca.pem" || ! -f "${CERTS_DIR}/server_reply_key.json" ]]; then
  echo "Erro: ca.pem ou server_reply_key.json ausente em ${CERTS_DIR}" >&2
  exit 1
fi

# Sem argumento, o painel e o terminal usam o mesmo catálogo.
# Um caminho fora do padrão, inclusive experimental, continua sendo um pin.
selection=$(python3 "${SCRIPT_DIR}/patch/select_base.py" "${SCRIPT_DIR}/apk" "$ORIG_APK" "${3:-}" "$PANEL_EDITION")
mapfile -t selected <<< "$selection"
ORIG_APK=${selected[0]}
base_sha=${selected[1]}
version_label=${selected[2]:-}
echo "Base selecionada: ${ORIG_APK##*/}"

if [[ -z "$version_label" ]]; then
  centralizado_sha=c1316d5125ad6edec821d3434504eb1555d04dddb50a031fa8da264f7ef8ee72
  version_label=""
  case "$base_sha" in
    177f656dacfba841cc50e6b4480c75f6ee3b115c26ca5a7fdd8204a3232ca925)
      if [[ "${DT_APK_ORIG:-}" != "$ORIG_APK" ]]; then
        echo "A base SDK 36 de teste requer seleção explícita em DT_APK_ORIG." >&2
        exit 1
      fi
      version_label="VPN 5.0.7 BTUN (SDK 36, teste)" ;;
    "$centralizado_sha") version_label="5.0.2 centralizado" ;;
    8587cbd80fdbdd4cdb13c23bf2e652abb78746943fa11086cd16f96957181303) version_label="5.0.3 temas" ;;
    e7e34062a33e318a69886b0ce26f8ed114e72aad62f65f6dd3926f4284bca8e2) version_label="5.0.4 tema padrão" ;;
    83031a6650ca53fc197e5a73a6dd1c07b1d6783b395f95e4acef71ef835feba3) version_label="5.0.5 tema padrão" ;;
  esac
fi
if [[ -n "${3:-}" && "$ORIG_APK" != "${DT_APK_ORIG:-}" && -z "$version_label" ]]; then
  echo "Base não consta no catálogo. Confira a versão oficial e atualize pela opção 13." >&2
  exit 1
fi
tools=(apksigner python3 keytool)
if [[ -z "$version_label" ]]; then
  tools+=(apktool zipalign)
fi
for tool in "${tools[@]}"; do
  if ! command -v "${tool}" >/dev/null 2>&1; then
    echo "Erro: ferramenta obrigatória não encontrada no PATH: ${tool}" >&2
    exit 1
  fi
done

if [[ ! -f "${KEYSTORE}" ]]; then
  echo "==> Gerando keystore de assinatura em ${KEYSTORE}..."
  mkdir -p "$(dirname "${KEYSTORE}")"
  if [[ -z "${KEY_PASS}" ]]; then
    echo "Configure DT_APK_SIGNING_KEY_PASS antes de criar a keystore." >&2
    exit 1
  fi
  (
    key_dir=$(mktemp -d "$(dirname "${KEYSTORE}")/.lumex-signing.XXXXXXXX")
    trap 'rm -rf -- "$key_dir"' EXIT
    keytool -genkeypair -v -keystore "$key_dir/key.jks" -alias "${KEY_ALIAS}" \
      -keyalg RSA -keysize 2048 -validity 10000 \
      -storepass:env DT_APK_SIGNING_KEY_PASS -keypass:env DT_APK_SIGNING_KEY_PASS \
      -dname "CN=LumeX, OU=Mobile, O=LumeX, L=BR, ST=SP, C=BR"
    chmod 600 "$key_dir/key.jks"
    # Uma compilação concorrente não pode sobrescrever a chave já criada.
    ln -T -- "$key_dir/key.jks" "${KEYSTORE}" || [[ -f "${KEYSTORE}" ]]
  )
elif [[ -z "${KEY_PASS}" ]]; then
  # Não existe mais senha padrão embutida no script. Keystores criadas por versões antigas
  # usavam "lumex2026": informe-a (ou troque-a com keytool -storepasswd) em DT_APK_SIGNING_KEY_PASS.
  echo "Erro: defina DT_APK_SIGNING_KEY_PASS em /etc/lumex-apk-build.env para usar a keystore ${KEYSTORE}." >&2
  exit 1
fi

if [[ -n "$version_label" ]]; then
  echo "==> Preparando LumeX ${version_label} para ${HOST}:${PORT}..."
  mkdir -p "${DIST_DIR}"
  temp=$(mktemp -d "${DIST_DIR}/.build-502.XXXXXXXX")
  trap 'rm -rf -- "$temp"' EXIT
  cp -- "${ORIG_APK}" "$temp/base.apk"
  printf '%s  %s\n' "$base_sha" "$temp/base.apk" | sha256sum -c --status || { echo "Base alterada durante a cópia. Gere novamente." >&2; exit 1; }
  python3 - "$temp/base.apk" "$HOST" "$PORT" "$CERTS_DIR" <<'ASSETS'
import json
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

apk, host, port_text, certs = sys.argv[1:]
port = int(port_text)
if not 1 <= port <= 65535:
    sys.exit("Porta gRPC inválida")
# Acrescentar entradas preserva os offsets das bibliotecas nativas e do DEX.
with ZipFile(apk, "a", compression=ZIP_DEFLATED) as archive:
    archive.writestr("assets/panel.json", json.dumps({"host": host, "port": port}))
    for name in ("ca.pem", "server_reply_key.json"):
        archive.write(Path(certs) / name, "assets/" + name)
ASSETS
  apksigner sign --ks "$KEYSTORE" --ks-key-alias "$KEY_ALIAS" \
    --ks-pass env:DT_APK_SIGNING_KEY_PASS --key-pass env:DT_APK_SIGNING_KEY_PASS \
    --out "$temp/signed.apk" "$temp/base.apk"
  apksigner verify --verbose "$temp/signed.apk"
  mv -f -- "$temp/signed.apk" "$OUT_SIGNED"
  echo "==> APK pronto: $OUT_SIGNED"
  exit 0
fi

rm -rf "${WORK_DIR}"
mkdir -p "${WORK_DIR}" "${DIST_DIR}"

echo "==> Descompilando APK base..."
apktool d -f "${ORIG_APK}" -o "${WORK_DIR}/decompiled"

echo "==> Aplicando patches de endpoint (${HOST}:${PORT}), CA e chave pública..."
python3 "${SCRIPT_DIR}/patch/patch_apk.py" \
  --decompiled "${WORK_DIR}/decompiled" \
  --host "${HOST}" \
  --port "${PORT}" \
  --ca "${CERTS_DIR}/ca.pem" \
  --reply-key "${CERTS_DIR}/server_reply_key.json"

echo "==> Recompilando APK..."
apktool_version="$(apktool --version)"
resource_args=()
if [[ "$apktool_version" =~ ^2\.[0-8]\. ]]; then
  resource_args+=(--use-aapt2)
  if aapt2_path="$(command -v aapt2)"; then
    resource_args+=(-a "$aapt2_path")
  fi
fi
echo "==> Empacotando recursos com AAPT2 (Apktool ${apktool_version})..."
apktool b "${resource_args[@]}" "${WORK_DIR}/decompiled" -o "${WORK_DIR}/dt_unaligned.apk"

echo "==> Alinhando e assinando APK..."
zipalign -f -p 4 "${WORK_DIR}/dt_unaligned.apk" "${OUT_ALIGNED}"
temp=$(mktemp -d "${DIST_DIR}/.build-legacy.XXXXXXXX")
trap 'rm -rf -- "$temp"' EXIT
apksigner sign \
  --ks "${KEYSTORE}" \
  --ks-key-alias "${KEY_ALIAS}" \
  --ks-pass env:DT_APK_SIGNING_KEY_PASS \
  --key-pass env:DT_APK_SIGNING_KEY_PASS \
  --out "$temp/signed.apk" \
  "${OUT_ALIGNED}"

apksigner verify --verbose "$temp/signed.apk"
mv -f -- "$temp/signed.apk" "$OUT_SIGNED"
echo "==> APK pronto: ${OUT_SIGNED}"
