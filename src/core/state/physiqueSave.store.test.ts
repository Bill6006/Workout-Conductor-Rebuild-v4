import { describe, expect, it } from 'vitest';
import { MUSCLE_IDS, type MuscleId } from '../../catalog/muscles/muscles';
import { todaysNeedOf, weekModel } from '../../engine/planning/weekModel';
import { allEntries } from '../../engine/workout/types';
import { record } from '../../test/records';
import { TEST_NOW, createTestStore } from '../../test/testStore';
import { createDefaultLocations } from '../validation/location';
import { createDefaultProfile, type UserProfile } from '../validation/profile';
import { profileTrigger } from './appStore';

/**
 * The Physique Goal in the store (docs/research/physique-goal.md): a save of it makes today's plan
 * again on the new weights, with the week's need read again, as a fresh plan of the day would be; a
 * workout begun keeps what is logged. TEST_NOW is a Wednesday; the schedule here ticks every
 * weekday. Synthetic data only.
 */

const DAY = 86_400_000;
const schedule = createDefaultProfile(TEST_NOW).schedule;
const base: UserProfile = {
  ...createDefaultProfile(TEST_NOW),
  bodyweight: 185,
  goals: { primary: 'build-muscle', secondary: 'none' },
  schedule: { ...schedule, availableDays: ['mon', 'tue', 'wed', 'thu', 'fri'], weeklyFrequency: 5 },
};

async function lifter(profile: UserProfile = base, options: { factory?: IDBFactory } = {}) {
  const handle = createTestStore({ now: () => TEST_NOW, minOverlayMs: 0, ...options });
  await handle.store.hydrate();
  if (options.factory) return handle;
  await handle.store.completeOnboarding(
    profile,
    createDefaultLocations({ gymAccess: true }, TEST_NOW),
  );
  // Training last week: a lifter with a week to plan.
  const db = await handle.store.getDatabase();
  const when = new Date(Date.parse(TEST_NOW) - 7 * DAY).toISOString();
  await db.put('workouts', {
    ...record(0, 'back-squat', [
      [5, 225, 2],
      [5, 225, 2],
      [5, 225, 2],
    ]),
    id: 'w-last-week',
    startedAt: when,
    completedAt: when,
  });
  await handle.store.hydrate();
  return handle;
}
type Handle = Awaited<ReturnType<typeof lifter>>;
const session = (handle: Handle) => handle.store.getSnapshot().session!;
const profileOf = (handle: Handle) => handle.store.getSnapshot().profile!;
const targetOf = (handle: Handle, muscle: MuscleId) =>
  session(handle).workout.musclePriorities.find((priority) => priority.muscle === muscle)!
    .weeklyTarget;
/** What today owes each muscle on this profile, as a fresh plan of the day reads it. */
function needFor(handle: Handle, profile: UserProfile) {
  const state = handle.store.getSnapshot();
  const week = weekModel({
    profile,
    location: state.locations.find((place) => place.id === profile.currentLocationId),
    history: state.readHistory,
    now: TEST_NOW,
  });
  const owed: Partial<Record<MuscleId, number>> = {};
  for (const muscle of MUSCLE_IDS) {
    const need = todaysNeedOf(week.muscles[muscle]);
    if (need >= 1) owed[muscle] = Math.round(need * 2) / 2;
  }
  return owed;
}

describe('a save of the Physique Goal', () => {
  it('makes today’s plan again on the physique’s weights', async () => {
    const handle = await lifter();
    expect(targetOf(handle, 'lats')).toBe(10);
    const version = session(handle).workout.recalibration.version;

    await handle.store.saveProfile({ ...profileOf(handle), physique: { goal: 'v-taper' } });

    expect(profileOf(handle).physique).toEqual({ goal: 'v-taper' });
    expect(session(handle).lastSummary?.headline).toMatch(/^Rebuilt for your updated profile/);
    expect(session(handle).workout.recalibration.version).toBeGreaterThan(version);
    expect(targetOf(handle, 'lats')).toBe(13);
    expect(targetOf(handle, 'side-delts')).toBe(13);
    expect(targetOf(handle, 'upper-chest')).toBe(12);
    expect(targetOf(handle, 'quads')).toBe(10);
    // The plan is still the preview of today, under the profile as saved.
    expect(session(handle).status).toBe('preview');
    expect(session(handle).baseKey).toContain(profileOf(handle).updatedAt);
  });

  it('reads the week’s need again, on the targets the profile gives now', async () => {
    const handle = await lifter();
    const before = session(handle).constraints.carry;
    expect(before).toEqual(needFor(handle, base));

    await handle.store.saveProfile({ ...profileOf(handle), physique: { goal: 'v-taper' } });
    const shaped = session(handle).constraints.carry;
    expect(shaped).toEqual(needFor(handle, profileOf(handle)));
    // The physique's muscles are owed more than they were; the plan carried the old reading before.
    expect(shaped).not.toEqual(before);
    expect(shaped!['side-delts']!).toBeGreaterThan(before!['side-delts'] ?? 0);
    expect(shaped!.lats!).toBeGreaterThan(before!.lats ?? 0);

    // Back to Balanced: the need is the first reading again, with nothing left of the physique's.
    await handle.store.saveProfile({ ...profileOf(handle), physique: { goal: 'balanced' } });
    expect(session(handle).constraints.carry).toEqual(before);
    expect(targetOf(handle, 'lats')).toBe(10);
    for (const entry of allEntries(session(handle).workout.blocks)) {
      for (const muscle of entry.carriedFor ?? []) {
        expect(before![muscle], `${entry.exerciseId} for ${muscle}`).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('reads the need again for a goal saved too: the targets moved with it', async () => {
    const handle = await lifter();
    await handle.store.saveProfile({
      ...profileOf(handle),
      goals: { primary: 'bigger-arms', secondary: 'none' },
    });
    expect(session(handle).constraints.carry).toEqual(needFor(handle, profileOf(handle)));
    expect(targetOf(handle, 'biceps')).toBe(16);
  });

  it('carries no need onto a day off the plan', async () => {
    // The default schedule does not tick Wednesday: the day's plan is a catch-up, which is built
    // from the week already.
    const handle = await lifter({ ...base, schedule });
    expect(session(handle).constraints.catchUp?.kind).toBe('catch-up');
    await handle.store.saveProfile({ ...profileOf(handle), physique: { goal: 'v-taper' } });
    expect(session(handle).constraints.catchUp?.kind).toBe('catch-up');
    expect(session(handle).constraints.carry).toBeUndefined();
  });

  it('keeps a workout begun: what is logged stays, and its need is not read again', async () => {
    const handle = await lifter();
    handle.store.startWorkout();
    const entry = allEntries(session(handle).workout.blocks)[0]!;
    const set = entry.sets.find((candidate) => candidate.kind === 'working')!;
    await handle.store.logSet(entry.id, set.index, {
      weight: set.targetWeight,
      reps: set.targetReps[0],
      rir: 2,
    });
    const carry = session(handle).constraints.carry;

    await handle.store.saveProfile({ ...profileOf(handle), physique: { goal: 'v-taper' } });

    expect(session(handle).status).toBe('active');
    expect(session(handle).completed.sets).toHaveLength(1);
    const kept = allEntries(session(handle).workout.blocks).find((one) => one.id === entry.id);
    expect(kept?.exerciseId).toBe(entry.exerciseId);
    expect(session(handle).constraints.carry).toEqual(carry);
    // The rest of the workout is planned on the physique's weights from here.
    expect(targetOf(handle, 'lats')).toBe(13);
  });

  it('is stored with the profile and read back as saved', async () => {
    const handle = await lifter();
    await handle.store.saveProfile({
      ...profileOf(handle),
      physique: { goal: 'custom', emphasis: ['lats', 'calves'] },
    });
    const db = await handle.store.getDatabase();
    const stored = await db.get<UserProfile>('profile', 'current');
    expect(stored?.physique).toEqual({ goal: 'custom', emphasis: ['lats', 'calves'] });

    const again = await lifter(base, { factory: handle.factory });
    expect(profileOf(again).physique).toEqual({ goal: 'custom', emphasis: ['lats', 'calves'] });
    expect(
      again.store
        .getSnapshot()
        .session!.workout.musclePriorities.find((priority) => priority.muscle === 'calves')!
        .weeklyTarget,
    ).toBe(8);
  });
});

describe('which saves make the plan again', () => {
  const profile = base;

  it('a physique chosen, changed or taken off does', () => {
    const taper: UserProfile = { ...profile, physique: { goal: 'v-taper' } };
    expect(profileTrigger(profile, taper)).toEqual({ type: 'profile' });
    expect(profileTrigger(taper, { ...profile, physique: { goal: 'upper-body' } })).toEqual({
      type: 'profile',
    });
    expect(profileTrigger(taper, profile)).toEqual({ type: 'profile' });
    expect(
      profileTrigger(
        { ...profile, physique: { goal: 'custom', emphasis: ['lats'] } },
        { ...profile, physique: { goal: 'custom', emphasis: ['lats', 'calves'] } },
      ),
    ).toEqual({ type: 'profile' });
  });

  it('a save that leaves the emphasis as it was does not', () => {
    // Balanced chosen on a profile with none; muscles picked for Custom while Balanced stays
    // chosen; Custom with nothing picked; the same muscles in another order.
    expect(profileTrigger(profile, { ...profile, physique: { goal: 'balanced' } })).toBeNull();
    expect(
      profileTrigger(profile, {
        ...profile,
        physique: { goal: 'balanced', emphasis: ['lats', 'obliques'] },
      }),
    ).toBeNull();
    expect(profileTrigger(profile, { ...profile, physique: { goal: 'custom' } })).toBeNull();
    expect(
      profileTrigger(
        { ...profile, physique: { goal: 'custom', emphasis: ['lats', 'calves'] } },
        { ...profile, physique: { goal: 'custom', emphasis: ['calves', 'lats'] } },
      ),
    ).toBeNull();
    expect(
      profileTrigger(
        { ...profile, physique: { goal: 'v-taper' } },
        { ...profile, physique: { goal: 'v-taper', emphasis: ['abs'] } },
      ),
    ).toBeNull();
  });

  it('keeps the plan as it was through a save that changes no emphasis', async () => {
    const handle = await lifter();
    const version = session(handle).workout.recalibration.version;
    const carry = session(handle).constraints.carry;
    await handle.store.saveProfile({
      ...profileOf(handle),
      physique: { goal: 'balanced', emphasis: ['lats'] },
    });
    expect(session(handle).workout.recalibration.version).toBe(version);
    expect(session(handle).constraints.carry).toEqual(carry);
    expect(session(handle).baseKey).toContain(profileOf(handle).updatedAt);
  });
});
