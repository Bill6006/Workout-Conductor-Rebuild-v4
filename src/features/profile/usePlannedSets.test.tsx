import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MUSCLE_IDS } from '../../catalog/muscles/muscles';
import { addLocalDays } from '../../core/time/localDate';
import { createDefaultLocations } from '../../core/validation/location';
import { createDefaultProfile, type UserProfile } from '../../core/validation/profile';
import type { WeeksAheadInput, WeeklySets } from '../../engine/planning/weeksAhead';
import { lifter as weeksLifter, plannedWeeks } from '../../test/physiqueWeeks';
import { Providers, TEST_NOW, createTestStore } from '../../test/testStore';
import { usePlannedSets } from './usePlannedSets';

/**
 * The plan's own sets for the Physique goal's card (docs/research/physique-delivery.md): worked out a
 * reading at a time while the page is idle, for the plan with the physique and the one without, and
 * kept until something they read changes. What they come to is read in weeksAhead.test.ts.
 */

const each = (sets: number) =>
  Object.fromEntries(MUSCLE_IDS.map((muscle) => [muscle, sets])) as WeeklySets;
const run = vi.hoisted(() => ({
  asked: [] as string[],
  steps: 0,
  fails: false,
}));
vi.mock('../../engine/planning/weeksAhead', async (original) => ({
  ...(await original<typeof import('../../engine/planning/weeksAhead')>()),
  // Nine sets a week with a physique, eight without, each after four readings.
  setsAhead: function* ({ profile }: WeeksAheadInput) {
    const shaped = profile.physique !== undefined;
    run.asked.push(shaped ? 'with it' : 'without');
    for (let step = 0; step < 4; step += 1) {
      run.steps += 1;
      yield;
    }
    if (run.fails) throw new Error('no plan');
    return each(shaped ? 9 : 8);
  },
}));

/** Each lifter their own weight: what is worked out for one is kept for as long as the page is. */
let bodyweight = 150;
async function lifter(now: () => string = () => TEST_NOW) {
  const { store } = createTestStore({ now });
  await store.hydrate();
  await store.completeOnboarding(
    {
      ...createDefaultProfile(TEST_NOW),
      bodyweight: (bodyweight += 1),
      physique: { goal: 'v-taper' },
    },
    createDefaultLocations({ gymAccess: true }, TEST_NOW),
  );
  const profile = store.getSnapshot().profile!;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Providers store={store}>{children}</Providers>
  );
  const hook = (first: { profile: UserProfile; open: boolean } = { profile, open: true }) =>
    renderHook(
      (props: { profile: UserProfile; open: boolean }) => usePlannedSets(props.profile, props.open),
      {
        wrapper,
        initialProps: first,
      },
    );
  return { store, profile, hook };
}
/** Every session of the week at its full length, for a lifter with no log to say otherwise. */
const usual = {
  made: 4,
  of: 4,
  days: (['mon', 'tue', 'thu', 'fri'] as const).map((day) => ({ day, minutes: 60 })),
};
const later = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

describe('the plan’s own sets for the card', () => {
  beforeEach(() => {
    run.asked = [];
    run.steps = 0;
    run.fails = false;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => vi.useRealTimers());

  it('are worked out once the row is open a moment: with the physique first, then without', async () => {
    const { hook } = await lifter();
    const { result } = hook();
    expect(result.current).toEqual({
      withIt: null,
      without: null,
      done: false,
      deload: false,
      usual,
    });
    // An edit is saved within this time: a choice just made is planned once.
    await later(500);
    expect(run.asked).toEqual([]);
    await later(2_000);
    expect(run.asked).toEqual(['with it', 'without']);
    expect(result.current).toEqual({
      withIt: each(9),
      without: each(8),
      done: true,
      deload: false,
      usual,
    });
  });

  it('are worked out a reading at a time, the page free in between', async () => {
    const { hook } = await lifter();
    hook();
    await later(600);
    const first = run.steps;
    await act(async () => vi.advanceTimersToNextTimer());
    expect(run.steps - first).toBeLessThanOrEqual(1);
    await later(2_000);
    expect(run.steps).toBe(8);
  });

  it('are not read while the row is closed, nor with nothing to ask for', async () => {
    const { hook, profile } = await lifter();
    const closed = hook({ profile, open: false });
    await later(3_000);
    expect(closed.result.current).toEqual({
      withIt: null,
      without: null,
      done: true,
      deload: false,
      usual: null,
    });
    const balanced = hook({ profile: { ...profile, physique: undefined }, open: true });
    await later(3_000);
    expect(balanced.result.current.done).toBe(true);
    expect(run.asked).toEqual([]);
  });

  it('stop where the row closes under way', async () => {
    const { hook, profile } = await lifter();
    const { rerender } = hook();
    await later(600);
    rerender({ profile, open: false });
    const at = run.steps;
    await later(3_000);
    expect(run.steps).toBe(at);
    expect(at).toBeLessThan(8);
  });

  it('are kept: opened again, or saved with nothing changed, they are not worked out again', async () => {
    const { hook, profile } = await lifter();
    const { result, rerender } = hook();
    await later(3_000);
    expect(run.asked).toHaveLength(2);
    rerender({ profile: { ...profile, updatedAt: '2026-09-02T13:00:00.000Z' }, open: true });
    expect(result.current.done).toBe(true);
    rerender({ profile, open: false });
    rerender({ profile, open: true });
    expect(result.current.done).toBe(true);
    await later(3_000);
    expect(run.asked).toHaveLength(2);
  });

  it('are kept through the day, and worked out again on the next', async () => {
    let now = TEST_NOW;
    const { hook, profile } = await lifter(() => now);
    const { result, rerender } = hook();
    await later(3_000);
    expect(run.asked).toHaveLength(2);
    now = new Date(Date.parse(TEST_NOW) + 60_000).toISOString();
    rerender({ profile, open: true });
    expect(result.current.done).toBe(true);
    now = addLocalDays(TEST_NOW, 1);
    rerender({ profile, open: true });
    expect(result.current.done).toBe(false);
    await later(3_000);
    expect(run.asked).toHaveLength(4);
    expect(result.current.done).toBe(true);
  });

  it('are worked out again once a workout is in the log', async () => {
    const { hook, store } = await lifter();
    const { result } = hook();
    await later(3_000);
    expect(run.asked).toHaveLength(2);
    const [workout] = plannedWeeks(weeksLifter(), 1).history;
    await store.getDatabase().then((db) => db.put('workouts', workout!));
    await act(async () => store.hydrate());
    expect(store.getSnapshot().readHistory).toHaveLength(1);
    expect(result.current.done).toBe(false);
    await later(3_000);
    expect(run.asked).toHaveLength(4);
    expect(result.current.done).toBe(true);
  });

  it('are worked out again for another physique, and the plan without one is not', async () => {
    const { hook, profile } = await lifter();
    const { result, rerender } = hook();
    await later(3_000);
    rerender({ profile: { ...profile, physique: { goal: 'upper-body' } }, open: true });
    expect(result.current).toEqual({
      withIt: null,
      without: each(8),
      done: false,
      deload: false,
      usual,
    });
    await later(3_000);
    expect(run.asked).toEqual(['with it', 'without', 'with it']);
    expect(result.current.done).toBe(true);
  });

  it('read the deload week the lifter planned, and say it is among them', async () => {
    const { store, hook } = await lifter();
    const { result } = hook();
    await later(3_000);
    expect(result.current).toEqual({
      withIt: each(9),
      without: each(8),
      done: true,
      deload: false,
      usual,
    });
    // From next Monday: the first of the weeks read.
    const window = { startsAt: addLocalDays(TEST_NOW, 7), endsAt: addLocalDays(TEST_NOW, 14) };
    await act(() => store.planDeloadWeek({ recommended: true, window, reasons: [] }));
    expect(result.current).toEqual({
      withIt: null,
      without: null,
      done: false,
      deload: true,
      usual,
    });
    await later(3_000);
    expect(run.asked).toHaveLength(4);
    expect(result.current).toEqual({
      withIt: each(9),
      without: each(8),
      done: true,
      deload: true,
      usual,
    });
  });

  it('say so where no plan can be read, and leave the screen standing', async () => {
    run.fails = true;
    const { hook } = await lifter();
    const { result } = hook();
    await later(4_000);
    expect(result.current).toEqual({
      withIt: null,
      without: null,
      done: true,
      deload: false,
      usual,
    });
  });
});
