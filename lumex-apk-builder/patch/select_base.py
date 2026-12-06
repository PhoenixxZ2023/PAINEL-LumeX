"""Resolve the highest valid official APK before building, outside the web process."""

import hashlib
import json
import re
import sys
from pathlib import Path


CATALOG = Path(__file__).with_name("stable-bases.json")
CANONICAL = re.compile(r"LumeX-VPN-([0-9]+\.[0-9]+\.[0-9]+)\.apk")


def digest(path):
    sha = hashlib.sha256()
    with path.open("rb") as apk:
        for chunk in iter(lambda: apk.read(1024 * 1024), b""):
            sha.update(chunk)
    return sha.hexdigest()


def select(directory, setting, manual, catalog):
    apk = Path(setting)
    auto = setting == "auto" or (
        not manual and apk.parent == directory and CANONICAL.fullmatch(apk.name)
    )
    if not auto:
        if "\n" in str(apk) or "\r" in str(apk) or not apk.is_file():
            raise ValueError("APK base fixado não encontrado ou inválido.")
        sha = digest(apk)
        entry = next((e for e in catalog.values() if e["sha256"] == sha), {})
        return apk, sha, entry.get("label", "")

    def version_key(value):
        return tuple(map(int, value.split(".")))

    floor = version_key(CANONICAL.fullmatch(apk.name).group(1)) if setting != "auto" else (0, 0, 0)
    for version in sorted(catalog, key=version_key, reverse=True):
        if version_key(version) < floor:
            break
        entry = catalog[version]
        apk = directory / f"LumeX-VPN-{version}.apk"
        try:
            if apk.is_symlink() or not apk.is_file():
                continue
            if ("bytes" not in entry or apk.stat().st_size == entry["bytes"]) and (
                digest(apk) == entry["sha256"]
            ):
                return apk, entry["sha256"], entry["label"]
        except OSError:
            pass
        print(f"Ignorando {apk.name}: upload incompleto, ilegível ou diferente da base oficial.",
              file=sys.stderr)
    raise ValueError("Nenhuma base oficial válida em apk/. Envie a base completa e atualize pela opção 13.")


if __name__ == "__main__":
    try:
        catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
        for value in select(Path(sys.argv[1]), sys.argv[2], bool(sys.argv[3]), catalog):
            print(value)
    except (OSError, ValueError) as exc:
        sys.exit(f"Erro: {exc}")
