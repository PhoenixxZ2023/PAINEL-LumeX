import hashlib
import importlib.util
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

SOURCE = Path(__file__).resolve().parents[1] / "lumex-apk-builder/patch/select_base.py"
SPEC = importlib.util.spec_from_file_location("select_base", SOURCE)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class SelectionTest(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.directory = Path(temp.name)
        self.catalog = {}

    def base(self, version, data, register=True):
        apk = self.directory / f"LumeX-VPN-{version}.apk"
        apk.write_bytes(data)
        if register:
            self.catalog[version] = {
                "sha256": hashlib.sha256(data).hexdigest(), "label": version, "bytes": len(data),
            }
        return apk

    def test_latest_registered_version_after_upload_without_setting_changes(self):
        current = self.base("5.0.8", b"v8")
        self.assertEqual(MODULE.select(self.directory, str(current), False, self.catalog)[0], current)
        self.base("5.0.9", b"v9")
        newest = self.base("5.0.10", b"v10")
        self.base("5.0.11", b"not registered", False)
        for setting in ["auto", str(current)]:
            self.assertEqual(MODULE.select(self.directory, setting, False, self.catalog)[0], newest)

    def test_incomplete_corrupt_and_symlink_ignored(self):
        current = self.base("5.0.8", b"official")
        corrupt = self.base("5.0.9", b"legit")
        corrupt.write_bytes(b"wrong")  # same length, wrong SHA
        partial = self.base("5.0.10", b"complete")
        partial.write_bytes(b"part")
        symlink = self.base("5.0.11", b"official")
        symlink.unlink()
        symlink.symlink_to(current)
        self.assertEqual(MODULE.select(self.directory, "auto", False, self.catalog)[0], current)
        with self.assertRaisesRegex(ValueError, "Nenhuma base oficial universal válida"):
            MODULE.select(self.directory, str(corrupt), False, self.catalog)
        current.unlink()
        with self.assertRaisesRegex(ValueError, "Nenhuma base oficial universal válida"):
            MODULE.select(self.directory, "auto", False, self.catalog)

    def test_experimental_pin_and_explicit_cli_still_win(self):
        stable = self.base("5.0.8", b"stable")
        newest = self.base("5.0.10", b"latest")
        experimental = self.directory / "LumeX-VPN-5.0.7-SDK36-debug.apk"
        experimental.write_bytes(b"experimental")
        self.assertEqual(MODULE.select(self.directory, "auto", False, self.catalog)[0], newest)
        self.assertEqual(MODULE.select(self.directory, str(experimental), False, self.catalog)[0], experimental)
        self.assertEqual(MODULE.select(self.directory, str(stable), True, self.catalog)[0], stable)


if __name__ == "__main__":
    unittest.main()
