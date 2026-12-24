import { act, configure, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { createDefaultLocations } from '../core/validation/location';
import { createDefaultProfile } from '../core/validation/profile';
import { Providers, TEST_NOW, createTestStore } from '../test/testStore';
import { App } from './App';
import type { AppStore } from '../core/state/appStore';

function renderApp(store: AppStore) {
  return render(
    <Providers store={store}>
      <App />
    </Providers>,
  );
}

// The whole app, its saves and its plans among them: a busy machine takes more than the usual second.
configure({ asyncUtilTimeout: 5_000 });

function setHash(hash: string) {
  act(() => {
    window.location.hash = hash;
    window.dispatchEvent(new Event('hashchange'));
  });
}

async function seededStore() {
  const handle = createTestStore();
  await handle.store.hydrate();
  await handle.store.completeOnboarding(
    createDefaultProfile(TEST_NOW),
    createDefaultLocations({ gymAccess: true }, TEST_NOW),
  );
  return handle;
}

describe('App', () => {
  it('shows the shell brand while loading and after, with the build kept out of it', async () => {
    const { store } = createTestStore();
    renderApp(store);
    expect(screen.getByText('Workout Conductor')).toBeInTheDocument();
    // Maintenance 25: the build and the phase live under Settings, About, not in every header.
    expect(screen.queryByTestId('phase-chip')).not.toBeInTheDocument();
    expect(screen.queryByTestId('build-marker')).not.toBeInTheDocument();
    await screen.findByRole('heading', { level: 1, name: 'What are you training for?' });
  });

  it('shows the phase and the build under Settings, About', async () => {
    const { store } = await seededStore();
    const user = userEvent.setup();
    window.location.hash = '#/settings';
    renderApp(store);
    await screen.findByRole('heading', { level: 1, name: 'Settings' });
    const about = screen.getByTestId('row-about');
    expect(about).toHaveTextContent(/Phase 8 · awaiting Android review · build \S+/);
    await user.click(about);
    expect(screen.getByTestId('build-marker')).toHaveTextContent(/^Build \S+ · .+ · Phase 8$/);
  });

  it('brings a Settings row a link names into view after the move to the top (Maintenance 25)', async () => {
    const { store } = await seededStore();
    const calls: string[] = [];
    const scrollTo = window.scrollTo;
    window.scrollTo = (() => calls.push('top')) as typeof window.scrollTo;
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value(this: Element) {
        calls.push(this.querySelector('[data-testid^="row-"]')?.getAttribute('data-testid') ?? '');
      },
    });
    try {
      window.location.hash = '#/plan';
      renderApp(store);
      await screen.findByRole('heading', { level: 1, name: 'Plan' });
      calls.length = 0;
      // "Change days ›" on Plan, as the lifter taps it.
      setHash('#/settings/schedule');
      await screen.findByRole('heading', { level: 1, name: 'Settings' });
      // The page goes to the top for the new tab first, and the row the link names comes into
      // view last, where it stays.
      await waitFor(() => expect(calls.at(-1)).toBe('row-schedule'));
      expect(calls).toContain('top');
      expect(calls.indexOf('top')).toBeLessThan(calls.lastIndexOf('row-schedule'));
    } finally {
      window.scrollTo = scrollTo;
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    }
  });

  it('starts with onboarding on first run and hides the tab bar', async () => {
    const { store } = createTestStore();
    renderApp(store);
    await screen.findByRole('heading', { level: 1, name: 'What are you training for?' });
    expect(screen.queryByRole('navigation', { name: 'Primary' })).not.toBeInTheDocument();
    const primary = screen.getByRole('radiogroup', { name: 'Primary goal' });
    expect(within(primary).getByRole('radio', { name: /Build muscle/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  });

  it('skipping with defaults saves a verified profile and shows the demo workout', async () => {
    const { store } = createTestStore();
    const user = userEvent.setup();
    renderApp(store);
    await user.click(await screen.findByRole('button', { name: 'Use defaults and skip setup' }));

    await screen.findByRole('heading', { level: 1, name: 'Today' });
    expect(screen.getByRole('heading', { level: 2, name: 'Push + arms' })).toBeInTheDocument();
    expect(screen.getByTestId('duration-select')).toHaveValue('default');
    // The dropdown says the Default's minutes; a line under it would only say them again
    // (Maintenance 29, item 10).
    expect(screen.getByRole('option', { name: /^Default: \d+ min$/ })).toBeInTheDocument();
    expect(screen.queryByTestId('workout-estimate')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('workout-entry').length).toBeGreaterThanOrEqual(5);
    expect(screen.getByRole('button', { name: 'Start Workout' })).toBeEnabled();
    expect(store.getSnapshot().profile?.goals.primary).toBe('build-muscle');
    expect(store.getSnapshot().lastReceipt?.store).toBe('profile');
    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument();
  });

  it('walks through every onboarding step and finishes', async () => {
    const { store } = createTestStore();
    const user = userEvent.setup();
    renderApp(store);
    await screen.findByRole('heading', { level: 1, name: 'What are you training for?' });

    const primary = screen.getByRole('radiogroup', { name: 'Primary goal' });
    await user.click(within(primary).getByRole('radio', { name: /Strength progress/ }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByRole('heading', { level: 1, name: 'How often, and how long?' });
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByRole('heading', { level: 1, name: 'Where do you train?' });
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByRole('heading', { level: 1, name: 'Exercises you love or avoid' });
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByRole('heading', { level: 1, name: 'Anything to work around?' });
    await user.click(screen.getByRole('switch', { name: /Avoid barbell squats/ }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByRole('heading', { level: 1, name: 'Style and techniques' });
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByRole('heading', { level: 1, name: 'Units and bodyweight' });
    await user.click(screen.getByRole('radio', { name: /Kilograms/ }));
    await user.click(screen.getByRole('button', { name: 'Finish setup' }));

    await screen.findByRole('heading', { level: 1, name: 'Today' });
    const profile = store.getSnapshot().profile;
    expect(profile?.goals.primary).toBe('strength');
    expect(profile?.limitations.avoidBarbellSquats).toBe(true);
    expect(profile?.units).toBe('kg');
    expect(screen.getByRole('heading', { level: 2, name: 'Full body' })).toBeInTheDocument();
    expect(screen.queryByText('Back Squat')).not.toBeInTheDocument();
  });

  it('blocks a step whose answers conflict', async () => {
    const { store } = createTestStore();
    const user = userEvent.setup();
    renderApp(store);
    await user.click(await screen.findByRole('button', { name: 'Next' }));
    await screen.findByRole('heading', { level: 1, name: 'How often, and how long?' });
    await user.click(screen.getByRole('radio', { name: '6' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You chose 6 sessions but only 4 available days.',
    );
  });

  it('navigates between the five tabs once a profile exists', async () => {
    const { store } = await seededStore();
    renderApp(store);
    await screen.findByRole('heading', { level: 1, name: 'Today' });
    const nav = screen.getByRole('navigation', { name: 'Primary' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Today', 'Workout', 'Progress', 'Plan', 'Settings']);
    setHash('#/plan');
    expect(await screen.findByRole('heading', { level: 1, name: 'Plan' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Saved locations' })).toHaveTextContent('Home');
    setHash('#/settings');
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
    setHash('#/nowhere');
    expect(await screen.findByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument();
  });

  it('autosaves a settings change with verification', async () => {
    const { store } = await seededStore();
    const user = userEvent.setup();
    window.location.hash = '#/settings';
    renderApp(store);
    await screen.findByRole('heading', { level: 1, name: 'Settings' });
    await user.click(screen.getByTestId('row-programming'));
    await user.click(screen.getByRole('switch', { name: /Allow drop sets/ }));
    await waitFor(() => expect(store.getSnapshot().profile?.techniques.dropSets).toBe(false), {
      timeout: 3000,
    });
    await waitFor(() =>
      expect(screen.getByTestId('settings-save-status')).toHaveTextContent('Saved and verified'),
    );
  });

  it('lets the user switch the current location from Plan', async () => {
    const { store } = await seededStore();
    const user = userEvent.setup();
    window.location.hash = '#/plan';
    renderApp(store);
    await screen.findByRole('heading', { level: 1, name: 'Plan' });
    await user.click(screen.getByRole('button', { name: 'Use' }));
    await waitFor(() => expect(store.getSnapshot().profile?.currentLocationId).toBe('home'));
  });
  it('rebuilds the session immediately when the workout length changes', async () => {
    const { store } = await seededStore();
    const user = userEvent.setup();
    renderApp(store);
    await screen.findByRole('heading', { level: 1, name: 'Today' });
    const before = screen.getAllByTestId('workout-entry').length;
    await user.selectOptions(screen.getByTestId('duration-select'), '15');
    await waitFor(() =>
      expect(screen.getByTestId('workout-estimate')).toHaveTextContent('Fitted to 15 min'),
    );
    expect(screen.getAllByTestId('workout-entry').length).toBeLessThan(before);
    expect(store.getSnapshot().session?.duration).toBe(15);
    await user.selectOptions(screen.getByTestId('duration-select'), 'default');
    await waitFor(() => expect(screen.getAllByTestId('workout-entry').length).toBe(before));
  });
});

describe('App recalibration', () => {
  it('recalibrates from the duration dropdown with an overlay and a change summary', async () => {
    const handle = createTestStore({ minOverlayMs: 300 });
    await handle.store.hydrate();
    await handle.store.completeOnboarding(
      createDefaultProfile(TEST_NOW),
      createDefaultLocations({ gymAccess: true }, TEST_NOW),
    );
    const user = userEvent.setup();
    renderApp(handle.store);
    await screen.findByRole('heading', { level: 1, name: 'Today' });
    const before = screen.getAllByTestId('workout-entry').length;

    await user.selectOptions(screen.getByTestId('duration-select'), '15');
    expect(await screen.findByTestId('calibration-overlay')).toHaveTextContent(
      'Fitting the session to 15 minutes',
    );
    await waitFor(() =>
      expect(screen.queryByTestId('calibration-overlay')).not.toBeInTheDocument(),
    );
    expect(screen.getByTestId('recalibration-summary')).toHaveTextContent(
      /Recalibrated to 15 min: .*removed/,
    );
    expect(screen.getAllByTestId('workout-entry').length).toBeLessThan(before);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByTestId('duration-select')).toHaveValue('default');
    expect(screen.getAllByTestId('workout-entry').length).toBe(before);
    expect(screen.getByTestId('recalibration-summary')).toHaveTextContent(
      'Restored the previous workout.',
    );
  });

  it('keeps the previous workout and explains when the engine fails', async () => {
    const handle = createTestStore({
      minOverlayMs: 0,
      recalibrate: () => {
        throw new Error('Simulated engine failure');
      },
    });
    await handle.store.hydrate();
    await handle.store.completeOnboarding(
      createDefaultProfile(TEST_NOW),
      createDefaultLocations({ gymAccess: true }, TEST_NOW),
    );
    const user = userEvent.setup();
    renderApp(handle.store);
    await screen.findByRole('heading', { level: 1, name: 'Today' });
    const before = screen.getAllByTestId('workout-entry').length;

    await user.selectOptions(screen.getByTestId('duration-select'), '30');
    const overlay = await screen.findByRole('dialog', { name: 'Recalibration failed' });
    expect(overlay).toHaveTextContent('Your previous workout is unchanged');
    expect(overlay).toHaveTextContent('Simulated engine failure');
    await user.click(screen.getByRole('button', { name: 'Keep previous workout' }));
    expect(screen.queryByTestId('calibration-overlay')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('workout-entry').length).toBe(before);
    expect(screen.getByTestId('duration-select')).toHaveValue('default');
  });
});
