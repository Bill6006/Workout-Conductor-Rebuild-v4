import { describe, expect, it, vi } from 'vitest';
import { allEntries, type WorkoutEntry } from '../../engine/workout/types';
import { record } from '../../test/records';
import { TEST_NOW, createTestStore, type TestStoreHandle } from '../../test/testStore';
import { createDefaultLocations } from '../validation/location';
import { createDefaultProfile, type UserProfile } from '../validation/profile';

/**
 * The sets the week's need gave under a hard start, in the app (the planning-limits round,
 * docs/recalibration-engine.md): the first two lifts fall well short, and the week's sets on the
 * lifts still to come wait for another day through every change after it, through a reload, and come
 * back whole when the start no longer reads hard. Before, any further change brought them back.
 *
 * An upper day with a 75-minute Default, every weekday ticked, each lift done 9 and 16 days before:
 * the incline press and the lateral raise hold two sets more than their own three. TEST_NOW is a
 * Wednesday. Synthetic data only.
 */

const DAY = 24 * 3_600_000;
const schedule = createDefaultProfile(TEST_NOW).schedule;

async function lifter(): Promise<TestStoreHandle> {
  const handle = createTestStore({ now: () => TEST_NOW, minOverlayMs: 0 });
  await handle.store.hydrate();
  const profile: UserProfile = {
    ...createDefaultProfile(TEST_NOW),
    bodyweight: 185,
    schedule: {
      ...schedule,
      availableDays: ['mon', 'tue', 'wed', 'thu', 'fri'],
      weeklyFrequency: 5,
      typicalDurationMinutes: 75,
    },
  };
  await handle.store.completeOnboarding(
    profile,
    createDefaultLocations({ gymAccess: true }, TEST_NOW),
  );
  const planned = allEntries(handle.store.getSnapshot().session!.workout.blocks);
  const db = await handle.store.getDatabase();
  for (const daysAgo of [16, 9]) {
    const when = new Date(Date.parse(TEST_NOW) - daysAgo * DAY).toISOString();
    for (const entry of planned) {
      const set = entry.sets.find((one) => one.kind === 'working')!;
      const reps = Math.round((set.targetReps[0] + set.targetReps[1]) / 2);
      const done: [number, number | null, number] = [reps, set.targetWeight, set.targetRir];
      await db.put('workouts', {
        ...record(daysAgo, entry.exerciseId, [done, done], set.targetReps, set.targetRir),
        id: `${entry.exerciseId}-${daysAgo}`,
        startedAt: when,
        completedAt: when,
      });
    }
  }
  await handle.store.hydrate();
  return handle;
}

type Store = TestStoreHandle['store'];
const session = (store: Store) => store.getSnapshot().session!;
const lift = (store: Store, exerciseId: string): WorkoutEntry =>
  allEntries(session(store).workout.blocks).find((entry) => entry.exerciseId === exerciseId)!;
const working = (entry: WorkoutEntry) => entry.sets.filter((set) => set.kind === 'working');
/** A lift's own working sets, and those of the week's need after a plus. */
const sets = (store: Store, exerciseId: string) => {
  const entry = lift(store, exerciseId);
  const more = entry.carried ?? 0;
  return `${working(entry).length - more}${more > 0 ? `+${more}` : ''}`;
};
const held = (store: Store) => ({
  incline: sets(store, 'incline-dumbbell-press'),
  raise: sets(store, 'lateral-raise'),
});
const PLAN = { incline: '3+2', raise: '3+2' };
const HELD = { incline: '2', raise: '2' };

/** A lift's first working set three reps of capacity short of what the plan asked. */
async function fallShort(store: Store, exerciseId: string) {
  const entry = lift(store, exerciseId);
  store.skipWarmup(entry.id);
  const set = working(entry)[0]!;
  await store.logSet(entry.id, set.index, {
    weight: set.targetWeight,
    reps: set.targetReps[0] + set.targetRir - 3,
    rir: 0,
  });
}
/** The bench press and the pushdown both fall well short: a hard start. */
async function hardStart(store: Store) {
  store.startWorkout();
  await fallShort(store, 'barbell-bench-press');
  await fallShort(store, 'cable-triceps-pushdown');
  expect(session(store).constraints.badStart).toBe(true);
}
async function change(store: Store, trigger: Parameters<Store['recalibrate']>[0]) {
  const result = await store.recalibrate(trigger);
  expect(result?.ok, trigger.type).toBe(true);
}
const checkIn = {
  energy: 3,
  soreness: 2,
  sleep: 3,
  motivation: 3,
  jointDiscomfort: [],
  timePressure: false,
};

describe('the week’s sets after a hard start in the app', () => {
  it('wait for another day through every change after it, and come back when a set is taken back', async () => {
    const { store } = await lifter();
    expect(held(store)).toEqual(PLAN);
    await hardStart(store);
    expect(held(store)).toEqual(HELD);
    expect(JSON.stringify(session(store).lastSummary)).toContain(
      'Sets for what this week is short of wait for another day.',
    );

    const raise = lift(store, 'lateral-raise').id;
    const row = lift(store, 'barbell-row').id;
    await change(store, { type: 'rest-adjust', entryId: raise, deltaSeconds: 30 });
    expect(held(store), 'a rest').toEqual(HELD);
    await change(store, { type: 'pin', entryId: raise, pinned: true });
    expect(held(store), 'a pin').toEqual(HELD);
    await change(store, { type: 'readiness', readiness: checkIn });
    expect(held(store), 'a check-in').toEqual(HELD);
    await change(store, { type: 'skip', entryId: row });
    expect(held(store), 'a lift skipped').toEqual(HELD);

    // Taken back, the pushdown's set no longer reads low: the plan is back, the week's sets on it.
    store.undoLastSet();
    await vi.waitFor(() => expect(session(store).constraints.badStart).toBeUndefined());
    expect(held(store)).toEqual(PLAN);
    expect(lift(store, 'lateral-raise').carriedFor).toEqual(['side-delts']);
  });

  it('stay held through a reload, and come back after it', async () => {
    const first = await lifter();
    await hardStart(first.store);
    const { store } = createTestStore({
      factory: first.factory,
      storage: first.storage,
      now: () => TEST_NOW,
    });
    await store.hydrate();
    expect(session(store).constraints.badStart).toBe(true);
    expect(held(store)).toEqual(HELD);
    await change(store, {
      type: 'rest-adjust',
      entryId: lift(store, 'lateral-raise').id,
      deltaSeconds: 30,
    });
    expect(held(store)).toEqual(HELD);
    store.undoLastSet();
    await vi.waitFor(() => expect(session(store).constraints.badStart).toBeUndefined());
    expect(held(store)).toEqual(PLAN);
  });

  it('go once from a pinned lift on a day made easier, the lift at its two', async () => {
    const { store } = await lifter();
    for (const id of ['incline-dumbbell-press', 'lateral-raise']) {
      await change(store, { type: 'pin', entryId: lift(store, id).id, pinned: true });
    }
    await change(store, { type: 'intensity', direction: 'easier' });
    expect(held(store)).toEqual(HELD);
    expect(lift(store, 'incline-dumbbell-press').pinned).toBe(true);
  });
});
