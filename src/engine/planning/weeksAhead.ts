import { getExercise } from '../../catalog/exercises/catalog';
import { MUSCLE_IDS, type MuscleId } from '../../catalog/muscles/muscles';
import { addLocalDays, localDayKey, localWeekKey, localWeekday } from '../../core/time/localDate';
import type { LocationProfile } from '../../core/validation/location';
import type { UserProfile } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import type { LearnedResets } from '../learned/resets';
import type { StrengthMaxes } from '../progression/maxes';
import { INDIRECT_SET_WEIGHT } from '../volume/weeklyVolume';
import { allEntries, pushMarkOf, type GeneratedWorkout } from '../workout/types';
import { generateWorkout } from '../workoutGenerator/generate';
import { attendedWeeks, daysPlanned, sessionsAWeek, usualWeek, type UsualWeek } from './attendance';
import { deloadInWeek, inDeloadWindow, type DeloadWindow } from './deload';
import { focusSatisfiedBy, type CoachFocus } from './focus';
import { swapIsPast, type LastingSwap } from './lastingSwaps';
import { keepingOrder } from './orderKept';
import { splitOrder } from './splitOrder';
import { owedToday, weekModel } from './weekModel';
import { liftedAsPlanned } from './weeklyPlan';

/**
 * What the lifter's own plan gives each muscle a week (docs/research/physique-delivery.md): the
 * weeks ahead planned as the app plans them, a day at a time, each trained as planned before the
 * next. A target says what the plan works toward; the days ticked, the session's length and recovery
 * decide what of it fits, and only the plans themselves say how much that is.
 */

/**
 * The whole weeks read, after the one under way: three. Most splits bring three sessions round, so
 * at any number of days a week each comes as often as the others in them; one week alone holds two
 * push days and the next one.
 */
export const WEEKS_READ = 3;

/** Each muscle's sets a week, a secondary muscle's at half, as the week counts them. */
export type WeeklySets = Record<MuscleId, number>;

/** What a day is planned from, as the store plans it (`ensureSession`). */
export interface WeeksAheadInput {
  profile: UserProfile;
  location: LocationProfile | undefined;
  history: readonly WorkoutRecord[];
  now: string;
  resets?: LearnedResets | null;
  maxes?: StrengthMaxes | null;
  focus?: CoachFocus | null;
  swaps?: readonly LastingSwap[];
  /** The deload week planned, if any: its days are lighter, carry no need and keep the rotation. */
  deload?: DeloadWindow | null;
}

/** Whether the deload week planned holds a day of the weeks read. */
export function readsDeload(
  { deload, now }: Pick<WeeksAheadInput, 'deload' | 'now'>,
  weeks = WEEKS_READ,
): boolean {
  const days = Array.from({ length: 7 * (weeks + 1) }, (_, offset) => addLocalDays(now, offset));
  const read = [...new Set(days.map(localWeekKey))].slice(1, weeks + 1);
  return days.some((at) => read.includes(localWeekKey(at)) && inDeloadWindow(deload, at));
}

/**
 * The sessions a week the numbers are read at: what the lifter's weeks usually hold
 * (docs/research/adaptive-learning.md), or every one planned while those say so.
 */
export function weekReadAt({
  profile,
  history,
  now,
  resets,
}: Pick<WeeksAheadInput, 'profile' | 'history' | 'now' | 'resets'>): UsualWeek {
  return usualWeek(attendedWeeks(history, profile, now, resets ?? null), sessionsAWeek(profile));
}

function add(sets: WeeklySets, workout: GeneratedWorkout): void {
  for (const entry of allEntries(workout.blocks)) {
    const exercise = getExercise(entry.exerciseId);
    const working = entry.sets.filter((set) => set.kind === 'working').length;
    for (const muscle of exercise?.primaryMuscles ?? []) sets[muscle] += working;
    for (const muscle of exercise?.secondaryMuscles ?? []) {
      sets[muscle] += working * INDIRECT_SET_WEIGHT;
    }
  }
}

/** A plan as the workout it leaves, as long as planned, with the lift to push's own mark. */
function trained(at: string, workout: GeneratedWorkout): WorkoutRecord {
  const record = liftedAsPlanned(at, workout);
  const marks = allEntries(workout.blocks).map(pushMarkOf);
  return {
    ...record,
    completedAt: new Date(
      Date.parse(at) + Math.round(workout.duration.estimatedMinutes) * 60_000,
    ).toISOString(),
    entries: record.entries.map((entry, index) =>
      marks[index] ? { ...entry, push: marks[index] } : entry,
    ),
  };
}

/**
 * Each muscle's sets a week, averaged over `weeks` whole weeks from next Monday, the rest of this
 * one trained first; null where the schedule holds no day. Each week holds the sessions the lifter's
 * weeks usually do (`weekReadAt`), the last of them left out where they make fewer than planned: a
 * session never trained gives nothing, and the split goes on from the last one that was. It stops
 * between the readings a day's plan takes, so the screen that asks goes on between them.
 */
export function* setsAhead(
  input: WeeksAheadInput,
  weeks = WEEKS_READ,
): Generator<undefined, WeeklySets | null, undefined> {
  const { profile, location, now } = input;
  if (profile.schedule.availableDays.length === 0) return null;
  const read = { profile, location, resets: input.resets ?? null };
  const days = new Set(daysPlanned(profile, input.history, now, read.resets));
  const attended = attendedWeeks(input.history, profile, now, read.resets);
  // A half a week, three sessions and four by turns, is each of them in turn.
  const { made } = weekReadAt(input);
  const held = (whole: number) => Math.round(made * (whole + 1)) - Math.round(made * whole);
  const total = Object.fromEntries(MUSCLE_IDS.map((muscle) => [muscle, 0])) as WeeklySets;
  let past: readonly WorkoutRecord[] = input.history;
  let focus = input.focus ?? null;
  const thisWeek = localWeekKey(now);
  const seen: string[] = [];
  for (let offset = 0; ; offset += 1) {
    const at = addLocalDays(now, offset);
    const week = localWeekKey(at);
    if (week !== thisWeek && !seen.includes(week)) seen.push(week);
    if (seen.length > weeks) break;
    if (!days.has(localWeekday(at))) continue;
    // With more days ticked than sessions a week holds, the first ones left, as the week ahead reads
    // them.
    const trainedOn = new Set(
      past
        .filter((record) => localWeekKey(record.startedAt) === week)
        .map((record) => localDayKey(record.startedAt)),
    );
    const most = week === thisWeek ? Math.round(made) : held(seen.length - 1);
    if (trainedOn.has(localDayKey(at)) || trainedOn.size >= most) continue;
    const swaps = (input.swaps ?? []).filter((swap) => !swapIsPast(swap, at));
    const deload = inDeloadWindow(input.deload, at) ? input.deload : null;
    yield;
    const order = deloadInWeek(input.deload, at)
      ? null
      : splitOrder({ ...read, history: past, now: at, focus, swaps });
    yield;
    const carry = deload
      ? null
      : owedToday(weekModel({ ...read, history: past, now: at, focus, swaps, order, attended }));
    yield;
    const workout = generateWorkout({
      ...read,
      history: past,
      now: at,
      duration: 'default',
      maxes: input.maxes ?? null,
      constraints: {
        ...(swaps.length > 0 ? { swaps } : {}),
        ...(focus ? { focusMuscle: focus.muscle } : {}),
        ...(carry ? { carry } : {}),
        ...(order ? { splitOrder: order } : {}),
        ...(deload ? { deload } : {}),
      },
    });
    if (week !== thisWeek) add(total, workout);
    const record = keepingOrder(trained(at, workout), order);
    past = [...past, record];
    if (focus && focusSatisfiedBy(focus, record)) focus = null;
  }
  for (const muscle of MUSCLE_IDS) total[muscle] /= weeks;
  return total;
}
