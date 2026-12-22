import { addLocalDays, startOfLocalDay } from '../../core/time/localDate';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';

/**
 * Whether a workout counts as one trained: a set of it done past the warm-ups. One ended with
 * nothing logged is no first workout of the day (the review of round M), nor the session a second
 * workout reads what is left of (the second review).
 */
export function trainedIn(record: Pick<WorkoutRecord, 'entries'>): boolean {
  return record.entries.some((entry) =>
    entry.sets.some((set) => set.completed && set.kind !== 'warmup'),
  );
}

/**
 * The workouts of the last `days` days on this device's calendar, each weekday in them as often as
 * the next (docs/research/week-reading-and-leg-weeks.md): the days before today, and today, which
 * takes the place of the oldest of them once something is trained in it. So a week is a week's
 * training at any hour: before today's workout it still has last week's of this weekday, after it
 * this one.
 *
 * Counted back in hours, that one session was in the week or out of it by the minute, and at the
 * very time it is trained: a lifter ten minutes later than last week was given another session. A
 * workout counts on the day it was begun, as every count of training days does.
 *
 * `back` reads the days before those: 1 with seven days is the week before the last one, with no day
 * in both.
 */
export function inLastDays<T extends Pick<WorkoutRecord, 'startedAt' | 'entries'>>(
  history: readonly T[],
  now: string,
  days: number,
  back = 0,
): T[] {
  const midnight = (offset: number) => Date.parse(startOfLocalDay(addLocalDays(now, offset)));
  const began = history.map((record) => Date.parse(record.startedAt));
  const within = (index: number, from: number, to: number) => {
    const at = began[index] as number;
    return at >= from && at < to;
  };
  const today = midnight(0);
  const tomorrow = midnight(1);
  const trained = history.some(
    (record, index) => within(index, today, tomorrow) && trainedIn(record),
  );
  const first = trained ? 1 - days : -days;
  const from = midnight(first - back * days);
  const to = back === 0 ? tomorrow : midnight(first - (back - 1) * days);
  return history.filter((_, index) => within(index, from, to));
}

/**
 * An instant of the calendar day a workout is of, for what counts days: the one it was begun on, past
 * midnight too, as its record will be. It is now while that day lasts, for a workout not begun, and
 * for one whose start is no day to read a week by: another was trained on a day after it (on another
 * device), or the clock was ahead when it began.
 */
export function workoutDay(
  startedAt: string | null | undefined,
  history: readonly Pick<WorkoutRecord, 'startedAt' | 'entries'>[],
  now: string,
): string {
  if (!startedAt) return now;
  const until = Date.parse(now);
  const dayAfter = Date.parse(startOfLocalDay(addLocalDays(startedAt, 1)));
  if (until < dayAfter) return now;
  // One trained after it on its own day is in that day, which is then read from that one's start.
  let day = startedAt;
  for (const record of history) {
    const at = Date.parse(record.startedAt);
    if (at <= Date.parse(day) || at > until || !trainedIn(record)) continue;
    if (at >= dayAfter) return now;
    day = record.startedAt;
  }
  return day;
}
