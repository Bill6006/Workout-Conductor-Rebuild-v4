"""The planning limits' mutation checks (2026-12-22, docs/reports/planning-limits.md): the last seven
days read by the calendar, a week's leg sets, and the sets the week's need gives a lift under a hard
start, out of order, on a pinned lift and set by hand. Revert each part alone, run its tests, expect
a failure, restore. Prints KILLED (a test failed) or SURVIVED (every test still passed).

  python mutate-planning-limits.py --repo=PATH            run every entry in a copy of the repository
  python mutate-planning-limits.py --repo=PATH D1 H3      run the entries whose names start with these
  python mutate-planning-limits.py --repo=PATH --check    only check that every anchor is found once

The table below is data: nothing in it runs. It is written from table_planning_limits.txt: edit the
.txt, then run table_planning_limits.py.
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

LAST = "src/engine/volume/lastDays.ts"
LEG = "src/engine/volume/legWeek.ts"
VOL = "src/engine/volume/weeklyVolume.ts"
FATIGUE = "src/engine/recovery/fatigue.ts"
ANALYTICS = "src/engine/scoring/analytics.ts"
STRATEGY = "src/engine/strategy/strategy.ts"
COACH = "src/engine/coach/coachConductor.ts"
RULES = "src/engine/rules/ruleTable.ts"
ORDER = "src/engine/planning/splitOrder.ts"
GEN = "src/engine/workoutGenerator/generate.ts"
RECAL = "src/engine/recalibration/recalibrate.ts"
WSCHEMA = "src/engine/workout/workoutSchema.ts"
CATCH = "src/engine/planning/catchUp.ts"
WEEKLY = "src/engine/planning/weeklyPlan.ts"
PLANSCREEN = "src/features/plan/PlanScreen.tsx"
USECOACH = "src/features/coach/useCoach.ts"
SIGNALS = "src/engine/alternatives/signals.ts"
ALTS = "src/engine/alternatives/entryAlternatives.ts"
TYPES = "src/engine/workout/types.ts"

T_LAST = "src/engine/volume/lastDays.test.ts"
T_READ = "src/engine/volume/weekReading.test.ts"
T_LEG = "src/engine/volume/legWeek.test.ts"
T_ORDER = "src/engine/planning/splitOrder.test.ts"
T_WEEKS = "src/engine/planning/splitOrder.weeks.test.ts"
T_COACH = "src/engine/coach/coachConductor.round.test.ts"
T_SETS = "src/engine/recalibration/weeksSets.test.ts"
T_STORE = "src/core/state/weeksSetsHeld.store.test.ts"
T_GUARD = "src/engine/workoutGenerator/physiqueGuards.test.ts"
T_SESSION = "src/engine/workoutGenerator/physiqueSession.test.ts"
T_PHYS = "src/engine/volume/physique.test.ts"
T_CARRY = "src/engine/workoutGenerator/carry.test.ts"
T_VOLUME = "src/engine/volume/weeklyVolume.test.ts"
T_CATCH = "src/engine/planning/catchUpDay.test.ts"
T_WEEKLY = "src/engine/planning/weeklyPlan.test.ts"
T_WEEKCARRY = "src/features/plan/weekCarry.test.tsx"
T_COACHWEEK = "src/features/coach/coachWeek.test.ts"

# (name, file, old, new, tests, nth): old and new may be a list of (old, new) pairs.
MUTATIONS = [
    # The week read by the calendar (docs/research/week-reading-and-leg-weeks.md, `inLastDays`).
    ("D1 before today's workout the week still has last week's of this weekday", LAST,
     "  const first = trained ? 1 - days : -days;", "  const first = 1 - days;", [T_LAST, T_READ], None),
    ("D2 ... which today's takes the place of", LAST,
     "  const first = trained ? 1 - days : -days;", "  const first = -days;", [T_LAST], None),
    ("D3 ... once something is trained in it", LAST,
     "    (record, index) => within(index, today, tomorrow) && trainedIn(record),",
     "    (record, index) => within(index, today, tomorrow),", [T_LAST], None),
    ("D4 ... past the warm-ups", LAST,
     "    entry.sets.some((set) => set.completed && set.kind !== 'warmup'),",
     "    entry.sets.some((set) => set.completed),", [T_LAST], None),
    ("D5 the days are the device's calendar's, not so many hours", LAST,
     "  const midnight = (offset: number) => Date.parse(startOfLocalDay(addLocalDays(now, offset)));",
     "  const midnight = (offset: number) => Date.parse(now) + offset * 86_400_000;",
     [T_LAST, T_READ], None),
    ("D6 the week before has no day of the last one", LAST,
     "  const to = back === 0 ? tomorrow : midnight(first - (back - 1) * days);", "  const to = tomorrow;",
     [T_LAST, T_READ], None),
    ("D7 ... and seven days of its own", LAST,
     "  const from = midnight(first - back * days);", "  const from = midnight(first - back);",
     [T_LAST], None),
    ("D8 a workout counts on the day it was begun", LAST,
     "  const began = history.map((record) => Date.parse(record.startedAt));",
     "  const began = history.map((record) => Date.parse((record as { completedAt?: string }).completedAt ?? record.startedAt));",
     [T_LAST], None),
    ("D9 one dated after today is in no week", LAST,
     "  const tomorrow = midnight(1);", "  const tomorrow = Infinity;", [T_LAST], None),

    # Every reader of it.
    ("W1 the week's sets are counted by the calendar", VOL,
     "  for (const record of inLastDays(history, nowIso, 7, back)) {",
     "  for (const record of history.filter((one) => daysBetween(one.completedAt ?? one.startedAt, nowIso) <= 7)) {",
     [T_READ], None),
    ("W2 ... and last week's are last week's alone", VOL,
     "inLastDays(history, nowIso, 7, back)", "inLastDays(history, nowIso, 7)", [T_READ], None),
    ("W3 the two weeks the rotation reads", VOL,
     "  const recent = inLastDays(history, dayIso, 14).map((record) => ({",
     "  const recent = history.filter((one) => daysBetween(when(one), nowIso) <= 14).map((record) => ({",
     [T_READ], None),
    ("W4 a muscle is fresh from the fourth day", VOL,
     "  if (daysAgo < 4) return 1;", "  if (daysAgo < 5) return 1;", [T_READ, T_SESSION], None),
    ("W4b ... and still recovering on the second", VOL,
     "  if (daysAgo < 3) return 0.85;", "  if (daysAgo < 2) return 0.85;", [T_PHYS], None),
    ("W5 ... by the calendar", VOL,
     "    const ago = Math.max(0, localDaysBetween(record.startedAt, dayIso));", "    const ago = days;",
     [T_READ], None),
    ("W5b ... from the day it was begun", VOL,
     "localDaysBetween(record.startedAt, dayIso)", "localDaysBetween(when(record), dayIso)", [T_READ],
     None),
    ("W5c a muscle trained the day before says so, not the day itself", VOL,
     "      reasons.push(daysAgo < 1 ? 'trained today' : 'trained yesterday');",
     "      reasons.push(daysAgo < 2 ? 'trained today' : 'trained yesterday');", [T_VOLUME], None),
    ("W5d ... and one trained two days ago neither", VOL,
     "    if (daysAgo !== null && daysAgo < 2) {", "    if (daysAgo !== null && daysAgo < 3) {", [T_VOLUME],
     None),
    ("W6 the fatigue card's seven days", FATIGUE,
     "  const sessionsLast7Days = inLastDays(qualifying, nowIso, 7).length;",
     "  const sessionsLast7Days = qualifying.filter(\n    (record) =>\n      Date.parse(nowIso) - Date.parse(record.completedAt ?? record.startedAt) <= 7 * 86_400_000,\n  ).length;",
     [T_READ], None),
    ("W7 the Progress screen's last week", ANALYTICS,
     "  const lastWeek = computeWeeklyVolume(history, now, 1);",
     "  const lastWeek = computeWeeklyVolume(\n    history,\n    new Date(Date.parse(now) - 7 * 86_400_000).toISOString(),\n  );",
     [T_READ], None),
    ("W8 the coverage insight's last week", STRATEGY,
     "  const lastWeek = computeWeeklyVolume(input.history, day, 1);",
     "  const lastWeek = computeWeeklyVolume(input.history, day);", [T_READ], None),
    ("W9 ... and the two weeks it needs three workouts in", STRATEGY,
     "  const recent = inLastDays(sessions, day, 14);",
     "  const recent = sessions.filter(\n    (record) =>\n      Date.parse(input.now) - Date.parse(record.completedAt ?? record.startedAt) <= 14 * 86_400_000,\n  );",
     [T_READ], None),
    ("W10 the coach's count of the week's sessions", COACH,
     "  const doneThisWeek = inLastDays(input.history, day, 7).length;",
     "  const doneThisWeek = input.history.filter(\n    (record) =>\n      Date.parse(input.now) - Date.parse(record.completedAt ?? record.startedAt) <= 7 * DAY_MS,\n  ).length;",
     [T_COACH], None),
    ("W11 a muscle trained two days ago is out of the last two days at any minute", GEN,
     "  (exposure.daysAgoMuscle[muscle] ?? Infinity) < 2;",
     "  (exposure.daysSinceMuscle[muscle] ?? Infinity) < 2;", [T_READ], None),
    ("W12 a lift done three weeks ago is familiar at any minute", GEN,
     "ago === undefined || ago > 21 ? 0 : ago < 2 ? -8 : 6;",
     "ago === undefined || ago >= 21 ? 0 : ago < 2 ? -8 : 6;", [T_READ], None),
    ("W12b ... and one done yesterday is not picked at any hour", GEN,
     "ago === undefined || ago > 21 ? 0 : ago < 2 ? -8 : 6;",
     "ago === undefined || ago > 21 ? 0 : ago < 1 ? -8 : 6;", [T_READ], None),
    ("W13 the days to recover are the whole ones, one almost whole with them", GEN,
     "?? 7)) + 3 / 24,\n", "?? 7)),\n", [T_READ], None),
    ("W14 ... and no more than the whole ones", GEN,
     "    const readyDays = Math.floor(\n", "    const readyDays = Math.ceil(\n", [T_READ], None),
    ("W15 a workout under way past midnight stays of the day it was begun", RECAL,
     "    day: dayOfPlan(request),\n", "", [T_READ], None),
    ("W15b ... for the days since each muscle and lift", GEN,
     "  const exposure = computeExposure(history, now, day);", "  const exposure = computeExposure(history, now);",
     [T_READ], None),
    ("W17 the day's lift to push is read by the day a workout was begun", GEN,
     "  const push = pushDay({ profile, history, now: day, deload: deload !== null });",
     "  const push = pushDay({ profile, history, now, deload: deload !== null });", [T_READ], None),
    ("W17b ... the next session's place for it", GEN,
     "    if (daysToNextSession(profile, day) < PUSH_LIFT.NEXT_SESSION_DAYS) {",
     "    if (daysToNextSession(profile, now) < PUSH_LIFT.NEXT_SESSION_DAYS) {", [T_READ], None),
    ("W17c ... the day that session is on", GEN,
     "      const next = addLocalDays(day, 1);", "      const next = addLocalDays(now, 1);", [T_READ], None),
    ("W17d ... the sessions after today", GEN,
     "    ahead = sessionsAhead({ ...input, now: day }, [...history, today]);",
     "    ahead = sessionsAhead(input, [...history, today]);", [T_READ], None),
    ("W17e ... today's own work among them", GEN,
     "      plannedRecord(plain, day, { exerciseId: push.exercise.id, sets: push.extraSets }),",
     "      plannedRecord(plain, now, { exerciseId: push.exercise.id, sets: push.extraSets }),", [T_READ], None),
    ("W17f ... and what the week may take of it", GEN,
     "      history,\n      now: day,\n      ahead,\n    });\n    if (over.length > 0) {",
     "      history,\n      now,\n      ahead,\n    });\n    if (over.length > 0) {", [T_READ], None),
    ("W17g a rebuild's sessions after today", GEN,
     "    ahead ??= sessionsAhead({ ...input, now: day }, [", "    ahead ??= sessionsAhead(input, [", [T_READ], None),
    ("W17h ... and the week's most", GEN,
     "      planned: plannedWork(entries, keptIds),\n      history,\n      now: day,",
     "      planned: plannedWork(entries, keptIds),\n      history,\n      now,", [T_READ], None),
    ("W17i a lift kept takes that day's step", RECAL,
     "        now: dayOfPlan(request),\n        deload: settings.deload",
     "        now: request.timestamp,\n        deload: settings.deload", [T_READ], None),
    ("W18 the split's order gives the day its session past midnight", GEN,
     "    orderedTemplate(profile, constraints.splitOrder, day) ??",
     "    orderedTemplate(profile, constraints.splitOrder, now) ??", [T_READ], None),
    ("W18b ... with its reason", GEN,
     "    ...orderedLines(constraints.splitOrder, day, template),",
     "    ...orderedLines(constraints.splitOrder, now, template),", [T_READ], None),
    ("W18c ... and in the record", RECAL,
     "  const today = order.days.find((day) => day.day === localDayKey(dayOfPlan(request)));",
     "  const today = order.days.find((day) => day.day === localDayKey(request.timestamp));", [T_READ], None),
    ("W18d the rotation's session by the day begun", GEN,
     "      ? templateFor(profile, history, day, focus)", "      ? templateFor(profile, history, now, focus)", [T_READ], None),
    ("W18e ... and the week's leg sets it reads", GEN,
     "          legWeekSoFar(history, day, sessionLegs(profile)),\n          focus,",
     "          legWeekSoFar(history, now, sessionLegs(profile)),\n          focus,", [T_READ], None),
    ("W19 the swap sheet reads the week by the day begun", SIGNALS,
     "    muscleLoad: muscleLoads(history, profile, sources.day ?? now),",
     "    muscleLoad: muscleLoads(history, profile, now),", [T_READ], None),
    ("W19b ... which the workout gives it", ALTS,
     "          day: workoutDay(input.completed.startedAt, input.history, input.now),\n", "", [T_READ], None),

    # The day a workout is of (`workoutDay`), and what reads the week by it.
    ("W20 a workout under way is of the day it was begun", LAST,
     "    day = record.startedAt;\n  }\n  return day;", "    day = record.startedAt;\n  }\n  return now;",
     [T_LAST, T_READ], None),
    ("W20b ... until another is trained on a day after it", LAST,
     "    if (at >= dayAfter) return now;\n", "    if (at >= dayAfter) continue;\n", [T_LAST, T_READ], None),
    ("W20c ... with a set of it done", LAST,
     "    if (at <= Date.parse(day) || at > until || !trainedIn(record)) continue;",
     "    if (at <= Date.parse(day) || at > until) continue;", [T_LAST], None),
    ("W20d ... not one dated ahead", LAST,
     "    if (at <= Date.parse(day) || at > until || !trainedIn(record)) continue;",
     "    if (at <= Date.parse(day) || !trainedIn(record)) continue;", [T_LAST], None),
    ("W20e ... now while that day lasts, or where it is still to come", LAST,
     "  if (until < dayAfter) return now;\n", "", [T_LAST], None),
    ("W20f ... with the last one trained on it in it", LAST,
     "    day = record.startedAt;\n  }\n  return day;", "  }\n  return day;", [T_LAST], None),
    ("W20g ... in any order of the log", LAST,
     "    if (at <= Date.parse(day) ||", "    if (at <= Date.parse(startedAt) ||", [T_LAST], None),
    ("W21 a change reads it", RECAL,
     "): string => workoutDay(request.completed.startedAt, request.history, request.timestamp);",
     "): string => request.completed.startedAt ?? request.timestamp;", [T_READ], None),
    ("W21b ... and the swap sheet", ALTS,
     "          day: workoutDay(input.completed.startedAt, input.history, input.now),\n",
     "          day: input.completed.startedAt ?? input.now,\n", [T_READ], None),
    ("W22 the coach reads the week of the day a workout was begun", USECOACH,
     "  const day = overnight ? workoutDay(startedAt, history, now) : now;",
     "  const day = now;\n  void overnight;", [T_COACHWEEK], None),
    ("W22b ... one under way", USECOACH,
     "  const overnight = underWay && startedAt !== null", "  void underWay;\n  const overnight = startedAt !== null",
     [T_COACHWEEK], None),
    ("W22e ... begun today or yesterday", USECOACH,
     " && localDaysBetween(startedAt, now) <= 1;", ";", [T_COACHWEEK], None),
    ("W22f ... with no other trained since", USECOACH,
     "  const day = overnight ? workoutDay(startedAt, history, now) : now;",
     "  const day = overnight ? startedAt : now;", [T_COACHWEEK], None),
    ("W22c ... paused too", USECOACH,
     "  const underWay = session.status === 'active' || session.status === 'paused';",
     "  const underWay = session.status === 'active';", [T_COACHWEEK], None),
    ("W22d ... in its strategy", USECOACH,
     "  const strategy = analyzeStrategy({ history, profile, now, day, fatigue });",
     "  const strategy = analyzeStrategy({ history, profile, now, fatigue });", [T_COACHWEEK], None),
    ("W23 the coverage card counts that week's sessions", COACH,
     "  const doneThisWeek = inLastDays(input.history, day, 7).length;",
     "  const doneThisWeek = inLastDays(input.history, input.now, 7).length;", [T_COACH], None),
    ("W23b ... and those of the two weeks it waits for", COACH,
     "  const exposure = computeExposure(input.history, input.now, day);\n  if (exposure",
     "  const exposure = computeExposure(input.history, input.now);\n  if (exposure", [T_COACH], None),
    ("W23c ... and its sets", COACH,
     "  const volume = computeWeeklyVolume(input.history, day);\n  const priorities",
     "  const volume = computeWeeklyVolume(input.history, input.now);\n  const priorities", [T_COACHWEEK], None),
    ("W23d ... as the drop set's offer does", COACH,
     "    const volume = computeWeeklyVolume(input.history, day);\n    const exposure",
     "    const volume = computeWeeklyVolume(input.history, input.now);\n    const exposure", [T_COACHWEEK],
     None),
    ("W24 the strategy reads that week's sets", STRATEGY,
     "  const thisWeek = computeWeeklyVolume(input.history, day);",
     "  const thisWeek = computeWeeklyVolume(input.history, input.now);", [T_COACHWEEK], None),
    ("W24b ... and the week's before it", STRATEGY,
     "  const lastWeek = computeWeeklyVolume(input.history, day, 1);",
     "  const lastWeek = computeWeeklyVolume(input.history, input.now, 1);", [T_COACHWEEK], None),
    ("W24c ... and the workouts of two", STRATEGY,
     "  const recent = inLastDays(sessions, day, 14);", "  const recent = inLastDays(sessions, input.now, 14);",
     [T_READ], None),
    ("W16 a catch-up asks for a workout in the last fourteen days at any minute", CATCH,
     "  const recent = inLastDays(history, now, CATCH_UP.ACTIVE_DAYS).some(",
     "  const recent = history.filter((one) => Date.parse(now) - Date.parse(one.startedAt) <= CATCH_UP.ACTIVE_DAYS * 86_400_000).some(",
     [T_CATCH], None),

    # Plan and the coach read the days ahead from today's workout as it stands.
    ("A1 today is planned with the sets its week's need asks of it", WEEKLY,
     "        ...(offset === 0 && options.carry ? { carry: { ...options.carry } } : {}),\n", "", [T_WEEKLY],
     None),
    ("A2 ... and no later day", WEEKLY,
     "...(offset === 0 && options.carry ?", "...(options.carry ?", [T_WEEKLY], None),
    ("A3 ... on the Plan screen", PLANSCREEN,
     "            order,\n            carry,\n", "            order,\n", [T_WEEKCARRY], None),
    ("A4 ... and for the coach", USECOACH,
     "            carry: session.constraints.carry ?? null,\n", "", [T_WEEKCARRY], None),

    # A leg week: the most of the split's sessions in any seven days (`legWeek.ts`).
    ("L1 the most is twenty sets", RULES,
     "  legWeekSets: rule(\n    20,", "  legWeekSets: rule(\n    30,", [T_LEG, T_ORDER], None),
    ("L2 a session counts at the split's own sets, whatever was added to it", LEG,
     "  for (const muscle of LEG_WEEK_MUSCLES) sets[muscle] = Math.min(sets[muscle], session[muscle]);\n",
     "  void session;\n", [T_LEG], None),
    ("L3 a secondary muscle's sets count at half", LEG,
     "        sets[muscle] += lift.sets * INDIRECT_SET_WEIGHT;", "        sets[muscle] += lift.sets;",
     [T_LEG], None),
    ("L4 the day and the six before it", LEG,
     "const WEEK_DAYS = 7;", "const WEEK_DAYS = 6;", [T_LEG], None),
    ("L5 ... and no more", LEG, "const WEEK_DAYS = 7;", "const WEEK_DAYS = 8;", [T_LEG], None),
    ("L6 sets done alone, warm-ups apart", LEG,
     "          sets: entry.sets.filter((set) => set.completed && set.kind !== 'warmup').length,",
     "          sets: entry.sets.length,", [T_LEG], None),
    ("L7 the days are the calendar's", LEG,
     "  const midnight = (offset: number) => Date.parse(startOfLocalDay(addLocalDays(now, offset)));",
     "  const midnight = (offset: number) => Date.parse(now) + offset * 86_400_000;", [T_LEG], None),
    ("L8 a session with none of a muscle takes it past nothing", LEG,
     "    (muscle) => session[muscle] > 0 && soFar[muscle] + session[muscle] > most,",
     "    (muscle) => soFar[muscle] + session[muscle] > most,", [T_LEG], None),
    ("L9 at the most is not past it", LEG,
     "soFar[muscle] + session[muscle] > most,", "soFar[muscle] + session[muscle] >= most,", [T_LEG],
     None),
    ("L10 a day within it makes up for none past it", LEG,
     "    return sum + Math.max(0, ...LEG_WEEK_MUSCLES", "    return sum + Math.max(...LEG_WEEK_MUSCLES",
     [T_LEG], None),
    ("L11 a session past it waits for another day", GEN,
     "  const pool = split.filter((template) => !passesLegWeek(legWeek, legs(template.id), most));",
     "  const pool = split;\n  void [legWeek, legs, most];", [T_LEG], None),
    ("L12 the legs' sets on the days they were trained, in an order or not", GEN,
     "    legWeekSoFar(\n      history.filter((record) => !offRotation(record)),\n      now,\n      sessionLegs(profile),\n    ),",
     "    legWeekSoFar(rotation, now, sessionLegs(profile)),", [T_LEG, T_WEEKS], None),
    ("L13 ... a catch-up's apart, as the rotation reads them", GEN,
     "    legWeekSoFar(\n      history.filter((record) => !offRotation(record)),\n      now,\n      sessionLegs(profile),\n    ),",
     "    legWeekSoFar(history, now, sessionLegs(profile)),", [T_LEG], None),
    ("L14 the day's own choice reads the week's leg sets", GEN,
     "          legWeekSoFar(history, day, sessionLegs(profile)),\n          focus,",
     "          { quads: 0, hamstrings: 0, glutes: 0 },\n          focus,", [T_LEG], None),
    ("L15 no order of the sessions crowds a leg week past it", ORDER,
     "    if (setsPastLegWeek(legsBefore, moved, mostLegs) > pastLegs) continue;\n", "", [T_ORDER],
     None),
    ("L16 ... with the days before in it", ORDER,
     "  const legsBefore = legDaysTo(\n    history.filter((record) => !offRotation(record)),\n    now,\n    sessionOf,\n  );",
     "  const legsBefore: LegDay[] = [];", [T_ORDER], None),
    ("L16b ... a catch-up's apart", ORDER,
     "    history.filter((record) => !offRotation(record)),\n    now,\n    sessionOf,\n",
     "    [...history],\n    now,\n    sessionOf,\n", [T_ORDER], None),
    ("L17 a split with one session without the legs has no most", GEN,
     "  return without.length > 1 ? RULES.legWeekSets.value : Infinity;",
     "  return without.length > 0 ? RULES.legWeekSets.value : Infinity;", [T_LEG], None),

    # The sets the week's need gave, held back by a hard start over the plan (`easeLaid`).
    ("H1 a hard start holds back the sets the week's need gave", RECAL,
     "  const lost = weeksSetsOff(held, (entry) => dropCarried(entry, isDone));",
     "  const lost = new Set<string>();", [T_SETS, T_STORE], None),
    ("H2 ... before its ease, which takes a set of the lift's own alone", RECAL,
     [("  const lost = weeksSetsOff(held, (entry) => dropCarried(entry, isDone));\n", ""),
      ("  const said = lost.size > 0 || sayCarried(held);\n  const eased = easeTheRest(said ? held : workout, request, constraints);\n",
       "  const eased = cloneWorkout(easeTheRest(held, request, constraints));\n  const lost = weeksSetsOff(eased, (entry) => dropCarried(entry, isDone));\n")],
     None, [T_SETS], None),
    ("H2b ... and the plan's line goes where the change took their last lift", RECAL,
     "  const said = lost.size > 0 || sayCarried(held);", "  const said = lost.size > 0;", [T_SETS], None),
    ("H3 ... with the plan kept on the lift, those sets marked", RECAL,
     "    findEntry(eased, id).entry.eased = recordOf(plan.entry, plan.block);", "    void plan;",
     [T_SETS], None),
    ("H4 the record marks the week's sets", RECAL,
     "    ...weeksMarks(entry),\n    ...(entry.progression", "    ...(entry.progression", [T_SETS, T_STORE],
     None),
    ("H5 a record given back marks them again", RECAL,
     "    Object.assign(entry, weeksMarks(was));\n", "", [T_SETS, T_STORE], None),
    ("H5b ... only with the sets they are among", RECAL,
     "  if (was.sets) {\n    entry.sets = was.sets.map(cloneSet);\n    Object.assign(entry, weeksMarks(was));\n  }\n",
     "  if (was.sets) entry.sets = was.sets.map(cloneSet);\n  Object.assign(entry, weeksMarks(was));\n",
     [T_SETS], None),
    # H6 is retired: a check-in that hands on the plan with the ease laid over it gives the same
    # workout, copy and words, as a lift with its record is not eased again (`easeTheRest`).
    ("H7 the hard start is told to the plan, not to the plan laid over", RECAL,
     "        ...base,\n        constraints,\n        prefix: trigger.low",
     "        ...base,\n        workout,\n        constraints,\n        prefix: trigger.low",
     [T_SETS, T_GUARD], None),
    ("H8 the day's gate no longer reads the hard start", RECAL,
     "      constraints.deload !== null ||\n      (dayAdjust(constraints)",
     "      constraints.deload !== null ||\n      constraints.badStart === true ||\n      (dayAdjust(constraints)",
     [T_SETS], None),
    ("H9 a lift under way as it came gives its own up for good", RECAL,
     "    return keeps ? dropCarried(entry, isDone) : dropMoved(entry, isDone);",
     "    return dropMoved(entry, isDone);", [T_SETS], None),
    ("H9b ... and one paired with it", RECAL,
     "entry.eased?.kept === true || block.entries.some((one) => begun.has(one.id));",
     "entry.eased?.kept === true || begun.has(entry.id);", [T_SETS], None),
    ("H10 ... as does one keeping an ease", RECAL,
     "    const keeps = entry.eased?.kept === true || block", "    const keeps = block", [T_SETS], None),
    ("H11 a set moved for the Physique Goal goes home for good", RECAL,
     "    return keeps ? dropCarried(entry, isDone) : dropMoved(entry, isDone);",
     "    return keeps ? dropCarried(entry, isDone) : 0;", [T_GUARD], None),
    ("H11b a set that keeps a lift at its fewest is the lift's own", RECAL,
     "    if (fewerOfTheWeeks(held, entry, fewestLeft(entry, held.blocks) - own)) owned = true;\n",
     "    void own;\n", [T_SETS], None),
    ("H11d ... the slot's fewest, with the sets done before a lift came in", RECAL,
     "    if (fewerOfTheWeeks(held, entry, fewestLeft(entry, held.blocks) - own)) owned = true;\n",
     "    if (fewerOfTheWeeks(held, entry, setFloor(entry.role) - own)) owned = true;\n", [T_SETS], None),
    ("H11e ... three on a main strength lift", RECAL,
     "  return Math.max(1, setFloor(entry.role) - did);", "  return Math.max(1, 2 - did);", [T_SETS], None),
    ("H11g ... never none", RECAL,
     "  return Math.max(1, setFloor(entry.role) - did);", "  return Math.max(0, setFloor(entry.role) - did);",
     [T_SETS], None),
    ("H11h ... every lift that stopped in the place counted", RECAL,
     "  const did = stoppedBefore(blocks, entry).reduce(", "  const did = stoppedBefore(blocks, entry).slice(-1).reduce(",
     [T_SETS], None),
    ("H11i ... and no ramp of it", RECAL,
     "    (sum, lift) => sum + lift.sets.filter((set) => set.kind === 'working').length,\n    0,\n  );\n  return Math.max(1, setFloor",
     "    (sum, lift) => sum + lift.sets.length,\n    0,\n  );\n  return Math.max(1, setFloor", [T_SETS], None),
    ("H11f a lift that stopped is left as it was", RECAL,
     "    if (!hardStart || isStopped(entry)) return 0;", "    if (!hardStart) return 0;", [T_SETS], None),
    ("H11c ... said where nothing else went", RECAL,
     "  return owned || lost.size > 0 ? held : workout;", "  return lost.size > 0 ? held : workout;",
     [T_SETS], None),
    ("H12 the change says they wait", RECAL,
     "      notes: weeksSetsWait(shown, outcome.workout, next)\n        ? [...(outcome.notes ?? []), CARRY_HELD]\n        : outcome.notes,",
     "      notes: outcome.notes,", [T_SETS, T_STORE], None),
    ("H13 ... once, not at every change after", RECAL,
     "    if (!entry.carried || !left) return false;", "    if (!left) return false;", [T_SETS], None),
    ("H13c ... nor of a lift the lifter leaves out", RECAL,
     "    if (!entry.carried || !left) return false;", "    if (!entry.carried) return false;\n    if (!left) return true;",
     [T_SETS], None),
    ("H13b ... and never of one that stays as the lift's own", RECAL,
     "      (now?.carried ?? 0) < (left.carried ?? 0) &&\n      (now ? workingSets(now).length : 0) < workingSets(left).length\n",
     "      (now?.carried ?? 0) < (left.carried ?? 0)\n", [T_SETS], None),
    ("H14 the lines go with the sets held back", RECAL,
     "  if (lost.size > 0) sayCarried(workout);\n", "", [T_SETS], None),
    ("H14b ... and the block's rounds", RECAL,
     "    for (const entry of fewer) lost.add(entry.id);\n    syncRounds(block);\n    relabel(block);\n",
     "    for (const entry of fewer) lost.add(entry.id);\n", [T_SETS], None),
    ("H15 ... and come back with them at the next change", RECAL,
     "  if (weeks) sayCarried(bare);\n", "", [T_SETS], None),
    ("H16 ... and on a saved copy", RECAL,
     "  sayCarried(plan);\n  return withoutEase(plan);", "  return withoutEase(plan);", [T_SETS], None),
    ("H16b ... with the room its own length leaves", RECAL,
     "  sayCarried(plan);\n  return withoutEase(plan);",
     "  const own = plan.duration;\n  plan.duration = workout.duration;\n  sayCarried(plan);\n  plan.duration = own;\n  return withoutEase(plan);",
     [T_SETS], None),
    ("H16c ... as many as it holds, a lift that stopped left out", RECAL,
     "  sayCarried(plan);\n  return withoutEase(plan);",
     "  if (allEntries(workout.blocks).some((one) => one.eased?.carried !== undefined)) sayCarried(plan);\n  return withoutEase(plan);",
     [T_SETS], None),
    ("H16d ... those of what came in for it marked, after its sets done", TYPES,
     "    return [{ ...block, entries: [marked({ ...entry, sets })], rounds }];",
     "    return [{ ...block, entries: [{ ...entry, sets }], rounds }];", [T_SETS], None),
    ("H16e ... after a ramp of it", TYPES,
     "    if (carried === 0 || !last) return [{ ...block, entries: [marked(entry)] }];",
     "    if (carried === 0 || !last) return [block];", [T_SETS], None),
    ("H16f ... in a pair", TYPES,
     "      return [{ ...block, entries: live.map(marked) }];", "      return [{ ...block, entries: live }];",
     [T_SETS], None),
    ("H16g ... no more than it holds over the slot's own", TYPES,
     "  const carried = Math.min(given, roundsOf(entry) - own);", "  const carried = given;", [T_SETS], None),
    ("H16i ... nor more than that lift had", TYPES,
     "  const carried = Math.min(given, roundsOf(entry) - own);", "  const carried = roundsOf(entry) - own;",
     [T_SETS], None),
    ("H16h ... with the muscles they are for", TYPES,
     "  return { ...entry, carried, ...(was.carriedFor ? { carriedFor: [...was.carriedFor] } : {}) };",
     "  return { ...entry, carried };", [T_SETS], None),
    ("H17 ... the plan's line in its place", GEN,
     "at >= 0 ? at : after >= 0 ? after + 1 : reasons.length", "at >= 0 ? at : reasons.length",
     [T_SETS], None),
    ("H18 what comes in for a lift keeps the marks its record had", RECAL,
     "?? recordOf(entry, block)), ...weeks, kept: true };", "?? recordOf(entry, block)), kept: true };",
     [T_SETS], None),
    ("H18b ... but where a count was set by hand", RECAL,
     "plan && entry.eased && !entry.manual?.sets ? weeksMarks(entry.eased) : {};",
     "plan && entry.eased ? weeksMarks(entry.eased) : {};", [T_SETS], None),
    ("H19 a mark that cannot be read goes alone, on the record", WSCHEMA,
     "  carried: CarriedSchema,\n  carriedFor: CarriedForSchema,\n  // Under way", "  // Under way",
     [T_SETS], None),

    ("H20 a lift whose muscles cannot be read says nothing of them", GEN,
     "  (entry.carried ?? 0) > 0 && carriedMuscles(entry).length > 0;", "  (entry.carried ?? 0) > 0;",
     [T_SETS], None),
    ("H20b ... nor one that works none of them", GEN,
     "  return (entry.carriedFor ?? []).filter((muscle) => works.includes(muscle));",
     "  return (entry.carriedFor ?? []).filter((muscle) => works.length > 0 || works.includes(muscle));",
     [T_SETS], None),
    ("H21 ... and a line an older copy left broken goes", GEN,
     "more for the .*, which this week is short of\\.$/;", "more for the .+, which this week is short of\\.$/;",
     [T_SETS], None),
    ("H22 a deload week holds them back at the next change", RECAL,
     "      constraints.deload !== null ||\n      (dayAdjust(constraints)", "      (dayAdjust(constraints)",
     [T_SETS], None),

    # A set logged out of order.
    ("O1 any set still to do may be one of the week's, whichever was done first", GEN,
     "  entry.sets.filter(\n    (set) => set.kind === 'working' && set.tier !== 'top' && !isDone(entry.id, set.index),\n  );",
     "  ((working) =>\n    working.slice(working.map((set) => isDone(entry.id, set.index)).lastIndexOf(true) + 1))(\n    entry.sets.filter((set) => set.kind === 'working' && set.tier !== 'top'),\n  );",
     [T_SETS, T_GUARD], None),
    ("O2 ... never the top set", GEN,
     "    (set) => set.kind === 'working' && set.tier !== 'top' && !isDone(entry.id, set.index),",
     "    (set) => set.kind === 'working' && !isDone(entry.id, set.index),", [T_SETS, T_GUARD], None),
    ("O3 ... never one done", GEN,
     "    (set) => set.kind === 'working' && set.tier !== 'top' && !isDone(entry.id, set.index),",
     "    (set) => set.kind === 'working' && set.tier !== 'top',", [T_SETS], None),
    ("O4 ... the last of them first", GEN,
     "    const last = toDo.pop();", "    const last = toDo.shift();", [T_SETS, T_CARRY], None),
    ("O5 the moved sets a stopped lift has still to do go home", GEN,
     "  dropMoved(entry, isDone);\n  // A lift owes", "  // A lift owes", [T_GUARD], None),
    ("O6 ... the links of those it did kept", GEN,
     "  const kept = from.slice(0, from.length - went);", "  const kept: string[] = [];", [T_GUARD], None),

    ("O7 the moved sets to come are no more than the sets still to do", GEN,
     "    entry.carried ?? 0,\n    givenToDo(entry, isDone).length,\n", "    entry.carried ?? 0,\n",
     [T_SETS], None),
    ("O8 a lift stopped part done counts what it still holds in its line", RECAL,
     "  sayCarried(settled);\n  return settled;", "  return settled;", [T_SETS], None),

    # A pinned lift on an easier or a harder day (`settleKept`).
    ("P1 a pinned lift's own count is set from its own sets", RECAL,
     "    const holds = entry.carried ?? 0;",
     "    const holds = Math.min(entry.carriedFrom?.length ?? 0, entry.carried ?? 0);",
     [T_SETS, T_STORE], None),
    ("P2 a harder day counts them toward the sets it asks, as before", RECAL,
     "          ? Math.max(after.sets - weeks, working)", "          ? Math.max(after.sets, working)",
     [T_SETS], None),
    ("P3 ... but for one moved for the Physique Goal, its giver's", RECAL,
     "    const weeks = Math.max(0, holds - (entry.carriedFrom?.length ?? 0));", "    const weeks = holds;",
     [T_SETS], None),

    # A count set by hand (`withoutHeldSets`, `fewerOfTheWeeks`).
    ("B1 a set added by hand under a hard start counts from what it leaves", RECAL,
     "        withoutHeldSets(workout, entry, request);\n      }\n      while (trigger.workingDelta > 0",
     "      }\n      while (trigger.workingDelta > 0", [T_SETS], None),
    ("B1b ... on a day with no hard start, on top of the week's", RECAL,
     "  if (!request.constraints.badStart) return;\n", "", [T_SETS], None),
    # B2 is retired with the call it took out: a set taken off by hand takes the week's first (B4).
    ("B3 ... and the harder variation's set", RECAL,
     "      if (addSet) withoutHeldSets(workout, entry, request);\n", "", [T_SETS], None),
    ("B4 a set taken off by hand is one of the week's first", RECAL,
     "        fewerOfTheWeeks(workout, entry, before - working());\n", "", [T_SETS], None),
    ("B5 ... and the lines say what is left", RECAL,
     "    else delete entry.carriedFrom;\n  }\n  sayCarried(workout);\n", "    else delete entry.carriedFrom;\n  }\n",
     [T_SETS], None),
    ("B5b ... with no muscle left for none", RECAL,
     "    delete entry.carried;\n    delete entry.carriedFor;\n  }\n  const from",
     "    delete entry.carried;\n  }\n  const from", [T_SETS], None),
    ("B6 ... one moved for the Physique Goal off for good", RECAL,
     "    if (giver.gave?.to === entry.id && from.indexOf(giver.id) >= left) delete giver.gave;\n",
     "    void giver;\n", [T_SETS, T_GUARD], None),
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
