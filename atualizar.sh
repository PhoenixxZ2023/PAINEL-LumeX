#!/usr/bin/env bash
set -euo pipefail
[[ $EUID == 0 ]] || { echo "Execute como root." >&2; exit 1; }
repo=/opt/lumex-repo
app=/opt/lumex-server
unit=lumex-server
url=https://github.com/PhoenixxZ2023/PAINEL-LumeX.git
ref=${LUMEX_REF:-main}
[[ -f "$app/src/server.js" ]] || { echo "Instale o painel pela opção 01 antes de atualizar."; exit 1; }
exec 9>/run/lumex-update.lock
flock -n 9 || { echo "Já existe uma atualização em andamento."; exit 1; }
builder=/var/lib/lumex/apk-build/lumex-apk-builder
if [[ -r /etc/lumex-apk-build.env ]]; then
  configured=$(sed -n 's/^DT_APK_BUILDER_DIR=//p' /etc/lumex-apk-build.env | tail -1)
  configured=${configured%\"}; configured=${configured#\"}
  configured=${configured%\'}; configured=${configured#\'}
  builder=${configured:-$builder}
fi

stage=$(mktemp -d /opt/.lumex-update.XXXXXXXX)
saved=()
targets=()
was_active=0
stopped=0
finish() {
  code=$?
  trap - EXIT INT TERM
  set +e
  if (( code && stopped )); then
    systemctl stop "$unit"
    restore_ok=1
    for ((i=${#targets[@]}-1; i>=0; i--)); do
      dst=${targets[i]}
      old=${saved[i]}
      if [[ -e "$old" || -L "$old" ]]; then
        rm -rf -- "$dst" && mv -T -- "$old" "$dst" || restore_ok=0
      elif [[ -f "$old.absent" ]]; then
        rm -rf -- "$dst" || restore_ok=0
      fi
    done
    if (( was_active )); then systemctl start "$unit" || restore_ok=0; fi
    if (( !restore_ok )); then echo "Revise a recuperação em $stage."; exit "$code"; fi
    echo "Atualização interrompida. Versão anterior restaurada."
  fi
  if (( code == 0 && stopped )); then
    echo "Backup dos arquivos substituídos: $stage/old (consulte destinos.txt)"
  else
    rm -rf -- "$stage"
  fi
  exit "$code"
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
git init -q "$stage/repo"
git -C "$stage/repo" remote add origin "$url"
git -C "$stage/repo" fetch -q --depth=1 origin "$ref"
git -C "$stage/repo" checkout -q --detach FETCH_HEAD
commit=$(git -C "$stage/repo" rev-parse HEAD)
if [[ -f "$repo/.lumex-installed" ]] && [[ $(cat "$repo/.lumex-installed") == "$commit" ]]; then
  if [[ ${LUMEX_MULTIPORT:-0} == 1 || -f /etc/lumex-multiport.interface ]]; then
    bash "$repo/lumex-server/multiport.sh" install
  fi
  echo "Painel atualizado no commit $commit."
  exit 0
fi
echo "Preparando atualização $commit..."
new="$stage/repo"
[[ -f "$new/atualizar.sh" ]] || { echo "A revisão escolhida ainda não inclui a atualização pelo menu."; exit 1; }
mkdir "$stage/app"
parts=(src public protos templates package.json node_modules)
for part in src public protos templates package.json; do
  cp -a "$new/lumex-server/$part" "$stage/app/"
done
if [[ -f "$new/lumex-server/package-lock.json" ]]; then
  cp "$new/lumex-server/package-lock.json" "$stage/app/"
  (cd "$stage/app" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund)
else
  (cd "$stage/app" && npm install --omit=dev --ignore-scripts --no-audit --no-fund)
fi
if [[ -f "$stage/app/package-lock.json" ]]; then parts+=(package-lock.json); fi
node --check "$stage/app/src/server.js"
bash -n "$new/menu.sh"
bash -n "$new/lumex-apk-builder/build_apk.sh"
if [[ -f "$new/configurar-build-apk.sh" ]]; then bash -n "$new/configurar-build-apk.sh"; fi
chmod +x "$new/menu.sh" "$new/lumex-apk-builder/build_apk.sh"
echo "$commit" > "$new/.lumex-installed"
mkdir "$stage/old"
replace() {
  local src=$1 dst=$2 old="$stage/old/${#targets[@]}"
  printf '%s\t%s\n' "${#targets[@]}" "$dst" >> "$stage/old/destinos.txt"
  targets+=("$dst")
  saved+=("$old")
  if [[ -e "$dst" || -L "$dst" ]]; then
    mv -T -- "$dst" "$old"
  else
    touch "$old.absent"
  fi
  mv -T -- "$src" "$dst"
}
if [[ ${LUMEX_MULTIPORT:-0} == 1 || -f /etc/lumex-multiport.interface ]]; then
  bash "$new/lumex-server/multiport.sh" install
fi
# O serviço é interrompido apenas após o download e a instalação das dependências.
if systemctl is-active --quiet "$unit"; then was_active=1; fi
systemctl stop "$unit"
stopped=1
for part in "${parts[@]}"; do replace "$stage/app/$part" "$app/$part"; done
# Só o código do compilador é promovido. Bases, certs, dist e work ficam na VPS.
if [[ -f "$builder/build_apk.sh" ]]; then
  for part in "$new"/lumex-apk-builder/*.sh "$new"/lumex-apk-builder/patch; do
    name=${part##*/}
    cp -a "$part" "$stage/$name"
    replace "$stage/$name" "$builder/$name"
  done
else
  echo "Compilador não instalado; o painel e o gerenciador serão atualizados sem ele."
fi
replace "$new" "$repo"
if (( was_active )); then
  systemctl start "$unit"
  pid=$(systemctl show -p MainPID --value "$unit")
  if [[ -f "$app/src/check_ready.js" ]]; then
    timeout 16 node "$app/src/check_ready.js" "$pid"
  else
    sleep 4 # compatibilidade: revisão anterior ao teste de prontidão
  fi
  systemctl is-active --quiet "$unit"
  [[ "$pid" != 0 && "$pid" == "$(systemctl show -p MainPID --value "$unit")" ]]
fi
if [[ -f "$builder/build_apk.sh" ]]; then
  echo "Gerenciador, painel e compilador atualizados para $commit."
else
  echo "Gerenciador e painel atualizados para $commit."
fi
