import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { requireExercise } from '../../catalog/exercises/catalog';
import { muscleName } from '../../catalog/muscles/muscles';
import { createDefaultLocations } from '../../core/validation/location';
import type { UserProfile } from '../../core/validation/profile';
import { physiqueEmphasis } from '../../engine/volume/physique';
import { changeLine, physiqueChange, setsGivenToday } from '../../engine/workout/physiqueDay';
import { allEntries } from '../../engine/workout/types';
import { lifter, plannedWeeks } from '../../test/physiqueWeeks';
import { Providers, createTestStore } from '../../test/testStore';
import { physiqueAim, physiqueName } from './physiqueText';

vi.mock('../library/useCustomMedia', () => ({ useCustomMedia: () => null }));

/**
 * The Physique Goal on the screens (docs/research/physique-clarity.md), four weeks into a lifter's log
 * and for each physique: Today says what it is for apart from what it changed, its labels claim no more
 * than that, Plan marks the sessions it changes, and the setting says the same as Today.
 * Synthetic data only.
 */

/** The days of the fifth week, each with the log before it: one of legs, and one the goals trade in. */
const week = plannedWeeks(lifter(), 5).days.filter((day) => day.week === 4);
const trainsLegs = ({ workout }: (typeof week)[number]) =>
  allEntries(workout.blocks).some(({ exerciseId }) =>
    requireExercise(exerciseId).primaryMuscles.includes('quads'),
  );
const legs = week.find(trainsLegs)!;
const pull = week.find((day) => !trainsLegs(day))!;
const clock = vi.hoisted(() => ({ now: '' }));
vi.mock('../../core/time/clock', async (original) => ({
  ...(await original<typeof import('../../core/time/clock')>()),
  useNow: () => Date.parse(clock.now) + 60_000,
  useMomentReached: () => false,
}));

async function onDay({ now, before }: (typeof week)[number], physique: UserProfile['physique']) {
  clock.now = now;
  const { store } = createTestStore({ now: () => now, minOverlayMs: 0 });
  await store.hydrate();
  await store.completeOnboarding(lifter(), createDefaultLocations({ gymAccess: true }, now));
  const db = await store.getDatabase();
  for (const workout of before) await db.put('workouts', workout);
  await store.hydrate();
  if (physique) await store.saveProfile({ ...store.getSnapshot().profile!, physique });
  return store;
}
type Store = Awaited<ReturnType<typeof onDay>>;

/** Opens a screen; the last one drawn goes first. */
function open(store: Store, hash: string) {
  cleanup();
  act(() => {
    window.location.hash = hash;
  });
  render(
    <Providers store={store}>
      <App />
    </Providers>,
  );
}
/** The row for what comes next, once the week ahead is worked out. */
const nextRow = async () => {
  await waitFor(
    () => expect(screen.getByTestId('physique-next')).not.toHaveAttribute('data-working'),
    { timeout: 15_000 },
  );
  return screen.getByTestId('physique-next').textContent;
};

const GOALS: NonNullable<UserProfile['physique']>[] = [
  { goal: 'v-taper' },
  { goal: 'upper-body' },
  { goal: 'lower-body' },
  { goal: 'custom', emphasis: ['rear-delts', 'calves'] },
];

beforeEach(() => {
  window.location.hash = '';
});
afterEach(() => {
  cleanup();
  window.location.hash = '';
});

describe.each(GOALS)('the $goal goal on the screens', (physique) => {
  it.each([
    ['an upper body day', pull],
    ['a leg day', legs],
  ])('says on Today what it changed of %s, and claims no more', async (_name, day) => {
    const store = await onDay(day, physique);
    const profile = store.getSnapshot().profile!;
    const { workout } = store.getSnapshot().session!;
    const emphasis = physiqueEmphasis(profile);
    open(store, '#/today');
    expect(await screen.findByTestId('physique-goal')).toHaveTextContent(
      `Goal${physiqueAim(profile)}`,
    );
    const change = physiqueChange(workout, emphasis);
    const today = screen.getByTestId('physique-today');
    if (change) expect(today).toHaveTextContent(`Today${changeLine(change)}.`);
    else expect(today).toHaveTextContent(/^TodayNo change: .+\.$/);

    // A chip carries sets, and the reason names the physique, only for a muscle it gave them.
    const given = setsGivenToday(workout, emphasis);
    const chips = [...screen.getByLabelText('Muscle priorities').children];
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) {
      const its = [...given].find(([muscle]) => chip.textContent!.startsWith(muscleName(muscle)));
      if (its) expect(chip).toHaveTextContent(`${muscleName(its[0])} +${its[1]}`);
      else expect(chip.textContent).not.toMatch(/\d/);
      expect(chip.getAttribute('title')!.includes('physique priority')).toBe(Boolean(its));
    }
    if (!change) expect(screen.queryByText(/physique priority/)).toBeNull();

    expect(await nextRow()).toMatch(
      /^Next(Likely (Mon|Tue|Thu|Fri)(, .+)?: .+\.|No change likely in the next 7 days(: .+)?\.)$/,
    );
  });

  it('marks on Plan the sessions it changes, and says the same in the setting as on Today', async () => {
    const store = await onDay(pull, physique);
    const profile = store.getSnapshot().profile!;
    const { workout } = store.getSnapshot().session!;
    const change = physiqueChange(workout, physiqueEmphasis(profile));
    open(store, '#/today');
    const next = await nextRow();
    const today = screen.getByTestId('physique-today').textContent;

    open(store, '#/plan');
    const listed = within(await screen.findByTestId('week-plan'));
    const [first, ...later] = listed.getAllByRole('listitem');
    const mark = (row: HTMLElement) => within(row).queryByTestId('plan-physique')?.textContent;
    expect(mark(first!)).toBe(
      change ? `${physiqueName(profile)}: ${changeLine(change)}` : undefined,
    );
    // The session Today names is marked with the same change, and each to come is only likely.
    const marks = later.map(mark).filter((text) => text !== undefined);
    for (const text of marks)
      expect(text).toMatch(new RegExp(`^${physiqueName(profile)}, likely: `));
    const named = /^NextLikely \w{3}, (.+?): (.+)\.$/.exec(next!);
    if (named) expect(marks).toContain(`${physiqueName(profile)}, likely: ${named[2]}`);
    expect(screen.getByTestId('plan-physique-targets')).toHaveTextContent(
      new RegExp(`^${physiqueName(profile)} raises the weekly targets of `),
    );

    open(store, '#/settings/physique');
    expect(await screen.findByTestId('physique-today')).toHaveTextContent(today!);
    expect(await nextRow()).toBe(next);
    // The muscles it is for are its choices, right above.
    expect(screen.queryByTestId('physique-goal')).toBeNull();
  });
});

describe('with no goal to build toward', () => {
  it('says nothing of one on any screen', async () => {
    const store = await onDay(pull, { goal: 'balanced' });
    open(store, '#/today');
    await screen.findByLabelText('Muscle priorities');
    expect(screen.queryByTestId('physique-day')).toBeNull();
    open(store, '#/plan');
    await screen.findByTestId('week-plan');
    expect(screen.queryByTestId('plan-physique')).toBeNull();
    expect(screen.queryByTestId('plan-physique-targets')).toBeNull();
    open(store, '#/settings/physique');
    await screen.findByTestId('row-physique');
    expect(screen.queryByTestId('physique-day')).toBeNull();
  });
});
