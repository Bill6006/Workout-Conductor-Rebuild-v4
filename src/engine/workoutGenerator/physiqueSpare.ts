import type { CatalogExercise } from '../../catalog/exercises/exerciseSchema';
import { MUSCLE_IDS, muscleGroupOf, type MuscleId } from '../../catalog/muscles/muscles';
import { INDIRECT_SET_WEIGHT, usualWeek, type WeeklyVolume } from '../volume/weeklyVolume';
import { allEntries, type GeneratedWorkout, type WorkoutBlock } from '../workout/types';

/**
 * What a muscle can spare for the Physique Goal (docs/research/physique-delivery.md): the one rule
 * every change made for it keeps, a set moved (`giveToPhysique`), a lift's place given (`givePlaces`)
 * and a lift picked over another (`pickForSlot`). Emphasis on some muscles never leaves another
 * neglected, whichever it is: a muscle gives only what it has past its own weekly target, one the
 * lifter's goals name past the higher target they set it, and the legs, the lower back, the core and
 * the coach focus give nothing at all.
 */

/**
 * The most a muscle the need leaves out may still be owed. The need lists a muscle from one set
 * owed, in half sets (a synergist's half): one it does not list is owed half a set at most.
 */
export const UNLISTED_NEED = 0.5;

const EPSILON = 1e-9;

/** What a set of a lift is worth to a muscle, as the week counts it: a half for a secondary one. */
export const shareOf = (exercise: CatalogExercise, muscle: MuscleId): number =>
  exercise.primaryMuscles.includes(muscle)
    ? 1
    : exercise.secondaryMuscles.includes(muscle)
      ? INDIRECT_SET_WEIGHT
      : 0;

/** Each muscle's sets in a plan, a secondary's at half, as the week counts them. */
export function setsIn(
  blocks: readonly WorkoutBlock[],
  exerciseOf: (id: string) => CatalogExercise,
): (muscle: MuscleId) => number {
  const sets = new Map<MuscleId, number>();
  const add = (muscle: MuscleId, count: number) =>
    sets.set(muscle, (sets.get(muscle) ?? 0) + count);
  for (const entry of allEntries(blocks)) {
    const exercise = exerciseOf(entry.exerciseId);
    const count = entry.sets.filter((set) => set.kind === 'working').length;
    for (const muscle of exercise.primaryMuscles) add(muscle, count);
    for (const muscle of exercise.secondaryMuscles) add(muscle, count * INDIRECT_SET_WEIGHT);
  }
  return (muscle) => sets.get(muscle) ?? 0;
}

/** The legs, the lower back and the core keep their work whatever a physique asks for. */
export const keepsWork = (muscle: MuscleId): boolean => {
  const group = muscleGroupOf(muscle);
  return group === 'legs' || group === 'core' || muscle === 'lower-back';
};

export interface SpareReading {
  /** What today owes each muscle for the week (the week's need: `carry`). */
  carry: Readonly<Partial<Record<MuscleId, number>>>;
  /** Each muscle's weekly target, the goals' raise and the physique's in it. */
  targets: Readonly<Record<MuscleId, number>>;
  /**
   * The last weeks, the latest first (`latestWeeks`), as `spares` and `coveredBy` each read them: up
   * to this session's day and with it, or up to the day before.
   */
  weeks: readonly WeeklyVolume[];
  /** Muscles that give nothing: the legs, the lower back, the core, the coach focus. */
  keeps: (muscle: MuscleId) => boolean;
}

/**
 * Whether a muscle that gives sets today has its week all the same with `today` left to it: today
 * owes it no more than the half set the need leaves unlisted; and it keeps its weekly target over the
 * last seven days as trained, so a week the lifter cuts short has it too, and in its usual week, the
 * last three, since at two days a week one seven days hold two push days and the next none.
 *
 * The usual week alone would do for growth: with the volume matched, programmes that varied it grew
 * muscle no differently (Moesgaard et al. 2022, PMID 35044672). Measured, it gave the physique's
 * muscles 0.04 sets a week more, and took up to a set a week more from the arms of a lifter who misses
 * one session in four. So each seven days are held to it as well.
 *
 * The weeks end with this session's own day: three that ended the day before held its weekday four
 * times with it, and at two days a week read a muscle with 11.7 sets a week as having 14.5.
 */
export const spares =
  ({ carry, targets, weeks, keeps }: SpareReading) =>
  (muscle: MuscleId, today: number): boolean =>
    !keeps(muscle) &&
    today >= (carry[muscle] ?? UNLISTED_NEED) - UNLISTED_NEED - EPSILON &&
    usualWeek(weeks.slice(0, 1), muscle, today) >= targets[muscle] - EPSILON &&
    usualWeek(weeks, muscle, today) >= targets[muscle] - EPSILON;

/** The sets one plan of a day has fewer than another for each muscle that cannot spare them. */
export function shortBeside(
  reading: SpareReading,
  from: Pick<GeneratedWorkout, 'blocks'>,
  to: Pick<GeneratedWorkout, 'blocks'>,
  exerciseOf: (id: string) => CatalogExercise,
): ReadonlyMap<MuscleId, number> {
  const was = setsIn(from.blocks, exerciseOf);
  const is = setsIn(to.blocks, exerciseOf);
  const keeps = spares(reading);
  return new Map(
    MUSCLE_IDS.flatMap((muscle): [MuscleId, number][] => {
      const fewer = was(muscle) - is(muscle);
      return fewer <= EPSILON || keeps(muscle, is(muscle)) ? [] : [[muscle, fewer]];
    }),
  );
}

/** ... and of all of them together. */
export const takenFromShort = (...plans: Parameters<typeof shortBeside>): number =>
  [...shortBeside(...plans).values()].reduce((sum, fewer) => sum + fewer, 0);

/** Whether every muscle one plan of a day has fewer sets for than another can spare them. */
export const takesOnlySpare = (...plans: Parameters<typeof takenFromShort>): boolean =>
  takenFromShort(...plans) === 0;

/**
 * Whether a muscle has its usual week, read up to the day before this session, and is not one that
 * gives nothing: what a slot's lift is picked by, before the day's sets are known.
 */
export const coveredBy =
  ({ targets, weeks, keeps }: SpareReading) =>
  (muscle: MuscleId): boolean =>
    !keeps(muscle) && usualWeek(weeks, muscle) >= targets[muscle] - EPSILON;
