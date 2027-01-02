#!/bin/bash
# Refuse commits that must not reach the public repository.
#
#   scripts/check-commit-authorship.sh <range>          e.g. origin/main..HEAD
#   scripts/check-commit-authorship.sh <base> <head>
#   scripts/check-commit-authorship.sh <head> --not --remotes=origin
#
# Every commit in the range is checked. A commit fails if it credits an AI in its
# message, was authored or committed by anyone but the owner, or adds or changes
# a file in the private records. Exit 0 = clean, 1 = refused, 2 = could not check.

export LC_ALL=C

# Only the public GitHub addresses: this file is public, and so is every commit.
allowed_names='Ethan Siegel|Ethan Cooper Miles Siegel'
allowed_emails='322965290\+milespik-hue@users\.noreply\.github\.com|322965290\+ECMSiegel@users\.noreply\.github\.com'

ai_who='claude|anthropic|openai|codex|gemini|antigravity|gpt|bot'
ai_credit='co-authored-by:|(generated|created|written|assisted) (with|by):? *[^a-z0-9 ]? *(claude|anthropic|openai|codex|chatgpt|gpt|gemini|antigravity|copilot)|(assisted|generated)-by:'
private_paths='^"?(team|docs/agent-work/2026-12-30-next-steps)/'

if [ $# -eq 0 ]; then
  echo "usage: $0 <range> | <base> <head>" >&2
  exit 2
fi
if [ $# -eq 2 ]; then
  case "$1 $2" in
    -* | *' -'* | *..* | *^*) ;;
    *) set -- "$1..$2" ;;
  esac
fi

commits=$(git rev-list --reverse "$@" --) || {
  echo "authorship check: cannot read the range: $*" >&2
  exit 2
}

bad=0
refuse() {
  echo "REFUSED $(git rev-parse --short "$1"): $2" >&2
  bad=1
}

for c in $commits; do
  message=$(git log -1 --format=%B "$c") || exit 2
  line=$(printf '%s\n' "$message" | grep -i -E -m1 "$ai_credit")
  [ -n "$line" ] && refuse "$c" "AI credit line in the message: $line"

  for role in author committer; do
    if [ "$role" = author ]; then f='%an%n%ae'; else f='%cn%n%ce'; fi
    who=$(git log -1 --format="$f" "$c") || exit 2
    name=$(printf '%s\n' "$who" | sed -n 1p)
    email=$(printf '%s\n' "$who" | sed -n 2p)
    if printf '%s\n' "$who" | grep -i -q -E "$ai_who"; then
      refuse "$c" "AI or bot $role: $name <$email>"
    elif ! printf '%s\n' "$name" | grep -q -x -E "$allowed_names" ||
      ! printf '%s\n' "$email" | grep -i -q -x -E "$allowed_emails"; then
      refuse "$c" "$role is not an allowed identity: $name <$email>"
    fi
  done

  # -c: for a merge, only what the merge itself changed. Deletions are allowed.
  files=$(git -c core.quotePath=false diff-tree --root --no-commit-id -r -c --name-status "$c") || exit 2
  path=$(printf '%s\n' "$files" | grep -v -E '^D+[[:space:]]' | cut -f2- | grep -i -E -m1 "$private_paths")
  [ -n "$path" ] && refuse "$c" "adds or changes a private record: $path"
done

if [ "$bad" -ne 0 ]; then
  echo "authorship check FAILED for: $*" >&2
  exit 1
fi
exit 0
