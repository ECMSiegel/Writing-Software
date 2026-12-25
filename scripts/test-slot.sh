#!/bin/bash
# Run one command while holding one of five test slots (bash 3.2 compatible).
usage() {
  cat <<'USAGE'
Usage: scripts/test-slot.sh [--quick | --slot1] "<label>" -- <command...>

Takes a test slot, runs the command, and gives the slot back when the command
ends (normal exit, failure, Ctrl-C or TERM: it stops your command, clears the
test server off the slot's port, then releases). Exits with the command's
status (130 after Ctrl-C/INT, 143 after TERM).

  slot 1  lock node_modules/.cache/personal-word-beta/serial-check.lock
          PW_SLOT=1  PLAYWRIGHT_PORT=1420  PW_OUTDIR=dist
  slot 2  lock node_modules/.cache/personal-word-beta/serial-check.lock-2
          PW_SLOT=2  PLAYWRIGHT_PORT=1421  PW_OUTDIR=node_modules/.cache/personal-word-beta/dist-2
  slots 3, 4 and 5 (N)  lock node_modules/.cache/personal-word-beta/serial-check.lock-N
          PW_SLOT=N  PLAYWRIGHT_PORT=1419+N  PW_OUTDIR=node_modules/.cache/personal-word-beta/dist-N

Slot 1 is the same lock the old way (mkdir serial-check.lock) uses, so old
and new callers keep each other out. Callers without --slot1 try slots 2 to
5, then slot 1 (so slot 1 stays free for cargo); waiters poll about every 5
seconds with a little random jitter.

--quick  USE IT FOR A RUN OF UNDER ABOUT 2 MINUTES (a few spec files). When every
         slot is taken, waiting quick runs get the next free one before the others;
         among equals the oldest goes first. A run that has waited 10 minutes counts
         as quick, so a long run is never passed over for ever.

--slot1  wait for slot 1 only. USE IT FOR CARGO TESTS AND DEBUG APP BUILDS:
         they must never run twice at once, so they never use slots 2 to 5.

Slots are for PREVIEW runs (PLAYWRIGHT_PREVIEW=1). Two dev-mode runs would
share node_modules/.vite, so do not use a slot for those.

Build and test like this (one command string; run tsc BEFORE taking a slot,
it needs no slot and is often red from other agents' work):
  scripts/test-slot.sh "<who/what>" -- bash -c 'npx vite build --outDir "$PW_OUTDIR" && PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/x.spec.ts --trace off --output node_modules/.cache/personal-word-beta/<task>-out'
playwright.config.ts reads PLAYWRIGHT_PORT and PW_OUTDIR by itself.
- ALWAYS build first with npx vite build --outDir "$PW_OUTDIR". A test in
  slots 2 to 5 with no build serves whatever the last caller left in its folder.
- Inside a slot NEVER run `npm run build` or a bare `vite build`: they write
  dist/, which slot 1 may be serving. (In slots 2 to 5 this script
  refuses `npm run build`.)
- Every run needs its own --output folder.
- `npx tsc -b` writes tsconfig.tsbuildinfo; two at once are safe.

A run only ever removes a lock folder whose owner.txt names its own pid, and it
only stops listeners on the slot's port that were not there before its command
started (your own dev server on 1420 is never touched). A signal in the instant
between taking the lock and writing owner.txt leaks that run's own lock: the
recovery below covers it.

If a run is killed with KILL (or a tool kill that skips traps) its slot stays
held. Recovery: check the run named in owner.txt is really gone
(pgrep -fl test-slot), then free the slot (never rm -rf):
  rm node_modules/.cache/personal-word-beta/serial-check.lock-2/owner.txt; rmdir node_modules/.cache/personal-word-beta/serial-check.lock-2
  (slot 1: the same with serial-check.lock; slot N: serial-check.lock-N)
and check for a leftover test server:
  lsof -nP -iTCP:1420-1424 -sTCP:LISTEN
USAGE
}

force1=0
class=1 # 0 = quick, 1 = any other run
if [ "$1" = "-h" ] || [ "$1" = "--help" ]; then usage; exit 0; fi
if [ "$1" = "--slot1" ]; then force1=1; shift
elif [ "$1" = "--quick" ]; then class=0; shift; fi
if [ $# -lt 3 ] || [ "$2" != "--" ]; then usage >&2; exit 2; fi
label=$1
shift 2

cd "$(dirname "$0")/.." || exit 2
base=node_modules/.cache/personal-word-beta
mkdir -p "$base"
held=""
child=""
napper=""
ready=""
before=""
ticket=""

alive() { # running and not a zombie
  local s
  s=$(ps -o stat= -p "$1" 2>/dev/null)
  [ -n "$s" ] && [ "${s#Z}" = "$s" ]
}
descendants() { # all descendants of $1, deepest first
  local p
  for p in $(pgrep -P "$1" 2>/dev/null); do
    descendants "$p"
    echo "$p"
  done
}
signal_tree() { # $1 = signal name; the child and everything below it
  local p
  for p in $(descendants "$child") "$child"; do
    kill -"$1" "$p" 2>/dev/null
  done
}
wait_child() { # $1 = seconds; true when the child is gone
  local n=0
  while alive "$child"; do
    [ "$n" -ge $(( $1 * 5 )) ] && return 1
    sleep 0.2
    n=$(( n + 1 ))
  done
  return 0
}
listeners() { # pids listening on this slot's port, one per line
  lsof -nP -t -iTCP:"$PLAYWRIGHT_PORT" -sTCP:LISTEN 2>/dev/null
}
new_listeners() { # listeners that were not there before the command started
  local p
  for p in $(listeners); do
    case " $before " in *" $p "*) ;; *) echo "$p" ;; esac
  done
}
clear_port() { # only this slot's own port, only listeners the command started
  [ -n "$ready" ] && [ -n "$PLAYWRIGHT_PORT" ] || return 0
  local pids n=0
  pids=$(new_listeners)
  [ -z "$pids" ] && return 0
  echo "test-slot: clearing leftover listener(s) on port $PLAYWRIGHT_PORT: $(echo $pids)" >&2
  kill -TERM $pids 2>/dev/null
  while [ "$n" -lt 25 ]; do
    [ -z "$(new_listeners)" ] && return 0
    sleep 0.2
    n=$(( n + 1 ))
  done
  kill -KILL $(new_listeners) 2>/dev/null
}
release() {
  [ -n "$ticket" ] && rm -f "$ticket"
  clear_port
  if [ -n "$held" ]; then
    # only remove a lock whose owner.txt names this run; never one without it
    if grep -q "pid=$$\$" "$held/owner.txt" 2>/dev/null; then
      rm -f "$held/owner.txt"
      rmdir "$held" 2>/dev/null
    fi
    held=""
  fi
}
stop() { # $1 = exit code
  trap '' INT TERM
  [ -n "$napper" ] && kill "$napper" 2>/dev/null
  if [ -n "$child" ]; then
    signal_tree INT
    if ! wait_child 20; then
      signal_tree TERM
      if ! wait_child 5; then signal_tree KILL; wait_child 2; fi
    fi
    child=""
  fi
  exit "$1"
}
trap release EXIT
trap 'stop 130' INT
trap 'stop 143' TERM

try() { # $1 = folder; held is set only after mkdir succeeded
  if mkdir "$1" 2>/dev/null; then held=$1; return 0; fi
  return 1
}

# The line of waiting runs: one empty file each, <class>-<start>-<pid>.
line=$base/slot-line
if [ "$force1" = 0 ]; then
  mkdir -p "$line"
  ticket=$line/$class-$(date +%s)-$$
  : > "$ticket"
fi
my_turn() { # true when no more runs are ahead of this one than there are free slots
  [ "$force1" = 1 ] && return 0
  local n free=0 ahead
  for n in "" -2 -3 -4 -5; do
    [ -d "$base/serial-check.lock$n" ] || free=$(( free + 1 ))
  done
  ahead=$(
    now=$(date +%s)
    ls "$line" | while IFS=- read -r c t p; do
      if ! kill -0 "$p" 2>/dev/null; then rm -f "$line/$c-$t-$p"; continue; fi
      [ $(( now - t )) -ge 600 ] && c=0
      echo "$c $t $p"
    done | sort -n -k1,1 -k2,2 -k3,3 | awk -v me=$$ '$3 == me { exit } { n++ } END { print n + 0 }'
  )
  [ "$ahead" -lt "$free" ]
}

announced=0
while [ -z "$held" ]; do
  turn=0
  my_turn && turn=1
  if [ "$turn" = 1 ] && [ "$force1" = 0 ]; then
    for n in 2 3 4 5; do
      if try "$base/serial-check.lock-$n"; then slot=$n; break; fi
    done
  fi
  if [ -n "$held" ]; then
    :
  elif [ "$turn" = 1 ] && try "$base/serial-check.lock"; then
    slot=1
  else
    if [ "$announced" = 0 ]; then
      echo "test-slot: waiting for a slot ($label) at $(date '+%H:%M:%S')" >&2
      announced=1
    fi
    sleep $(( ${PW_SLOT_POLL:-5} + RANDOM % 3 )) &
    napper=$!
    wait "$napper"
    napper=""
  fi
done
echo "$label $(date) pid=$$" > "$held/owner.txt"
[ -n "$ticket" ] && rm -f "$ticket"

if [ "$slot" = 1 ]; then
  export PLAYWRIGHT_PORT=1420 PW_OUTDIR=dist
else
  export PLAYWRIGHT_PORT=$(( 1419 + slot )) PW_OUTDIR=$base/dist-$slot
fi
export PW_SLOT=$slot
before=$(listeners | tr '\n' ' ')
ready=1
echo "test-slot: $(date '+%H:%M:%S') got slot $slot ($label) port=$PLAYWRIGHT_PORT outdir=$PW_OUTDIR" >&2

if [ "$slot" != 1 ]; then
  case "$*" in
    *"npm run build"*)
      echo "test-slot: refusing 'npm run build' in slot $slot: it writes dist/, which slot 1 may be serving. Build with: npx vite build --outDir \"\$PW_OUTDIR\"" >&2
      exit 2
      ;;
  esac
fi

"$@" &
child=$!
wait "$child"
status=$?
child=""
clear_port
echo "test-slot: $(date '+%H:%M:%S') slot $slot released ($label) status=$status" >&2
exit "$status"
