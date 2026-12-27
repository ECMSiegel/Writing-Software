#!/usr/bin/env python3
"""T0 diagnostic: take native WebKit screenshots of the main screens.

Launches the isolated `com.folio.smoke` diagnostic binary twice (light, dark),
lets tests/native-screens.js drive the UI and call `smoke_snapshot`, then copies
the PNGs and the per-scenario report into --out. Never touches the real writing
library: every launch uses a fresh FOLIO_SMOKE_DIR and a derived WebKit data store.
"""

import argparse
import importlib.util
import json
import shutil
import sys
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
# The launching and the checks of a report are native-reliability.py's own.
spec = importlib.util.spec_from_file_location("native_reliability", ROOT / "scripts/native-reliability.py")
native = importlib.util.module_from_spec(spec)
spec.loader.exec_module(native)
SCENARIOS = ("light", "dark")
SCREENS = ("projects", "writing", "writing-pages", "research", "settings", "pdf-preview")
# Extra captures, always taken last (floating sidebar and research card).
FLOATING_SCREENS = ("floating-sidebar", "floating-card")
# Every-state captures. Each is optional in the report; a
# missing one is listed in stateErrors and makes the run exit 1 after copying.
STATE_SCREENS = (
    "state-toast-card",
    "state-toolbar-rest",
    "state-toolbar-magnified",
    "state-palette-long",
    "state-rail-0-and-1",
    "state-no-research",
    "state-notes-empty",
    "state-notes-two",
    "state-sources-import",
    "state-sidebar190-long",
    "state-rail-fragments-1",
    "state-split-rail",
    "state-projects-long",
    # Ruler alignment, caret, sticky and clip, SQLite round trip, Cite here focus, row hover.
    "state-ruler-page-75",
    "state-ruler-page-100",
    "state-ruler-page-150",
    "state-ruler-cont-75",
    "state-ruler-cont-100",
    "state-ruler-cont-150",
    "state-ruler-caret-page-75",
    "state-ruler-caret-page-100",
    "state-ruler-caret-page-150",
    "state-ruler-caret-page-75-off",
    "state-ruler-caret-cont-75",
    "state-ruler-caret-split-75",
    "state-ruler-node-image-75",
    "state-ruler-sticky-clip",
    "state-gap-persist",
    "state-margin-persist",
    "state-cite-here-page",
    "state-row-hover-rail",
)


measure_failures = []


def capture_scenario(scenario, out, palette, timeout):
    run_id = f"{uuid.uuid4().hex}{scenario}"[:24]
    work = out / scenario
    with native.reported_live_process(
        scenario, work, run_id, timeout, script="native-screens", seed=run_id + scenario,
        extra_env={"FOLIO_SMOKE_PALETTE": json.dumps(palette)},
    ) as (report, log_path):
        screens = report.get("screens")
        expected = len(SCREENS) + len(FLOATING_SCREENS)
        if not isinstance(screens, list) or len(screens) != expected:
            raise RuntimeError(f"Native script reported {screens!r} instead of {expected} screen paths")
        for screen_path in screens:
            if not (work / "screens" / Path(screen_path).name).is_file():
                raise RuntimeError(f"Native script reported a missing snapshot: {screen_path}")
        for screen_path in report["screens"]:
            source = work / "screens" / Path(screen_path).name
            name = Path(screen_path).stem
            if name not in SCREENS and name not in FLOATING_SCREENS:
                raise RuntimeError(f"Unexpected snapshot name {name!r}")
            shutil.copyfile(source, out / f"{name}-{scenario}.png")
        for screen_path in report.get("states") or []:
            name = Path(screen_path).stem
            if name not in STATE_SCREENS:
                raise RuntimeError(f"Unexpected state snapshot name {name!r}")
            shutil.copyfile(work / "screens" / Path(screen_path).name, out / f"{name}-{scenario}.png")
        shutil.copyfile(work / "report-2.json", out / f"report-{scenario}.json")
        print(f"{scenario}: pdfProbe {json.dumps(report.get('pdfProbe'))}")
        print(f"{scenario}: captured {', '.join(Path(p).stem for p in report['screens'])}")
        captured = {Path(p).stem for p in report.get("states") or []}
        print(f"{scenario}: states {len(captured)}/{len(STATE_SCREENS)}")
        for error in report.get("stateErrors") or []:
            print(f"{scenario}: STATE FAILED {error}")
        for failure in report.get("measureFailures") or []:
            print(f"{scenario}: MEASURE FAILED {failure}")
        measure_failures.extend(f"{scenario}: {item}" for item in report.get("measureFailures") or [])
        return [name for name in STATE_SCREENS if name not in captured]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", required=True, help="Directory that receives the PNGs and reports")
    parser.add_argument("--timeout", type=int, default=180, help="Per-scenario report timeout in seconds")
    parser.add_argument(
        "--palette",
        choices=("plain", "color"),
        default="plain",
        help="Palette recorded into folio.workspace.appearance",
    )
    args = parser.parse_args()
    if not native.BINARY.is_file():
        raise SystemExit(f"Smoke binary missing: {native.BINARY}. Build it with the SMOKE command first.")
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    missing = []
    try:
        for scenario in SCENARIOS:
            missing += [f"{name}-{scenario}" for name in capture_scenario(scenario, out, args.palette, args.timeout)]
    except Exception as error:  # noqa: BLE001 - the CLI reports failures honestly and exits 1
        print(f"native-screens failed: {error}", file=sys.stderr)
        return 1
    total = len(SCENARIOS) * (len(SCREENS) + len(FLOATING_SCREENS))
    print(f"{total} native screenshots written to {out}")
    if missing:
        print(f"native-screens: {len(missing)} state captures missing: {', '.join(missing)}", file=sys.stderr)
        return 1
    if measure_failures:
        print(f"native-screens: {len(measure_failures)} measured checks failed (see MEASURE FAILED lines)", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
