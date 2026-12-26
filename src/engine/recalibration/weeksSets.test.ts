import { describe, expect, it } from 'vitest';
import { requireExercise } from '../../catalog/exercises/catalog';
import type { MuscleId } from '../../catalog/muscles/muscles';
import { createDefaultLocations } from '../../core/validation/location';
import { createDefaultProfile } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { RECORD_NOW, record } from '../../test/records';
import { allEntries, type GeneratedWorkout, type WorkoutEntry } from '../workout/types';
import { GeneratedWorkoutSchema } from '../workout/workoutSchema';
import { generateWorkout, setFloor } from '../workoutGenerator/generate';
import { emptyCompleted, emptyConstraints, planUnderTheEase, recalibrate } from './recalibrate';
import type {
  CompletedWork,
  Readiness,
  RecalibrationResult,
  RecalibrationSuccess,
  RecalibrationTrigger,
  SessionConstraints,
} from './types';

/**
 * The sets the week's need gave (Maintenance 34) when the day turns (the planning-limits round,
 * docs/recalibration-engine.md). A hard start holds them back over the plan, as its ease lies over
 * it: they stay held through any change after it, the ease takes a set from a lift's own alone, and
 * the hard start taken back gives the plan whole. Before, the next change brought them back, a lift
 * could be left one set, and a pinned one lost them twice on a day made easier, to none.
 *
 * A 90-minute push day with room for them: the incline press holds one more than its own three, the
 * cable fly and the lateral raise two more. Synthetic data only.
 */

const base = createDefaultProfile(RECORD_NOW);
const profile = { ...base, schedule: { ...base.schedule, typicalDurationMinutes: 90 } };
const [, gym] = createDefaultLocations({ gymAccess: true }, RECORD_NOW);
const PUSH_NEED = { 'side-delts': 20, 'upper-chest': 20, chest: 20 };

/** Loads for every lift of the day, so an ease has a weight to lighten. */
const history: WorkoutRecord[] = [
  'barbell-bench-press',
  'incline-dumbbell-press',
  'dumbbell-shoulder-press',
  'cable-fly',
  'cable-triceps-pushdown',
  'lateral-raise',
  'ez-bar-curl',
].map((id, index) =>
  record(
    16 + index,
    id,
    [
      [10, 60, 2],
      [10, 60, 2],
      [10, 60, 2],
    ],
    [8, 12],
  ),
);

interface State {
  workout: GeneratedWorkout;
  constraints: SessionConstraints;
  completed: CompletedWork;
}
function planned(
  templateId: string,
  carry: Partial<Record<MuscleId, number>>,
  trained: WorkoutRecord[] = history,
): State {
  const workout = generateWorkout({
    profile,
    location: gym!,
    history: trained,
    now: RECORD_NOW,
    duration: 'default',
    constraints: { templateId, carry },
  });
  return {
    workout,
    constraints: { ...emptyConstraints(), carry },
    completed: emptyCompleted(),
  };
}
const push = planned('push-arms', PUSH_NEED);

function change(state: State, trigger: RecalibrationTrigger): RecalibrationResult {
  return recalibrate({
    trigger,
    workout: state.workout,
    completed: state.completed,
    lockedEntryIds: [],
    currentEntryId: state.completed.currentEntryId,
    duration: 'default',
    profile,
    location: gym!,
    loading: { missingPlates: [] },
    history,
    constraints: state.constraints,
    reason: 'test',
    timestamp: RECORD_NOW,
  });
}
function told(state: State, trigger: RecalibrationTrigger): RecalibrationSuccess {
  const result = change(state, trigger);
  if (!result.ok) throw new Error(result.error);
  return result;
}
/** One change after another, each on what the one before it left. */
const after = (state: State, ...triggers: RecalibrationTrigger[]): State =>
  triggers.reduce((from, trigger) => {
    const result = told(from, trigger);
    return { ...from, workout: result.workout, constraints: result.constraints };
  }, state);

const working = (entry: WorkoutEntry) => entry.sets.filter((set) => set.kind === 'working');
const lift = (state: State, exerciseId: string): WorkoutEntry => {
  const found = allEntries(state.workout.blocks).find((entry) => entry.exerciseId === exerciseId);
  if (!found) throw new Error(`no ${exerciseId}`);
  return found;
};
const sets = (state: State, exerciseId: string) => working(lift(state, exerciseId)).length;
const idOf = (exerciseId: string) => lift(push, exerciseId).id;
/** Every lift with its working sets, those of the week's need after a plus. */
const counts = (state: State) =>
  Object.fromEntries(
    allEntries(state.workout.blocks).map((entry) => [
      entry.exerciseId,
      `${working(entry).length - (entry.carried ?? 0)}${entry.carried ? `+${entry.carried}` : ''}`,
    ]),
  );
/** A lift's sets done, by their places among its working sets or its ramps, in the order given. */
function log(
  state: State,
  exerciseId: string,
  places: number[],
  kind: 'working' | 'warmup' = 'working',
): State {
  const entry = lift(state, exerciseId);
  const all = entry.sets.filter((set) => set.kind === kind);
  return {
    ...state,
    completed: {
      ...state.completed,
      startedAt: RECORD_NOW,
      currentEntryId: entry.id,
      elapsedSeconds: state.completed.elapsedSeconds + 120 * places.length,
      sets: [
        ...state.completed.sets,
        ...places.map((place) => {
          const set = all.at(place)!;
          return {
            entryId: entry.id,
            exerciseId,
            setIndex: set.index,
            kind: set.kind,
            reps: set.targetReps[0],
            weight: set.targetWeight,
            rir: set.targetRir,
            completedAt: RECORD_NOW,
          };
        }),
      ],
    },
  };
}

/** The plan's own line for the week's sets. */
const short = (workout: GeneratedWorkout) =>
  workout.explanation.reasons.filter((one) => /^This week is short/.test(one));

const HARD: RecalibrationTrigger = { type: 'bad-start', low: true, lifts: ['barbell-bench-press'] };
const BACK: RecalibrationTrigger = { type: 'bad-start', low: false, lifts: [] };
const EASIER: RecalibrationTrigger = { type: 'intensity', direction: 'easier' };
const HARDER: RecalibrationTrigger = { type: 'intensity', direction: 'harder' };
const pin = (exerciseId: string, pinned = true): RecalibrationTrigger => ({
  type: 'pin',
  entryId: idOf(exerciseId),
  pinned,
});
const cold: Readiness = {
  energy: 3,
  soreness: 2,
  sleep: 3,
  motivation: 3,
  jointDiscomfort: [],
  timePressure: false,
  illness: 'head',
};
const HEAD_COLD: RecalibrationTrigger = { type: 'readiness', readiness: cold };

it('the day: a set more on the incline press, two on the cable fly and the lateral raise', () => {
  expect(counts(push)).toEqual({
    'barbell-bench-press': '4',
    'incline-dumbbell-press': '3+1',
    'dumbbell-shoulder-press': '3',
    'cable-fly': '3+2',
    'cable-triceps-pushdown': '3',
    'lateral-raise': '3+2',
    'ez-bar-curl': '3',
  });
});

describe('the week’s sets under a hard start', () => {
  const eased = {
    'barbell-bench-press': '3',
    'incline-dumbbell-press': '2',
    'dumbbell-shoulder-press': '2',
    'cable-fly': '2',
    'cable-triceps-pushdown': '2',
    'lateral-raise': '2',
    'ez-bar-curl': '2',
  };

  /** Changes that touch no lift holding the week's sets, or only its place or its rest. */
  const CHANGES: [string, RecalibrationTrigger[]][] = [
    ['a pin', [pin('lateral-raise')]],
    ['a rest', [{ type: 'rest-adjust', entryId: idOf('cable-fly'), deltaSeconds: 30 }]],
    ['a warm-up', [{ type: 'add-warmup', entryId: idOf('lateral-raise') }]],
    ['a lift skipped', [{ type: 'skip', entryId: idOf('dumbbell-shoulder-press') }]],
    [
      'a lift swapped',
      [{ type: 'replace', entryId: idOf('dumbbell-shoulder-press'), exerciseId: 'arnold-press' }],
    ],
    ['busy equipment', [{ type: 'equipment-busy', entryId: idOf('dumbbell-shoulder-press') }]],
    ['a new length', [{ type: 'duration', choice: 45 }]],
    [
      'a length and back',
      [
        { type: 'duration', choice: 30 },
        { type: 'duration', choice: 'default' },
      ],
    ],
    ['new plates', [{ type: 'loading' }]],
    ['harder', [HARDER]],
    ['three of them', [pin('cable-fly'), { type: 'duration', choice: 45 }, HARDER]],
  ];

  it('go with it, a lift losing no more than one set of its own', () => {
    expect(counts(after(push, HARD))).toEqual(eased);
  });

  it.each(CHANGES)('stay held back through a change after it: %s', (_name, triggers) => {
    const start = after(push, HARD);
    const held = after(start, ...triggers);
    const without = after(push, ...triggers);
    for (const entry of allEntries(held.workout.blocks)) {
      expect(entry.carried, entry.exerciseId).toBeUndefined();
      // As many as the same change leaves the lift of its own, less the one the ease takes.
      const own = lift(without, entry.exerciseId);
      const count = working(own).length - (own.carried ?? 0);
      expect(working(entry), entry.exerciseId).toHaveLength(
        Math.max(Math.min(count, setFloor(entry.role)), count - 1),
      );
    }
  });

  it.each(CHANGES)(
    'come back with the plan as the change alone leaves it: %s',
    (_name, triggers) => {
      const back = after(push, HARD, ...triggers, BACK);
      const without = after(push, ...triggers);
      expect(counts(back)).toEqual(counts(without));
      const plain = (state: State) =>
        state.workout.blocks.map((block) => ({
          ...block,
          entries: block.entries.map((entry) => ({ ...entry, progression: undefined })),
        }));
      expect(plain(back)).toEqual(plain(without));
    },
  );

  it('come back with their words, and the plan’s line in its place', () => {
    const back = after(push, HARD, BACK);
    expect(back.workout.blocks).toEqual(push.workout.blocks);
    expect(back.workout.explanation.reasons).toEqual(push.workout.explanation.reasons);
    const line = /^This week is short of the /;
    expect(push.workout.explanation.reasons.filter((one) => line.test(one))).toHaveLength(1);
    // Held back, neither the plan nor a lift says them.
    const held = after(push, HARD);
    expect(held.workout.explanation.reasons.filter((one) => line.test(one))).toEqual([]);
    expect(
      allEntries(held.workout.blocks).flatMap((entry) =>
        (entry.progression?.evidence ?? []).filter((one) => /this week is short of/.test(one)),
      ),
    ).toEqual([]);
  });

  it('go at the next change in a deload week', () => {
    const deload = { startsAt: RECORD_NOW, endsAt: '2026-09-17T12:00:00.000Z' };
    const light: State = { ...push, constraints: { ...push.constraints, deload } };
    const rest: RecalibrationTrigger = {
      type: 'rest-adjust',
      entryId: idOf('barbell-bench-press'),
      deltaSeconds: 15,
    };
    const next = after(light, rest);
    expect(counts(next)).toMatchObject({
      'incline-dumbbell-press': '3',
      'cable-fly': '3',
      'lateral-raise': '3',
    });
    // Nothing else is laid on the plan there: each block runs the rounds its lifts have left.
    for (const block of next.workout.blocks) {
      expect(block.rounds, block.label).toBe(
        Math.max(...block.entries.map((entry) => working(entry).length)),
      );
    }
    expect(counts(after(push, rest))).toEqual(counts(push));
  });

  it('go with their rounds, whatever holds them back', () => {
    for (const [name, trigger] of [
      ['a hard start', HARD],
      ['a head cold', HEAD_COLD],
    ] as [string, RecalibrationTrigger][]) {
      const next = after(push, trigger);
      const block = next.workout.blocks.find((one) =>
        one.entries.some((entry) => entry.exerciseId === 'incline-dumbbell-press'),
      )!;
      const count = sets(next, 'incline-dumbbell-press');
      expect(count, name).toBe(name === 'a hard start' ? 2 : 3);
      expect(block.rounds, name).toBe(count);
      expect(block.label, name).not.toContain('4');
    }
  });

  it('never leave a lift one set: the ab wheel keeps its own two', () => {
    // Two sets of its own and two for the week: the ease took one of the four, then the hold two.
    const lower = planned('lower', { hamstrings: 20, calves: 20, abs: 20 });
    expect(counts(lower)).toMatchObject({
      'ab-wheel-rollout': '2+2',
      'leg-press-calf-raise': '3+2',
    });
    const hard = after(lower, HARD);
    expect(sets(hard, 'ab-wheel-rollout')).toBe(2);
    for (const entry of allEntries(hard.workout.blocks)) {
      expect(working(entry).length, entry.exerciseId).toBeGreaterThanOrEqual(setFloor(entry.role));
    }
    expect(counts(after(hard, BACK))).toEqual(counts(lower));
  });

  it('are said to wait once, when they go, and not at every change after', () => {
    const wait = 'Sets for what this week is short of wait for another day.';
    const said = (result: RecalibrationSuccess) => JSON.stringify(result.summary).includes(wait);
    const first = told(push, HARD);
    expect(said(first)).toBe(true);
    const start: State = { ...push, workout: first.workout, constraints: first.constraints };
    // Neither by a change that keeps them on the plan under it, nor by one that has no room for them.
    for (const next of [
      { type: 'rest-adjust', entryId: idOf('cable-fly'), deltaSeconds: 30 },
      { type: 'duration', choice: 'default' },
      { type: 'duration', choice: 45 },
    ] as RecalibrationTrigger[]) {
      expect(said(told(start, next)), next.type).toBe(false);
    }
  });

  it('wait for no other day where the lifter leaves their lift out', () => {
    const skipped = told(push, { type: 'skip', entryId: idOf('lateral-raise') });
    expect(skipped.summary.details).toEqual(['Left out Lateral Raise.']);
  });

  it('are off the plan’s line once no lift is left to hold them', () => {
    const line = /^This week is short of the /;
    const lines = (state: State) =>
      state.workout.explanation.reasons.filter((one) => line.test(one));
    const skip = (exerciseId: string): RecalibrationTrigger => ({
      type: 'skip',
      entryId: idOf(exerciseId),
    });
    // The plan under the ease says its line for them, and the change then took their lifts: none was
    // left to hold back, and the line stood ("5 sets more for them") on a plan with none.
    const all = ['incline-dumbbell-press', 'cable-fly', 'lateral-raise'].map(skip);
    expect(lines(after(push, HARD, ...all))).toEqual([]);
    expect(lines(after(push, HARD, { type: 'finish-early' }))).toEqual([]);
    // One lift left with them, and the hard start taken back: the line counts that lift's.
    expect(lines(after(push, HARD, ...all.slice(0, 2), BACK))).toEqual([
      'This week is short of the side delts: 2 sets more for it, in the room 90 min leaves.',
    ]);
  });

  it('are on a copy saved under it, marked as on a copy saved without', () => {
    const copy = (state: State) => planUnderTheEase(state.workout);
    expect(copy(after(push, HARD)).blocks).toEqual(copy(push).blocks);
    expect(copy(after(push, HARD)).explanation.reasons).toEqual(copy(push).explanation.reasons);
    const plain = after(push, pin('lateral-raise'));
    expect(copy(after(push, HARD, pin('lateral-raise'))).blocks).toEqual(copy(plain).blocks);
  });

  it('are on a copy with the room its own length leaves, never the day’s', () => {
    // Twenty-five minutes in, the length chosen again: the 65 left are the day's, the copy has 90.
    const bench = log(push, 'barbell-bench-press', [0, 1, 2, 3]);
    const late: State = { ...bench, completed: { ...bench.completed, elapsedSeconds: 1500 } };
    const again = after(late, { type: 'duration', choice: 'default' });
    for (const [name, day] of [
      ['a hard start', after(again, HARD)],
      ['none', again],
    ] as const) {
      expect(day.workout.duration.targetMinutes, name).toBe(65);
      const copy = planUnderTheEase(day.workout);
      expect(copy.duration.targetMinutes, name).toBe(90);
      expect(short(copy), name).toEqual([
        expect.stringContaining('5 sets more for them, in the room 90 min leaves.'),
      ]);
    }
  });

  it('are marked and said on a copy as many as it holds, for a lift that stopped part done', () => {
    const swapped = (day: State, from: string, to: string) =>
      after(day, { type: 'replace', entryId: lift(day, from).id, exerciseId: to });
    const PRESS = ['incline-dumbbell-press', 'incline-barbell-bench-press'] as const;
    const RAISE = ['lateral-raise', 'cable-lateral-raise'] as const;
    const raises = planned('push-arms', { 'side-delts': 20 });
    const begun = swapped(log(push, PRESS[0], [0]), ...PRESS);
    const added = after(begun, {
      type: 'sets',
      entryId: lift(begun, PRESS[1]).id,
      workingDelta: 1,
    });
    for (const [name, day, came, line] of [
      // Alone in its row: the copy gives what came in the set done too, and it is the plan's four.
      ['a set done', swapped(log(push, PRESS[0], [0]), ...PRESS), '3+1', '5 sets more for them'],
      [
        'its ramp alone',
        swapped(log(push, PRESS[0], [0], 'warmup'), ...PRESS),
        '3+1',
        '5 sets more for them',
      ],
      // Paired with the curl: what came in keeps the sets it took over, of three and two.
      ['paired', swapped(log(push, RAISE[0], [0]), ...RAISE), '3+1', '4 sets more for them'],
      [
        'paired, no other',
        swapped(log(raises, RAISE[0], [0]), ...RAISE),
        '3+1',
        'side delts: a set more for it',
      ],
      ['paired, the week’s done', swapped(log(raises, RAISE[0], [0, 1]), ...RAISE), '3', null],
      // A set the lifter adds to it is its own, never one more of the week's.
      ['a set added by hand', added, '4+1', '5 sets more for them'],
    ] as const) {
      for (const state of [day, after(day, HARD)]) {
        const copy = planUnderTheEase(state.workout);
        const id = name.startsWith('paired') ? RAISE[1] : PRESS[1];
        expect(counts({ ...state, workout: copy })[id], name).toBe(came);
        expect(short(copy), name).toEqual(line ? [expect.stringContaining(line)] : []);
      }
    }
  });

  it('go for good from a lift begun before it: what is still to do of them, never a set done', () => {
    const begun = log(push, 'incline-dumbbell-press', [0]);
    const hard = after(begun, HARD);
    expect(sets(hard, 'incline-dumbbell-press')).toBe(3);
    const back = after(hard, BACK);
    expect(counts(back)).toEqual({ ...counts(push), 'incline-dumbbell-press': '3' });
    // A copy saved under it is the plan as taking it back leaves it.
    const copy: State = { ...hard, workout: planUnderTheEase(hard.workout) };
    expect(counts(copy)).toEqual(counts(back));
  });

  it('go for good from the partner of a lift begun before it, which keeps its sets too', () => {
    const hard = after(log(push, 'ez-bar-curl', [0]), HARD);
    expect(counts(hard)['lateral-raise']).toBe('3');
    expect(lift(hard, 'lateral-raise').eased).toEqual({ exerciseId: 'lateral-raise', kept: true });
    expect(counts(after(hard, BACK))['lateral-raise']).toBe('3');
  });

  it('go for good from a lift whose sets were all done as it came, and then undone', () => {
    // Every set done, the lift keeps the five; undone after it, none of the week's comes back.
    const done = after(log(push, 'lateral-raise', [0, 1, 2, 3, 4]), HARD);
    expect(counts(done)['lateral-raise']).toBe('3+2');
    const undone: State = { ...done, completed: { ...done.completed, sets: [] } };
    const once = after(undone, pin('cable-fly'));
    expect(counts(once)['lateral-raise']).toBe('3');
    // Under way as the hard start came, it is never eased unsaid, at this change or the next.
    const twice = after(once, pin('incline-dumbbell-press'));
    expect(counts(twice)['lateral-raise']).toBe('3');
    expect(counts(after(twice, BACK))['lateral-raise']).toBe('3');
  });

  it('are on a copy, marked, under what comes in for a lift paired with one under way', () => {
    // The raise shares its rounds with the curl: with a set of the curl done it keeps the ease for
    // good, and so does the lift that comes in for it.
    const hard = after(push, HARD);
    const pair = hard.workout.blocks.find((block) =>
      block.entries.some((entry) => entry.exerciseId === 'lateral-raise'),
    );
    expect(pair?.entries.map((entry) => entry.exerciseId)).toEqual([
      'lateral-raise',
      'ez-bar-curl',
    ]);
    const swapped = after(log(hard, 'ez-bar-curl', [0]), {
      type: 'replace',
      entryId: idOf('lateral-raise'),
      exerciseId: 'cable-lateral-raise',
    });
    expect(counts(swapped)['cable-lateral-raise']).toBe('2');
    const copy: State = { ...swapped, workout: planUnderTheEase(swapped.workout) };
    expect(counts(copy)['cable-lateral-raise']).toBe('3+2');
  });
});

describe('the week’s sets on a lift whose sets were done out of order', () => {
  it('are held back while any of its sets is still to do', () => {
    // The last set first: read from the lift's end, the set done held none of the others back.
    const begun = log(push, 'lateral-raise', [-1]);
    for (const [name, trigger] of [
      ['a hard start', HARD],
      ['a head cold', HEAD_COLD],
      ['lighter', { type: 'lighter', muscle: 'side-delts' }],
    ] as [string, RecalibrationTrigger][]) {
      const raise = lift(after(begun, trigger), 'lateral-raise');
      expect(raise.carried, name).toBeUndefined();
      // The set done stays, and of those to do the first ones: the last to come go. "Lighter" takes
      // one of the lift's own as well, under way or not.
      const places = working(lift(push, 'lateral-raise')).map((set) => set.index);
      expect(
        working(raise).map((set) => places.indexOf(set.index)),
        name,
      ).toEqual(name === 'lighter' ? [0, 4] : [0, 1, 4]);
    }
  });

  it('never take the top set the others are read from, still to do or not', () => {
    // An upper day short of the chest: the bench press, a top set and three back-offs, has two more.
    const heavy: [number, number, number] = [5, 185, 2];
    const trained = [8, 4].map((days) =>
      record(days, 'barbell-bench-press', [heavy, heavy, heavy], [4, 6]),
    );
    const upper = planned('upper', { chest: 40 }, trained);
    const bench = lift(upper, 'barbell-bench-press');
    expect(bench.carried).toBe(2);
    const tiers = (state: State) =>
      working(lift(state, 'barbell-bench-press')).map((set) => set.tier);
    expect(tiers(upper)).toEqual(['top', ...Array(5).fill('back-off')]);
    // The back-offs first, the top set left for last.
    const begun = log(upper, 'barbell-bench-press', [1, 2, 3, 4, 5]);
    expect(tiers(after(begun, HARD))).toEqual(tiers(upper));
  });

  it('stay as they are where every set is done, and as many as are done past the lift’s own', () => {
    const done = log(push, 'lateral-raise', [4, 3, 2, 1, 0]);
    expect(counts(after(done, HARD))['lateral-raise']).toBe('3+2');
    // Four of the five done, in any order: the one still to do goes.
    const most = log(push, 'lateral-raise', [4, 0, 2, 1]);
    expect(counts(after(most, HARD))['lateral-raise']).toBe('3+1');
  });
});

describe('the week’s sets on a pinned lift when the day’s effort changes', () => {
  const pinned = after(push, pin('incline-dumbbell-press'), pin('cable-fly'), pin('lateral-raise'));
  const lifts = ['incline-dumbbell-press', 'cable-fly', 'lateral-raise'];
  const own = (state: State) => Object.fromEntries(lifts.map((id) => [id, counts(state)[id]]));

  it('come off once on a day made easier, over a set of its own', () => {
    // Main refused the change here ("Cable Fly came back with no sets"), and left a lift one set.
    const easier = after(pinned, EASIER);
    expect(own(easier)).toEqual({
      'incline-dumbbell-press': '2',
      'cable-fly': '2',
      'lateral-raise': '2',
    });
    // As the lifts the change plans again.
    expect(own(easier)).toEqual(own(after(push, EASIER)));
    // Made as planned again, each has its own back; the week's wait for another day.
    expect(own(after(easier, HARDER))).toEqual({
      'incline-dumbbell-press': '3',
      'cable-fly': '3',
      'lateral-raise': '3',
    });
  });

  it('count toward a harder day’s sets, and are still there when it eases', () => {
    // Four and five sets already: a harder day's own four add none on top of the week's.
    const harder = after(pinned, HARDER);
    expect(own(harder)).toEqual(own(pinned));
    // Eased back, each keeps its own three. Main left the fly and the raise one of their own.
    expect(own(after(harder, EASIER))).toEqual(own(pinned));
  });

  it('count toward them but for one moved for the Physique Goal, which is its giver’s', () => {
    const workout = structuredClone(push.workout);
    const entries = allEntries(workout.blocks);
    const [raise, curl] = ['lateral-raise', 'ez-bar-curl'].map((id) =>
      entries.find((entry) => entry.exerciseId === id)!,
    );
    raise!.sets = raise!.sets.slice(0, -1);
    raise!.carried = 1;
    raise!.carriedFrom = [curl!.id];
    const given = working(curl!).at(-1);
    curl!.sets = curl!.sets.filter((set) => set !== given);
    curl!.gave = { to: raise!.id, for: 'side-delts' };
    const moved: State = { ...push, workout };
    expect(counts(moved)).toMatchObject({ 'lateral-raise': '3+1', 'ez-bar-curl': '2' });
    // The harder day's four are the raise's own; the curl's set lies on top.
    expect(counts(after(moved, pin('lateral-raise'), HARDER))['lateral-raise']).toBe('4+1');
  });

  it('come off once under a hard start on the pinned lift too, and stay off when it eases', () => {
    expect(own(after(pinned, HARD))).toEqual({
      'incline-dumbbell-press': '2',
      'cable-fly': '2',
      'lateral-raise': '2',
    });
    for (const id of lifts) {
      expect(sets(after(pinned, HARD, EASIER), id), id).toBeGreaterThanOrEqual(2);
      expect(sets(after(pinned, EASIER, HARD), id), id).toBeGreaterThanOrEqual(2);
    }
    expect(own(after(pinned, HARD, HARDER, BACK))).toEqual(own(after(pinned, HARDER)));
  });
});

describe('a count set by hand on a lift that holds the week’s sets', () => {
  const by = (exerciseId: string, workingDelta: 1 | -1): RecalibrationTrigger => ({
    type: 'sets',
    entryId: idOf(exerciseId),
    workingDelta,
  });

  it('takes the week’s first, and a day that turns then holds back only what is left of them', () => {
    const one = after(push, by('lateral-raise', -1));
    expect(counts(one)['lateral-raise']).toBe('3+1');
    const own = after(one, by('lateral-raise', -1));
    expect(counts(own)['lateral-raise']).toBe('3');
    const fewer = after(own, by('lateral-raise', -1));
    expect(counts(fewer)['lateral-raise']).toBe('2');
    // Then the day holds the week's back, on the lift pinned or not: neither of the two left is one
    // of them. Left marked, both went.
    const lighter: RecalibrationTrigger = { type: 'lighter', muscle: 'side-delts' };
    for (const turn of [lighter, HARD, HEAD_COLD]) {
      const pinned = after(fewer, pin('lateral-raise'), turn);
      expect(sets(pinned, 'lateral-raise'), turn.type).toBe(2);
    }
    expect(sets(after(fewer, lighter), 'lateral-raise')).toBe(2);
    expect(sets(after(fewer, HARD), 'lateral-raise')).toBe(2);
    // The lines say what is left.
    const said = (state: State) =>
      (lift(state, 'lateral-raise').progression?.evidence ?? []).filter((line) =>
        /this week is short of/.test(line),
      );
    expect(said(one)).toEqual(['A set more for the side delts, which this week is short of.']);
    expect(said(own)).toEqual([]);
    expect(lift(own, 'lateral-raise').carriedFor).toBeUndefined();
  });

  it('leaves the week’s on it where a set is added on any other day', () => {
    expect(counts(after(push, by('lateral-raise', 1)))['lateral-raise']).toBe('4+2');
    expect(
      counts(
        after(push, {
          type: 'rep-range',
          entryId: idOf('lateral-raise'),
          reps: [8, 12],
          workingDelta: 1,
        }),
      )['lateral-raise'],
    ).toBe('4+2');
  });

  it('counts from what a hard start leaves, and stays when it is taken back', () => {
    const more = after(push, HARD, by('lateral-raise', 1));
    expect(counts(more)['lateral-raise']).toBe('3');
    expect(counts(after(more, BACK))['lateral-raise']).toBe('3');
    const fewer = after(push, HARD, by('lateral-raise', -1));
    expect(counts(fewer)['lateral-raise']).toBe('1');
    expect(counts(after(fewer, BACK))['lateral-raise']).toBe('1');
    // The other lifts have theirs back.
    expect(counts(after(more, BACK))['cable-fly']).toBe('3+2');
    // Fewer reps over more sets is a set added too.
    const harder = after(push, HARD, {
      type: 'rep-range',
      entryId: idOf('lateral-raise'),
      reps: [8, 12],
      workingDelta: 1,
    });
    expect(counts(harder)['lateral-raise']).toBe('3');
    expect(counts(after(harder, BACK))['lateral-raise']).toBe('3');
  });
});

describe('a count set by hand on a lift that keeps a hard start’s ease', () => {
  // The raise shares its rounds with the curl: with a set of the curl done it keeps the ease for good,
  // and what comes in for it takes the count the lifter set.
  const LIGHTER: RecalibrationTrigger = { type: 'lighter', muscle: 'side-delts' };
  const swap: RecalibrationTrigger = {
    type: 'replace',
    entryId: idOf('lateral-raise'),
    exerciseId: 'cable-lateral-raise',
  };
  const curled = (state: State) => log(state, 'ez-bar-curl', [0]);
  const byHand = (workingDelta: 1 | -1): RecalibrationTrigger => ({
    type: 'sets',
    entryId: idOf('lateral-raise'),
    workingDelta,
  });

  it.each([
    ['one off before it', after(curled(after(push, byHand(-1), HARD)), swap), 3],
    ['one more before it', after(curled(after(push, byHand(1), HARD)), swap), 4],
    ['one off after it', after(curled(after(push, HARD)), byHand(-1), swap), 1],
    ['one more after it', after(curled(after(push, HARD)), byHand(1), swap), 3],
  ])(
    'is the count of a copy saved after a swap, none of it the week’s: %s',
    (_name, live, count) => {
      expect(sets(live, 'cable-lateral-raise')).toBe(count);
      const copy: State = {
        ...push,
        workout: planUnderTheEase(live.workout),
        constraints: live.constraints,
      };
      // Marked still, a copy of the one set left held two of the week's, and "Lighter" was refused.
      expect(counts(copy)['cable-lateral-raise']).toBe(`${count}`);
      expect(
        (lift(copy, 'cable-lateral-raise').progression?.evidence ?? []).join(' '),
      ).not.toContain('this week is short of');
      const plain: State = { ...copy, constraints: push.constraints };
      expect(sets(after(plain, LIGHTER), 'cable-lateral-raise')).toBe(count);
    },
  );
});

describe('two sets moved to a lift for the Physique Goal, one of them done', () => {
  // The raise's two are the curl's and the pushdown's, and four of its five sets are done.
  const workout = structuredClone(push.workout);
  const entries = allEntries(workout.blocks);
  const raise = entries.find((entry) => entry.exerciseId === 'lateral-raise')!;
  const givers = ['ez-bar-curl', 'cable-triceps-pushdown'].map((id) =>
    entries.find((entry) => entry.exerciseId === id)!,
  );
  for (const giver of givers) {
    const given = working(giver).at(-1);
    giver.sets = giver.sets.filter((set) => set !== given);
    giver.gave = { to: raise.id, for: 'side-delts' };
  }
  raise.carriedFrom = givers.map((giver) => giver.id);
  const almost = log({ ...push, workout }, 'lateral-raise', [0, 1, 2, 3]);

  it('the lift stopped, the one to come goes home, and nothing stands in for it', () => {
    expect(counts(almost)).toMatchObject({
      'lateral-raise': '3+2',
      'ez-bar-curl': '2',
      'cable-triceps-pushdown': '2',
    });
    const stopped = after(almost, { type: 'uncomfortable', entryId: raise.id });
    expect(counts(stopped)).toMatchObject({
      'lateral-raise': '3+1',
      'ez-bar-curl': '2',
      'cable-triceps-pushdown': '3',
    });
    const sideDelts = allEntries(stopped.workout.blocks).filter((entry) =>
      requireExercise(entry.exerciseId).primaryMuscles.includes('side-delts'),
    );
    expect(sideDelts.map((entry) => entry.exerciseId)).toEqual(['lateral-raise']);
    // Nor is any said to have come in, for comfort or picked by hand.
    const home =
      'Lateral Raise stops at the sets done: what was left had come from another lift, so nothing comes in for it.';
    expect(told(almost, { type: 'uncomfortable', entryId: raise.id }).summary.headline).toBe(home);
    const pick = { type: 'replace', entryId: raise.id, exerciseId: 'cable-lateral-raise' } as const;
    expect(told(almost, pick).summary.headline).toBe(home);
    // One with a set of its own left is swapped as ever.
    const third = log({ ...push, workout }, 'lateral-raise', [0, 1]);
    expect(told(third, pick).summary.headline).toBe(
      'Swapped Lateral Raise for Cable Lateral Raise.',
    );
    expect(told(third, { type: 'uncomfortable', entryId: raise.id }).summary.headline).toMatch(
      /^Lateral Raise replaced by .+ for comfort\.$/,
    );
    // Its line counts what it still holds.
    expect(lift(stopped, 'lateral-raise').progression?.evidence).toContain(
      'A set more for the side delts, which this week is short of.',
    );
  });
});

describe('the week’s sets on a lift an end time left at one set of its own', () => {
  /** The raise at `own` sets of its own and `more` of the week's, one of them the curl's or not. */
  function thin(own: number, more: number, fromCurl: boolean): State {
    const workout = structuredClone(push.workout);
    const entries = allEntries(workout.blocks);
    const raise = entries.find((entry) => entry.exerciseId === 'lateral-raise')!;
    const curl = entries.find((entry) => entry.exerciseId === 'ez-bar-curl')!;
    raise.sets = raise.sets.slice(0, raise.sets.length - (5 - own - more));
    raise.carried = more;
    if (fromCurl) {
      const given = working(curl).at(-1);
      curl.sets = curl.sets.filter((set) => set !== given);
      curl.gave = { to: raise.id, for: 'side-delts' };
      raise.carriedFrom = [curl.id];
    }
    return { ...push, workout };
  }
  const wait = 'Sets for what this week is short of wait for another day.';
  const said = (state: State) => JSON.stringify(told(state, HARD).summary).includes(wait);
  /** The other lifts with the week's sets, so that nothing else has any to hold back. */
  const alone = (state: State): State => {
    const workout = structuredClone(state.workout);
    for (const entry of allEntries(workout.blocks)) {
      if (entry.exerciseId === 'lateral-raise' || !entry.carried) continue;
      entry.sets = entry.sets.slice(0, -entry.carried);
      delete entry.carried;
      delete entry.carriedFor;
    }
    return { ...state, workout };
  };

  it('a hard start leaves the two, the moved one the lift’s own from here', () => {
    const moved = thin(1, 1, true);
    expect(counts(moved)).toMatchObject({ 'lateral-raise': '1+1', 'ez-bar-curl': '2' });
    for (const state of [
      after(moved, HARD),
      after(moved, HARD, pin('cable-fly')),
      after(moved, HARD, BACK),
      after(log(moved, 'lateral-raise', [0]), HARD),
      after(log(moved, 'ez-bar-curl', [0]), HARD),
    ]) {
      expect(counts(state)).toMatchObject({ 'lateral-raise': '2', 'ez-bar-curl': '2' });
      const [raise, curl] = [lift(state, 'lateral-raise'), lift(state, 'ez-bar-curl')];
      expect([raise.carriedFrom, raise.carriedFor, curl.gave]).toEqual([
        undefined,
        undefined,
        undefined,
      ]);
    }
    // It is on the lift, not waiting for another day.
    expect(said(alone(moved))).toBe(false);
  });

  it('a hard start holds back no more than what is over them', () => {
    const three = thin(1, 2, false);
    expect(counts(after(three, HARD))['lateral-raise']).toBe('2');
    expect(said(alone(three))).toBe(true);
    // Taken back, the one it held is there again.
    expect(counts(after(three, HARD, BACK))['lateral-raise']).toBe('2+1');
  });

  it('a hard start leaves a main strength lift three', () => {
    const heavy: [number, number, number] = [5, 185, 2];
    const trained = [8, 4].map((days) =>
      record(days, 'barbell-bench-press', [heavy, heavy, heavy], [4, 6]),
    );
    const upper = planned('upper', { chest: 40 }, trained);
    /** The bench press at `own` sets of its own and `more` of the week's. */
    const bench = (own: number, more: number): State => {
      const workout = structuredClone(upper.workout);
      const entry = allEntries(workout.blocks).find(
        (one) => one.exerciseId === 'barbell-bench-press',
      )!;
      entry.sets = entry.sets.slice(0, entry.sets.length - (6 - own - more));
      if (more > 0) entry.carried = more;
      else {
        delete entry.carried;
        delete entry.carriedFor;
      }
      return { ...upper, workout };
    };
    expect(counts(bench(4, 2))['barbell-bench-press']).toBe('4+2');
    for (const [own, more] of [
      [2, 2],
      [2, 1],
      [3, 2],
      [3, 0],
      [4, 2],
    ] as const) {
      const hard = after(bench(own, more), HARD);
      expect(counts(hard)['barbell-bench-press'], `${own}+${more}`).toBe('3');
    }
  });
});

describe('the week’s sets on what comes in for a lift part done', () => {
  const lower = planned('lower', { quads: 20, glutes: 20 });
  const SORE_BACK: RecalibrationTrigger = {
    type: 'readiness',
    readiness: { ...cold, illness: undefined, jointDiscomfort: ['lower-back'] },
  };
  /**
   * As the app saved it until 2026-12-22 (docs/reports/stand-in-sets.md): the week's sets given to
   * what came in as to a lift not begun, `more` of them past what the lift before it had left.
   */
  function givenAgain(state: State, exerciseId: string, more: number): State {
    const workout = structuredClone(state.workout);
    const block = workout.blocks.find((one) =>
      one.entries.some((entry) => entry.exerciseId === exerciseId),
    )!;
    const entry = block.entries.find((one) => one.exerciseId === exerciseId)!;
    const last = working(entry).at(-1)!;
    for (let next = 1; next <= more; next += 1) {
      entry.sets.push({ ...last, index: last.index + next });
    }
    entry.carried = more;
    entry.carriedFor = ['glutes'];
    block.rounds = working(entry).length;
    return { ...state, workout };
  }

  it('are held back to what the slot has left of its fewest, the sets done before counted', () => {
    for (const [was, done, now, more] of [
      // A squat stopped at three of its four sets for a sore back, and the hack squat after it.
      ['back-squat', [0, 1, 2], 'hack-squat', 1],
      ['dumbbell-romanian-deadlift', [0, 1], 'kettlebell-swing', 2],
    ] as const) {
      const begun = log(lower, was, [...done]);
      const swapped = after(begun, SORE_BACK);
      // It has the one set left, and a hard start leaves it that.
      expect(counts(swapped)[now], now).toBe('1');
      expect(counts(after(swapped, HARD))[now], now).toBe('1');
      expect(counts(after(begun, HARD, SORE_BACK))[now], now).toBe('1');
      // Read without the sets done, the slot was under its fewest, and the week's became its own.
      const before = givenAgain(swapped, now, more);
      expect(counts(before)[now], now).toBe(`1+${more}`);
      expect(counts(after(before, HARD))[now], now).toBe('1');
      expect(counts(after(before, HARD, BACK))[now], now).toBe(`1+${more}`);
    }
  });

  it('leave a set to what comes in, every lift that stopped in its place counted', () => {
    const LIGHTER: RecalibrationTrigger = { type: 'lighter', muscle: 'chest' };
    const next = (state: State, from: string, done: number[], to: string) =>
      after(log(state, from, done), {
        type: 'replace',
        entryId: lift(state, from).id,
        exerciseId: to,
      });
    // Three of the bench press's four done: the one left stays, a rep more in reserve.
    const last = next(push, 'barbell-bench-press', [0, 1, 2], 'dumbbell-bench-press');
    expect(sets(last, 'dumbbell-bench-press')).toBe(1);
    const eased = after(last, LIGHTER);
    const reserve = (state: State) => working(lift(state, 'dumbbell-bench-press'))[0]?.targetRir;
    expect(reserve(eased)).toBe((reserve(last) ?? 0) + 1);
    // One of the bench press and one of the lift after it: two of the three are done, one is left.
    const second = next(
      next(push, 'barbell-bench-press', [0], 'dumbbell-bench-press'),
      'dumbbell-bench-press',
      [0],
      'machine-chest-press',
    );
    expect(sets(second, 'machine-chest-press')).toBe(2);
    expect(sets(after(second, LIGHTER), 'machine-chest-press')).toBe(1);
  });

  it('count no ramp of the lift that stopped among its sets', () => {
    // The squat left at a set of its own and one of the week's, its ramps and one set done: the
    // hack squat after it keeps two under a hard start, three less the one.
    const workout = structuredClone(lower.workout);
    const squat = allEntries(workout.blocks).find((one) => one.exerciseId === 'back-squat')!;
    squat.sets = squat.sets.slice(0, -2);
    squat.carried = 1;
    squat.carriedFor = ['quads'];
    const ramped = log({ ...lower, workout }, 'back-squat', [0, 1], 'warmup');
    const swapped = after(log(ramped, 'back-squat', [0]), SORE_BACK);
    expect(counts(swapped)['hack-squat']).toBe('1');
    const before = givenAgain(swapped, 'hack-squat', 2);
    expect(counts(before)['hack-squat']).toBe('1+2');
    expect(counts(after(before, HARD))['hack-squat']).toBe('2');
  });

  it('stay as they were on the lift that stopped, which a hard start does not touch', () => {
    const stopped = after(log(push, 'lateral-raise', [0, 1]), {
      type: 'uncomfortable',
      entryId: idOf('lateral-raise'),
    });
    const held = (state: State) => {
      const raise = lift(state, 'lateral-raise');
      return [working(raise).length, raise.carried, raise.carriedFor];
    };
    expect(held(stopped)).toEqual([2, 2, ['side-delts']]);
    expect(held(after(stopped, HARD))).toEqual(held(stopped));
    expect(held(after(stopped, HARD, BACK))).toEqual(held(stopped));
  });

  it('are not said on a lift that works none of their muscles', () => {
    const day = planned('lower', { quads: 20, hamstrings: 20, calves: 20 });
    expect(counts(day)).toMatchObject({
      'dumbbell-romanian-deadlift': '3+1',
      'leg-press-calf-raise': '3+2',
    });
    const thrust = after(day, {
      type: 'pain',
      entryId: lift(day, 'dumbbell-romanian-deadlift').id,
      joint: 'lower-back',
    });
    // The hip thrust keeps the hamstrings' set, and works the glutes: a hard start laid and taken
    // back had it say "a set more for the hamstrings".
    const back = after(thrust, HARD, BACK);
    expect(lift(back, 'hip-thrust')).toMatchObject({ carried: 1, carriedFor: ['hamstrings'] });
    expect((lift(back, 'hip-thrust').progression?.evidence ?? []).join(' ')).not.toMatch(
      /this week is short of/,
    );
    expect(
      back.workout.explanation.reasons.filter((one) => /^This week is short/.test(one)),
    ).toEqual(['This week is short of the calves: 2 sets more for it, in the room 90 min leaves.']);
  });
});

describe('the week’s sets a hard start holds back, kept in storage', () => {
  const held = after(push, HARD);
  const stored = (workout: unknown) =>
    GeneratedWorkoutSchema.parse(JSON.parse(JSON.stringify(workout))) as GeneratedWorkout;

  it('keep their marks through a save, and come back after it', () => {
    const record = lift(held, 'lateral-raise').eased;
    expect(record).toMatchObject({ carried: 2, carriedFor: ['side-delts'] });
    const read: State = { ...held, workout: stored(held.workout) };
    expect(read.workout).toEqual(held.workout);
    expect(after(read, BACK).workout.blocks).toEqual(push.workout.blocks);
  });

  it('drop a mark that cannot be read alone, never the record', () => {
    const broken = structuredClone(held.workout);
    const entry = allEntries(broken.blocks).find((one) => one.exerciseId === 'lateral-raise')!;
    Object.assign(entry.eased!, { carried: 'two', carriedFor: ['wings'] });
    const read = allEntries(stored(broken).blocks).find((one) => one.id === entry.id)!;
    expect(read.eased?.carried).toBeUndefined();
    expect(read.eased?.carriedFor).toBeUndefined();
    expect(read.eased?.sets).toHaveLength(entry.eased!.sets!.length);
  });

  it('go with a record whose sets cannot be read: what is left is the lift’s own', () => {
    // One set of the fly's record spoiled: with its marks laid all the same, the two sets left were
    // both the week's, and any change was refused ("Cable Fly came back with no sets").
    const broken = structuredClone(held.workout);
    const fly = allEntries(broken.blocks).find((one) => one.exerciseId === 'cable-fly')!;
    Object.assign(fly.eased!.sets![1]!, { targetReps: 'ten' });
    const read: State = { ...held, workout: stored(broken) };
    expect(lift(read, 'cable-fly').eased).toMatchObject({ carried: 2 });
    expect(lift(read, 'cable-fly').eased?.sets).toBeUndefined();
    const rest: RecalibrationTrigger = {
      type: 'rest-adjust',
      entryId: idOf('barbell-bench-press'),
      deltaSeconds: 15,
    };
    expect(counts(after(read, rest))['cable-fly']).toBe('2');
    const back = after(read, BACK);
    expect(counts(back)['cable-fly']).toBe('2');
    expect(counts(back)['lateral-raise']).toBe('3+2');
    for (const turn of [HARD, { type: 'lighter', muscle: 'chest' }] as RecalibrationTrigger[]) {
      expect(sets(after(back, turn), 'cable-fly'), turn.type).toBe(2);
    }
  });

  it('say nothing of muscles that cannot be read, however often they come and go', () => {
    const broken = structuredClone(push.workout);
    const raise = allEntries(broken.blocks).find((one) => one.exerciseId === 'lateral-raise')!;
    // As an older copy of the app left it.
    const line = '2 sets more for the , which this week is short of.';
    Object.assign(raise, { carriedFor: ['wings'] });
    raise.progression!.evidence[0] = line;
    const read: State = { ...push, workout: stored(broken) };
    expect(counts(read)['lateral-raise']).toBe('3+2');
    const back = after(read, HARD, BACK, HARD, BACK);
    expect(counts(back)['lateral-raise']).toBe('3+2');
    expect(lift(back, 'lateral-raise').progression!.evidence.join(' ')).not.toMatch(
      /this week is short of/,
    );
    // The plan's line names the others' alone: one set on the press and two on the fly.
    expect(
      back.workout.explanation.reasons.filter((one) => /^This week is short/.test(one)),
    ).toEqual([expect.stringContaining(': 3 sets more for them, ')]);
  });

  it('read a record saved before without marks as it was: the lift’s own sets', () => {
    const older = structuredClone(held.workout);
    for (const entry of allEntries(older.blocks)) {
      delete entry.eased?.carried;
      delete entry.eased?.carriedFor;
    }
    const back = after({ ...held, workout: older }, BACK);
    expect(counts(back)['lateral-raise']).toBe('5');
  });
});
