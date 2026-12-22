import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { createDefaultLocations } from '../../core/validation/location';
import { createDefaultProfile } from '../../core/validation/profile';
import * as weekly from '../../engine/planning/weeklyPlan';
import { record } from '../../test/records';
import { Providers, TEST_NOW, createTestStore } from '../../test/testStore';

vi.mock('../library/useCustomMedia', () => ({ useCustomMedia: () => null }));
vi.mock('../../core/time/clock', async (original) => ({
  ...(await original<typeof import('../../core/time/clock')>()),
  useNow: () => Date.parse(TEST_NOW) + 60_000,
  useMomentReached: () => false,
}));
vi.mock('../../engine/planning/weeklyPlan', async (original) => {
  const actual = await original<typeof import('../../engine/planning/weeklyPlan')>();
  return { ...actual, planWeek: vi.fn(actual.planWeek) };
});

/**
 * The review of the planning-limits round: the week ahead, on the Plan tab and for the coach, plans
 * today with the sets its week's need asks of it, as today's plan has them. Left out, the days after
 * were read from a workout with fewer sets, and Plan showed a session that never came. TEST_NOW is a
 * Wednesday. Synthetic data only.
 */
describe('the week ahead plans today with its week’s sets', () => {
  it('on the Plan tab and on Today', async () => {
    const { store } = createTestStore({ now: () => TEST_NOW, minOverlayMs: 0 });
    await store.hydrate();
    const profile = createDefaultProfile(TEST_NOW);
    await store.completeOnboarding(
      {
        ...profile,
        bodyweight: 185,
        schedule: { ...profile.schedule, availableDays: ['mon', 'wed', 'fri'], weeklyFrequency: 3 },
      },
      createDefaultLocations({ gymAccess: true }, TEST_NOW),
    );
    // Trained last week, with most of the week still to come: today owes its muscles sets.
    const db = await store.getDatabase();
    for (const id of ['barbell-bench-press', 'back-squat', 'barbell-row']) {
      await db.put('workouts', { ...record(9, id, [[8, 100, 2]]), id });
    }
    await store.hydrate();
    const carry = store.getSnapshot().session!.constraints.carry;
    expect(Object.keys(carry ?? {}).length).toBeGreaterThan(0);

    const planWeek = vi.mocked(weekly.planWeek);
    const readsTheNeed = () => {
      expect(planWeek.mock.calls.length).toBeGreaterThan(0);
      for (const call of planWeek.mock.calls) expect(call[6]?.carry).toEqual(carry);
    };
    planWeek.mockClear();
    act(() => {
      window.location.hash = '#/plan';
    });
    const plan = render(
      <Providers store={store}>
        <App />
      </Providers>,
    );
    await screen.findByTestId('week-plan');
    readsTheNeed();
    plan.unmount();

    planWeek.mockClear();
    act(() => {
      window.location.hash = '#/';
    });
    render(
      <Providers store={store}>
        <App />
      </Providers>,
    );
    await waitFor(() => expect(planWeek).toHaveBeenCalled());
    readsTheNeed();
  });
});
