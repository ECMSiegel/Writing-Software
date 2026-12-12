"""CI-3r: list the failed tests of a Playwright list-reporter log, each with its error message.

Usage: python3 failures.py <log> [--locs]   (--locs prints only file:line, one per line, for an alone-run)
"""
import re
import sys

ANSI = re.compile(r"\x1b\[[0-9;]*m")
lines = [ANSI.sub("", l.rstrip("\n")) for l in open(sys.argv[1], encoding="utf-8", errors="replace")]
locs_only = "--locs" in sys.argv

# Detailed failure blocks:  "  1) tests/x.spec.ts:49:1 › title ───"
head = re.compile(r"^\s+\d+\) (\S+\.spec\.ts):(\d+):\d+ › (.*?)\s*─*$")
blocks = []
for i, l in enumerate(lines):
    m = head.match(l)
    if not m:
        continue
    msg = []
    for nxt in lines[i + 1 : i + 60]:
        if head.match(nxt):
            break
        s = nxt.strip()
        if s.startswith(("Error:", "Expected", "Received", "Timeout", "TimeoutError", "Call log")) or "waiting for" in s:
            msg.append(s)
        if len(msg) >= 5:
            break
    blocks.append((m.group(1), int(m.group(2)), m.group(3), " | ".join(msg)))

seen = set()
summary = [l for l in lines if re.match(r"^\s+\d+ (passed|failed|flaky|skipped|did not run|interrupted)", l)]
for f, line, title, msg in blocks:
    key = (f, line) if locs_only else (f, line, title)
    if key in seen:
        continue
    seen.add(key)
    print(f"{f}:{line}" if locs_only else f"{f}:{line} -- {title}\n    {msg}")
if not locs_only:
    print("summary:", "; ".join(s.strip() for s in summary) or "none found")
