"""The stand-in sets' mutation checks (2026-12-22, docs/reports/stand-in-sets.md): what comes in for a
lift stopped part done has the sets that lift had left and no more, and the week's sets on the two are
counted once, on the plan's line and on a saved copy. Revert each part alone, run its tests, expect a
failure, restore. Prints KILLED (a test failed) or SURVIVED (every test still passed).

  python mutate-stand-in-sets.py --repo=PATH            run every entry in a copy of the repository
  python mutate-stand-in-sets.py --repo=PATH S1 L3      run the entries whose names start with these
  python mutate-stand-in-sets.py --repo=PATH --check    only check that every anchor is found once

The table below is data: nothing in it runs. It is written from table_stand_in_sets.txt: edit the
.txt, then run table_stand_in_sets.py.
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

GEN = "src/engine/workoutGenerator/generate.ts"
TYPES = "src/engine/workout/types.ts"
WSCHEMA = "src/engine/workout/workoutSchema.ts"

T_STAND = "src/engine/recalibration/standInSets.test.ts"
T_SETS = "src/engine/recalibration/weeksSets.test.ts"
T_STORE = "src/core/state/standInSets.store.test.ts"
T_CARRY = "src/engine/workoutGenerator/carry.test.ts"

# (name, file, old, new, tests, nth): old and new may be a list of (old, new) pairs.
MUTATIONS = [
    # What comes in for a lift stopped part done carries on the sets it had left (`leftBySlot`).
    ("S1 what comes in takes none of the week's sets past what the lift before it had left", GEN,
     "        workingCount(entry) < (leftBySlot.get(entry.slot ?? -1) ?? Infinity) &&\n", "",
     [T_STAND, T_SETS, T_STORE], None),
    ("S1b ... at the most, that many", GEN,
     "        workingCount(entry) < (leftBySlot.get(entry.slot ?? -1) ?? Infinity) &&",
     "        workingCount(entry) <= (leftBySlot.get(entry.slot ?? -1) ?? Infinity) &&", [T_STAND], None),
    ("S2 ... a set moved to it for the Physique Goal among them", GEN,
     "      Math.min(...kept.map((entry) => owedBy(entry) + (entry.stopped?.moved ?? 0))),",
     "      Math.min(...kept.map(owedBy)),", [T_STAND], None),
    ("S3 ... the least any lift stopped in its place had", GEN,
     "      Math.min(...kept.map((entry) => owedBy(entry) + (entry.stopped?.moved ?? 0))),",
     "      Math.max(...kept.map((entry) => owedBy(entry) + (entry.stopped?.moved ?? 0))),", [T_STAND], None),
    ("S4 ... and a lift with none stopped before it takes them as it did", GEN,
     "(leftBySlot.get(entry.slot ?? -1) ?? Infinity)", "(leftBySlot.get(entry.slot ?? -1) ?? 0)",
     [T_STAND, T_CARRY], None),

    ("S5 a set taken back after the stop is left again, for what comes in", GEN,
     "      owed: entry.stopped.owed + owed,", "      owed: entry.stopped.owed,", [T_STAND, T_STORE], None),
    ("S6 ... one moved for the Physique Goal, gone home with it, counted as such", GEN,
     "    const home = (entry.stopped.moved ?? 0) + moved;", "    const home = entry.stopped.moved ?? 0;",
     [T_STAND], None),
    ("S7 ... and no count of none", GEN,
     "      ...(home > 0 ? { moved: home } : {}),", "      moved: home,", [T_STAND], None),

    # The moved sets that went home with the stop, counted on it.
    ("M1 a stop counts the moved sets that went home with it", GEN,
     "      ...(moved > 0 ? { moved } : {}),\n", "", [T_STAND], None),
    ("M2 ... and none where none went", GEN,
     "      ...(moved > 0 ? { moved } : {}),", "      moved,", [T_STAND], None),
    ("M3 ... kept in storage, one it cannot read dropped alone", WSCHEMA,
     "      moved: z.number().int().min(1).optional().catch(undefined),",
     "      moved: z.number().int().min(1).optional(),", [T_STAND], None),
    ("M4 ... a count of none", WSCHEMA,
     "      moved: z.number().int().min(1).optional().catch(undefined),",
     "      moved: z.number().int().optional().catch(undefined),", [T_STAND], None),
    ("M5 ... or half a set", WSCHEMA,
     "      moved: z.number().int().min(1).optional().catch(undefined),",
     "      moved: z.number().min(1).optional().catch(undefined),", [T_STAND], None),
    ("M6 ... or no number at all", WSCHEMA,
     "      moved: z.number().int().min(1).optional().catch(undefined),\n", "", [T_STAND], None),

    # The week's sets among a slot's (`weeksSetsOver`).
    ("C1 a slot's own sets are its lift's, less those the week gave", TYPES,
     "  const own = had(first) - (first.carried ?? 0);", "  const own = had(first);", [T_STAND], None),
    ("C2 ... done and left alike", TYPES,
     "roundsOf(entry) + (entry.stopped?.owed ?? 0);", "roundsOf(entry);", [T_STAND], None),
    ("C3 ... the lift given the most of them, whatever the lifter added since", TYPES,
     "sort((a, b) => given(b) - given(a) || had(b) - had(a));", "sort((a, b) => had(b) - had(a));",
     [T_STAND], None),
    ("C3b ... of two given as many the one that had the most to do", TYPES,
     "sort((a, b) => given(b) - given(a) || had(b) - had(a));", "sort((a, b) => given(b) - given(a));",
     [T_STAND], None),
    ("C3c ... wherever the list has it", TYPES,
     "  const [first] = [...stopped].sort((a, b) => given(b) - given(a) || had(b) - had(a));",
     "  const [first] = stopped;", [T_STAND], None),
    ("C4 the week's are those over them", TYPES,
     "  return Math.max(0, Math.min(given(first), sets - own));", "  return given(first);", [T_STAND], None),
    ("C5 ... never more than its lift was given", TYPES,
     "  return Math.max(0, Math.min(given(first), sets - own));", "  return Math.max(0, sets - own);",
     [T_STAND], None),
    ("C6 ... a moved set given again among them", TYPES,
     "    (entry.carried ?? 0) + Math.min(entry.stopped?.moved ?? 0, marked(entry));",
     "    entry.carried ?? 0;", [T_STAND], None),
    ("C6b ... only as many as what came in is marked with", TYPES,
     "Math.min(entry.stopped?.moved ?? 0, marked(entry));", "(entry.stopped?.moved ?? 0);", [T_STAND], None),
    ("C6c ... or a second lift that stopped in its turn", TYPES,
     "    Math.max(again, ...stopped.map((entry) => (entry === first ? 0 : (entry.carried ?? 0))));",
     "    Math.max(again, first === undefined ? 1 : 0);", [T_STAND], None),
    ("C6d ... never the lift's own marks", TYPES,
     "(entry === first ? 0 : (entry.carried ?? 0))", "(first === undefined ? 0 : (entry.carried ?? 0))",
     [T_STAND], None),
    ("C7 ... nor fewer than none", TYPES,
     "  return Math.max(0, Math.min(given(first), sets - own));", "  return Math.min(given(first), sets - own);",
     [T_STAND], None),

    # A saved copy's marks.
    ("K1 a copy marks as many as it holds over the slot's own", TYPES,
     "  const carried = weeksSetsOver(before, roundsOf(entry), entry.carried ?? 0);", "  const carried = 0;",
     [T_STAND, T_SETS], None),
    ("K1b ... a moved set given again among them", TYPES,
     "weeksSetsOver(before, roundsOf(entry), entry.carried ?? 0);", "weeksSetsOver(before, roundsOf(entry), 0);",
     [T_STAND], None),
    ("K2 ... on a lift that came in with marks of its own too", TYPES,
     "  if (carried <= (entry.carried ?? 0)) return entry;",
     "  if (carried <= 0 || (entry.carried ?? 0) > 0) return entry;", [T_STAND], None),
    ("K3 ... never fewer than those", TYPES,
     "  if (carried <= (entry.carried ?? 0)) return entry;", "  if (carried <= 0) return entry;",
     [T_STAND], None),
    ("K4 ... for the muscles of both lifts", TYPES,
     "[entry, ...before].flatMap((one) => one.carriedFor ?? [])",
     "before.flatMap((one) => one.carriedFor ?? [])", [T_STAND], None),

    # The plan's line, "This week is short of ...".
    ("L1 the plan's line reads a lift stopped and what came in for it as one", GEN,
     "  if (muscles.length === 0) return marked;\n  if (place.every(isStopped)) {",
     "  if (muscles.length >= 0) return marked;\n  if (place.every(isStopped)) {", [T_STAND], None),
    ("L2 ... and by the marks where nothing came in", GEN,
     "  if (place.every(isStopped)) {\n    return [{ sets: Math.max(",
     "  if (place.length === 0) {\n    return [{ sets: Math.max(", [T_STAND], None),
    ("L2b ... the same sets marked on two of them said once", GEN,
     "sets: Math.max(...marked.map((one) => one.sets)), muscles }];",
     "sets: marked.reduce((sum, one) => sum + one.sets, 0), muscles }];", [T_STAND], None),
    ("L3 ... by the sets for the muscles they are for", GEN,
     "    requireExercise(entry.exerciseId).primaryMuscles.some((muscle) => muscles.includes(muscle)),\n  );\n  const again",
     "    requireExercise(entry.exerciseId).primaryMuscles.length > 0,\n  );\n  const again", [T_STAND], None),
    ("L3b ... a moved set given again among them", GEN,
     "    works.reduce((sum, entry) => sum + roundsOf(entry), 0),\n    again,",
     "    works.reduce((sum, entry) => sum + roundsOf(entry), 0),\n    0,", [T_STAND], None),
    ("L4 ... those marked again counted once", GEN,
     "  return [...live, { sets: over - again, muscles }];", "  return [...live, { sets: over, muscles }];",
     [T_STAND], None),
    ("L5 ... but for another muscle's", GEN,
     "(works.includes(one.entry) ? one.sets : 0)", "one.sets", [T_STAND], None),
    ("L6 ... which the line says too", GEN,
     "  return [...live, { sets: over - again, muscles }];",
     "  return [{ sets: over - again, muscles }];", [T_STAND], None),
    ("L7 ... a place read by its slot", GEN,
     "    const at = entry.slot ?? entry.id;", "    const at = entry.id;", [T_STAND], None),
    ("L8 ... and one with none left not named", GEN,
     ".flatMap(weeksSetsAt).filter((one) => one.sets > 0);", ".flatMap(weeksSetsAt);", [T_STAND], None),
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
