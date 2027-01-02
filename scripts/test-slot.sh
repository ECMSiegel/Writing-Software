#!/bin/bash
# Run one command while holding one of five test slots (bash 3.2 compatible).
usage() {
  cat <<'USAGE'
Usage: scripts/test-slot.sh [--slot1 | --exclusive] "<label>" -- <command...>

Takes a test slot, runs the command, and gives the slot back when the command
ends (normal exit, failure, Ctrl-C or TERM: it stops your command, clears the
test server off the slot's port, then releases). Exits with the command's
status (130 after Ctrl-C/INT, 143 after TERM).

  slot 1  lock <locks>/serial-check.lock
          PW_SLOT=1  PLAYWRIGHT_PORT=1420  PW_OUTDIR=dist
  slot 2  lock <locks>/serial-check.lock-2
          PW_SLOT=2  PLAYWRIGHT_PORT=1421  PW_OUTDIR=node_modules/.cache/personal-word-beta/dist-2
  slots 3, 4 and 5 (N)  lock <locks>/serial-check.lock-N
          PW_SLOT=N  PLAYWRIGHT_PORT=1419+N  PW_OUTDIR=node_modules/.cache/personal-word-beta/dist-N

Two environment variables, both absolute folders, for working copies:
  PW_SLOT_BASE  <locks>, the folder that holds the lock folders. Give every copy
                the owner's folder's node_modules/.cache/personal-word-beta and
                all copies share the five slots. Default: that folder in the tree
                the run happens in. PW_OUTDIR always stays inside that tree.
  PW_SLOT_TREE  the tree to run in. Default: this script's own tree. Set it to
                run a copy whose own script is older (and does not know
                PW_SLOT_BASE) with this newer one, so it shares the slots.

Slot 1 is the same lock the old way (mkdir serial-check.lock) uses, so old
and new callers keep each other out. Callers without --slot1 try slots 2 to
5, then slot 1 (so slot 1 stays free for cargo); waiters poll about every 5
seconds with a little random jitter.

--slot1  wait for slot 1 only. USE IT FOR CARGO TESTS AND DEBUG APP BUILDS:
         they must never run twice at once, so they never use slots 2 to 5.

--exclusive  wait for ALL FIVE slots, and the cargo lane beside them
         (<locks>/cargo-lane.lock, which tools/cargo-lane.sh takes for Rust
         tests), and hold them until the command ends, so nothing else that
         uses a slot or the lane runs beside it. USE IT FOR WEBKIT RUNS AND
         RELEASE APP BUILDS: two heavy jobs at once have crashed the Mac's
         window server. It takes the slots in order 1 to 5, then the lane; if
         one is busy it gives back those it took, waits like any other caller
         and tries again, so it starts only when the Mac is idle (it never
         pushes in front of runs already waiting). The command runs as slot 2 (PW_SLOT=2, port
         1421, its own build folder), which leaves a dev server of yours on
         1420 alone; `npm run build` is allowed, since slot 1 is held too.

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
held (after --exclusive: all five, and <locks>/cargo-lane.lock, which also
holds a file named pid). Recovery: check the run named in owner.txt is really gone
(pgrep -fl test-slot), then free the slot in <locks> (never rm -rf):
  rm <locks>/serial-check.lock-2/owner.txt; rmdir <locks>/serial-check.lock-2
  (slot 1: the same with serial-check.lock; slot N: serial-check.lock-N)
and check for a leftover test server:
  lsof -nP -iTCP:1420-1424 -sTCP:LISTEN
USAGE
}

force1=0
exclusive=0
if [ "$1" = "-h" ] || [ "$1" = "--help" ]; then usage; exit 0; fi
if [ "$1" = "--slot1" ]; then force1=1; shift
elif [ "$1" = "--exclusive" ]; then exclusive=1; shift; fi
if [ $# -lt 3 ] || [ "$2" != "--" ]; then usage >&2; exit 2; fi
label=$1
shift 2

cd "${PW_SLOT_TREE:-$(dirname "$0")/..}" || exit 2
out=node_modules/.cache/personal-word-beta
base=${PW_SLOT_BASE:-$out}
mkdir -p "$out" "$base" || exit 2
held=""
child=""
napper=""
ready=""
before=""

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
lock_of() { # $1 = slot number; its lock folder
  if [ "$1" = 1 ]; then echo "$base/serial-check.lock"; else echo "$base/serial-check.lock-$1"; fi
}
give_back() { # $1 = lock folder
  # only remove a lock whose owner.txt names this run; never one without it
  if grep -q "pid=$$\$" "$1/owner.txt" 2>/dev/null; then
    rm -f "$1/owner.txt" "$1/pid"
    rmdir "$1" 2>/dev/null
  fi
}
give_back_all() { # --exclusive: every lock this run took (give_back leaves the others alone)
  local n
  for n in 1 2 3 4 5; do give_back "$(lock_of "$n")"; done
  give_back "$base/cargo-lane.lock"
}
release() {
  clear_port
  if [ "$exclusive" = 1 ]; then
    give_back_all
  elif [ -n "$held" ]; then
    give_back "$held"
  fi
  held=""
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

take_all() { # --exclusive: all five slots and the cargo lane, or none; stops at the first busy one
  local n lock
  for n in 1 2 3 4 5 lane; do
    if [ "$n" = lane ]; then lock="$base/cargo-lane.lock"; busy="the cargo lane"; else lock=$(lock_of "$n"); busy="slot $n"; fi
    if mkdir "$lock" 2>/dev/null; then
      echo "$label (exclusive) $(date) pid=$$" > "$lock/owner.txt"
      # cargo-lane.sh reads its holder from pid, and frees the lane itself if that run is gone
      [ "$n" = lane ] && echo $$ > "$lock/pid"
    else
      busy_lock=$lock
      give_back_all
      return 1
    fi
  done
  held=$(lock_of 2)
}

announced=0
busy=""
busy_lock=""
while [ -z "$held" ]; do
  if [ "$exclusive" = 1 ]; then
    if take_all; then
      slot=2
    else
      if [ "$announced" = 0 ]; then
        echo "test-slot: waiting for all five slots and the cargo lane ($label) at $(date '+%H:%M:%S'); $busy is held by: $(cat "$busy_lock/owner.txt" 2>/dev/null || echo unknown)" >&2
        announced=1
      fi
      sleep $(( ${PW_SLOT_POLL:-5} + RANDOM % 3 )) &
      napper=$!
      wait "$napper"
      napper=""
    fi
    continue
  fi
  if [ "$force1" = 0 ]; then
    for n in 2 3 4 5; do
      if try "$base/serial-check.lock-$n"; then slot=$n; break; fi
    done
  fi
  if [ -n "$held" ]; then
    :
  elif try "$base/serial-check.lock"; then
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
[ "$exclusive" = 1 ] || echo "$label $(date) pid=$$" > "$held/owner.txt"

if [ "$slot" = 1 ]; then
  export PLAYWRIGHT_PORT=1420 PW_OUTDIR=dist
else
  export PLAYWRIGHT_PORT=$(( 1419 + slot )) PW_OUTDIR=$out/dist-$slot
fi
export PW_SLOT=$slot
before=$(listeners | tr '\n' ' ')
ready=1
if [ "$exclusive" = 1 ]; then
  echo "test-slot: $(date '+%H:%M:%S') got all five slots and the cargo lane ($label), running as slot $slot port=$PLAYWRIGHT_PORT outdir=$PW_OUTDIR" >&2
else
  echo "test-slot: $(date '+%H:%M:%S') got slot $slot ($label) port=$PLAYWRIGHT_PORT outdir=$PW_OUTDIR" >&2
fi

if [ "$slot" != 1 ] && [ "$exclusive" = 0 ]; then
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
if [ "$exclusive" = 1 ]; then
  echo "test-slot: $(date '+%H:%M:%S') all five slots and the cargo lane released ($label) status=$status" >&2
else
  echo "test-slot: $(date '+%H:%M:%S') slot $slot released ($label) status=$status" >&2
fi
exit "$status"
