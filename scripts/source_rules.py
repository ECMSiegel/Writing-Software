"""The source-file rules that verify-release.py and package-source.py share."""

from __future__ import annotations

import hashlib
import re
from pathlib import Path, PurePosixPath


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def safe_source_path(path: str) -> bool:
    # The map uses Git's slash-separated repository paths on every host.
    if not path or "\\" in path or "\x00" in path:
        return False
    parts = PurePosixPath(path).parts
    if PurePosixPath(path).is_absolute() or not parts or ".." in parts:
        return False
    forbidden = {
        ".git", ".hg", ".svn", ".aws", ".ssh", ".gnupg", ".cache",
        "node_modules", "target", "test-results", "playwright-report", "cache", "caches", "credentials",
        "secrets", "tokens", "keys", "handoff.md", "id_rsa", "id_ed25519", ".cargo-ok",
    }
    forbidden_suffixes = (
        ".pem", ".key", ".p12", ".pfx", ".p7b", ".p7c",
        ".mobileprovision", ".provisionprofile", ".cer", ".crt",
    )
    for part in parts:
        lower = part.lower()
        words = re.split(r"[\W_]+", lower)
        if (lower in forbidden or lower.startswith(".env")
                or lower.endswith(forbidden_suffixes)
                or any(word in words for word in (
                    "credential", "credentials", "secret", "secrets", "token", "tokens"))
                or any(word in lower for word in ("private-key", "private_key"))):
            return False
    return True
