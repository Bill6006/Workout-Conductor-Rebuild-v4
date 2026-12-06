import { getExercise } from '../catalog/exercises/catalog';
import { MUSCLE_IDS, type MuscleId } from '../catalog/muscles/muscles';
import { createDefaultLocations } from '../core/validation/location';
import {
  WEEKDAYS,
  createDefaultProfile,
  type PhysiqueGoal,
  type UserProfile,
} from '../core/validation/profile';
import type { WorkoutRecord } from '../core/validation/workoutRecord';
import { plannedRecord, todaysNeedOf, weekModel } from '../engine/planning/weekModel';
import { INDIRECT_SET_WEIGHT } from '../engine/volume/weeklyVolume';
import { allEntries, type DurationChoice, type GeneratedWorkout } from '../engine/workout/types';
import { generateWorkout } from '../engine/workoutGenerator/generate';

/**
 * Weeks of training as the app plans them, for the Physique Goal's tests: each ticked day planned as
 * the store plans it (the week's need read first and carried into the day's plan), then trained as
 * planned before the next. Every time is a clock time on this device, so a file that uses it runs
 * as written in any zone.
 */

/** A clock time on this device, as an instant. September 2026: the 7th is a Monday. */
export const clockAt = (day: number, hour = 9) => new Date(2026, 8, day, hour).toISOString();

const [, gymPlace] = createDefaultLocations({ gymAccess: true }, clockAt(1));
/** The default gym: every lift of the catalog fits it. */
export const GYM = gymPlace!;

/** A lifter on Build muscle alone, so every muscle starts from the same weight. */
export function lifter(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    ...createDefaultProfile(clockAt(1), 'gym'),
    bodyweight: 185,
    goals: { primary: 'build-muscle', secondary: 'none' },
    ...overrides,
  };
}

/** The same lifter with a Physique Goal. */
export function withPhysiqueGoal(
  profile: UserProfile,
  goal: PhysiqueGoal,
  emphasis?: MuscleId[],
): UserProfile {
  return { ...profile, physique: { goal, ...(emphasis ? { emphasis } : {}) } };
}

/** A muscle's working sets in a plan, a synergist's at half, as the week counts them. */
export function setsFor(workout: Pick<GeneratedWorkout, 'blocks'>, muscle: MuscleId): number {
  return allEntries(workout.blocks).reduce((sum, entry) => {
    const exercise = getExercise(entry.exerciseId);
    if (!exercise) return sum;
    const working = entry.sets.filter((set) => set.kind === 'working').length;
    if (exercise.primaryMuscles.includes(muscle)) return sum + working;
    if (exercise.secondaryMuscles.includes(muscle)) return sum + working * INDIRECT_SET_WEIGHT;
    return sum;
  }, 0);
}

/** An exercise's working sets in a plan; 0 where the plan has no such lift. */
export function workingSetsOf(workout: Pick<GeneratedWorkout, 'blocks'>, exerciseId: string) {
  return allEntries(workout.blocks)
    .filter((entry) => entry.exerciseId === exerciseId)
    .reduce((sum, entry) => sum + entry.sets.filter((set) => set.kind === 'working').length, 0);
}

export interface TrainedWeek {
  /** Each session's template, in the week's order. */
  templates: string[];
  /** Each muscle's sets over the week, a synergist's at half. */
  sets: Record<MuscleId, number>;
  /** The sets the week's need gave, with the muscles they were for. */
  carried: { exerciseId: string; sets: number; for: MuscleId[] }[];
  workouts: GeneratedWorkout[];
}

/** The week's need for today as the store reads it (`weekNeed`): what today owes each muscle. */
export function needToday(
  profile: UserProfile,
  history: readonly WorkoutRecord[],
  now: string,
): Partial<Record<MuscleId, number>> {
  const week = weekModel({ profile, location: GYM, history, now });
  const owed: Partial<Record<MuscleId, number>> = {};
  for (const muscle of MUSCLE_IDS) {
    const need = todaysNeedOf(week.muscles[muscle]);
    if (need >= 1) owed[muscle] = Math.round(need * 2) / 2;
  }
  return owed;
}

/**
 * `weeks` weeks from Monday the 7th, each ticked day planned with the week's need and trained as
 * planned. The first weeks settle the rotation: read the later ones.
 */
export function trainWeeks(
  profile: UserProfile,
  weeks: number,
  length: DurationChoice = 'default',
): { weeks: TrainedWeek[]; history: WorkoutRecord[] } {
  let history: WorkoutRecord[] = [];
  const out: TrainedWeek[] = [];
  for (let week = 0; week < weeks; week += 1) {
    const trained: TrainedWeek = {
      templates: [],
      sets: Object.fromEntries(MUSCLE_IDS.map((muscle) => [muscle, 0])) as Record<MuscleId, number>,
      carried: [],
      workouts: [],
    };
    for (let day = 0; day < 7; day += 1) {
      if (!profile.schedule.availableDays.includes(WEEKDAYS[day]!)) continue;
      const now = clockAt(7 + week * 7 + day);
      const owed = needToday(profile, history, now);
      const workout = generateWorkout({
        profile,
        location: GYM,
        history,
        now,
        duration: length,
        constraints: Object.keys(owed).length > 0 ? { carry: owed } : {},
      });
      trained.templates.push(workout.templateId);
      trained.workouts.push(workout);
      for (const muscle of MUSCLE_IDS) trained.sets[muscle] += setsFor(workout, muscle);
      for (const entry of allEntries(workout.blocks)) {
        if ((entry.carried ?? 0) > 0) {
          trained.carried.push({
            exerciseId: entry.exerciseId,
            sets: entry.carried ?? 0,
            for: [...(entry.carriedFor ?? [])],
          });
        }
      }
      history = [...history, { ...plannedRecord(now, workout), durationChoice: length }];
    }
    out.push(trained);
  }
  return { weeks: out, history };
}

/** A muscle's sets a week, averaged over these weeks. */
export function weeklyAverage(weeks: readonly TrainedWeek[], muscle: MuscleId): number {
  return weeks.reduce((sum, week) => sum + week.sets[muscle], 0) / weeks.length;
}
