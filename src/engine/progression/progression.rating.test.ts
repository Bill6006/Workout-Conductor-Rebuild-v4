import { describe, expect, it } from 'vitest';
import { requireExercise } from '../../catalog/exercises/catalog';
import { createDefaultProfile } from '../../core/validation/profile';
import type { SessionRating, WorkoutRecord } from '../../core/validation/workoutRecord';
import { RECORD_NOW, record, type SetSpec } from '../../test/records';
import { prescribe } from './roles';
import { recommendNextTarget } from './progression';

/**
 * The lifter's rating of a session acts on its lifts' next weights (docs/research/adaptive-learning.md,
 * Rating). Before, the app said it would and nothing read it.
 */
const profile = createDefaultProfile(RECORD_NOW);
const advanced = { ...profile, experience: 'advanced' as const };
const bench = requireExercise('barbell-bench-press');
const fly = requireExercise('cable-fly');

type Effort = SessionRating['effort'];
const rated = (effort: Effort): Partial<WorkoutRecord> => ({
  rating: { effort, pain: false, energyAfter: 3, note: '' },
});

/** A bench session: three sets of six at two in reserve, all of them clean. */
const press = (daysAgo: number, weight: number, effort: Effort, sets?: SetSpec[]) =>
  record(
    daysAgo,
    bench.id,
    sets ?? [
      [6, weight, 2],
      [6, weight, 2],
      [6, weight, 2],
    ],
    [4, 6],
    2,
    rated(effort),
  );
/** A fly session at ten to fifteen with one in reserve. */
const flies = (daysAgo: number, effort: Effort, sets: SetSpec[]) =>
  record(daysAgo, fly.id, sets, [10, 15], 1, rated(effort));
const all = (reps: number, weight: number, rir: number | null): SetSpec[] => [
  [reps, weight, rir],
  [reps, weight, rir],
  [reps, weight, rir],
];

const next = (
  history: readonly WorkoutRecord[],
  who = profile,
  lift: 'bench' | 'fly' = 'bench',
) => {
  const exercise = lift === 'bench' ? bench : fly;
  const role = lift === 'bench' ? ('primary-strength' as const) : ('isolation' as const);
  return recommendNextTarget({
    exercise,
    role,
    prescription: prescribe(exercise, role, who),
    history: [...history],
    profile: who,
    now: RECORD_NOW,
  });
};

describe('a session rated too hard', () => {
  it('holds a main lift that would go up at its weight once more, and says why', () => {
    expect(next([press(3, 185, 'right')])).toMatchObject({ mode: 'weight', weight: 190 });
    const held = next([press(3, 185, 'too-hard')]);
    expect(held).toMatchObject({ mode: 'maintain', weight: 185 });
    expect(held.evidence.at(-1)).toBe(
      'You rated that session too hard: 185 lb once more before it goes up.',
    );
  });

  it('lets it go up after the second session at that weight, so a lift always rated so still moves', () => {
    const twice = [press(10, 185, 'too-hard'), press(3, 185, 'too-hard')];
    expect(next(twice)).toMatchObject({ mode: 'weight', weight: 190 });
    // A step on, the next weight is held once in its turn.
    const onward = [...twice.map((one) => ({ ...one })), press(1, 190, 'too-hard')];
    expect(next(onward)).toMatchObject({ mode: 'maintain', weight: 190 });
  });

  it('asks one session more of an advanced lifter than their two', () => {
    const two = [press(10, 185, 'right'), press(3, 185, 'too-hard')];
    expect(next([press(10, 185, 'right'), press(3, 185, 'right')], advanced).mode).toBe('weight');
    expect(next(two, advanced)).toMatchObject({ mode: 'maintain', weight: 185 });
    expect(next([press(17, 185, 'right'), ...two], advanced).mode).toBe('weight');
  });

  it('holds an accessory at the top of its range once more, with no extra set on offer', () => {
    const top = all(15, 40, 1);
    expect(next([flies(3, 'right', top)], profile, 'fly')).toMatchObject({ mode: 'weight' });
    expect(next([flies(3, 'too-hard', top)], profile, 'fly')).toMatchObject({
      mode: 'maintain',
      weight: 40,
      setsAdvice: 0,
    });
    const twoTops = (last: Effort) => [flies(10, 'right', top), flies(3, last, top)];
    expect(next(twoTops('right'), profile, 'fly').setsAdvice).toBe(1);
    expect(next(twoTops('too-hard'), profile, 'fly').setsAdvice).toBe(0);
  });

  it('leaves a weight that was not due to go up alone: never lighter, a rep more still asked', () => {
    const inside = all(12, 40, 1);
    const right = next([flies(3, 'right', inside)], profile, 'fly');
    const hard = next([flies(3, 'too-hard', inside)], profile, 'fly');
    expect(right).toMatchObject({ mode: 'reps', weight: 40 });
    expect(hard).toEqual(right);
  });

  it('takes no step up of habit instead of the one it holds', () => {
    // The lifter goes a step over the plan every time, so the plan adds one of its own.
    const over = (daysAgo: number, weight: number, effort: Effort): WorkoutRecord => {
      const one = press(daysAgo, weight, effort);
      for (const set of one.entries[0]!.sets) set.targetWeight = weight - 5;
      return one;
    };
    const run = (last: Effort) => [
      over(17, 175, 'right'),
      over(10, 180, 'right'),
      over(3, 185, last),
    ];
    expect(next(run('right'))).toMatchObject({ weight: 195 });
    expect(next(run('too-hard'))).toMatchObject({ mode: 'maintain', weight: 185 });
  });

  it('nor one for coming to the lift fresher than then', () => {
    // The bench press came after four sets of another press; today nothing comes before it.
    const day = (effort: Effort): WorkoutRecord => {
      const one = press(3, 185, effort);
      const before = record(
        3,
        'dumbbell-bench-press',
        [...all(10, 60, 2), [10, 60, 2]],
        [8, 12],
        2,
      );
      return { ...one, entries: [...before.entries, ...one.entries] };
    };
    const fresher = (effort: Effort) =>
      recommendNextTarget({
        exercise: bench,
        role: 'primary-strength',
        prescription: prescribe(bench, 'primary-strength', profile),
        history: [day(effort)],
        profile,
        now: RECORD_NOW,
        session: { precedingSets: 0 },
      });
    expect(fresher('right').weight).toBeGreaterThan(185);
    expect(fresher('too-hard')).toMatchObject({ mode: 'maintain', weight: 185 });
  });
});

describe('a session rated too easy', () => {
  it('waits for no second session where the lift had a rep or more to spare', () => {
    const spare = all(6, 185, 3);
    expect(next([press(3, 185, 'right', spare)], advanced)).toMatchObject({ mode: 'maintain' });
    const easy = next([press(3, 185, 'too-easy', spare)], advanced);
    expect(easy).toMatchObject({ mode: 'weight', weight: 190 });
    expect(easy.evidence.at(-1)).toBe(
      'You rated that session too easy, and this lift had reps to spare: add 5 lb.',
    );
    const top = all(15, 40, 2);
    expect(next([flies(3, 'right', top)], advanced, 'fly').mode).toBe('reps');
    const fly = next([flies(3, 'too-easy', top)], advanced, 'fly');
    expect(fly.mode).toBe('weight');
    expect(fly.evidence.at(-1)).toMatch(
      /every set reached the top of the range with reps to spare/,
    );
  });

  it('waits as before on a lift done at the reserve asked, or with none logged', () => {
    // The rating is of the whole session: this lift was as hard as the plan meant it.
    expect(next([press(3, 185, 'too-easy')], advanced).mode).toBe('maintain');
    expect(next([press(3, 185, 'too-easy', all(6, 185, null))], advanced).mode).toBe('maintain');
    expect(next([flies(3, 'too-easy', all(15, 40, 1))], advanced, 'fly').mode).toBe('reps');
    // In a deload week the plan itself asks a rep more in reserve: that rep is no spare one.
    const deload = record(3, bench.id, all(6, 185, 3), [4, 6], 3, rated('too-easy'));
    expect(next([deload], advanced).mode).toBe('maintain');
  });

  it('counts an accessory as at the top where every set had the reps in reserve to reach it', () => {
    // Thirteen reps with three in reserve, one asked: fifteen were there.
    const spare = all(13, 40, 3);
    expect(next([flies(3, 'right', spare)], profile, 'fly')).toMatchObject({ mode: 'reps' });
    const easy = next([flies(3, 'too-easy', spare)], profile, 'fly');
    expect(easy).toMatchObject({ mode: 'weight' });
    expect(easy.weight!).toBeGreaterThan(40);
    expect(easy.evidence.at(-1)).toMatch(
      /^You rated that session too easy, and every set had the reps to spare to reach the top/,
    );
  });

  it('moves nothing the sets do not bear out', () => {
    // One set a rep short of it, a reserve not logged, a main lift under its reserve, a floor missed.
    const short: SetSpec[] = [
      [13, 40, 3],
      [13, 40, 3],
      [12, 40, 3],
    ];
    expect(next([flies(3, 'too-easy', short)], profile, 'fly').mode).toBe('reps');
    expect(next([flies(3, 'too-easy', all(13, 40, null))], profile, 'fly').mode).toBe('reps');
    expect(next([press(3, 185, 'too-easy', all(6, 185, 0))]).mode).toBe('maintain');
    expect(next([press(3, 185, 'too-easy', all(3, 185, 0))]).mode).toBe('maintain');
  });

  it('gives the one step a clean lift had coming anyway, never two', () => {
    expect(next([press(3, 185, 'too-easy')])).toEqual(next([press(3, 185, 'right')]));
  });
});

describe('a rating of right, or none', () => {
  it('changes nothing', () => {
    const none = { ...press(3, 185, 'right'), rating: null };
    expect(next([press(3, 185, 'right')])).toEqual(next([none]));
  });
});
