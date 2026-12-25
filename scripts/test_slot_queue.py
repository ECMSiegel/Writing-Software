"""Checks the waiting line of scripts/test-slot.sh in a throwaway folder: python3 scripts/test_slot_queue.py"""
import os
import shutil
import subprocess
import tempfile
import time
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name("test-slot.sh")


class SlotLine(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.root)
        (self.root / "scripts").mkdir()
        shutil.copy(SCRIPT, self.root / "scripts")
        self.locks = self.root / "node_modules/.cache/personal-word-beta"
        self.locks.mkdir(parents=True)
        # A stand-in for lsof: these tests must never see, or stop, a real server.
        fake = self.root / "bin"
        fake.mkdir()
        (fake / "lsof").write_text("#!/bin/sh\nexit 1\n")
        (fake / "lsof").chmod(0o755)
        self.env = {**os.environ, "PATH": f"{fake}:{os.environ['PATH']}", "PW_SLOT_POLL": "0"}
        self.order = self.root / "order.txt"
        for n in ("", "-2", "-3", "-4", "-5"):
            (self.locks / f"serial-check.lock{n}").mkdir()

    def start(self, name, *flags):
        run = subprocess.Popen(
            ["bash", "scripts/test-slot.sh", *flags, name, "--", "sh", "-c", f"echo {name} >> '{self.order}'"],
            cwd=self.root, env=self.env, stderr=subprocess.DEVNULL)
        self.addCleanup(run.wait)
        self.addCleanup(run.kill)
        return run

    def tickets(self):
        line = self.locks / "slot-line"
        return sorted(p.name for p in line.iterdir()) if line.exists() else []

    def wait_for_tickets(self, count):
        end = time.time() + 10
        while len(self.tickets()) < count and time.time() < end:
            time.sleep(0.05)
        self.assertEqual(len(self.tickets()), count)

    def finish(self, runs):
        (self.locks / "serial-check.lock-2").rmdir()
        for run in runs:
            self.assertEqual(run.wait(timeout=40), 0)
        self.assertEqual(self.tickets(), [])
        return self.order.read_text().split()

    def test_quick_runs_go_before_long_ones_that_came_first(self):
        runs = [self.start("long")]
        self.wait_for_tickets(1)
        runs.append(self.start("quick", "--quick"))
        self.wait_for_tickets(2)
        self.assertEqual(self.finish(runs), ["quick", "long"])

    def test_a_long_run_that_waited_ten_minutes_is_not_passed_over(self):
        runs = [self.start("long")]
        self.wait_for_tickets(1)
        name = self.tickets()[0]
        kind, begun, pid = name.split("-")
        line = self.locks / "slot-line"
        old = f"{kind}-{int(begun) - 700}-{pid}"
        (line / name).rename(line / old)
        self.addCleanup(lambda: (line / old).unlink(missing_ok=True))
        runs.append(self.start("quick", "--quick"))
        self.wait_for_tickets(2)
        (self.locks / "serial-check.lock-2").rmdir()
        end = time.time() + 20
        while not self.order.exists() and time.time() < end:
            time.sleep(0.05)
        self.assertEqual(self.order.read_text().split()[0], "long")

    def test_a_dead_run_does_not_hold_up_the_line(self):
        line = self.locks / "slot-line"
        line.mkdir()
        gone = subprocess.Popen(["true"])
        gone.wait()
        (line / f"0-1-{gone.pid}").touch()
        self.assertEqual(self.finish([self.start("next")]), ["next"])

    def test_free_slots_are_taken_at_once(self):
        for n in ("-2", "-3"):
            (self.locks / f"serial-check.lock{n}").rmdir()
        begun = time.time()
        for run in [self.start("a"), self.start("b")]:
            self.assertEqual(run.wait(timeout=20), 0)
        self.assertLess(time.time() - begun, 8)


if __name__ == "__main__":
    unittest.main()
