import { describe, expect, it } from 'vitest';
import { createDefaultProfile } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { RECORD_NOW, record, withFullPressWeeks } from '../../test/records';
import { coachingPolicy } from '../coach/experience';
import { withReadReserve } from '../progression/reserveCheck';
import {
  applyRouteStep,
  describeRoute,
  detectStalls,
  emptyRoutes,
  reconcileRoutes,
  routeStepTaken,
  shortOfSets,
  stepAfter,
  stepNumber,
  trialsOf,
  withoutRouteStep,
  type CoachRoute,
  type CoachRoutes,
} from './plateau';

const profile = createDefaultProfile(RECORD_NOW);
const intermediate = coachingPolicy('intermediate');
const beginner = coachingPolicy('beginner');
const BENCH = 'barbell-bench-press';

/** Four bench exposures at 185 × 5 with RIR at the prescribed 2: no progress at full effort. */
function stalledHistory(days = [21, 14, 7, 1]) {
  return days.map((daysAgo) =>
    record(daysAgo, BENCH, [
      [5, 185, 2],
      [5, 185, 2],
      [5, 185, 2],
    ]),
  );
}

describe('stall detection by exposure', () => {
  it('needs the policy number of exposures before it calls a stall', () => {
    expect(detectStalls(stalledHistory([14, 7, 1]), profile, intermediate)).toEqual([]);
    expect(detectStalls(stalledHistory([14, 7, 1]), profile, beginner)).toHaveLength(1);
  });

  it('calls a stall at prescribed effort and reads the evidence', () => {
    const [stall] = detectStalls(stalledHistory(), profile, intermediate);
    expect(stall).toMatchObject({
      exerciseId: BENCH,
      kind: 'stalled-at-effort',
      exposures: 4,
      effortMet: 4,
      effortUnknown: 0,
    });
    expect(stall!.why[0]).toMatch(/Best estimated max 215\.8 lb then, 215\.8 lb now/);
    expect(stall!.why[1]).toBe('Prescribed effort was reached in 4 of 4 logged exposures.');
  });

  it('does not call a stall when the max moved, when reps were missed, or without a weight', () => {
    const moved = [...stalledHistory([21, 14, 7]), record(1, BENCH, [[6, 190, 2]])];
    expect(detectStalls(moved, profile, intermediate)).toEqual([]);
    const missed = [
      record(21, BENCH, [[5, 185, 2]]),
      record(14, BENCH, [[3, 185, 0]]),
      record(7, BENCH, [[3, 185, 0]]),
      record(1, BENCH, [[5, 185, 2]]),
    ];
    expect(detectStalls(missed, profile, intermediate)).toEqual([]);
    const bodyweight = [21, 14, 7, 1].map((d) => record(d, 'push-up', [[12, null, 2]], [8, 12]));
    expect(detectStalls(bodyweight, profile, intermediate)).toEqual([]);
  });

  it('diagnoses undershooting when the sets end far from the prescribed effort', () => {
    const easy = [21, 14, 7, 1].map((d) =>
      record(d, BENCH, [
        [5, 185, 4],
        [5, 185, 4],
      ]),
    );
    const [stall] = detectStalls(easy, profile, intermediate);
    expect(stall?.kind).toBe('undershooting');
    expect(stall?.why[1]).toMatch(/4 reps in reserve on average/);
  });
});

describe('a stall read through reserve checks', () => {
  it('quotes the reserve as logged beside what the rules read it as', () => {
    const curls = [21, 14, 7, 1].map((d) =>
      record(
        d,
        'cable-curl',
        [
          [12, 40, 1],
          [12, 40, 1],
        ],
        [10, 15],
        1,
      ),
    );
    const read = withReadReserve(curls, { correction: 2, band: [11, 15] });
    const [stall] = detectStalls(read as typeof curls, profile, intermediate);
    expect(stall?.why[1]).toMatch(
      /^Sets ended 3 reps in reserve on average \(1 as logged, read through your reserve checks\)/,
    );
  });
});

const NOW = '2026-09-24T12:00:00.000Z';
/** The workout as one whose plan had the step being tried on each of its lifts. */
const asTried = <T extends WorkoutRecord>(workout: T): T => ({
  ...workout,
  entries: workout.entries.map((entry) => ({ ...entry, tried: true as const })),
});

describe('coach routes', () => {
  it('opens a route for a stall, advances after the step had its exposures, and closes when the max moves', () => {
    const history = stalledHistory();
    const stalls = detectStalls(history, profile, intermediate);
    const opened = reconcileRoutes(emptyRoutes(), stalls, history, intermediate, RECORD_NOW);
    expect(opened.events).toEqual([
      {
        exerciseId: BENCH,
        kind: 'started',
        step: 0,
        detail: 'Stalled for 4 exposures; route opened.',
      },
    ]);
    const route = opened.routes.routes[BENCH]!;
    expect(route.step).toBe(0);
    expect(describeRoute(route)).toBe(
      '1 shift the rep range (now) → 2 swap for a variation → 3 short deload → 4 add a set',
    );

    // The lifter taps the step; two more flat exposures pass.
    const applied = applyRouteStep(opened.routes, BENCH, 0, route.baselineE1rm, RECORD_NOW);
    expect(applied.routes[BENCH]!.applied).toEqual([{ step: 0, at: RECORD_NOW }]);
    const later = '2026-09-20T12:00:00.000Z';
    const flat = [
      ...history,
      {
        ...record(0, BENCH, [[5, 185, 2]]),
        id: 'f1',
        startedAt: '2026-09-14T12:00:00.000Z',
        completedAt: '2026-09-14T12:00:00.000Z',
      },
      {
        ...record(0, BENCH, [[5, 185, 2]]),
        id: 'f2',
        startedAt: '2026-09-18T12:00:00.000Z',
        completedAt: '2026-09-18T12:00:00.000Z',
      },
    ];
    const advanced = reconcileRoutes(
      applied,
      detectStalls(flat, profile, intermediate),
      flat,
      intermediate,
      later,
    );
    expect(advanced.routes.routes[BENCH]!.step).toBe(1);
    expect(advanced.events[0]).toMatchObject({ kind: 'advanced', step: 1 });
    expect(describeRoute(advanced.routes.routes[BENCH]!)).toMatch(
      /^1 shift the rep range \(done\) → 2 swap for a variation \(now\)/,
    );

    // One exposure is not enough to advance again.
    const stepTwo = applyRouteStep(advanced.routes, BENCH, 1, route.baselineE1rm, later);
    const one = [
      ...flat,
      {
        ...record(0, BENCH, [[5, 185, 2]]),
        id: 'f3',
        startedAt: '2026-09-22T12:00:00.000Z',
        completedAt: '2026-09-22T12:00:00.000Z',
      },
    ];
    expect(
      reconcileRoutes(stepTwo, [], one, intermediate, '2026-09-23T12:00:00.000Z').routes.routes[
        BENCH
      ]!.step,
    ).toBe(1);

    // The max moves: the route closes.
    const moved = [
      ...one,
      {
        ...record(0, BENCH, [[6, 195, 2]]),
        id: 'f4',
        startedAt: '2026-09-25T12:00:00.000Z',
        completedAt: '2026-09-25T12:00:00.000Z',
      },
    ];
    const closed = reconcileRoutes(stepTwo, [], moved, intermediate, '2026-09-26T12:00:00.000Z');
    expect(closed.routes.routes[BENCH]).toBeUndefined();
    expect(closed.events[0]).toMatchObject({ kind: 'resolved' });
  });

  it('marks a route exhausted after the last step and never applies a step twice', () => {
    let routes = emptyRoutes();
    for (let step = 0; step < 4; step += 1) {
      routes = applyRouteStep(routes, BENCH, step, 215.8, `2026-09-1${step}T12:00:00.000Z`);
    }
    routes = applyRouteStep(routes, BENCH, 3, 215.8, '2026-09-19T12:00:00.000Z');
    expect(routes.routes[BENCH]!.applied).toHaveLength(4);
    const flat = [
      record(4, BENCH, [[5, 185, 2]]),
      record(2, BENCH, [[5, 185, 2]]),
      {
        ...record(1, BENCH, [[5, 185, 2]]),
        id: 'late',
        startedAt: '2026-09-21T12:00:00.000Z',
        completedAt: '2026-09-21T12:00:00.000Z',
      },
      {
        ...record(1, BENCH, [[5, 185, 2]]),
        id: 'later',
        startedAt: '2026-09-23T12:00:00.000Z',
        completedAt: '2026-09-23T12:00:00.000Z',
      },
    ].map(asTried);
    const done = reconcileRoutes(routes, [], flat, intermediate, '2026-09-24T12:00:00.000Z');
    expect(done.routes.routes[BENCH]!.exhausted).toBe(true);
    expect(done.events[0]?.kind).toBe('exhausted');
    expect(describeRoute(done.routes.routes[BENCH]!)).toMatch(/4 add a set \(tried\)$/);
  });
});

describe('a stalled lift short of its weekly sets', () => {
  const now = RECORD_NOW;
  const short = (history: ReturnType<typeof stalledHistory>, as = profile) =>
    shortOfSets(BENCH, as, history, now);

  it('is read from the middle one of its last four weeks', () => {
    expect(short(stalledHistory())).toBe(true);
    expect(short(withFullPressWeeks(stalledHistory()))).toBe(false);
    // One week cut short among full ones says nothing of the others.
    const [first, ...rest] = stalledHistory();
    expect(short([first!, ...withFullPressWeeks(rest)])).toBe(false);
    // The middle one, whichever week it was.
    const between = [15, 8, 1].flatMap((day, index) =>
      index === 1 ? stalledHistory([day]) : withFullPressWeeks(stalledHistory([day])),
    );
    expect(short(between)).toBe(false);
    // All its prime movers together, on average: half of each one's week is no whole one.
    const half = withFullPressWeeks(stalledHistory(), 4);
    expect(short(half)).toBe(true);
    // Two weeks of log are too few to say.
    expect(short(stalledHistory([8, 1]))).toBe(false);
    // An exercise the catalog no longer has is short of nothing.
    expect(shortOfSets('gone', profile, stalledHistory(), now)).toBe(false);
  });

  it('reads the goals’ own targets, not what a physique adds to them', () => {
    // Enough sets for the goals, and under four fifths of what an emphasis on both muscles asks.
    const history = withFullPressWeeks(stalledHistory(), 7);
    const physique = {
      ...profile,
      physique: { goal: 'custom' as const, emphasis: ['chest' as const, 'triceps' as const] },
    };
    expect(short(history, physique)).toBe(false);
  });

  it('opens its route at the set more, and walks the other steps after it', () => {
    const history = stalledHistory();
    const stalls = detectStalls(history, profile, intermediate);
    const opened = reconcileRoutes(emptyRoutes(), stalls, history, intermediate, now, () => true);
    const route = opened.routes.routes[BENCH]!;
    expect(route).toMatchObject({ step: 3, volumeFirst: true });
    expect(opened.events[0]).toMatchObject({ kind: 'started', step: 3 });
    expect(describeRoute(route)).toBe(
      '1 add a set (now) → 2 shift the rep range → 3 swap for a variation → 4 short deload',
    );
    expect([3, 0, 1, 2].map((step) => stepNumber(route, step))).toEqual([1, 2, 3, 4]);
    expect([3, 0, 1, 2].map((step) => stepAfter({ ...route, step }))).toEqual([0, 1, 2, null]);
    expect([0, 1, 2, 3].map((step) => stepAfter({ step }))).toEqual([1, 2, 3, null]);

    const at = (day: number) => `2026-09-${day}T12:00:00.000Z`;
    const flat = [14, 18].map((day) =>
      asTried({
        ...record(0, BENCH, [[5, 185, 2]]),
        id: `f${day}`,
        startedAt: at(day),
        completedAt: at(day),
      }),
    );
    const applied = applyRouteStep(opened.routes, BENCH, 3, route.baselineE1rm, now);
    const on = reconcileRoutes(applied, [], [...history, ...flat], intermediate, at(20));
    expect(on.events[0]).toMatchObject({ kind: 'advanced', step: 0 });
    expect(describeRoute(on.routes.routes[BENCH]!)).toMatch(
      /^1 add a set \(done\) → 2 shift the rep range \(now\)/,
    );
    // The short deload is its last step.
    const last = { ...applied.routes[BENCH]!, step: 2, applied: [{ step: 2, at: now }] };
    const done = reconcileRoutes(
      { ...applied, routes: { [BENCH]: last } },
      [],
      [...history, ...flat],
      intermediate,
      at(20),
    );
    expect(done.events[0]?.kind).toBe('exhausted');
  });
});

describe('a lift that rotates its rep ranges', () => {
  const heavy = (daysAgo: number, weight = 185) =>
    record(daysAgo, BENCH, [
      [5, weight, 2],
      [5, weight, 2],
    ]);
  const moderate = (daysAgo: number) =>
    record(
      daysAgo,
      BENCH,
      [
        [8, 155, 2],
        [8, 155, 2],
      ],
      [6, 10],
      2,
    );
  const light = (daysAgo: number) =>
    record(
      daysAgo,
      BENCH,
      [
        [12, 130, 1],
        [12, 130, 1],
      ],
      [10, 15],
      1,
    );

  it('is not called stalled because a lighter day reads a lower estimated max', () => {
    // Two flat heavy days with a moderate and a light day between them. Read across ranges the
    // newest four show no better estimate than the oldest; within the heavy range there are
    // only two sessions, which is not yet evidence of anything.
    const history = [heavy(22), moderate(15), light(8), heavy(1)];
    expect(detectStalls(history, profile, intermediate)).toEqual([]);
  });

  it('is called stalled once one range has stood still for the full window', () => {
    const history = [
      heavy(64),
      moderate(57),
      light(50),
      heavy(43),
      moderate(36),
      light(29),
      heavy(22),
      moderate(15),
      light(8),
      heavy(1),
    ];
    const [stall] = detectStalls(history, profile, intermediate);
    expect(stall).toMatchObject({ exerciseId: BENCH, kind: 'stalled-at-effort', exposures: 4 });
    // And a heavy range that is moving clears it, whatever the other days read.
    const moving = [...history.slice(0, -1), heavy(1, 195)];
    expect(detectStalls(moving, profile, intermediate)).toEqual([]);
  });
});

describe('a step being tried', () => {
  /** A session of the lift on a day of September, October counted on, its plan with no step in it. */
  const without = (day: number) => {
    const at = (minute: number) => new Date(Date.UTC(2026, 8, day, 12, minute)).toISOString();
    return {
      ...record(0, BENCH, Array<[number, number, number]>(3).fill([5, 185, 2])),
      id: `after-${day}`,
      startedAt: at(0),
      completedAt: at(30),
    };
  };
  const after = (day: number) => asTried(without(day));
  const taken = (step: number, reps?: [number, number]) =>
    applyRouteStep(emptyRoutes(), BENCH, step, 215.8, RECORD_NOW, { reps });
  const tried = (routes: CoachRoutes, history = stalledHistory(), now = RECORD_NOW) =>
    trialsOf(routes, history, intermediate, now).get(BENCH);

  it('is carried for the sessions that judge it, and no longer', () => {
    expect(tried(taken(3))).toEqual({ sets: 1, left: 2 });
    expect(tried(taken(3), [...stalledHistory(), after(14)])).toEqual({ sets: 1, left: 1 });
    expect(tried(taken(3), [...stalledHistory(), after(14), after(18)])).toBeUndefined();
    expect(tried(taken(0, [6, 10]))).toEqual({ reps: [6, 10], left: 2 });
    expect(tried(emptyRoutes())).toBeUndefined();
  });

  it('counts the sessions that had it: a day with no room for it says nothing of it', () => {
    const run = (...since: WorkoutRecord[]) => tried(taken(3), [...stalledHistory(), ...since]);
    expect(run(without(12), after(14), without(16))).toEqual({ sets: 1, left: 1 });
    expect(run(without(12), after(14), without(16), after(18))).toBeUndefined();
    // Nor does the route judge it before it had both, however many were trained.
    const closes = (...since: WorkoutRecord[]) =>
      reconcileRoutes(taken(3), [], [...stalledHistory(), ...since], intermediate, NOW).events[0]
        ?.kind;
    expect(closes(without(12), after(14), without(16))).toBeUndefined();
    expect(closes(without(12), after(14), without(16), after(18))).toBe('exhausted');
    // Six sessions without its two: the days have no room for it, and the route goes on.
    const none = [12, 14, 16, 18, 20].map(without);
    expect(run(...none)).toEqual({ sets: 1, left: 2 });
    expect(closes(...none)).toBeUndefined();
    expect(run(...none, without(22))).toBeUndefined();
    expect(closes(...none, without(22))).toBe('exhausted');
  });

  it('ends with three weeks away from the lift, before its first session or between two', () => {
    const day = (at: number) => new Date(Date.UTC(2026, 8, at, 12)).toISOString();
    expect(tried(taken(3), stalledHistory(), day(29))).toEqual({ sets: 1, left: 2 });
    expect(tried(taken(3), stalledHistory(), day(31))).toBeUndefined();
    const once = [...stalledHistory(), after(12)];
    expect(tried(taken(3), once, day(32))).toEqual({ sets: 1, left: 1 });
    expect(tried(taken(3), once, day(33))).toBeUndefined();
    // Back since: it stays ended.
    expect(tried(taken(3), [...once, without(40)], day(41))).toBeUndefined();
  });

  it('is a set more or a rep range alone: a swap and a deload are planned elsewhere', () => {
    expect(tried(taken(1))).toBeUndefined();
    expect(tried(taken(2))).toBeUndefined();
    // A range a copy of the app from before it was kept took: only that day had it.
    expect(tried(taken(0))).toBeUndefined();
  });

  it('is the step the route is on, never one before it nor one of a route done with', () => {
    const route = taken(0, [6, 10]).routes[BENCH]!;
    const on = (change: Partial<CoachRoute>) => ({
      ...emptyRoutes(),
      routes: { [BENCH]: { ...route, ...change } },
    });
    expect(tried(on({ step: 1 }))).toBeUndefined();
    expect(tried(on({ exhausted: true }))).toBeUndefined();
  });

  it('is none where what is saved does not read, and never an error', () => {
    const route = taken(0, [6, 10]).routes[BENCH]!;
    for (const saved of [
      null,
      {},
      { ...route, applied: 'yes' },
      { ...route, applied: [null] },
      { ...route, applied: [{ step: 0 }] },
      { ...route, applied: [{ step: 0, at: RECORD_NOW, reps: [10, 6] }] },
      { ...route, applied: [{ step: 0, at: RECORD_NOW, reps: ['6', '10'] }] },
      { ...route, applied: [{ step: 0, at: RECORD_NOW, reps: [6] }] },
    ]) {
      const routes = { ...emptyRoutes(), routes: { [BENCH]: saved as unknown as CoachRoute } };
      expect(tried(routes)).toBeUndefined();
    }
  });

  it('goes with its Undo, and only that tap of it', () => {
    const at = RECORD_NOW;
    const routes = taken(3);
    const undone = withoutRouteStep(routes, { exerciseId: BENCH, step: 3, at });
    expect(undone.routes[BENCH]).toMatchObject({ step: 3, applied: [] });
    expect(tried(undone)).toBeUndefined();
    expect(withoutRouteStep(routes, { exerciseId: BENCH, step: 3, at: 'before' })).toBe(routes);
    expect(withoutRouteStep(routes, { exerciseId: BENCH, step: 0, at })).toBe(routes);
    expect(withoutRouteStep(routes, { exerciseId: 'gone', step: 3, at })).toBe(routes);
  });

  it('gives back with its Undo the steps before it that the tap passed over', () => {
    // A set more first, then a range: the day had no room for the set, and the range was taken.
    const first = { volumeFirst: true };
    const range = applyRouteStep(emptyRoutes(), BENCH, 0, 215.8, RECORD_NOW, {
      ...first,
      reps: [6, 10],
    });
    const step = routeStepTaken(emptyRoutes(), range, BENCH, 0)!;
    expect(step).toEqual({ exerciseId: BENCH, step: 0, at: RECORD_NOW, from: 3 });
    expect(withoutRouteStep(range, step).routes[BENCH]).toMatchObject({ step: 3, applied: [] });
    // In a route already on, back to the step it was at: the one before it stays done with.
    const at = '2026-09-12T12:00:00.000Z';
    const set = applyRouteStep(emptyRoutes(), BENCH, 3, 215.8, RECORD_NOW, first);
    const on = { ...set, routes: { [BENCH]: { ...set.routes[BENCH]!, step: 0 } } };
    const swap = applyRouteStep(on, BENCH, 1, 215.8, at);
    const undone = withoutRouteStep(swap, routeStepTaken(on, swap, BENCH, 1)!);
    expect(undone.routes[BENCH]).toMatchObject({
      step: 0,
      applied: [{ step: 3, at: RECORD_NOW }],
    });
    // None taken, none to take back; and one an older copy saved without it stays where it is.
    expect(routeStepTaken(on, on, BENCH, 0)).toBeUndefined();
    expect(routeStepTaken(on, on, 'gone', 0)).toBeUndefined();
    const older = withoutRouteStep(range, { ...step, from: undefined });
    expect(older.routes[BENCH]).toMatchObject({ step: 0, applied: [] });
  });
});
