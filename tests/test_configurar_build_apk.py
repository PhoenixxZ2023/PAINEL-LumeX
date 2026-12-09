"""Exercita o assistente com PTY e sistema simulado; não usa a VPS nem root."""
import errno
import os
import pty
import secrets
import select
import shutil
import subprocess
import tempfile
import time
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]


class BuildSetupTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.env_file = self.root / "etc/lumex-apk-build.env"
        self.build = self.root / "var/lib/lumex/apk-build/lumex-apk-builder"
        self.key = self.root / "var/lib/lumex/secure/lumex-signing.jks"
        self.source = self.root / "root/instalacao-anterior/apk/LumeX-VPN-5.0.7.apk"
        self.source.parent.mkdir(parents=True)
        self.source.write_bytes(b"base desta VPS")
        for path in ("etc", "run", "opt/lumex-server/src", "bin"):
            (self.root / path).mkdir(parents=True)
        (self.root / "opt/lumex-server/src/server.js").touch()
        self.calls = self.root / "systemctl.log"
        self.bin = self.root / "bin"
        self.mock("id", 'if [[ "${1:-} ${2:-}" == "-u lumex" ]]; then echo 42; else exec /usr/bin/id "$@"; fi')
        self.mock("chown", ":")
        self.mock("runuser", 'shift 3; exec "$@"')
        self.mock("install", 'if [[ "$1" == -o ]]; then shift 4; fi; exec /usr/bin/install "$@"')
        self.mock("stat", 'if [[ "$2" == "%G:%a" ]]; then printf "lumex:%s\\n" "$(/usr/bin/stat -c %a "${@: -1}")"; else exec /usr/bin/stat "$@"; fi')
        self.mock("systemctl", 'printf "%s\\n" "$*" >> "$LUMEX_TEST_CALLS"; exit 0')
        for tool in ("java", "apktool", "apksigner", "zipalign", "unzip", "apt-get"):
            self.mock(tool, ":")
        self.mock("keytool", '[[ "$DT_APK_SIGNING_KEY_PASS" == "$LUMEX_TEST_ORIGINAL" ]]')
        self.environ = dict(os.environ, PATH=f"{self.bin}:{os.environ['PATH']}",
                            LUMEX_TEST_CALLS=str(self.calls))
        self.script = self.root / "configurar-build-apk.sh"
        contents = (REPO / self.script.name).read_text()
        contents = contents.replace('[[ $EUID == 0 ]] || fail', '[[ $EUID == "$EUID" ]] || fail')
        contents = contents.replace('stat -c %u -- "$build_env") == 0', 'stat -c %u -- "$build_env") == "$EUID"')
        template_src = REPO / "lumex-server/templates/lumex-apk-build.env.example"
        template_dst = self.root / "lumex-server/templates" / template_src.name
        template_dst.parent.mkdir(parents=True)
        template = template_src.read_text()
        for prefix in ("/var/lib/lumex", "/etc/lumex-apk-build.env",
                       "/run/lumex-update.lock", "/opt/lumex-server"):
            contents = contents.replace(prefix, f"{self.root}{prefix}")
            template = template.replace(prefix, f"{self.root}{prefix}")
        self.script.write_text(contents)
        template_dst.write_text(template)
        shutil.copytree(REPO / "lumex-apk-builder", self.root / "lumex-apk-builder")

    def mock(self, name, script):
        path = self.bin / name
        path.write_text(f"#!/usr/bin/env bash\n{script}\n")
        path.chmod(0o755)

    def run_plain(self, *args):
        return subprocess.run(["bash", str(self.script), *map(str, args)], env=self.environ,
                              input=b"", capture_output=True, timeout=10, check=True).stdout

    def run_hidden(self, prompts, *args):
        master, slave = pty.openpty()
        process = subprocess.Popen(["bash", str(self.script), *map(str, args)], env=self.environ,
                                   stdin=slave, stdout=slave, stderr=slave)
        os.close(slave)
        out = bytearray()
        until = time.monotonic() + 10
        try:
            while time.monotonic() < until:
                if not select.select([master], [], [], 0.1)[0]:
                    if process.poll() is not None:
                        break
                    continue
                try:
                    chunk = os.read(master, 4096)
                except OSError as exc:
                    if exc.errno != errno.EIO:
                        raise
                    break
                out.extend(chunk)
                if prompts and prompts[0][0] in out:
                    _, reply = prompts.pop(0)
                    os.write(master, reply.encode() + b"\n")
            self.assertEqual(process.wait(timeout=1), 0, out.decode(errors="replace"))
            self.assertEqual(prompts, [])
            return bytes(out)
        finally:
            os.close(master)
            if process.poll() is None:
                process.kill()
                process.wait()

    def test_update_of_panel_without_compiler_exposes_setup_option(self):
        remote = self.root / "remote"
        shutil.copytree(REPO, remote, ignore=shutil.ignore_patterns(".git", "node_modules", "__pycache__"))
        subprocess.run(["git", "init", "-q", "-b", "main", str(remote)], check=True)
        subprocess.run(["git", "-C", str(remote), "add", "."], check=True)
        subprocess.run(["git", "-C", str(remote), "-c", "user.name=Test", "-c",
                        "user.email=test@example.invalid", "commit", "-qm", "fixture"], check=True)
        update = self.root / "atualizar.sh"
        body = (REPO / update.name).read_text()
        body = body.replace('[[ $EUID == 0 ]] ||', '[[ $EUID == "$EUID" ]] ||')
        body = body.replace("https://github.com/PhoenixxZ2023/PAINEL-LumeX.git", str(remote))
        for prefix in ("/opt/", "/etc/", "/run/lumex-update.lock", "/var/lib/lumex/"):
            body = body.replace(prefix, f"{self.root}{prefix}")
        update.write_text(body)
        self.mock("npm", "mkdir -p node_modules")
        self.mock("sleep", ":")
        self.mock("systemctl", """
            printf '%s\n' "$*" >> "$LUMEX_TEST_CALLS"
            if [[ "$1" == show ]]; then echo 1337; fi
            exit 0
            """)
        self.mock("node", """
            if [[ "$1" == */check_ready.js ]]; then
              [[ "$2" == 1337 && "${LUMEX_TEST_READY:-}" == yes ]]
            else
              exec /usr/bin/env PATH="$LUMEX_TEST_NODE_PATH" node "$@"
            fi
            """)
        local_env = dict(self.environ, LUMEX_TEST_NODE_PATH=os.environ["PATH"])
        failed = subprocess.run(["bash", str(update)], env=local_env, text=True,
                                capture_output=True, timeout=15)
        self.assertNotEqual(failed.returncode, 0)
        self.assertIn("Versão anterior restaurada", failed.stdout)
        self.assertFalse((self.root / "opt/lumex-server/src/check_ready.js").exists())
        self.assertTrue((self.root / "opt/lumex-server/src/server.js").exists())
        output = subprocess.run(["bash", str(update)], env=dict(local_env, LUMEX_TEST_READY="yes"),
                                text=True, capture_output=True, timeout=15, check=True).stdout
        self.assertIn("Compilador não instalado", output)
        self.assertFalse(self.build.exists())
        installed_repo = self.root / "opt/lumex-repo"
        self.assertTrue((installed_repo / "configurar-build-apk.sh").is_file())
        self.assertIn('box_opt "14"', (installed_repo / "menu.sh").read_text())
        self.assertIn("start lumex-server", self.calls.read_text())

    def test_first_setup_uses_hidden_password_and_reuses_existing_state(self):
        password = secrets.token_hex(16)
        output = self.run_hidden([(b"Nova senha", password), (b"Confirme", password)],
                                 "--apk", self.source)
        self.assertNotIn(password.encode(), output)
        self.assertIn(f"DT_APK_SIGNING_KEY_PASS='{password}'", self.env_file.read_text())
        self.assertEqual(self.env_file.stat().st_mode & 0o777, 0o640)
        self.assertTrue((self.build / "build_apk.sh").is_file())
        self.assertTrue((self.build / "patch/stable-bases.json").is_file())
        self.assertTrue((self.build / "patch/select_base.py").is_file())
        self.assertIn("DT_APK_ORIG=auto", self.env_file.read_text())
        installed = self.build / "apk" / self.source.name
        self.assertEqual(installed.read_bytes(), self.source.read_bytes())
        self.assertIn("restart lumex-server", self.calls.read_text())
        self.calls.write_text("")
        self.key.parent.mkdir(parents=True)
        self.key.write_bytes(b"chave existente")
        self.source.write_bytes(b"outro APK")
        previous_env = self.env_file.read_bytes()
        output = self.run_plain("--apk", self.source)
        self.assertIn("mantido".encode(), output)
        self.assertEqual(installed.read_bytes(), b"base desta VPS")
        self.assertEqual(self.key.read_bytes(), b"chave existente")
        self.assertEqual(self.env_file.read_bytes(), previous_env)
        self.assertNotIn("restart", self.calls.read_text())

    def test_existing_experimental_pin_can_switch_to_auto_without_touching_key(self):
        self.run_plain()
        self.key.parent.mkdir(parents=True)
        self.key.write_bytes(b"chave existente")
        with self.env_file.open("a") as env:
            env.write("DT_APK_SIGNING_KEY_PASS='previous-secret'\n")
            env.write(f"DT_APK_ORIG={self.build}/apk/LumeX-VPN-5.0.7-SDK36-debug.apk\n")
        self.run_hidden([(b"Usar sempre", "s")], "--apk", self.source)
        self.assertEqual(self.key.read_bytes(), b"chave existente")
        self.assertEqual(self.env_file.read_text().count("DT_APK_ORIG="), 1)
        self.assertIn("DT_APK_ORIG=auto", self.env_file.read_text())
        self.assertIn("DT_APK_SIGNING_KEY_PASS='previous-secret'", self.env_file.read_text())
        self.assertIn("restart lumex-server", self.calls.read_text())

    def test_unattended_setup_leaves_signing_pending(self):
        output = self.run_plain()
        self.assertIn("Senha de assinatura pendente".encode(), output)
        self.assertTrue((self.build / "build_apk.sh").is_file())
        self.assertFalse(self.key.exists())
        self.assertFalse(self.calls.exists())

    def test_reuses_original_password_for_existing_key(self):
        self.key.parent.mkdir(parents=True)
        self.key.write_bytes(b"chave existente")
        password = secrets.token_hex(6)
        self.environ["LUMEX_TEST_ORIGINAL"] = password
        output = self.run_hidden([(b"Senha original", password)], "--apk", self.source)
        self.assertNotIn(password.encode(), output)
        self.assertEqual(self.key.read_bytes(), b"chave existente")
        self.assertIn(f"DT_APK_SIGNING_KEY_PASS='{password}'", self.env_file.read_text())


if __name__ == "__main__":
    unittest.main()
