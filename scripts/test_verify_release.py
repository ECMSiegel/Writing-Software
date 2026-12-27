"""Tests for the source-path rules in scripts/verify-release.py (FP18)."""

import importlib.util
import sys
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent / "verify-release.py"
sys.path.insert(0, str(SCRIPT.parent))
spec = importlib.util.spec_from_file_location("verify_release", SCRIPT)
verify_release = importlib.util.module_from_spec(spec)
spec.loader.exec_module(verify_release)


class SafeSourcePathTests(unittest.TestCase):
    def test_accepts_harmless_names(self):
        for path in (
            "src/designTokens.test.ts",
            "docs/design-system.md",
            "src/components/tokenless.css",
        ):
            with self.subTest(path=path):
                self.assertTrue(verify_release.safe_source_path(path))

    def test_rejects_secret_like_names(self):
        for path in (
            "api-token.txt",
            "secret.json",
            "my_credential.txt",
            "tokens/x",
            ".env.local",
            "a/../b",
            "key.pem",
            "/abs/path",
        ):
            with self.subTest(path=path):
                self.assertFalse(verify_release.safe_source_path(path))

    def test_rejects_plural_and_compound_secret_names(self):
        # FP18 review ruling: the plurals are whole words too.
        # design-tokens.md is refused on purpose (it holds the word "tokens").
        for path in (
            "secrets.json",
            "credentials.json",
            "oauth-credentials.json",
            "src/credentials.ts",
            "access-tokens.json",
            "refresh_tokens.db",
            "Secrets.plist",
            "design-tokens.md",
        ):
            with self.subTest(path=path):
                self.assertFalse(verify_release.safe_source_path(path))


if __name__ == "__main__":
    unittest.main()
