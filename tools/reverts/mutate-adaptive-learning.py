"""What the app learns from the lifter's own log (2026-12-25, docs/reports/adaptive-learning.md): the weeks
really trained, one number for the lifter's recovery, the session's rating, a stalled lift's step, the
changes they keep making, and the lifts the plan picks. Revert each part alone, run its tests, expect a
failure, restore. Prints KILLED (a test failed) or SURVIVED (every test still passed).

  python mutate-adaptive-learning.py --repo=PATH            run every entry in a copy of the repository
  python mutate-adaptive-learning.py --repo=PATH A1 P3      run the entries whose names start with these
  python mutate-adaptive-learning.py --repo=PATH --check    only check that every anchor is found once
  python mutate-adaptive-learning.py --repo=PATH --bail     stop each entry at its first failed test

The table below is data: nothing in it runs. It is written from table_adaptive_learning.txt: edit the
.txt, then run table_adaptive_learning.py.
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
CATCH = "src/engine/planning/catchUp.ts"
WEEK = "src/engine/planning/weekModel.ts"
AHEAD = "src/engine/planning/weeksAhead.ts"
WPLAN = "src/engine/planning/weeklyPlan.ts"
ORDER = "src/engine/planning/splitOrder.ts"
PUSH = "src/engine/planning/pushLift.ts"
DELOAD = "src/engine/planning/deload.ts"
RECOV = "src/engine/recovery/recovery.ts"
PROG = "src/engine/progression/progression.ts"
ROLES = "src/engine/progression/roles.ts"
OWN = "src/engine/progression/ownSettings.ts"
MARKS = "src/core/state/ownMarks.ts"
AWAY = "src/engine/planning/turnedAway.ts"
SWAPS = "src/engine/planning/lastingSwaps.ts"
PLANNED = "src/engine/workout/planned.ts"
STALL = "src/engine/strategy/plateau.ts"
COACH = "src/engine/coach/coachConductor.ts"
STRAT = "src/engine/strategy/strategy.ts"
VARIETY = "src/engine/strategy/variety.ts"
GEN = "src/engine/workoutGenerator/generate.ts"
PLACE = "src/engine/workoutGenerator/physiquePlace.ts"
GIVEN = "src/engine/workoutGenerator/setGiven.ts"
RECAL = "src/engine/recalibration/recalibrate.ts"
WTYPES = "src/engine/workout/types.ts"
WSCHEMA = "src/engine/workout/workoutSchema.ts"
RSCHEMA = "src/core/validation/workoutRecord.ts"
RECORD = "src/core/state/workoutRecordBuilder.ts"
SESSION = "src/core/state/session.ts"
STORE = "src/core/state/appStore.ts"
RESETS = "src/engine/learned/resets.ts"
LEARNED = "src/engine/learned/learned.ts"
RULES = "src/engine/rules/ruleTable.ts"
NOTE = "src/features/today/dayNote.ts"
TODAY = "src/features/today/TodayScreen.tsx"
TEXT = "src/features/profile/physiqueText.ts"
HOOK = "src/features/profile/usePlannedSets.ts"
PLAN = "src/features/plan/PlanScreen.tsx"

T_ATT = "src/engine/planning/attendance.test.ts"
T_WEEKS = "src/engine/planning/weeksAhead.test.ts"
T_RECOV = "src/engine/recovery/recovery.learned.test.ts"
T_EARLIER = "src/engine/recovery/recoveryWindows.earlier.test.ts"
T_RATING = "src/engine/progression/progression.rating.test.ts"
T_OWN = "src/engine/progression/ownSettings.test.ts"
T_MARKS = "src/core/state/ownMarks.test.ts"
T_AWAY = "src/engine/planning/turnedAway.test.ts"
T_SWAPS = "src/engine/planning/lastingSwaps.test.ts"
T_STALL = "src/engine/strategy/plateau.test.ts"
T_POLICY = "src/engine/coach/coachPolicy.test.ts"
T_COACH = "src/engine/coach/coachConductor.placeAndDeload.test.ts"
T_STRAT = "src/engine/strategy/strategy.test.ts"
T_VARIETY = "src/engine/strategy/variety.test.ts"
T_PICK = "src/engine/workoutGenerator/ownRecord.test.ts"
T_CARRY = "src/engine/workoutGenerator/carry.test.ts"
T_PLACE = "src/engine/workoutGenerator/physiquePlace.test.ts"
T_GIVEN = "src/engine/workoutGenerator/setGiven.test.ts"
T_ASKED = "src/engine/workoutGenerator/asked.test.ts"
T_TAB = "src/features/plan/ownDays.screens.test.tsx"
T_CHANGES = "src/core/state/appStore.ownChanges.test.ts"
T_TRIAL = "src/core/state/appStore.coachTrial.test.ts"
T_STORE = "src/core/state/appStore.coach.test.ts"
T_LEARNED = "src/engine/learned/learned.test.ts"
T_NOTE = "src/features/today/dayNote.test.tsx"
T_TODAY = "src/features/today/dayNote.screens.test.tsx"
T_EDITOR = "src/features/profile/editors/PhysiqueEditor.test.tsx"
T_HOOK = "src/features/profile/usePlannedSets.test.tsx"
T_SETS = "src/engine/recalibration/askedSets.test.ts"
T_WEEKSETS = "src/engine/recalibration/weeksSets.test.ts"
T_GPUSH = "src/engine/workoutGenerator/generate.push.test.ts"
T_DELOAD_TAB = "src/features/plan/planBalanceReset.screens.test.tsx"

# (name, file, old, new, tests, nth): old and new may be a list of (old, new) pairs.
MUTATIONS = [
    # The weeks really trained (attendance.ts).
    ("A1 the last eight weeks are read, no more", ATT,
     "    .slice(0, ATTENDANCE.WEEKS);", ";", [T_ATT], None),
    ("A2 a week begun from none says nothing: the lifter's first, or a comeback's", ATT,
     "week < thisWeek && goesOn(week) && since", "week < thisWeek && since", [T_ATT], None),
    ("A3 the weeks start after the schedule was set", ATT,
     "[profile.schedule.since, resets?.attendance]", "[resets?.attendance]", [T_ATT], None),
    ("A4 ... and after a reset", ATT,
     "[profile.schedule.since, resets?.attendance]", "[profile.schedule.since]", [T_ATT], None),
    ("A5 this week is not read", ATT,
     "week < thisWeek && goesOn(week)", "goesOn(week)", [T_ATT], None),
    ("A6 a workout with nothing trained is no session", ATT,
     "    if (!trainedIn(record)) continue;\n", "", [T_ATT], None),
    ("A7 the newer weeks count more", ATT,
     "0.5 ** ((week.ago - 1) / ATTENDANCE.HALVES)", "1", [T_ATT], None),
    ("A8 the schedule counts as a week kept", ATT,
     "sum + week.weight, ATTENDANCE.KEPT)", "sum + week.weight, 0)", [T_ATT], None),
    ("A9 one week says nothing", ATT,
     "    if (weeks.length < ATTENDANCE.LEAST) return 1;\n", "", [T_ATT], None),
    ("A10 only the sessions after today are read", ATT,
     "after === null || day > after", "after === null || day >= after", [T_ATT], None),
    ("A11 ... by the weekday asked", ATT,
     "week.days.filter((day) => after === null || day > after).length", "week.days.length", [T_ATT], None),
    ("A12 the usual week is read to the half", ATT,
     "Math.round(likely * 2) / 2", "likely", [T_ATT], None),
    ("A13 a week plans no more than the sessions set", ATT,
     "Math.min(weeklyFrequency, availableDays.length)", "availableDays.length", [T_ATT, T_WEEKS], None),
    ("A14 a day of one's own takes the place of the ticked one no longer trained", ATT,
     "    (ticked) => own.find(({ instead }) => instead === ticked)?.day ?? ticked,", "    (ticked) => ticked,", [T_ATT], None),
    ("A15 a day of one's own is read from the latest four weeks", ATT,
     "SCHEDULE_FIT.LOOK_BACK_WEEKS).slice(0, SCHEDULE_FIT.WEEKS);", "SCHEDULE_FIT.LOOK_BACK_WEEKS);", [T_ATT], None),
    ("A16 ... trained in three of them", ATT,
     "latest.filter((week) => week.days.includes(index)).length >= SCHEDULE_FIT.REGULAR_IN", "latest.filter((week) => week.days.includes(index)).length >= 1", [T_ATT], None),
    ("A17 ... and never one that is ticked", ATT,
     "      !profile.schedule.availableDays.includes(weekday) &&\n", "", [T_ATT], None),
    ("A18 it gets a session only where the week has one left", ATT,
     "  return trained + toCome <= planned - 0.5;", "  return true;", [T_ATT], None),
    # A19 went (the round's review): a day already trained is a second workout's, asked before.
    ("A20 ... the sessions to come at how often they are made", ATT,
     "    Math.max(0, Math.min(ticked.length, planned - trained)),\n    WEEKDAYS.indexOf(today),\n  ).reduce((sum, chance) => sum + chance, 0);",
     "    Math.max(0, Math.min(ticked.length, planned - trained)),\n    WEEKDAYS.indexOf(today),\n  ).length;", [T_ATT], None),
    ("A52 ... the first of two such days has the one open", ATT,
     "  const { ticked } = laterDays(profile, history, now, resets);",
     "  const later = laterDays(profile, history, now, resets);\n  const ticked = [...later.ticked, ...later.own];", [T_ATT], None),
    ("A21 a day of one's own is no catch-up", CATCH,
     "return recent && !standsIn(profile, history, now, resets) ? 'catch-up' : null;",
     "return recent ? 'catch-up' : null;", [T_ATT], None),
    ("A22 a doubtful session counts for less in the week's need", WEEK,
     "credit(muscles, entry.exerciseId, sets * chance, 'planned');",
     "credit(muscles, entry.exerciseId, sets, 'planned');", [T_ATT], None),
    ("A23 ... today's own whole", WEEK,
     "const chance = own ? 1 : (likely[later.indexOf(date)] as number);",
     "const chance = likely[later.indexOf(date)] ?? 0.5;", [T_ATT, "src/engine/planning/weekModel.test.ts"], None),
    ("A24 ... read after today", WEEK,
     "    WEEKDAYS.indexOf(localWeekday(now)),\n  );", "    null,\n  );", [T_ATT], None),
    ("A25 a forecast is read at the sessions usually made", ATT,
     "    ...usualWeek(weeks, sessionsAWeek(profile), besides.length),",
     "    made: sessionsAWeek(profile),\n    of: sessionsAWeek(profile),", [T_WEEKS], None),
    ("A26 ... a half a week by turns", AHEAD,
     "Math.round(made * (whole + 1)) - Math.round(made * whole)", "Math.round(made)", [T_WEEKS], None),
    ("A27 ... and its days are never read as the lifter's own", AHEAD,
     "focus, swaps, order, attended }", "focus, swaps, order }", [T_WEEKS], None),
    ("A28 the day's line says it is one of theirs", NOTE,
     "      text: own\n        ? `You train most ${dayName(own)}s, so today is one of this week’s sessions.`\n        : 'Not one of your training days.',",
     "      text: 'Not one of your training days.',", [T_NOTE], None),
    ("A29 ... on Today", TODAY,
     "dayNoteOf(session, ticked, own ? weekday : null)", "dayNoteOf(session, ticked, null)", [T_TODAY], None),
    ("A30 the physique's numbers say the week they are read at", TEXT,
     "    : usual.made < usual.of\n", "    : usual.made < 0\n", [T_EDITOR], None),
    ("A31 ... where fewer are made than planned, or at another length", TEXT,
     "    !usual ||\n    (usual.made === usual.of &&\n      usual.days.every(({ minutes }) => minutes === typicalDurationMinutes));",
     "    !usual;", [T_EDITOR], None),
    ("A32 ... from the log", HOOK,
     "    usual: weekReadAt(first),", "    usual: null,", [T_HOOK, T_EDITOR], None),
    ("A33 the store's catch-up reads a reset of the weeks", STORE,
     "catchUpKind(profile, history, now, this.state.learnedResets)", "catchUpKind(profile, history, now)",
     ["src/core/state/appStore.attendance.test.ts"], None),
    ("A34 ... of the last eight weeks, not of before a break", ATT,
     "weeks.filter((week) => week.ago <= SCHEDULE_FIT.LOOK_BACK_WEEKS)", "weeks", [T_ATT], None),
    ("A40 the ticked day it takes the place of is missed in three of them", ATT,
     "latest.filter((week) => !week.days.includes(index)).length >= SCHEDULE_FIT.REGULAR_IN", "latest.filter((week) => !week.days.includes(index)).length >= 1", [T_ATT], None),
    ("A41 ... the nearest of those", ATT,
     "      (a, b) => Math.abs(at(a) - at(day)) - Math.abs(at(b) - at(day)),", "      () => 0,", [T_ATT], None),
    ("A42 ... and one ticked day for each", ATT,
     "    if (instead) seldom.splice(seldom.indexOf(instead), 1);\n", "", [T_ATT], None),
    ("A43 the plan says where a day moved", ATT,
     "  if (gone.length === 0) return null;\n", "  return null;\n", [T_ATT, T_LEARNED, T_TAB], None),
    ("A44 the sessions to come today are on the days really trained", ATT,
     "  const usual = daysPlanned(profile, history, now, resets);\n  const after", "  const usual = profile.schedule.availableDays;\n  const after", [T_ATT], None),
    ("A53 a day that stands in for another has a session while the week has one open", ATT,
     "  return [...ticked, ...own.slice(0, Math.max(0, open))];", "  return [...ticked, ...own];", [T_ATT], None),
    ("A54 ... today's counted, made or not yet", ATT,
     "    held.add(today);\n", "", [T_ATT], None),
    ("A55 ... and the ticked ones to come before it", ATT,
     "sessionsAWeek(profile) - held.size - ticked.length;", "sessionsAWeek(profile) - held.size;", [T_ATT], None),
    ("A56 ... and those trained on a day of no plan", ATT,
     "  const held = trainedThisWeek(history, now);\n",
     "  const held = new Set(\n    [...trainedThisWeek(history, now)].filter((day) => profile.schedule.availableDays.includes(day)),\n  );\n", [T_ATT], None),
    ("A45 the week ahead is planned on the days really trained", ATT,
     "  const later = new Set(daysPlanned(profile, history, now, resets));\n  return (ahead)", "  const later = new Set(profile.schedule.availableDays);\n  return (ahead)", [T_ATT], None),
    ("A57 ... this week's as the week has room for them", ATT,
     "  const thisWeek = new Set(daysToCome(profile, history, now, resets));", "  const thisWeek = new Set(daysPlanned(profile, history, now, resets));",
     [T_ATT], None),
    ("A58 ... the next's as it always has them", ATT,
     "localWeekKey(date) === localWeekKey(now) ? thisWeek : later;", "thisWeek;", [T_ATT], None),
    ("A46 ... today among them, where it is one of theirs", WPLAN,
     "    standsIn(profile, history, now, resets);", "    false;", [T_ATT, T_TAB], None),
    ("A47 what the week still holds is read on them", WEEK,
     "  const later = new Set(daysToCome(profile, history, now, resets));", "  const later = new Set(profile.schedule.availableDays);", [T_ATT], None),
    ("A59 ... and as the week has room for them", WEEK,
     [("  daysToCome,\n", "  daysPlanned,\n"), ("new Set(daysToCome(", "new Set(daysPlanned(")], None, [T_ATT], None),
    ("A48 ... today among them", WEEK,
     "    standsIn(profile, history, now, resets);", "    false;", [T_ATT], None),
    ("A49 ... and the weeks after it", ATT,
     "    days: WEEKDAYS.filter((day) => planned.includes(day) || besides.includes(day)).sort(",
     "    days: WEEKDAYS.filter((day) => profile.schedule.availableDays.includes(day)).sort(", [T_ATT, T_WEEKS], None),
    ("A50 a split's order with no session for today is read again", ORDER,
     "  if (planned[0]?.offset === 0 && !ahead.some((day) => day.day === localDayKey(now))) return null;\n", "", [T_ATT], None),
    ("A51 the Plan tab says where a day moved", PLAN,
     "        {movedDays ? (", "        {null ? (", [T_TAB], None),

    # One number for the lifter's recovery (recovery.ts).
    ("R1 eight lifts done early, before anything moves", RECOV,
     "early >= LEARNING.LEAST && earlyDays", "earlyDays", [T_RECOV], None),
    ("R30 ... on three days at least", RECOV,
     " && earlyDays.size >= LEARNING.LEAST_DAYS;", ";", [T_RECOV], None),
    ("R2 a day ill or after a short night is left out", RECOV,
     "    if (!(start >= from) || offDay(record)) continue;\n    for (", "    if (!(start >= from)) continue;\n    for (", [T_RECOV], None),
    ("R3 a reset leaves out what came before it", RECOV,
     "  let from = resets?.recovery ? Date.parse(resets.recovery) : -Infinity;", "  let from = -Infinity;", [T_RECOV], None),
    # R4 went (the round's review): a first set is read at three in reserve or fewer, so it was hard.
    ("R5 a set is read against the same ask alone", RECOV,
     "      .filter((earlier) => earlier.ask === read.ask)\n", "", [T_RECOV], None),
    ("R6 the last half year is read", RECOV,
     "      if (readings.length === 0) from = Math.max(from, start - LEARNING.WEEKS * 7 * DAY_MS);\n", "", [T_RECOV], None),
    ("R7 the window with the most still to run counts", RECOV,
     "if (least === null || run < least) least = run;", "least = run;", [T_RECOV, T_EARLIER], None),
    ("R8 few readings move it little", RECOV,
     " +\n      (Math.log(factor) / SPREAD) ** 2", "", [T_RECOV], None),
    ("R9 the level all of them share is read with it", RECOV,
     "    const own = (NOISE / LEVEL) ** 2;", "    const own = 1e9;", [T_RECOV], None),
    ("R10 one reading counts no further than the furthest", RECOV,
     "Math.min(1 + FURTHEST, Math.max(1 - FURTHEST, reading.share))", "reading.share", [T_RECOV], None),
    ("R11 the factor is rounded to an eighth", RECOV,
     "Math.round(Math.exp(sum / all) * STEPS) / STEPS", "Math.exp(sum / all)", [T_RECOV], None),
    ("R12 no more than a quarter shorter", RECOV,
     "Math.max(LEARNING.LEAST_SHARE, factor)", "factor", [T_RECOV], None),
    ("R13 no more than half longer", RECOV,
     "Math.min(LEARNING.MOST_SHARE, Math.max(", "Math.max(0, Math.max(", [T_RECOV], None),
    ("R14 the windows move by it", RECOV,
     "withinBounds(Math.round(window.prior * learned.factor), window.prior)", "withinBounds(window.prior, window.prior)", [T_RECOV], None),
    ("R15 ... from the estimate, never from a window already moved", RECOV,
     "Math.round(window.prior * learned.factor)", "Math.round(window.hours * learned.factor * learned.factor)", [T_RECOV], None),
    ("R16 a lift is rested where its windows are over", RECOV,
     "  return run === null || run >= 1;", "  return true;", [T_RECOV, T_EARLIER], None),
    ("R17 the page counts lifts done early apart", RECOV,
     "const early = readings.filter((reading) => reading.run < 1).length;", "const early = readings.length;", [T_RECOV], None),

    # The lifter's rating of a session (progression.ts).
    ("P1 a rating is read from the record", PROG,
     "    ...(effort === 'too-easy' || effort === 'too-hard' ? { rated: effort } : {}),\n", "", [T_RATING], None),
    ("P2 too hard: a weight that would go up is lifted once more", PROG,
     "easy || (run >= needed && (!hard || atThisLoad(met) >= needed + RULES.ratedHardMore.value));",
     "easy || run >= needed;", [T_RATING], None),
    ("P3 ... and then moves", PROG,
     "(!hard || atThisLoad(met) >= needed + RULES.ratedHardMore.value)", "!hard", [T_RATING], None),
    ("P4 ... and takes no step up of habit instead", PROG,
     "  if (target.ratedHold && bias.steps > 0) return target;\n", "", [T_RATING], None),
    ("P5 ... nor a set more", PROG,
     "!strength && !hard && consecutiveTop >= 2 ? 1 : 0", "!strength && consecutiveTop >= 2 ? 1 : 0", [T_RATING], None),
    ("P6 too easy: a lift with a rep to spare waits for no second session", PROG,
     "  const easy = light && spareReps(last) >= RULES.ratedEasySpare.value;", "  const easy = false;", [T_RATING], None),
    ("P7 ... and one with none does", PROG,
     "  const easy = light && spareReps(last) >= RULES.ratedEasySpare.value;", "  const easy = light;", [T_RATING], None),
    ("P8 ... never without the rating", PROG,
     "  const easy = light && spareReps(last) >= RULES.ratedEasySpare.value;",
     "  const easy = spareReps(last) >= RULES.ratedEasySpare.value;", [T_RATING], None),
    ("P9 an accessory with the reps to reach the top counts as there", PROG,
     "last.floorAll && reachesTop(last) && (easy", "last.floorAll && last.topAll && (easy", [T_RATING], None),
    ("P10 ... every one of its sets", PROG,
     "    asked.every((set) => {\n      const spare =", "    asked.some((set) => {\n      const spare =", [T_RATING], None),
    ("P11 ... by the reps beyond the reserve asked", PROG,
     "? Math.max(0, set.rir - set.targetRir) : 0;", "? Math.max(0, set.rir) : 0;", [T_RATING], None),
    ("P12 the summary says what the plan does with too hard", STRAT,
     "'Rated too hard: a weight due to go up is lifted once more first, unless it just was.'", "'Rated too hard: loads hold until the reps come easier.'",
     [T_STRAT], None),
    ("P20 a weight held for the rating goes up for no fresher start either", PROG,
     "  if (target.ratedHold && steps > 0) return target;\n", "", [T_RATING], None),
    ("P21 ... nor has the coach it ready for more", STRAT,
     "noWeight || a.rated === 'too-hard'", "noWeight", [T_STRAT], None),

    # A stalled lift's step (plateau.ts, coachConductor.ts).
    ("S1 short of sets, the set more comes first", STALL,
     "route.volumeFirst ? [VOLUME_STEP, ...all.filter((index) => index !== VOLUME_STEP)] : all", "all", [T_STALL, T_POLICY], None),
    ("S2 ... short is four fifths of the week or fewer", STALL,
     "  return median <= RULES.routeShortShare.value;", "  return median < 1;", [T_STALL], None),
    ("S3 ... in the middle week", STALL,
     "    .sort((a, b) => a - b);\n  const middle = shares.length / 2;", ";\n  const middle = shares.length / 2;", [T_STALL], None),
    ("S4 ... of three weeks or more", STALL,
     "weeks.length < SHORT_LEAST_WEEKS", "weeks.length < 1", [T_STALL], None),
    ("S5 ... against the goals' own targets", STALL,
     "weeklyTargets(withoutPhysique(profile))", "weeklyTargets(profile)", [T_STALL], None),
    ("S6 ... on average over its prime movers", STALL,
     "        ) / muscles.length,\n    )\n    .sort", "        ),\n    )\n    .sort", [T_STALL], None),
    ("S7 the step after follows the route's order", STALL,
     "    const after = stepAfter(route);", "    const after = route.step + 1 < ROUTE_STEPS.length ? route.step + 1 : null;", [T_STALL], None),
    ("S8 a step passed over is told by the order", STALL,
     "    stepNumber(route, step) < stepNumber(route) &&", "    step < route.step &&", [T_STALL], None),
    ("S9 a tap opens a route in the order offered", STALL,
     "openedRoute(exerciseId, baselineE1rm, now, taken.volumeFirst === true);", "openedRoute(exerciseId, baselineE1rm, now, false);", [T_STALL, T_POLICY], None),
    ("S10 ... and keeps the range it shifted to", STALL,
     "            ...(taken.reps ? { reps: taken.reps } : {}),\n", "", [T_STALL, T_TRIAL], None),
    ("S11 a step is tried for the sessions that judge it", STALL,
     "    if (run.broken || stepIsOver(run, policy)) continue;", "    if (run.broken) continue;", [T_STALL], None),
    ("S30 ... those whose plan had it", STALL,
     "    had: since.filter(({ had }) => had).length,", "    had: since.length,", [T_STALL], None),
    ("S31 ... or three times as many without it: the days have no room", STALL,
     " || run.sessions >= mostWithout(policy);", ";", [T_STALL], None),
    ("S32 three weeks away from the lift end it", STALL,
     "    if (run.broken || stepIsOver(run, policy)) continue;", "    if (stepIsOver(run, policy)) continue;", [T_STALL], None),
    ("S33 Undo gives back the steps a tap passed over", STALL,
     "step: taken.from ?? route.step, applied", "step: route.step, applied", [T_STALL, T_TRIAL], None),
    ("S34 ... in a route on, those after the step it was at", STALL,
     "before.routes[exerciseId]?.step ?? routeOrder(route)[0] ?? step", "routeOrder(route)[0] ?? step", [T_STALL], None),
    ("S35 ... in one just begun, all of them", STALL,
     "before.routes[exerciseId]?.step ?? routeOrder(route)[0] ?? step", "before.routes[exerciseId]?.step ?? step", [T_STALL, T_TRIAL], None),
    ("S12 ... counted from when it was taken", STALL,
     "isPlanned(record) || at <= moment || on.length", "isPlanned(record) || on.length", [T_STALL, T_TRIAL], None),
    ("S13 ... none on a route over", STALL,
     "if (!applied || typeof applied.at !== 'string' || route.exhausted) continue;", "if (!applied || typeof applied.at !== 'string') continue;", [T_STALL], None),
    ("S14 ... nor on one that does not read", STALL,
     "    const taken = Array.isArray(route?.applied) ? route.applied : [];", "    const taken = route.applied;", [T_STALL], None),
    ("S15 ... nor of a range that is none", STALL,
     "    if (!isCarried(applied)) continue;\n", "", [T_STALL], None),
    ("S16 a step taken back leaves the others", STALL,
     "(one) => one.step !== taken.step || one.at !== taken.at", "() => false", [T_STALL], None),
    ("S17 the coach's card opens a route short of sets there", COACH,
     "        shortOfSets(stall.exerciseId, input.profile, input.history, input.now),", "        false,", [T_POLICY, T_COACH], None),
    ("S18 ... its tap says so", COACH,
     "    ...(route.volumeFirst ? { volumeFirst: true } : {}),\n", "", [T_POLICY, T_TRIAL], None),
    ("S19 ... and says the range", COACH,
     "                route: { ...ref, reps },", "                route: ref,", [T_POLICY, T_TRIAL], None),
    ("S20 ... planned at its own weight there", COACH,
     "reps, tried: true }", "reps }", [T_POLICY, T_TRIAL], None),
    ("S21 the store opens a route short of sets there", STORE,
     "      (exerciseId) => shortOfSets(exerciseId, profile, this.state.readHistory, now),\n", "", [T_STORE, T_TRIAL], None),
    ("S22 a step tried is in the lift's next plan", STORE,
     "withTrials(own, trialsOf(routes, own, coachingPolicy(experience), now))", "own", [T_TRIAL], None),
    ("S23 Undo takes the step back", STORE,
     "      if (step) await this.takeStepBack(step);\n", "", [T_TRIAL], None),
    ("S24 ... and it is saved so", STORE,
     "    this.setState({ coachRoutes: next });\n    try {\n      await this.saveRoutes(next);\n    } catch {\n      throw new Error(\n        \"The change is undone",
     "    this.setState({ coachRoutes: next });\n    try {\n      await Promise.resolve();\n    } catch {\n      throw new Error(\n        \"The change is undone", [T_TRIAL], None),
    ("S25 a lift planned at another range has its own weight there", RECAL,
     "      if (trigger.tried && !request.completed.sets.some((set) => set.entryId === entry.id)) {", "      if (false) {", [T_TRIAL, T_COACH], None),

    # The changes the lifter keeps making (ownSettings.ts).
    ("O1 three of the last four sessions", OWN,
     "    if (before.length + 1 < RULES.ownLeast.value || !long) return [];", "    if (!long) return [];", [T_OWN], None),
    ("O2 ... over two weeks", OWN,
     "    if (before.length + 1 < RULES.ownLeast.value || !long) return [];", "    if (before.length + 1 < RULES.ownLeast.value) return [];", [T_OWN], None),
    ("O3 ... the newest among them", OWN,
     "    if (!first || now === undefined) return [];", "    if (!first) return [];", [T_OWN], None),
    ("O4 ... of the last four alone", OWN,
     "rest.slice(0, RULES.ownOf.value - 1).filter(alike)", "rest.filter(alike)", [T_OWN], None),
    ("O5 the least of what was asked", OWN,
     "Math.abs(value) < Math.abs(low) ? value : low", "Math.abs(value) > Math.abs(low) ? value : low", [T_OWN], None),
    ("O6 two sets either way at most", OWN,
     "Math.min(most, Math.max(-most, least(sets)))", "least(sets)", [T_OWN], None),
    ("O7 the same range each time", OWN,
     "(a, b) => sameRange(a.to, b.to) && sameRange(a.of, b.of)", "() => true", [T_OWN], None),
    ("O8 a setting not used for twelve weeks of training is forgotten", OWN,
     "    if (localWeekKey(at) < since) continue;\n", "", [T_OWN], None),
    ("O9 a session with none of the lift done says nothing of it", OWN,
     "if (!marked.has(logged.exerciseId) || !trained(logged)) continue;", "if (!marked.has(logged.exerciseId)) continue;", [T_OWN], None),
    ("O10 a plan read ahead says nothing of the lifter", OWN,
     "  const saved = history.filter((record) => !isPlanned(record));", "  const saved = history;", [T_OWN], None),
    ("O11 ... but runs a step tried on", OWN,
     "    if (own.trial && planned(id) >= own.trial.left) delete own.trial;\n", "", [T_OWN], None),
    ("O12 a lift met twice in a workout is one session of it", OWN,
     "        own: { ...before?.own, ...logged.own },", "        own: { ...logged.own },", [T_OWN], None),
    ("O13 a set put back that the time took asks for nothing", OWN,
     "    const more = to - from - Math.max(0, -over);", "    const more = to - from;", [T_OWN], None),
    ("O14 the coach's set is the coach's", OWN,
     "  if (off <= given.coach) return given.own > 0 ? undefined : kept;\n", "", [T_OWN], None),
    ("O15 a set taken off that the week's need added asks for no fewer than the rule", OWN,
     "  const days = given.coach + given.week + Math.max(0, over);", "  const days = given.coach + Math.max(0, over);", [T_OWN], None),
    ("O31 ... nor one over the rule that nothing marks", OWN,
     "  const days = given.coach + given.week + Math.max(0, over);", "  const days = given.coach + given.week;", [T_OWN], None),
    ("O32 ... nor the coach's", OWN,
     "  const days = given.coach + given.week + Math.max(0, over);", "  const days = given.week + Math.max(0, over);", [T_OWN], None),
    ("O33 ... and leaves a setting under the rule as it was", OWN,
     "  return under - Math.max(0, off - days);", "  return off <= days ? 0 : under - (off - days);", [T_OWN], None),
    ("O16 one off of those they keep adding ends it", OWN,
     "  if (off <= 0) return -off || undefined;", "  if (off <= 0) return kept;", [T_OWN, T_CHANGES], None),
    ("O30 a set added counts on what the plan showed of theirs", OWN,
     "under + given.own + more", "under + more", [T_OWN], None),
    ("O17 a range set back to the rule's ends the setting", OWN,
     "    if (!sameRange(changes.reps.to, rule.reps)) {", "    {", [T_OWN], None),
    ("O18 a rest set back ends it", OWN,
     "    if (now === 0) delete mark.rest;\n    else mark.rest = now;", "    mark.rest = now;", [T_OWN], None),
    ("O19 most of a lift's rests, not one of them", OWN,
     "  const low = sorted[Math.ceil(sorted.length / 2) - 1] as number;", "  const low = sorted[sorted.length - 1] as number;", [T_OWN], None),
    ("O20 rests changed both ways say nothing", OWN,
     "  if (Math.sign(low) !== Math.sign(high)) return 0;\n", "", [T_OWN], None),
    ("O21 a plan left as it is keeps the settings it started from", OWN,
     "  const mark: OwnMark = { ...kept };", "  const mark: OwnMark = {};", [T_OWN], None),
    ("O22 a reset forgets the changes before it", OWN,
     "  const until = reset === null ? -Infinity : Date.parse(reset);", "  const until = -Infinity;", [T_OWN], None),
    ("O23 ... the lifts turned away among them", OWN,
     "({ exerciseId }) => at > until && at > Date.parse(", "({ exerciseId }) => at > Date.parse(", [T_OWN], None),
    ("O24 a lift wanted back was turned away by none before", OWN,
     " && at > Date.parse(wantedBack[exerciseId] ?? '1970-01-01')", "", [T_OWN, T_CHANGES], None),
    ("O25 a step is carried on the lift's newest session alone", OWN,
     "    for (const logged of on) left.delete(logged.exerciseId);\n", "", [T_OWN], None),
    ("O26 a line says each setting", PROG,
     "  return own.length > 0 ? { ...settled, evidence: [...settled.evidence, ...own] } : settled;", "  return settled;", [T_CHANGES, T_OWN, T_TRIAL], None),
    ("O27 ... the range only where the lift is planned at it", OWN,
     "own.reps && !own.trial?.reps && sameRange(own.reps.to, reps)", "own.reps && !own.trial?.reps", [T_OWN], None),

    # ... and what plans from them (roles.ts, generate.ts, physiquePlace.ts, appStore.ts).
    ("Q1 a plan starts with the sets the lifter keeps taking off taken off", ROLES,
     "rule.sets + Math.min(0, sets)", "rule.sets", [T_OWN], None),
    ("Q2 ... and with none more: those come after the week's need", ROLES,
     "rule.sets + Math.min(0, sets)", "rule.sets + sets", [T_OWN, T_ASKED], None),
    ("Q4 ... one at least", ROLES,
     "Math.max(1, rule.sets + Math.min(0, sets))", "rule.sets + Math.min(0, sets)", [T_OWN], None),
    ("Q5 a main lift's reps stay its goal's", ROLES,
     "  return restCategory(role) !== 'strength' && zone === undefined;", "  return zone === undefined;", [T_OWN], None),
    ("Q6 ... and the lifter's own range is for the rule it was set against", ROLES,
     "    sameRange(reps.of, ruleFor(exercise, role, profile, history).reps) &&\n", "", [T_OWN], None),
    ("Q7 an undulating lift keeps its zone's", ROLES,
     "  return restCategory(role) !== 'strength' && zone === undefined;", "  return restCategory(role) !== 'strength' && (zone === undefined || true);", [T_OWN], None),
    ("Q8 a rest never under the role's least", ROLES,
     "  return Math.min(most, Math.max(least, seconds + rest));", "  return Math.min(most, seconds + rest);", [T_OWN], None),
    ("Q9 ... nor past five minutes", ROLES,
     "  return Math.min(most, Math.max(least, seconds + rest));", "  return Math.max(least, seconds + rest);", [T_OWN], None),
    ("Q10 the timer starts at the lifter's own rest", STORE,
     "    return ownRest(seconds, entry.exerciseId, entry.role, this.state.readHistory);", "    return seconds;", [T_CHANGES], None),
    ("Q11 ... between a lift's own sets alone", STORE,
     "      next?.entryId !== entry.id ||\n", "", [T_CHANGES], None),
    ("Q30 ... on a day not short of time", STORE,
     "      next?.entryId !== entry.id ||\n      (profile && isShort(session, profile))\n", "      next?.entryId !== entry.id\n", [T_CHANGES], None),
    ("Q31 a set taken back takes its rest's taps with it", STORE,
     "      ...withoutRestTaps(session, undone),\n", "", [T_CHANGES], None),
    ("Q12 the week's need adds none to a lift kept at the rule's sets or under", GEN,
     "      !atOwnCount(entry.exerciseId, history, true) &&\n", "", [T_CARRY], None),
    ("Q13 a lift at one's own count gives the physique none", GEN,
     "untouchable: (entry) => untouchable(entry) || itsOwnCount(entry, history),", "untouchable,", ["src/engine/workoutGenerator/ownCount.physique.test.ts"], None),
    ("Q14 ... whose place keeps to it", PLACE,
     "  !context.chosen(entry) &&\n  !context.ownCount(entry);", "  !context.chosen(entry);", [T_PLACE], None),
    ("Q15 ... and one kept at fewer takes no set for another", PLACE,
     "            !context.keptFew(entry) &&\n", "", [T_PLACE], None),
    # The sets asked for apart from the week (setGiven.ts, generate.ts 6c, recalibrate.ts).
    ("G1 a set asked for goes into the minutes there are, no lift giving one", GIVEN,
     "  if (context.fits()) return { from: null };\n", "", [T_GIVEN], None),
    ("G2 ... else from a lift that can spare one", GIVEN,
     "    giveSet(lasting(length), lift, true) ??", "    giveSet(lasting(length), lift, false) ??", [T_GIVEN, T_ASKED], None),
    ("G3 ... whose every muscle has its week without it", GIVEN,
     "      spares(muscle, today(muscle) - shareOf(exercise, muscle)),", "      spares(muscle, 99) || true,", [T_GIVEN, T_ASKED], None),
    ("G4 ... else a few minutes over a usual day", GIVEN,
     "    (over > 0 ? giveSet(lasting(length + over), lift, false) : null);", "    null;", [T_GIVEN, T_TRIAL], None),
    ("G5 a lift says whom its set is for", GIVEN,
     "[why]: holds[why] + 1", "own: holds.own + 1", [T_GIVEN, T_ASKED], None),
    ("G6 ... and the one that gave it where it went", GIVEN,
     "    given.from.gave = { to: lift.id, for: muscle, by: why };\n", "", [T_GIVEN], None),
    ("G7 the week's set of the lift that gives goes first", GIVEN,
     "      if (giver.carried) fewerGiven(giver, 1);\n", "", [T_GIVEN], None),
    ("G8 a set that frees too little is put back", GIVEN,
     "    giver.sets = sets;\n    context.sync(giver);\n  }\n", "  }\n", [T_GIVEN, T_ASKED, "src/engine/workoutGenerator/physiqueMove.test.ts"], None),
    ("G10 none is over the plan's length on a short day", GEN,
     "        ? 0\n        : RULES.askedOver.value,", "        ? RULES.askedOver.value\n        : RULES.askedOver.value,", [T_ASKED], None),
    ("G11 ... nor with an end time", GEN,
     "        { hardCap, timePressure: constraints.readiness?.timePressure, duration },", "        { hardCap: false, timePressure: constraints.readiness?.timePressure, duration },", [T_ASKED], None),
    ("G12 a coach's set goes in before the lifter's own", GEN,
     "goesIn ? (['coach', 'own'] as const) : []", "goesIn ? (['own', 'coach'] as const) : []", [T_ASKED], None),
    ("G13 no lift has more than five", GEN,
     "            workingCount(entry) < MOST_SETS &&\n            free(block, entry, fitsAsked) &&\n            giveAsked", "            free(block, entry, fitsAsked) &&\n            giveAsked", [T_ASKED], None),
    ("G30 a set asked for on a press goes by the muscle it leads with", GIVEN,
     "    .slice(0, 1)\n", "", [T_ASKED, T_SETS], None),
    ("G31 ... that one held to a session's most", GIVEN,
     "    .every((muscle) => today(muscle) + 1 <= RULES.carryMuscleSets.value);", "    .every(() => true);", [T_ASKED, T_SETS], None),
    ("G32 ... in the plan", GEN,
     "            free(block, entry, fitsAsked) &&\n", "            free(block, entry) &&\n", [T_ASKED], None),
    ("G33 ... and on the coach's tap", RECAL,
     "    !takesAsked(requireExercise(entry.exerciseId), today)\n",
     "    !requireExercise(entry.exerciseId).primaryMuscles.every(\n      (muscle) => today(muscle) + 1 <= RULES.carryMuscleSets.value,\n    )\n", [T_SETS], None),
    ("G14 the day says why it runs over", GEN,
     "    addedOver = goesIn && leanest <= length && estimate().totalMinutes > length;", "    addedOver = false;", [T_ASKED], None),
    ("G15 the physique chooses its day without them", GEN,
     "    const plan = laid(false);", "    const plan = laid(true);", [T_ASKED], None),
    ("G16 ... and they go into that", GEN,
     "asksOn(allEntries(day.plan.blocks), input.history) ? day.withAsks() : day.plan", "day.plan", [T_ASKED], None),
    ("G20 a coach's set waits on a day that takes none", RECAL,
     "    !holdsCarry(dayGate(workout, request, constraints), entry.exerciseId)\n", "    false\n", [T_POLICY], None),
    ("G21 ... on one of a low check-in", RECAL,
     "    lowCheckIn(constraints.readiness, request.history, request.timestamp) ||\n    setsSettled", "    setsSettled", [T_POLICY], None),
    ("G22 ... of a hard start", RECAL,
     "    constraints.badStart === true ||\n    lowCheckIn", "    lowCheckIn", [T_POLICY], None),
    ("G23 ... and is none past the most a plan gives", RECAL,
     "    working.length >= MOST_SETS ||\n", "", [T_POLICY], None),
    ("G24 ... nor over a short day", RECAL,
     "      over: isShortDay(lengthOf(request), profile.schedule.typicalDurationMinutes)\n        ? 0\n        : RULES.askedOver.value,", "      over: RULES.askedOver.value,", [T_TRIAL], None),
    ("G25 with no room for it the coach goes on to the next step", COACH,
     "trigger && (waits || pushed || !withCoachSet(today, trigger.entryId))", "trigger && (waits || pushed)", [T_POLICY], None),
    ("G26 ... and on a pushed lift's muscles", COACH,
     "trigger && (waits || pushed || !withCoachSet", "trigger && (waits || !withCoachSet", [T_POLICY], None),
    ("G34 ... but waits where the day is shorter than its weekday usually is", COACH,
     "        const another = waits || (!pushed && isShorterToday(today));", "        const another = waits;", [T_POLICY], None),
    ("G35 ... one as short as they all are is no reason to", RECAL,
     "  return whole < choiceMinutes(usual, typical) - RULES.askedOver.value;", "  return whole < typical - RULES.askedOver.value;", [T_POLICY], None),
    ("G36 ... nor is it for a pushed lift", COACH,
     "        const another = waits || (!pushed && isShorterToday(today));", "        const another = waits || isShorterToday(today);", [T_POLICY], None),
    ("G27 the coach's tap is no wish of the lifter's own", COACH,
     "  ({ type: 'sets', entryId, workingDelta: 1, tried: true }) as const;", "  ({ type: 'sets', entryId, workingDelta: 1 }) as const;", [T_POLICY], None),
    ("G28 a session says it had the step", MARKS,
     "      if (stepTried(session, from, entry)) tried.add(entry.id);\n", "", [T_TRIAL], None),
    ("G29 Undo of a variation takes its step back", STORE,
     "      this.setSession({ ...now, previous: { ...previous, step } });\n", "", [T_TRIAL], None),
    ("Q16 a tap on the rest is kept", STORE,
     "      restTaps: { ...session.restTaps, [key]: tapped },\n", "", [T_CHANGES], None),
    ("Q17 a workout saved says what its lifter changed", STORE,
     "      plannedFrom: { profile, history: this.state.readHistory },\n", "", [T_CHANGES], None),

    # What a workout says of its lifter's own changes (ownMarks.ts).
    ("M1 an easier or harder day says nothing", MARKS,
     "    constraints.intensity === 0 &&\n", "", [T_MARKS], None),
    ("M2 ... a hard start", MARKS,
     "    !constraints.badStart &&\n", "", [T_MARKS], None),
    ("M3 ... a lift eased", MARKS,
     "    (constraints.lighter ?? []).length === 0 &&\n", "", [T_MARKS], None),
    ("M4 ... a deload week", MARKS,
     "    constraints.deload === null &&\n", "", [T_MARKS], None),
    ("M5 ... a time to end by", MARKS,
     "      hardCap: constraints.endBy !== null,", "      hardCap: false,", [T_MARKS], None),
    ("M6 ... a joint in pain", MARKS,
     "    constraints.painJoints.length === 0 &&\n", "", [T_MARKS], None),
    ("M7 ... short of time", MARKS,
     "      timePressure: constraints.readiness?.timePressure,\n", "", [T_MARKS], None),
    ("M8 ... a low check-in", MARKS,
     "    !lowCheckIn(constraints.readiness, from.history, now) &&\n", "", [T_MARKS], None),
    ("M9 ... a saved workout", MARKS,
     "    constraints.dayChoices === undefined &&\n", "", [T_MARKS], None),
    ("M10 ... a catch-up", MARKS,
     " &&\n    offPlanSpec(constraints, workout) === null\n", "\n", [T_MARKS], None),
    ("M11 ... a shorter one than usual", MARKS,
     "    !isShort(session, from.profile) &&\n", "", [T_MARKS], None),
    ("M12 on such a day the settings stay as they were", MARKS,
     "  if (!usual || entry.push !== undefined || isStopped(entry)) {\n    return ownKept(exerciseId, from.history);", "  if (!usual || entry.push !== undefined || isStopped(entry)) {\n    return undefined;", [T_MARKS], None),
    ("M13 a lift not trained says nothing", MARKS,
     "  if (trained.length === 0) return undefined;\n", "", [T_MARKS], None),
    ("M14 ... the lift to push nothing new", MARKS,
     "!usual || entry.push !== undefined || isStopped(entry)", "!usual || isStopped(entry)", [T_MARKS], None),
    ("M15 ... nor one stopped", MARKS,
     "!usual || entry.push !== undefined || isStopped(entry)", "!usual || entry.push !== undefined", [T_MARKS], None),
    ("M16 a set added and never done was not wanted", MARKS,
     "Math.min(working.length, Math.max(shown?.sets ?? 0, trained.length))", "working.length", [T_MARKS], None),
    ("M30 one taken off on the way out was for time", MARKS,
     "shown?.sets !== undefined && !cutShort", "shown?.sets !== undefined", [T_MARKS], None),
    ("M31 the range is the one most sets were done at", MARKS,
     ".find((one, _, all) => 2 * all.filter((other) => sameRange(one, other)).length > all.length);", ".at(-1);", [T_MARKS], None),
    ("M17 the rest after the last set is not the lift's", MARKS,
     "trained.slice(0, -1).map(", "trained.map(", [T_MARKS], None),
    ("M18 a swap says something of a lift on a usual day alone", MARKS,
     "if (usual && to !== undefined && theirs) away.set", "if (to !== undefined && theirs) away.set", [T_MARKS], None),
    ("M32 ... and nothing where the app picked the lift that came in", MARKS,
     "if (usual && to !== undefined && theirs) away.set", "if (usual && to !== undefined) away.set", [T_MARKS], None),
    ("M19 ... so does a skip", MARKS,
     "if (!usual || endedEarly || !(before", "if (endedEarly || !(before", [T_MARKS], None),
    ("M20 ... not on a day ended early", MARKS,
     "if (!usual || endedEarly || !(before", "if (!usual || !(before", [T_MARKS], None),
    ("M33 ... where a lift after it was trained", MARKS,
     "if (!usual || endedEarly || !(before ?? []).some((id) => ids.has(id))) continue;", "if (!usual || endedEarly) continue;", [T_MARKS], None),
    ("M21 comfort counts on any day", MARKS,
     "    if (why !== 'comfort') {\n", "    {\n", [T_MARKS], None),
    ("M22 a lift trained after all was not turned away", MARKS,
     "return !entry || why === 'comfort'", "return true || why === 'comfort'", [T_MARKS], None),
    ("M34 ... but for one that hurt after a set of it", MARKS,
     "!entry || why === 'comfort' || (why", "!entry || (why", [T_MARKS], None),
    ("M35 ... and one of a kept swap's, the plan's own back in its place", MARKS,
     " || (why === 'swap' && entry.standsFor === to);", ";", [T_MARKS], None),
    ("M23 the last lift skipped says nothing of it", RECAL,
     "      if (\n        later.some(\n          (entry) =>\n            !isStopped(entry) &&\n            entry.sets.some((set) => set.kind === 'working' && !isDone(entry.id, set.index)),\n        )\n      ) {",
     "      {", [T_CHANGES, T_MARKS], None),
    ("M24 a skip is noted, with the lifts after it", RECAL,
     "        noteLeftOut(constraints, removed.exerciseId, 'skip', { before: later.map(({ id }) => id) });\n", "", [T_CHANGES], None),
    ("M25 a lift left for comfort is noted", RECAL,
     "        entry.exerciseId,\n        'comfort',", "        'nothing',\n        'comfort',", [T_CHANGES], None),
    ("M26 a change of sets keeps what was shown before the first", RECAL,
     "  return { from: { ...now, ...entry.manual?.from } };", "  return { from: { ...entry.manual?.from, ...now } };", [T_CHANGES], None),
    ("M36 a coach's card for the day says nothing of the lifter's own", STORE,
     "forToday ? { ...trigger, card: true } : trigger", "trigger", [T_CHANGES], None),
    ("M37 ... its sets", RECAL,
     "        ...(trigger.card\n          ? shownWithCard(entry, working() - seen, false)\n          : shownBefore(entry, { sets: seen, given: shownGiven })),", "        ...shownBefore(entry, { sets: seen, given: shownGiven }),", [T_SETS], None),
    ("M38 ... its range", RECAL,
     "          ...(trigger.card\n            ? shownWithCard(entry, 0, true)\n            : shownBefore(entry, range ? { reps: [range[0], range[1]] } : {})),", "          ...shownBefore(entry, range ? { reps: [range[0], range[1]] } : {}),", [T_SETS], None),
    ("M39 ... both on one card", RECAL,
     "          ...(trigger.card\n            ? shownWithCard(entry, workingSets(entry).length - seen, true)\n            : shownBefore(entry, { sets: seen })),", "          ...shownBefore(entry, { sets: seen }),", [T_SETS], None),
    ("M40 ... its sets shown as the plan's to a change by hand", RECAL,
     "  if (from.sets !== undefined) from.sets += sets;\n", "", [T_SETS, T_CHANGES], None),
    ("M41 ... its range the day's last word", RECAL,
     "  if (range) delete from.reps;\n", "", [T_SETS], None),
    ("M27 a lift swapped away takes what it showed with it", WTYPES,
     "  delete manual.from;\n", "", [T_CHANGES, T_MARKS, "src/engine/workout/types.handTargets.test.ts"], None),

    # The lifts turned away (turnedAway.ts).
    ("T1 a swap is kept after three in a row", AWAY,
     "if (!first || run.length < RULES.ownLeast.value) return null;", "if (!first) return null;", [T_AWAY], None),
    ("T2 ... over two weeks", AWAY,
     "  if (localDaysBetween(first.at, run[0]?.at ?? first.at) < RULES.ownDays.value) return null;\n", "", [T_AWAY], None),
    ("T3 ... for the same lift", AWAY,
     "away?.why !== 'swap' || away.for !== to", "away?.why !== 'swap'", [T_AWAY], None),
    ("T4 a favourite is never swapped away", AWAY,
     "if (why !== 'swap' || favourites.has(exerciseId)) return [];", "if (why !== 'swap') return [];", [T_AWAY], None),
    ("T5 a swap already kept is not kept again", AWAY,
     "    if (swaps.some((swap) => swap.from === exerciseId)) return [];\n", "", [T_AWAY], None),
    ("T6 swapping the plan's own back in ends a learned swap", AWAY,
     "        (back.some((one) => one.exerciseId === swap.to && one.for === swap.from) ||\n          leftOutOften(swap.to, history, now) !== null),", "        leftOutOften(swap.to, history, now) !== null,", [T_AWAY, T_CHANGES], None),
    ("T30 ... so does leaving out often the lift it brings in", AWAY,
     " ||\n          leftOutOften(swap.to, history, now) !== null),", "),", [T_AWAY], None),
    ("T7 ... never one they said to keep", AWAY,
     "        swap.learned &&\n        (back", "        (back", [T_AWAY], None),
    ("T8 a lift left out three times of four gives way", AWAY,
     "  if (!comfort && (away < RULES.ownLeast.value || !long)) return null;", "  if (!comfort) return null;", [T_AWAY, T_PICK], None),
    ("T9 ... over two weeks", AWAY,
     "(away < RULES.ownLeast.value || !long)", "away < RULES.ownLeast.value", [T_AWAY], None),
    ("T10 ... three times, not once", AWAY,
     "(away < RULES.ownLeast.value || !long)", "!long", [T_AWAY], None),
    ("T11 ... the newest among them", AWAY,
     "  if (!newest?.away) return null;", "  if (!newest) return null;", [T_AWAY], None),
    ("T12 ... for eight weeks", AWAY,
     "  if (localDaysBetween(newest.at, now) > RULES.leftOutWeeks.value * 7) return null;\n", "", [T_AWAY], None),
    ("T13 twice for comfort is enough", AWAY,
     "hurt >= RULES.leftOutComfort.value", "false", [T_AWAY], None),
    ("T14 a lift trained in the same workout was not left out", AWAY,
     "one && (one.why === 'comfort' || !done.has(id))", "one", [T_AWAY], None),
    ("T15 a plan read ahead turns nothing away", AWAY,
     "history.filter((record) => !isPlanned(record));", "history;", [T_AWAY], None),
    ("T16 a swap learned is marked so", SWAPS,
     "  const mark = learned ? { learned: true as const } : {};", "  const mark = {};", [T_SWAPS, T_CHANGES], None),
    ("T17 ... and kept twelve weeks", SWAPS,
     "(learned?.weeks ?? SWAP_WEEKS)", "SWAP_WEEKS", [T_SWAPS, T_CHANGES], None),
    ("T18 ... and read back so", SWAPS,
     "      ...(learned === true ? { learned } : {}),\n", "", [T_SWAPS], None),
    ("T19 the store keeps a swap made a habit", STORE,
     "    const usual = swapsToKeep(read, record, this.activeSwaps(), this.favourites());", "    const usual: ReturnType<typeof swapsToKeep> = [];", [T_CHANGES], None),
    ("T20 ... and ends one swapped back", STORE,
     "    const ended = swapsToEnd(read, record, this.activeSwaps(), this.now());", "    const ended: string[] = [];", [T_CHANGES], None),
    ("T21 a swap stopped on Plan is a lift wanted back", STORE,
     "    await this.changeResets((resets) => withWantedBack(resets, from, this.now())).catch(\n      () => undefined,\n    );\n", "", [T_CHANGES], None),
    ("T22 the summary says the swap is kept", RECORD,
     "      ...swapsKept.map(", "      ...[].map(", [T_CHANGES], None),

    # Which lifts the plan picks (variety.ts, generate.ts).
    ("V1 a lift going up when last done keeps its place", GEN,
     "        (ago <= RULES.upWeeks.value * 7 && (picker.wasGoingUp?.(exercise.id) ?? false)));", "        false);", [T_PICK], None),
    ("V2 ... and one that was not does not", GEN,
     "(picker.wasGoingUp?.(exercise.id) ?? false)", "true", [T_PICK], None),
    ("V3 ... for twelve weeks", GEN,
     "(ago <= RULES.upWeeks.value * 7 && (picker", "((picker", [T_PICK], None),
    ("V4 a lift left out gives way", GEN,
     "  picker.leftOut?.(exercise.id) ? RULES.leftOutScore.value : 0;", "  0;", [T_PICK], None),
    ("V5 ... in the picks of its accessories too", GEN,
     "    leftOutScore(exercise, picker) -\n    stressPenalty", "    stressPenalty", [T_PICK], None),
    ("V6 ... but not one a kept swap stands for", GEN,
     "      !kept.has(exerciseId) && leftOutOften", "      leftOutOften", [T_PICK, T_CHANGES], None),
    ("V7 a swap learned keeps its turn", GEN,
     "      return swap?.learned ? swap.to : undefined;", "      return undefined;", [T_PICK, T_CHANGES], None),
    ("V8 ... one they said to keep as before", GEN,
     "      return swap?.learned ? swap.to : undefined;", "      return swap?.to;", [T_PICK], None),
    ("V9 a lift left out has no claim on the rotation", GEN,
     "      leftOut === 0 &&\n", "", [T_PICK], None),
    ("V10 going up takes six sessions", VARIETY,
     "points.length < RULES.upSessions.value", "points.length < 3", [T_VARIETY], None),
    ("V11 ... over four weeks", VARIETY,
     "  if (newest.x - first.x < RULES.upDays.value) return false;\n", "", [T_VARIETY], None),
    ("V12 ... beyond its swing from day to day", VARIETY,
     "  return slope > RULES.upErrors.value * error;", "  return slope > 0;", [T_VARIETY], None),
    ("V13 ... in its last twelve weeks", VARIETY,
     "    const max = at < since ? null : sessionMax(record, exerciseId);", "    const max = sessionMax(record, exerciseId);", [T_VARIETY], None),
    ("V14 ... of workouts done, not planned", VARIETY,
     "    history.filter((record) => !isPlanned(record)),", "    history,", [T_VARIETY], None),
    ("V15 the line under a learned swap", GEN,
     "    const kind = swap.learned ? USUAL_LINE : KEPT_LINE;", "    const kind = KEPT_LINE;", [T_PICK, T_CHANGES], None),
    ("V16 ... taken off with the swap", GEN,
     "[KEPT_LINE, USUAL_LINE, AROUND_LINE]", "[KEPT_LINE, AROUND_LINE]", [T_PICK, T_CHANGES], None),
    ("V17 a lift a kept swap stands for asks for no other", STRAT,
     "if (!exercise || input.swaps?.some((swap) => swap.from === exerciseId)) continue;", "if (!exercise) continue;", [T_STRAT], None),
    ("V18 the coach says the plan already looks for another", STRAT,
     "leftOutOften(exerciseId, input.history, input.now) !== null", "false", [T_STRAT], None),

    # The page of what the app has learned, its resets, and what is saved.
    ("L1 a reset of the changes stops the swaps learned", STORE,
     "    if (kind === 'changes') {\n      await this.changeSwaps((current) => current.filter((swap) => swap.learned !== true));\n    }\n", "", [T_CHANGES], None),
    ("L2 ... not those they chose to keep", STORE,
     "current.filter((swap) => swap.learned !== true)", "[]", [T_CHANGES], None),
    ("L3 a time wanted back that does not read is dropped", RESETS,
     "    const times = Object.entries(wantedBack).filter((one): one is [string, string] =>\n      isTime(one[1]),\n    );",
     "    const times = Object.entries(wantedBack) as [string, string][];", [T_LEARNED], None),
    ("L4 two records keep each lift's later time", RESETS,
     "times[id] === undefined ? at : later(at, times[id])", "at", [T_LEARNED], None),
    ("L5 the page says the weeks usually made", LEARNED,
     "      usual.made < usual.of\n", "      false\n", [T_LEARNED], None),
    ("L6 ... the days trained in place of a ticked one", LEARNED,
     "  if (moved) items.push(moved);\n", "", [T_LEARNED], None),
    ("L7 ... the settings of each lift", LEARNED,
     "  const items = [...settings, ...swaps, ...left];", "  const items = [...swaps, ...left];", [T_LEARNED], None),
    ("L8 ... the swaps learned", LEARNED,
     "  const items = [...settings, ...swaps, ...left];", "  const items = [...settings, ...left];", [T_LEARNED], None),
    ("L9 ... and the lifts that give way", LEARNED,
     "  const items = [...settings, ...swaps, ...left];", "  const items = [...settings, ...swaps];", [T_LEARNED], None),
    ("L10 ... none a kept swap stands for", LEARNED,
     "    return read && name && !swapped\n", "    return read && name\n", [T_LEARNED], None),
    ("L11 ... after a reset, none from before", LEARNED,
     "  const history = withoutOwnBefore(input.history, resetAt, input.resets.wantedBack);", "  const history = input.history;", [T_LEARNED], None),
    ("L12 the page says the hours for this lifter", LEARNED,
     "${Math.round(SAID_HOURS * factor)} h for you", "${SAID_HOURS} h for you", [T_LEARNED, "src/features/settings/learnedRecoveryReadLog.screens.test.tsx"], None),
    ("L13 a record keeps a lift turned away that reads, and drops one that does not", RSCHEMA,
     "    .array(TurnedAwaySchema.nullable().catch(null))\n    .transform((lifts) => lifts.filter((lift) => lift !== null))",
     "    .array(TurnedAwaySchema)", [T_AWAY, T_OWN, T_CHANGES], None),
    ("L14 a part of a change that does not read is dropped alone", RSCHEMA,
     "  sets: z.number().int().min(-8).max(8).optional().catch(undefined),", "  sets: z.number().int().min(-8).max(8).optional(),", [T_AWAY, T_OWN, T_CHANGES], None),
    ("L15 a session keeps the rests tapped", SESSION,
     "  restTaps: z.record(z.string(), z.number().int()).optional().catch(undefined),\n", "  restTaps: z.undefined().optional().catch(undefined),\n", ["src/core/state/session.ownChanges.test.ts"], None),
    ("L16 ... the lifts left out", SESSION,
     "    .array(\n      z.looseObject({\n        exerciseId: z.string().min(1),\n        why: z.string().min(1),\n        before: z.array(z.string()).optional().catch(undefined),\n        cameFor: z.string().optional().catch(undefined),\n      }),\n    )\n    .optional()\n    .catch(undefined),\n  // Maintenance 38", "    .undefined()\n    .optional()\n    .catch(undefined),\n  // Maintenance 38", ["src/core/state/session.ownChanges.test.ts"], None),
    ("L17 ... and the coach's step its Undo takes back", SESSION,
     "        .object({\n          exerciseId: z.string(),\n          step: z.number().int(),\n          at: z.string(),\n          from: z.number().int().optional().catch(undefined),\n        })\n        .optional()\n        .catch(undefined),",
     "        .undefined()\n        .optional()\n        .catch(undefined),", [T_TRIAL], None),
    ("L19 ... and the step the route was at", SESSION,
     "          from: z.number().int().optional().catch(undefined),\n", "", [T_TRIAL], None),
    ("L18 the Plan tab says whose swap it is", PLAN,
     "{swap.learned ? 'the swap you keep making, for you until' : 'your swap until'}{' '}", "{'your swap until'}{' '}", ["src/features/plan/learnedSwap.screens.test.tsx"], None),

    # A lift with sets asked for on it swapped, and one of them taken off (recalibrate.ts).
    ("W1 a swap hands on none of the sets asked for on the lift alone", RECAL,
     "  const shown = byHand ? workingSets(entry).length : setsHandedOn(entry);", "  const shown = workingSets(entry).length;", [T_SETS], None),
    ("W2 ... but all of a count set by hand", RECAL,
     "  const shown = byHand ? workingSets(entry).length : setsHandedOn(entry);", "  const shown = setsHandedOn(entry);", [T_SETS], None),
    ("W3 ... and one where that is all it has", RECAL,
     "  return Math.max(Math.min(1, all), all - own - coach);", "  return all - own - coach;", [T_SETS], None),
    ("W4 ... nor their marks", RECAL,
     "  markGiven(entry, { own: 0, coach: 0, week: givenOn(entry).week });\n  const moved", "  const moved", [T_SETS], None),
    ("W5 ... and the lift that gave one has it back", RECAL,
     "  const moved = (entry.carriedFrom ?? []).filter((id) => !byId.get(id)?.gave?.by);", "  const moved = (entry.carriedFrom ?? []).filter((id) => byId.has(id));", [T_SETS], None),
    ("W6 ... under an ease it keeps too, the plan's count", RECAL,
     "  const planned = under ? setsHandedOn(under) : shown;", "  const planned = under ? workingSets(under).length : shown;", [T_SETS], None),
    ("W7 ... and its marks", RECAL,
     "  markGiven(marks, { own: 0, coach: 0, week: givenOn(from).week });\n", "", [T_SETS], None),
    ("W8 a set moved goes with what it was for, its line with it", RECAL,
     "    const why = giver?.gave?.by ?? 'week';", "    const why = 'week';", [T_SETS], None),

    # The days ahead as the lifter trains them, wherever they are asked for (`sessionsOn`).
    ("A60 a catch-up or a second workout is no session of the week", ATT,
     "          !EXTRAS.has(record.templateId) &&\n", "", [T_ATT], None),
    ("A61 the week ahead is laid out on them", WPLAN,
     "  const due = sessionsOn(profile, history, now, resets);", "  const due = sessionsOn(profile, [], now, resets);", [T_ATT], None),
    ("A62 ... the push looks to the next of them", PUSH,
     "  const due = sessionsOn(profile, history, now, resets);", "  const due = sessionsOn(profile, [], now, resets);", [T_ATT, T_GPUSH], 0),
    ("A63 ... and to those of the days ahead", PUSH,
     "  const due = sessionsOn(profile, history, now, resets);", "  const due = sessionsOn(profile, [], now, resets);", [T_ATT], 1),
    ("A64 ... a deload starts on the next of them", DELOAD,
     "  const due = sessionsOn(profile, history, now, resets);", "  const due = sessionsOn(profile, [], now, resets);", [T_ATT], None),
    ("A65 ... as the Plan tab suggests it", PLAN,
     "    return recommendDeload(state.readHistory, fatigue, profile, nowIso, resets);", "    return recommendDeload(state.readHistory, fatigue, profile, nowIso);", [T_DELOAD_TAB], None),
    ("A66 ... from the reset on", DELOAD,
     "nextWindow(profile, history, now, resets) : null", "nextWindow(profile, history, now, null) : null", [T_DELOAD_TAB], None),
    ("A67 today's set for the lift to push, on the days really trained", GEN,
     "    if (daysToNextSession(profile, history, day, input.resets) < PUSH_LIFT.NEXT_SESSION_DAYS) {",
     "    if (daysToNextSession(profile, [], day, input.resets) < PUSH_LIFT.NEXT_SESSION_DAYS) {", [T_GPUSH], None),
    ("A68 ... from the reset on", GEN,
     "    if (daysToNextSession(profile, history, day, input.resets) < PUSH_LIFT.NEXT_SESSION_DAYS) {",
     "    if (daysToNextSession(profile, history, day, null) < PUSH_LIFT.NEXT_SESSION_DAYS) {", [T_GPUSH], None),
    ("A69 what a physique's sets must leave rested, on the days really trained", GEN,
     "  for (const ahead of sessionDaysAhead(\n    input.profile,\n    history,\n", "  for (const ahead of sessionDaysAhead(\n    input.profile,\n    [],\n", [T_ATT], None),
    ("A70 ... from the reset on", GEN,
     "    input.resets,\n    WINDOW_DAYS,\n", "    null,\n    WINDOW_DAYS,\n", [T_ATT], None),

    # What a lift stopped part done hands on (generate.ts, recalibrate.ts).
    ("W9 a lift stopped part done hands on none of the sets asked for on it alone", GEN,
     "  const asked = entry.manual?.sets ? { own: 0, coach: 0 } : givenOn(entry);", "  const asked = { own: 0, coach: 0 };", [T_SETS], None),
    ("W10 ... but all of a count set by hand", GEN,
     "  const asked = entry.manual?.sets ? { own: 0, coach: 0 } : givenOn(entry);", "  const asked = givenOn(entry);", [T_SETS], None),
    ("W11 ... and the week's, where the set moved to it was its lifter's", GEN,
     "  const moved = (entry.carriedFrom ?? []).filter((id) => movedFor(among, id) === 'week');", "  const moved = entry.carriedFrom ?? [];", [T_SETS], None),
    ("W12 ... read from the plan it was in, whatever of it is kept", RECAL,
     "          ? { entry, frozen, closed: true, among }", "          ? { entry, frozen, closed: true }", [T_SETS], None),
    ("W13 what stands in for it takes no more", RECAL,
     "  return toDo.length - own - coach - week;", "  return toDo.length - week;", [T_SETS], None),
    ("W14 ... nor the lift it came in for, picked up again", RECAL,
     "  const owed = leftToHandOn(workout, entry, isDone);", "  const owed = entry.sets.filter(\n    (set) => set.kind === 'working' && !isDone(entry.id, set.index),\n  ).length;", [T_SETS], 1),
    ("W15 the stopped lift counts the week's alone as moved away", GEN,
     "  const { week: moved } = dropGiven(\n    entry,\n    isDone,\n    notHandedOn(entry, isDone, among, comesIn),\n    among,\n  );\n",
     "  const went = dropGiven(entry, isDone, notHandedOn(entry, isDone, among, comesIn), among);\n  const moved = went.own + went.coach + went.week;\n", [T_SETS], None),
    ("W16 the lift that gave its lifter's set has it back", GEN,
     "    return (left[why] -= 1) >= 0;", "    return true;", [T_SETS], None),
    ("W17 a set that goes home takes the mark of its own kind", GEN,
     "  markGiven(entry, left);\n", "  fewerGiven(entry, all);\n", [T_SETS], None),
    ("W18 a hard start sends home what was moved, whatever for", GEN,
     "  for (const id of entry.carriedFrom ?? []) moved[movedFor(among, id)] += 1;", "  for (const id of entry.carriedFrom ?? []) if (movedFor(among, id) === 'week') moved.week += 1;", [T_SETS], None),

    # A step that waits, and a route at its end (plateau.ts, coachConductor.ts).
    ("G37 a set more waits for a day with room so many sessions, and no more", COACH,
     "        if (another && without === null) return silent;", "        if (another) return silent;", [T_POLICY], None),
    ("G38 ... on a day made easier too", COACH,
     "        if (another && without === null) return silent;", "        if (waits || (another && without === null)) return silent;", [T_POLICY], None),
    ("G39 ... as many as end a step the days have no room for", STALL,
     "  return sessions >= mostWithout(policy) ? sessions : null;", "  return sessions > policy.exposuresPerRouteStep ? sessions : null;", [T_POLICY], None),
    ("G40 ... from the last step taken", STALL,
     "  const from = [route.startedAt, ...route.applied.map(({ at }) => at)].sort().at(-1) as string;", "  const from = route.startedAt;", [T_POLICY], None),
    ("G41 ... or from the route's start", STALL,
     "  const from = [route.startedAt, ...route.applied.map(({ at }) => at)].sort().at(-1) as string;", "  const from = route.applied.map(({ at }) => at).sort().at(-1) ?? '';", [T_POLICY], None),
    ("G42 a route whose last step is no step here offers another lift", COACH,
     "    const ended = offer.blocked === true;", "    const ended = false;", [T_POLICY], None),
    ("G43 ... with no step marked as taken", COACH,
     "(varietyOffer(input, exercise, entry) ?? otherLift(input, entry))",
     "(varietyOffer(input, exercise, entry) ??\n            otherLift(input, entry, { exerciseId: exercise.id, step: shown.step, baselineE1rm: 0 }))", [T_POLICY], None),
    ("G44 ... on a lift not begun, in a workout not finished", COACH,
     "        action: open ? (varietyOffer(", "        action: entry ? (varietyOffer(", [T_POLICY], None),
    ("G45 ... and says that step was passed over", STALL,
     "`${label} (${applied ? 'tried' : 'passed over'})`", "`${label} (tried)`", [T_POLICY], None),

    # What a setting of the lifter's own does, as it is said (ownSettings.ts, learned.ts, roles.ts).
    ("Q32 the rest line is there where the timer moves", OWN,
     "    ...(restBy !== 0\n", "    ...(own.rest !== undefined\n", [T_OWN], None),
    ("Q33 ... by as much as it does", OWN,
     "Its rest timer starts up to ${Math.abs(restBy)} s", "Its rest timer starts up to ${Math.abs(own.rest ?? 0)} s", [T_OWN], None),
    ("Q34 ... read against the plan's own rest", PROG,
     "  const restBy = ownRest(restSeconds, exercise.id, role, history) - restSeconds;", "  const restBy = ownRest(0, exercise.id, role, history);", [T_OWN], None),
    ("L20 the learned page has a range while the plan has it", LEARNED,
     [("import { allOwnSettings, withoutOwnBefore,", "import { allOwnSettings, ownSettings, withoutOwnBefore,"),
      ("    const range = ownRange(exercise, role, profile, history);\n", "    const range = ownSettings(exercise.id, history).reps?.to;\n")], None, [T_LEARNED], None),
    ("L21 ... in the roles it is trained in", LEARNED,
     "(logged.role ?? exercise.defaultRole) as TrainingRole", "exercise.defaultRole as TrainingRole", [T_LEARNED], None),
    ("L22 ... a hold's in seconds", LEARNED,
     "${isHold(exercise) ? 's' : 'reps'}", "reps", [T_LEARNED], None),
    ("L23 ... and leaves out a lift with nothing in use", LEARNED,
     "    return exercise && words.length > 0 ? [", "    return exercise ? [", [T_LEARNED], None),

    # What the sixth reader found (coachConductor.ts, recalibrate.ts, generate.ts).
    ("G46 a lift whose sets are settled for the day says nothing of a set more", COACH,
     "      if (trigger && setsSettled(today, trigger.entryId)) return silent;\n", "", [T_POLICY], None),
    ("G47 the last step gives way after so many sessions, on easier days too", COACH,
     "        if (another && without === null) return silent;", "        if ((another && without === null) || (waits && stepAfter(route) === null)) return silent;", [T_POLICY], None),
    ("G48 ... and while another lift for its muscles is pushed", COACH,
     "        if (another && without === null) return silent;", "        if ((another && without === null) || (pushed && stepAfter(route) === null)) return silent;", [T_POLICY], None),
    ("G53 ... and where the days are short", COACH,
     "        if (another && without === null) return silent;", "        if ((another && without === null) || (another && !waits && stepAfter(route) === null)) return silent;", [T_POLICY], None),
    ("G54 a set more is said to be in today's plan only where a tap puts it there", COACH,
     "{trigger ? \" It is in today's plan and the lift's next one with room for it.\" : ''}", "{\" It is in today's plan and the lift's next one with room for it.\"}", [T_POLICY], None),
    ("G49 the lift to push is not one to leave", COACH,
     "    if (ended && activePush(input.profile)?.exercise.id === stall.exerciseId) continue;\n", "", [T_POLICY], None),
    ("G50 a day with a time to end by is as long as from its start", RECAL,
     "minutesUntil(endBy, completed.startedAt ?? timestamp)", "minutesUntil(endBy, timestamp)", [T_POLICY], None),
    ("G51 ... a few minutes less are no shorter day", RECAL,
     "  return whole < choiceMinutes(usual, typical) - RULES.askedOver.value;", "  return whole < choiceMinutes(usual, typical);", [T_POLICY], None),
    ("G52 ... nor are the minutes left of one under way", RECAL,
     "    planLength(workout.duration.choice, typical, workout.templateId);\n  return whole", "    workout.duration.targetMinutes;\n  return whole", [T_POLICY], None),
    ("W19 a swap hands on the last set, asked for or not", GEN,
     "  if (comesIn && off[last] > 0 && toDo.length === off.own + off.coach + off.week) off[last] -= 1;\n", "", [T_SETS], None),
    ("W20 ... where a lift comes in for it", GEN,
     "  if (comesIn && off[last] > 0 && ", "  if (off[last] > 0 && ", [T_SETS], None),
    ("W21 a swap that brings no lift in is not said to be made", RECAL,
     "        headline: swapSaid(workout, previous, next, `Swapped ${previous.name} for ${next.name}.`),", "        headline: `Swapped ${previous.name} for ${next.name}.`,", [T_WEEKSETS], None),
    ("W22 ... nor one for comfort", RECAL,
     "  return cameIn\n    ? made\n", "  return cameIn || made.endsWith('comfort.')\n    ? made\n", [T_WEEKSETS], None),
    ("W23 ... and one that does is", RECAL,
     "    (entry) => entry.exerciseId === to.id && !isStopped(entry),\n  );\n  return cameIn", "    (entry) => entry.exerciseId === to.id && isStopped(entry),\n  );\n  return cameIn", [T_WEEKSETS], None),
    ("W24 a lift that stops with nothing in for it hands on no set asked for", GEN,
     "  comesIn = false,\n): void {", "  comesIn = why === 'swap',\n): void {", [T_SETS], None),
    ("W25 a set asked for is none of the week's, where its lift stopped", WTYPES,
     "  const weeks = (entry: WorkoutEntry) => givenOn(entry).week;", "  const weeks = (entry: WorkoutEntry) => entry.carried ?? 0;", [T_SETS], None),
    ("W26 ... but is no more the slot's own", WTYPES,
     "  const own = had(first) - (first.carried ?? 0);", "  const own = had(first) - weeks(first);", [T_SETS], None),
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
