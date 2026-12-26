import { getExercise } from '../catalog/exercises/catalog';
import type { LocationProfile } from '../core/validation/location';
import { WEEKDAYS, type UserProfile } from '../core/validation/profile';
import type { WorkoutRecord } from '../core/validation/workoutRecord';
import { recoveryWindows } from '../engine/recovery/recovery';
import type { DurationChoice, GeneratedWorkout, SetPrescription } from '../engine/workout/types';
import { generateWorkout } from '../engine/workoutGenerator/generate';
import { savedAs } from './backOffsSim';
import { GYM, aroundFive, endOf } from './physiqueWeeks';

/**
 * A lifter whose recovery is known, trained by the app's own plans (docs/research/adaptive-learning.md):
 * each ticked day planned from the log, then lifted by a body that dips after hard work and comes back
 * at its own pace, on good days and bad ones, and gains as the weeks pass. So what the app learns of
 * them can be held against what is true of them. Every number is made up; no real lifter's log.
 */
export interface Body {
  /** How long recovery truly takes, against the app's estimate: 1 as estimated, 1.4 slower. */
  recovery: number;
  /** How far a lift falls right after hard work. */
  dip: number;
  /** Gained a week, as a share. */
  gain: number;
  /** How far one lift, and one whole day, goes better or worse than the body allows. */
  lift: number;
  day: number;
  /** One set in how many is written down wrong; 0 for none. */
  slips: number;
  /** Writes down the reserve the plan asked, whatever was left, as many lifters do. */
  asAsked?: boolean;
}

export const BODY: Body = {
  recovery: 1,
  dip: 0.165,
  gain: 0.0025,
  lift: 0.03,
  day: 0.02,
  slips: 0,
};

/** Numbers between 0 and 1, the same for the same seed. */
export function drawn(seed: number): () => number {
  let state = (seed * 7919 + 12345) % 2147483647;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

/** A normal draw, by its two halves. */
const normal = (next: () => number) =>
  Math.sqrt(-2 * Math.log(Math.max(next(), 1e-9))) * Math.cos(2 * Math.PI * next());

/** The best single of a lift on the first day: any number does, a plausible one reads well. */
const strengthOf = (exerciseId: string) => {
  const exercise = getExercise(exerciseId);
  const lower = exercise?.primaryMuscles.some((muscle) => /quads|glutes|hamstrings/.test(muscle));
  return exercise?.compound ? (lower ? 300 : 200) : lower ? 140 : 70;
};

/** How far a lift stands under its rested best at a time, by the work its movers did before it. */
function dipOf(exerciseId: string, history: readonly WorkoutRecord[], at: string, body: Body) {
  const learned = { factor: 1, enough: false, early: 0, rested: 0 };
  const windows = recoveryWindows(history, { learned });
  let dip = 0;
  for (const muscle of getExercise(exerciseId)?.primaryMuscles ?? []) {
    const window = windows.get(muscle);
    if (!window) continue;
    const run = (Date.parse(at) - Date.parse(window.at)) / 3_600_000 / window.prior;
    dip = Math.max(dip, body.dip * Math.exp((-2.2 * Math.max(0, run)) / body.recovery));
  }
  return dip;
}

/** The workout as this body lifts it on the day: the reps the load allows, the reserve they leave. */
export function liftedBy(
  body: Body,
  workout: GeneratedWorkout,
  history: readonly WorkoutRecord[],
  now: string,
  weeks: number,
  next: () => number,
): WorkoutRecord {
  const today = 1 + body.day * normal(next);
  const best = new Map<string, number>();
  const record = savedAs(workout, now, `sim-${now}`, (entry, set: SetPrescription) => {
    if (set.kind !== 'working') return null;
    let max = best.get(entry.id);
    if (max === undefined) {
      max =
        strengthOf(entry.exerciseId) *
        (1 + body.gain) ** weeks *
        (1 - dipOf(entry.exerciseId, history, now, body)) *
        today *
        (1 + body.lift * normal(next));
      best.set(entry.id, max);
    }
    const [low, high] = set.targetReps;
    // A load the app leaves to the lifter: one that fits the reps asked.
    const weight =
      set.targetWeight ?? Math.round(max / (1 + (low + set.targetRir) / 30) / 2.5) * 2.5;
    if (weight <= 0) return { reps: low, weight: null, rir: set.targetRir };
    const all = Math.max(1, Math.round(30 * (max / weight - 1)));
    // Up to the top of the range while the reserve asked is kept; fewer once it is not.
    const reps = Math.max(1, Math.min(high, Math.max(Math.min(low, all), all - set.targetRir)));
    // Each set done takes a little off the next.
    best.set(entry.id, max * 0.99);
    const slip = body.slips > 0 && next() < 1 / body.slips ? 0.5 : 1;
    const left = Math.min(5, Math.max(0, all - reps));
    const rir = body.asAsked && reps >= low ? set.targetRir : left;
    return { reps, weight: weight * slip, rir };
  });
  return { ...record, completedAt: endOf(now, workout) };
}

export interface SimulatedWeeks {
  history: WorkoutRecord[];
  workouts: { week: number; day: number; now: string; workout: GeneratedWorkout }[];
}

/**
 * `weeks` weeks of a body on the app's plans from Monday the 5th of January 2026, before any clock
 * changes: each ticked day it comes to (`comes`), planned from its log.
 */
export function simulate(options: {
  profile: UserProfile;
  weeks: number;
  body?: Body;
  seed?: number;
  place?: LocationProfile;
  length?: DurationChoice;
  comes?: (week: number, day: number) => boolean;
  /** What the lifter makes of the workout: its record as saved, changed. */
  made?: (record: WorkoutRecord, workout: GeneratedWorkout, week: number) => WorkoutRecord;
}): SimulatedWeeks {
  const { profile, weeks, body = BODY, seed = 1, place = GYM, length = 'default' } = options;
  const next = drawn(seed);
  const minuteOf = aroundFive(seed);
  let history: WorkoutRecord[] = [];
  const workouts: SimulatedWeeks['workouts'] = [];
  for (let week = 0; week < weeks; week += 1) {
    for (let day = 0; day < 7; day += 1) {
      if (!profile.schedule.availableDays.includes(WEEKDAYS[day]!)) continue;
      const minute = minuteOf();
      if (options.comes && !options.comes(week, day)) continue;
      const now = new Date(2026, 0, 5 + week * 7 + day, 0, minute).toISOString();
      const workout = generateWorkout({ profile, location: place, history, now, duration: length });
      workouts.push({ week, day, now, workout });
      const done = liftedBy(body, workout, history, now, week, next);
      history = [...history, options.made?.(done, workout, week) ?? done];
    }
  }
  return { history, workouts };
}
