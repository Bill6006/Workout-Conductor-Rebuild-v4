import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { AppState } from '../../core/state/appStore';
import { createDefaultLocations } from '../../core/validation/location';
import { conductCoach, gatherSignals } from '../../engine/coach/coachConductor';
import { emptyCompleted, emptyConstraints } from '../../engine/recalibration/recalibrate';
import { GYM, lifter, onDays, plannedWeeks } from '../../test/physiqueWeeks';
import { record } from '../../test/records';
import { TEST_NOW, createTestStore } from '../../test/testStore';
import { coachContextOf } from './useCoach';

vi.mock('../../engine/coach/coachConductor', async (original) => ({
  ...(await original<typeof import('../../engine/coach/coachConductor')>()),
  conductCoach: vi.fn(() => null),
}));

/**
 * The coach on a workout under way past midnight (docs/research/week-reading-and-leg-weeks.md): the
 * week is read by the day it was begun. Read by the clock's, the week let a session of its first day
 * go at midnight, and the card offered sets for that session's muscles. Synthetic data only.
 */

describe('the coach’s week over midnight', () => {
  let state: AppState;
  beforeAll(async () => {
    const { store } = createTestStore();
    await store.hydrate();
    await store.completeOnboarding(lifter(), createDefaultLocations({ gymAccess: true }, TEST_NOW));
    state = store.getSnapshot();
  });
  /** What the coach reads some minutes past a time, with this session on the screen. */
  const readAt = (
    parts: Partial<AppState>,
    session: Partial<NonNullable<AppState['session']>>,
    from: string,
    minutes: number,
  ) => {
    vi.mocked(conductCoach).mockClear();
    coachContextOf(
      { ...state, ...parts, session: { ...state.session!, ...session }, lastExportAt: from },
      Date.parse(from) + minutes * 60_000,
    );
    return vi.mocked(conductCoach).mock.calls[0]![0];
  };

  it('says of it what it said before', () => {
    // Weeks of workouts begun at half past eleven at night, read twenty minutes in and forty.
    let offers = 0;
    for (const typicalDurationMinutes of [45, 60] as const) {
      const base = lifter({ goals: { primary: 'strength', secondary: 'none' } });
      const profile = onDays({ ...base, schedule: { ...base.schedule, typicalDurationMinutes } }, [
        'mon',
        'wed',
        'fri',
      ]);
      const nights = plannedWeeks(profile, 5, [], 0, GYM, () => 23 * 60 + 30).days.slice(-10);
      for (const { now: begun, before: history, workout, week, day } of nights) {
        const said = (minutes: number) =>
          gatherSignals(
            readAt(
              { profile, history },
              {
                workout,
                status: 'active',
                createdAt: begun,
                completed: { ...emptyCompleted(), startedAt: begun },
                constraints: emptyConstraints(),
              },
              begun,
              minutes,
            ),
          )
            .filter(({ source }) => /coverage|drop-set/.test(source))
            .map(({ headline, why, action }) => ({ headline, why, label: action?.label }));
        offers += said(20).length;
        const where = `${typicalDurationMinutes} min, week ${week}, day ${day}`;
        expect(said(40), where).toEqual(said(20));
      }
    }
    expect(offers).toBeGreaterThan(0);
  }, 60_000);

  it('is the week of the day the workout was begun while it is under way, else today’s', () => {
    const completed = { ...emptyCompleted(), startedAt: TEST_NOW };
    const DAY = 24 * 60;
    const later = (days: number) =>
      new Date(Date.parse(TEST_NOW) + days * DAY * 60_000).toISOString();
    for (const [status, day] of [
      ['active', TEST_NOW],
      ['paused', TEST_NOW],
      ['completed', later(1)],
    ] as const) {
      expect(readAt({}, { status, completed }, TEST_NOW, DAY).day, status).toBe(day);
    }
    expect(readAt({}, { completed: emptyCompleted() }, TEST_NOW, DAY).day).toBe(later(1));
    // Left for days, its card's "this week" is the week it is read in.
    const paused = { status: 'paused', completed } as const;
    expect(readAt({}, paused, TEST_NOW, 2 * DAY).day).toBe(later(2));
    // Another workout was trained this day, on another device.
    const since = [{ ...record(0, 'back-squat', [[5, 225, 2]]), startedAt: later(1) }];
    expect(readAt({ history: since }, paused, TEST_NOW, DAY).day).toBe(later(1));
  });
});
