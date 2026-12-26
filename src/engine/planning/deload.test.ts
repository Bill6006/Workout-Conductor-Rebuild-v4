import { describe, expect, it } from 'vitest';
import { createDefaultProfile } from '../../core/validation/profile';
import { RECORD_NOW, record } from '../../test/records';
import { interpretFatigue } from '../recovery/fatigue';
import {
  deloadInWeek,
  formatWindow,
  inDeloadWindow,
  nextWindow,
  recommendDeload,
  windowIsPast,
} from './deload';

const profile = createDefaultProfile(RECORD_NOW);

/**
 * Eight sessions in a fortnight with maxes slipping, sets at failure, and the two newest rated too
 * hard (Maintenance 33: the sessions in a week and the days in a row no longer score).
 */
function heavyFortnight() {
  const sessions = [];
  for (let i = 0; i < 8; i += 1) {
    const daysAgo = 1 + i * 1.5;
    const weight = i < 2 ? 175 : 185;
    sessions.push(
      record(
        daysAgo,
        'barbell-bench-press',
        [
          [5, weight, 0],
          [4, weight, 0],
          [4, weight, 0],
        ],
        [4, 6],
        2,
        i < 2 ? { rating: { effort: 'too-hard', pain: false, energyAfter: 2, note: '' } } : {},
      ),
    );
  }
  return sessions;
}

describe('the deload advice says a fall as the fatigue reads it (Maintenance 33)', () => {
  it('against what the sets asked, where they were read so', () => {
    const fatigue = {
      ...interpretFatigue([], RECORD_NOW),
      performanceDrift: -8,
      performanceAgainstAsked: true,
    };
    expect(recommendDeload([], fatigue, profile, RECORD_NOW).reasons).toContain(
      'Lifts fell 8% against what their sets asked over the last two sessions.',
    );
    const untargeted = { ...fatigue, performanceAgainstAsked: false };
    expect(recommendDeload([], untargeted, profile, RECORD_NOW).reasons).toContain(
      'Estimated maxes fell 8% over the last two sessions.',
    );
  });
});

describe('deload week', () => {
  it('is recommended after a dense fortnight with signs of not keeping up', () => {
    const history = heavyFortnight();
    const fatigue = interpretFatigue(history, RECORD_NOW);
    expect(fatigue.performanceDrift).not.toBeNull();
    const advice = recommendDeload(history, fatigue, profile, RECORD_NOW);
    expect(advice.recommended).toBe(true);
    expect(advice.window).not.toBeNull();
    expect(advice.reasons[0]).toMatch(/sessions in the last 14 days/);
    expect(advice.reasons.some((r) => /maxes fell|closer to failure/.test(r))).toBe(true);
  });

  it('is not recommended when training is light or the body is keeping up', () => {
    const light = [record(2, 'barbell-bench-press', [[5, 185, 2]])];
    expect(
      recommendDeload(light, interpretFatigue(light, RECORD_NOW), profile, RECORD_NOW),
    ).toMatchObject({
      recommended: false,
      window: null,
    });
    const fine = Array.from({ length: 8 }, (_, i) =>
      record(1 + i * 1.5, 'barbell-bench-press', [[5, 185, 2]]),
    );
    expect(
      recommendDeload(fine, interpretFatigue(fine, RECORD_NOW), profile, RECORD_NOW).recommended,
    ).toBe(false);
  });

  it('starts on the next available training day and runs seven days', () => {
    const local = (day: number, hour = 0) => new Date(2026, 8, day, hour).toISOString();
    const window = nextWindow(
      { ...profile, schedule: { ...profile.schedule, availableDays: ['mon', 'wed', 'fri'] } },
      [],
      local(10, 15),
      null,
    );
    // Thursday Sep 10 2026: the next available day is Friday, from midnight on the device.
    expect(window.startsAt).toBe(local(11));
    expect(window.endsAt).toBe(local(18));
    expect(inDeloadWindow(window, local(11, 8))).toBe(true);
    expect(inDeloadWindow(window, local(18))).toBe(false);
    expect(windowIsPast(window, local(19))).toBe(true);
    expect(formatWindow(window)).toBe('Fri, Sep 11 to Thu, Sep 17');
  });

  it('holds a day of the week ahead where it starts within it and has not ended (Maintenance 38)', () => {
    const local = (day: number, hour = 0) => new Date(2026, 8, day, hour).toISOString();
    const week = (from: number) => ({ startsAt: local(from), endsAt: local(from + 7) });
    // Thursday Sep 10 at noon: the week ahead is Thursday to Wednesday.
    const now = local(10, 12);
    expect(deloadInWeek(week(10), now)).toBe(true);
    expect(deloadInWeek(week(16), now)).toBe(true);
    expect(deloadInWeek(week(17), now)).toBe(false);
    expect(deloadInWeek(week(3), now)).toBe(false);
    expect(deloadInWeek(week(4), now)).toBe(true);
    expect(deloadInWeek(null, now)).toBe(false);
  });

  it("reads the device's day, late in the evening too (Maintenance 28, item 1)", () => {
    // Thursday 23:30 on the device, which is Friday in UTC west of it: the next day is Friday.
    const late = new Date(2026, 8, 10, 23, 30).toISOString();
    const window = nextWindow(
      { ...profile, schedule: { ...profile.schedule, availableDays: ['mon', 'wed', 'fri'] } },
      [],
      late,
      null,
    );
    expect(window.startsAt).toBe(new Date(2026, 8, 11).toISOString());
    // A window kept from before, at midnight UTC, names the same calendar days.
    expect(
      formatWindow({ startsAt: '2026-09-11T00:00:00.000Z', endsAt: '2026-09-18T00:00:00.000Z' }),
    ).toBe('Fri, Sep 11 to Thu, Sep 17');
  });
});
