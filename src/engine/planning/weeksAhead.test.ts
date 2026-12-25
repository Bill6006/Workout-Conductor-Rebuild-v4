import { describe, expect, it } from 'vitest';
import { MUSCLE_IDS, type MuscleId } from '../../catalog/muscles/muscles';
import type { UserProfile, Weekday } from '../../core/validation/profile';
import {
  GYM,
  averageSets,
  lifter,
  onDays,
  plannedWeeks,
  withPhysiqueGoal,
} from '../../test/physiqueWeeks';
import { WEEKS_READ, setsAhead, type WeeksAheadInput, type WeeklySets } from './weeksAhead';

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

  it('train no more sessions a week than the lifter means to, however many days are ticked', () => {
    const FIVE: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri'];
    const five = onDays(taper, FIVE);
    const three = { ...five, schedule: { ...five.schedule, weeklyFrequency: 3 } } as UserProfile;
    const { now } = plannedWeeks(taper, 1).days[0]!;
    expect(sessionsIn(from(five, [], now), 1)).toBe(10);
    expect(sessionsIn(from(three, [], now), 1)).toBe(6);
  });
});
