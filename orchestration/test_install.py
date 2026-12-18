import os
from pathlib import Path
import subprocess
import sys
import tempfile
import tomllib
import unittest

INSTALL = Path(__file__).with_name("install.py").resolve()


class Installation(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name)
        self.config = self.home / "alternative codex"
        self.config.mkdir()
        self.guide = self.config / "AGENTS.md"
        self.guide.write_text("Existing rules\n")
        self.settings = self.config / "config.toml"
        self.settings.write_text("[agents]\nmax_depth = 1\n")
        self.env = dict(os.environ, HOME=str(self.home), CODEX_HOME=str(self.config))

    def install(self, *args, success=True):
        result = subprocess.run([sys.executable, str(INSTALL), *args], env=self.env,
                                capture_output=True, text=True)
        self.assertEqual(result.returncode == 0, success, result.stderr)

    def test_idempotent_and_reversible(self):
        self.install()
        first = self.guide.read_text()
        self.assertTrue(first.startswith("Existing rules\n"))
        self.assertIn("master-orchestrator", first)
        self.install()
        self.assertEqual(first, self.guide.read_text())
        role = self.config / "agents/master-orchestrator.toml"
        self.assertEqual(tomllib.loads(role.read_text())["name"], "master-orchestrator")
        command = self.home / ".local/bin/master-orchestrator"
        self.assertTrue(os.access(command, os.X_OK))
        self.assertEqual(self.settings.read_text(), "[agents]\nmax_depth = 1\n")
        self.guide.write_text(first + "Later rules\n")
        self.install("--remove")
        self.assertEqual(self.guide.read_text(), "Existing rules\nLater rules\n")
        self.assertFalse(command.exists())
        self.assertFalse(role.exists())

    def test_launcher_preserves_user_text_and_flags(self):
        self.install()
        command = self.home / ".local/bin/master-orchestrator"
        stub = command.with_name("codex")
        stub.write_text('#!/bin/sh\nprintf "%s\\n" "$@"\n')
        stub.chmod(0o700)
        self.env["PATH"] = str(command.parent) + os.pathsep + self.env["PATH"]
        request = "--sandbox example $(echo literal)"
        result = subprocess.check_output([command, "exec", request],
                                         env=self.env, text=True)
        self.assertTrue(result.startswith("exec\n--\nAct as master-orchestrator"))
        self.assertTrue(result.endswith(request + "\n"))

    def test_failed_install_rolls_back(self):
        (self.home / ".local").mkdir()
        (self.home / ".local/bin").write_text("not a directory")
        self.install(success=False)
        self.assertFalse((self.config / "agents/master-orchestrator.toml").exists())
        self.assertEqual(self.guide.read_text(), "Existing rules\n")

    def test_existing_user_role_is_preserved(self):
        role = self.config / "agents/master-orchestrator.toml"
        role.parent.mkdir()
        role.write_text("user-owned")
        self.install(success=False)
        self.assertEqual(role.read_text(), "user-owned")
        self.assertEqual(self.guide.read_text(), "Existing rules\n")

    def test_override_and_symlink(self):
        override = self.config / "AGENTS.override.md"
        override.symlink_to(self.guide)
        self.install(success=False)
        override.unlink()
        override.write_text("override\n")
        self.install()
        self.assertIn("master-orchestrator", override.read_text())
        self.assertEqual(self.guide.read_text(), "Existing rules\n")
