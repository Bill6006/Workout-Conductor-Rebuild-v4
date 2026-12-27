import { describe, expect, it } from 'vitest';
import { PhysiqueShiftSchema, WorkoutRecordSchema } from '../../core/validation/workoutRecord';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import type { GeneratedWorkout, SetPrescription, WorkoutEntry } from '../workout/types';
import {
  asTheGoalsHadIt,
  keptByTheGoals,
  shiftBetween,
  shiftLeftOut,
  shiftSettled,
  toldBetween,
  toldSettled,
} from './physiqueShift';

/**
 * What the Physique Goal changed of a day, and the day read as the goals alone would have had it
 * (docs/research/physique-delivery.md). Synthetic data only.
 */

type Lift = [exerciseId: string, sets: number, reps?: number, rir?: number];

const setsOf = (sets: number, reps: number, rir: number): SetPrescription[] => [
  // A warm-up counts for nothing on either side.
  {
    index: 0,
    kind: 'warmup',
    targetReps: [5, 5],
    targetRir: 5,
    targetWeight: null,
    restSeconds: 60,
  },
  ...Array.from({ length: sets }, (_, index) => ({
    index: index + 1,
    kind: 'working' as const,
    targetReps: [reps, reps + 2] as [number, number],
    // The last set is the hardest, as a plan asks it of an isolation lift.
    targetRir: index === sets - 1 ? rir : rir + 1,
    targetWeight: null,
    restSeconds: 60,
  })),
];
const plan = (lifts: Lift[], estimatedMinutes = 60) =>
  ({
    blocks: lifts.map(([exerciseId, sets, reps = 10, rir = 1]) => ({
      id: `b-${exerciseId}`,
      kind: 'straight',
      label: '',
      entries: [
        { id: `e-${exerciseId}`, exerciseId, sets: setsOf(sets, reps, rir) },
      ] as unknown as WorkoutEntry[],
      rounds: 1,
      restBetweenRoundsSeconds: 0,
    })),
    duration: { estimatedMinutes },
  }) as Pick<GeneratedWorkout, 'blocks' | 'duration'>;

const STARTED = '2026-09-10T17:00:00.000Z';
const trained = (
  lifts: [exerciseId: string, reps: (number | 'warmup' | 'missed')[]][],
  extra: Partial<WorkoutRecord> = {},
): WorkoutRecord => ({
  id: 'w-1',
  startedAt: STARTED,
  completedAt: '2026-09-10T18:00:00.000Z',
  locationId: 'gym',
  templateId: 'push-arms',
  endedEarly: false,
  rating: null,
  skippedExerciseIds: [],
  painJoints: [],
  readiness: null,
  prs: [],
  entries: lifts.map(([exerciseId, reps]) => ({
    exerciseId,
    sets: reps.map((set) => ({
      kind: set === 'warmup' ? ('warmup' as const) : ('working' as const),
      reps: typeof set === 'number' ? set : 5,
      weight: 50,
      rir: 1,
      completed: set !== 'missed',
    })),
  })),
  ...extra,
});
const repsOf = (record: WorkoutRecord) =>
  Object.fromEntries(
    record.entries.map((entry) => [
      entry.exerciseId,
      entry.sets.map((set) => (set.kind === 'warmup' ? 'warmup' : set.completed ? set.reps : 'no')),
    ]),
  );

describe('what the physique changed of a plan', () => {
  it('is nothing where every lift has its sets, whatever order they come in', () => {
    const goals = plan([
      ['barbell-bench-press', 4],
      ['ez-bar-curl', 3],
    ]);
    const same = plan(
      [
        ['ez-bar-curl', 3],
        ['barbell-bench-press', 4],
      ],
      61,
    );
    expect(shiftBetween(goals, same)).toBeUndefined();
  });

  it('is each lift’s sets beside the goals’ plan, theirs with what they asked of them', () => {
    const goals = plan(
      [
        ['barbell-bench-press', 4],
        ['ez-bar-curl', 3, 12, 0],
        ['cable-pushdown', 4, 10, 1],
      ],
      58,
    );
    const shaped = plan(
      [
        ['barbell-bench-press', 4],
        ['lateral-raise', 3],
        ['cable-pushdown', 2, 10, 1],
      ],
      60,
    );
    expect(shiftBetween(goals, shaped)).toEqual({
      lifts: {
        // Out of the plan: its three sets, their reps and the least they were to hold back.
        'ez-bar-curl': { sets: 3, reps: 12, rir: 0 },
        'cable-pushdown': { sets: 2, reps: 10, rir: 1 },
        // The physique's own: taken off again, with nothing to ask of it.
        'lateral-raise': { sets: -3 },
      },
      minutes: -2,
    });
  });

  it('keeps the least a lift’s sets were to hold back: a top set’s, before lighter ones', () => {
    const goals = plan([['incline-dumbbell-press', 3, 8, 1]]);
    for (const { entries } of goals.blocks) entries[0]!.sets.reverse();
    expect(shiftBetween(goals, plan([]))?.lifts).toEqual({
      'incline-dumbbell-press': { sets: 3, reps: 8, rir: 1 },
    });
  });

  it('tells a day of the same sets in another order, or paired another way, from the same day', () => {
    const lifts: Lift[] = [
      ['lateral-raise', 3],
      ['cable-triceps-pushdown', 3],
    ];
    const one = plan(lifts) as unknown as GeneratedWorkout;
    const read = (other: unknown) => toldBetween(one, other as GeneratedWorkout);
    expect(read(plan(lifts))).toBeUndefined();
    expect(read(plan([...lifts].reverse()))).toEqual({ lifts: {} });
    const [first, ...rest] = one.blocks;
    expect(read({ ...one, blocks: [{ ...first!, kind: 'superset' }, ...rest] })).toEqual({
      lifts: {},
    });
    expect(read(plan([['lateral-raise', 3]]))?.lifts).toHaveProperty('cable-triceps-pushdown');
  });

  it('names no minutes where both take as long', () => {
    const shift = shiftBetween(plan([['ez-bar-curl', 3]]), plan([['ez-bar-curl', 2]]));
    expect(shift).toEqual({ lifts: { 'ez-bar-curl': { sets: 1, reps: 10, rir: 1 } } });
  });
});

describe('the lifts a plan built again keeps, as the goals alone would have had them', () => {
  /** A kept lift of so many working sets, and what they come to as the goals had it. */
  const kept = (exerciseId: string, sets: number, extra: Partial<WorkoutEntry> = {}) => ({
    entry: {
      id: `e-${exerciseId}`,
      exerciseId,
      slot: 4,
      sets: setsOf(sets, 10, 1),
      ...extra,
    } as unknown as WorkoutEntry,
    frozen: false,
  });
  const read = (...args: Parameters<typeof keptByTheGoals>) =>
    keptByTheGoals(...args).map(({ entry }) => ({
      id: entry.exerciseId,
      sets: entry.sets.filter((set) => set.kind === 'working').length,
      ...(entry.carried === undefined ? {} : { carried: entry.carried }),
    }));

  it('are as they are where the physique changed nothing', () => {
    const keep = [kept('lateral-raise', 5, { carried: 2 })];
    expect(keptByTheGoals(keep, undefined)).toEqual(keep);
  });

  it('give up the sets it gave them, take back those it took, and leave out one it brought', () => {
    const shift = {
      lifts: {
        'lateral-raise': { sets: -2 },
        'ez-bar-curl': { sets: 1, reps: 12, rir: 0 },
        'straight-arm-pulldown': { sets: -2 },
      },
    };
    const keep = [
      kept('lateral-raise', 5),
      kept('ez-bar-curl', 2, { gave: { to: 'chin-up', for: 'lats' }, slot: 3 }),
      kept('straight-arm-pulldown', 2, { slot: 6 }),
      kept('barbell-bench-press', 4, { slot: 0 }),
    ];
    const places = [
      { slot: 5, from: 'skull-crusher', for: 'side-delts' as const, to: 4, sets: 2 },
      { slot: 6, from: 'dumbbell-curl', for: 'lats' as const, sets: 2 },
    ];
    expect(read(keep, shift, places)).toEqual([
      { id: 'lateral-raise', sets: 3 },
      { id: 'ez-bar-curl', sets: 3 },
      { id: 'barbell-bench-press', sets: 4 },
    ]);
    const [raise, curl] = keptByTheGoals(keep, shift, places);
    // The last of the raise's five go, whichever were done.
    const indexes = (entry: WorkoutEntry) => entry.sets.map((set) => set.index);
    expect(indexes(raise!.entry)).toEqual(indexes(keep[0]!.entry).slice(0, 4));
    expect(curl!.entry.gave).toBeUndefined();
    // The plan's own lifts are left as they were.
    expect(keep[0]!.entry.sets).toHaveLength(6);
    expect(keep[1]!.entry.gave).toBeDefined();
  });

  it('say which of their sets the week’s need gave, past the lift’s own', () => {
    // Three of its own and one the week asked; the physique's plan has two of a place on the three.
    const shift = { lifts: { 'lateral-raise': { sets: -1 }, 'skull-crusher': { sets: 3 } } };
    const place = { slot: 5, from: 'skull-crusher', for: 'side-delts' as const, to: 4, sets: 2 };
    expect(read([kept('lateral-raise', 5)], shift, [place])).toEqual([
      { id: 'lateral-raise', sets: 4, carried: 1 },
    ]);
    // Two of the week's in the physique's plan, one of them the goals'.
    const carried = { carried: 2, carriedFor: ['lats' as const], carriedFrom: ['ez-bar-curl'] };
    const more = { lifts: { 'chin-up': { sets: -1 } } };
    expect(read([kept('chin-up', 5, carried)], more)).toEqual([
      { id: 'chin-up', sets: 4, carried: 1 },
    ]);
    expect(read([kept('chin-up', 5, carried)], { lifts: { 'chin-up': { sets: -2 } } })).toEqual([
      { id: 'chin-up', sets: 3 },
    ]);
  });

  it('leave out one it picked in another’s place: all its sets are the physique’s', () => {
    const shift = {
      lifts: { 'hammer-curl': { sets: -3 }, 'ez-bar-curl': { sets: 3, reps: 10, rir: 1 } },
    };
    expect(read([kept('hammer-curl', 3)], shift)).toEqual([]);
  });

  it('leave out a lift that came in for a place whole, the set a harder day gave it too', () => {
    // Three sets for the place, and one more as the day was made harder: with one left, the pushdown
    // was kept out of its own place.
    const shift = {
      lifts: { 'straight-arm-pulldown': { sets: -3 }, 'cable-triceps-pushdown': { sets: 3 } },
    };
    const from = 'cable-triceps-pushdown';
    const place = { slot: 4, from, for: 'lats' as const, sets: 3 };
    expect(read([kept('straight-arm-pulldown', 4, { slot: 4 })], shift, [place])).toEqual([]);
  });

  it('keep a count the lifter set by hand, on a lift with a place’s sets or one that came in', () => {
    const manual = { sets: true as const };
    const places = [
      { slot: 5, from: 'skull-crusher', for: 'side-delts' as const, to: 4, sets: 2 },
      { slot: 6, from: 'dumbbell-curl', for: 'lats' as const, sets: 2 },
    ];
    const shift = {
      lifts: { 'lateral-raise': { sets: -2 }, 'straight-arm-pulldown': { sets: -2 } },
    };
    const keep = [
      kept('lateral-raise', 5, { manual }),
      kept('straight-arm-pulldown', 3, { slot: 6, manual }),
    ];
    expect(read(keep, shift, places)).toEqual([
      { id: 'lateral-raise', sets: 5 },
      { id: 'straight-arm-pulldown', sets: 3 },
    ]);
  });

  it('read a lift swapped part done as one with what came in for the rest of it', () => {
    const shift = { lifts: { 'lateral-raise': { sets: -2 } } };
    const done = kept('lateral-raise', 1);
    const rest = kept('cable-lateral-raise', 4, { replacedFrom: 'lateral-raise' });
    const place = { slot: 5, from: 'skull-crusher', for: 'side-delts' as const, to: 4, sets: 2 };
    expect(read([done, rest], shift, [place])).toEqual([
      { id: 'lateral-raise', sets: 1 },
      { id: 'cable-lateral-raise', sets: 2 },
    ]);
    // A set the physique took is put back once, on the lift that carries on.
    const took = { lifts: { 'lateral-raise': { sets: 1, reps: 15, rir: 1 } } };
    const carriesOn = kept('cable-lateral-raise', 1, { replacedFrom: 'lateral-raise' });
    expect(read([done, carriesOn], took)).toMatchObject([{ sets: 1 }, { sets: 2 }]);
  });
});

describe('the shift as the plan is changed after its building', () => {
  const shift = {
    lifts: {
      'ez-bar-curl': { sets: 1, reps: 12, rir: 0 },
      'lateral-raise': { sets: -2 },
    },
    minutes: 1,
  };

  it('is what is left of it once a step took a set of the physique’s, or gave one back', () => {
    const settled = (curl: number, raise: number) => {
      const built = {
        ...plan([
          ['ez-bar-curl', 2],
          ['lateral-raise', 5],
        ]),
        physiqueShift: shift,
      } as unknown as GeneratedWorkout;
      const after = {
        ...built,
        ...plan([
          ['ez-bar-curl', curl],
          ['lateral-raise', raise],
        ]),
      } as unknown as GeneratedWorkout;
      return shiftSettled(built, after).physiqueShift?.lifts;
    };
    expect(settled(2, 5)).toEqual(shift.lifts);
    expect(settled(3, 5)).toEqual({ 'lateral-raise': { sets: -2 } });
    expect(settled(2, 4)).toEqual({ ...shift.lifts, 'lateral-raise': { sets: -1 } });
    // Past what it gave, a set taken is the goals' own.
    expect(settled(3, 2)).toBeUndefined();
  });
});

describe('a lift the lifter leaves out of a day', () => {
  const shift = {
    lifts: {
      'hammer-curl': { sets: 1, reps: 10, rir: 1 },
      'cable-pushdown': { sets: 3, reps: 10, rir: 1 },
      'lateral-raise': { sets: -4 },
    },
  };
  const built = {
    ...plan([
      ['hammer-curl', 2],
      ['lateral-raise', 7],
      ['chin-up', 3],
    ]),
    physiqueShift: shift,
  };
  const without = (lifts: Lift[]) => shiftLeftOut(built, { ...plan(lifts), physiqueShift: shift });

  it('gives no set back: it was left out, not put out by the physique', () => {
    const after = without([
      ['lateral-raise', 7],
      ['chin-up', 3],
    ]);
    const { 'cable-pushdown': pushdown, 'lateral-raise': raise } = shift.lifts;
    expect(after.physiqueShift).toEqual({
      lifts: { 'cable-pushdown': pushdown, 'lateral-raise': raise },
    });
  });

  it('is still known as the physique’s where it was: what it stood for was left out with it', () => {
    const after = without([
      ['hammer-curl', 2],
      ['chin-up', 3],
    ]);
    expect(after.physiqueShift).toEqual(shift);
  });

  it('leaves the day as it was where it had nothing to do with the physique', () => {
    const day = {
      ...plan([
        ['hammer-curl', 2],
        ['lateral-raise', 7],
      ]),
      physiqueShift: shift,
    };
    expect(shiftLeftOut(built, day)).toBe(day);
  });

  it('is none of a day built again, which has its own', () => {
    const day = { ...plan([['lateral-raise', 7]]), physiqueShift: { ...shift } };
    expect(shiftLeftOut(built, day)).toBe(day);
    const none = plan([['lateral-raise', 7]]);
    expect(shiftLeftOut(built, none)).toBe(none);
  });

  it('leaves no shift where it was all there was', () => {
    const lifts = { 'hammer-curl': { sets: 1, reps: 10, rir: 1 } };
    const own = { lifts };
    const after = shiftLeftOut(
      { ...built, physiqueShift: own },
      { ...plan([['chin-up', 3]]), physiqueShift: own },
    );
    expect(after.physiqueShift).toBeUndefined();
  });

  it('is not one the lifter swapped for another', () => {
    const day = { ...plan([['ez-bar-curl', 2]]), physiqueShift: shift };
    day.blocks[0]!.entries[0]!.replacedFrom = 'hammer-curl';
    expect(shiftLeftOut(built, day)).toBe(day);
  });
});

describe('what the lifter is told of, as a change they made in place leaves it', () => {
  const TOLD = {
    lifts: { 'lateral-raise': { sets: -3 }, 'cable-triceps-pushdown': { sets: 3, reps: 10 } },
    minutes: 2,
  };
  type Day = Pick<GeneratedWorkout, 'blocks' | 'physiqueToday'>;
  const day = (lifts: Lift[], told: typeof TOLD | null = TOLD): Day => ({
    blocks: plan(lifts).blocks,
    ...(told ? { physiqueToday: told } : {}),
  });
  const after = (lifts: Lift[], was = day([['lateral-raise', 3]])) =>
    toldSettled(was, { ...was, blocks: plan(lifts).blocks });

  it('has a set they took off as none of the physique’s, the first ones to go', () => {
    expect(after([['lateral-raise', 2]]).physiqueToday).toEqual({
      ...TOLD,
      lifts: { ...TOLD.lifts, 'lateral-raise': { sets: -2 } },
    });
    // One they added is theirs: the physique gave no more for it.
    expect(after([['lateral-raise', 4]]).physiqueToday).toBe(TOLD);
  });

  it('has a set it took as gone no more once they put it back', () => {
    const was = day([
      ['lateral-raise', 3],
      ['cable-triceps-pushdown', 1],
    ]);
    const back = after(
      [
        ['lateral-raise', 3],
        ['cable-triceps-pushdown', 2],
      ],
      was,
    );
    expect(back.physiqueToday?.lifts['cable-triceps-pushdown']).toEqual({ sets: 2, reps: 10 });
    // Left out by them, it is not what the physique took: nothing is owed for it.
    expect(after([['lateral-raise', 3]], was).physiqueToday?.lifts).toEqual({
      'lateral-raise': { sets: -3 },
    });
  });

  it('keeps what went for a lift they left out, and nothing once all of it is home', () => {
    expect(after([['barbell-row', 4]]).physiqueToday?.lifts).toEqual({
      'cable-triceps-pushdown': { sets: 3, reps: 10 },
    });
    const home = after([['cable-triceps-pushdown', 3]]);
    expect(home).not.toHaveProperty('physiqueToday');
    expect(home.blocks).toHaveLength(1);
  });

  it('is as it was where the change is of other lifts, a swap, or a day built again', () => {
    const was = day([
      ['lateral-raise', 3],
      ['barbell-row', 4],
    ]);
    const row = { ...was, blocks: plan([['lateral-raise', 3]]).blocks };
    expect(toldSettled(was, row)).toBe(row);
    const swapped = { ...was, blocks: plan([['cable-lateral-raise', 3]]).blocks };
    swapped.blocks[0]!.entries[0]!.replacedFrom = 'lateral-raise';
    expect(toldSettled(was, swapped)).toBe(swapped);
    const again = { ...was, blocks: [], physiqueToday: { ...TOLD } };
    expect(toldSettled(was, again)).toBe(again);
    const none = day([['barbell-row', 4]], null);
    expect(toldSettled(none, none)).toBe(none);
  });
});

describe('a day as the goals alone would have had it', () => {
  it('is the day itself where the physique changed nothing', () => {
    const day = trained([['ez-bar-curl', [12, 11, 10]]]);
    expect(asTheGoalsHadIt(day)).toBe(day);
  });

  it('gives back what a lift gave, at the reps and the reserve the goals asked', () => {
    const day = trained([['cable-pushdown', ['warmup', 12, 11]]], {
      physiqueShift: { lifts: { 'cable-pushdown': { sets: 2, reps: 10, rir: 1 } } },
    });
    const read = asTheGoalsHadIt(day);
    expect(repsOf(read)).toEqual({ 'cable-pushdown': ['warmup', 12, 11, 10, 10] });
    expect(read.entries[0]!.sets.slice(-1)).toEqual([
      { kind: 'working', reps: 10, weight: null, rir: 1, completed: true },
    ]);
  });

  it('takes off the sets a lift was given, the last ones done, and none it missed', () => {
    const day = trained([['lateral-raise', ['warmup', 15, 14, 13, 12, 'missed']]], {
      physiqueShift: { lifts: { 'lateral-raise': { sets: -2 } } },
    });
    expect(repsOf(asTheGoalsHadIt(day))).toEqual({ 'lateral-raise': ['warmup', 15, 14, 'no'] });
    // A warm-up is none of them, wherever it was logged.
    const late = trained([['lateral-raise', [15, 14, 'warmup']]], {
      physiqueShift: { lifts: { 'lateral-raise': { sets: -1 } } },
    });
    expect(repsOf(asTheGoalsHadIt(late))).toEqual({ 'lateral-raise': [15, 'warmup'] });
  });

  it('has no lift the physique alone brought, and the one it put out again', () => {
    const day = trained(
      [
        ['barbell-bench-press', [6, 6, 5]],
        ['lateral-raise', ['warmup', 15, 14, 13]],
      ],
      {
        physiqueShift: {
          lifts: { 'lateral-raise': { sets: -3 }, 'ez-bar-curl': { sets: 3, reps: 12, rir: 0 } },
        },
      },
    );
    expect(repsOf(asTheGoalsHadIt(day))).toEqual({
      'barbell-bench-press': [6, 6, 5],
      'ez-bar-curl': [12, 12, 12],
    });
  });

  it('leaves what the lifter changed on the day as they trained it', () => {
    // They did one set of the two the physique gave and skipped the last: one comes off, none more.
    const day = trained(
      [
        ['lateral-raise', [15]],
        ['hammer-curl', [10, 10]],
      ],
      { physiqueShift: { lifts: { 'lateral-raise': { sets: -2 } } } },
    );
    expect(repsOf(asTheGoalsHadIt(day))).toEqual({ 'hammer-curl': [10, 10] });
  });

  describe('ended early, or with a lift left out', () => {
    const planned = (record: WorkoutRecord, sets: Record<string, number>): WorkoutRecord => ({
      ...record,
      entries: record.entries.map((entry) => ({
        ...entry,
        ...(sets[entry.exerciseId] === undefined ? {} : { plannedSets: sets[entry.exerciseId] }),
      })),
    });
    // The pushdown gave its place: three sets of the raise, or two more of it.
    const pushdown = { sets: 3, reps: 10, rir: 1 };

    it('has the lift the physique put out as far as its own was done', () => {
      const day = (raise: number[]) =>
        repsOf(
          asTheGoalsHadIt(
            planned(
              trained(
                [
                  ['barbell-bench-press', [6, 6, 5]],
                  ['lateral-raise', raise],
                ],
                {
                  physiqueShift: {
                    lifts: { 'lateral-raise': { sets: -3 }, 'cable-pushdown': pushdown },
                  },
                },
              ),
              { 'barbell-bench-press': 3, 'lateral-raise': 3 },
            ),
          ),
        );
      const bench = { 'barbell-bench-press': [6, 6, 5] };
      expect(day([])).toEqual(bench);
      expect(day([15])).toEqual({ ...bench, 'cable-pushdown': [10] });
      expect(day([15, 14, 13])).toEqual({ ...bench, 'cable-pushdown': [10, 10, 10] });
    });

    it('has a lift the plan left out whole where the physique gave no set for it', () => {
      const day = trained([['barbell-bench-press', [6, 6, 5]]], {
        physiqueShift: { lifts: { 'cable-pushdown': pushdown } },
      });
      expect(repsOf(asTheGoalsHadIt(day))).toEqual({
        'barbell-bench-press': [6, 6, 5],
        'cable-pushdown': [10, 10, 10],
      });
    });

    it('keeps a lift’s own sets: the ones it was given are the last of those planned', () => {
      const day = (raise: number[]) =>
        repsOf(
          asTheGoalsHadIt(
            planned(
              trained([['lateral-raise', raise]], {
                physiqueShift: {
                  lifts: { 'lateral-raise': { sets: -2 }, 'cable-pushdown': pushdown },
                },
              }),
              { 'lateral-raise': 5 },
            ),
          ),
        );
      // Three of the five planned are its own: with no more done, the physique brought nothing.
      expect(day([15, 14, 13])).toEqual({ 'lateral-raise': [15, 14, 13] });
      expect(day([15, 14, 13, 12])).toEqual({
        'lateral-raise': [15, 14, 13],
        'cable-pushdown': [10, 10],
      });
      expect(day([15, 14, 13, 12, 11])).toEqual({
        'lateral-raise': [15, 14, 13],
        'cable-pushdown': [10, 10, 10],
      });
      // A sixth by hand is the lifter's.
      expect(day([15, 14, 13, 12, 11, 10])['lateral-raise']).toHaveLength(4);
    });

    it('gives a set back only to a lift done to its last', () => {
      const day = (curls: number[]) =>
        repsOf(
          asTheGoalsHadIt(
            planned(
              trained(
                [
                  ['lat-pulldown', [10, 9, 8, 8]],
                  ['ez-bar-curl', curls],
                ],
                {
                  physiqueShift: {
                    lifts: {
                      'lat-pulldown': { sets: -1 },
                      'ez-bar-curl': { sets: 1, reps: 12, rir: 1 },
                    },
                  },
                },
              ),
              { 'lat-pulldown': 4, 'ez-bar-curl': 2 },
            ),
          ),
        );
      expect(day([])).toEqual({ 'lat-pulldown': [10, 9, 8], 'ez-bar-curl': [] });
      expect(day([12])).toEqual({ 'lat-pulldown': [10, 9, 8], 'ez-bar-curl': [12] });
      expect(day([12, 11])).toEqual({ 'lat-pulldown': [10, 9, 8], 'ez-bar-curl': [12, 11, 12] });
    });

    it('reads a lift swapped on the day as the one it stands for', () => {
      const day = trained(
        [
          ['cable-lateral-raise', [15, 14, 13]],
          ['skull-crusher', [12, 12]],
        ],
        {
          physiqueShift: {
            lifts: { 'lateral-raise': { sets: -3 }, 'cable-pushdown': { sets: 1, reps: 10 } },
          },
        },
      );
      const swapped = {
        ...day,
        entries: day.entries.map((entry, index) => ({
          ...entry,
          replacedFrom: ['lateral-raise', 'cable-pushdown'][index]!,
        })),
      };
      expect(repsOf(asTheGoalsHadIt(swapped))).toEqual({ 'skull-crusher': [12, 12, 10] });
    });

    it('reads one swapped part done as one lift with what came in for the rest of it', () => {
      // The second review: read apart, the raise that came in had its sets as the goals' own.
      const day = trained(
        [
          ['lateral-raise', [15]],
          ['cable-lateral-raise', [14, 13, 12, 11]],
        ],
        { physiqueShift: { lifts: { 'lateral-raise': { sets: -2 } } } },
      );
      const [first, rest] = day.entries;
      const read = (lifts: WorkoutRecord['physiqueShift']) =>
        repsOf(
          asTheGoalsHadIt({
            ...day,
            entries: [
              { ...first!, plannedSets: 1 },
              { ...rest!, plannedSets: 4, replacedFrom: 'lateral-raise' },
            ],
            physiqueShift: lifts,
          }),
        );
      expect(read({ lifts: { 'lateral-raise': { sets: -2 } } })).toEqual({
        'lateral-raise': [15],
        'cable-lateral-raise': [14, 13],
      });
      // The physique's alone: neither part of it is the goals'.
      expect(read({ lifts: { 'lateral-raise': { sets: -5 } } })).toEqual({});
    });

    it('counts a lift once where the lifter puts it back in the place it gave', () => {
      // The review: the two sets done were read as its own, and the three it had given put back on top.
      const day = trained(
        [
          ['chest-supported-row', [10, 9, 8]],
          ['cable-pushdown', [12, 11]],
        ],
        {
          physiqueShift: {
            lifts: {
              'chest-supported-row': { sets: -1 },
              'cable-pushdown': pushdown,
              'straight-arm-pulldown': { sets: -2 },
            },
          },
        },
      );
      const [row, back] = day.entries;
      const swapped = {
        ...day,
        entries: [row!, { ...back!, replacedFrom: 'straight-arm-pulldown' }],
      };
      expect(repsOf(asTheGoalsHadIt(swapped))).toEqual({
        'chest-supported-row': [10, 9],
        'cable-pushdown': [10, 10, 10],
      });
    });
  });

  it('ends when the goals’ plan would have: recovery is read from the end', () => {
    const shift = (minutes?: number) => ({
      lifts: { 'ez-bar-curl': { sets: 1, reps: 10, rir: 1 } },
      ...(minutes === undefined ? {} : { minutes }),
    });
    const day = (minutes?: number, completedAt: string | null = '2026-09-10T18:00:00.000Z') =>
      asTheGoalsHadIt(
        trained([['ez-bar-curl', [12]]], { physiqueShift: shift(minutes), completedAt }),
      ).completedAt;
    expect(day(-2)).toBe('2026-09-10T17:58:00.000Z');
    expect(day(3)).toBe('2026-09-10T18:03:00.000Z');
    expect(day()).toBe('2026-09-10T18:00:00.000Z');
    expect(day(3, null)).toBeNull();
  });

  it('is read so once: read again, it stays as it was', () => {
    const day = trained([['cable-pushdown', [12, 11]]], {
      physiqueShift: { lifts: { 'cable-pushdown': { sets: 1, reps: 10, rir: 1 } }, minutes: 2 },
    });
    const once = asTheGoalsHadIt(day);
    expect(once.physiqueShift).toBeUndefined();
    expect(asTheGoalsHadIt(once)).toBe(once);
    // The day kept in the log is not touched.
    expect(repsOf(day)).toEqual({ 'cable-pushdown': [12, 11] });
  });
});

describe('the shift, stored', () => {
  const day = trained([['cable-pushdown', [12, 11]]]);
  const stored = (physiqueShift: unknown) =>
    WorkoutRecordSchema.parse({ ...day, physiqueShift }).physiqueShift;

  it('is kept as written', () => {
    const shift = { lifts: { 'cable-pushdown': { sets: 1, reps: 10, rir: 1 } }, minutes: -2 };
    expect(stored(shift)).toEqual(shift);
    expect(PhysiqueShiftSchema.parse(shift)).toEqual(shift);
  });

  it('may be missing, and one it cannot read is dropped alone, never the workout', () => {
    expect(stored(undefined)).toBeUndefined();
    for (const broken of [
      'none',
      { lifts: 3 },
      { lifts: { 'cable-pushdown': { sets: 'two' } } },
      { lifts: { 'cable-pushdown': { sets: 1.5 } } },
      { minutes: 4 },
      // Numbers no plan holds, which a day would be read back from.
      { lifts: { 'cable-pushdown': { sets: 1e9 } } },
      { lifts: { 'cable-pushdown': { sets: -21 } } },
      { lifts: { 'cable-pushdown': { sets: 1, reps: 101 } } },
      { lifts: { 'cable-pushdown': { sets: 1 } }, minutes: 1e15 },
    ]) {
      expect(stored(broken), JSON.stringify(broken)).toBeUndefined();
      expect(WorkoutRecordSchema.parse({ ...day, physiqueShift: broken }).entries).toHaveLength(1);
    }
  });

  it('keeps what a newer copy wrote beside it', () => {
    const shift = { lifts: { 'cable-pushdown': { sets: 1, more: true } }, later: 'kept' };
    expect(stored(shift)).toEqual(shift);
  });
});
