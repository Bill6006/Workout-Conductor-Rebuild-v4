import { describe, expect, it } from 'vitest';
import { addLocalDays, localDayKey, localWeekday } from '../../core/time/localDate';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { inLastDays, workoutDay } from './lastDays';

/**
 * The week the plan reads (docs/research/week-reading-and-leg-weeks.md): each weekday once, at any
 * minute. Counted back in hours, the session of this weekday last week was in or out by the minute,
 * and at the very time the plan is made. Every time is a clock time on this device, so the file runs
 * as written in any zone (`scripts/test-zones.mjs`).
 */

type Log = Pick<WorkoutRecord, 'id' | 'startedAt' | 'completedAt' | 'entries'>;

const set = (kind: 'working' | 'warmup', completed: boolean) => ({
  kind,
  reps: 8,
  weight: 100,
  rir: 2,
  completed,
});
/** A workout begun at a clock time on this device, named by its day. */
function workout(
  year: number,
  month: number,
  day: number,
  [hour, minute] = [17, 0],
  sets = [set('working', true)],
): Log {
  const began = new Date(year, month - 1, day, hour, minute);
  return {
    id: `${month}/${day}`,
    startedAt: began.toISOString(),
    completedAt: new Date(began.getTime() + 60 * 60_000).toISOString(),
    entries: [{ exerciseId: 'back-squat', sets }],
  };
}
const at = (month: number, day: number, hour: number, minute = 0) =>
  new Date(2026, month - 1, day, hour, minute).toISOString();
const ids = (log: readonly Log[]) => log.map((one) => one.id);

describe('the last seven days, each weekday once', () => {
  // Monday, Tuesday, Thursday and Friday, three weeks to Friday the 24th of July.
  const log = [6, 7, 9, 10, 13, 14, 16, 17, 20, 21, 23, 24].map((day) => workout(2026, 7, day));

  it('holds last week’s session of this weekday at any minute until today’s is trained', () => {
    const week = ['7/20', '7/21', '7/23', '7/24'];
    // Monday the 27th: ten minutes before last week's time, at it, ten after, at dawn and at night.
    for (const [hour, minute] of [
      [16, 50],
      [17, 0],
      [17, 10],
      [0, 0],
      [23, 59],
    ] as const) {
      expect(ids(inLastDays(log, at(7, 27, hour, minute), 7)), `${hour}:${minute}`).toEqual(week);
    }
  });

  it('gives its place to today’s once a set of it is done', () => {
    const today = workout(2026, 7, 27, [9, 0]);
    expect(ids(inLastDays([...log, today], at(7, 27, 10), 7))).toEqual([
      '7/21',
      '7/23',
      '7/24',
      '7/27',
    ]);
    // Ended with nothing done past the warm-ups, today's takes no place: last week's stays.
    for (const sets of [[], [set('working', false)], [set('warmup', true)]]) {
      const ended = workout(2026, 7, 27, [9, 0], sets);
      expect(ids(inLastDays([...log, ended], at(7, 27, 10), 7))).toEqual([
        '7/20',
        '7/21',
        '7/23',
        '7/24',
        '7/27',
      ]);
    }
  });

  it('reads the week before with no day in both', () => {
    const now = at(7, 27, 17, 10);
    expect(ids(inLastDays(log, now, 7, 1))).toEqual(['7/13', '7/14', '7/16', '7/17']);
    expect(ids(inLastDays(log, now, 7, 2))).toEqual(['7/6', '7/7', '7/9', '7/10']);
    // Today trained, both weeks move on by the day it took.
    const more = [...log, workout(2026, 7, 27, [9, 0])];
    expect(ids(inLastDays(more, at(7, 27, 10), 7, 1))).toEqual(['7/14', '7/16', '7/17', '7/20']);
  });

  it('keeps two weeks of sessions in the last fourteen days at any minute', () => {
    for (const minute of [0, 30, 59]) {
      expect(inLastDays(log, at(7, 27, 17, minute), 14)).toHaveLength(8);
      expect(inLastDays(log, at(7, 28, 16, minute), 14)).toHaveLength(7);
    }
  });

  it('counts a workout on the day it was begun, over midnight or not', () => {
    // Begun at 23:30 on the 20th, ended on the 21st: the 20th's, a week before the 27th.
    const late = workout(2026, 7, 20, [23, 30]);
    expect(localDayKey(late.completedAt!)).toBe('2026-07-21');
    expect(ids(inLastDays([late], at(7, 27, 8), 7))).toEqual(['7/20']);
    expect(ids(inLastDays([late], at(7, 28, 8), 7))).toEqual([]);
  });

  it('leaves out a workout dated after today, from a clock put back', () => {
    expect(ids(inLastDays([...log, workout(2026, 7, 28)], at(7, 27, 17), 7))).not.toContain('7/28');
  });
});

describe('the last seven days across a clock change', () => {
  it('holds every weekday once, the 25-hour day and the 23-hour day as any other', () => {
    // New York puts its clocks back on 1 November 2026 and on on 14 March 2027.
    for (const first of [new Date(2026, 9, 20, 23, 30), new Date(2027, 2, 3, 0, 30)]) {
      const days = Array.from({ length: 21 }, (_, day) => addLocalDays(first.toISOString(), day));
      const log = days.map((iso) => {
        const began = new Date(iso);
        return workout(began.getFullYear(), began.getMonth() + 1, began.getDate(), [
          began.getHours(),
          began.getMinutes(),
        ]);
      });
      for (let day = 7; day < 21; day += 1) {
        const before = log.slice(0, day);
        // The plan for the day, made in the morning; then with the day's own workout in the log.
        const now = new Date(new Date(days[day]!).setHours(12, 0)).toISOString();
        for (const history of [before, log.slice(0, day + 1)]) {
          const week = inLastDays(history, now, 7);
          expect(week, days[day]).toHaveLength(7);
          expect(new Set(week.map((one) => localWeekday(one.startedAt))).size, days[day]).toBe(7);
        }
      }
    }
  });
});

describe('the day a workout is of', () => {
  const [begun, afterMidnight, saturday] = [
    at(7, 23, 23, 30),
    at(7, 24, 0, 10),
    at(7, 25, 18),
  ] as const;
  const earlier = workout(2026, 7, 21);

  it('is now while the day it was begun on lasts', () => {
    const later = at(7, 23, 23, 50);
    expect(workoutDay(begun, [earlier], later)).toBe(later);
    expect(workoutDay(begun, [earlier, workout(2026, 7, 23, [23, 45])], later)).toBe(later);
  });

  it('is the one it was begun on, past midnight too and picked up days later', () => {
    expect(workoutDay(begun, [earlier], afterMidnight)).toBe(begun);
    expect(workoutDay(begun, [earlier], saturday)).toBe(begun);
  });

  it('is today for one not begun', () => {
    expect(workoutDay(null, [earlier], saturday)).toBe(saturday);
    expect(workoutDay(undefined, [], saturday)).toBe(saturday);
  });

  it('is today once another was trained on a day after it, and no sooner', () => {
    const friday = workout(2026, 7, 24);
    expect(workoutDay(begun, [earlier, friday], saturday)).toBe(saturday);
    // Just past midnight is a day after it, as the week counts it.
    const early = workout(2026, 7, 24, [0, 5]);
    expect(workoutDay(begun, [earlier, early], afterMidnight)).toBe(afterMidnight);
    // One of its own day before it is no other since; one ended with nothing done is none, and one
    // dated ahead none yet.
    const before = workout(2026, 7, 23, [9, 0]);
    const nothing = workout(2026, 7, 24, [17, 0], [set('warmup', true), set('working', false)]);
    const ahead = workout(2026, 7, 26);
    expect(workoutDay(begun, [earlier, before, nothing, ahead], saturday)).toBe(begun);
  });

  it('is its own day from the last one trained on it, which the day then holds', () => {
    const [second, third] = [workout(2026, 7, 23, [23, 40]), workout(2026, 7, 23, [23, 50])];
    for (const log of [
      [earlier, second, third],
      [third, second, earlier],
    ]) {
      expect(workoutDay(begun, log, saturday)).toBe(third.startedAt);
    }
  });

  it('is today where the clock was ahead when it was begun', () => {
    expect(workoutDay(saturday, [earlier], afterMidnight)).toBe(afterMidnight);
    expect(workoutDay(at(7, 24, 0, 30), [earlier], afterMidnight)).toBe(afterMidnight);
  });
});
