#!/usr/bin/env bash
set -euo pipefail

fail() { printf 'Erro: %s\n' "$*" >&2; exit 1; }
[[ $EUID == 0 ]] || fail "execute como root (sudo bash configurar-build-apk.sh)."
repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
service=lumex-server
build_env=/etc/lumex-apk-build.env
default_build_dir=/var/lib/lumex/apk-build/lumex-apk-builder
default_keystore=/var/lib/lumex/secure/lumex-signing.jks
apk_source=
case ${1:-} in
  '') ;;
  --apk) [[ $# == 2 && -n $2 ]] || fail "uso: configurar-build-apk.sh [--apk /caminho/LumeX-VPN-5.0.7.apk]"
         apk_source=$2 ;;
  *) fail "uso: configurar-build-apk.sh [--apk /caminho/LumeX-VPN-5.0.7.apk]" ;;
esac

[[ -f /opt/lumex-server/src/server.js ]] && id -u lumex >/dev/null 2>&1 ||
  fail "instale o painel LumeX pela opção 01 antes de configurar o build."
exec 9>/run/lumex-update.lock
flock -n 9 || fail "há outra configuração ou atualização do LumeX em andamento."
[[ ! -L $build_env ]] || fail "o arquivo $build_env não pode ser um link simbólico."
if [[ ! -e $build_env ]]; then
  install -o root -g lumex -m 640 "$repo_dir/lumex-server/templates/lumex-apk-build.env.example" "$build_env"
fi
[[ -f $build_env && $(stat -c %u -- "$build_env") == 0 ]] ||
  fail "$build_env deve ser um arquivo regular pertencente a root."
old_mode=$(stat -c '%G:%a' -- "$build_env")
chown root:lumex "$build_env"
chmod 640 "$build_env"

# A leitura segue a mesma semântica do build_apk.sh e não executa o arquivo
# como root. Somente caminhos e presença da senha chegam a este processo.
read_config() {
  runuser -u lumex -- env -i PATH=/usr/bin:/bin bash --noprofile --norc -c '
    . "$1" >/dev/null 2>&1 || exit 1
    printf "%s\n" "${DT_APK_BUILDER_DIR:-$2}" "${DT_APK_ORIG:-}" "${DT_APK_SIGNING_KEY:-$3}"
    if [[ -n ${DT_APK_SIGNING_KEY_PASS:-} ]]; then echo set; else echo empty; fi
  ' _ "$build_env" "$default_build_dir" "$default_keystore"
}
config=$(read_config) || fail "o usuário lumex não conseguiu ler $build_env."
mapfile -t values <<< "$config"
[[ ${#values[@]} == 4 ]] || fail "a configuração de build contém um caminho inválido."
build_dir=${values[0]}
configured_apk=${values[1]:-auto}
keystore=${values[2]}
was_set=${values[3]}

# O serviço é restrito pelo systemd a escrever em /var/lib/lumex.
# Use o usuário do serviço também para escrever nessa árvore durante a configuração.
[[ $build_dir == /var/lib/lumex/* && $build_dir != */../* && $build_dir != */.. ]] ||
  fail "DT_APK_BUILDER_DIR deve apontar para uma pasta em /var/lib/lumex."
resolved_dir=$(realpath -m -- "$build_dir")
[[ $resolved_dir == /var/lib/lumex/* ]] || fail "o caminho do compilador sai de /var/lib/lumex."
build_dir=$resolved_dir
as_lumex() { runuser -u lumex -- "$@"; }

auto_mode=0
enable_auto=0
if [[ $configured_apk == auto ]] || {
  [[ ${configured_apk%/*} == "$build_dir/apk" &&
     ${configured_apk##*/} =~ ^LumeX-VPN-[0-9]+\.[0-9]+\.[0-9]+\.apk$ ]]
}; then
  auto_mode=1
elif [[ -t 0 ]]; then
  printf 'Base fixada: %s\n' "$configured_apk"
  IFS= read -rp 'Usar sempre a base oficial mais recente? [s/N]: ' answer || answer=
  if [[ ${answer,,} == s ]]; then auto_mode=1; enable_auto=1; fi
fi
if [[ -z $apk_source && -t 0 ]]; then
  printf 'Pasta de APKs: %s/apk\n' "$build_dir"
  IFS= read -rp 'Caminho de um APK base já na VPS (Enter para pular): ' apk_source || apk_source=
fi
if [[ -n $apk_source ]]; then
  [[ -f $apk_source && -r $apk_source ]] || fail "APK base não encontrado ou ilegível no caminho informado."
  apk_name=${apk_source##*/}
  [[ $apk_name =~ ^LumeX-VPN[-_][0-9]+\.[0-9]+\.[0-9]+(-[A-Za-z0-9-]+)?\.apk$ ]] ||
    fail "use o nome da base do LumeX, por exemplo LumeX-VPN-5.0.7.apk."
  if [[ $configured_apk != "$build_dir/apk/$apk_name" ]] &&
     (( ! auto_mode )); then
    fail "DT_APK_ORIG está fixado em $configured_apk. Habilite a seleção automática pela opção 14 antes de copiar outra base."
  fi
fi

echo '==> Preparando o compilador Android do LumeX (sem reinstalar o painel)...'
export DEBIAN_FRONTEND=noninteractive
missing=0
for tool in java keytool apktool apksigner zipalign python3 unzip; do
  command -v "$tool" >/dev/null 2>&1 || missing=1
done
if (( missing )); then
  apt-get update -qq
  apt-get install -y -qq openjdk-17-jdk-headless apktool apksigner zipalign python3 unzip
fi
as_lumex mkdir -p -- "$build_dir/apk" "$build_dir/patch"
# Cria o arquivo via temporário do usuário lumex. O link final é atômico
# e, diferentemente de um cp normal, nunca substitui um arquivo existente.
install_missing() {
  local source=$1 destination=$2 mode=$3
  if as_lumex test -e "$destination"; then return 0; fi
  as_lumex bash -euc '
    dest=$1; mode=$2
    tmp=$(mktemp -- "${dest%/*}/.lumex-copy.XXXXXXXX")
    trap '\''rm -f -- "$tmp"'\'' EXIT
    cat > "$tmp"
    chmod "$mode" "$tmp"
    ln -T -- "$tmp" "$dest"
  ' _ "$destination" "$mode" < "$source"
}
install_missing "$repo_dir/lumex-apk-builder/build_apk.sh" "$build_dir/build_apk.sh" 755
install_missing "$repo_dir/lumex-apk-builder/sync_keys.sh" "$build_dir/sync_keys.sh" 755
install_missing "$repo_dir/lumex-apk-builder/patch/patch_apk.py" "$build_dir/patch/patch_apk.py" 755
for part in select_base.py stable-bases.json; do
  install_missing "$repo_dir/lumex-apk-builder/patch/$part" "$build_dir/patch/$part" 644
done
as_lumex test -r "$build_dir/build_apk.sh" || fail "lumex não consegue ler o compilador em $build_dir."
if [[ -n $apk_source ]]; then
  target="$build_dir/apk/$apk_name"
  if as_lumex test -e "$target"; then
    printf 'APK base já existe, mantido: %s\n' "$target"
  else
    install_missing "$apk_source" "$target" 644
    printf 'APK base copiado: %s\n' "$target"
  fi
else
  printf 'Coloque o APK base em %s/apk/.\n' "$build_dir"
fi

changed=0
if (( enable_auto )); then
  temp_env=$(mktemp -- "${build_env%/*}/.lumex-apk-build.XXXXXXXX")
  trap 'rm -f -- "$temp_env"' EXIT
  awk '!/^[[:space:]]*(export[[:space:]]+)?DT_APK_ORIG[[:space:]]*=/' "$build_env" > "$temp_env"
  printf 'DT_APK_ORIG=auto\n' >> "$temp_env"
  bash -n "$temp_env"
  chown root:lumex "$temp_env"
  chmod 640 "$temp_env"
  mv -T -- "$temp_env" "$build_env"
  trap - EXIT
  changed=1
fi
if [[ $was_set != set && -t 0 ]]; then
  prompt='Nova senha de assinatura (Enter para configurar depois): '
  if [[ -e $keystore || -L $keystore ]]; then
    prompt='Senha original da keystore existente (Enter para configurar depois): '
  fi
  password=
  IFS= read -rsp "$prompt" password || password=
  printf '\n'
  if [[ -n $password ]]; then
    [[ $password != *"'"* && $password != *$'\r'* ]] ||
      fail "a senha não pode conter aspas simples ou retorno de carro neste assistente."
    if [[ -e $keystore || -L $keystore ]]; then
      # Não aceite uma senha diferente para uma chave já existente.
      if ! printf '%s\n' "$password" | as_lumex bash -euc '
        IFS= read -r DT_APK_SIGNING_KEY_PASS
        export DT_APK_SIGNING_KEY_PASS
        keytool -list -keystore "$1" -storepass:env DT_APK_SIGNING_KEY_PASS >/dev/null 2>&1
      ' _ "$keystore"; then
        fail "não foi possível abrir a keystore com essa senha; a chave e a senha não foram alteradas."
      fi
    else
      [[ ${#password} -ge 20 ]] || fail "use uma nova senha aleatória com pelo menos 20 caracteres."
      IFS= read -rsp 'Confirme a nova senha: ' confirmation
      printf '\n'
      [[ $confirmation == "$password" ]] || fail "as senhas não coincidem; nada foi gravado."
      unset confirmation
    fi
    temp_env=$(mktemp -- "${build_env%/*}/.lumex-apk-build.XXXXXXXX")
    trap 'rm -f -- "$temp_env"' EXIT
    awk '!/^[[:space:]]*(export[[:space:]]+)?DT_APK_SIGNING_KEY_PASS[[:space:]]*=/' "$build_env" > "$temp_env"
    printf "DT_APK_SIGNING_KEY_PASS='%s'\n" "$password" >> "$temp_env"
    unset password
    bash -n "$temp_env"
    chown root:lumex "$temp_env"
    chmod 640 "$temp_env"
    mv -T -- "$temp_env" "$build_env"
    trap - EXIT
    # Confirma o acesso com a conta que executa builds, sem exibir a senha.
    config=$(read_config) || fail "o usuário lumex não conseguiu ler a nova configuração."
    [[ ${config##*$'\n'} == set ]] || fail "a senha gravada não foi carregada."
    was_set=set
    changed=1
  fi
fi

if [[ $was_set != set ]]; then
  echo 'Senha de assinatura pendente. Rode a opção 14 para configurá-la em um terminal.'
fi
if [[ $changed == 1 || ( $was_set == set && $old_mode != lumex:640 ) ]] && systemctl is-active --quiet "$service"; then
  # Atualiza o ambiente do processo somente se a configuração precisou mudar.
  systemctl restart "$service"
  systemctl is-active --quiet "$service" || fail "o serviço não voltou a ficar ativo."
fi
echo 'Compilador configurado. Confira os requisitos na tela Build APK do painel.'
