import { describe, expect, it } from 'vitest';
import { requireExercise } from '../../catalog/exercises/catalog';
import { createDefaultLocations } from '../../core/validation/location';
import { createDefaultProfile, type UserProfile } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { RECORD_NOW, record, type SetSpec } from '../../test/records';
import { withSwap, type LastingSwap } from '../planning/lastingSwaps';
import { allEntries } from '../workout/types';
import { accessoryPicker, generateWorkout, pickAccessoryFor, withSwapLines } from './generate';

/**
 * What the lifter's own log says of a lift beyond its muscles (docs/research/adaptive-learning.md,
 * Which lifts the plan picks): one left out more often than done gives way, one going up when it was
 * last done is remembered longer, and one they keep swapping holds its place for the lift they do.
 * The side delts' slot of a push day, which two lifts suit as well. Synthetic data only.
 */

const RAISE = 'lateral-raise';
const CABLE = 'cable-lateral-raise';

const profile = createDefaultProfile(RECORD_NOW);
const favouring = (id: string): UserProfile => ({
  ...profile,
  exercisePreferences: { preferred: [requireExercise(id).name], disliked: [] },
});
const [home, gym] = createDefaultLocations({ gymAccess: true }, RECORD_NOW);

const push = (daysAgo: number, id: string, weight = 20, extra: Partial<WorkoutRecord> = {}) => ({
  ...record(daysAgo, id, Array<SetSpec>(3).fill([12, weight, 2]), [10, 15], 2, extra),
  id: `${id}-${daysAgo}`,
});
/** The raise turned away `daysAgo`, on a day that trained the legs. */
const away = (daysAgo: number, why = 'skip') =>
  push(daysAgo, 'leg-curl', 60, { turnedAway: [{ exerciseId: RAISE, why }] });

function sidePick(
  history: readonly WorkoutRecord[],
  over: { as?: UserProfile; at?: typeof gym; swaps?: LastingSwap[] } = {},
): string[] {
  const workout = generateWorkout({
    profile: over.as ?? profile,
    location: over.at ?? gym,
    history,
    now: RECORD_NOW,
    duration: 'default',
    constraints: over.swaps ? { swaps: over.swaps } : {},
  });
  return allEntries(workout.blocks)
    .map((entry) => entry.exerciseId)
    .filter((id) => requireExercise(id).primaryMuscles.includes('side-delts'));
}

describe('a lift the lifter leaves out more often than they do it', () => {
  const left = [away(17), away(10), away(3)];

  it('gives way to another that suits its slot', () => {
    expect(sidePick([])).toEqual([RAISE]);
    expect(sidePick([away(17), away(3)])).toEqual([RAISE]);
    expect(sidePick(left)).toEqual([CABLE]);
    // Left out for comfort, twice is enough.
    expect(sidePick([away(17, 'comfort'), away(3, 'comfort')])).toEqual([CABLE]);
    // Done again, it is theirs again.
    expect(sidePick([away(31), away(24), away(17), push(10, RAISE)])).toEqual([RAISE]);
  });

  it('is no reason to keep it in the rotation for having been done lately', () => {
    // Done a fortnight ago and left out in the three turns since.
    const lately = [push(20, RAISE), away(18), away(10), away(3)];
    expect(sidePick([push(20, RAISE)])).toEqual([RAISE]);
    expect(sidePick(lately)).toEqual([CABLE]);
    // At home the only other suits a grade less, and still comes in.
    expect(sidePick(lately, { at: home })).toEqual(['band-lateral-raise']);
  });

  it('stays where it is a favourite, or the only one that fits', () => {
    expect(sidePick(left, { as: favouring(RAISE) })).toEqual([RAISE]);
    // The dumbbells and bands of home: the band raise suits a grade less, and comes in; with the
    // dumbbells alone nothing else fits.
    const dumbbells = { ...home!, equipment: ['adjustable-dumbbells' as const] };
    expect(sidePick([], { at: dumbbells })).toEqual([RAISE]);
    expect(sidePick(left, { at: dumbbells })).toEqual([RAISE]);
    expect(sidePick([], { at: home })).toEqual([RAISE]);
    expect(sidePick(left, { at: home })).toEqual(['band-lateral-raise']);
  });

  it('gives way where a muscle needs a lift added to the day too', () => {
    const pick = (history: readonly WorkoutRecord[], as = profile) =>
      pickAccessoryFor(
        'side-delts',
        [],
        accessoryPicker({ profile: as, location: gym, history, now: RECORD_NOW }),
      )?.id;
    const own = pick([]);
    expect([RAISE, CABLE]).toContain(own);
    const leaves = (id: string) =>
      [17, 10, 3].map((day) =>
        push(day, 'leg-curl', 60, { turnedAway: [{ exerciseId: id, why: 'skip' }] }),
      );
    const other = pick(leaves(own!));
    expect(other).not.toBe(own);
    expect([RAISE, CABLE]).toContain(other);
    expect(pick(leaves(own!), favouring(own!))).toBe(own);
  });
});

describe('a lift going up when it was last done', () => {
  const weights = { up: [16, 17, 18, 19, 20, 21, 22, 23], flat: Array<number>(8).fill(20) };
  const run = (id: string, line: keyof typeof weights, ago: number) =>
    weights[line].map((weight, index) => push(ago + (7 - index) * 7, id, weight));

  it('keeps its place in the rotation for twelve weeks, and any other for three', () => {
    // Both done of old: the cable raise nearer to now, and only one of them going up.
    expect(sidePick(run(CABLE, 'flat', 14))).toEqual([CABLE]);
    expect(sidePick(run(CABLE, 'flat', 30))).toEqual([RAISE]);
    expect(sidePick(run(CABLE, 'up', 30))).toEqual([CABLE]);
    expect(sidePick(run(CABLE, 'up', 80))).toEqual([CABLE]);
    expect(sidePick(run(CABLE, 'up', 90))).toEqual([RAISE]);
  });

  it('is no better than one done lately, and never one its lifter leaves out', () => {
    const both = [...run(CABLE, 'up', 30), push(14, RAISE)];
    expect(sidePick(both)).toEqual([RAISE]);
    const turned = [17, 10, 3].map((day) =>
      push(day, 'leg-curl', 60, { turnedAway: [{ exerciseId: CABLE, why: 'skip' }] }),
    );
    expect(sidePick([...run(CABLE, 'up', 24), ...turned])).toEqual([RAISE]);
  });
});

describe('a lift the lifter keeps swapping for another', () => {
  const swaps = (days: number[]) =>
    days.map((day) =>
      push(day, 'band-lateral-raise', 20, {
        turnedAway: [{ exerciseId: RAISE, why: 'swap', for: 'band-lateral-raise' }],
      }),
    );
  const history = [...swaps([30, 23, 9]), push(16, CABLE)];

  it('is still the slot’s own pick, so the one they do comes in its place', () => {
    const learned = withSwap([], RAISE, 'band-lateral-raise', RECORD_NOW, { weeks: 12 });
    // Without the kept swap it gives way, as any lift left out so often does.
    expect(sidePick(history)).toEqual([CABLE]);
    expect(sidePick(history, { swaps: learned })).toEqual(['band-lateral-raise']);
    // One they said to keep stands in wherever the plan picks the lift, as before: it holds no place.
    const said = withSwap([], RAISE, 'band-lateral-raise', RECORD_NOW);
    expect(sidePick(history, { swaps: said })).toEqual([CABLE]);
    // The reasons say whose choice it is, once, and no longer once the swap is gone.
    const { explanation, blocks } = generateWorkout({
      profile,
      location: gym!,
      history,
      now: RECORD_NOW,
      duration: 'default',
      constraints: { swaps: learned },
    });
    const usual = (lines: readonly string[]) =>
      lines.filter((line) => line.endsWith('in place of Lateral Raise, the swap you keep making.'));
    const { reasons } = explanation;
    expect(usual(reasons)).toHaveLength(1);
    expect(usual(withSwapLines(reasons, blocks, learned))).toHaveLength(1);
    expect(usual(withSwapLines(reasons, blocks, []))).toHaveLength(0);
    // Where that one does not fit, the plan's own is back.
    const cables = { ...gym!, equipment: ['cable-station' as const, 'dumbbells' as const] };
    expect(sidePick(history, { swaps: learned, at: cables })).not.toContain('band-lateral-raise');
  });
});
