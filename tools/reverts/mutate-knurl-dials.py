"""Knurl's number wheels under a finger (2026-12-26, docs/reports/knurl-dials.md): the numbers on a wheel
and how it runs, what a finger does to it and what it leaves to the page, what is logged, and the tap that
follows. Revert each part alone, run its tests, expect a failure, restore. Prints KILLED (a test failed) or
SURVIVED (every test still passed).

  python mutate-knurl-dials.py --repo=PATH            run every entry in a copy of the repository
  python mutate-knurl-dials.py --repo=PATH A1 B3      run the entries whose names start with these
  python mutate-knurl-dials.py --repo=PATH --check    only check that every anchor is found once
  python mutate-knurl-dials.py --repo=PATH --bail     stop each entry at its first failed test

The E entries are what only a browser knows: each builds the copy and runs its test on one phone's screen, so
one run at a time, with nothing else on port 4173. A test that fails is run again, and only one that fails
twice is a catch: the first page of a new build can be slow to come. The table below is data: nothing in it runs.
It is written from table_knurl_dials.txt: edit the .txt, then run table_knurl_dials.py. How the wheels look
is in mutate-knurl-look.py.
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

SPIN = "src/components/SetLogger/spin.ts"
TURN = "src/components/SetLogger/turnable.ts"
WHEEL = "src/components/SetLogger/Wheel.tsx"
LOGGER = "src/components/SetLogger/SetLogger.tsx"
CSS = "src/components/SetLogger/SetLogger.module.css"
SLIDER = "src/components/DurationSelector/LengthSlider.tsx"

T_SPIN = "src/components/SetLogger/spin.test.ts"
T_TURN = "src/components/SetLogger/SetLogger.turn.test.tsx"
T_LOGGER = "src/components/SetLogger/SetLogger.test.tsx"
T_LOADING = "src/components/SetLogger/SetLogger.loading.test.tsx"
T_LENGTH = "src/components/DurationSelector/DurationSelector.test.tsx"
T_PAGE = 'e2e/knurlDials.spec.ts -g "leave the page to a finger"'
T_PLACE = 'e2e/knurlDials.spec.ts -g "begin to turn just where they stood"'
T_NEXT = 'e2e/knurlDials.spec.ts -g "the very next tap counts"'
T_ALONG = 'e2e/knurlLook.spec.ts -g "after a drag along the length"'

# (name, file, old, new, tests, nth): old and new may be a list of (old, new) pairs.
MUTATIONS = [
    # The numbers on a wheel, and how it runs once it is let go (spin.ts).
    ("A1 a wheel ends where its arrows do", SPIN,
     "      if (to === from) break;\n", "", [T_SPIN], None),
    ("A2 ... either way", SPIN,
     "    const side = place < 0 ? under : over;", "    const side = over;", [T_SPIN], None),
    ("A3 a finger that has stopped has no speed", SPIN,
     "    if (after - sample.time > STOPPED_MS || lifted - sample.time > HORIZON_MS) break;",
     "    if (lifted - sample.time > HORIZON_MS) break;", [T_SPIN], None),
    ("A4 ... and one that has not is as fast as it was last", SPIN,
     "    if (after - sample.time > STOPPED_MS || lifted - sample.time > HORIZON_MS) break;",
     "    if (after - sample.time > STOPPED_MS) break;", [T_SPIN], None),
    ("A5 a single move has none", SPIN,
     "  const speed = across > 0 ? along / across : 0;", "  const speed = along / across;", [T_SPIN], None),
    ("A6 no flick counts for more than the wheel takes", SPIN,
     "  return Math.max(-FASTEST, Math.min(FASTEST, speed));", "  return speed;", [T_SPIN], None),
    ("A7 a slow finger has put the wheel where it wants it", SPIN,
     "  const fast = Math.abs(speed) < SLOWEST ? 0 : Math.abs(speed);", "  const fast = Math.abs(speed);",
     [T_SPIN], None),
    ("A8 ... at the number nearest the window", SPIN,
     "  const wanted = Math.round(from + way * free);", "  const wanted = Math.floor(from + way * free);",
     [T_SPIN], None),
    ("A9 a flick ends on a number", SPIN,
     "  const fitted = meet(0, 20, left, (time) => glided(fast, Math.max(time, 1e-6), Infinity));",
     "  const fitted = long;", [T_SPIN], None),
    ("A10 a wheel stops, it does not creep", SPIN,
     "const RUB = 0.00003;", "const RUB = 0.000003;", [T_SPIN], None),
    ("A11 a run with next to nothing left is drawn into the window", SPIN,
     "  if (free === 0 || left < free / 2) return settle(from, to, way * fast);",
     "  if (free === 0) return settle(from, to, way * fast);", [T_SPIN], None),
    ("A12 ... from the speed it has", SPIN,
     "  const pull = left / SETTLE_MS - speed;", "  const pull = left / SETTLE_MS;", [T_SPIN], None),
    ("A13 no run goes on past the wheel's end", SPIN,
     "  const to = reach(wanted);", "  const to = wanted;", [T_SPIN, T_TURN], None),
    ("A14 ... but for a nudge", SPIN,
     "    const nudge = bounces ? BOUNCE : 0;", "    const nudge = 0;", [T_SPIN, T_TURN], None),
    ("A15 ... which a lifter may not want", SPIN,
     "    const nudge = bounces ? BOUNCE : 0;", "    const nudge = BOUNCE;", [T_SPIN], None),
    ("A16 a wheel pulled past its end comes back, and does not jump there", SPIN,
     "    if (left <= 0 || free === 0) return settle(from, to);", "    if (free === 0) return settle(from, to);",
     [T_SPIN], None),
    ("A17 ... from either", SPIN,
     "    if (left <= 0 || free === 0) return settle(from, to);", "    if (left <= 0) return settle(from, to);",
     [T_SPIN], None),
    ("A18 ... and never gives as much as half a number", SPIN,
     "  return Math.sign(past) * ((pull * GIVE) / (pull + GIVE));", "  return Math.sign(past) * pull;",
     [T_SPIN], None),

    # A wheel under a finger (turnable.ts).
    ("B1 a finger may be tapping, for its first pixels", TURN,
     "      if (finger.far < SLOP_PX || !dial().turns) return;", "      if (!dial().turns) return;", [T_TURN], None),
    ("B2 ... which the wheel does not jump after", TURN,
     "      finger.y += Math.sign(gone) * SLOP_PX;\n", "", [T_TURN], None),
    ("B3 a wheel turns for no finger while the app plans", TURN,
     "      if (finger.far < SLOP_PX || !dial().turns) return;", "      if (finger.far < SLOP_PX) return;",
     [T_TURN], None),
    ("B4 ... nor keeps one from the page", TURN,
     "    if (!dial().turns || box.dataset.passing) return;", "    if (box.dataset.passing) return;",
     [T_TURN], None),
    ("B5 a page that still moves has the finger", TURN,
     "    if (!dial().turns || box.dataset.passing) return;", "    if (!dial().turns) return;", [T_TURN], None),
    ("B6 ... until it has stood still a moment", TURN,
     "    window.clearTimeout(passing);\n    passing = window.setTimeout(", "    passing = window.setTimeout(",
     [T_TURN], None),
    ("B7 a second finger turns nothing", TURN,
     "    if (event.button !== 0 || (finger && !event.isPrimary)) return;", "    if (event.button !== 0) return;",
     [T_TURN], None),
    ("B8 ... a first one always does, whatever was missed", TURN,
     "    if (event.button !== 0 || (finger && !event.isPrimary)) return;",
     "    if (event.button !== 0 || finger) return;", [T_TURN], None),
    ("B9 ... and a mouse's other button does not", TURN,
     "    if (event.button !== 0 || (finger && !event.isPrimary)) return;",
     "    if (finger && !event.isPrimary) return;", [T_TURN], None),
    ("B10 a finger stops a wheel that runs", TURN,
     "    still();\n    const home", "    const home", [T_TURN], None),
    ("B11 ... and has it from there", TURN,
     "    const turns = run !== null || finger?.turns === true;", "    const turns = finger?.turns === true;",
     [T_TURN], None),
    ("B12 ... as it has one that was never let go", TURN,
     "    const turns = run !== null || finger?.turns === true;", "    const turns = run !== null;", [T_TURN], None),
    ("B13 the tap that stops a wheel presses nothing", TURN,
     "    const caught = run !== null && Math.round(at) !== run.path.to;", "    const caught = false;",
     [T_TURN], None),
    ("B14 ... unless its last number is in the window", TURN,
     "    const caught = run !== null && Math.round(at) !== run.path.to;", "    const caught = run !== null;",
     [T_TURN], None),
    ("B15 a number held under a finger is told", TURN,
     "      hand.place = place;\n      linger();\n", "      hand.place = place;\n", [T_TURN], None),
    ("B16 ... and one the finger stopped", TURN,
     "    if (turns) linger();\n", "", [T_TURN], None),
    ("B17 a wheel gives at its end", TURN,
     "    at = past === 0 ? wanted : end + give(past);", "    at = past === 0 ? wanted : end;", [T_TURN], None),
    ("B18 ... and comes back as soon as the finger does", TURN,
     "      hand.y += (past - Math.sign(past)) * shape.pitch;\n", "", [T_TURN], None),
    ("B19 a swipe that comes back to where it began is one", TURN,
     "    finger.far = Math.max(finger.far, Math.abs(gone));", "    finger.far = Math.abs(gone);", [T_TURN], None),
    ("B20 a swipe presses nothing", TURN,
     "    swiped = caught || far >= SWIPE_PX;", "    swiped = caught;", [T_TURN], None),
    ("B21 ... a press that shakes a little does", TURN,
     "    swiped = caught || far >= SWIPE_PX;", "    swiped = true;", [T_TURN], None),
    ("B22 ... and flicks nothing", TURN,
     "far < SWIPE_PX ? 0 : speedOf(trail, event.timeStamp)", "speedOf(trail, event.timeStamp)", [T_TURN], None),
    ("B23 a swipe that made no click takes no later one", TURN,
     "    swiped = false;\n    if (!dial()", "    if (!dial()", [T_TURN], None),
    ("B24 a press of the keyboard's is always one", TURN,
     "    if (!swiped || event.detail === 0) return;", "    if (!swiped) return;", [T_TURN], None),
    ("B25 what the phone takes for itself has turned nothing", TURN,
     "      event.type === 'pointercancel'\n        ? settle(at, home)\n        : letGo(", "      letGo(",
     [T_TURN], None),
    ("B26 ... and a wheel it had stopped stays there", TURN,
     "    const home = numbers?.reach(Math.round(at)) ?? 0;", "    const home = 0;", [T_TURN], None),
    ("B27 a pointer is followed off the wheel", TURN,
     "    const heed = hand ? window.addEventListener : window.removeEventListener;",
     "    const heed = (hand ? box.addEventListener : box.removeEventListener).bind(box);", [T_TURN], None),
    ("B28 every move of a fast screen is read", TURN,
     "    const moves = event.getCoalescedEvents?.() ?? [];", "    const moves: PointerEvent[] = [];", [T_TURN], None),
    ("B29 a swipe of the wheel's is not the page's", TURN,
     "  box.addEventListener('touchmove', claim, { passive: false });\n", "", [T_TURN], None),
    ("B30 ... two fingers are", TURN,
     "finger && event.touches.length === 1 && event.cancelable", "finger && event.cancelable", [T_TURN], None),
    ("B31 ... and one that the wheel does not have", TURN,
     "finger && event.touches.length === 1 && event.cancelable",
     "event.touches.length === 1 && event.cancelable", [T_TURN], None),
    ("B32 there is always a number in the window", TURN,
     "      const near = place === middle;", "      const near = far < 0.5;", [T_TURN], None),
    ("B33 a number is told once", TURN,
     "    if (number === undefined || number === said) return false;", "    if (number === undefined) return false;",
     [T_TURN], None),
    ("B34 the strip goes when there is nothing to tell", TURN,
     "    if (!news) bare();\n", "", [T_TURN], None),
    ("B35 ... and once the logger has drawn the number", TURN,
     "      if (!finger?.turns && !run) bare();\n      else if (value", "      if (value", [T_TURN], None),
    ("B36 a wheel that was stopped turns no more for that finger", TURN,
     "    still();\n    grasp(null);\n    at = place;", "    still();\n    at = place;", [T_TURN], None),
    ("B37 a number that another hand has set is the one shown", TURN,
     "      else if (value !== said) {\n        // Another hand has set it: a hold that ran out, or a number typed.\n        still();\n        grasp(null);\n        bare();\n      } else if (!turns)",
     "      else if (!turns)", [T_TURN], None),
    ("B38 a wheel stops as the app begins to plan", TURN,
     " else if (!turns) rest(numbers.reach(Math.round(at)));", "", [T_TURN], None),
    ("B39 the steel stays where it was turned to", TURN,
     "    steel += at;\n", "", [T_TURN], None),
    ("B40 a wheel that is gone says nothing", TURN,
     "    leave: () => {\n      still();\n", "    leave: () => {\n", [T_TURN], None),
    ("B41 ... and follows no finger", TURN,
     "      still();\n      grasp(null);\n      window.clearTimeout(passing);",
     "      still();\n      window.clearTimeout(passing);", [T_TURN], None),
    ("B42 no nudge for who wants less motion", TURN,
     "    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;",
     "    const calm = false;", [T_TURN], None),

    # What is logged, and which dials turn (SetLogger.tsx, Wheel.tsx).
    ("C1 Log takes the number in the window", LOGGER,
     "    if (disabled || cooling) return;\n    stopWheels();\n", "    if (disabled || cooling) return;\n",
     [T_TURN], None),
    ("C2 ... and is never a skip that it did not say", LOGGER,
     "    if (skips(typedNow.reps, typedAll) !== skipping) return;\n", "", [T_TURN], None),
    ("C3 Keep logs no number that the finger has left", LOGGER,
     "    if (stopWheels()) return;\n", "", [T_TURN], None),
    ("C4 an arrow goes on from the number in the window", LOGGER,
     "    wheels.current.get(field)?.stop();\n", "", [T_TURN], None),
    ("C5 two wheels at once both keep their number", LOGGER,
     "    const next = { ...latest.current.values, ...change };", "    const next = { ...values, ...change };",
     [T_TURN], None),
    ("C6 ... and Log reads them both", LOGGER,
     "    latest.current.values = next;\n    setAsking(null);\n", "    setAsking(null);\n", [T_TURN], None),
    ("C7 ... the reps in all as well", LOGGER,
     "    latest.current.total = next;\n", "", [T_TURN], None),
    ("C8 ... and the seconds of a hold that ran out", LOGGER,
     "    latest.current.values = next;\n    setValues(next);\n  }, [fillNonce, fillReps]);",
     "    setValues(next);\n  }, [fillNonce, fillReps]);", [T_TURN, T_LOGGER], None),
    ("C9 a wheel goes where its arrows go", LOGGER,
     "            next={step[field]}", "            next={(from, by) => (from ?? 0) + by}", [T_TURN], None),
    ("C10 ... but not while its number is typed", LOGGER,
     "            turns={!disabled && typing !== field}", "            turns={!disabled}", [T_TURN], None),
    ("C11 ... nor while the app plans", LOGGER,
     "            turns={!disabled && typing !== field}", "            turns={typing !== field}", [T_TURN], None),
    ("C12 a weight that was turned was touched", LOGGER,
     "    if (field === 'weight') setTouchedWeight(true);\n    if (field !== 'total')",
     "    if (field !== 'total')", [T_TURN, T_LOADING], None),
    ("C13 Classic has no wheel", LOGGER,
     "        {knurl ? (\n          <Wheel", "        {field ? (\n          <Wheel", [T_TURN], None),
    ("C14 ... nor its marks", LOGGER,
     "              data-wheel={knurl ? 'number' : undefined}", "              data-wheel=\"number\"",
     [T_TURN], None),
    ("C15 the page is told which dials turn", WHEEL,
     "data-turns={turns || undefined}", "data-turns", [T_TURN], None),
    ("C16 the strip is for the eye alone", WHEEL,
     "data-wheel=\"reel\" aria-hidden=\"true\"", "data-wheel=\"reel\"", [T_TURN], None),

    # The tap after a drag along the length (LengthSlider.tsx).
    ("D1 a drag along the length flings no page", SLIDER,
     "    along?.addEventListener('touchmove', claim, { passive: false });\n", "", [T_LENGTH], None),
    ("D2 ... one up or down still scrolls it", SLIDER,
     "      if (Math.abs(finger.clientX - start.x) > Math.abs(finger.clientY - start.y))\n        event.preventDefault();",
     "      event.preventDefault();", [T_LENGTH], None),
    ("D3 ... as does what may be a tap", SLIDER,
     "!start?.dragged || !finger", "!start || !finger", [T_LENGTH], None),
    ("D4 ... and two fingers zoom it", SLIDER,
     " || event.touches.length > 1", "", [T_LENGTH], None),

    # What only a browser knows, on a phone's screen.
    ("E1 the browser is told beforehand that a wheel takes a swipe", CSS,
     "    touch-action: pinch-zoom;\n", "", [T_PAGE], None),
    ("E2 ... but not from a page that still moves", CSS,
     "  .wheel[data-turns]:not([data-passing]) ", "  .wheel[data-turns] ", [T_PAGE], None),
    ("E3 the numbers at rest are gone while a wheel turns", CSS,
     "  .wheel[data-turning] :is(.number, .neighbour) {\n    visibility: hidden;\n  }\n", "", [T_PLACE], None),
    ("E4 ... and the strip while it does not", CSS,
     "    z-index: 1;\n    display: none;\n    overflow: hidden;", "    z-index: 1;\n    overflow: hidden;",
     [T_PLACE], None),
    ("E5 the numbers that roll are drawn as those at rest", CSS,
     "  .neighbour,\n  .reel > * {", "  .neighbour {", [T_PLACE], None),
    ("E6 ... the one in the window too", CSS,
     "  .dial[data-tone='warn'] .number,\n  .reel > [data-near='true'] {", "  .dial[data-tone='warn'] .number {",
     [T_PLACE], None),
    ("E7 ... from just where they stood", TURN,
     "    const hair = [over + beside, window, under - beside] as const;", "    const hair = [0, 0, 0] as const;",
     [T_PLACE], None),
    ("E8 the tap after a flick is not lost", TURN,
     "  box.addEventListener('touchmove', claim, { passive: false });\n", "", [T_NEXT], None),
    ("E9 ... nor the one after a drag along the length", SLIDER,
     "    along?.addEventListener('touchmove', claim, { passive: false });\n", "", [T_ALONG], None),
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
# Stop an entry at its first failed test: one is a catch, and whole weeks planned take a while.
bail = "--bail=1 " if "--bail" in sys.argv else ""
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
        browser = tests[0].startswith("e2e/")
        run = subprocess.run(
            "npx vite build --logLevel error && npx playwright test --project=android-412 --retries=1 "
            + " ".join(tests)
            if browser
            else "npx vitest run " + bail + " ".join(tests),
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
        if browser:
            counts = re.findall(r"^  (\d+ (?:failed|flaky|passed))", out, re.M)
            line = " | ".join(counts) if counts else "no summary (build error?)"
            # Nor is a page that never came.
            wrong = not counts or ("failed" in line and "Error: expect(" not in out)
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
