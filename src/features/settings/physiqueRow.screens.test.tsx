import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { createDefaultLocations } from '../../core/validation/location';
import { createDefaultProfile, type UserProfile } from '../../core/validation/profile';
import { Providers, TEST_NOW, createTestStore } from '../../test/testStore';

vi.mock('../library/useCustomMedia', () => ({ useCustomMedia: () => null }));

/** How often the plan's own sets were asked for (`usePlannedSets`); what they are is worked out. */
const run = vi.hoisted(() => ({ asked: 0 }));
vi.mock('../../engine/planning/weeksAhead', async (original) => {
  const own = await original<typeof import('../../engine/planning/weeksAhead')>();
  const setsAhead: typeof own.setsAhead = (...args) => {
    run.asked += 1;
    return own.setsAhead(...args);
  };
  return { ...own, setsAhead };
});

/**
 * The Physique goal row in Settings (docs/research/physique-goal.md): it sits with the goals, says
 * the physique chosen, saves a choice as every row of Your training does, and today's plan is made
 * again from it. Synthetic data only.
 */

async function settings(hash = '#/settings', physique?: UserProfile['physique']) {
  const { store } = createTestStore();
  await store.hydrate();
  await store.completeOnboarding(
    {
      ...createDefaultProfile(TEST_NOW),
      goals: { primary: 'build-muscle', secondary: 'none' },
      physique,
    },
    createDefaultLocations({ gymAccess: true }, TEST_NOW),
  );
  act(() => {
    window.location.hash = hash;
  });
  render(
    <Providers store={store}>
      <App />
    </Providers>,
  );
  return store;
}

describe('Settings’ Physique goal row', () => {
  it('sits right after Goals in Your training, and says Balanced on a profile with none', async () => {
    await settings();
    const training = await screen.findByTestId('settings-training');
    const rows = within(training)
      .getAllByRole('button')
      .map((button) => button.dataset.testid)
      .filter((id): id is string => id !== undefined && id.startsWith('row-'));
    expect(rows.slice(0, 3)).toEqual(['row-goals', 'row-physique', 'row-push']);
    const row = within(training).getByTestId('row-physique');
    expect(within(row).getByText('Physique goal')).toBeInTheDocument();
    expect(within(row).getByText('Balanced muscular')).toBeInTheDocument();
    expect(row).toHaveAttribute('aria-expanded', 'false');
  });

  it('saves the physique chosen, names it on the row, and makes today’s plan again', async () => {
    const store = await settings();
    const user = userEvent.setup();
    const before = store.getSnapshot().session!.workout.recalibration.version;
    await user.click(await screen.findByTestId('row-physique'));
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Physique goal' })).getByRole('radio', {
        name: /^V-taper/,
      }),
    );
    // The row says it at once, and the save lands by itself.
    expect(
      within(screen.getByTestId('row-physique')).getByText('V-taper / athletic'),
    ).toBeVisible();
    await waitFor(
      () => expect(store.getSnapshot().profile?.physique).toEqual({ goal: 'v-taper' }),
      {
        timeout: 4000,
      },
    );
    await waitFor(
      () =>
        expect(store.getSnapshot().session!.workout.recalibration.version).toBeGreaterThan(before),
      { timeout: 4000 },
    );
    expect(await screen.findByTestId('physique-today')).toBeVisible();
    const session = store.getSnapshot().session!;
    expect(session.lastSummary?.headline).toMatch(/^Physique goal saved\. /);
    expect(
      session.workout.musclePriorities.find((priority) => priority.muscle === 'lats')!.weeklyTarget,
    ).toBe(13);
    // The week's sets for each muscle: without the physique, in the lifter's own plan, and its target.
    const lats = within(screen.getByTestId('physique-targets')).getByRole('row', { name: /^Lats/ });
    expect(within(lats).getAllByRole('cell')[2]).toHaveTextContent(/^13$/);
    await waitFor(
      () => {
        for (const cell of within(lats).getAllByRole('cell')) {
          expect(cell).toHaveTextContent(/^\d+(\.\d)?$/);
        }
      },
      { timeout: 15_000 },
    );
    expect(screen.getByTestId('physique-keeps')).toHaveTextContent(
      'It never overrides how you recover or progress.',
    );
  });

  it('says nothing of today for another goal until the choice is saved', async () => {
    const store = await settings('#/settings', { goal: 'v-taper' });
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('row-physique'));
    expect(await screen.findByTestId('physique-today')).toBeVisible();
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Physique goal' })).getByRole('radio', {
        name: /^Bigger lower body/,
      }),
    );
    // The plan is still the one made for the V-taper.
    expect(store.getSnapshot().profile?.physique).toEqual({ goal: 'v-taper' });
    expect(screen.queryByTestId('physique-today')).not.toBeInTheDocument();
    expect(await screen.findByTestId('physique-today', {}, { timeout: 4_000 })).toBeVisible();
    expect(store.getSnapshot().profile?.physique).toEqual({ goal: 'lower-body' });
  });

  it('works the plan’s own sets out while it is open, and not once it is closed', async () => {
    run.asked = 0;
    await settings('#/settings', { goal: 'custom', emphasis: ['calves'] });
    const user = userEvent.setup();
    const row = await screen.findByTestId('row-physique');
    await user.click(row);
    await user.click(row);
    expect(row).toHaveAttribute('aria-expanded', 'false');
    // Past the moment an open row waits before it starts.
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 1_000))));
    expect(run.asked).toBe(0);
    await user.click(row);
    await waitFor(() => expect(run.asked).toBeGreaterThan(0), { timeout: 4_000 });
  });

  it('opens from its own link', async () => {
    await settings('#/settings/physique');
    const row = await screen.findByTestId('row-physique');
    expect(row).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('radiogroup', { name: 'Physique goal' })).toBeVisible();
  });

  it('names Custom’s muscles on the row as they are picked', async () => {
    const store = await settings();
    const user = userEvent.setup();
    await user.click(await screen.findByTestId('row-physique'));
    await user.click(
      within(screen.getByRole('radiogroup', { name: 'Physique goal' })).getByRole('radio', {
        name: /^Custom emphasis/,
      }),
    );
    const row = screen.getByTestId('row-physique');
    expect(within(row).getByText('Custom: no muscles picked yet')).toBeVisible();
    const muscles = screen.getByRole('group', { name: 'Muscles to emphasise' });
    await user.click(within(muscles).getByRole('button', { name: 'Glutes' }));
    await user.click(within(muscles).getByRole('button', { name: 'Side delts' }));
    expect(within(row).getByText('Custom: side delts and glutes')).toBeVisible();
    await waitFor(
      () =>
        expect(store.getSnapshot().profile?.physique).toEqual({
          goal: 'custom',
          emphasis: ['side-delts', 'glutes'],
        }),
      { timeout: 4000 },
    );
  });
});
