"""What the lifter is told of a Physique Goal (2026-12-26, docs/reports/physique-clarity.md): why a day is
left as it is, the day beside the one a switch to Balanced gives, the labels, the sessions to come, the
setting's numbers at the days and lengths really trained, and a goal chosen under way. Revert each part
alone, run its tests, expect a failure, restore. Prints KILLED (a test failed) or SURVIVED (every test
still passed).

  python mutate-physique-clarity.py --repo=PATH            run every entry in a copy of the repository
  python mutate-physique-clarity.py --repo=PATH A1 G3      run the entries whose names start with these
  python mutate-physique-clarity.py --repo=PATH --check    only check that every anchor is found once
  python mutate-physique-clarity.py --repo=PATH --bail     stop each entry at its first failed test

The table below is data: nothing in it runs. It is written from table_physique_clarity.txt: edit the
.txt, then run table_physique_clarity.py. What the goal delivers is in mutate-physique-delivery.py.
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

ATT = "src/engine/planning/attendance.ts"
AHEAD = "src/engine/planning/weeksAhead.ts"
PLANS = "src/engine/planning/weeklyPlan.ts"
STILL = "src/engine/workoutGenerator/physiqueStill.ts"
PLACE = "src/engine/workoutGenerator/physiquePlace.ts"
GEN = "src/engine/workoutGenerator/generate.ts"
SHIFT = "src/engine/volume/physiqueShift.ts"
DAY = "src/engine/workout/physiqueDay.ts"
WSCHEMA = "src/engine/workout/workoutSchema.ts"
RECAL = "src/engine/recalibration/recalibrate.ts"
DIFF = "src/engine/recalibration/diff.ts"
SESSION = "src/core/state/session.ts"
STORE = "src/core/state/appStore.ts"
HOOK = "src/features/profile/usePhysiqueAhead.ts"
WORKED = "src/features/profile/workedOut.ts"
TEXT = "src/features/profile/physiqueText.ts"
ROWS = "src/features/profile/PhysiqueDay.tsx"
ROWSET = "src/features/settings/PhysiqueSettings.tsx"
LISTED = "src/features/plan/weekListed.ts"
PLANSCREEN = "src/features/plan/PlanScreen.tsx"
TODAY = "src/features/today/TodayScreen.tsx"
CARD = "src/features/today/WorkoutPreviewCard.tsx"

T_ATT = "src/engine/planning/attendance.test.ts"
T_WEEKS = "src/engine/planning/weeksAhead.test.ts"
T_STILL = "src/engine/workoutGenerator/physiqueStill.test.ts"
T_PLACE = "src/engine/workoutGenerator/physiquePlace.test.ts"
T_SHIFT = "src/engine/volume/physiqueShift.test.ts"
T_DAY = "src/engine/workout/physiqueDay.test.ts"
T_SCHEMA = "src/engine/workout/workoutSchema.physique.test.ts"
T_WORDS = "src/engine/recalibration/triggers.test.ts"
T_SESSION = "src/core/state/session.carryAsked.test.ts"
T_SAVE = "src/core/state/physiqueSave.store.test.ts"
T_TOLD = "src/core/state/physiqueTold.store.test.ts"
T_HOOK = "src/features/profile/usePhysiqueAhead.test.tsx"
T_SETS = "src/features/profile/usePlannedSets.test.tsx"
T_SCREENS = "src/features/profile/physiqueDay.screens.test.tsx"
T_EDITOR = "src/features/profile/editors/PhysiqueEditor.test.tsx"
T_ROW = "src/features/settings/physiqueRow.screens.test.tsx"

# (name, file, old, new, tests, nth): old and new may be a list of (old, new) pairs.
MUTATIONS = [
    # The days and lengths a week ahead is read at (attendance.ts, weeksAhead.ts).
    ("A1 the days trained most often come first", ATT,
     "      (a, b) => trained(b) - trained(a),", "      () => 0,", [T_ATT, T_WEEKS], None),
    ("A2 ... the schedule a week of its own days", ATT,
     "      planned.includes(weekday) ? ATTENDANCE.KEPT : 0,", "      0,", [T_ATT, T_WEEKS], None),
    ("A3 a day trained besides is one of them", ATT,
     "    instead === null ? [day] : [],", "    instead === null ? [] : [],", [T_ATT, T_WEEKS], None),
    ("A4 ... and one session more a week", ATT,
     "    ...usualWeek(weeks, sessionsAWeek(profile), besides.length),",
     "    ...usualWeek(weeks, sessionsAWeek(profile)),", [T_ATT, T_WEEKS], None),
    ("A5 the schedule says nothing for a session it does not have", ATT,
     "      index < scheduled ? 0 : ATTENDANCE.KEPT,", "      0,", [T_ATT], None),
    ("A6 a week of fewer sessions holds the days trained most", AHEAD,
     "  const held = new Set(days.slice(0, Math.ceil(made)));", "  const held = new Set(days);",
     [T_WEEKS, T_SETS], None),
    ("A7 a day besides at its own length has a catch-up's", AHEAD,
     "      const own = besides.has(day) && length === 'default';", "      const own = false;", [T_WEEKS], None),
    ("A8 each day is planned at the length it is usually trained", AHEAD,
     "  const length = lengthOn(input, localWeekday(at));", "  const length: DurationChoice = 'default';",
     [T_WEEKS], None),
    ("A9 a day besides has its catch-up", AHEAD,
     "dayAhead(input, at, forecast, besides.has(weekday));", "dayAhead(input, at, forecast);", [T_WEEKS], None),
    ("A10 the numbers are planned on the days trained", AHEAD,
     "      days.filter((day) => left.some((at) => localWeekday(at) === day))",
     "      profile.schedule.availableDays.filter((day) => left.some((at) => localWeekday(at) === day))",
     [T_WEEKS], None),
    ("A11 the week ahead goes on from today's workout", AHEAD,
     "  if (today) forecast = afterDay(forecast, now, today);\n", "", [T_WEEKS], None),
    ("A12 ... which it does not plan again", AHEAD,
     "    if (offset === 0) continue;\n", "", [T_WEEKS], None),
    ("A13 ... each session on the ones before it", AHEAD,
     "    sessions.push({ at, workout: day.workout });\n    forecast = afterDay(forecast, at, day);\n",
     "    sessions.push({ at, workout: day.workout });\n", [T_WEEKS], None),
    ("A14 a day already trained holds no session more", PLANS,
     "(offset === 0 ? today && !trainedToday : due(offset))", "(offset === 0 ? today : due(offset))",
     [T_WEEKS, T_HOOK], None),

    # Why a day is left as it is (physiqueStill.ts, physiquePlace.ts, generate.ts).
    ("B1 a day held back says so", STILL, "  if (context.closed) return still('easy');\n", "", [T_STILL], None),
    ("B2 the week asks nothing more", STILL,
     "  if (asked.length === 0) return still('covered');\n", "", [T_STILL], None),
    ("B3 ... to the set", STILL,
     "(carry[muscle] ?? 0) - today(muscle) >= 1);", "(carry[muscle] ?? 0) - today(muscle) > 0);", [T_STILL], None),
    ("B4 those still owed are resting", STILL,
     "  if (open.length === 0) return still('resting', asked.filter(held));\n", "", [T_STILL], None),
    ("B5 a day of main lifts alone", STILL,
     "  if (lifts.length === 0) return still('main');\n", "", [T_STILL], None),
    ("B6 legs and core give nothing", STILL,
     "still(open.every(trains) ? 'theirs' : 'legs')", "still('theirs')", [T_STILL, T_TOLD], None),
    ("B7 ... but for a goal of the legs' own", STILL,
     "still(open.every(trains) ? 'theirs' : 'legs')", "still('legs')", [T_STILL], None),
    ("B8 the muscles that need their sets are named", STILL,
     "    return others.length > 0 ? still('needed', others) : still('theirs');",
     "    return still('theirs');", [T_STILL], None),
    ("B9 ... none of them the goal's own", STILL,
     ".filter((muscle) => !named.includes(muscle));\n    return others",
     ";\n    return others", [T_STILL], None),
    ("B10 ... nor one that a leg keeps where it is", STILL,
     "      .filter(({ needs }) => !needs.some(context.keeps))\n", "", [T_STILL], None),
    ("B11 a lift of the lifter's own is theirs", STILL,
     "  if (!spare.some(({ entry }) => mayGive(context, entry))) return still('yours');\n", "", [T_STILL], None),
    ("B12 a workout begun keeps its lifts", STILL,
     "  if (context.begun) return still('begun');\n", "", [T_STILL], None),
    ("B13 what stopped a change that was built", STILL,
     "  if (nearest) return still(nearest.why, nearest.why === 'short' ? [] : [nearest.place.for]);\n", "",
     [T_STILL], None),
    ("B14 ... the one that came nearest", STILL,
     "  const nearest = [...REFUSALS]\n    .reverse()\n", "  const nearest = [...REFUSALS]\n", [T_STILL], None),
    ("B15 its own lifts take no more", STILL,
     "  if (full.length > 0) return still('full', full);\n", "", [T_STILL], None),
    ("B16 a place no lift comes in for is told of", PLACE,
     "        context.refused?.('lift', place);\n", "", [T_STILL, T_PLACE], None),
    ("B17 ... one refused", PLACE,
     "        context.refused?.(why, place);\n", "", [T_STILL, T_PLACE], None),
    ("B18 ... and one worked too soon", PLACE,
     "        context.refused?.('soon', place);\n", "", [T_STILL, T_PLACE], None),
    ("B19 a catch-up is the goals' alone, and says so", GEN,
     "      : { ...plan, physiqueStill: stillPlain('besides') };", "      : plan;", [T_STILL, T_SAVE], None),
    ("B20 a full session off the plan says so", GEN,
     "            ? 'outside'\n", "            ? 'covered'\n", [T_STILL], None),
    ("B21 a day held back with no need read says so", GEN,
     "        gate.closed\n          ? 'easy'\n          :", "        false\n          ? 'easy'\n          :", [T_STILL], None),
    ("B22 a loaded copy says so", STORE,
     "      physiqueStill: physiqueOf ? stillPlain('saved') : undefined,\n",
     "      physiqueStill: undefined,\n", [T_SAVE], None),
    ("B23 ... whatever the goal of its own day changed in it", STORE,
     "      physiqueToday: undefined,\n", "", [T_SAVE, T_TOLD], None),
    ("B24 ... for the goal chosen now", STORE,
     "      physiqueOf,\n      physiqueToday: undefined,\n", "      physiqueToday: undefined,\n", [T_SAVE, T_TOLD], None),

    # What the lifter is told a day differs in (generate.ts).
    ("C1 a change is told beside the log as trained", GEN,
     "      ? goalsPlan(input, true).plan\n", "      ? goals.plan\n", [T_TOLD], None),
    ("C2 ... the days before as they were", GEN,
     "  const history = told ? input.history : input.history.map(asTheGoalsHadIt);",
     "  const history = input.history.map(asTheGoalsHadIt);", [T_TOLD], None),
    ("C3 a lift brought in is the goal's, its count set by hand or not", GEN,
     "        (constraints.keep ?? []).some(({ entry }) => entry.manual?.sets === true)\n",
     "        false\n", [T_TOLD], None),
    ("C4 ... and is not kept among the goals' own", GEN,
     "keptByTheGoals(constraints.keep ?? [], shift, places, told);",
     "keptByTheGoals(constraints.keep ?? [], shift, places);", [T_TOLD], None),
    ("C5 a goal chosen under way is told beside the same switch to Balanced", GEN,
     "  const own = since\n    ? generateWorkout({ ...input, profile: withoutPhysique(input.profile) })\n    : ",
     "  const own = ", [T_TOLD, T_SAVE], None),
    ("C6 a day with the same sets in another order is no 'No change'", SHIFT,
     "(sameLayout(goals, plan) ? undefined : { lifts: {} })", "undefined", [T_SHIFT], None),
    ("C7 what none of its muscles gain by is no change of the goal's", GEN,
     "  if (!bringsMore(day.plan, physiqueToday, emphasis)) {", "  if (!physiqueToday) {", [T_STILL, T_TOLD], None),
    ("C8 under way, the reason is that", GEN,
     "    const why = since ? 'begun' :", "    const why = false ? 'begun' :", [T_TOLD, T_SAVE], None),
    ("C9 the goals asking as much is a reason", GEN,
     " bringsMore(day.plan, physiqueShift, emphasis) ? 'same' : null;", " null;", [T_TOLD], None),
    ("C10 the plan's line of muscles names what it brought", GEN,
     "    priorityLine(labelsToday(told, emphasis), plan.blocks),", "    priorityLine(plan.ownPriorities ?? [], plan.blocks),",
     [T_TOLD], None),
    ("C11 ... and else is the goals' own ranking", GEN,
     "  const prioritiesLine = priorityLine(ownPriorities ?? priorities, blocks);",
     "  const prioritiesLine = priorityLine(priorities, blocks);", [T_TOLD], None),
    ("C12 a plan keeps the goal it was made for", GEN,
     "    musclePriorities: priorities,\n    physiqueOf,\n", "    musclePriorities: priorities,\n", [T_STILL, T_SAVE], None),
    ("C13 ... and the goals' own ranking", GEN,
     "    ...(ownPriorities ? { ownPriorities } : {}),\n", "", [T_STILL, T_SAVE], None),

    # A goal chosen with the workout under way (carryAsked).
    ("D1 the need under way is read for the goal it was planned for", GEN,
     "  return asked ? (muscle) => asked[muscle] ?? 0 : askedOverGoals(profile);",
     "  return askedOverGoals(profile);", [T_TOLD, T_SAVE], None),
    ("D2 ... what that asked is kept as another is chosen", RECAL,
     "    constraints.carryAsked ??= askedInPlan(request.workout);\n", "", [T_TOLD], None),
    ("D3 ... the first one's, however many follow", RECAL,
     "    constraints.carryAsked ??= askedInPlan(", "    constraints.carryAsked = askedInPlan(", [T_TOLD], None),
    ("D4 ... only once it has begun", RECAL,
     "  if (started && 'physique' in request.trigger && request.trigger.physique) {",
     "  if ('physique' in request.trigger && request.trigger.physique) {", [T_TOLD, T_SAVE], None),
    ("D5 ... through every change after", RECAL,
     "    ...(constraints.carryAsked ? { carryAsked: { ...constraints.carryAsked } } : {}),\n    // So does",
     "    // So does", [T_TOLD], None),
    ("D6 ... to the plan", RECAL,
     "    ...(constraints.carryAsked ? { carryAsked: { ...constraints.carryAsked } } : {}),\n    ...((constraints.lighter",
     "    ...((constraints.lighter", [T_TOLD], None),
    ("D7 ... and through its Undo", STORE,
     "      return carryAsked ? { ...constraints, carryAsked } : constraints;", "      return constraints;", [T_TOLD], None),
    ("D8 the goals' plan is asked nothing of a goal", GEN,
     "        carryAsked: undefined,\n", "", [T_TOLD, T_SAVE], None),
    ("D9 it is what the goal asks over the lifter's own", RECAL,
     "      const over = weeklyTarget - (own.get(muscle) ?? weeklyTarget);", "      const over = weeklyTarget;",
     [T_TOLD], None),
    ("D10 a session keeps it over a restart", SESSION,
     "  carryAsked: z.partialRecord(z.enum(MUSCLE_IDS), z.number().min(0)).optional().catch(undefined),\n",
     "  carryAsked: z.undefined().optional().catch(undefined),\n", [T_SESSION], None),
    ("D11 ... and opens where it cannot be read", SESSION,
     "  carryAsked: z.partialRecord(z.enum(MUSCLE_IDS), z.number().min(0)).optional().catch(undefined),\n",
     "  carryAsked: z.partialRecord(z.enum(MUSCLE_IDS), z.number().min(0)).optional(),\n", [T_SESSION], None),

    # What is told, as the lifter's own changes leave it (physiqueShift.ts, recalibrate.ts).
    ("E1 a set they take off is the goal's first", SHIFT,
     "          ? Math.min(0, lift.sets - Math.min(0, more))\n", "          ? lift.sets\n", [T_SHIFT, T_TOLD], None),
    ("E2 one it took is home once they put it back", SHIFT,
     "            : Math.max(0, lift.sets - Math.max(0, more));", "            : lift.sets;", [T_SHIFT], None),
    ("E3 ... and nothing is owed for a lift they leave out", SHIFT,
     "          : gone\n            ? 0\n            :", "          : false\n            ? 0\n            :", [T_SHIFT], None),
    ("E4 a day built again has its own", SHIFT,
     "  if (!told || told !== before.physiqueToday) return after;", "  if (!told) return after;", [T_SHIFT], None),
    ("E5 with nothing left it is told of nothing", SHIFT,
     "  if (Object.keys(lifts).length > 0) next.physiqueToday = { ...told, lifts };\n  else delete next.physiqueToday;",
     "  next.physiqueToday = { ...told, lifts };", [T_SHIFT, T_TOLD], None),
    ("E6 a change in place settles it", RECAL,
     "  const workout = toldSettled(request.workout, shiftLeftOut(request.workout, outcome.workout));",
     "  const workout = shiftLeftOut(request.workout, outcome.workout);", [T_TOLD], None),
    ("E7 ... and one held back at the end", RECAL,
     "        return easeLaid(toldSettled(picked, settled), plain, constraints);",
     "        return easeLaid(settled, plain, constraints);", [T_TOLD], None),
    ("E8 a change in place reads the labels again", RECAL,
     "      priorityLine(labelsToday(workout, physiqueEmphasis(request.profile)), workout.blocks),\n",
     "      priorityLine(workout.musclePriorities, workout.blocks),\n", [T_TOLD, T_SAVE], None),
    ("E9 a plan's own ranking is copied, not shared", RECAL,
     "      ? { ownPriorities: workout.ownPriorities.map((priority) => ({ ...priority })) }\n",
     "      ? { ownPriorities: [] }\n", [T_TOLD, T_SAVE], None),

    # What a save says (physiqueSaved).
    ("F1 a day unchanged says why", RECAL,
     "    unchanged: reason\n      ? `${saved} No change today: ${reason}`\n      :", "    unchanged:", [T_SAVE], None),
    ("F2 ... the same for a goal that asks the same", RECAL,
     "      : ': this goal asks the same of it';", "      : '';", [T_SAVE], None),
    ("F3 ... or for one already begun", RECAL,
     "      ? ': it is already under way'\n", "      ? ''\n", [T_TOLD], None),
    ("F4 a day gone back to the goals' own says that", RECAL,
     "  const planned = own && had ? 'Today is back to your goals’ own plan' : 'Today’s workout';",
     "  const planned = 'Today’s workout';", [T_SAVE], None),
    ("F5 ... only where the goal before had changed it", RECAL,
     "  const had = before.physiqueToday !== undefined && !before.physiqueStill;",
     "  const had = true;", [T_SAVE, T_TOLD], None),
    ("F6 a change that is the lifter's own going is not the goal's", RECAL,
     "    prefix: again\n      ?", "    prefix: false\n      ?", [T_TOLD], None),
    ("F7 a save of another kind says what it did", RECAL,
     "trigger.type === 'profile' && trigger.physique ? physiqueSaved(request, next) : {}",
     "trigger.type === 'profile' ? physiqueSaved(request, next) : {}", [T_SAVE], None),

    # The day in words (physiqueDay.ts).
    ("G1 a plan of another goal's says nothing of this one's", DAY,
     "  physiqueOf !== undefined && physiqueOf !== emphasisKey(emphasis);", "  false;", [T_DAY, T_SAVE], None),
    ("G2 ... and says so", DAY,
     "    return 'No change: it was planned before you chose this goal.';", "    return 'No change.';", [T_DAY, T_SAVE], None),
    ("G3 a lift has no more of its sets than are in", DAY,
     "    const sets = Math.min(has, left.get(lift) ?? 0);", "    const sets = left.get(lift) ?? 0;", [T_DAY], None),
    ("G4 ... once, however often it is in", DAY,
     "    left.set(lift, (left.get(lift) ?? 0) - sets);\n", "", [T_DAY], None),
    ("G5 one swapped in has them", DAY,
     "    const lift = liftOf(entry, lifts);", "    const lift = entry.exerciseId;", [T_DAY], None),
    ("G6 a lift this copy does not know has nothing to say", DAY,
     "    return exercise ? [{ exercise, sets }] : [];", "    return [{ exercise: exercise!, sets }];", [T_DAY], None),
    ("G7 more is said of the goal's own muscles alone", DAY,
     "    more: by(1).filter(({ muscle }) => asks(emphasis, muscle)),", "    more: by(1),", [T_DAY], None),
    ("G8 the most first", DAY,
     "      .sort((a, b) => b.sets - a.sets);\n", ";\n", [T_DAY], None),
    ("G9 a lift that works more of them is something", DAY,
     "  return gain > 1e-9;", "  return false;", [T_DAY], None),
    ("G10 ... and one that works less is not", DAY,
     "  return gain > 1e-9;", "  return true;", [T_DAY], None),
    ("G11 a plan with a reason changed nothing for the goal", DAY,
     "  if (workout.physiqueStill || plannedForAnother(workout, emphasis)) return null;",
     "  if (plannedForAnother(workout, emphasis)) return null;", [T_DAY], None),
    ("G12 a plan from before is read by what it has", DAY,
     "  const shift = physiqueOf === undefined ? physiqueShift : physiqueToday;", "  const shift = physiqueToday;",
     [T_DAY], None),
    ("G13 ... and only that one", DAY,
     "  const shift = physiqueOf === undefined ? physiqueShift : physiqueToday;", "  const shift = physiqueToday ?? physiqueShift;",
     [T_DAY], None),
    ("G14 a label is the goals' own", DAY,
     "    .map((own) => (given.has(own.muscle) ? (asked.get(own.muscle) ?? own) : own))",
     "    .map((own) => asked.get(own.muscle) ?? own)", [T_DAY], None),
    ("G15 ... but for a muscle given sets today", DAY,
     "    .map((own) => (given.has(own.muscle) ? (asked.get(own.muscle) ?? own) : own))\n", "", [T_DAY], None),
    ("G16 a plan with no ranking of its own reads the week's", DAY,
     "  if (!ownPriorities || ownPriorities.length === 0) return musclePriorities;",
     "  if (!ownPriorities) return [];", [T_DAY], None),
    ("G17 a lift picked over another is named", DAY,
     "  if (more.length === 0 && lifts.in.length > 0 && lifts.out.length > 0) {", "  if (false) {", [T_DAY], None),
    ("G18 a day the lifter left its sets out of says so", DAY,
     "  return more.length > 0 ? line : `${line}: ${LEFT_OUT}`;", "  return line;", [T_DAY, T_TOLD], None),
    ("G19 no more than three muscles are named", DAY,
     "const MOST_NAMED = 3;", "const MOST_NAMED = 30;", [T_DAY], None),
    ("G20 'No change' is of the same day alone", DAY,
     "  const what = physiqueStill && physiqueToday ? 'No sets added' : 'No change';", "  const what = 'No change';",
     [T_DAY, T_TOLD], None),
    ("G21 ... and with all of it left out says that", DAY,
     "  const reason = taken ? `${LEFT_OUT}.` : stillReason(physiqueStill);", "  const reason = stillReason(physiqueStill);",
     [T_DAY], None),
    ("G22 a reason this copy does not know is none", DAY,
     "  const line = still && Object.hasOwn(lines, still.why) ? lines[still.why] : undefined;",
     "  const line = still ? lines[still.why]! : undefined;", [T_DAY], None),
    ("G23 a week of no change has the reason most of it has", DAY,
     "    (most, line) => (most === null || times(line) > times(most) ? line : most),", "    (most, line) => most ?? line,",
     [T_DAY], None),
    ("G24 ... a day of legs last", DAY,
     "  const found = (others.length > 0 ? others : given)", "  const found = given", [T_DAY], None),

    # Kept with the plan, each read or dropped alone (workoutSchema.ts).
    ("H1 what it is told of", WSCHEMA,
     "  physiqueToday: PhysiqueShiftSchema.optional().catch(undefined),", "  physiqueToday: PhysiqueShiftSchema.optional(),",
     [T_SCHEMA], None),
    ("H2 the goal it was made for", WSCHEMA,
     "  physiqueOf: z.string().optional().catch(undefined),", "  physiqueOf: z.string().optional(),", [T_SCHEMA], None),
    ("H3 the goals' own ranking", WSCHEMA,
     "  ownPriorities: z.array(MusclePrioritySchema).optional().catch(undefined),",
     "  ownPriorities: z.array(MusclePrioritySchema).optional(),", [T_SCHEMA], None),
    ("H4 the reason", WSCHEMA,
     "      muscles: z.array(z.enum(MUSCLE_IDS)).optional().catch(undefined),\n    })\n    .optional()\n    .catch(undefined),",
     "      muscles: z.array(z.enum(MUSCLE_IDS)).optional().catch(undefined),\n    })\n    .optional(),", [T_SCHEMA], None),
    ("H5 ... one of a newer copy's too", WSCHEMA,
     "      why: z.string(),", "      why: z.enum(['covered', 'legs', 'needed']),", [T_SCHEMA], None),
    ("H6 ... without a muscle it cannot read", WSCHEMA,
     "      muscles: z.array(z.enum(MUSCLE_IDS)).optional().catch(undefined),\n    })",
     "      muscles: z.array(z.enum(MUSCLE_IDS)).optional(),\n    })", [T_SCHEMA], None),

    # Today as the week ahead goes on from it (todayPlanned).
    ("I1 a day off the plan is not one of the week's", STORE,
     "    if (sessionOffsets(profile, readHistory, now, learnedResets)[0] !== 0) return null;\n", "", [T_SAVE], None),
    ("I2 nor one the lifter rests with an illness", STORE,
     "    if (session.status === 'preview' && illnessOf(session.constraints.readiness) === 'body') {\n      return null;\n    }\n    return {\n      workout: session.workout,\n      order",
     "    return {\n      workout: session.workout,\n      order", [T_SAVE], None),
    ("I3 nor yesterday's", STORE,
     "    if (!session || !profile || this.fromEarlierDay(session)) return null;\n    if (sessionOffsets",
     "    if (!session || !profile) return null;\n    if (sessionOffsets", [T_SAVE], None),
    ("I4 it has the length it has now", STORE,
     "      length: session.duration,\n    };\n  }\n\n  /**\n   * The split's order", "      length: 'default',\n    };\n  }\n\n  /**\n   * The split's order", [T_SAVE], None),

    # On Today, in Plan and in the setting.
    ("J1 Today has the goal's rows", TODAY,
     "        physique={<PhysiqueDay profile={profile} week={physiqueWeek} />}\n", "", [T_SCREENS], None),
    ("J2 ... and what it gave each muscle on its chip", TODAY,
     "        emphasis={physiqueEmphasis(profile)}\n", "", [T_SCREENS], None),
    ("J3 ... the count", CARD,
     "          {given.has(priority.muscle) ? ` +${given.get(priority.muscle)}` : null}\n", "", [T_SCREENS], None),
    ("J4 the chips are the labels of today", CARD,
     "  const labels = labelsToday(workout, emphasis);", "  const labels = workout.musclePriorities;", [T_SCREENS], None),
    ("J5 with no goal there are no rows", ROWS,
     "  if (physiqueMuscles(profile).length === 0) return null;\n", "", [T_SCREENS, T_ROW], None),
    ("J6 beside its own choices it does not say what it is for", ROWS,
     "    { name: 'Goal', line: aim ? physiqueAim(profile) : null },", "    { name: 'Goal', line: physiqueAim(profile) },",
     [T_SCREENS, T_ROW], None),
    ("J7 the setting has the rows", ROWSET,
     "          week={saved ? week : { today: null, ahead: null, done: false }}", "          week={{ today: null, ahead: null, done: false }}",
     [T_SCREENS, T_ROW], None),
    ("J8 ... of the choice once it is saved", ROWSET,
     "  const saved = profile !== null && asked(profile) === asked(draft.profile);", "  const saved = true;",
     [T_SCREENS, T_ROW], None),
    ("J9 Plan says under a session what is likely to change", PLANSCREEN,
     "                {physique.has(session.date) ? (", "                {false ? (", [T_SCREENS], None),
    ("J10 ... and whose targets the week's are", PLANSCREEN,
     "          {profile && physiqueMuscles(profile).length > 0 ? (", "          {false ? (", [T_SCREENS], None),
    ("J11 the next change is the first of them", TEXT,
     "  const [next] = ahead.sessions;", "  const next = ahead.sessions.at(-1);", [T_HOOK], None),
    ("J12 'Likely' is said of it", TEXT,
     "  return `Likely ${dayOf(next.at)}", "  return `${dayOf(next.at)}", [T_HOOK], None),
    ("J13 a week with none says why", TEXT,
     "    return ahead.still ? `${none}: ${ahead.still}` : `${none}.`;", "    return `${none}.`;", [T_HOOK], None),
    ("J14 a session is named where Plan lists the same", HOOK,
     "    const title = day?.templateId === workout.templateId ? workout.title : null;", "    const title = workout.title;",
     [T_HOOK], None),
    ("J15 nothing is worked out with no goal", HOOK,
     "  const wanted = reading && profile !== null && physiqueMuscles(profile).length > 0;", "  const wanted = reading && profile !== null;",
     [T_HOOK], None),
    ("J16 ... nor while the screen has no use for it", HOOK,
     "  const wanted = reading && profile !== null && physiqueMuscles(profile).length > 0;",
     "  const wanted = profile !== null && physiqueMuscles(profile).length > 0;", [T_HOOK], None),
    ("J17 what is worked out is kept", HOOK,
     "    if (!profile || !input || key === null || kept.has(key)) return undefined;", "    if (!profile || !input || key === null) return undefined;",
     [T_HOOK], None),
    ("J18 ... until today's workout changes", HOOK,
     "    ? `${planKey(input)}${keyOfToday(today)}${JSON.stringify(keptToday(state, input.now))}`",
     "    ? `${planKey(input)}${JSON.stringify(keptToday(state, input.now))}`", [T_HOOK], None),
    ("J19 a rest day has no line of today", HOOK,
     "  return rests ? null : session.workout;", "  return session.workout;", [T_HOOK], None),
    ("J20 today's line in Plan is today's workout", TEXT,
     "        const its = change !== null && today?.templateId === session.templateId;", "        const its = change !== null;",
     [T_HOOK], None),
    ("J21 ... a session to come is 'likely'", TEXT,
     "`${name}, likely: ${its.change}`", "`${name}: ${its.change}`", [T_HOOK, T_SCREENS], None),
    ("J22 the numbers say the lengths they are read at", TEXT,
     "    : `as you usually train: ${sessions}, ${lengthsLine(usual.days)}`;", "    : `as you usually train: ${sessions}`;", [T_EDITOR], None),
    ("J23 ... days of one length together", TEXT,
     "  if (lengths.length === 1 && lengths[0] !== null) return `${lengths[0]} min each`;\n", "", [T_EDITOR], None),
    ("J24 ... a catch-up's day an extra workout", TEXT,
     "      return minutes === null ? `${its} an extra workout` : `${its} at ${minutes} min`;",
     "      return `${its} at ${minutes} min`;", [T_EDITOR], None),
    ("J25 ... and more sessions than planned", TEXT,
     "      : usual.made > usual.of\n", "      : false\n", [T_EDITOR], None),
    ("J26 'give their spare sets' is said of a muscle past its target alone", TEXT,
     " && without(row) > row.target)", ")", [T_EDITOR], None),
    ("J27 longer ones are asked where a day has room", TEXT,
     "  const longer = days.some(({ minutes }) => minutes !== null && minutes < most);", "  const longer = true;", [T_EDITOR], None),

    # A save's headline: the sets it moved (diff.ts).
    ("K1 a set off one lift and on another is a set moved", DIFF,
     "  if (moved) parts.push(`${plural(moved, 'set')} moved`);\n", "", [T_WORDS, T_TOLD], None),
    ("K2 ... the rest of them trimmed", DIFF,
     "    parts.push(`${plural(counts.setsTrimmed - moved, 'set')} trimmed`);", "    parts.push(`${plural(counts.setsTrimmed, 'set')} trimmed`);", [T_WORDS], None),
    ("K3 ... or added", DIFF,
     "  if (added > moved) parts.push(`${plural(added - moved, 'set')} added`);\n", "", [T_WORDS, T_TOLD], None),
    ("K4 ... for a save of the goal's alone", DIFF,
     "input.movesSets ? setsAdded(input.previous, input.next) : 0", "setsAdded(input.previous, input.next)", [T_WORDS], None),
    ("K5 ... which says so", RECAL,
     "    movesSets: true,\n", "", [T_TOLD], None),
    ("K6 a lift swapped counts no set added", DIFF,
     "    if (!old || old.exerciseId !== entry.exerciseId) return sum;", "    if (!old) return sum;", [T_WORDS], None),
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
        run = subprocess.run(
            "npx vitest run " + bail + " ".join(tests),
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
