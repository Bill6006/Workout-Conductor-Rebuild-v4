import { describe, expect, it } from 'vitest';
import { createDefaultLocations } from '../../core/validation/location';
import { createDefaultProfile } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { RECORD_NOW, record, withFullPressWeeks } from '../../test/records';
import { emptyCompleted, emptyConstraints } from '../recalibration/recalibrate';
import type { Readiness, SessionConstraints } from '../recalibration/types';
import { interpretFatigue } from '../recovery/fatigue';
import { analyzeStrategy } from '../strategy/strategy';
import {
  applyRouteStep,
  emptyRoutes,
  openedRoute,
  type AppliedStep,
  type CoachRoute,
} from '../strategy/plateau';
import { allEntries } from '../workout/types';
import { generateWorkout } from '../workoutGenerator/generate';
import {
  conductCoach,
  emptyDeclines,
  gatherSignals,
  isDeclined,
  recordDecline,
  setAsideKey,
  type CoachInput,
} from './coachConductor';
import type { ExperienceLevel } from './experience';

const NOW = RECORD_NOW;
const BENCH = 'barbell-bench-press';

function input(
  level: ExperienceLevel,
  history: WorkoutRecord[],
  overrides: Partial<CoachInput> = {},
): CoachInput {
  const profile = { ...createDefaultProfile(NOW), experience: level };
  const [, gym] = createDefaultLocations({ gymAccess: true }, NOW);
  const workout = generateWorkout({
    profile,
    location: gym,
    history,
    now: NOW,
    duration: 'default',
  });
  const fatigue = interpretFatigue(history, NOW);
  return {
    workout,
    status: 'preview',
    duration: 'default',
    completed: emptyCompleted(),
    constraints: emptyConstraints(),
    profile,
    history,
    now: NOW,
    fatigue,
    strategy: analyzeStrategy({ history, profile, now: NOW, fatigue }),
    lastExportAt: NOW,
    workoutCount: history.length,
    ...overrides,
  };
}

/** The first entry of the session becomes the bench press, whatever the generator picked. */
function withBench(base: CoachInput): CoachInput {
  const blocks = base.workout.blocks.map((block, blockIndex) => ({
    ...block,
    entries: block.entries.map((entry, entryIndex) =>
      blockIndex === 0 && entryIndex === 0
        ? {
            ...entry,
            exerciseId: BENCH,
            sets: entry.sets.map((set) =>
              set.kind === 'working' ? { ...set, targetWeight: 185 } : set,
            ),
          }
        : entry,
    ),
  }));
  return { ...base, workout: { ...base.workout, blocks } };
}

/** Three sessions at the top of the range at the same load: the classic "ready for more load" nudge. */
function readyForLoad(): WorkoutRecord[] {
  return [14, 9, 4].map((daysAgo) =>
    record(daysAgo, BENCH, [
      [6, 185, 2],
      [6, 185, 2],
      [6, 185, 2],
    ]),
  );
}

/**
 * The bench press stalled over four weeks. Its last session is three days back: one the day before
 * leaves the chest inside its window, and since Maintenance 33 the "too soon" card leads.
 */
function stalled(): WorkoutRecord[] {
  return [23, 16, 9, 3].map((daysAgo) =>
    record(daysAgo, BENCH, [
      [5, 185, 2],
      [5, 185, 2],
      [5, 185, 2],
    ]),
  );
}

describe('coaching by experience', () => {
  it('tells a beginner the obvious and hides it from intermediate and advanced lifters', () => {
    const history = readyForLoad();
    // The coach talks about today's workout only, so today's workout has the bench press.
    const beginner = conductCoach(withBench(input('beginner', history)));
    expect(beginner?.signal.obvious).toBe(true);
    expect(beginner?.signal.headline).toMatch(/ready for more load|load goes up/);
    expect(beginner?.policy.tone).toBe('explain');

    for (const level of ['intermediate', 'advanced'] as const) {
      const card = conductCoach(withBench(input(level, history)));
      const obvious = gatherSignals(input(level, history)).filter((signal) => signal.obvious);
      expect(obvious.length).toBeGreaterThan(0);
      expect(card?.signal.obvious ?? false).toBe(false);
      if (card) {
        expect(card.policy.tone).toBe('brief');
        expect(card.signal.why.length).toBeLessThanOrEqual(2);
      }
    }
  });

  it('returns no card at all when only obvious signals remain', () => {
    const history = readyForLoad();
    const all = gatherSignals(input('advanced', history));
    const card = conductCoach(
      input('advanced', history, { strategy: [], lastExportAt: NOW, workoutCount: 1 }),
    );
    // Whatever else the plan carries, nothing obvious is left on the card.
    expect(card?.signal.obvious ?? false).toBe(false);
    expect(all.some((signal) => signal.obvious)).toBe(true);
  });

  it('shows a stalled lift with its route and a one-tap step that carries the route reference', () => {
    const history = withFullPressWeeks(stalled());
    const card = conductCoach(withBench(input('intermediate', history)));
    expect(card?.signal.domain).toBe('plateau');
    expect(card?.signal.headline).toBe(
      'Barbell Bench Press has stalled for 4 exposures at the prescribed effort',
    );
    expect(card?.signal.why[0]).toMatch(/Best estimated max 215\.8 lb then, 215\.8 lb now/);
    expect(card?.signal.why[1]).toMatch(/^Route: 1 shift the rep range \(now\)/);
    const action = card?.signal.action;
    expect(action?.kind).toBe('recalibrate');
    expect(action?.kind === 'recalibrate' && action.trigger).toMatchObject({
      type: 'rep-range',
      reps: [6, 10],
      tried: true,
    });
    // The range goes with the step: its sessions are planned in it, not today's alone.
    expect(action?.route).toEqual({
      exerciseId: BENCH,
      step: 0,
      baselineE1rm: 215.8,
      reps: [6, 10],
    });
    expect(action?.label).toBe('Shift to 6-10 reps for 2 sessions');
  });

  it('starts with a set more where the lift has been well short of its weekly sets', () => {
    // Three sets for the chest a week, of ten or more.
    const route = (overrides: Partial<CoachInput> = {}) =>
      gatherSignals(withBench(input('intermediate', stalled(), overrides))).find(
        (signal) => signal.source === 'stall: route',
      );
    const card = route();
    expect(card?.why[1]).toBe(
      'Route: 1 add a set (now) → 2 shift the rep range → 3 swap for a variation → 4 short deload.',
    );
    expect(card?.why[2]).toMatch(
      /^Step 1: one more working set\. The muscles it trains have been well short of their weekly sets/,
    );
    const action = card?.action;
    expect(action?.route).toEqual({
      exerciseId: BENCH,
      step: 3,
      baselineE1rm: 215.8,
      volumeFirst: true,
    });
    if (action?.kind !== 'recalibrate') throw new Error('no step');
    expect(action.trigger).toMatchObject({ type: 'sets', workingDelta: 1 });
    // Taken, the route opens in that order, and the steps after it follow in theirs.
    const { step, baselineE1rm, volumeFirst } = action.route!;
    const taken = applyRouteStep(emptyRoutes(), BENCH, step, baselineE1rm, NOW, { volumeFirst });
    const applied = route({ routes: taken });
    expect(applied?.why[1]).toMatch(/^Route: 1 add a set \(applied\) → 2 shift/);
    expect(applied?.why[2]).toMatch(/^Step 1 is in place since/);
    const next = { ...taken, routes: { [BENCH]: { ...taken.routes[BENCH]!, step: 0 } } };
    const second = route({ routes: next });
    expect(second?.why[1]).toMatch(/^Route: 1 add a set \(done\) → 2 shift the rep range \(now\)/);
    expect(second?.why[2]).toMatch(/^Step 2: a different rep range/);
  });

  describe('the set more', () => {
    const fine: Readiness = {
      energy: 4,
      soreness: 2,
      sleep: 4,
      motivation: 4,
      jointDiscomfort: [],
      timePressure: false,
    };
    const offer = (overrides: Partial<CoachInput> = {}, sets = 0, minutes = 60) => {
      const base = withBench(input('intermediate', stalled(), overrides));
      const choice = minutes === 45 ? 45 : 'default';
      base.workout.duration = { ...base.workout.duration, choice, targetMinutes: minutes };
      const [first] = allEntries(base.workout.blocks);
      const last = first!.sets.at(-1)!;
      first!.sets = [
        ...first!.sets,
        ...Array.from({ length: sets }, (_, more) => ({ ...last, index: last.index + 1 + more })),
      ];
      return gatherSignals(base).find((signal) => signal.source === 'stall: route');
    };
    const on = (change: Partial<SessionConstraints>) =>
      offer({ constraints: { ...emptyConstraints(), ...change } });

    it.each<[string, Partial<SessionConstraints>]>([
      ['made easier', { intensity: -1 }],
      ['of a hard start', { badStart: true }],
      ['of a head cold', { readiness: { ...fine, illness: 'head' } }],
      ['very sore', { readiness: { ...fine, soreness: 5 } }],
      ['after a short night', { readiness: { ...fine, sleep: 1 } }],
      ['in a deload week', { deload: { startsAt: NOW, endsAt: '2026-09-17T12:00:00.000Z' } }],
      ['gone lighter for the chest', { lighter: ['chest'] }],
    ])('waits on a day %s, the card with it', (_, change) => {
      expect(on({ readiness: fine })?.action).toMatchObject({
        trigger: { type: 'sets', workingDelta: 1, tried: true },
      });
      expect(on(change)).toBeUndefined();
    });

    it('is passed over for the next step where the lift has the most sets a plan gives', () => {
      expect(offer({}, 0)?.action).toMatchObject({ route: { step: 3 } });
      const full = offer({}, 1);
      expect(full?.why[1]).toMatch(
        /^Route: 1 add a set \(passed over\) → 2 shift the rep range \(now\)/,
      );
      expect(full?.why[2]).toMatch(
        /^Step 1, a set more, is no step: it has as many here as the day has room for with no muscle going short\. Step 2: /,
      );
      expect(full?.action).toMatchObject({ route: { step: 0, reps: [6, 10] } });
    });

    it('waits where the day is shorter than its weekday usually is, and is passed over where all are', () => {
      expect(offer({ duration: 45 }, 1, 45)).toBeUndefined();
      const pressed = { ...emptyConstraints(), readiness: { ...fine, timePressure: true } };
      expect(offer({ constraints: pressed }, 1, 45)).toBeUndefined();
      // A time to end by at the day's own length makes it no shorter: who always sets one had no step.
      const ending = (at: string, overrides: Partial<CoachInput> = {}) => {
        const constraints = { ...emptyConstraints(), endBy: `2026-09-10T${at}:00.000Z` };
        return offer({ constraints, ...overrides }, 1)?.why[1];
      };
      expect(ending('13:00')).toMatch(/add a set \(passed over\)/);
      expect(ending('12:57')).toMatch(/add a set \(passed over\)/);
      expect(ending('12:45')).toBeUndefined();
      // Under way it is read from the start, whatever is left of it.
      const underway = { ...emptyCompleted(), startedAt: '2026-09-10T11:30:00.000Z' };
      expect(ending('12:30', { completed: underway })).toMatch(/add a set \(passed over\)/);
      expect(offer({ completed: underway }, 1, 40)?.why[1]).toMatch(/add a set \(passed over\)/);
      // Every Thursday trained at 45 minutes: this one is as long as they come.
      const thursdays = [21, 14, 7].map((daysAgo) => ({
        ...record(daysAgo, 'back-squat', [[5, 185, 2]]),
        durationChoice: 45 as const,
      }));
      const history = [...stalled(), ...thursdays].sort((a, b) =>
        a.startedAt.localeCompare(b.startedAt),
      );
      const always = offer({ duration: 45, history }, 1, 45);
      expect(always?.why[1]).toMatch(/^Route: 1 add a set \(passed over\) → 2 shift the rep range/);
      expect(always?.action).toMatchObject({ route: { step: 0 } });
      expect(offer({ constraints: pressed, history }, 1, 45)?.action).toBeDefined();
      // One longer than they come is no shorter for it, and the lifter's own 30 are, of those 45.
      expect(offer({ history }, 1)?.why[1]).toMatch(/add a set \(passed over\)/);
      const usual = createDefaultProfile(NOW);
      const profile = { ...usual, schedule: { ...usual.schedule, typicalDurationMinutes: 30 } };
      expect(offer({ history, profile }, 1, 30)).toBeUndefined();
    });

    /** A lifter pushing a lift. */
    const pushing = (exerciseId: string) => ({
      ...createDefaultProfile(NOW),
      pushLift: {
        exerciseId,
        target: 275,
        units: 'lb' as const,
        since: '2026-08-20T12:00:00.000Z',
      },
    });
    /** The bench press flat for as many sessions, the last three days back. */
    const flat = (count: number) =>
      Array.from({ length: count }, (_, back) =>
        record(3 + 7 * back, BENCH, [
          [5, 185, 2],
          [5, 185, 2],
          [5, 185, 2],
        ]),
      ).reverse();
    /** Its route, open for longer than that. */
    const open = (route: Partial<CoachRoute> = {}, volumeFirst = true) => {
      const opened = openedRoute(BENCH, 215, '2026-07-01T12:00:00.000Z', volumeFirst);
      return { ...emptyRoutes(), routes: { [BENCH]: { ...opened, ...route } } };
    };

    it('waits through six of the lift’s sessions, and is passed over from there', () => {
      // A time to end by leaves nothing in the log: a lifter whose every day ends early would wait for ever.
      const short = (count: number, route: Partial<CoachRoute> = {}) =>
        offer({ duration: 45, history: flat(count), routes: open(route) }, 1, 45);
      expect(short(5)).toBeUndefined();
      const over = short(6);
      expect(over?.why[1]).toMatch(
        /^Route: 1 add a set \(passed over\) → 2 shift the rep range \(now\)/,
      );
      expect(over?.why[2]).toMatch(
        /^Step 1, a set more, is no step: today takes no set more, and 6 sessions have gone by without it\. Step 2: /,
      );
      expect(over?.action).toMatchObject({ route: { step: 0 } });
      // From the last step taken, whichever that was, and from the route's start.
      const applied: AppliedStep[] = [{ step: 1, at: '2026-08-20T12:00:00.000Z' }];
      expect(short(6, { applied })).toBeUndefined();
      expect(short(6, { startedAt: '2026-08-20T12:00:00.000Z' })).toBeUndefined();
      // A day made easier too; on one with room for it, it is on offer as before.
      const easier = { ...emptyConstraints(), intensity: -1 };
      expect(offer({ constraints: easier, history: flat(5), routes: open() })).toBeUndefined();
      expect(offer({ constraints: easier, history: flat(6), routes: open() })?.why[2]).toMatch(
        /^Step 1, a set more, is no step: today takes no set more, and 6 sessions have gone/,
      );
      const six = { history: flat(6), routes: open() };
      expect(offer(six)?.action).toMatchObject({ route: { step: 3 } });
      // Set by hand for the day, its sets are settled: nothing is said of them, nor passed over for it.
      const byHand = withBench(input('intermediate', flat(6), { routes: open() }));
      allEntries(byHand.workout.blocks)[0]!.manual = { sets: true };
      expect(gatherSignals(byHand).some(({ source }) => source === 'stall: route')).toBe(false);
    });

    it('is said to be in today’s plan only where a tap puts it there', () => {
      const card = (change: Partial<CoachInput>, begun: boolean) => {
        const base = withBench(input('intermediate', stalled(), change));
        const [first] = allEntries(base.workout.blocks);
        const set = { entryId: first!.id, exerciseId: BENCH, setIndex: first!.sets[0]!.index };
        const logged = { ...set, kind: 'working' as const, reps: 5, weight: 185, rir: 2 };
        if (begun) base.completed.sets = [{ ...logged, completedAt: NOW }];
        return gatherSignals(base).find((signal) => signal.source === 'stall: route');
      };
      const inPlan = /It is in today's plan and the lift's next one with room for it\.$/;
      expect(card({}, false)?.why[2]).toMatch(inPlan);
      // The lift begun, or the workout over, the card reads on with no button.
      for (const status of ['active', 'completed'] as const) {
        const read = card({ status }, true);
        expect(read?.why[2]).toMatch(
          /^Step 1: one more working set\. .+ where a set more does most\.$/,
        );
        expect(read?.action).toBeNull();
      }
    });

    it('as the last step, passed over, leaves another lift to pick, and no step marked as taken', () => {
      const applied: AppliedStep[] = [0, 1, 2].map((step) => ({
        step,
        at: `2026-07-0${step + 2}T12:00:00.000Z`,
      }));
      const last = { step: 3, applied };
      const room = offer({ history: flat(6), routes: open(last, false) });
      expect(room?.why[1]).toMatch(/4 add a set \(now\)\.$/);
      const full = offer({ history: flat(6), routes: open(last, false) }, 1);
      expect(full?.why[1]).toMatch(/3 short deload \(done\) → 4 add a set \(passed over\)\.$/);
      expect(full?.why[2]).toBe(
        'Step 4, a set more, is no step: it has as many here as the day has room for with no muscle going short. No step is left for it here: change the exercise for this pattern for a block.',
      );
      expect(full?.action).toMatchObject({
        kind: 'alternatives',
        label: 'Pick a different exercise',
      });
      expect(full?.action).not.toHaveProperty('route');
      // So too after six sessions without it on short days or easier ones: who has no other waits for none.
      const easier = { ...emptyConstraints(), intensity: -1 };
      for (const [change, sets, minutes] of [
        [{ duration: 45 }, 1, 45],
        [{ constraints: easier }, 0, 60],
      ] as const) {
        const six = offer(
          { history: flat(6), routes: open(last, false), ...change },
          sets,
          minutes,
        );
        expect(six?.why[2]).toMatch(
          /6 sessions have gone by without it\. No step is left for it here: change the exercise/,
        );
        expect(six?.action).toMatchObject({ kind: 'alternatives' });
        const five = { history: flat(5), routes: open(last, false), ...change };
        expect(offer(five, sets, minutes)).toBeUndefined();
      }
      // While another lift for its muscles is pushed they hold at their sets, however long that is.
      const pushed = { profile: pushing('dumbbell-bench-press'), routes: open(last, false) };
      expect(offer({ ...pushed, history: flat(6) })?.why[2]).toMatch(
        /its muscles hold at their sets while a lift is pushed\. No step is left for it here/,
      );
    });

    it('so with a deload last that no weight here gives, but on a finished workout or a lift begun', () => {
      const applied: AppliedStep[] = [3, 0, 1].map((step, at) => ({
        step,
        at: `2026-08-0${at + 1}T12:00:00.000Z`,
      }));
      const atTheBar = (overrides: Partial<CoachInput> = {}, begun = false) => {
        const routes = open({ step: 2, applied });
        const base = withBench(input('intermediate', flat(6), { routes, ...overrides }));
        const [first] = allEntries(base.workout.blocks);
        first!.sets = first!.sets.map((set) => ({ ...set, targetWeight: 45 }));
        const done = { entryId: first!.id, exerciseId: BENCH, setIndex: first!.sets.at(-1)!.index };
        const logged = { ...done, kind: 'working' as const, reps: 5, weight: 45, rir: 2 };
        if (begun) base.completed.sets = [{ ...logged, completedAt: NOW }];
        return gatherSignals(base).find((signal) => signal.source === 'stall: route');
      };
      expect(atTheBar()?.why[2]).toMatch(
        /short deload, needs a lighter weight .* No step is left for it here/,
      );
      expect(atTheBar()?.action).toMatchObject({ kind: 'alternatives' });
      // The lift to push is not one to leave.
      expect(atTheBar({ profile: pushing(BENCH) })).toBeUndefined();
      expect(atTheBar({ profile: pushing('back-squat') })?.action).not.toBeNull();
      expect(atTheBar({ status: 'completed' })?.action).toBeNull();
      expect(atTheBar({ status: 'active' }, true)?.action).toBeNull();
    });

    it('is passed over where the lift is one to push, whose muscles hold at their sets', () => {
      const profile = {
        ...createDefaultProfile(NOW),
        pushLift: {
          exerciseId: BENCH,
          target: 275,
          units: 'lb' as const,
          since: '2026-08-20T12:00:00.000Z',
        },
      };
      const pushed = offer({ profile });
      expect(pushed?.why[2]).toMatch(
        /^Step 1, a set more, is no step: its muscles hold at their sets while a lift is pushed\. Step 2: /,
      );
      expect(pushed?.action).toMatchObject({ route: { step: 0 } });
      // On a shorter day too: the days after hold them as this one does.
      expect(offer({ profile, duration: 45 }, 0, 45)?.action).toMatchObject({ route: { step: 0 } });
    });
  });

  it('walks the route: the applied step is done, the next step is on offer', () => {
    const history = stalled();
    const routes = applyRouteStep(emptyRoutes(), BENCH, 0, 215.8, NOW);
    // Just applied: the step stays in place with no action until the exposures decide.
    const justApplied = conductCoach(withBench(input('advanced', history, { routes })));
    expect(justApplied?.signal.why[1]).toMatch(/1 shift the rep range \(applied\)/);
    expect(justApplied?.signal.action).toBeNull();
    // Not now on that note sets it aside for this workout; the next step's offer is not hidden.
    const aside = [setAsideKey(justApplied!.signal)];
    const setAside = conductCoach(
      withBench(input('advanced', history, { routes, accepted: aside })),
    );
    expect(setAside?.signal.source ?? 'none').not.toBe('stall: route');
    const advanced = { ...routes, routes: { [BENCH]: { ...routes.routes[BENCH]!, step: 1 } } };
    const card = conductCoach(
      withBench(input('advanced', history, { routes: advanced, accepted: aside })),
    );
    expect(card?.signal.why[1]).toMatch(
      /1 shift the rep range \(done\) → 2 swap for a variation \(now\)/,
    );
    expect(card?.signal.action?.kind).toBe('alternatives');
    expect(card?.signal.action?.route?.step).toBe(1);

    // A route moves on only from a step taken, so every step before the one on offer was taken.
    const taken = (through: number) =>
      [0, 1, 2, 3]
        .slice(0, through + 1)
        .reduce((all, step) => applyRouteStep(all, BENCH, step, 215.8, NOW), emptyRoutes());
    const deload = { ...routes, routes: { [BENCH]: { ...taken(1).routes[BENCH]!, step: 2 } } };
    const third = conductCoach(withBench(input('advanced', history, { routes: deload })));
    expect(third?.signal.action?.kind).toBe('recalibrate');
    if (third?.signal.action?.kind === 'recalibrate') {
      expect(third.signal.action.major).toBe(true);
      expect(third.signal.action.label).toMatch(/^Deload to /);
    }

    const exhausted = {
      ...routes,
      routes: { [BENCH]: { ...taken(3).routes[BENCH]!, step: 3, exhausted: true } },
    };
    const last = conductCoach(withBench(input('advanced', history, { routes: exhausted })));
    expect(last?.signal.headline).toBe(
      'Barbell Bench Press: every route step tried, still stalled',
    );
    expect(last?.signal.action?.kind).toBe('alternatives');
  });

  it('diagnoses undershooting separately and offers the next load step', () => {
    const easy = [23, 16, 9, 3].map((daysAgo) =>
      record(daysAgo, BENCH, [
        [5, 185, 4],
        [5, 185, 4],
      ]),
    );
    const card = conductCoach(withBench(input('advanced', easy)));
    expect(card?.signal.headline).toBe(
      'Barbell Bench Press: 4 exposures without progress, sets ending too easy',
    );
    expect(card?.signal.action?.kind).toBe('recalibrate');
    expect(card?.signal.action?.route).toBeUndefined();
  });

  it('keeps a stalled lift off a day without it, and brings it back with its step on a day that has it', () => {
    const history = stalled();
    const base = input('intermediate', history);
    const without = {
      ...base.workout,
      blocks: base.workout.blocks
        .map((block) => ({
          ...block,
          entries: block.entries.filter((entry) => entry.exerciseId !== BENCH),
        }))
        .filter((block) => block.entries.length > 0),
    };
    expect(allEntries(without.blocks).some((entry) => entry.exerciseId === BENCH)).toBe(false);
    // The note exists, but it is about a lift today's workout does not have.
    expect(
      gatherSignals({ ...base, workout: without }).some((signal) => signal.exerciseId === BENCH),
    ).toBe(true);
    const card = conductCoach({ ...base, workout: without });
    expect(card?.signal.exerciseId).not.toBe(BENCH);
    expect(card?.signal.headline ?? '').not.toMatch(/Bench Press/);
    for (const status of ['active', 'paused', 'completed'] as const) {
      expect(conductCoach({ ...base, workout: without, status })?.signal.exerciseId).not.toBe(
        BENCH,
      );
    }
    const onBenchDay = conductCoach(withBench(base));
    expect(onBenchDay?.signal.exerciseId).toBe(BENCH);
    expect(onBenchDay?.signal.action).not.toBeNull();
  });

  it('stays quiet about a declined offer for a week, and for good after two declines', () => {
    const history = stalled();
    const base = withBench(input('intermediate', history));
    const card = conductCoach(base);
    expect(card?.signal.source).toBe('stall: route');
    const once = recordDecline(emptyDeclines(), card!.signal, NOW);
    expect(isDeclined(once, card!.signal, NOW)).toBe(true);
    const later = new Date(Date.parse(NOW) + 8 * 86_400_000).toISOString();
    expect(isDeclined(once, card!.signal, later)).toBe(false);
    const twice = recordDecline(once, card!.signal, later);
    expect(isDeclined(twice, card!.signal, '2027-01-01T00:00:00.000Z')).toBe(true);
    const quiet = conductCoach({ ...base, declines: once });
    expect(quiet?.signal.source ?? 'none').not.toBe('stall: route');
    // Safety never goes quiet.
    expect(
      isDeclined(
        recordDecline(emptyDeclines(), { source: 'session pain', exerciseId: BENCH }, NOW),
        { ...card!.signal, domain: 'safety', source: 'session pain' },
        NOW,
      ),
    ).toBe(false);
  });
});

describe('a finished workout takes no tap that would change it', () => {
  it('offers no route step, no load step, no swap and no check-in once it is over', () => {
    const finished = (
      history: WorkoutRecord[],
      overrides: Partial<CoachInput> = {},
      level: ExperienceLevel = 'intermediate',
    ) => ({
      ...withBench(input(level, history, overrides)),
      status: 'completed' as const,
    });
    // A stalled bench press: the route is a note, not a step recorded as applied.
    const route = gatherSignals(finished(stalled())).find((s) => s.source === 'stall: route');
    expect(route).toBeDefined();
    expect(route?.action).toBeNull();
    const easy = [23, 16, 9, 3].map((daysAgo) =>
      record(daysAgo, BENCH, [
        [5, 185, 4],
        [5, 185, 4],
      ]),
    );
    const under = gatherSignals(finished(easy, {}, 'advanced')).find(
      (s) => s.source === 'stall: undershooting',
    );
    expect(under).toBeDefined();
    expect(under?.action).toBeNull();
    // Warnings and a check-in were for the sets still to come.
    const withPain = finished([], {
      constraints: { ...emptyConstraints(), painJoints: ['shoulder'] },
    });
    expect(gatherSignals(withPain).some((s) => s.domain === 'safety')).toBe(false);
    const tired = finished([], {
      fatigue: { ...input('intermediate', []).fatigue, level: 'high', evidence: ['Tired.'] },
    });
    const recovery = gatherSignals(tired).find((s) => s.source === 'fatigue');
    expect(recovery).toBeDefined();
    expect(recovery?.action).toBeNull();
  });

  it('keeps a focus for the next session, which a finished workout can still take', () => {
    const note = {
      kind: 'coverage' as const,
      recommendation: 'adjust-volume' as const,
      headline: 'Triceps is under its weekly target',
      why: ['Under half the weekly sets two weeks running.'],
      muscle: 'triceps' as const,
      sessions: 2,
      confidence: 'medium' as const,
      severity: 1,
    };
    const done = {
      ...input('intermediate', [], { strategy: [note] }),
      status: 'completed' as const,
    };
    const signal = gatherSignals(done).find((s) => s.source === 'strategy: coverage');
    expect(signal?.action?.kind).toBe('focus');
    // A focus already set is not offered again: the tap would only push its end out.
    const already = { ...done, focus: 'triceps' as const };
    expect(gatherSignals(already).some((s) => s.source === 'strategy: coverage')).toBe(false);
  });
});
