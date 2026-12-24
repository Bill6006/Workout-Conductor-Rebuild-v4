import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followLook, type Look } from '../core/look/look';
import { lookBefore } from '../core/look/strayPress';
import type { AppStore } from '../core/state/appStore';
import { doneKeys } from '../core/state/session';
import { createDefaultLocations } from '../core/validation/location';
import { createDefaultProfile, type UserProfile } from '../core/validation/profile';
import { currentPosition } from '../engine/workout/sequence';
import { allEntries } from '../engine/workout/types';
import { Providers, TEST_NOW, createTestStore } from '../test/testStore';
import { App } from './App';

vi.mock('../features/library/useCustomMedia', () => ({ useCustomMedia: () => null }));
vi.mock('../core/look/strayPress', async (original) => {
  const own = await original<typeof import('../core/look/strayPress')>();
  return { ...own, lookBefore: vi.fn(own.lookBefore) };
});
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

describe('A double tap', () => {
  /** src/core/look/strayPress.test.tsx has the rule itself. */
  it('on Start logs no set in Knurl, and does what it always did in Classic', async () => {
    const shown = (id: string) => screen.queryByTestId(id);
    // Log comes up where Start was.
    const there = () => shown('start-workout') ?? shown('log-set') ?? document.body;
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: there });
    try {
      for (const look of ['classic', 'knurl'] as const) {
        cleanup();
        await open('today', look);
        await screen.findByTestId('start-workout');
        const tap = () => act(async () => void fireEvent.click(there(), { detail: 1 }));
        await tap();
        expect(there()).toBe(shown('log-set'));
        await tap();
        const logged = store.getSnapshot().session!.completed.sets.length;
        expect(logged, look).toBe(look === 'knurl' ? 0 : 1);
      }
    } finally {
      Reflect.deleteProperty(document, 'elementFromPoint');
    }
  });
});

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
    // ... and so it does while the check, once logged, is corrected.
    await act(async () => {
      await store.logSet(check.entryId, check.setIndex, {
        weight: 45,
        reps: 5,
        rir: 1,
        reserveCheck: { total: 8 },
      });
      store.skipRest();
    });
    const card = document.querySelector<HTMLElement>(`[data-entry-id="${check.entryId}"]`)!;
    await press(
      within(card)
        .getAllByRole('button', { name: /^Edit / })
        .at(-1)!,
    );
    expect(loggerOf()).toHaveAttribute('data-mode', 'edit');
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
    // The rest after the round has its line with the one move that is docked.
    await press(group.getByTestId('log-set'));
    await act(async () => store.adjustRest(-600));
    expect(dockOf(group.getByTestId('set-logger'))).toContainElement(
      screen.getByTestId('rest-timer'),
    );
    await press(group.getAllByRole('button', { name: /^Edit / }).at(-1)!);
    expect(group.getAllByTestId('set-logger')).toHaveLength(2);
    expect(dockOf(group.getAllByTestId('set-logger')[1]!)).toContainElement(
      screen.getByTestId('rest-timer'),
    );
    await press(group.getByRole('button', { name: 'Cancel' }));
    // The next round: its first move logged, the second comes up in its place, with no rest between.
    await act(async () => store.skipRest());
    const log = group.getByTestId('log-set');
    await press(log);
    expect(screen.queryByTestId('rest-timer')).toBeNull();
    expect(group.getByTestId('log-set'), 'another button, for a second tap').not.toBe(log);
  });

  it('is in the page in Classic, docked nowhere', async () => {
    await open('workout', 'classic');
    await act(async () => store.startWorkout());
    expect(dockOf(await screen.findByTestId('set-logger'))).toBeNull();
  });
});

/** docs/reports/knurl-look.md: what stands at the bottom, and where an answer to a tap appears. */
describe('a workout under way in Knurl', () => {
  const shown = vi.fn<(element: Element, where: unknown) => void>();
  beforeEach(() => {
    // The clock stands still at the store's own time, so a rest that starts is running.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TEST_NOW);
    shown.mockClear();
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      value(this: Element, where: unknown) {
        shown(this, where);
        return Promise.resolve();
      },
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  });

  async function begin(look: Look = 'knurl', profile: Partial<UserProfile> = {}): Promise<void> {
    await open('workout', look, profile);
    await act(async () => store.startWorkout());
    await press(await screen.findByTestId('skip-warmup'));
  }
  const log = () => press(screen.getAllByTestId('log-set')[0]!);
  /** What is docked, the rest and its form, and whether the rest is in the numbers' dock. */
  const bottom = () => {
    const rest = screen.queryByTestId('rest-timer');
    const docks = [...document.querySelectorAll<HTMLElement>('[data-docked="true"]')];
    return [
      docks.map((dock) => (dock === rest ? 'rest' : 'numbers')).join(' + ') || 'nothing',
      rest ? rest.dataset.form : 'no rest',
    ];
  };
  /** The rest ends as its −15 s ends it, by a tap. */
  const over = () => act(async () => store.adjustRest(-600));
  /** It runs out by the clock. */
  const runOut = async () => {
    vi.setSystemTime(Date.parse(store.getSnapshot().session!.rest!.endsAt) + 1000);
    await waitFor(
      () => expect(document.querySelector('.live [aria-live="polite"]')).toHaveTextContent('over'),
      { timeout: 3000 },
    );
  };
  /** What stood at the bottom each time the screen was looked at before the clock changed it. */
  const stood: ReturnType<typeof bottom>[] = [];
  beforeEach(() => {
    stood.length = 0;
    vi.mocked(lookBefore).mockImplementation(() => void stood.push(bottom()));
  });

  it('has the numbers at the bottom, then the rest, then both once it is over', async () => {
    await begin();
    expect(bottom()).toEqual(['numbers', 'no rest']);
    await log();
    expect(bottom()).toEqual(['rest', 'large']);
    // Its own words move into the dock, where a reader misses them: the top of the page has them.
    const said = () =>
      document.querySelector('.live [aria-live="polite"]')?.textContent === 'Rest over';
    expect(said()).toBe(false);
    await over();
    expect(bottom()).toEqual(['numbers', 'in-dock']);
    expect(said()).toBe(true);
    expect(
      inPageOrder({
        rest: screen.getByTestId('rest-timer'),
        tools: screen.getByTestId('options-tab'),
        log: screen.getByTestId('log-set'),
      }),
    ).toEqual(['log', 'rest', 'tools']);
    await press(screen.getByTestId('skip-rest'));
    expect(bottom()).toEqual(['numbers', 'no rest']);
    expect(said()).toBe(false);
  });

  /** `guardStrayPress` knows a button from another by the button, whatever it says. */
  it('has another button for each thing a press does in one place', async () => {
    await begin();
    const button = () => screen.getByTestId('log-set');
    const last = button();
    await log();
    await over();
    await press(screen.getByTestId('skip-rest'));
    expect(button(), 'the next set').not.toBe(last);
    const logged = () => screen.getAllByRole('button', { name: /^Edit / });
    for (const leave of ['Save set', 'Cancel', 'Remove']) {
      const before = button();
      await press(logged().at(-1)!);
      const save = button();
      expect(save, `correcting, then ${leave}`).not.toBe(before);
      await press(leave === 'Save set' ? save : screen.getByRole('button', { name: leave }));
      expect(screen.getByTestId('set-logger')).toHaveAttribute('data-mode', 'log');
      expect(button(), `logging, after ${leave}`).not.toBe(save);
    }
    // One set corrected after another.
    await log();
    await act(async () => store.skipRest());
    await log();
    await act(async () => store.skipRest());
    await press(logged()[0]!);
    const first = button();
    await press(logged().at(-1)!);
    expect(button(), 'another set').not.toBe(first);
  });

  /** Log comes up where Skip was, maybe under a finger: what was there before is known (`strayPress`). */
  it('has the screen looked at as a rest runs out, before anything of it has changed', async () => {
    await begin();
    await log();
    await over();
    await press(screen.getByTestId('skip-rest'));
    expect(stood, 'started, ended and put away by a tap').toEqual([]);
    // The rest's own clock may see the end first: here it stands still, and the page's sees it.
    const every = window.setInterval.bind(window);
    const some = vi
      .spyOn(window, 'setInterval')
      .mockImplementation(((run: () => void, ms: number) =>
        ms === 500 ? 0 : every(run, ms)) as typeof window.setInterval);
    await log();
    await runOut();
    some.mockRestore();
    expect(bottom()).toEqual(['numbers', 'in-dock']);
    expect(stood).toEqual([['rest', 'large']]);
  });

  it('has another button for each thing a hold does, and is looked at as it runs out', async () => {
    await open('workout', 'knurl');
    await act(async () => {
      const first = allEntries(store.getSnapshot().session!.workout.blocks)[0]!;
      await store.recalibrate({ type: 'replace', entryId: first.id, exerciseId: 'plank' });
      store.startWorkout();
    });
    await logUntil(
      (entryId) =>
        allEntries(store.getSnapshot().session!.workout.blocks).find((one) => one.id === entryId)
          ?.exerciseId === 'plank',
    );
    stood.length = 0;
    const start = screen.getByTestId('hold-start');
    await press(start);
    await press(screen.getByTestId('hold-stop'));
    expect(screen.getByTestId('hold-start'), 'Start again, not Start').not.toBe(start);
    expect(stood, 'started and stopped by a tap').toEqual([]);
    await press(screen.getByTestId('hold-start'));
    vi.setSystemTime(Date.parse(TEST_NOW) + 600_000);
    await screen.findByTestId('hold-held', {}, { timeout: 3000 });
    expect(stood, 'run out').toHaveLength(1);
  });

  /** Under the exercise there is little left there: were the rest to shrink, the page would drop. */
  it('leaves the rest as it is where it runs out at the end of the page', async () => {
    await begin();
    await log();
    vi.stubGlobal('scrollY', 900);
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(
      window.innerHeight + 900,
    );
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(295);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      return this.matches('[data-form="large"]')
        ? new DOMRect(0, 472, 412, 295)
        : new DOMRect(0, 20, 412, 400);
    });
    await act(async () => void window.dispatchEvent(new Event('scroll')));
    await runOut();
    expect(bottom()).toEqual(['rest', 'large']);
    // Its own clock sees the end up to half a second after the page's.
    await waitFor(() => expect(screen.getByTestId('skip-rest')).toHaveTextContent('Continue'));
    await press(screen.getByTestId('skip-rest'));
    expect(bottom()).toEqual(['numbers', 'no rest']);
  });

  it('keeps the rest on the screen wherever the page is scrolled to', async () => {
    await begin();
    await log();
    const ends = () =>
      inPageOrder({
        list: screen.getByRole('list', { name: 'Active workout list' }),
        rest: screen.getByTestId('rest-timer'),
      });
    expect(ends()).toEqual(['list', 'rest']);
    // Its numbers gone under the strip, the rest is one line: running, over, or as a set is corrected.
    let edge = -40;
    const box = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      if (this.matches('nav')) return new DOMRect(0, 767, 412, 72);
      if (!this.matches('[data-rest-line]')) return new DOMRect(0, edge - 440, 412, 440);
      const own = Number.parseFloat((this as HTMLElement).style.height);
      return new DOMRect(0, edge - 110, 412, this.childElementCount > 0 ? 57 : own);
    });
    const long = vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(9999);
    const high = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(57);
    const scroll = () => act(async () => void window.dispatchEvent(new Event('scroll')));
    await scroll();
    expect(bottom()).toEqual(['rest', 'line']);
    await over();
    expect(bottom()).toEqual(['rest', 'line']);
    expect(ends()).toEqual(['list', 'rest']);
    // It has no room in the numbers yet, or what is under them would move.
    const place = () => document.querySelector('[data-rest-line]');
    expect(place()).toBeEmptyDOMElement();
    expect(place()).toHaveStyle({ height: '0px' });
    edge = 700;
    await scroll();
    expect(bottom(), 'over the bottom').toEqual(['rest', 'line']);
    edge = 767;
    await scroll();
    expect(bottom()).toEqual(['numbers', 'in-dock']);
    expect(place()).toContainElement(screen.getByTestId('rest-timer'));
    // Out of sight where nobody scrolls: seen as the page changes. Its room waits for it.
    edge = -40;
    await press(screen.getAllByRole('button', { name: /^Edit / }).at(-1)!);
    expect(bottom()).toEqual(['rest', 'line']);
    expect(place()).toBeEmptyDOMElement();
    expect(place()).toHaveStyle({ height: '57px' });
    for (const mock of [box, long, high]) mock.mockRestore();
  });

  it('gives the bottom to the set being corrected while the rest runs on in one line', async () => {
    await begin();
    await log();
    await press(screen.getAllByRole('button', { name: /^Edit / })[0]!);
    expect(bottom()).toEqual(['numbers', 'in-dock']);
    const dock = screen.getByTestId('rest-timer').closest<HTMLElement>('[data-docked]')!;
    expect(within(dock).getByTestId('set-logger')).toHaveAttribute('data-mode', 'edit');
    await press(within(dock).getByRole('button', { name: 'Cancel' }));
    expect(bottom()).toEqual(['rest', 'large']);
  });

  it('has nothing over the notes or the plates that are open, and brings them into view', async () => {
    await begin();
    await press(screen.getByTestId('notes-tab'));
    expect(bottom()).toEqual(['nothing', 'no rest']);
    const panels = screen.getByTestId('notes-tab').closest('[data-panels]')!;
    expect(shown.mock.lastCall).toEqual([panels, { block: 'nearest' }]);
    await press(screen.getByTestId('plates-tab'));
    expect(shown).toHaveBeenCalledTimes(2);
    expect(bottom()).toEqual(['nothing', 'no rest']);
    await press(screen.getByTestId('plates-tab'));
    expect(shown).toHaveBeenCalledTimes(2);
    expect(bottom()).toEqual(['numbers', 'no rest']);
    await log();
    await press(screen.getByTestId('notes-tab'));
    expect(bottom()).toEqual(['rest', 'line']);
    await over();
    expect(bottom()).toEqual(['rest', 'line']);
  });

  it('docks no numbers on a screen too short for them', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    await begin();
    expect(bottom()).toEqual(['nothing', 'no rest']);
    await log();
    expect(bottom()).toEqual(['rest', 'line']);
  });

  it('shows another exercise with its note in view, and only the rest under it', async () => {
    await begin();
    await log();
    const rows = within(screen.getByRole('list', { name: 'Active workout list' }));
    await press(rows.getAllByRole('button')[1]!);
    const note = screen.getByTestId('viewing-note');
    expect(shown.mock.lastCall).toEqual([note, { block: 'start' }]);
    expect(bottom()).toEqual(['rest', 'large']);
    await over();
    expect(bottom()).toEqual(['rest', 'line']);
    await act(async () => store.skipRest());
    expect(bottom()).toEqual(['nothing', 'no rest']);
  });

  it('says what a new length changed under the length, its undo too, and the rest on top', async () => {
    await begin();
    const places = () =>
      inPageOrder({
        exercise: screen.getAllByTestId('exercise-card')[0]!,
        change: screen.getByTestId('recalibration-summary'),
        length: screen.getByTestId('duration-select'),
      });
    await act(async () => {
      await store.setDurationChoice(30);
    });
    expect(places()).toEqual(['exercise', 'length', 'change']);
    await press(
      within(screen.getByTestId('recalibration-summary')).getByRole('button', { name: 'Undo' }),
    );
    expect(store.getSnapshot().session!.duration).toBe('default');
    expect(places()).toEqual(['exercise', 'length', 'change']);
    await press(screen.getByTestId('options-tab'));
    await press(within(await screen.findByRole('dialog')).getByTestId('equipment-busy'));
    await waitFor(() =>
      expect(store.getSnapshot().session!.log[0]!.trigger).toBe('equipment-busy'),
    );
    expect(places()).toEqual(['change', 'exercise', 'length']);
  });

  /** How often the page went to its top by itself, with one part of it over the top. */
  const above = (part: string) => {
    const scrollTo = vi.mocked(window.scrollTo).mockClear();
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      return new DOMRect(0, this.matches(`[data-testid="${part}"]`) ? -300 : 200, 0, 0);
    });
    return () => scrollTo.mock.calls.filter(([x, y]) => x === 0 && y === 0).length;
  };
  afterEach(() => vi.restoreAllMocks());

  /** The set in front, well short of what it asks for: the plan and the coach answer it. */
  const fallShort = () =>
    act(async () => {
      const { workout, completed } = store.getSnapshot().session!;
      const keys = doneKeys(completed);
      const { entryId, setIndex } = currentPosition(workout, (entry, index) =>
        keys.has(`${entry}:${index}`),
      )!;
      await store.logSet(entryId, setIndex, { weight: 100, reps: 2, rir: 0 });
    });

  it('shows what the coach says to a set over the top of the page, in Knurl alone', async () => {
    for (const look of ['classic', 'knurl'] as const) {
      cleanup();
      await begin(look);
      await log();
      const moves = above('coach-card');
      await fallShort();
      expect(await screen.findByTestId('coach-headline')).toHaveTextContent('Rest 30 s longer');
      expect(moves(), look).toBe(look === 'knurl' ? 1 : 0);
      vi.restoreAllMocks();
    }
  });

  it('leaves the page where a set only changed the plan', async () => {
    await begin();
    await log();
    const moves = above('recalibration-summary');
    await fallShort();
    expect(await screen.findByTestId('recalibration-summary')).toBeInTheDocument();
    expect(moves()).toBe(0);
  });

  it('has what the coach asks first, then what the set changed', async () => {
    await begin();
    await log();
    await fallShort();
    const coach = await screen.findByTestId('coach-card');
    const change = await screen.findByTestId('recalibration-summary');
    expect(inPageOrder({ change, coach })).toEqual(['coach', 'change']);
  });

  it('has the numbers in reach again once the lifter ends the rest', async () => {
    const moved = vi.fn();
    vi.stubGlobal('scrollBy', moved);
    await begin();
    await log();
    document.querySelector<HTMLElement>('[data-front="true"] > [data-docked]')!.style.bottom =
      '72px';
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      return this.matches('nav') ? new DOMRect(0, 682, 384, 72) : new DOMRect(0, 500, 384, 330);
    });
    await press(screen.getByTestId('skip-rest'));
    expect(moved.mock.calls).toEqual([[0, 830 - (window.innerHeight - 72)]]);
  });

  it('shows a warning that goes on to the next lift, but only while a rest runs', async () => {
    const { limitations } = createDefaultProfile(TEST_NOW);
    await begin('knurl', { limitations: { ...limitations, painAreas: ['shoulder'] } });
    const warned = () => screen.getByTestId('coach-headline').textContent;
    const [lift] = allEntries(store.getSnapshot().session!.workout.blocks);
    await logUntil((id, index) => id === lift!.id && index === lift!.sets.at(-1)!.index);
    const first = warned();
    expect(first).toMatch(/^Watch your shoulder on /);
    const moves = above('coach-card');
    await log();
    expect(warned()).toMatch(/^Watch your shoulder on /);
    expect(warned()).not.toBe(first);
    expect(moves()).toBe(1);
    // The set is taken back with no rest under way: its numbers are wanted at once.
    await press(screen.getByTestId('skip-rest'));
    await act(async () => store.undoLastSet());
    expect(warned()).toBe(first);
    expect(moves()).toBe(1);
  });

  it('leaves the page where it was not a set that had the coach speak', async () => {
    await begin();
    await log();
    // The set is a while ago, and its rest still runs.
    vi.setSystemTime(Date.parse(TEST_NOW) + 10_000);
    const moves = above('coach-card');
    await act(async () => {
      await store.recalibrate({
        type: 'readiness',
        readiness: {
          energy: 3,
          soreness: 3,
          sleep: 3,
          motivation: 3,
          jointDiscomfort: [],
          timePressure: false,
          illness: 'body',
        },
      });
    });
    expect(screen.getByTestId('coach-headline')).toHaveTextContent('finish here');
    expect(moves()).toBe(0);
  });

  it('says that a save did not go through where the button was, and brings it into view', async () => {
    await begin();
    await log();
    vi.spyOn(store, 'finishWorkout').mockRejectedValue(
      new DOMException('full', 'QuotaExceededError'),
    );
    await press(screen.getByTestId('end-early'));
    await press(await screen.findByTestId('save-workout'));
    const problem = screen.getByTestId('save-problem');
    expect(shown.mock.lastCall).toEqual([problem, { block: 'nearest' }]);
    expect(
      inPageOrder({
        exercise: screen.getAllByTestId('exercise-card')[0]!,
        problem,
        end: screen.getByTestId('end-early'),
      }),
    ).toEqual(['exercise', 'end', 'problem']);
  });

  it('leaves all of that as it was in Classic', async () => {
    await begin('classic');
    await log();
    expect(bottom()).toEqual(['nothing', undefined]);
    await press(screen.getByTestId('notes-tab'));
    const rows = within(screen.getByRole('list', { name: 'Active workout list' }));
    await press(rows.getAllByRole('button')[1]!);
    expect(shown).not.toHaveBeenCalled();
    expect(document.querySelector('[data-seek], [data-panels]')).toBeNull();
    expect(screen.queryByText('Rest over')).toBeNull();
    await over();
    expect(screen.queryByText('Rest over')).toBeNull();
  });
});
