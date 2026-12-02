# MY64b (T442): test-slot.sh must never remove another run's lock
Fix (one mv): release() removes a lock only when owner.txt ends with pid=$$ (no-owner case dropped); held is set only after mkdir succeeds; clear_port kills only listeners not present before the command started (recorded just before the command runs). -h says a signal between mkdir and owner.txt leaks the run's own lock (stale-slot recovery covers it).
Proof files: node_modules/.cache/personal-word-beta/my64b-proof/ (old-scratch.sh, new-scratch.sh, race.sh, slow-mkdir-wrapper.sh, proof.txt). Scratch locks/ports 1490/1491, never the real locks.
(a) slow-mkdir race, TERM at 1.5 s, both foreign empty locks:
 old plain: exit=143, scratch.lock SURVIVED, scratch.lock-2 GONE
 old --slot1: exit=143, scratch.lock GONE, scratch.lock-2 SURVIVED
 new plain and new --slot1: exit=143, both SURVIVED
(b) new: normal run, `exit 7` run (status=7) and TERMed `sleep 30` (exit=143) each left the scratch lock folder empty/removed.
(c) listener started before the command on 1490 (--slot1): still listening (pid 935) after the run; one started by the command: "clearing leftover listener(s) on port 1490: 1276", gone after.
Real script: bash -n OK; `scripts/test-slot.sh "MY64b smoke" -- bash -c ...` printed `slot=1 port=1420 out=dist`, released status=0.
COORDINATOR.md "Two test slots": usage unchanged, not edited.
