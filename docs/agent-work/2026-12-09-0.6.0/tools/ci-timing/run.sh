#!/bin/bash
# CI-3r: one browser run with the GitHub runner's timing imitated, through a test slot.
# Usage, from the project root (the shared tree or the CI-3r clone):
#   "<tools>/run.sh" <selection:MS | raf:MS | off> <run name> [playwright args...]
# It builds into the slot's $PW_OUTDIR, puts timing.js into the built index.html (inject.py), and runs
# Playwright as GitHub does (CI=1, --retries 0, --trace retain-on-failure). Output (traces):
# node_modules/.cache/personal-word-beta/v6/CI-3r-out-<run name>. Extra args go to Playwright
# (spec files, --workers N, --repeat-each N, -g, --config ...).
# CI_TIMING_DIST=<folder>: copy that already-built page into $PW_OUTDIR instead of building (the same
# commit run under several modes; on a loaded Mac one vite build takes minutes).
if [ $# -lt 2 ]; then sed -n 2,8p "$0" >&2; exit 2; fi
mode=$1; name=$2; shift 2
tools=$(cd "$(dirname "$0")" && pwd)
[ -x scripts/test-slot.sh ] || { echo "run.sh: run it from the project root" >&2; exit 2; }
export CI_TIMING="$mode" CI_TIMING_TOOLS="$tools" CI_TIMING_OUT="node_modules/.cache/personal-word-beta/v6/CI-3r-out-$name"
echo "run.sh: $(date '+%H:%M:%S') dist=${CI_TIMING_DIST:-build} mode=$mode name=$name root=$(pwd) head=$(git rev-parse --short HEAD) args=$*"
exec scripts/test-slot.sh "T787 CI-3r $name ($mode)" -- bash -c 'if [ -n "$CI_TIMING_DIST" ]; then mkdir -p "$PW_OUTDIR" && cp -R "$CI_TIMING_DIST/." "$PW_OUTDIR/" && echo "run.sh: copied $CI_TIMING_DIST"; else npx vite build --outDir "$PW_OUTDIR" --logLevel warn; fi && python3 "$CI_TIMING_TOOLS/inject.py" && CI=1 PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- --retries 0 --trace retain-on-failure --output "$CI_TIMING_OUT" "$@"' run "$@"
