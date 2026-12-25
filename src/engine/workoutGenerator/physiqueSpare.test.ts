import { describe, expect, it } from 'vitest';
import { requireExercise } from '../../catalog/exercises/catalog';
import { MUSCLE_IDS, type MuscleId } from '../../catalog/muscles/muscles';
import type { WeeklyVolume } from '../volume/weeklyVolume';
import type { WorkoutBlock } from '../workout/types';
import {
  coveredBy,
  keepsWork,
  setsIn,
  shareOf,
  spares,
  takenFromShort,
  takesOnlySpare,
  type SpareReading,
} from './physiqueSpare';

/**
 * The one rule behind every set the Physique Goal is given (docs/research/physique-delivery.md): a
 * muscle gives only what it has past its own weekly target, whichever muscle it is.
 */

const each = <T>(value: T) =>
  Object.fromEntries(MUSCLE_IDS.map((muscle) => [muscle, value])) as Record<MuscleId, T>;
/** A week that gave the biceps so many sets, half of them from rows and pull-ups. */
const week = (biceps: number): WeeklyVolume => ({
  ...each({ direct: 0, indirect: 0 }),
  biceps: { direct: biceps / 2, indirect: biceps / 2 },
});
const reading = (patch: Partial<SpareReading> = {}): SpareReading => ({
  carry: {},
  targets: each(10),
  weeks: [week(10), week(10), week(10)],
  keeps: () => false,
  ...patch,
});

describe('whether a muscle can spare sets today', () => {
  it('has its week with what is left to it: the last seven days, today with them', () => {
    // Eight sets before today: two left today keep its ten, one does not.
    const eight = reading({ weeks: [week(8), week(20), week(20)] });
    expect(spares(eight)('biceps', 2)).toBe(true);
    expect(spares(eight)('biceps', 1.5)).toBe(false);
  });

  it('has its usual week too: at two days a week, seven days can hold two push days', () => {
    // Eleven sets in these seven days, and nine and eight in the two weeks before.
    const weeks = [week(11), week(9), week(8)];
    expect(spares(reading({ weeks }))('biceps', 2)).toBe(true);
    expect(spares(reading({ weeks }))('biceps', 1)).toBe(false);
    // The seven days alone would have let it go.
    expect(spares(reading({ weeks: weeks.slice(0, 1) }))('biceps', 1)).toBe(true);
  });

  it('is owed no more today than it is left, within the half set the need leaves unlisted', () => {
    const owed = (biceps: number) => spares(reading({ carry: { biceps }, weeks: [week(20)] }));
    expect(owed(3)('biceps', 3)).toBe(true);
    expect(owed(3)('biceps', 2.5)).toBe(true);
    expect(owed(3)('biceps', 2)).toBe(false);
    // Not listed, it is owed half a set at most: nothing need be left to it.
    expect(spares(reading({ weeks: [week(20)] }))('biceps', 0)).toBe(true);
  });

  it('gives nothing where it is kept, whatever it has', () => {
    const plenty = reading({ weeks: [week(40)], keeps: (muscle) => muscle === 'biceps' });
    expect(spares(plenty)('biceps', 10)).toBe(false);
    expect(coveredBy(plenty)('biceps')).toBe(false);
  });

  it('never neglects a muscle, whichever it is: every one under its target gives nothing', () => {
    // The owner, 2026-12-24.
    const short = reading({ weeks: [each({ direct: 9, indirect: 0 })], targets: each(12) });
    for (const muscle of MUSCLE_IDS) {
      expect(spares(short)(muscle, 2), muscle).toBe(false);
      expect(spares(short)(muscle, 3), muscle).toBe(true);
      expect(coveredBy(short)(muscle), muscle).toBe(false);
    }
  });

  it('reads a lift a slot might change for before today’s sets are known', () => {
    expect(coveredBy(reading())('biceps')).toBe(true);
    expect(coveredBy(reading({ weeks: [week(10), week(10), week(9)] }))('biceps')).toBe(false);
  });

  it('keeps the legs, the core and the lower back’s work whatever a physique asks', () => {
    expect(MUSCLE_IDS.filter(keepsWork)).toEqual([
      'lower-back',
      'quads',
      'hamstrings',
      'glutes',
      'calves',
      'abs',
      'obliques',
    ]);
  });

  it('counts a lift for a muscle as the week does: a half for one it works secondarily', () => {
    const row = requireExercise('barbell-row');
    expect(shareOf(row, 'upper-back')).toBe(1);
    expect(shareOf(row, 'biceps')).toBe(0.5);
    expect(shareOf(row, 'quads')).toBe(0);
  });

  it('counts a plan’s working sets, and no warm-up of theirs', () => {
    const sets = ['warmup', 'warmup', 'working', 'working', 'working'].map((kind) => ({ kind }));
    const blocks = [
      { entries: [{ exerciseId: 'barbell-row', sets }] },
    ] as unknown as WorkoutBlock[];
    const today = setsIn(blocks, requireExercise);
    expect(today('upper-back')).toBe(3);
    expect(today('biceps')).toBe(1.5);
    expect(today('quads')).toBe(0);
  });
});

describe('one plan of a day beside another', () => {
  const day = (...lifts: [exerciseId: string, sets: number][]) => ({
    blocks: lifts.map(([exerciseId, sets]) => ({
      entries: [{ exerciseId, sets: Array.from({ length: sets }, () => ({ kind: 'working' })) }],
    })) as unknown as WorkoutBlock[],
  });
  const takes = (from: ReturnType<typeof day>, to: ReturnType<typeof day>, biceps: number) =>
    takesOnlySpare(
      reading({
        weeks: [{ ...each({ direct: 30, indirect: 0 }), ...{ biceps: week(biceps).biceps } }],
      }),
      from,
      to,
      requireExercise,
    );

  it('takes sets only from muscles that can spare them, with what it leaves them', () => {
    const goals = day(['ez-bar-curl', 3], ['lateral-raise', 3]);
    const shaped = day(['ez-bar-curl', 1], ['lateral-raise', 5]);
    // Nine sets and the one left: the biceps have their ten.
    expect(takes(goals, shaped, 9)).toBe(true);
    expect(takes(goals, shaped, 8.5)).toBe(false);
    // Taking nothing from them asks nothing of them.
    expect(takes(goals, day(['ez-bar-curl', 3], ['lateral-raise', 5]), 0)).toBe(true);
  });

  it('counts what it takes from muscles that cannot spare it, and only from those', () => {
    const goals = day(['ez-bar-curl', 3], ['lateral-raise', 3], ['back-squat', 3]);
    const shaped = day(['ez-bar-curl', 1], ['lateral-raise', 5], ['back-squat', 2]);
    const taken = (biceps: number) =>
      takenFromShort(
        reading({
          weeks: [{ ...each({ direct: 30, indirect: 0 }), ...{ biceps: week(biceps).biceps } }],
          keeps: () => false,
        }),
        goals,
        shaped,
        requireExercise,
      );
    // The biceps have their week with the one left, and the legs theirs.
    expect(taken(9)).toBe(0);
    // Half a set short, both sets taken count.
    expect(taken(8.5)).toBe(2);
  });

  it('reads a muscle that only assists too: half a set of the biceps with each row', () => {
    const goals = day(['barbell-row', 4]);
    expect(takes(goals, day(['barbell-row', 2]), 9)).toBe(true);
    expect(takes(goals, day(['barbell-row', 2]), 8.5)).toBe(false);
  });
});
