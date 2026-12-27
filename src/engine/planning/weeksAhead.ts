import { getExercise } from '../../catalog/exercises/catalog';
import { MUSCLE_IDS, type MuscleId } from '../../catalog/muscles/muscles';
import { addLocalDays, localDayKey, localWeekKey, localWeekday } from '../../core/time/localDate';
import type { LocationProfile } from '../../core/validation/location';
import { WEEKDAYS, type UserProfile, type Weekday } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import type { LearnedResets } from '../learned/resets';
import type { StrengthMaxes } from '../progression/maxes';
import { INDIRECT_SET_WEIGHT } from '../volume/weeklyVolume';
import {
  allEntries,
  pushMarkOf,
  type DurationChoice,
  type GeneratedWorkout,
  type SplitOrder,
} from '../workout/types';
import { generateWorkout, sessionDose } from '../workoutGenerator/generate';
import { attendedWeeks, usualDays, type AttendedWeek, type UsualWeek } from './attendance';
import { catchUpKind, catchUpSpec } from './catchUp';
import { deloadInWeek, inDeloadWindow, type DeloadWindow } from './deload';
import { choiceMinutes, expectedLength } from './expectedLengths';
import { focusSatisfiedBy, type CoachFocus } from './focus';
import { swapIsPast, type LastingSwap } from './lastingSwaps';
import { keepingOrder } from './orderKept';
import { splitOrder } from './splitOrder';
import { owedToday, weekModel } from './weekModel';
import { liftedAsPlanned, sessionOffsets } from './weeklyPlan';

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

/** What a whole week is read on (`setsAhead`): how many sessions, and the days they fall on. */
export interface UsualTraining extends UsualWeek {
  /**
   * The days a whole week's sessions are planned on, Monday first, and the minutes the lifter usually
   * has on each: none named for a catch-up's day at its own length.
   */
  days: readonly { day: Weekday; minutes: number | null }[];
}

/** The length the lifter usually trains a weekday at, read from the log up to now (`expectedLength`). */
const lengthOn = (
  { profile, history, now }: Pick<WeeksAheadInput, 'profile' | 'history' | 'now'>,
  weekday: Weekday,
): DurationChoice => expectedLength(history, weekday, now, profile.schedule.typicalDurationMinutes);

/**
 * What the weekly numbers are read at: the sessions the lifter's weeks usually hold
 * (docs/research/adaptive-learning.md), on the days and at the lengths they usually train them
 * (docs/research/physique-clarity.md); every one planned, at its full length, while the log says so.
 */
export function weekReadAt(
  input: Pick<WeeksAheadInput, 'profile' | 'history' | 'now' | 'resets'>,
): UsualTraining {
  const { profile, history, now } = input;
  const { made, of, days, besides } = usualDays(profile, history, now, input.resets ?? null);
  const held = new Set(days.slice(0, Math.ceil(made)));
  return {
    made,
    of,
    days: WEEKDAYS.filter((day) => held.has(day)).map((day) => {
      const length = lengthOn(input, day);
      const own = besides.has(day) && length === 'default';
      return {
        day,
        minutes: own ? null : choiceMinutes(length, profile.schedule.typicalDurationMinutes),
      };
    }),
  };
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
function trained(at: string, workout: GeneratedWorkout, length: DurationChoice): WorkoutRecord {
  const record = liftedAsPlanned(at, workout);
  const marks = allEntries(workout.blocks).map(pushMarkOf);
  return {
    ...record,
    // The days after it read the lengths of the days before them, as they do the log's.
    durationChoice: length,
    completedAt: new Date(
      Date.parse(at) + Math.round(workout.duration.estimatedMinutes) * 60_000,
    ).toISOString(),
    entries: record.entries.map((entry, index) =>
      marks[index] ? { ...entry, push: marks[index] } : entry,
    ),
  };
}

/** Where a forecast stands: the workouts before the day it plans next, and the coach focus on it. */
interface Forecast {
  past: readonly WorkoutRecord[];
  focus: CoachFocus | null;
  /** How often the lifter trains, from the log alone: the days a forecast plans are all trained. */
  attended: readonly AttendedWeek[];
}

const forecastFrom = (input: WeeksAheadInput): Forecast => ({
  past: input.history,
  focus: input.focus ?? null,
  attended: attendedWeeks(input.history, input.profile, input.now, input.resets ?? null),
});

/** The forecast with a day trained as planned. */
function afterDay(
  forecast: Forecast,
  at: string,
  { workout, order, length }: DayPlanned,
): Forecast {
  const record = keepingOrder(trained(at, workout, length), order);
  const { focus } = forecast;
  return {
    ...forecast,
    past: [...forecast.past, record],
    focus: focus && focusSatisfiedBy(focus, record) ? null : focus,
  };
}

/** A day's plan, with the split's order it is in and the length it was planned at. */
export interface DayPlanned {
  workout: GeneratedWorkout;
  order: SplitOrder | null;
  length: DurationChoice;
}

/**
 * A day to come as the app will plan it that morning (`ensureSession`), at the length the lifter
 * usually trains that weekday: the split's order, what the week owes the day, and the plan. A day
 * trained `besides` the plan's own has its catch-up. It stops between the readings, so the screen that
 * asks goes on between them.
 */
function* dayAhead(
  input: WeeksAheadInput,
  at: string,
  { past, focus, attended }: Forecast,
  besides = false,
): Generator<undefined, DayPlanned, undefined> {
  const { profile, location } = input;
  const read = { profile, location, resets: input.resets ?? null, history: past, now: at };
  const length = lengthOn(input, localWeekday(at));
  const swaps = (input.swaps ?? []).filter((swap) => !swapIsPast(swap, at));
  const deload = inDeloadWindow(input.deload, at) ? input.deload : null;
  yield;
  const order = deloadInWeek(input.deload, at)
    ? null
    : splitOrder({ ...read, focus, swaps, todayLength: length });
  yield;
  // A deload week holds back the week's need and a catch-up alike.
  const week = deload ? null : weekModel({ ...read, focus, swaps, order, attended });
  const kind = besides ? catchUpKind(profile, past, at, read.resets) : null;
  const catchUp =
    week && kind
      ? catchUpSpec(week, profile, kind, (muscle) => sessionDose(profile, muscle))
      : null;
  const carry = week && !kind ? owedToday(week) : null;
  yield;
  const workout = generateWorkout({
    ...read,
    duration: length,
    maxes: input.maxes ?? null,
    constraints: {
      ...(swaps.length > 0 ? { swaps } : {}),
      ...(focus ? { focusMuscle: focus.muscle } : {}),
      ...(catchUp ? { catchUp } : {}),
      ...(carry ? { carry } : {}),
      ...(order ? { splitOrder: order } : {}),
      ...(deload ? { deload } : {}),
    },
  });
  return { workout, order, length };
}

/**
 * Each muscle's sets a week, averaged over `weeks` whole weeks from next Monday, the rest of this
 * one trained first; null where the schedule holds no day. Each week holds the sessions the lifter's
 * weeks usually do, on the days they train most often (`usualDays`) and at the lengths they usually
 * train them: planned at the full length on every day ticked, the weeks of a lifter who cuts them to
 * 45 minutes read up to six sets a muscle more than they came to (docs/research/physique-clarity.md). A
 * session never trained gives nothing, and the split goes on from the last one that was.
 */
export function* setsAhead(
  input: WeeksAheadInput,
  weeks = WEEKS_READ,
): Generator<undefined, WeeklySets | null, undefined> {
  const { profile, now } = input;
  if (profile.schedule.availableDays.length === 0) return null;
  const { made, days, besides } = usualDays(profile, input.history, now, input.resets ?? null);
  // A half a week, three sessions and four by turns, is each of them in turn.
  const held = (whole: number) => Math.round(made * (whole + 1)) - Math.round(made * whole);
  const total = Object.fromEntries(MUSCLE_IDS.map((muscle) => [muscle, 0])) as WeeklySets;
  let forecast = forecastFrom(input);
  const dates = Array.from({ length: 7 * (weeks + 1) }, (_, offset) => addLocalDays(now, offset));
  const read = [...new Set(dates.map(localWeekKey))].slice(0, weeks + 1);
  for (const [index, week] of read.entries()) {
    const trainedOn = new Set(
      forecast.past
        .filter((record) => localWeekKey(record.startedAt) === week)
        .map((record) => localDayKey(record.startedAt)),
    );
    const left = dates.filter((at) => localWeekKey(at) === week && !trainedOn.has(localDayKey(at)));
    const most = index === 0 ? Math.round(made) - trainedOn.size : held(index - 1);
    const trains = new Set(
      days.filter((day) => left.some((at) => localWeekday(at) === day)).slice(0, Math.max(0, most)),
    );
    for (const at of left) {
      const weekday = localWeekday(at);
      if (!trains.has(weekday)) continue;
      const day = yield* dayAhead(input, at, forecast, besides.has(weekday));
      if (index > 0) add(total, day.workout);
      forecast = afterDay(forecast, at, day);
    }
  }
  for (const muscle of MUSCLE_IDS) total[muscle] /= weeks;
  return total;
}

/** A session of the week ahead, as the app will plan it when its day comes. */
export interface SessionAhead {
  at: string;
  workout: GeneratedWorkout;
}

/**
 * The sessions of the week ahead after today's, as Plan lists them (`sessionOffsets`), each planned as
 * the app will plan it that morning, with what the week then owes the day: what a goal on top of the
 * others changes of a session comes with that, and Plan's own list is built without it
 * (docs/research/physique-clarity.md). `today` is the day's workout as it stands, taken as trained;
 * none on a day off the plan, or once the log has it.
 */
export function* sessionsAhead(
  input: WeeksAheadInput,
  today: DayPlanned | null = null,
): Generator<undefined, SessionAhead[], undefined> {
  const { profile, history, now } = input;
  let forecast = forecastFrom(input);
  if (today) forecast = afterDay(forecast, now, today);
  const sessions: SessionAhead[] = [];
  for (const offset of sessionOffsets(profile, history, now, input.resets ?? null)) {
    if (offset === 0) continue;
    const at = addLocalDays(now, offset);
    const day = yield* dayAhead(input, at, forecast);
    sessions.push({ at, workout: day.workout });
    forecast = afterDay(forecast, at, day);
  }
  return sessions;
}
