import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { createDefaultLocations } from '../../core/validation/location';
import { createDefaultProfile } from '../../core/validation/profile';
import { Providers, TEST_NOW, createTestStore } from '../../test/testStore';

vi.mock('../library/useCustomMedia', () => ({ useCustomMedia: () => null }));
vi.mock('../../core/time/clock', async (original) => ({
  ...(await original<typeof import('../../core/time/clock')>()),
  useNow: () => Date.parse('2026-09-02T12:01:00.000Z'),
  useMomentReached: () => false,
}));

/**
 * The swaps in force, on the Plan tab (docs/research/adaptive-learning.md, Your own changes): one the
 * app keeps because the lifter kept making it says so, beside one they said to keep.
 */
describe('a kept swap on the Plan tab', () => {
  it('says whether the lifter chose to keep it or keeps making it', async () => {
    const { store } = createTestStore();
    await store.hydrate();
    await store.completeOnboarding(
      createDefaultProfile(TEST_NOW),
      createDefaultLocations({ gymAccess: true }, TEST_NOW),
    );
    const db = await store.getDatabase();
    const until = '2026-10-01T12:00:00.000Z';
    await db.put('meta', {
      id: 'lasting-swaps',
      swaps: [
        { from: 'lateral-raise', to: 'cable-lateral-raise', setAt: TEST_NOW, until },
        {
          from: 'cable-triceps-pushdown',
          to: 'skull-crusher',
          setAt: TEST_NOW,
          until,
          learned: true,
        },
      ],
    });
    await store.hydrate();
    act(() => {
      window.location.hash = '#/plan';
    });
    render(
      <Providers store={store}>
        <App />
      </Providers>,
    );
    const rows = await screen.findAllByTestId('lasting-swap');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent(/: your swap until Thu, Oct 1/);
    expect(rows[1]).toHaveTextContent(/: the swap you keep making, for you until Thu, Oct 1/);
  });
});
