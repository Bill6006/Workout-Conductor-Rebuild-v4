import { describe, expect, it, vi } from 'vitest';
import { MUSCLE_IDS, type MuscleId } from '../../catalog/muscles/muscles';
import { addLocalDays } from '../../core/time/localDate';
import type { UserProfile, Weekday } from '../../core/validation/profile';
import {
  GYM,
  averageSets,
  lifter,
  onDays,
  plannedWeeks,
  withPhysiqueGoal,
} from '../../test/physiqueWeeks';
import { attendedWeeks } from './attendance';
import {
  WEEKS_READ,
  setsAhead,
  weekReadAt,
  type WeeksAheadInput,
  type WeeklySets,
} from './weeksAhead';

vi.mock('./attendance', async (original) => {
  const real = await original<typeof import('./attendance')>();
  return { ...real, attendedWeeks: vi.fn(real.attendedWeeks) };
});

/**
 * What the lifter's own plan gives each muscle a week (docs/research/physique-delivery.md): the next
 * weeks planned and trained as the app plans them, read for the Physique goal's card. Synthetic data.
 */

const taper = withPhysiqueGoal(lifter(), 'v-taper');
const from = (profile: UserProfile, history: WeeksAheadInput['history'], now: string) => ({
  profile,
  location: GYM,
  history,
  now,
});

/** The reading run to its end, with how often it stopped on the way. */
function read(input: WeeksAheadInput, weeks?: number) {
  const steps = setsAhead(input, weeks);
  let stops = 0;
  for (;;) {
    const step = steps.next();
    if (step.done) return { sets: step.value, stops };
    stops += 1;
  }
}
/** It stops three times for each session it plans: after the order, the need, and the one before. */
const sessionsIn = (input: WeeksAheadInput, weeks?: number) => read(input, weeks).stops / 3;

/** Weeks of a lifter who makes only some of their days, Monday 0, and the Monday after them. */
function weeksMade(count: number, makes: (day: number, week: number) => boolean) {
  const made = plannedWeeks(taper, count, [], 0, GYM, undefined, makes);
  const [first] = made.days;
  return { ...made, next: addLocalDays(first!.now, 7 * count) };
}

describe('the sets a week the lifter’s own plan gives', () => {
  it('are the next three whole weeks’ average, each day planned and trained as the app plans it', () => {
    expect(WEEKS_READ).toBe(3);
    const weeks = plannedWeeks(taper, 7);
    const monday = weeks.days.find((day) => day.week === 3)!;
    const { sets } = read(from(taper, monday.before, monday.now));
    // The week under way is trained and not read: next Monday's is the first.
    const ahead = weeks.days.filter((day) => day.week >= 4);
    const same = Object.fromEntries(
      MUSCLE_IDS.map((muscle) => [muscle, averageSets(ahead, muscle)]),
    ) as WeeklySets;
    for (const muscle of MUSCLE_IDS) expect(sets![muscle], muscle).toBeCloseTo(same[muscle], 10);
    expect(sets!['side-delts']).toBeGreaterThan(5);
  });

  it('keep the split’s sessions in the order the app moves them to', () => {
    // On five days it moves one: in the rotation's own order the upper chest read three sets more.
    const five = onDays(taper, ['mon', 'tue', 'wed', 'fri', 'sat']);
    const { days } = plannedWeeks(five, 3);
    const monday = days.find((day) => day.week === 1)!;
    const { sets } = read(from(five, monday.before, monday.now), 1);
    const ahead = days.filter((day) => day.week === 2);
    expect(sets!['upper-chest']).toBeCloseTo(averageSets(ahead, 'upper-chest'), 10);
    expect(sets!['front-delts']).toBeCloseTo(averageSets(ahead, 'front-delts'), 10);
  });

  it('count a set as the week does: one directly, a half for a muscle that assists', () => {
    const { sets } = read(from(taper, [], plannedWeeks(taper, 1).days[0]!.now), 1);
    const halves = MUSCLE_IDS.filter((muscle: MuscleId) => sets![muscle] % 1 === 0.5);
    expect(halves.length).toBeGreaterThan(0);
    expect(MUSCLE_IDS.every((muscle) => (sets![muscle] * 2) % 1 === 0)).toBe(true);
  });

  it('are none for a lifter with no day ticked', () => {
    const { sets, stops } = read(from(onDays(taper, []), [], plannedWeeks(taper, 1).days[0]!.now));
    expect(sets).toBeNull();
    expect(stops).toBe(0);
  });

  it('train each week’s days once: today’s own workout done is not planned again', () => {
    const { days, history } = plannedWeeks(taper, 1);
    const [monday, tuesday] = days;
    // Four days a week: this week's four and three weeks of four.
    expect(sessionsIn(from(taper, [], monday!.now))).toBe(16);
    expect(sessionsIn(from(taper, tuesday!.before, monday!.now))).toBe(15);
    // On the week's last day, all of it trained, the three weeks alone are left.
    expect(sessionsIn(from(taper, history, days[days.length - 1]!.now))).toBe(12);
  });

  it('hold the sessions the lifter’s weeks usually do, the split going on from the last one made', () => {
    // Monday, Tuesday and Thursday trained and Friday never, for nine weeks: three a week.
    const seldom = weeksMade(9, (day) => day !== 4);
    const { sets, stops } = read(from(taper, seldom.history, seldom.next));
    expect(weekReadAt(from(taper, seldom.history, seldom.next))).toEqual({ made: 3, of: 4 });
    // This week's three and three weeks of three; and as those nine weeks went on giving.
    expect(stops / 3).toBe(12);
    const made = weeksMade(13, (day) => day !== 4);
    const ahead = made.days.filter((day) => day.week >= 10);
    for (const muscle of MUSCLE_IDS)
      expect(sets![muscle], muscle).toBeCloseTo(averageSets(ahead, muscle), 10);
    // Every session of it, for a lifter who makes them all.
    const kept = weeksMade(4, () => true);
    expect(weekReadAt(from(taper, kept.history, kept.next))).toEqual({ made: 4, of: 4 });
    expect(sessionsIn(from(taper, kept.history, kept.next))).toBe(16);
  });

  it('read how often the lifter trains from their log alone, never from the weeks they plan', () => {
    const seldom = weeksMade(4, (day) => day !== 4);
    vi.mocked(attendedWeeks).mockClear();
    read(from(taper, seldom.history, seldom.next));
    const logs = vi.mocked(attendedWeeks).mock.calls.map(([history]) => history.length);
    expect(new Set(logs)).toEqual(new Set([seldom.history.length]));
  });

  it('hold three sessions and four by turns for a lifter who makes a half more than three', () => {
    // The last session made every other week.
    const by = weeksMade(9, (day, week) => day !== 4 || week % 2 === 0);
    expect(weekReadAt(from(taper, by.history, by.next))).toEqual({ made: 3.5, of: 4 });
    // This week's four, then four, three and four.
    expect(sessionsIn(from(taper, by.history, by.next))).toBe(15);
  });

  it('train no more sessions a week than the lifter means to, however many days are ticked', () => {
    const FIVE: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri'];
    const five = onDays(taper, FIVE);
    const three = { ...five, schedule: { ...five.schedule, weeklyFrequency: 3 } } as UserProfile;
    const { now } = plannedWeeks(taper, 1).days[0]!;
    expect(sessionsIn(from(five, [], now), 1)).toBe(10);
    expect(sessionsIn(from(three, [], now), 1)).toBe(6);
  });
});
