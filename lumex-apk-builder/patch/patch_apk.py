#!/usr/bin/env python3
import argparse
import base64
from xml.dom import minidom
import json
import ipaddress
import re
import shutil
from pathlib import Path


def patch_network_security(decompiled: Path, ca_file: Path, scoped_ca: bool) -> None:
    res_raw = decompiled / "res" / "raw"
    res_xml = decompiled / "res" / "xml"
    res_raw.mkdir(parents=True, exist_ok=True)
    res_xml.mkdir(parents=True, exist_ok=True)

    shutil.copy2(ca_file, res_raw / "dtunnel_ca.pem")
    if scoped_ca:
        return
    nsc = res_xml / "network_security_config.xml"
    nsc.write_text(
        '<?xml version="1.0" encoding="utf-8"?>\n'
        "<network-security-config>\n"
        '    <base-config cleartextTrafficPermitted="true">\n'
        "        <trust-anchors>\n"
        '            <certificates src="system" />\n'
        '            <certificates src="@raw/dtunnel_ca" />\n'
        "        </trust-anchors>\n"
        "    </base-config>\n"
        "</network-security-config>\n",
        encoding="utf-8",
    )


def patch_assets(decompiled: Path, host: str, port: int, ca_file: Path, reply_key_file: Path) -> None:
    assets_dir = decompiled / "assets"
    assets_dir.mkdir(parents=True, exist_ok=True)
    shutil.copy2(ca_file, assets_dir / "ca.pem")
    shutil.copy2(reply_key_file, assets_dir / "server_reply_key.json")

    endpoint_cfg = {
        "host": host,
        "port": int(port),
        "tls": True,
    }
    (assets_dir / "dtunnel_server.json").write_text(
        json.dumps(endpoint_cfg, indent=2) + "\n",
        encoding="utf-8",
    )


def patch_dtunnel_500(source: str, host: str, port: int, public_key: str) -> str:
    """Replace only the three encoded constants in the original 5.0.0 initializer."""
    if not public_key:
        raise ValueError("Chave pública de resposta ausente.")
    base64.b64decode(public_key, validate=True)
    init = re.search(r"(?m)^\.method [^\n]* <clinit>\(\)V\n[\s\S]*?^\.end method", source)
    if not init:
        raise ValueError("Inicializador da base 5.0.0 ausente.")
    body = init.group()
    gap = r"(?:[ \t]*\n|[ \t]+\.line \d+[ \t]*\n)*[ \t]*"
    decode = r"invoke-static \{v0\}, Lwz;->a\(\[I\)Ljava/lang/String;\n" + gap + r"move-result-object v0\n" + gap
    for field, value in (("f", host), ("g", str(port)), ("h", public_key)):
        store = "sput-object v0, Lwz;->" + field + ":Ljava/lang/String;"
        if field == "g":
            pattern = (r"const/16 v0, 0x[\da-f]+\n" + gap + r"const/16 v1, 0x[\da-f]+\n" + gap
                       + r"filled-new-array \{v0, v0, v1\}, \[I\n" + gap + r"move-result-object v0")
            label = "dtunnel_update_port"
        else:
            pattern = (r"const/16 v0, 0x[\da-f]+\n" + gap + r"new-array v0, v0, \[I\n" + gap
                       + r"fill-array-data v0, :(?P<label>\w+)")
        matches = list(re.finditer(pattern + r"\n" + gap + decode + re.escape(store), body))
        if len(matches) != 1:
            raise ValueError(f"Layout incompatível na configuração 5.0.0 (campo {field}).")
        match = matches[0]
        if field != "g":
            label = match["label"]
        initializer = (f"const/16 v0, {hex(len(value))}\n    new-array v0, v0, [I\n"
                       f"    fill-array-data v0, :{label}\n"
                       "    invoke-static {v0}, Lwz;->a([I)Ljava/lang/String;\n"
                       f"    move-result-object v0\n    {store}")
        body = body[:match.start()] + initializer + body[match.end():]
        values = "\n".join(f"        {hex(ord(c) ^ 0x86)}" for c in value)
        payload = f"    :{label}\n    .array-data 4\n{values}\n    .end array-data"
        if field == "g":
            body = body.replace(".end method", payload + "\n.end method")
        else:
            block = rf"(?m)^[ \t]*:{label}\n[ \t]*\.array-data 4\n(?:[ \t]+0x[\da-f]+\n)+[ \t]*\.end array-data"
            body, count = re.subn(block, lambda _: payload, body)
            if count != 1:
                raise ValueError(f"Dados ambíguos para o campo {field}.")
    return source[:init.start()] + body + source[init.end():]


def bind_dtunnel_ca(decompiled: Path, host: str) -> None:
    manifest = decompiled / "AndroidManifest.xml"
    doc = minidom.parse(str(manifest))
    application, = doc.getElementsByTagName("application")
    attr = "android:networkSecurityConfig"
    if application.hasAttribute(attr):
        raise ValueError("Base 5.0.0 com política de rede personalizada; confira o manifesto.")
    application.setAttributeNS("http://schemas.android.com/apk/res/android", attr, "@xml/dtunnel_update_security")
    xml = decompiled / "res/xml/dtunnel_update_security.xml"
    xml.parent.mkdir(parents=True, exist_ok=True)
    xml.write_text(
        '<network-security-config><domain-config cleartextTrafficPermitted="false">'
        f'<domain includeSubdomains="false">{host}</domain><trust-anchors>'
        '<certificates src="@raw/dtunnel_ca"/></trust-anchors>'
        '</domain-config></network-security-config>\n', encoding="utf-8")
    manifest.write_bytes(doc.toxml(encoding="utf-8"))


def patch_smali_endpoints(decompiled: Path, host: str, port: int, reply_key_data: dict) -> tuple:
    if not 1 <= port <= 65535:
        raise ValueError("A porta gRPC deve estar entre 1 e 65535.")
    if not host.isascii() or "%" in host:
        raise ValueError("Use um IP público ou domínio ASCII para o gRPC.")
    try:
        ipaddress.ip_address(host)
    except ValueError:
        if len(host) > 253 or not all(re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", label, re.I)
                                      for label in host.split(".")):
            raise ValueError("Host gRPC inválido.")

    wz = decompiled / "smali_classes2/wz.smali"
    source = wz.read_text(encoding="utf-8") if wz.is_file() else ""
    if "Lwz;->f:Ljava/lang/String;" in source:
        public_key = reply_key_data.get("spki_base64") or reply_key_data.get("pub_b64")
        updated = patch_dtunnel_500(source, host, port, public_key)
        bind_dtunnel_ca(decompiled, host)
        wz.write_text(updated, encoding="utf-8")
        return 1, True

    # Só altere literais usados diretamente para abrir o canal gRPC.
    literal_host = (r'(?P<hop>const-string(?:/jumbo)?)\s+(?P<hr>[vp]\d+),\s*'
                    r'"(?:grpc\.dtunnel|api\.dtunnel|dtunnel\.app)[a-zA-Z0-9.-]*"')
    literal_port = r'const(?:/4|/16)?\s+(?P<pr>[vp]\d+),\s*(?:0x[0-9a-fA-F]+|\d+)'
    gap = r'[ \t]*(?:#[^\n]*)?\n(?:[ \t]*(?:\.line \d+|#[^\n]*)?[ \t]*\n)*[ \t]*'
    call = (r'invoke-static\s+\{(?P=hr),\s*(?P=pr)\},\s*'
            r'Lio/grpc/[\w/$]+;->forAddress\(Ljava/lang/String;I\)L[\w/$]+;')
    patterns = [(re.compile(r'(?m)^([ \t]*)' + first + gap + second + gap + '(?=' + call + ')'), reverse)
                for first, second, reverse in [(literal_host, literal_port, False),
                                               (literal_port, literal_host, True)]]
    matches = 0
    pending = []
    for directory in sorted(decompiled.glob("smali*")):
        for file in directory.rglob("*.smali"):
            original = file.read_text(encoding="utf-8")
            updated = original
            for pattern, reverse in patterns:
                def replace(match):
                    if match['hr'] == match['pr']:
                        raise ValueError("Registradores de endereço ambíguos.")
                    indent = match[1]
                    instructions = [f'{match["hop"]} {match["hr"]}, "{host}"',
                                    f'const {match["pr"]}, {hex(port)}']
                    if reverse:
                        instructions.reverse()
                    return indent + ("\n" + indent).join(instructions) + "\n" + indent
                updated, count = pattern.subn(replace, updated)
                matches += count
            spki = reply_key_data.get("spki_base64", "")
            if spki:
                updated = re.sub(r"MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE[A-Za-z0-9+/=]+",
                                 lambda _: spki, updated)
            if updated != original:
                pending.append((file, updated))
    if not matches:
        raise ValueError("APK incompatível: não foi identificado um canal gRPC com host e porta verificáveis.")
    for file, updated in pending:
        file.write_text(updated, encoding="utf-8")
    return matches, False


def normalize_resource_items(decompiled: Path) -> int:
    """Normalize anim/layout declarations emitted in values XML by Apktool 2.5."""
    changed = 0
    res = decompiled / "res"
    for filename, resource_type in (("anims.xml", "anim"), ("layouts.xml", "layout")):
        for path in res.glob(f"values*/{filename}"):
            doc = minidom.parse(str(path))
            root = doc.documentElement
            if root.tagName != "resources":
                continue
            items = [node for node in root.childNodes
                     if node.nodeType == node.ELEMENT_NODE and node.tagName == resource_type
                     and node.hasAttribute("name") and not node.hasAttribute("type")]
            if items:
                for node in items:
                    doc.renameNode(node, None, "item")
                    node.setAttribute("type", resource_type)
                path.write_bytes(doc.toxml(encoding="utf-8"))
                changed += len(items)
    return changed


def main() -> None:
    parser = argparse.ArgumentParser(description="Configura o endpoint e os certificados do APK base legado")
    parser.add_argument("--decompiled", required=True, type=Path)
    parser.add_argument("--host", required=True)
    parser.add_argument("--port", required=True, type=int)
    parser.add_argument("--ca", required=True, type=Path)
    parser.add_argument("--reply-key", required=True, type=Path)
    args = parser.parse_args()

    reply_data = json.loads(args.reply_key.read_text(encoding="utf-8"))
    count, scoped_ca = patch_smali_endpoints(args.decompiled, args.host, args.port, reply_data)
    patch_network_security(args.decompiled, args.ca, scoped_ca)
    patch_assets(args.decompiled, args.host, args.port, args.ca, args.reply_key)
    resource_count = normalize_resource_items(args.decompiled)
    if resource_count:
        print(f"[patch_apk] Recursos anim/layout normalizados: {resource_count}")
    print(f"[patch_apk] Concluído. Chamadas gRPC configuradas: {count}")


if __name__ == "__main__":
    main()
