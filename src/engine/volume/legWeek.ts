import { getExercise } from '../../catalog/exercises/catalog';
import { addLocalDays, startOfLocalDay } from '../../core/time/localDate';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { INDIRECT_SET_WEIGHT } from './weeklyVolume';

/**
 * The most of a week's sessions the legs get (docs/research/week-reading-and-leg-weeks.md). From four
 * days a week a Strength split has two sessions for the legs, and a lower day gives them ten sets, so
 * three of those sessions inside seven days came to 30: past 20 a week no more growth of the quads is
 * shown, and one trial's squat gained less on 24 than on 18. So the split gives no session that takes
 * a leg muscle past the most (`legWeekMost`) while it has one that does not (`chooseTemplate`), and no
 * order of its sessions does what the rotation would not (`splitOrder`).
 *
 * It is a count of sessions, each at the sets the split gives it: what was done on top of them, by hand
 * or by the app, takes no session away. Read as every set done, one set more on a lower day kept the
 * next lower day out for a week.
 *
 * The muscles of the upper body have no such count: nearly every session of the split works them a few
 * sets at a time, so no choice of session would keep one, and for the triceps more than 20 a week is
 * found better.
 */
export const LEG_WEEK_MUSCLES = ['quads', 'hamstrings', 'glutes'] as const;
export type LegWeekMuscle = (typeof LEG_WEEK_MUSCLES)[number];
export type LegSets = Record<LegWeekMuscle, number>;

/** The days a leg week runs: a day and the six calendar days before it. */
const WEEK_DAYS = 7;

/** A session's leg sets, and the calendar day it falls on, as a number of days. */
export interface LegDay {
  day: number;
  sets: LegSets;
}

/** The leg sets the split's session of a template gives, by its id. */
export type SessionLegs = (templateId: string | null | undefined) => LegSets;

/** The calendar day of an instant on this device, as a number of days. */
function dayNumber(iso: string): number {
  const date = new Date(iso);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

/**
 * A session as the leg week counts it: its own sets of these lifts, a secondary muscle's at half as
 * the week counts them, and never more than the split's session gives (`session`). So one cut short
 * counts for what was done, and a set more for nothing.
 */
export function legDay(
  date: string,
  work: Iterable<{ exerciseId: string; sets: number }>,
  session: LegSets,
): LegDay {
  const sets: LegSets = { quads: 0, hamstrings: 0, glutes: 0 };
  for (const lift of work) {
    const exercise = getExercise(lift.exerciseId);
    if (!exercise) continue;
    for (const muscle of LEG_WEEK_MUSCLES) {
      if (exercise.primaryMuscles.includes(muscle)) sets[muscle] += lift.sets;
      else if (exercise.secondaryMuscles.includes(muscle)) {
        sets[muscle] += lift.sets * INDIRECT_SET_WEIGHT;
      }
    }
  }
  for (const muscle of LEG_WEEK_MUSCLES) sets[muscle] = Math.min(sets[muscle], session[muscle]);
  return { day: dayNumber(date), sets };
}

/** The sessions of the instant's day and of the six days before it, workout by workout. */
export function legDaysTo(
  history: readonly WorkoutRecord[],
  now: string,
  sessionOf: SessionLegs,
): LegDay[] {
  const midnight = (offset: number) => Date.parse(startOfLocalDay(addLocalDays(now, offset)));
  const from = midnight(1 - WEEK_DAYS);
  const to = midnight(1);
  return history
    .filter((record) => {
      const began = Date.parse(record.startedAt);
      return began >= from && began < to;
    })
    .map((record) =>
      legDay(
        record.startedAt,
        record.entries.map((entry) => ({
          exerciseId: entry.exerciseId,
          sets: entry.sets.filter((set) => set.completed && set.kind !== 'warmup').length,
        })),
        sessionOf(record.templateId),
      ),
    );
}

/** Each leg muscle's sets on these days that fall in the seven that end on `day`. */
function weekTo(days: readonly LegDay[], day: number): LegSets {
  const total: LegSets = { quads: 0, hamstrings: 0, glutes: 0 };
  for (const one of days) {
    if (one.day > day || day - one.day >= WEEK_DAYS) continue;
    for (const muscle of LEG_WEEK_MUSCLES) total[muscle] += one.sets[muscle];
  }
  return total;
}

/** Each leg muscle's sets in the seven days that end on the instant's day, so far. */
export function legWeekSoFar(
  history: readonly WorkoutRecord[],
  now: string,
  sessionOf: SessionLegs,
): LegSets {
  return weekTo(legDaysTo(history, now, sessionOf), dayNumber(now));
}

/** Whether a session's sets on top of the week so far take a leg muscle it trains past the most. */
export function passesLegWeek(soFar: LegSets, session: LegSets, most: number): boolean {
  return LEG_WEEK_MUSCLES.some(
    (muscle) => session[muscle] > 0 && soFar[muscle] + session[muscle] > most,
  );
}

/**
 * How far past the most the days of `ahead` go, after the days of `before`: for each of them the most
 * sets a muscle is over in the seven days it ends, added up. Two orders of the same sessions compare
 * by it.
 */
export function setsPastLegWeek(
  before: readonly LegDay[],
  ahead: readonly LegDay[],
  most: number,
): number {
  const days = [...before, ...ahead];
  return ahead.reduce((sum, { day }) => {
    const week = weekTo(days, day);
    return sum + Math.max(0, ...LEG_WEEK_MUSCLES.map((muscle) => week[muscle] - most));
  }, 0);
}
