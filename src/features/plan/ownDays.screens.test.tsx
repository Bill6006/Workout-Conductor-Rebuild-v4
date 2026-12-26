import { act, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { createDefaultLocations } from '../../core/validation/location';
import { createDefaultProfile } from '../../core/validation/profile';
import { record } from '../../test/records';
import { Providers, TEST_NOW, createTestStore } from '../../test/testStore';

vi.mock('../library/useCustomMedia', () => ({ useCustomMedia: () => null }));
vi.mock('../../core/time/clock', async (original) => ({
  ...(await original<typeof import('../../core/time/clock')>()),
  useNow: () => Date.parse('2026-09-02T12:01:00.000Z'),
  useMomentReached: () => false,
}));

/**
 * The Plan tab of a lifter who trains Wednesday in Tuesday's place, on a Wednesday
 * (docs/research/adaptive-learning.md, Attendance). Every workout here is made up.
 */
async function planTab(trained: boolean) {
  const { store } = createTestStore();
  await store.hydrate();
  await store.completeOnboarding(
    { ...createDefaultProfile(TEST_NOW), bodyweight: 185 },
    createDefaultLocations({ gymAccess: true }, TEST_NOW),
  );
  const db = await store.getDatabase();
  const weeks = trained ? [1, 2, 3, 4, 5] : [];
  for (const days of [2, ...weeks.flatMap((ago) => [2, 0, -1, -2].map((day) => 7 * ago + day))]) {
    const when = new Date(Date.parse(TEST_NOW) - days * 86_400_000).toISOString();
    await db.put('workouts', {
      ...record(0, 'barbell-bench-press', [[8, 135, 2]], [6, 10], 2),
      id: `w-${days}`,
      startedAt: when,
      completedAt: when,
    });
  }
  await store.hydrate();
  act(() => {
    window.location.hash = '#/plan';
  });
  const view = render(
    <Providers store={store}>
      <App />
    </Providers>,
  );
  const week = await screen.findByTestId('week-plan');
  const title = store.getSnapshot().session!.workout.title;
  return { ...view, week, title };
}

it('lists today, and says the day the lifter trains stands in for the one they ticked', async () => {
  const { week, title, unmount } = await planTab(true);
  expect(within(week).getByText(/Today/)).toBeInTheDocument();
  expect(week).toHaveTextContent(title);
  expect(screen.getByTestId('plan-moved-days')).toHaveTextContent(
    /^Planned on Wed in place of Tue, as you train most weeks\.$/,
  );
  unmount();
  // With nothing learned, the days are those ticked, and nothing is said.
  const plain = await planTab(false);
  expect(within(plain.week).queryByText(/Today/)).toBeNull();
  expect(screen.queryByTestId('plan-moved-days')).toBeNull();
}, 60_000);
