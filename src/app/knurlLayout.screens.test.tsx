import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followLook, type Look } from '../core/look/look';
import type { AppStore } from '../core/state/appStore';
import { doneKeys } from '../core/state/session';
import { createDefaultLocations } from '../core/validation/location';
import { createDefaultProfile, type UserProfile } from '../core/validation/profile';
import { currentPosition } from '../engine/workout/sequence';
import { allEntries } from '../engine/workout/types';
import { Providers, TEST_NOW, createTestStore } from '../test/testStore';
import { App } from './App';

vi.mock('../features/library/useCustomMedia', () => ({ useCustomMedia: () => null }));
vi.mock('../core/time/clock', async (original) => ({
  ...(await original<typeof import('../core/time/clock')>()),
  useNow: () => Date.parse('2026-09-02T12:01:00.000Z'),
  useMomentReached: () => false,
}));

/**
 * Where Knurl puts what both looks have (docs/reports/knurl-look.md): what comes first on a page or
 * a sheet, and what is docked at the bottom of the screen. bothLooks.screens.test.tsx holds that
 * nothing is missing from either.
 */

let store: AppStore;
let stopFollowing = () => {};
beforeEach(() => {
  document.body.innerHTML = '';
});
afterEach(() => stopFollowing());

async function open(route: string, look: Look, profile: Partial<UserProfile> = {}): Promise<void> {
  ({ store } = createTestStore());
  await store.hydrate();
  await store.completeOnboarding(
    { ...createDefaultProfile(TEST_NOW), bodyweight: 185, ...profile },
    createDefaultLocations({ gymAccess: true }, TEST_NOW),
  );
  store.updateLocalSettings({ look });
  stopFollowing = followLook(store);
  act(() => {
    window.location.hash = `#/${route}`;
  });
  const hydrate = vi.spyOn(store, 'hydrate');
  render(
    <Providers store={store}>
      <App />
    </Providers>,
  );
  await act(async () => {
    await hydrate.mock.results[0]?.value;
  });
}

const press = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element);
  });
};

/** The elements in the order the page has them. */
function inPageOrder(parts: Record<string, Element>): string[] {
  return Object.entries(parts)
    .sort(([, one], [, other]) =>
      one.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    )
    .map(([name]) => name);
}

/** Logs sets as prefilled until the one in front answers. */
async function logUntil(there: (entryId: string, setIndex: number) => boolean): Promise<void> {
  await act(async () => {
    for (;;) {
      const session = store.getSnapshot().session!;
      const keys = doneKeys(session.completed);
      const position = currentPosition(session.workout, (entry, index) =>
        keys.has(`${entry}:${index}`),
      );
      if (!position) throw new Error('the workout ran out');
      if (there(position.entryId, position.setIndex)) return;
      const entry = allEntries(session.workout.blocks).find((one) => one.id === position.entryId)!;
      const set = entry.sets.find((one) => one.index === position.setIndex)!;
      await store.logSet(entry.id, set.index, {
        weight: set.targetWeight,
        reps: set.targetReps[0],
        rir: set.targetRir,
      });
      store.skipRest();
    }
  });
}

describe('Today', () => {
  it('says what a new length changed under the length, in either look', async () => {
    for (const look of ['classic', 'knurl'] as const) {
      cleanup();
      await open('today', look);
      await screen.findByTestId('start-workout');
      await act(async () => {
        await store.setDurationChoice(30);
      });
      expect(
        inPageOrder({
          list: screen.getByRole('list', { name: 'Session list' }),
          change: screen.getByTestId('recalibration-summary'),
          length: screen.getByTestId('duration-select'),
        }),
        look,
      ).toEqual(['length', 'change', 'list']);
      stopFollowing();
    }
  });

  it('runs from the day to the profile in Knurl, with Start docked', async () => {
    await open('today', 'knurl');
    const start = await screen.findByTestId('start-workout');
    expect(
      inPageOrder({
        profile: screen.getByRole('heading', { name: 'What the conductor knows' }),
        list: screen.getByRole('list', { name: 'Session list' }),
        checkIn: screen.getByTestId('readiness-open'),
        place: screen.getByTestId('location-open'),
        length: screen.getByTestId('duration-select'),
        bar: document.querySelector('.dayBar')!,
      }),
    ).toEqual(['bar', 'length', 'place', 'checkIn', 'list', 'profile']);
    expect(start.closest('.dock')).not.toBeNull();
  });
});

describe("the exercise's sheet", () => {
  const partsOf = (sheet: HTMLElement) =>
    [...sheet.querySelectorAll<HTMLElement>('[data-sheet-part]')].map((part) => ({
      id: part.dataset.sheetPart,
      heads: within(part)
        .getAllByRole('heading')
        .map((heading) => heading.textContent),
    }));

  it('starts in a workout with what the lifter came to change, then swaps, how to, the sets', async () => {
    await open('today', 'knurl');
    await act(async () => store.startWorkout());
    await act(async () => {
      window.location.hash = '#/workout';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await press(screen.getByTestId('options-tab'));
    const parts = partsOf(await screen.findByRole('dialog'));
    expect(parts.map((part) => part.id)).toEqual(['session', 'swaps', 'how-to', 'sets']);
    expect(parts[0]!.heads).toContain('This session only');
    expect(parts[1]!.heads).toContain('Alternatives, best match first');
    // The bar on top has a way to each part, in their order.
    const ways = within(screen.getByRole('navigation', { name: 'Parts of this sheet' }));
    expect(ways.getAllByRole('button').map((way) => way.textContent)).toEqual([
      'This session',
      'Swaps',
      'How to',
      'Sets',
    ]);
  });

  it('has no bar in Classic, nor in the library, where there is one part to read', async () => {
    await open('today', 'classic');
    await press((await screen.findAllByTestId('workout-entry'))[0]!);
    expect(partsOf(await screen.findByRole('dialog'))).toEqual([]);
    stopFollowing();
    cleanup();
    await open('library', 'knurl');
    await press((await screen.findAllByTestId('library-row'))[0]!);
    const sheet = await screen.findByRole('dialog');
    expect(partsOf(sheet)).toEqual([]);
    expect(screen.queryByRole('navigation', { name: 'Parts of this sheet' })).toBeNull();
  });
});

describe('the set in front of you', () => {
  const dockOf = (part: HTMLElement) => part.closest<HTMLElement>('[data-docked]');
  const doneCount = () => store.getSnapshot().session!.completed.sets.length;

  it('is docked in Knurl with the exercise’s tools, under the sets so far', async () => {
    await open('workout', 'knurl');
    await act(async () => store.startWorkout());
    const logger = await screen.findByTestId('set-logger');
    expect(dockOf(logger)?.dataset.docked).toBe('true');
    expect(dockOf(screen.getByTestId('options-tab'))).toBe(dockOf(logger));
    await press(screen.getByTestId('skip-warmup'));
    const before = doneCount();
    await logUntil(() => doneCount() > before);
    expect(
      inPageOrder({
        logger: screen.getByTestId('set-logger'),
        undo: screen.getAllByTestId('undo-set')[0]!,
      }),
    ).toEqual(['undo', 'logger']);
  });

  it('stays in the page for a reserve check, which is too tall to dock', async () => {
    await open('workout', 'knurl', { reserveCheck: true });
    await act(async () => store.startWorkout());
    const check = store.reserveCheckSetFor()!;
    expect(check).not.toBeNull();
    await logUntil((entryId) => entryId === check.entryId);
    const loggerOf = () =>
      within(
        document.querySelector<HTMLElement>(
          `[data-testid="exercise-card"][data-entry-id="${check.entryId}"]`,
        )!,
      ).getByTestId('set-logger');
    expect(dockOf(loggerOf())?.dataset.docked).toBe('true');
    await logUntil((entryId, setIndex) => entryId === check.entryId && setIndex === check.setIndex);
    expect(within(loggerOf()).getByTestId('check-note')).toBeInTheDocument();
    expect(dockOf(loggerOf())?.dataset.docked).toBe('false');
  });

  it('has the dock to itself while a set of the pair’s other move is corrected', async () => {
    await open('workout', 'knurl');
    await act(async () => store.startWorkout());
    // The second move of a pair is up, with the first one's set logged beside it.
    const pairOf = (entryId: string) =>
      store
        .getSnapshot()
        .session!.workout.blocks.find(
          (block) => block.kind !== 'straight' && block.entries[1]?.id === entryId,
        );
    let second = '';
    await logUntil((entryId, setIndex) => {
      second = entryId;
      const session = store.getSnapshot().session!;
      const first = pairOf(entryId)?.entries[0];
      return (
        first !== undefined &&
        session.completed.sets.some((set) => set.entryId === first.id && set.setIndex === setIndex)
      );
    });
    const group = within(screen.getByTestId('superset-group'));
    expect(group.getAllByTestId('set-logger').map((one) => dockOf(one)?.dataset.docked)).toEqual([
      'true',
    ]);
    await press(group.getAllByRole('button', { name: /^Edit / })[0]!);
    const [first, other] = group.getAllByTestId('set-logger');
    expect(first).toHaveTextContent(/^A1 /);
    expect(dockOf(first!)?.dataset.docked).toBe('true');
    expect(dockOf(other!)?.dataset.docked).toBe('false');
    await press(within(first!).getByRole('button', { name: 'Cancel' }));
    expect(group.getAllByTestId('set-logger').map((one) => dockOf(one)?.dataset.docked)).toEqual([
      'true',
    ]);
    expect(second).not.toBe('');
  });

  it('is in the page in Classic, docked nowhere', async () => {
    await open('workout', 'classic');
    await act(async () => store.startWorkout());
    expect(dockOf(await screen.findByTestId('set-logger'))).toBeNull();
  });
});
