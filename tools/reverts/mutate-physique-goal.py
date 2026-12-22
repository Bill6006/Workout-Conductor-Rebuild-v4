"""The Physique Goal's mutation checks (2026-12-06, docs/reports/physique-goal.md): a layer over the
goals for the proportions the lifter builds toward. Revert each part alone, run its tests, expect a
failure, restore. Prints KILLED (a test failed) or SURVIVED (every test still passed).

  python mutate-physique-goal.py --repo=PATH            run every entry in a copy of the repository
  python mutate-physique-goal.py --repo=PATH G1 M3      run the entries whose names start with these
  python mutate-physique-goal.py --repo=PATH --check    only check that every anchor is found once

The table below is data: nothing in it runs. It is written from table_physique_goal.txt: edit the
.txt, then run table_physique_goal.py.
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

PHYS = "src/engine/volume/physique.ts"
VOL = "src/engine/volume/weeklyVolume.ts"
RULES = "src/engine/rules/ruleTable.ts"
GEN = "src/engine/workoutGenerator/generate.ts"
STORE = "src/core/state/appStore.ts"
PROFILE = "src/core/validation/profile.ts"
EDITOR = "src/features/profile/editors/PhysiqueEditor.tsx"
TEXT = "src/features/profile/physiqueText.ts"
SETTINGS = "src/features/settings/SettingsScreen.tsx"
MOVE = "src/engine/workoutGenerator/physiqueMove.ts"
RECAL = "src/engine/recalibration/recalibrate.ts"
WSCHEMA = "src/engine/workout/workoutSchema.ts"
CHIP = "src/components/Form/ChipSelect.tsx"
LONGER = "src/engine/planning/longerOffer.ts"
GOALSTIME = "src/engine/planning/goalsTime.ts"
STRATEGY = "src/engine/strategy/strategy.ts"
ANALYTICS = "src/engine/scoring/analytics.ts"
SESSION = "src/core/state/session.ts"

T_PHYS = "src/engine/volume/physique.test.ts"
T_PLAN = "src/engine/workoutGenerator/physiquePlan.test.ts"
T_MOVE = "src/engine/workoutGenerator/physiqueMove.test.ts"
T_GUARD = "src/engine/workoutGenerator/physiqueGuards.test.ts"
T_STORE = "src/core/state/physiqueSave.store.test.ts"
T_EDITOR = "src/features/profile/editors/PhysiqueEditor.test.tsx"
T_ROW = "src/features/settings/physiqueRow.screens.test.tsx"
T_SESSION = "src/engine/workoutGenerator/physiqueSession.test.ts"

# (name, file, old, new, tests, nth): old and new may be a list of (old, new) pairs.
MUTATIONS = [
    # The layer (docs/research/physique-goal.md, "The rule, as built"): each physique's muscles and
    # shares, Custom's picks, and the limits.
    ("G1 the V-taper's lats take the main share", PHYS,
     "    'v-taper': {\n      lats: MAIN,", "    'v-taper': {\n      lats: MODEST,", [T_PHYS], None),
    ("G2 ... and its side delts", PHYS,
     "      'side-delts': MAIN,\n      'upper-chest': MODEST,",
     "      'side-delts': MODEST,\n      'upper-chest': MODEST,", [T_PHYS], None),
    ("G3 ... the upper chest a lesser share", PHYS,
     "      'upper-chest': MODEST,\n      biceps: LIGHT,", "      'upper-chest': MAIN,\n      biceps: LIGHT,",
     [T_PHYS], None),
    ("G4 ... and no share for the obliques", PHYS,
     "      triceps: LIGHT,\n    },\n    'upper-body': {",
     "      triceps: LIGHT,\n      obliques: LIGHT,\n    },\n    'upper-body': {", [T_PHYS], None),
    ("G5 Bigger lower body's calves a lesser share", PHYS,
     "      calves: MODEST,", "      calves: MAIN,", [T_PHYS], None),
    ("G6 Balanced adds nothing", PHYS,
     "    balanced: {},", "    balanced: { chest: LIGHT },", [T_PHYS], None),
    ("G7 Bigger upper body weights the rear delts up with the shoulder", PHYS,
     "      'rear-delts': LIGHT,\n", "", [T_PHYS], None),
    ("G8 Custom never offers the lower back", PHYS,
     "  (muscle) => muscle !== 'lower-back',\n", "  () => true,\n", [T_PHYS, T_EDITOR], None),
    ("G9 Custom's picks in the catalog's order", PHYS,
     "  return CUSTOM_MUSCLES.filter((muscle) => picked.has(muscle)).slice(0, CUSTOM_MOST);",
     "  return [...picked].filter((muscle) => CUSTOM_MUSCLES.includes(muscle)).slice(0, CUSTOM_MOST);",
     [T_PHYS, T_EDITOR], None),
    ("G10 ... six at most", PHYS,
     "picked.has(muscle)).slice(0, CUSTOM_MOST);", "picked.has(muscle));", [T_PHYS, T_EDITOR], None),
    ("G11 four take the most, five or six the lesser share", PHYS,
     "  return count <= CUSTOM_FULL ? MAIN : MODEST;", "  return MAIN;", [T_PHYS], None),
    ("G12 how many the budget covers, read whole", PHYS,
     "Math.floor(RULES.physiqueBudget.value / share + 1e-9);",
     "Math.floor(RULES.physiqueBudget.value / share);", [T_PHYS], None),
    ("G13 a profile with no physique plans as Balanced", PHYS,
     "  return profile.physique?.goal ?? 'balanced';", "  return profile.physique?.goal ?? 'v-taper';",
     [T_PHYS], None),
    # The review (A7): 1.15 and 0.2 came out as 13 weekly sets, not 14.
    ("G14 a weight to the thousandth", PHYS,
     "const toThousandth = (weight: number) => Math.round(weight * 1000) / 1000;",
     "const toThousandth = (weight: number) => weight;", [T_PHYS], None),
    ("G15 never past the cap", PHYS,
     "      Math.min(toThousandth(weights[muscle] + share), RULES.physiqueCap.value),",
     "      toThousandth(weights[muscle] + share),", [T_PHYS], None),
    ("G16 never under what the goals give", PHYS,
     "    next[muscle] = Math.max(\n      weights[muscle],\n      Math.min(toThousandth(weights[muscle] + share), RULES.physiqueCap.value),\n    );",
     "    next[muscle] = Math.min(toThousandth(weights[muscle] + share), RULES.physiqueCap.value);",
     [T_PHYS], None),
    ("R1 the main share, three sets on a ten-set muscle", RULES,
     "  physiqueMain: rule(\n    0.3,", "  physiqueMain: rule(\n    0.4,", [T_PHYS], None),
    ("R2 the lesser share, two", RULES,
     "  physiqueModest: rule(\n    0.2,", "  physiqueModest: rule(\n    0.25,", [T_PHYS], None),
    ("R3 the least, one", RULES,
     "  physiqueLight: rule(\n    0.1,", "  physiqueLight: rule(\n    0.15,", [T_PHYS], None),
    ("R4 the cap, 18 sets", RULES,
     "  physiqueCap: rule(\n    1.8,", "  physiqueCap: rule(\n    2,", [T_PHYS], None),
    ("R5 the budget, twelve sets", RULES,
     "  physiqueBudget: rule(\n    1.2,", "  physiqueBudget: rule(\n    1.5,", [T_PHYS], None),
    ("R6 the pick's score", RULES,
     "  physiqueSelection: rule(\n    10,", "  physiqueSelection: rule(\n    20,", [T_PLAN], None),
    ("R7 two sets moved a session", RULES,
     "  physiqueMoves: rule(\n    2,", "  physiqueMoves: rule(\n    3,", [T_MOVE], None),

    # The weights and the rank.
    ("W1 the layer is laid over the goals' weights", VOL,
     "  return withPhysique(weights, physiqueEmphasis(profile));", "  return weights;",
     [T_PHYS, T_PLAN, T_SESSION], None),
    # The review (A5, F2): a small muscle shed its discount, and the traps went from 8 to 13.
    ("W2 a small muscle keeps its discount, the share after it", VOL,
     "    weights[muscle] = Math.min(weights[muscle], 1.2) * 0.75;",
     "    weights[muscle] =\n      Math.min(weights[muscle], 1.2) * ((physiqueEmphasis(profile)[muscle] ?? 0) > 0 ? 1 : 0.75);",
     [T_PHYS], None),
    # The review (A1): ranked every day, Bigger lower body brought the lower day back 48 hours on.
    ("W3 the share ranks a muscle only while its week is short", VOL,
     "    const asks = named && done < targets[muscle] && freshnessFactor(daysAgo) >= 1;",
     "    const asks = named && freshnessFactor(daysAgo) >= 1;", [T_PHYS, T_SESSION], None),
    ("W4 ... and only once it has had its days", VOL,
     "    const asks = named && done < targets[muscle] && freshnessFactor(daysAgo) >= 1;",
     "    const asks = named && done < targets[muscle];", [T_PHYS, T_SESSION], None),
    ("W5 the unshared reading takes no share", VOL,
     "    const rank = asks && share ? weights[muscle] : ownWeights[muscle];",
     "    const rank = asks ? weights[muscle] : ownWeights[muscle];", [T_PHYS, T_SESSION], None),
    ("W6 its week read on the physique's target while it asks", VOL,
     "    const target = asks ? targets[muscle] : ownTargets[muscle];",
     "    const target = ownTargets[muscle];", [T_PHYS, T_SESSION], None),
    ("W7 the physique's weekly target goes with each muscle", VOL,
     "      weeklyTarget: targets[muscle],", "      weeklyTarget: ownTargets[muscle],",
     [T_PHYS, T_STORE], None),
    ("W8 a muscle only the physique names says so", VOL,
     "    else if (named) reasons.push('physique priority');\n", "", [T_PHYS], None),
    ("W9 ... and one the goals weight up says that", VOL,
     "    if (ownWeights[muscle] > 1.05) reasons.push('goal priority');",
     "    if (weights[muscle] > 1.05) reasons.push('goal priority');", [T_PHYS], None),
    ("W10 the shared reading takes the share", VOL,
     "  return rankMuscles(profile, volume, exposure, true);",
     "  return rankMuscles(profile, volume, exposure, false);", [T_PHYS, T_PLAN, T_SESSION], None),
    ("W11 the unshared reading is the goals' rank", VOL,
     "  return rankMuscles(profile, volume, exposure, false);",
     "  return rankMuscles(profile, volume, exposure, true);", [T_PHYS, T_SESSION], None),

    # The day's session (the review, A1 and F4): a muscle's share counts for a session only within
    # the physique's own addition past its week, once the week has a session.
    ("S1 a session's sets past the physique's own addition bring it no share", GEN,
     "    return (\n      priority.weeklySetsDone + setsIn(profile, template, muscle) <=\n      priority.weeklyTarget + raise + 1e-9\n    );",
     "    return true;", [T_SESSION], None),
    ("S2 ... the addition read as the physique's raise", GEN,
     "    const raise = priority.weeklyTarget - ownTargets[muscle];", "    const raise = 0;",
     [T_SESSION], None),
    ("S3 ... and none before the week has a session", GEN,
     "    if (!trained) return false;\n", "", [T_SESSION], None),
    ("S4 a muscle not brought forward is read without its share", GEN,
     "      (forward(template, muscle) ? byMuscle.get(muscle)?.weight : unsharedOf.get(muscle)) ?? 1;",
     "      byMuscle.get(muscle)?.weight ?? 1;", [T_SESSION], None),
    ("S5 the rotation's choice reads the rule", GEN,
     "    focus,\n    unsharedFor(profile, volume, exposure),\n  );", "    focus,\n  );", [T_SESSION], None),
    ("S6 ... and today's own choice", GEN,
     "          focus,\n          unsharedFor(profile, volume, exposure),\n        ));",
     "          focus,\n        ));", [T_SESSION], None),

    # A lift for a slot.
    ("P1 a lift scores by the work it gives the physique's muscles", GEN,
     "      (strengthRole ? 0 : physiqueFit(exercise, picker.emphasis)) +", "      0 +",
     [T_PLAN], None),
    # The review (A6): the front squat took the main lift from the back squat.
    ("P2 ... never in a strength slot", GEN,
     "      (strengthRole ? 0 : physiqueFit(exercise, picker.emphasis)) +",
     "      physiqueFit(exercise, picker.emphasis) +", [T_GUARD], None),
    ("P3 a muscle worked secondarily at half", GEN,
     "    (sum, muscle) => sum + (emphasis[muscle] ?? 0) * indirectShare(exercise, muscle),",
     "    (sum, muscle) => sum + (emphasis[muscle] ?? 0),", [T_PLAN], None),
    ("P4 ... and counted at all", GEN,
     "  return RULES.physiqueSelection.value * (direct + indirect);",
     "  return RULES.physiqueSelection.value * direct;", [T_PLAN], None),
    ("P5 the plan's picker carries the physique", GEN,
     "    emphasis: physiqueEmphasis(profile),\n  };", "  };", [T_PLAN, T_GUARD], None),
    # The review (F4): the Arnold press came in for side delts "behind" the raised target.
    ("P6 a slot reads behind on the goals' own targets", GEN,
     "      Object.keys(physiqueEmphasis(profile)).length > 0\n        ? muscleLoads(history, { ...profile, physique: undefined }, day)\n        : loads,",
     "      loads,", [T_PLAN], None),

    # A set given in a full session (physiqueMove.ts).
    ("Y1 the step runs with a physique", GEN,
     "    if (picker.emphasis && Object.keys(picker.emphasis).length > 0) {\n      giveToPhysique({",
     "    if (false) {\n      giveToPhysique({", [T_PLAN, T_GUARD], None),
    ("Y2 ... only where the session still fits", GEN,
     "        fits: () => estimate().totalMinutes <= limit,", "        fits: () => true,",
     [T_PLAN], None),
    ("Y3 the plan's lines for the sets moved", GEN,
     "      fittingSteps: [...fitLog.lines(), ...physiqueMoveLines(blocks, exerciseOf)],",
     "      fittingSteps: fitLog.lines(),", [T_PLAN, T_GUARD], None),
    # The review (A4): a set was moved in a session with the minute for it.
    ("M1 a set fits into the room first", MOVE,
     "      if (context.fits()) {\n        take(lift, muscle);\n        again = true;\n        continue;\n      }\n",
     "", [T_MOVE], None),
    ("M2 only an isolation lift gives", MOVE,
     "      restCategory(entry.role) === 'isolation' &&\n", "", [T_MOVE], None),
    ("M3 never a lift the plan holds", MOVE,
     "      !context.untouchable(entry) &&\n", "", [T_MOVE], None),
    ("M4 never a lift stopped", MOVE,
     "      !isStopped(entry) &&\n", "", [T_MOVE], None),
    ("M5 one set from any lift", MOVE,
     "      entry.gave === undefined &&\n", "", [T_MOVE], None),
    ("M6 never a lift with a drop set", MOVE,
     "      !entry.dropSet &&\n", "", [T_MOVE], None),
    ("M7 never a lift in a circuit", MOVE,
     "      !blocks.some((block) => block.kind === 'circuit' && block.entries.includes(entry)) &&\n",
     "", [T_MOVE], None),
    ("M8 never under two sets to do", MOVE,
     "      undone(entry).length > 2 &&", "      undone(entry).length > 1 &&", [T_MOVE], None),
    ("M9 every muscle it works directly keeps a set to spare", MOVE,
     "      exercise.primaryMuscles.every((muscle) => spare(muscle) >= 1) &&\n", "", [T_MOVE], None),
    # The review (A2): the curl gave a set the forearms were short of.
    ("M10 ... and every one it works secondarily half a set", MOVE,
     "      exercise.secondaryMuscles.every((muscle) => spare(muscle) >= INDIRECT_SET_WEIGHT)",
     "      true", [T_MOVE], None),
    ("M11 only the physique's muscles are given sets", MOVE,
     "    .filter((muscle) => (emphasis[muscle] ?? 0) > 0)", "    .filter(() => true)", [T_MOVE], None),
    ("M12 the most emphasised first", MOVE,
     "        (emphasis[b] ?? 0) - (emphasis[a] ?? 0) ||\n", "", [T_MOVE], None),
    ("M13 ... then the one owed more", MOVE,
     "        owed(b) - owed(a) ||\n", "", [T_MOVE], None),
    ("M14 nothing for under a set owed", MOVE,
     "      if (owed(muscle) < 1) continue;", "      if (owed(muscle) < 0.5) continue;", [T_MOVE], None),
    ("M15 two sets moved a session at most", MOVE,
     "        moved < RULES.physiqueMoves.value", "        moved < 99", [T_MOVE], None),
    ("M16 the lift valued least gives", MOVE,
     "          .sort((a, b) => context.value(a) - context.value(b))[0]",
     "          .sort((a, b) => context.value(b) - context.value(a))[0]", [T_MOVE], None),
    ("M17 the set that goes is the last one not done", MOVE,
     "      const gone = giver && undone(giver).pop();", "      const gone = giver && undone(giver).shift();",
     [T_MOVE], None),
    ("M18 a move that does not fit puts both lifts back", MOVE,
     "        giver.sets = sets;\n        context.sync(giver);\n        lift.sets.pop();\n        context.sync(lift);\n        continue;",
     "        continue;", [T_MOVE], None),
    ("M19 the taking lift keeps the link", MOVE,
     "      lift.carriedFrom = [...(lift.carriedFrom ?? []), giver.id];\n", "", [T_MOVE, T_GUARD], None),
    ("M20 ... and the giving lift", MOVE,
     "      giver.gave = { to: lift.id, for: muscle };\n", "", [T_MOVE, T_GUARD], None),
    ("M21 the set goes to the lift given fewest", MOVE,
     "          Number(a.role === 'primary-strength') - Number(b.role === 'primary-strength') ||\n          (a.carried ?? 0) - (b.carried ?? 0),",
     "          Number(a.role === 'primary-strength') - Number(b.role === 'primary-strength'),",
     [T_MOVE], None),
    # The review (A3): a moved set held back left the giving lift a set short and its line standing.
    ("X1 a taking lift holds sets only from lifts that gave them", MOVE,
     "      .filter((id) => byId.get(id)?.gave?.to === entry.id)\n", "", [T_MOVE], None),
    ("X2 ... no more than it still holds", MOVE,
     "      .slice(0, entry.carried ?? 0);", ";", [T_MOVE], None),
    ("X3 a giving lift keeps its link while the set is held", MOVE,
     "    if (byId.get(entry.gave.to)?.carriedFrom?.includes(entry.id)) continue;\n", "", [T_MOVE], None),
    ("X4 ... takes its set back unless begun or stopped", MOVE,
     "    if (!last || begun || isStopped(entry) || entry.manual?.sets) continue;", "    if (!last) continue;",
     [T_MOVE], None),
    ("X5 ... and its block hears of it", MOVE,
     "    sync(entry);\n    changed = true;", "    changed = true;", [T_MOVE], None),
    ("X6 a line only for a set still held", MOVE,
     "    if (!entry.gave || !taker?.carriedFrom?.includes(entry.id)) return [];",
     "    if (!entry.gave || !taker) return [];", [T_MOVE], None),
    ("X7 a stale line goes", MOVE,
     "    ...steps.filter((step) => !isPhysiqueMoveLine(step)),", "    ...steps,", [T_MOVE], None),
    ("X8 a move's line is told by both its ends", MOVE,
     "  return line.startsWith(MOVE_LINE.start) && line.endsWith(MOVE_LINE.end);",
     "  return line.startsWith(MOVE_LINE.start);", [T_MOVE], None),
    ("X9 a change settles the moves", RECAL,
     "        const settled = movesSettled(held, plain);", "        const settled = held;", [T_GUARD], None),
    ("X10 ... and says them as the plan now holds them", RECAL,
     "    fittingSteps: withMoveLines(settled.explanation.fittingSteps, settled.blocks, requireExercise),",
     "    fittingSteps: settled.explanation.fittingSteps,", [T_GUARD], None),
    # The second review and its fuzz: a set moved, under the day's ease and its settings.
    ("X11 no set back to a count the lifter set by hand", MOVE,
     "    if (!last || begun || isStopped(entry) || entry.manual?.sets) continue;",
     "    if (!last || begun || isStopped(entry)) continue;", [T_MOVE], None),
    # The re-check: a rebuild settled the link before recalibration could.
    ("X12 an ease kept for good at its floor keeps the set off, wherever the link is settled", MOVE,
     "      kept.sets.filter((set) => set.kind === 'working').length <= floorOf(entry)",
     "      kept.sets.filter((set) => set.kind === 'working').length < 0", [T_GUARD], None),
    ("X14 a rebuild hands settleGiven the floor", GEN,
     "  settleGiven(entries, isDone, undefined, (entry) => setFloor(entry.role));",
     "  settleGiven(entries, isDone);", [T_GUARD], None),
    ("X15 ... and so does the time fit", GEN,
     "        settleGiven(allEntries(blocks), isDone, syncRoundsOf, (entry) => setFloor(entry.role));",
     "        settleGiven(allEntries(blocks), isDone, syncRoundsOf);", [T_GUARD], None),
    # The re-check's second pass: swapped while under way, the lift that took a set handed it on.
    ("C1 a lift that took a set, stopped, sends the set still to come home", GEN,
     "  dropMoved(entry, isDone);\n  // A lift owes", "  // A lift owes", [T_GUARD], None),
    ("C2 ... and keeps the links of the moved sets it did", GEN,
     "  const kept = from.slice(0, from.length - went);", "  const kept: string[] = [];", [T_GUARD], None),
    ("C3 ... and owes its slot its own sets", GEN,
     [("  dropMoved(entry, isDone);\n  // A lift owes",
       "  const moved = dropMoved(entry, isDone);\n  // A lift owes"),
      ("  const owed = entry.sets.filter(\n    (set) => set.kind === 'working' && !isDone(entry.id, set.index),\n  ).length;",
       "  const owed =\n    entry.sets.filter((set) => set.kind === 'working' && !isDone(entry.id, set.index)).length +\n    moved;")],
     None, [T_GUARD], None),
    ("C4 ... and its stand-in takes no moved set", RECAL,
     "    movedToCome(entry, isDone);", "    0;", [T_GUARD], None),
    # The third pass: the moved sets still to come read as the day's hold reads them, which since the
    # planning limits is from any set still to do, not from the lift's end.
    ("C5 ... read from any set still to do, as the hold reads them", GEN,
     "    givenToDo(entry, isDone).length,\n",
     "    ((working) => working.length - 1 - working.map((set) => isDone(entry.id, set.index)).lastIndexOf(true))(\n      entry.sets.filter((set) => set.kind === 'working'),\n    ),\n",
     [T_GUARD], None),
    ("X16 ... and so does a change", RECAL,
     "    },\n    (entry) => setFloor(entry.role),\n  );\n  for (const block of changed)",
     "    },\n  );\n  for (const block of changed)", [T_GUARD], None),
    # R8 and R11 went with the record's own arithmetic in the planning limits: the moves are settled on
    # the plan, and the ease laid after them, so a record is the plan as it stands.
    ("R9 a set coming back under an ease is eased again whole", RECAL,
     "        const settled = movesSettled(held, plain);\n        return easeLaid(settled, plain, constraints);",
     "        return movesSettled(easeLaid(held, plain, constraints), plain);", [T_GUARD], None),
    ("S7 a kept lift that gave a set counts it as its own", RECAL,
     "    const working = entry.sets.filter((set) => set.kind === 'working').length + gives - holds;",
     "    const working = entry.sets.filter((set) => set.kind === 'working').length - holds;",
     [T_GUARD], None),
    ("S8 a kept lift that took sets is set from its own", RECAL,
     "    const working = entry.sets.filter((set) => set.kind === 'working').length + gives - holds;",
     "    const working = entry.sets.filter((set) => set.kind === 'working').length + gives;",
     [T_GUARD], None),
    ("S9 the move laid again: the set still given", RECAL,
     "    const sets = fitted - giving + holds;", "    const sets = fitted + holds;", [T_GUARD], None),
    ("S10 ... and the sets still taken", RECAL,
     "    const sets = fitted - giving + holds;", "    const sets = fitted - giving;", [T_GUARD], None),
    ("S11 a lift the day leaves at its floor gives none", RECAL,
     "fitted - 1 >= setFloor(entry.role) ? 1 : 0;", "fitted >= 0 ? 1 : 0;", [T_GUARD], None),
    ("S12 ... and its link goes with the set", RECAL,
     "      delete entry.gave;\n      if (taker && dropCarried", "      if (taker && dropCarried", [T_GUARD], None),
    ("S13 ... and the lift that took it gives it up too", RECAL,
     "      if (taker && dropCarried(taker, isDone, 1) > 0) {", "      if (taker && false) {", [T_GUARD], None),

    # The readers: a muscle the physique names is a priority muscle.
    ("Q1 'Longer would help' and the goals-and-time card", LONGER,
     "  return MUSCLE_IDS.filter((muscle) => weights[muscle] > 1 + 1e-6 || named.has(muscle));",
     "  return MUSCLE_IDS.filter((muscle) => weights[muscle] > 1 + 1e-6);", [T_GUARD], None),
    # The review (A8): the card named the obliques, which no session has a lift for.
    ("Q2 the card leaves out a muscle no session trains", GOALSTIME,
     "  const priority = priorityMuscles(profile).filter((muscle) => sessionDose(profile, muscle) > 0);",
     "  const priority = priorityMuscles(profile);", [T_GUARD], None),
    ("Q3 the coach's insights", STRATEGY,
     "    if (weights[muscle] < 1.05 && !named.has(muscle)) continue;",
     "    if (weights[muscle] < 1.05) continue;", [T_GUARD], None),
    ("Q4 the coverage card", ANALYTICS,
     "      priority: weights[muscle] >= 1.05 || named.has(muscle),",
     "      priority: weights[muscle] >= 1.05,", [T_GUARD], None),

    # The store.
    ("K1 a save that changes the emphasis makes the plan again", STORE,
     "      MUSCLE_IDS.map((muscle) => physiqueEmphasis(profile)[muscle] ?? 0),", "      null,",
     [T_STORE], None),
    # The review (F1): setup run again was named for the technique and kept the old need.
    ("K2 the need read again for a physique save, whatever it is named for", STORE,
     "  return trigger && emphasisKey(previous) !== emphasisKey(next)",
     "  return trigger && trigger.type === 'profile' && emphasisKey(previous) !== emphasisKey(next)",
     [T_STORE], None),
    ("K3 ... never onto a copy loaded", STORE,
     "    if (session.status !== 'preview' || this.fromEarlierDay(session) || constraints.dayChoices) {",
     "    if (session.status !== 'preview' || this.fromEarlierDay(session)) {", [T_STORE], None),
    ("K4 ... the old need dropped", STORE,
     "    delete next.carry;\n    const onPlan", "    const onPlan", [T_STORE], None),
    ("K5 ... none in a deload week", STORE,
     "    const onPlan = (next.catchUp ?? null) === null && (next.deload ?? null) === null;",
     "    const onPlan = (next.catchUp ?? null) === null;", [T_STORE], None),
    ("K6 ... read in the split's order", STORE,
     "    const owed = onPlan ? this.weekNeed(profile, this.now(), next.splitOrder ?? null) : null;",
     "    const owed = onPlan ? this.weekNeed(profile, this.now(), null) : null;", [T_STORE], None),
    # The review (F7): after Undo the next rebuild planned on the new targets with the old need.
    ("K7 Undo after a physique save reads the need on the profile as it stands", STORE,
     "        session.previous.physique === true && this.state.profile\n          ? this.needReadAgain(session, this.state.profile, session.previous.constraints)\n          : session.previous.constraints,",
     "        session.previous.constraints,", [T_STORE], None),
    # The second review: reading the need again for every save and Undo changed plans with no
    # physique chosen.
    ("K8 only a save that changes the physique reads the need again", STORE,
     "    const constraints = physique ? this.needReadAgain(session, profile, offer) : offer;",
     "    const constraints = this.needReadAgain(session, profile, offer);", [T_STORE], None),
    ("K9 a save that changes the physique says so", STORE,
     "    ? { ...trigger, physique: true }", "    ? trigger", [T_STORE], None),
    ("K10 only Undo after a physique save reads the need again", STORE,
     "        session.previous.physique === true && this.state.profile", "        this.state.profile",
     [T_STORE], None),
    ("K11 the change keeps its mark for Undo", STORE,
     "            ? { physique: true as const }", "            ? {}", [T_STORE], None),

    # What is stored: optional, dropped alone when unreadable.
    ("D1 a physique this copy cannot read is dropped, never the profile", PROFILE,
     "    .optional()\n    .catch(undefined),\n  techniques: z.looseObject({",
     "    .optional(),\n  techniques: z.looseObject({", [T_PHYS], None),
    ("D2 ... a list of muscles alone", PROFILE,
     "      emphasis: z.array(z.enum(MUSCLE_IDS)).max(MUSCLE_IDS.length).optional().catch(undefined),",
     "      emphasis: z.array(z.enum(MUSCLE_IDS)).max(MUSCLE_IDS.length).optional(),", [T_PHYS], None),
    ("D3 ... a list longer than the catalog too", PROFILE,
     "z.array(z.enum(MUSCLE_IDS)).max(MUSCLE_IDS.length).optional().catch(undefined),",
     "z.array(z.enum(MUSCLE_IDS)).optional().catch(undefined),", [T_PHYS], None),
    ("D4 a plan entry's link to the lifts that gave, dropped alone", WSCHEMA,
     "  carriedFrom: z.array(z.string().min(1)).optional().catch(undefined),",
     "  carriedFrom: z.array(z.string().min(1)).optional(),", [T_MOVE], None),
    ("D5 ... and to the lift that took", WSCHEMA,
     "    .looseObject({ to: z.string().min(1), for: z.enum(MUSCLE_IDS) })\n    .optional()\n    .catch(undefined),",
     "    .looseObject({ to: z.string().min(1), for: z.enum(MUSCLE_IDS) })\n    .optional(),",
     [T_MOVE], None),
    ("D6 the session's Undo mark, dropped alone when unreadable", SESSION,
     "      physique: z.literal(true).optional().catch(undefined),",
     "      physique: z.literal(true).optional(),", [T_STORE], None),

    # The setting.
    # The review (F6): a seventh pick was refused without a word to a screen reader.
    ("U1 a chip held takes no tap", CHIP,
     "    if (held(value)) return;\n", "", [T_EDITOR], None),
    ("U2 ... and says so", CHIP,
     "          aria-disabled={held(option.value) || undefined}\n", "", [T_EDITOR], None),
    ("U3 held once the most are picked", CHIP,
     "  const full = max !== undefined && values.length >= max;",
     "  const full = max !== undefined && values.length > max;", [T_EDITOR], None),
    ("U4 Custom takes six", EDITOR,
     "            max={CUSTOM_MOST}\n", "", [T_EDITOR], None),
    ("U5 Custom's muscles kept while another physique is chosen", EDITOR,
     "        physique: { ...current.physique, goal: next },", "        physique: { goal: next },",
     [T_EDITOR], None),
    ("U6 picks kept in the catalog's order", EDITOR,
     "emphasis: customPicks(values) },", "emphasis: values },", [T_EDITOR], None),
    ("U7 the line says six is the most", EDITOR,
     "              ? `${picks.length} picked, the most it takes. Take one off to add another.`",
     "              ? `${picks.length} picked.`", [T_EDITOR], None),
    ('U8 ... in a polite live region', EDITOR,
     '            aria-live="polite"\n', '', [T_EDITOR], None),
    ("U9 the row names three muscles and counts the rest", TEXT,
     "  if (picked.length <= SUMMARY_NAMES) return `Custom: ${listed(picked)}`;",
     "  return `Custom: ${listed(picked)}`;", [T_EDITOR], None),
    ("U10 a muscle already at the most says so", TEXT,
     "  return target.sets > target.without", "  return true", [T_EDITOR], None),
    ("U11 each muscle's sets without the physique, read from the rule", TEXT,
     "  const withoutIt = weeklyTargets({ ...profile, physique: undefined });",
     "  const withoutIt = weeklyTargets(profile);", [T_EDITOR], None),
    ("U12 the row says the physique chosen", SETTINGS,
     "                summary={physiqueSummary(draft.profile)}",
     "                summary=\"Balanced muscular\"", [T_ROW], None),
    ("U13 the row opens from its own link", SETTINGS,
     "                linked={section === 'physique'}", "                linked={false}", [T_ROW], None),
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
