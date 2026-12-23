"""The Knurl look's mutation checks (2026-12-23, docs/reports/knurl-look.md): which look the page wears
and that it is kept, what Knurl draws in place of a part, where it puts what both looks have, and what
it docks. Revert each part alone, run its tests, expect a failure, restore. Prints KILLED (a test
failed) or SURVIVED (every test still passed).

  python mutate-knurl-look.py --repo=PATH            run every entry in a copy of the repository
  python mutate-knurl-look.py --repo=PATH L1 D3      run the entries whose names start with these
  python mutate-knurl-look.py --repo=PATH --check    only check that every anchor is found once

How it looks is checked in a browser (e2e/knurlLook.spec.ts), not here. The table below is data:
nothing in it runs. It is written from table_knurl_look.txt: edit the .txt, then run
table_knurl_look.py.
"""
import os
import pathlib
import re
import subprocess
import sys

# The repository this runner sits in (tools/reverts/ -> the root). Run it in a copy instead, with
# --repo=PATH; see tools/reverts/README.md.
ROOT = pathlib.Path(__file__).resolve().parents[2] if "__file__" in globals() else pathlib.Path.cwd()
for _flag in sys.argv[1:]:
    if _flag.startswith("--repo="):
        ROOT = pathlib.Path(_flag.split("=", 1)[1])

LOOK = "src/core/look/look.ts"
SETTINGS = "src/core/validation/settings.ts"
ROWS = "src/features/settings/LookRows.tsx"
BAR = "src/components/SessionBar/barPlan.ts"
SLIDER = "src/components/DurationSelector/LengthSlider.tsx"
LENGTH = "src/components/DurationSelector/DurationSelector.tsx"
JUMPS = "src/components/ExerciseDetail/SheetJumps.tsx"
SHEET = "src/components/ExerciseDetail/ExerciseDetailSheet.tsx"
LOGGER = "src/components/SetLogger/SetLogger.tsx"
WEEKS = "src/components/Charts/Bars.tsx"
TEMPO = "src/components/TempoBar/TempoBar.tsx"
REST = "src/components/RestTimer/RestTimer.tsx"
HEADER = "src/components/Screen/Screen.tsx"
ICON = "src/components/RowIcon/RowIcon.tsx"
USEDOCK = "src/components/Dock/useDock.ts"
ACTIVE = "src/features/workout/ActiveWorkoutScreen.tsx"
TODAY = "src/features/today/WorkoutPreviewCard.tsx"

T_LOOK = "src/core/look/look.test.ts"
T_ROWS = "src/features/settings/lookRows.test.tsx"
T_BAR = "src/components/SessionBar/barPlan.test.ts"
T_LENGTH = "src/components/DurationSelector/DurationSelector.test.tsx"
T_JUMPS = "src/components/ExerciseDetail/SheetJumps.test.tsx"
T_WHEELS = "src/components/SetLogger/SetLogger.wheels.test.tsx"
T_WEEKS = "src/components/Charts/Bars.test.tsx"
T_TEMPO = "src/components/TempoBar/TempoBar.test.tsx"
T_REST = "src/components/RestTimer/RestTimer.test.tsx"
T_HEADER = "src/components/Screen/Screen.test.tsx"
T_ICON = "src/components/RowIcon/RowIcon.test.tsx"
T_DOCK = "src/components/Dock/Dock.test.tsx"
T_LAYOUT = "src/app/knurlLayout.screens.test.tsx"
T_BOTH = "src/app/bothLooks.screens.test.tsx"

# (name, file, old, new, tests, nth): old and new may be a list of (old, new) pairs.
MUTATIONS = [
    # Which look the page wears, and that it is kept.
    ("L1 the app opens in Knurl until the lifter chooses", LOOK,
     "export const DEFAULT_LOOK: Look = 'knurl';", "export const DEFAULT_LOOK: Look = 'classic';",
     [T_LOOK, T_ROWS], None),
    ("L2 ... in orange", LOOK,
     "export const DEFAULT_ACCENT: Accent = 'orange';", "export const DEFAULT_ACCENT: Accent = 'red';",
     [T_LOOK, T_ROWS], None),
    ("L3 Classic wears no accent", LOOK,
     "  const wanted = look === 'knurl' ? accent : undefined;", "  const wanted = accent;", [T_LOOK], None),
    ("L4 the phone's status bar follows the look", LOOK,
     "  document.querySelector('meta[name=\"theme-color\"]')?.setAttribute('content', PAGE_TOP[look]);\n",
     "", [T_LOOK], None),
    ("L5 a part laid out differently hears of the change", LOOK,
     "  for (const listener of listeners) listener();\n", "", [T_LOOK, T_ROWS], None),
    ("L6 a page nothing was put on is Classic", LOOK,
     "dataset.look === 'knurl' ? 'knurl' : 'classic';", "dataset.look === 'classic' ? 'classic' : 'knurl';",
     [T_LOOK], None),
    ("L7 the saved look is on the page before the first screen", LOOK,
     "  follow();\n  return source.subscribe(follow);", "  return source.subscribe(follow);", [T_LOOK], None),
    ("L8 ... and follows the setting", LOOK,
     "  return source.subscribe(follow);", "  return source.subscribe(() => undefined);", [T_LOOK], None),
    ("L9 a look it does not know is none, and loses nothing beside it", SETTINGS,
     "  look: z.enum(LOOKS).optional().catch(undefined),", "  look: z.enum(LOOKS).optional(),", [T_LOOK], None),
    ("L10 ... an accent too", SETTINGS,
     "  accent: z.enum(ACCENTS).optional().catch(undefined),", "  accent: z.enum(ACCENTS).optional(),",
     [T_LOOK], None),
    ("L11 ... kept on the device", SETTINGS,
     "  look: z.enum(LOOKS).optional().catch(undefined),\n", "", [T_LOOK, T_ROWS], None),
    ("L12 ... the accent too", SETTINGS,
     "  accent: z.enum(ACCENTS).optional().catch(undefined),\n", "", [T_LOOK, T_ROWS], None),
    ("L13 the accent is offered in Knurl alone", ROWS,
     "      {look === 'knurl' ? (\n", "      {look ? (\n", [T_ROWS], None),

    # The session's bar.
    ("B1 a plate is as wide as its part's time, setting up among it", BAR,
     "    return work + rest + setup;", "    return work;", [T_BAR], None),
    ("B2 ... and the bar full, the warm-up with it", BAR,
     "  const all = warmupSeconds + seconds.reduce((sum, part) => sum + part, 0);",
     "  const all = seconds.reduce((sum, part) => sum + part, 0);", [T_BAR], None),
    ("B3 the part under way is lit, not the one that leads", BAR,
     "          : block.id === underWay.currentId\n", "          : index === 0\n", [T_BAR], None),
    ("B4 a part done is steel", BAR,
     "        ? underWay.isDone(block)\n          ? 'steel'", "        ? underWay.isDone(block)\n          ? 'todo'",
     [T_BAR], None),
    ("B5 the minutes under it keep clear of the last", BAR,
     "at < total * 0.83 && at < total - step * 0.95;", "at < total;", [T_BAR], None),

    # The length: the slider over the select.
    ("S1 the length changes once, as the finger lifts, never while it drags", SLIDER,
     "    start.dragged = true;\n    setHeld(nearest(event.clientX));\n",
     "    start.dragged = true;\n    setHeld(nearest(event.clientX));\n    onPick(DURATION_CHOICES[nearest(event.clientX)]!);\n",
     [T_LENGTH], None),
    ("S2 a swipe that scrolls the page changes nothing", SLIDER,
     "        onPointerCancel={cancel}\n", "        onPointerCancel={up}\n", [T_LENGTH], None),
    ("S3 the length already chosen is not chosen again", SLIDER,
     "    if (picked === undefined || index === chosen) {", "    if (picked === undefined) {", [T_LENGTH], None),
    ("S4 a second finger or another button does nothing", SLIDER,
     "    if (!event.isPrimary || event.button !== 0) return;\n", "", [T_LENGTH], None),
    ("S5 the puck waits for the rebuilt session", SLIDER,
     "    void Promise.resolve(onPick(picked)).then(settle, settle);",
     "    void onPick(picked);\n    settle();", [T_LENGTH], None),
    ("S6 the select stays for a keyboard and a screen reader", LENGTH,
     "        {select}\n      </LengthSlider>", "      </LengthSlider>", [T_LENGTH, T_BOTH], None),

    # The wheels.
    ("W1 a wheel shows the number each arrow brings", LOGGER,
     "      above: above === current ? '' : String(above),", "      above: String(current),", [T_WHEELS], None),
    ("W2 ... and nothing past the last one", LOGGER,
     "      below: below === current ? '' : String(below),", "      below: String(below),", [T_WHEELS], None),
    ("W3 ... by the weights the place has", LOGGER,
     "    roundWeight(nudge(values.weight ?? target.weight ?? 0, direction, available, weightStep));",
     "    roundWeight((values.weight ?? target.weight ?? 0) + direction * weightStep);", [T_WHEELS], None),
    ("W4 ... out of the way of a number being typed", LOGGER,
     "        {knurl && typing !== field ? (\n          <span className={styles.neighbour} aria-hidden=\"true\">\n            {extra.wheel?.above}",
     "        {knurl ? (\n          <span className={styles.neighbour} aria-hidden=\"true\">\n            {extra.wheel?.above}",
     [T_WHEELS], None),
    ("W5 ... and Classic has none", LOGGER,
     "      {knurl ? <i className={styles.drum} aria-hidden=\"true\" /> : null}",
     "      <i className={styles.drum} aria-hidden=\"true\" />", [T_WHEELS], None),

    # The exercise's sheet.
    ("J1 a jump goes to its part", JUMPS,
     "    body.scrollTop += top - body.getBoundingClientRect().top - 8;\n", "", [T_JUMPS], None),
    ("J2 the bar marks the part in view", JUMPS,
     "      if (current?.dataset.sheetPart) setHere(current.dataset.sheetPart);\n", "", [T_JUMPS], None),
    ("J3 ... the last one at the end, however short", JUMPS,
     "      const current = atEnd\n", "      const current = atEnd && all.length === 0\n", [T_JUMPS], None),
    ("J4 every part is on the sheet", SHEET,
     "                  {setsAndOrder}\n                  {max}\n", "                  {setsAndOrder}\n",
     [T_BOTH, T_LAYOUT], None),
    ("J5 ... swaps before how to", SHEET,
     "      ...(swaps ? [{ id: 'swaps', label: 'Swaps', content: swaps }] : []),\n", "", [T_LAYOUT, T_BOTH], None),

    # Small parts.
    ("P1 this week says none before its first session", WEEKS,
     "              ) : index === weeks.length - 1 ? (\n                <span className={styles.plateNone}>0</span>\n              ) : null}",
     "              ) : null}", [T_WEEKS], None),
    ("P2 the phases that wait are as dim as they were in Classic", TEMPO,
     "{ classic: 0.45, knurl: 0.62 }", "{ classic: 0.62, knurl: 0.62 }", [T_TEMPO], None),
    ("P3 ... and readable on steel", TEMPO,
     "{ classic: 0.45, knurl: 0.62 }", "{ classic: 0.45, knurl: 0.45 }", [T_TEMPO], None),
    ("P4 the way on is in the middle of the rest's buttons in Knurl alone", REST,
     [("          {knurl ? skip : longer}\n", "          {skip}\n"), ("          {knurl ? longer : skip}\n", "          {longer}\n")],
     "", [T_REST], None),
    ("P5 a sentence stands under the title in Knurl", HEADER,
     "useLook() === 'knurl' && intro !== undefined && intro.length > BESIDE_TITLE;", "false;", [T_HEADER], None),
    ("P6 ... and beside it in Classic", HEADER,
     "useLook() === 'knurl' && intro !== undefined && intro.length > BESIDE_TITLE;",
     "intro !== undefined && intro.length > BESIDE_TITLE;", [T_HEADER], None),
    ("P7 a row's sign is Knurl's alone", ICON,
     "  if (!knurl || name === undefined || !known(name)) return null;",
     "  if (name === undefined || !known(name)) return null;", [T_ICON], None),

    # Where things stand, and what is docked.
    ("D1 the page leaves room for what is docked", USEDOCK,
     "  document.documentElement.style.setProperty('--k-docked', `${height}px`);\n", "", [T_DOCK], None),
    ("D2 ... only while it stands there", USEDOCK,
     "    if (getComputedStyle(dock).position === 'sticky') height += dock.offsetHeight;",
     "    height += dock.offsetHeight;", [T_DOCK], None),
    ("D3 ... all of it together", USEDOCK,
     "height += dock.offsetHeight;", "height = dock.offsetHeight;", [T_DOCK], None),
    ("D4 ... and none once it is gone", USEDOCK,
     "      watch?.disconnect();\n      leaveRoom();\n", "      watch?.disconnect();\n", [T_DOCK], None),
    ("D5 ... nor in Classic", REST, "  useDock(timer, knurl);", "  useDock(timer);", [T_DOCK], None),
    ("D6 a reserve check stays in the page", ACTIVE,
     "docked={setLogger !== null && !checking && !elsewhere}", "docked={setLogger !== null && !elsewhere}",
     [T_LAYOUT], None),
    ("D7 one of a pair's sets is docked at a time, the one being corrected", ACTIVE,
     "docked={setLogger !== null && !checking && !elsewhere}", "docked={setLogger !== null && !checking}",
     [T_LAYOUT], None),
    ("D8 ... which says whose it is", ACTIVE,
     "          exerciseName={nameInPair}\n          noLoad", "          noLoad", [T_LAYOUT], None),
    ("D9 the set in front is docked", ACTIVE,
     "docked={setLogger !== null && !checking && !elsewhere}", "docked={false}", [T_LAYOUT], None),
    ("D10 what a new length changed stands under the length", TODAY,
     "          {endByToggle}\n          {changed}\n        </section>", "          {endByToggle}\n        </section>",
     [T_LAYOUT, T_BOTH], None),
]


def apply(original, old, new, nth):
    pairs = old if isinstance(old, list) else [(old, new)]
    mutated = original
    for part_old, part_new in pairs:
        count = mutated.count(part_old)
        if (nth is None and count != 1) or (nth is not None and count <= nth):
            return None, f"ANCHOR x{count}"
        at = -1
        for _ in range((nth or 0) + 1):
            at = mutated.index(part_old, at + 1)
        mutated = mutated[:at] + part_new + mutated[at + len(part_old):]
    return mutated, None


args = [arg for arg in sys.argv[1:] if not arg.startswith("--")]
check = "--check" in sys.argv
utc = "--utc" in sys.argv
results = []
for name, rel, old, new, tests, nth in MUTATIONS:
    if args and not any(name.startswith(prefix) for prefix in args):
        continue
    path = ROOT / rel
    original = path.read_bytes().decode("utf-8")
    mutated, bad = apply(original, old, new, nth)
    if bad:
        results.append((name, bad, ""))
        print(f"{bad:9} {name}", flush=True)
        continue
    if check:
        continue
    try:
        path.write_bytes(mutated.encode("utf-8"))
        env = dict(os.environ, TZ="UTC") if utc else None
        run = subprocess.run(
            "npx vitest run " + " ".join(tests),
            shell=True, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace",
            env=env,
        )
        out = run.stdout + run.stderr
        summary = re.search(r"Tests\s+(.*)", out)
        line = summary.group(1).strip() if summary else "no summary (compile error?)"
        # A compile error, or a failure that is only a time-out, is no catch (as
        # mutate-install-icon.py reads it): WRONG FAILURE, to run again alone or mend.
        asserted = re.search(r"AssertionError|TestingLibraryElementError|expected .* to ", out)
        # A test file that did not load (a syntax error) is a failed file with no test failed.
        files = re.search(r"Test Files\s+(.*)", out)
        unloaded = files is not None and "failed" in files.group(1) and "failed" not in line
        wrong = (
            summary is None
            or unloaded
            or (re.search(r"Test timed out", out) is not None and not asserted)
        )
        killed = "failed" in line and not wrong
        if utc:
            # As the CI runner: the tests in UTC, then the day rules' tests in two zones.
            zones = subprocess.run(
                "node scripts/test-zones.mjs",
                shell=True, cwd=ROOT, capture_output=True, text=True, encoding="utf-8",
                errors="replace", env=env,
            )
            line = f"UTC: {line}; zones: {'failed' if zones.returncode != 0 else 'passed'}"
            zones_out = zones.stdout + zones.stderr
            zones_asserted = re.search(
                r"AssertionError|TestingLibraryElementError|expected .* to ", zones_out
            )
            if zones.returncode != 0 and not killed and not wrong:
                if zones_asserted:
                    killed = True
                else:
                    wrong = True
        verdict = "WRONG FAILURE" if wrong else "KILLED" if killed else "SURVIVED"
        results.append((name, verdict, line))
    finally:
        path.write_bytes(original.encode("utf-8"))
    print(f"{results[-1][1]:9} {name}: {results[-1][2]}", flush=True)

if check:
    print(f"anchors checked: {len(MUTATIONS)} entries, {len(results)} not found")
    sys.exit(0)
print("\n==== summary")
for name, verdict, line in results:
    print(f"{verdict:9} {name}  [{line}]")
survived = [r for r in results if r[1] != "KILLED"]
print(f"\n{len(results) - len(survived)} killed, {len(survived)} not killed")
