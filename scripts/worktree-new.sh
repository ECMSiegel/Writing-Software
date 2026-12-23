#!/bin/bash
# Working copies for the 0.8.0 build: one command makes, joins, freezes, lands and retires them.
# The rules are contract K12 and card W1 in docs/agent-work/2026-12-22-next-wave-plan/.
# It never runs npm and never throws work away: no reset, checkout, stash, clean or rm, no force.
# bash 3.2 compatible.
set -u

usage() {
  cat <<'USAGE'
Usage: scripts/worktree-new.sh <command>      (run it inside the repository)

  start                        next/wave-0 ... next/wave-4 from BASE, each with its joining copy wave-N
  new <CARD> [ref]             branch wave/<CARD> and copy <CARD>, from the card's wave or from ref
  join <CARD>                  inside copy wave-N: merge wave/<CARD> in, then merge forward to wave 4
  deps [from <copy>]           copy into node_modules what this folder's package-lock.json asks for
  forward <N>                  merge wave N forward into the later waves
  freeze <N>                   inside copy wave-N: name the wave's tip next/frozen-N (.2, .3 ...)
  land <N> "<message>" <tree>  owner's folder, on main: put the tested tree on main as one commit
  retire <N>                   owner's folder: remove the joined copies of a landed wave
  drop <CARD>                  remove a copy that has no commit of its own

Copies are in .claude/worktrees/<name> under the owner's folder.
USAGE
}

die() { echo "worktree-new: $*" >&2; exit 1; }
say() { echo "worktree-new: $*"; }

# ---- looking things up -----------------------------------------------------

has_branch() { git show-ref --verify --quiet "refs/heads/$1"; }
is_in() { git merge-base --is-ancestor "$1" "$2"; } # commit $1 is held by $2
branch_of() { git -C "$1" symbolic-ref --quiet --short HEAD; }
merging() { git -C "$1" rev-parse -q --verify MERGE_HEAD >/dev/null; }
copy_of() { # the folder that has branch $1 checked out, or nothing
  git worktree list --porcelain | awk -v b="branch refs/heads/$1" '/^worktree /{w=substr($0,10)} $0==b{print w}'
}
card_wave() { # the wave of card $1 in cards.txt, or nothing
  awk -F'|' -v id="$1" '/^#/{next} {a=$1; gsub(/[ \t]/,"",a); if (a==id) {w=$2; gsub(/[ \t]/,"",w); print w; exit}}' "$PLAN/cards.txt"
}
read_base() {
  local b
  b=$(cat "$PLAN/baseline/BASE" 2>/dev/null) || die "no $PLAN/baseline/BASE"
  git rev-parse --verify --quiet "$b^{commit}" || die "BASE ($b) is not a commit here"
}
frozen_of() { # every frozen branch of wave $1
  git for-each-ref --format='%(refname:lstrip=2)' "refs/heads/next/frozen-$1" "refs/heads/next/frozen-$1.*"
}
newest_frozen() { # next/frozen-N, .2, .3 ...: the highest number, or nothing
  local b k best="" top=0
  for b in $(frozen_of "$1"); do
    if [ "$b" = "next/frozen-$1" ]; then k=1; else k=${b##*.}; fi
    if [ "$k" -gt "$top" ]; then top=$k; best=$b; fi
  done
  echo "$best"
}
holding_wave() { # the lowest wave whose branch holds commit $1
  local n
  for n in 0 1 2 3 4; do
    if has_branch "next/wave-$n" && is_in "$1" "next/wave-$n"; then echo "$n"; return 0; fi
  done
  return 1
}
here_wave() { # the wave whose joining copy we are standing in
  case "$TOP" in
    "$WT"/wave-[0-4]) echo "${TOP##*-}" ;;
    *) return 1 ;;
  esac
}

# ---- checks ----------------------------------------------------------------

check_name() {
  case "$1" in
    ''|*[!A-Za-z0-9._-]*|[!A-Za-z0-9]*|wave-[0-4]) die "not a card name: '$1'" ;;
  esac
}
need_wave() {
  case "$1" in
    [0-4]) ;;
    *) die "which wave? give 0, 1, 2, 3 or 4" ;;
  esac
}
need_node() {
  command -v node >/dev/null 2>&1 || die "node is not on PATH (export PATH=\"/opt/homebrew/opt/node@22/bin:\$PATH\")"
}
need_clean() { # $1 = folder, $2 = what to call it
  local d
  d=$(git -C "$1" status --porcelain --untracked-files=normal) || die "cannot read $1"
  if merging "$1"; then d="a merge is in progress
$d"; fi
  [ -z "$d" ] || die "$2 is not clean ($1):
$d"
}
joining_copy() { # stops unless copy wave-$1 is there and on its branch
  [ -d "$WT/wave-$1" ] || die "there is no joining copy wave-$1 ($WT/wave-$1)"
  [ "$(branch_of "$WT/wave-$1")" = "next/wave-$1" ] || die "copy wave-$1 is not on next/wave-$1"
}

# ---- packages --------------------------------------------------------------

read -r -d '' DEPS_JS <<'JS'
const fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const [dir, from] = process.argv.slice(1);
const lock = JSON.parse(fs.readFileSync(path.join(dir, "package-lock.json"), "utf8"));
const version = (folder) => {
  try { return JSON.parse(fs.readFileSync(path.join(folder, "package.json"), "utf8")).version; }
  catch { return null; }
};
const leftOut = (list, mine) => Array.isArray(list) &&
  (list.includes("!" + mine) || (list.some((x) => !x.startsWith("!")) && !list.includes(mine)));
const nowhere = [];
let copied = 0, skipped = 0;
// Sorted, so a package comes before the packages nested inside it.
for (const key of Object.keys(lock.packages || {}).filter((k) => k.startsWith("node_modules/")).sort()) {
  const want = lock.packages[key];
  const here = path.join(dir, key);
  const have = version(here);
  if (have !== null && (want.version === undefined || have === want.version)) continue;
  if (have === null && want.optional && (leftOut(want.os, process.platform) || leftOut(want.cpu, process.arch))) {
    skipped++;
    continue;
  }
  const there = from ? path.join(from, key) : null;
  const found = there ? version(there) : null;
  if (found === null || found !== want.version) { nowhere.push(key + "@" + want.version); continue; }
  if (fs.existsSync(here)) {
    const aside = path.join(dir, "node_modules/.cache/replaced");
    fs.mkdirSync(aside, { recursive: true });
    const name = key.slice("node_modules/".length).split("/").join("+");
    fs.renameSync(here, path.join(aside, name + "@" + (have || "unknown") + "-" + Date.now()));
  }
  fs.mkdirSync(path.dirname(here), { recursive: true });
  execFileSync("cp", ["-cR", there, here], { stdio: "inherit" });
  copied++;
  console.log("deps: copied " + key + " " + want.version + " from " + from);
}
console.log("deps: " + copied + " copied, " + skipped + " skipped (optional builds for other systems) in " + dir);
if (nowhere.length) {
  console.error("deps: found nowhere: " + nowhere.join(", "));
  console.error(from ? "deps: looked in " + from : "deps: no copy to take them from: run deps from <copy>");
  process.exit(1);
}
JS

deps_in() { # $1 = folder to fill, $2 = folder to take packages from (may be empty)
  [ -f "$1/package-lock.json" ] || { echo "worktree-new: $1 has no package-lock.json" >&2; return 1; }
  node -e "$DEPS_JS" "$1" "$2"
}
clone_modules() { # $1 = folder to copy from, $2 = new copy
  local e
  mkdir "$2/node_modules" || die "cannot make $2/node_modules"
  while IFS= read -r -d '' e; do
    cp -cR "$e" "$2/node_modules/" || die "could not clone $e"
  done < <(find "$1/node_modules" -mindepth 1 -maxdepth 1 ! -name .cache ! -name .vite ! -name .vite-temp -print0)
}
add_copy() { # $1 = name, $2 = new branch, $3 = commit, $4 = folder to take node_modules from
  git worktree add -q -b "$2" "$WT/$1" "$3" || die "git could not make copy $1"
  clone_modules "$4" "$WT/$1"
  deps_in "$WT/$1" "$4" || die "copy $1 is made, but its packages are not complete (see above)"
}
default_source() { # the joining copy of this folder's wave; nothing when that cannot be told
  local n="" name=${TOP##*/}
  if [ "$TOP" = "$OWNER" ]; then # the last landed wave
    for n in 4 3 2 1 0; do
      has_branch "next/landed-$n" && break
      n=""
    done
  else
    case "$name" in
      wave-0) echo "$OWNER"; return ;;
      wave-[1-4]) n=$(( ${name#wave-} - 1 )) ;; # a joining copy takes from the wave before it
      gate-[0-4]|gate-[0-4].*) n=${name#gate-}; n=${n%%.*} ;;
      *) n=$(card_wave "$name") ;;
    esac
  fi
  if [ -n "$n" ] && [ -d "$WT/wave-$n/node_modules" ]; then echo "$WT/wave-$n"; fi
}

# ---- removing --------------------------------------------------------------

remove_copy() { # $1 = copy folder; true when it is gone, else says why it stays
  local more
  if [ "$TOP" = "$1" ]; then say "kept $1: you are standing in it"; return 1; fi
  if merging "$1"; then say "kept $1: a merge is in progress"; return 1; fi
  more=$(git -C "$1" status --porcelain --ignored --untracked-files=normal) || { say "kept $1: cannot read it"; return 1; }
  more=$(printf '%s\n' "$more" | grep -v -x -F '!! node_modules/')
  if [ -n "$more" ]; then
    say "kept $1, it holds:"
    echo "$more"
    return 1
  fi
  git worktree remove "$1" || { say "kept $1: git would not remove it"; return 1; }
}
holder_of() { # a joining copy (wave $2 or later), else the owner's folder, whose HEAD holds commit $1
  local m
  for m in 0 1 2 3 4; do
    [ "$m" -ge "$2" ] && [ -d "$WT/wave-$m" ] || continue
    if is_in "$1" "$(git -C "$WT/wave-$m" rev-parse HEAD)"; then echo "$WT/wave-$m"; return 0; fi
  done
  if is_in "$1" "$(git -C "$OWNER" rev-parse HEAD)"; then echo "$OWNER"; return 0; fi
  return 1
}

# ---- merging forward -------------------------------------------------------

forward_from() { # the tip of wave $1 goes into every later wave, one after another
  local m p c files
  for m in 1 2 3 4; do
    [ "$m" -gt "$1" ] || continue
    p=$(( m - 1 ))
    c="$WT/wave-$m"
    joining_copy "$m"
    if is_in "next/wave-$p" "next/wave-$m"; then
      say "wave $m already holds wave $p"
    else
      need_clean "$c" "the merge forward stopped: copy wave-$m"
      if ! git -C "$c" merge -q --no-ff -m "wave $p: merged forward" "next/wave-$p"; then
        merging "$c" || die "git refused to merge wave $p into $c; the merge forward stopped there"
        files=$(git -C "$c" diff --name-only --diff-filter=U)
        die "conflict merging wave $p into copy wave-$m. It is left there for you.
copy:  $c
files:
$files
Settle them there, run: git commit --no-edit
then: scripts/worktree-new.sh forward $m"
      fi
      say "wave $m took wave $p"
    fi
    deps_in "$c" "$WT/wave-$p" || die "copy wave-$m is missing packages; the merge forward stopped there"
  done
}

# ---- the nine commands -----------------------------------------------------

cmd_start() {
  [ $# = 0 ] || die "usage: start"
  local base n
  need_node
  base=$(read_base) || exit 1
  [ "$(git rev-parse --verify --quiet refs/heads/main)" = "$base" ] || die "main is not BASE ($base)"
  for n in 0 1 2 3 4; do
    has_branch "next/wave-$n" && die "next/wave-$n is already there: start runs once"
    if [ -e "$WT/wave-$n" ] || [ -L "$WT/wave-$n" ]; then die "$WT/wave-$n is already there"; fi
  done
  [ -d "$OWNER/node_modules" ] || die "$OWNER has no node_modules"
  for n in 0 1 2 3 4; do
    add_copy "wave-$n" "next/wave-$n" "$base" "$OWNER"
    say "made copy $WT/wave-$n on next/wave-$n"
  done
}

cmd_new() {
  [ $# -ge 1 ] && [ $# -le 2 ] || die "usage: new <CARD> [ref]"
  local card=$1 ref=${2:-} wave commit n src
  check_name "$card"
  need_node
  wave=$(card_wave "$card")
  if [ -z "$ref" ]; then
    [ -n "$wave" ] || die "$card is not in cards.txt: give the branch or commit to start from"
    ref="next/wave-$wave"
    has_branch "$ref" || die "there is no $ref yet: run start first"
  fi
  commit=$(git rev-parse --verify --quiet "$ref^{commit}") || die "no branch or commit called $ref"
  has_branch "wave/$card" && die "branch wave/$card is already there"
  if [ -e "$WT/$card" ] || [ -L "$WT/$card" ]; then die "$WT/$card is already there"; fi
  n=$wave
  [ -n "$n" ] || n=$(holding_wave "$commit")
  src=$OWNER
  if [ -n "$n" ] && [ -d "$WT/wave-$n/node_modules" ]; then src="$WT/wave-$n"; fi
  [ -d "$src/node_modules" ] || die "$src has no node_modules"
  add_copy "$card" "wave/$card" "$commit" "$src"
  cat <<EOF
copy:   $WT/$card
branch: wave/$card
plan:   $PLAN
        (the copy has no plan: read it there)
run:    export PW_SLOT_BASE='$OWNER/node_modules/.cache/personal-word-beta' CARGO_TARGET_DIR='$OWNER/src-tauri/target'
        (CARGO_TARGET_DIR is for cargo test and cargo check only: a release build in there
        would write over the app the owner uses)
EOF
}

cmd_join() {
  [ $# = 1 ] || die "usage: join <CARD>"
  local card=$1 n wave copy files
  check_name "$card"
  need_node
  n=$(here_wave) || die "join runs inside a joining copy (wave-N), not in $TOP"
  wave=$(card_wave "$card")
  [ -z "$wave" ] || [ "$wave" = "$n" ] || die "$card is a wave $wave card: join it inside copy wave-$wave"
  joining_copy "$n"
  has_branch "next/landed-$n" && die "wave $n has landed: nothing more joins it"
  has_branch "wave/$card" || die "there is no branch wave/$card"
  need_clean "$TOP" "copy wave-$n"
  copy=$(copy_of "wave/$card")
  if [ -n "$copy" ]; then need_clean "$copy" "the card's copy"; fi
  if [ -d "$WT/$card" ] && [ "$copy" != "$WT/$card" ]; then die "copy $card is not on wave/$card"; fi
  is_in "wave/$card" "next/wave-$n" && die "wave $n already holds wave/$card: there is nothing to join"
  if ! git -C "$TOP" merge -q --no-ff -m "$card: join" "wave/$card"; then
    merging "$TOP" || die "git refused the merge; nothing was joined"
    files=$(git -C "$TOP" diff --name-only --diff-filter=U)
    git -C "$TOP" merge --abort || die "could not abort the merge in $TOP"
    die "conflict joining $card; nothing was joined. Files:
$files"
  fi
  say "joined $card into wave $n as $(git -C "$TOP" rev-parse --short HEAD)"
  if ! git -C "$TOP" diff --quiet HEAD^1 HEAD -- package-lock.json; then
    deps_in "$TOP" "$copy" || die "$card is joined, but copy wave-$n is missing packages: fix that, then run forward $n"
  fi
  forward_from "$n"
}

cmd_deps() {
  local from=""
  if [ $# = 0 ]; then
    from=$(default_source)
  else
    [ $# = 2 ] && [ "$1" = from ] || die "usage: deps [from <copy>]"
    case "$2" in
      /*) from=$2 ;;
      *) from="$WT/$2" ;;
    esac
    [ -d "$from/node_modules" ] || die "no node_modules in $from"
  fi
  need_node
  deps_in "$TOP" "$from" || exit 1
}

cmd_forward() {
  [ $# = 1 ] || die "usage: forward <N>"
  need_wave "$1"
  need_node
  has_branch "next/wave-$1" || die "there is no next/wave-$1: run start first"
  if [ -d "$WT/wave-$1" ]; then
    merging "$WT/wave-$1" && die "copy wave-$1 still has a merge in progress: settle it and commit first"
    # a wave that came out of a conflict has not had its packages checked yet
    if [ "$1" -gt 0 ]; then
      deps_in "$WT/wave-$1" "$WT/wave-$(( $1 - 1 ))" || die "copy wave-$1 is missing packages"
    fi
  fi
  forward_from "$1"
}

cmd_freeze() {
  [ $# = 1 ] || die "usage: freeze <N>"
  need_wave "$1"
  local n=$1 here prev head b best name
  here=$(here_wave) && [ "$here" = "$n" ] || die "freeze $n runs inside copy wave-$n"
  joining_copy "$n"
  has_branch "next/landed-$n" && die "wave $n has landed"
  need_clean "$TOP" "copy wave-$n"
  head=$(git -C "$TOP" rev-parse HEAD)
  if [ "$n" -gt 0 ]; then
    prev=$(newest_frozen $(( n - 1 )))
    [ -n "$prev" ] || die "wave $(( n - 1 )) is not frozen yet: waves freeze in order"
    is_in "$prev" "$head" || die "$prev is not in wave $n yet: run forward $(( n - 1 )) first"
  fi
  for b in $(frozen_of "$n"); do
    [ "$(git rev-parse "$b")" = "$head" ] && die "this commit is already frozen as $b"
  done
  best=$(newest_frozen "$n")
  if [ -z "$best" ]; then
    name="next/frozen-$n"
  elif [ "$best" = "next/frozen-$n" ]; then
    name="next/frozen-$n.2"
  else
    name="next/frozen-$n.$(( ${best##*.} + 1 ))"
  fi
  git branch "$name" "$head" || die "could not make $name"
  say "froze wave $n as $name (gate copy: new gate-${name#next/frozen-} $name)"
}

cmd_land() {
  [ $# = 3 ] && [ -n "$2" ] || die 'usage: land <N> "<message>" <tested tree>'
  need_wave "$1"
  local n=$1 message=$2 tested=$3 frozen tree last prev commit
  [ "$TOP" = "$OWNER" ] || die "land runs in the owner's folder ($OWNER)"
  [ "$(branch_of "$TOP")" = main ] || die "land runs on main"
  has_branch "next/landed-$n" && die "wave $n has already landed"
  frozen=$(newest_frozen "$n")
  [ -n "$frozen" ] || die "wave $n is not frozen"
  tree=$(git rev-parse "$frozen^{tree}")
  [ "$tested" = "$tree" ] || die "the tested tree is $tested, but $frozen (the newest frozen) has tree $tree; main has not moved"
  [ "$(git rev-parse "$frozen")" = "$(git rev-parse "next/wave-$n")" ] || die "$frozen is not the tip of next/wave-$n: freeze and test again"
  if [ "$n" = 0 ]; then
    last=$(read_base) || exit 1
  else
    last=$(git rev-parse --verify --quiet "refs/heads/next/landed-$(( n - 1 ))") || die "wave $(( n - 1 )) has not landed"
    prev=$(newest_frozen $(( n - 1 )))
    is_in "$prev" "$frozen" || die "$frozen does not hold $prev, so landing it would undo part of wave $(( n - 1 ))"
  fi
  [ "$(git rev-parse refs/heads/main)" = "$last" ] || die "main is not the last landing ($last); nothing moved"
  commit=$(git commit-tree "$tree" -p refs/heads/main -m "$message") || die "git could not make the commit"
  git merge -q --ff-only --no-autostash --no-overwrite-ignore "$commit" || die "git refused to move main (see above); nothing moved. The commit is $commit"
  if [ "$(git rev-parse HEAD)" != "$commit" ] || [ "$(git rev-parse 'HEAD^{tree}')" != "$tree" ]; then
    die "STOP: main is not the tested tree $tree"
  fi
  git branch "next/landed-$n" "$commit" || die "main moved to $commit, but next/landed-$n could not be made"
  say "wave $n landed on main as $commit"
}

cmd_retire() {
  [ $# = 1 ] || die "usage: retire <N>"
  need_wave "$1"
  local n=$1 frozen base joined card copy holder
  [ "$TOP" = "$OWNER" ] || die "retire runs in the owner's folder ($OWNER)"
  has_branch "next/landed-$n" || die "wave $n has not landed"
  frozen=$(newest_frozen "$n")
  [ -n "$frozen" ] && [ "$(git rev-parse "next/landed-$n^{tree}")" = "$(git rev-parse "$frozen^{tree}")" ] ||
    die "next/landed-$n does not have the frozen tree"
  base=$(read_base) || exit 1
  joined=$(git log --format=%s "$base..next/wave-$n") || die "cannot read next/wave-$n"
  for card in $(git for-each-ref --format='%(refname:lstrip=3)' refs/heads/wave/); do
    grep -q -x -F -- "$card: join" <<<"$joined" || continue
    if ! is_in "wave/$card" "next/wave-$n"; then
      say "kept $card: it has commits that never joined wave $n"
      continue
    fi
    holder=$(holder_of "wave/$card" "$n") || { say "kept $card: no joining copy holds its branch"; continue; }
    copy=$(copy_of "wave/$card")
    if [ -n "$copy" ]; then
      [ "$copy" = "$WT/$card" ] || { say "kept $card: it is checked out in $copy"; continue; }
      remove_copy "$copy" || continue
    fi
    git -C "$holder" branch -q -d "wave/$card" && say "retired $card"
  done
  if [ -d "$WT/wave-$n" ]; then
    remove_copy "$WT/wave-$n" && say "retired copy wave-$n"
  fi
  return 0
}

cmd_drop() {
  [ $# = 1 ] || die "usage: drop <CARD>"
  local card=$1 tip n copy holder
  check_name "$card"
  has_branch "wave/$card" || die "there is no branch wave/$card"
  tip=$(git rev-parse "refs/heads/wave/$card")
  n=$(holding_wave "$tip") || die "no wave holds the tip of wave/$card: it has a commit of its own, so it stays"
  copy=$(copy_of "wave/$card")
  if [ -n "$copy" ]; then
    [ "$copy" = "$WT/$card" ] || die "wave/$card is checked out in $copy, not in copy $card"
  elif [ -e "$WT/$card" ]; then
    die "copy $card is not on wave/$card"
  fi
  holder=$(holder_of "$tip" "$n") || die "no joining copy holds wave/$card"
  if [ -n "$copy" ]; then remove_copy "$copy" || exit 1; fi
  git -C "$holder" branch -q -d "wave/$card" || die "could not remove branch wave/$card"
  say "dropped $card"
}

# ---------------------------------------------------------------------------

case "${1:-}" in
  start|new|join|deps|forward|freeze|land|retire|drop) ;;
  -h|--help|'') usage; exit 0 ;;
  *) usage >&2; exit 2 ;;
esac

TOP=$(git rev-parse --show-toplevel 2>/dev/null) || die "not inside a git working copy"
common=$(git rev-parse --path-format=absolute --git-common-dir) || die "cannot find the repository"
[ "${common##*/}" = .git ] || die "unexpected git folder: $common"
OWNER=${common%/.git}
WT="$OWNER/.claude/worktrees"
PLAN="$OWNER/docs/agent-work/2026-12-22-next-wave-plan"
[ -f "$PLAN/cards.txt" ] || die "no $PLAN/cards.txt"

cmd=$1
shift
"cmd_$cmd" "$@"
