import { describe, expect, it } from 'vitest';
import type { CoachAction } from '../../engine/coach/coachConductor';
import { ownSettings } from '../../engine/progression/ownSettings';
import { allEntries, givenOn } from '../../engine/workout/types';
import { record, type SetSpec } from '../../test/records';
import { createTestStore } from '../../test/testStore';
import { createDefaultLocations } from '../validation/location';
import { createDefaultProfile } from '../validation/profile';

/**
 * A stalled lift's step, tried for the sessions that judge it (docs/research/adaptive-learning.md,
 * Stalled lifts): a set more, or another rep range, was on the day of the tap alone, and the route
 * then read two sessions of which one never had it. Every workout here is made up.
 */

const BENCH = 'barbell-bench-press';
const SQUAT = 'back-squat';
type Change = Extract<CoachAction, { kind: 'recalibrate' }>;

/** A lifter whose bench press, or another lift, has stood still for four sessions, on a day with it. */
async function openStalled(id = BENCH) {
  let at = Date.parse('2026-09-07T17:00:00.000Z');
  const now = () => new Date(at).toISOString();
  const { store, factory, storage } = createTestStore({ now });
  await store.hydrate();
  await store.completeOnboarding(
    createDefaultProfile(now()),
    createDefaultLocations({ gymAccess: true }, now()),
  );
  const db = await store.getDatabase();
  for (const daysAgo of [28, 21, 14, 7]) {
    const when = new Date(at - daysAgo * 86_400_000).toISOString();
    const flat = record(daysAgo, id, Array<SetSpec>(4).fill([5, 185, 2]));
    await db.put('workouts', { ...flat, id: `b${daysAgo}`, startedAt: when, completedAt: when });
  }
  await store.hydrate();
  const session = () => store.getSnapshot().session!;
  const lift = () => allEntries(session().workout.blocks).find((entry) => entry.exerciseId === id);
  const working = () => lift()?.sets.filter((set) => set.kind === 'working') ?? [];
  /** Trains the day's plan, the lift where it was (`stands`), or well past what its target asks. */
  const train = async (stands = true) => {
    if (session().status === 'preview') await store.startWorkout();
    for (const entry of allEntries(session().workout.blocks)) {
      for (const set of entry.sets) {
        at += 60_000;
        // The lift stays where it is in its own range, so its route stays open.
        const own = entry.exerciseId === id && set.kind === 'working';
        const flat = own && stands && set.targetReps[1] === 6;
        await store.logSet(entry.id, set.index, {
          weight: flat ? 185 : (set.targetWeight ?? 20) + (own && !stands ? 30 : 0),
          reps: flat ? 5 : own && !stands ? set.targetReps[1] : set.targetReps[0],
          rir: 2,
        });
      }
    }
    await store.finishWorkout(null);
    await store.flushPendingWork();
    return store.getSnapshot().history.at(-1)!;
  };
  /** Trains on until a day plans the lift. */
  const nextTime = async (training = true) => {
    for (let day = 0; day < 14; day += 1) {
      do at += 86_400_000;
      while (![1, 2, 4, 5].includes(new Date(at).getUTCDay()));
      store.dismissCompletion();
      store.refreshSession();
      if (lift()) return;
      if (training) await train();
    }
    throw new Error(`no ${id}`);
  };
  if (!lift()) await nextTime(id !== BENCH);
  return { store, factory, storage, now, session, lift, working, train, nextTime };
}

const setMore = (entryId: string, exerciseId = BENCH): Change => ({
  kind: 'recalibrate',
  trigger: { type: 'sets', entryId, workingDelta: 1, tried: true },
  label: 'Add a working set for 2 sessions',
  route: { exerciseId, step: 3, baselineE1rm: 227, volumeFirst: true },
});
const range = (entryId: string, reps: [number, number]): Change => ({
  kind: 'recalibrate',
  trigger: { type: 'rep-range', entryId, reps, tried: true },
  label: `Shift to ${reps[0]}-${reps[1]} reps for 2 sessions`,
  route: { exerciseId: BENCH, step: 0, baselineE1rm: 227, reps },
});
const signal = { source: 'stall: route', exerciseId: BENCH, headline: 'Stalled' };
const STEP = 'The coach’s step being tried here: one set more.';

describe('a set more, tried', () => {
  it('is in the two sessions that judge it, and in none after', async () => {
    const gym = await openStalled(SQUAT);
    const before = gym.working().length;
    await gym.store.takeCoachChange(setMore(gym.lift()!.id, SQUAT), signal);
    expect(gym.working()).toHaveLength(before + 1);
    expect(givenOn(gym.lift()!)).toEqual({ own: 0, coach: 1, week: 0 });
    // The plan made again for another of the day's settings keeps it, and once.
    await gym.store.setCoachFocus('calves');
    expect(gym.working()).toHaveLength(before + 1);
    expect(gym.lift()?.progression?.evidence.filter((one) => one === STEP)).toHaveLength(1);
    const first = await gym.train();
    // The coach's set is no wish of the lifter's own; the session says it had it.
    const squat = first.entries.find((entry) => entry.exerciseId === SQUAT);
    expect(squat?.own).toBeUndefined();
    expect(squat?.tried).toBe(true);

    await gym.nextTime();
    expect(ownSettings(SQUAT, gym.store.getSnapshot().readHistory).trial).toEqual({
      sets: 1,
      left: 1,
    });
    expect(givenOn(gym.lift()!).coach).toBe(1);
    expect(gym.lift()?.progression?.evidence).toContain(STEP);
    await gym.train();
    await gym.nextTime();
    expect(ownSettings(SQUAT, gym.store.getSnapshot().readHistory)).toEqual({});
    expect(givenOn(gym.lift()!).coach).toBe(0);
    expect(gym.lift()?.progression?.evidence).not.toContain(STEP);
  }, 60_000);

  it('is in the two of a bench press too, whose push days fill the triceps’ day', async () => {
    const gym = await openStalled();
    await gym.store.takeCoachChange(setMore(gym.lift()!.id), signal);
    const had = [givenOn(gym.lift()!).coach];
    for (let session = 0; session < 2; session += 1) {
      await gym.train();
      await gym.nextTime();
      had.push(givenOn(gym.lift()!).coach);
    }
    expect(had).toEqual([1, 1, 0]);
  }, 60_000);

  it('comes off a day made easier, and is none of its sessions; back to plan, it is back', async () => {
    const gym = await openStalled(SQUAT);
    const before = gym.working().length;
    await gym.store.takeCoachChange(setMore(gym.lift()!.id, SQUAT), signal);
    await gym.store.recalibrate({ type: 'intensity', direction: 'easier' });
    expect(gym.working().length).toBeLessThanOrEqual(before);
    expect(gym.lift()?.progression?.evidence).not.toContain(STEP);
    const [saved] = (await gym.train()).entries.filter((entry) => entry.exerciseId === SQUAT);
    expect(saved?.tried).toBeUndefined();
    // Two sessions of it are still to come.
    await gym.nextTime();
    expect(ownSettings(SQUAT, gym.store.getSnapshot().readHistory).trial?.left).toBe(2);
    expect(givenOn(gym.lift()!).coach).toBe(1);
  }, 60_000);

  it('runs a usual day over by a few minutes where it has no room, and no short one', async () => {
    const gym = await openStalled();
    const before = gym.working().length;
    const { estimatedMinutes } = gym.session().workout.duration;
    expect(estimatedMinutes).toBeGreaterThan(58);
    await gym.store.takeCoachChange(setMore(gym.lift()!.id), signal);
    expect(gym.working()).toHaveLength(before + 1);
    const { duration } = gym.session().workout;
    expect(duration.estimatedMinutes).toBeGreaterThan(61);
    expect(duration.estimatedMinutes).toBeLessThanOrEqual(65);
    await gym.store.undoRecalibration();
    await gym.store.setDurationChoice(45);
    const short = gym.working().length;
    expect(await gym.store.takeCoachChange(setMore(gym.lift()!.id), signal)).toMatchObject({
      ok: false,
      error: 'Today has no room for a set more of Barbell Bench Press.',
    });
    expect(gym.store.getSnapshot().coachRoutes.routes[BENCH]?.applied ?? []).toEqual([]);
    expect(gym.working()).toHaveLength(short);
  });

  it('goes with its Undo, from the lift’s next sessions too, and is on offer again', async () => {
    const gym = await openStalled();
    const before = gym.working().length;
    await gym.store.takeCoachChange(setMore(gym.lift()!.id), signal);
    expect(gym.store.getSnapshot().coachRoutes.routes[BENCH]?.applied).toHaveLength(1);
    await gym.store.undoRecalibration();
    await gym.store.flushPendingWork();
    expect(gym.working()).toHaveLength(before);
    expect(gym.store.getSnapshot().coachRoutes.routes[BENCH]?.applied).toEqual([]);
    expect(ownSettings(BENCH, gym.store.getSnapshot().readHistory)).toEqual({});
    // Saved as undone: the app opened again has no step either.
    const reopened = createTestStore({
      factory: gym.factory,
      storage: gym.storage,
      now: gym.now,
    });
    await reopened.store.hydrate();
    expect(reopened.store.getSnapshot().coachRoutes.routes[BENCH]?.applied).toEqual([]);
  });

  it('is taken back by its Undo after the app is opened again', async () => {
    const gym = await openStalled();
    await gym.store.takeCoachChange(setMore(gym.lift()!.id), signal);
    const { store } = createTestStore({
      factory: gym.factory,
      storage: gym.storage,
      now: gym.now,
    });
    await store.hydrate();
    expect(store.getSnapshot().coachRoutes.routes[BENCH]?.applied).toHaveLength(1);
    await store.undoRecalibration();
    expect(store.getSnapshot().coachRoutes.routes[BENCH]?.applied).toEqual([]);
  });
});

describe('a step taken past one the day had no room for', () => {
  it('gives that one back with its Undo, after the app is opened again too', async () => {
    const gym = await openStalled();
    const { route, ...step } = range(gym.lift()!.id, [6, 10]);
    await gym.store.takeCoachChange({ ...step, route: { ...route!, volumeFirst: true } }, signal);
    const routeOf = (store: typeof gym.store) => store.getSnapshot().coachRoutes.routes[BENCH];
    expect(routeOf(gym.store)).toMatchObject({ step: 0, volumeFirst: true });
    await gym.store.flushPendingWork();
    const { store } = createTestStore({
      factory: gym.factory,
      storage: gym.storage,
      now: gym.now,
    });
    await store.hydrate();
    for (const one of [gym.store, store]) {
      await one.undoRecalibration();
      expect(routeOf(one)).toMatchObject({ step: 3, applied: [] });
    }
  });
});

describe('a step that ends its route', () => {
  it('says at the finish what the next plan asks: the range it was tried at ended with it', async () => {
    const gym = await openStalled();
    const step = range(gym.lift()!.id, [8, 12]);
    const route = { ...step.route!, baselineE1rm: 215 };
    await gym.store.takeCoachChange({ ...step, route }, signal);
    await gym.train(false);
    const { coachRoutes, session } = gym.store.getSnapshot();
    expect(coachRoutes.routes[BENCH]).toBeUndefined();
    const line = session!.completion!.nextTargets.find((one) =>
      one.startsWith('Barbell Bench Press'),
    );
    await gym.nextTime();
    const [first] = gym.working();
    expect(first!.targetReps).toEqual([4, 6]);
    expect(line).toContain(`${first!.targetWeight} lb × 4-6`);
  }, 60_000);
});

describe('a variation for four weeks', () => {
  it('taken back by its Undo, takes its step back with it: the coach may offer it again', async () => {
    const gym = await openStalled('lateral-raise');
    const raise = gym.lift()!;
    const before = gym.store.getSnapshot().coachRoutes;
    await gym.store.takeCoachSwap({
      kind: 'lasting-swap',
      entryId: raise.id,
      exerciseId: 'cable-lateral-raise',
      label: 'Use Cable Lateral Raise for 4 weeks',
      route: { exerciseId: 'lateral-raise', step: 1, baselineE1rm: 70 },
    });
    expect(gym.lift()).toBeUndefined();
    const steps = () =>
      gym.store
        .getSnapshot()
        .coachRoutes.routes['lateral-raise']?.applied.map(({ step }) => step) ?? [];
    expect(steps()).toEqual([1]);
    expect(gym.store.getSnapshot().lastingSwaps).toHaveLength(1);
    await gym.store.undoRecalibration();
    await gym.store.flushPendingWork();
    expect(gym.lift()).toBeDefined();
    expect(gym.store.getSnapshot().lastingSwaps).toEqual([]);
    expect(steps()).toEqual([]);
    // The range before it, passed over for the variation, is on offer again too.
    expect(gym.store.getSnapshot().coachRoutes.routes['lateral-raise']?.step).toBe(0);
    expect(before.routes['lateral-raise']).toBeUndefined();
  }, 60_000);
});

describe('another rep range, tried', () => {
  it('plans the lift at the weight for it, today and the next time, then as before', async () => {
    const gym = await openStalled();
    const heavy = gym.working().map((set) => set.targetWeight!);
    expect(gym.working()[0]?.targetReps).toEqual([4, 6]);
    await gym.store.takeCoachChange(range(gym.lift()!.id, [8, 12]), signal);
    for (const set of gym.working()) expect(set.targetReps).toEqual([8, 12]);
    // Twelve reps of what was done for five would be no set at all.
    expect(Math.max(...gym.working().map((set) => set.targetWeight!))).toBeLessThan(
      Math.min(...heavy) * 0.95,
    );
    expect(gym.lift()?.manual).toBeUndefined();
    const lighter = gym.working()[0]!.targetWeight!;
    await gym.train();
    await gym.nextTime();
    for (const set of gym.working()) expect(set.targetReps).toEqual([8, 12]);
    expect(gym.working()[0]!.targetWeight!).toBeLessThanOrEqual(lighter * 1.1);
    await gym.train();
    await gym.nextTime();
    expect(gym.working()[0]?.targetReps).toEqual([4, 6]);
  }, 60_000);

  it('changes the reps alone where the lift is begun, as a change by hand does', async () => {
    const gym = await openStalled();
    await gym.store.startWorkout();
    const entry = gym.lift()!;
    const [first, second] = gym.working();
    await gym.store.logSet(entry.id, first!.index, { weight: 185, reps: 5, rir: 2 });
    await gym.store.takeCoachChange(range(entry.id, [8, 12]), signal);
    const after = gym.lift()!.sets.find((set) => set.index === second!.index)!;
    expect(after.targetReps).toEqual([8, 12]);
    expect(gym.lift()?.manual?.reps).toBe(true);
  });
});
