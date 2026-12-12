"""CI-3r: put timing.js into the BUILT page as the first child of <head>.

Reads CI_TIMING (selection:<ms> | raf:<ms> | off) and PW_OUTDIR (set by scripts/test-slot.sh).
Run right after `npx vite build --outDir "$PW_OUTDIR"`; no tracked file of the app or tests changes.
"""
import os
import pathlib
import re
import sys

mode = os.environ.get("CI_TIMING", "off").strip()
outdir = os.environ.get("PW_OUTDIR")
if not outdir:
    sys.exit("inject.py: PW_OUTDIR is not set (run inside scripts/test-slot.sh)")
page = pathlib.Path(outdir) / "index.html"
html = page.read_text(encoding="utf-8")
if re.search(r"<meta[^>]+http-equiv=[\"']?content-security-policy", html, re.I):
    sys.exit("inject.py: the built index.html has a meta CSP; an inline script would be refused")
if "__ciTimingMode" in html:
    sys.exit("inject.py: index.html is already doctored (build first)")
if mode == "off":
    print(f"inject.py: CI_TIMING=off, {page} left as built")
    sys.exit(0)
if not re.fullmatch(r"(selection|raf):\d+", mode):
    sys.exit(f"inject.py: CI_TIMING must be selection:<ms>, raf:<ms> or off, not {mode!r}")
body = (pathlib.Path(__file__).with_name("timing.js")).read_text(encoding="utf-8")
script = f'<script>window.__ciTimingMode={mode!r};\n{body}</script>'
head = re.search(r"<head[^>]*>", html, re.I)
if not head:
    sys.exit("inject.py: no <head> in the built index.html")
page.write_text(html[: head.end()] + script + html[head.end():], encoding="utf-8")
print(f"inject.py: {page} doctored with CI_TIMING={mode}")
