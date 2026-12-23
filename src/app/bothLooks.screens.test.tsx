import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { requireExercise } from '../catalog/exercises/catalog';
import { followLook, type Look } from '../core/look/look';
import type { AppStore } from '../core/state/appStore';
import { doneKeys } from '../core/state/session';
import { createDefaultLocations } from '../core/validation/location';
import { createDefaultProfile } from '../core/validation/profile';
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
 * The owner, 2026-12-23: "make sure none of the features or intelligence break". A look is only how
 * the app is drawn (docs/reports/knurl-look.md), so every page is put side by side with itself in
 * the other look, in the same state: whatever Classic says, Knurl says; whatever can be pressed in
 * Classic can be pressed in Knurl, by the same name and in the same state. What Knurl adds or puts
 * in another form is written out below, page by page, and nothing else may differ.
 */

const unseen = (node: Element | null) => node?.closest('[aria-hidden="true"]') != null;

/** The words of an element that a reader meets: no decorations, and none of a dropdown's choices. */
function said(element: Element): string {
  const copy = element.cloneNode(true) as Element;
  for (const part of copy.querySelectorAll('[aria-hidden="true"], select')) part.remove();
  return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
}

/** Every word on the page a reader meets, however the look breaks the lines it stands in. */
function words(): string[] {
  const found: string[] = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    if (unseen(walk.currentNode.parentElement)) continue;
    found.push(...(walk.currentNode.textContent ?? '').split(/\s+/));
  }
  // The dots between the parts of a line are only punctuation.
  return found.filter((word) => word !== '' && word !== '·');
}

/** Everything that can be pressed, picked or filled in, with its name and the state it is in. */
function controls(): string[] {
  return [
    ...document.querySelectorAll<HTMLElement>(
      'button, a[href], input, select, textarea, summary, [role="radio"], [role="switch"]',
    ),
  ]
    .filter((element) => !unseen(element))
    .map((element) => {
      const label = (element as HTMLInputElement).labels?.[0];
      const name = element.getAttribute('aria-label') ?? said(label ?? element);
      const state = ['aria-checked', 'aria-pressed', 'aria-expanded', 'aria-disabled', 'disabled']
        .filter((attribute) => element.hasAttribute(attribute))
        .map((attribute) => `${attribute}=${element.getAttribute(attribute)}`);
      const value =
        element instanceof HTMLInputElement ||
        element instanceof HTMLSelectElement ||
        element instanceof HTMLTextAreaElement
          ? [`value=${element.value}`]
          : [];
      const kind = element.getAttribute('role') ?? element.tagName.toLowerCase();
      return [kind, name, ...state, ...value].join(' | ');
    });
}

/** What is in the first list and not in the second, each as often as it is missing. */
function missing(from: string[], inThe: string[]): string[] {
  const left = [...inThe];
  return from.filter((one) => {
    const at = left.indexOf(one);
    if (at < 0) return true;
    left.splice(at, 1);
    return false;
  });
}

let store: AppStore;
let stopFollowing = () => {};

/** Through the setting, as the lifter changes it. */
const wear = (look: Look) =>
  act(() => {
    store.updateLocalSettings({ look });
  });

interface Differences {
  /** Words only in one look, in any order. */
  knurlSays?: string;
  classicSays?: string;
  /** What can be pressed in one look only: another form of the same thing, or a way round. */
  knurlHas?: string[];
  classicHas?: string[];
}

const inOrder = (all: string[]) => [...all].sort().join(' ');

/** The page as it stands, in one look and then the other. */
function expectSameIn(page: string, differences: Differences = {}): void {
  wear('classic');
  const classic = { words: words(), controls: controls() };
  wear('knurl');
  const knurl = { words: words(), controls: controls() };
  expect(classic.controls.length, `${page}: something to press`).toBeGreaterThan(0);
  expect(
    {
      classicSays: inOrder(missing(classic.words, knurl.words)),
      knurlSays: inOrder(missing(knurl.words, classic.words)),
      classicHas: missing(classic.controls, knurl.controls),
      knurlHas: missing(knurl.controls, classic.controls),
    },
    page,
  ).toEqual({
    classicSays: inOrder((differences.classicSays ?? '').split(' ')),
    knurlSays: inOrder((differences.knurlSays ?? '').split(' ')),
    classicHas: differences.classicHas ?? [],
    knurlHas: differences.knurlHas ?? [],
  });
}

/** Alone in the page, so the sheets the last test left are not read with this one's. */
beforeEach(() => {
  document.body.innerHTML = '';
});
afterEach(() => stopFollowing());

async function lifter({ setUp = true } = {}): Promise<void> {
  ({ store } = createTestStore());
  await store.hydrate();
  if (setUp) {
    await store.completeOnboarding(
      { ...createDefaultProfile(TEST_NOW), bodyweight: 185 },
      createDefaultLocations({ gymAccess: true }, TEST_NOW),
    );
  }
  stopFollowing = followLook(store);
}

async function open(route: string): Promise<void> {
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

const goTo = (route: string) =>
  act(async () => {
    window.location.hash = `#/${route}`;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });

const press = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element);
  });
};
const closeSheet = () => press(screen.getAllByRole('button', { name: 'Close' }).at(-1)!);

const positionNow = () => {
  const session = store.getSnapshot().session!;
  const keys = doneKeys(session.completed);
  return currentPosition(session.workout, (entry, index) => keys.has(`${entry}:${index}`));
};

/** Logs the set in front as it is prefilled. */
async function logNext(): Promise<void> {
  await act(async () => {
    const position = positionNow()!;
    const { workout } = store.getSnapshot().session!;
    const entry = allEntries(workout.blocks).find((one) => one.id === position.entryId)!;
    const set = entry.sets.find((one) => one.index === position.setIndex)!;
    await store.logSet(entry.id, set.index, {
      weight: set.targetWeight,
      reps: set.targetReps[0],
      rir: set.targetRir,
    });
  });
}

/** Which joint hurts: a dropdown in Classic, the joints themselves in Knurl. */
const JOINTS = ['Neck', 'Shoulder', 'Elbow', 'Wrist', 'Lower back', 'Hip', 'Knee', 'Ankle'];
const joints = {
  classicHas: ['select | Which joint hurts? | value=shoulder'],
  knurlHas: JOINTS.map((joint) => `radio | ${joint} | aria-checked=${joint === 'Shoulder'}`),
};
/** The bar on top of the exercise's sheet, which goes to each of its parts. */
const jumpsTo = (...parts: string[]) => parts.map((part) => `button | ${part}`);

describe('every page in both looks', () => {
  it('has the same setup, step by step', async () => {
    await lifter({ setUp: false });
    await open('today');
    await screen.findByRole('button', { name: 'Use defaults and skip setup' });
    for (let step = 1; step <= 7; step += 1) {
      expect(screen.getByText(`Step ${step} of 7`)).toBeInTheDocument();
      expectSameIn(`setup, step ${step}`);
      if (step < 7) await press(screen.getByRole('button', { name: 'Next' }));
    }
  });

  it('has the same Today, with its sheets', async () => {
    await lifter();
    await open('today');
    await screen.findByTestId('start-workout');
    // The plan's name stands over its line as a title, and is not said again in it.
    const page = { classicSays: "Today's workout Push + arms:", knurlSays: 'The session' };
    expectSameIn('Today', page);

    await press(screen.getAllByTestId('workout-entry')[0]!);
    await screen.findByRole('dialog');
    expectSameIn('Today: an exercise', {
      classicSays: page.classicSays,
      knurlSays: `${page.knurlSays} This session Swaps How to Does something hurt?`,
      classicHas: joints.classicHas,
      knurlHas: [...jumpsTo('This session', 'Swaps', 'How to'), ...joints.knurlHas],
    });
    await closeSheet();

    await press(screen.getByTestId('readiness-open'));
    await screen.findByRole('dialog', { name: 'Quick check-in' });
    expectSameIn('Today: the check-in', page);
    await closeSheet();

    await press(screen.getByTestId('location-open'));
    await screen.findByRole('dialog');
    expectSameIn('Today: the places', page);
  });

  it('has the same workout, from before the start to its summary', async () => {
    // At the store's own time, so that the first rest runs.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TEST_NOW);
    await lifter();
    await open('workout');
    await screen.findByTestId('start-workout');
    expectSameIn('the workout before the start');

    await act(async () => store.startWorkout());
    await screen.findByTestId('workout-stats');
    expectSameIn('the first set');

    await press(screen.getByTestId('options-tab'));
    await screen.findByRole('dialog');
    expectSameIn('Options', {
      knurlSays: 'This session Swaps How to Sets Does something hurt?',
      classicHas: joints.classicHas,
      knurlHas: [...jumpsTo('This session', 'Swaps', 'How to', 'Sets'), ...joints.knurlHas],
    });
    await closeSheet();

    await logNext();
    const rest = await screen.findByTestId('rest-timer');
    expect(rest).toHaveAttribute('data-done', 'false');
    expectSameIn('a rest');

    await act(async () => store.pauseWorkout());
    expectSameIn('a paused workout', { knurlSays: 'Paused. Resume when you are ready.' });
    await act(async () => store.resumeWorkout());
    vi.useRealTimers();
    // Over, its words move into the numbers' dock, so the top of the page says it to a reader.
    await waitFor(
      () => expect(screen.getByTestId('rest-timer')).toHaveAttribute('data-form', 'in-dock'),
      { timeout: 4_000 },
    );
    const restOver = 'Rest over';
    expectSameIn('a rest that is over', { knurlSays: restOver });

    // Every kind of part the plan has, a pair among them, then the end.
    const kinds = new Set<string>();
    for (let position = positionNow(); position; position = positionNow()) {
      const { blocks } = store.getSnapshot().session!.workout;
      const { kind, entries } = blocks.find((one) => one.id === position!.blockId)!;
      if (!kinds.has(kind)) {
        kinds.add(kind);
        // A pair's logger stands away from its moves, so it names the one in front of you.
        const first = `A1 ${requireExercise(entries[0]!.exerciseId).name}`;
        const over = screen.queryByTestId('rest-timer') ? restOver : '';
        expectSameIn(`logging: ${kind}`, {
          knurlSays: [kind === 'superset' ? first : '', over].filter(Boolean).join(' '),
        });
      }
      await act(async () => store.skipRest());
      await logNext();
    }
    expect(kinds).toContain('superset');
    await screen.findByTestId('finish-workout');
    expectSameIn('every set logged');

    await press(screen.getByTestId('finish-workout'));
    await screen.findByRole('dialog', { name: 'How did it go?' });
    await press(screen.getByRole('radio', { name: 'Some pain' }));
    expectSameIn('the rating');
    await press(screen.getByTestId('save-workout'));
    await screen.findByTestId('completion-summary');
    expectSameIn('the summary');
    // It draws a whole workout twice over: slower than most when the full suite runs beside it.
  }, 60_000);

  it('has the same Plan, Progress and library', async () => {
    await lifter();
    await open('plan');
    await screen.findByRole('heading', { level: 1, name: 'Plan' });
    expectSameIn('Plan');
    await goTo('progress');
    await screen.findByRole('heading', { level: 1, name: 'Progress' });
    expectSameIn('Progress', {
      knurlSays:
        'A plate for each week, with its sessions. The dashed outline is what was planned.',
    });
    await goTo('library');
    await screen.findByRole('heading', { level: 1, name: /library/i });
    expectSameIn('the library');
  }, 30_000);

  it('has the same Settings, with every row open', async () => {
    await lifter();
    await open('settings');
    await screen.findByRole('heading', { level: 1, name: 'Settings' });
    for (const row of screen.getAllByTestId(/^row-/)) await press(row);
    const looks = (look: 'Knurl' | 'Classic') => [
      `radio | KnurlDark steel, in your accent color | aria-checked=${look === 'Knurl'}`,
      `radio | ClassicThe look the app had before | aria-checked=${look === 'Classic'}`,
    ];
    const accents = ['Orange', 'Red', 'Gold', 'Lime', 'Blue'];
    expectSameIn('Settings', {
      knurlSays: [
        'Accent color Buttons, switches, charts and your current set',
        ...accents,
        'The Knurl look is lettered in Roboto Flex, by The Roboto Flex Project Authors, under the',
        'SIL Open Font License 1.1 licence',
      ].join(' '),
      classicHas: looks('Classic'),
      knurlHas: [
        ...looks('Knurl'),
        ...accents.map((name) => `radio | ${name} | aria-checked=${name === 'Orange'}`),
        'a | licence',
      ],
    });
    // Its rows wear their signs in Knurl, and a screen reader hears none of them.
    for (const row of screen.getAllByTestId(/^row-/)) {
      const sign = row.querySelector('svg')?.closest('[aria-hidden="true"]');
      expect(sign, row.dataset.testid).not.toBeNull();
    }
  }, 60_000);
});
