import { describe, expect, it } from 'vitest';
import { allEntries, isStopped, type WorkoutEntry } from '../../engine/workout/types';
import { TEST_NOW, createTestStore, type TestStoreHandle } from '../../test/testStore';
import { createDefaultLocations } from '../validation/location';
import { createDefaultProfile, type UserProfile } from '../validation/profile';

/**
 * A lift stopped part done, in the app (docs/reports/stand-in-sets.md): what comes in for it has the
 * sets it had left, through every change after it, a reload and a saved copy. Before, the next change
 * that planned the day again gave it the sets the week was short of a second time.
 *
 * An upper day with a 75-minute Default, every weekday ticked and nothing logged yet: some lifts hold
 * two sets more than their own three. TEST_NOW is a Wednesday. Synthetic data only.
 */

type Store = TestStoreHandle['store'];
const open = (from: Partial<TestStoreHandle> = {}) =>
  createTestStore({
    ...(from.factory ? { factory: from.factory } : {}),
    ...(from.storage ? { storage: from.storage } : {}),
    now: () => TEST_NOW,
    minOverlayMs: 0,
  });

async function lifter(): Promise<TestStoreHandle> {
  const handle = open();
  await handle.store.hydrate();
  const defaults = createDefaultProfile(TEST_NOW);
  const profile: UserProfile = {
    ...defaults,
    bodyweight: 185,
    schedule: {
      ...defaults.schedule,
      availableDays: ['mon', 'tue', 'wed', 'thu', 'fri'],
      weeklyFrequency: 5,
      typicalDurationMinutes: 75,
    },
  };
  await handle.store.completeOnboarding(
    profile,
    createDefaultLocations({ gymAccess: true }, TEST_NOW),
  );
  return handle;
}

const session = (store: Store) => store.getSnapshot().session!;
const lifts = (store: Store): WorkoutEntry[] => allEntries(session(store).workout.blocks);
const working = (entry: WorkoutEntry) => entry.sets.filter((set) => set.kind === 'working');
const short = (store: Store) =>
  session(store).workout.explanation.reasons.flatMap((line) => {
    const said = /^This week is short of (.*), in the room \d+ min leaves\.$/.exec(line);
    return said ? [said[1]!] : [];
  });
async function change(store: Store, trigger: Parameters<Store['recalibrate']>[0]) {
  const result = await store.recalibrate(trigger);
  expect(result?.ok, trigger.type).toBe(true);
}

/** The workout begun on its first lift with two of the week's sets, `done` sets of it done. */
async function begun(done = 1): Promise<{ handle: TestStoreHandle; lift: WorkoutEntry }> {
  const handle = await lifter();
  const { store } = handle;
  const lift = lifts(store).find((entry) => entry.carried === 2)!;
  expect(working(lift)).toHaveLength(5);
  store.startWorkout();
  store.skipWarmup(lift.id);
  for (const set of working(lift).slice(0, done)) {
    await store.logSet(lift.id, set.index, {
      weight: set.targetWeight,
      reps: set.targetReps[0],
      rir: set.targetRir,
    });
  }
  return { handle, lift };
}
/** What came in for the lift: its working sets. */
const cameIn = (store: Store, lift: WorkoutEntry) => {
  const place = lifts(store).filter((entry) => entry.slot === lift.slot);
  expect(place.map((entry) => entry.stopped !== undefined)).toContain(true);
  return place.filter((entry) => !isStopped(entry)).map((entry) => working(entry).length);
};
const sore = {
  energy: 3,
  soreness: 2,
  sleep: 3,
  motivation: 3,
  jointDiscomfort: ['shoulder' as const],
  timePressure: false,
};

describe('a lift that hurts partway, in the app', () => {
  it('leaves its four sets to what comes in, through every change after it and a reload', async () => {
    const { handle, lift } = await begun();
    const { store } = handle;
    await change(store, { type: 'pain', entryId: lift.id, joint: 'shoulder' });
    expect(cameIn(store, lift)).toEqual([4]);

    await change(store, { type: 'duration', choice: 45 });
    await change(store, { type: 'duration', choice: 'default' });
    expect(cameIn(store, lift), 'another length and back').toEqual([4]);
    // Two of the fly's five, and two each on the incline press and the raise.
    const held = lifts(store)
      .filter((entry) => entry.carried)
      .map((entry) => entry.exerciseId);
    expect(held).toEqual(['incline-dumbbell-press', 'cable-fly', 'pec-deck', 'lateral-raise']);
    expect(short(store)).toEqual(['the upper chest, chest and side delts: 6 sets more for them']);
    await change(store, { type: 'readiness', readiness: sore });
    expect(cameIn(store, lift), 'a check-in').toEqual([4]);

    const later = open(handle);
    await later.store.hydrate();
    expect(cameIn(later.store, lift), 'a reload').toEqual([4]);
    await change(later.store, { type: 'duration', choice: 45 });
    await change(later.store, { type: 'duration', choice: 'default' });
    expect(cameIn(later.store, lift), 'another length and back, after a reload').toEqual([4]);
  });

  it('leaves a set taken back after it as well, once the day is planned again', async () => {
    const { handle, lift } = await begun(2);
    const { store } = handle;
    await change(store, { type: 'pain', entryId: lift.id, joint: 'shoulder' });
    expect(cameIn(store, lift)).toEqual([3]);
    store.undoLastSet();
    await change(store, { type: 'duration', choice: 45 });
    await change(store, { type: 'duration', choice: 'default' });
    const [stopped] = lifts(store).filter((entry) => entry.id === lift.id);
    expect(working(stopped!)).toHaveLength(1);
    expect(stopped!.stopped).toMatchObject({ owed: 4 });
    expect(cameIn(store, lift), 'one done, four left').toEqual([4]);
  });

  it('is on a copy with the sets it had, as many of them the week’s', async () => {
    const { handle, lift } = await begun();
    const { store } = handle;
    await change(store, { type: 'pain', entryId: lift.id, joint: 'shoulder' });
    await change(store, { type: 'duration', choice: 45 });
    await change(store, { type: 'duration', choice: 'default' });
    const saved = await store.saveCurrentWorkout('Upper');
    const copied = allEntries(saved.workout.blocks);
    const held = (entries: WorkoutEntry[]) =>
      entries.reduce((sum, entry) => sum + (entry.carried ?? 0), 0);
    expect(copied.some(isStopped)).toBe(false);
    const [one] = copied.filter((entry) => entry.slot === lift.slot);
    // A lift of its own row does the five again, two of them the week's; one in a pair, the four.
    const block = saved.workout.blocks.find((item) => item.entries.includes(one!))!;
    expect([working(one!).length, one!.carried]).toEqual(
      block.kind === 'straight' ? [5, 2] : [4, 1],
    );
    // Its line says as many as it marks.
    const said = saved.workout.explanation.reasons.find((text) => /^This week is short/.test(text));
    expect(said).toContain(`: ${held(copied)} sets more for `);
  });
});
