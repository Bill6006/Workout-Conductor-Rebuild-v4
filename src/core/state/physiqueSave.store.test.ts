import { describe, expect, it } from 'vitest';
import { MUSCLE_IDS, type MuscleId } from '../../catalog/muscles/muscles';
import type { LastingSwap } from '../../engine/planning/lastingSwaps';
import { todaysNeedOf, weekModel } from '../../engine/planning/weekModel';
import { physiqueEmphasis } from '../../engine/volume/physique';
import { labelsToday, physiqueDayLine } from '../../engine/workout/physiqueDay';
import { allEntries, type SplitOrder } from '../../engine/workout/types';
import { isPhysiqueMoveLine } from '../../engine/workoutGenerator/physiqueMove';
import { at } from '../../test/clockDays';
import { record } from '../../test/records';
import { lifter as weeksLifter, plannedWeeks } from '../../test/physiqueWeeks';
import { TEST_NOW, createTestStore } from '../../test/testStore';
import { createMemoryStorage } from '../storage/localSettings';
import { addLocalDays } from '../time/localDate';
import { createDefaultLocations } from '../validation/location';
import { createDefaultProfile, type UserProfile, type Weekday } from '../validation/profile';
import { profileTrigger } from './appStore';
import { SESSION_KEY, readSession, writeSession } from './session';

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

/** The default lifter: Monday, Tuesday, Thursday and Friday. */
const defaults = weeksLifter();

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
/** A lifter on the defaults on the Tuesday of a fifth week, an upper day, all before it trained. */
async function fourWeeksIn(back = 3) {
  const { days } = plannedWeeks(defaults, 5);
  const today = days[days.length - back]!;
  const handle = createTestStore({ now: () => today.now, minOverlayMs: 0 });
  await handle.store.hydrate();
  await handle.store.completeOnboarding(
    defaults,
    createDefaultLocations({ gymAccess: true }, today.now),
  );
  const db = await handle.store.getDatabase();
  for (const workout of today.before) await db.put('workouts', workout);
  await handle.store.hydrate();
  return handle;
}
type Handle = Awaited<ReturnType<typeof lifter>>;
const session = (handle: Handle) => handle.store.getSnapshot().session!;
const profileOf = (handle: Handle) => handle.store.getSnapshot().profile!;
const targetOf = (handle: Handle, muscle: MuscleId) =>
  session(handle).workout.musclePriorities.find((priority) => priority.muscle === muscle)!
    .weeklyTarget;
/**
 * What today owes each muscle on this profile, as a fresh plan of the day reads it (`weekNeed`): in
 * the split's order the plan holds, unless another is given.
 */
function needFor(
  handle: Handle,
  profile: UserProfile,
  now: string = TEST_NOW,
  order: SplitOrder | null = handle.store.getSnapshot().session?.constraints.splitOrder ?? null,
) {
  const state = handle.store.getSnapshot();
  const week = weekModel({
    profile,
    location: state.locations.find((place) => place.id === profile.currentLocationId),
    history: state.readHistory,
    now,
    resets: state.learnedResets,
    focus: state.coachFocus,
    order,
  });
  const owed: Partial<Record<MuscleId, number>> = {};
  for (const muscle of MUSCLE_IDS) {
    const need = todaysNeedOf(week.muscles[muscle]);
    if (need >= 1) owed[muscle] = Math.round(need * 2) / 2;
  }
  return owed;
}
/** Each lift with its working sets, and the sets the week's need gave it. */
const planOf = (handle: Handle) =>
  allEntries(session(handle).workout.blocks).map((entry) => {
    const working = entry.sets.filter((set) => set.kind === 'working').length;
    const carried = entry.carried
      ? ` (+${entry.carried} ${(entry.carriedFor ?? []).join('/')})`
      : '';
    return `${entry.exerciseId} x${working}${carried}`;
  });

describe('a save of the Physique Goal', () => {
  it('makes today’s plan again on the physique’s weights', async () => {
    const handle = await lifter();
    expect(targetOf(handle, 'lats')).toBe(10);
    const version = session(handle).workout.recalibration.version;

    await handle.store.saveProfile({ ...profileOf(handle), physique: { goal: 'v-taper' } });

    expect(profileOf(handle).physique).toEqual({ goal: 'v-taper' });
    // The week asks more of its muscles, and today is as it was: said, and why.
    expect(session(handle).lastSummary?.headline).toMatch(
      /^Physique goal saved\. No change today: .+\.$/,
    );
    expect(session(handle).workout.recalibration.version).toBeGreaterThan(version);
    expect(targetOf(handle, 'lats')).toBe(13);
    expect(targetOf(handle, 'side-delts')).toBe(13);
    expect(targetOf(handle, 'upper-chest')).toBe(12);
    expect(targetOf(handle, 'quads')).toBe(10);
    // The plan is still the preview of today, under the profile as saved.
    expect(session(handle).status).toBe('preview');
    expect(session(handle).baseKey).toContain(profileOf(handle).updatedAt);
  });

  const GOALS: NonNullable<UserProfile['physique']>[] = [
    { goal: 'v-taper' },
    { goal: 'upper-body' },
    { goal: 'lower-body' },
    { goal: 'custom', emphasis: ['rear-delts', 'calves'] },
  ];
  it.each(GOALS)(
    'says at the switch to $goal why a day stays as it was, and never of one it changed',
    async (physique) => {
      const said: string[] = [];
      // Each day of the fifth week, and the legs' among them.
      for (const back of [4, 3, 2, 1]) {
        const handle = await fourWeeksIn(back);
        const before = planOf(handle);
        await handle.store.saveProfile({ ...profileOf(handle), physique });
        const { workout, lastSummary } = session(handle);
        const line = physiqueDayLine(workout, physiqueEmphasis(profileOf(handle)));
        const same = JSON.stringify(planOf(handle)) === JSON.stringify(before);
        expect(line.startsWith('No change: '), line).toBe(same);
        expect(lastSummary?.headline).toMatch(
          same
            ? /^Physique goal saved\. No change today: /
            : /^Physique goal saved\. Today’s workout: /,
        );
        if (same) {
          expect(lastSummary?.headline).toBe(
            `Physique goal saved. ${line.replace('No change:', 'No change today:')}`,
          );
        }
        said.push(line);
      }
      expect(said.some((line) => line.startsWith('No change: '))).toBe(true);
    },
  );

  it('says so where the goal before it had changed the day the same', async () => {
    const handle = await fourWeeksIn();
    await handle.store.saveProfile({ ...profileOf(handle), physique: { goal: 'v-taper' } });
    const lifts = planOf(handle);
    // The two muscles the V-taper asks the most for, on their own.
    await handle.store.saveProfile({
      ...profileOf(handle),
      physique: { goal: 'custom', emphasis: ['side-delts', 'lats'] },
    });
    expect(planOf(handle)).toEqual(lifts);
    expect(session(handle).lastSummary?.headline).toBe(
      'Physique goal saved. Today’s workout stays the same: this goal asks the same of it.',
    );
    // And back on none, where the day had none of either: nothing to explain.
    const legs = await fourWeeksIn(4);
    await legs.store.saveProfile({ ...profileOf(legs), physique: { goal: 'v-taper' } });
    await legs.store.saveProfile({ ...profileOf(legs), physique: { goal: 'balanced' } });
    expect(session(legs).lastSummary?.headline).toBe(
      'Physique goal saved. Today’s workout stays the same.',
    );
  });

  it('says a day goes back to the goals’ own plan where the one before had changed it', async () => {
    const handle = await fourWeeksIn();
    const own = planOf(handle);
    await handle.store.saveProfile({ ...profileOf(handle), physique: { goal: 'v-taper' } });
    expect(session(handle).lastSummary?.headline).toMatch(
      /^Physique goal saved\. Today’s workout: .+\.$/,
    );
    await handle.store.saveProfile({ ...profileOf(handle), physique: { goal: 'lower-body' } });
    expect(planOf(handle)).toEqual(own);
    expect(session(handle).lastSummary?.headline).toMatch(
      /^Physique goal saved\. Today is back to your goals’ own plan: .+\.$/,
    );
    expect(physiqueDayLine(session(handle).workout, physiqueEmphasis(profileOf(handle)))).toMatch(
      /^No change: /,
    );
  });

  it('claims none of what a workout was begun with for a goal chosen since', async () => {
    const handle = await fourWeeksIn();
    const { store } = handle;
    const line = () =>
      physiqueDayLine(session(handle).workout, physiqueEmphasis(profileOf(handle)));
    const none = 'No change: this workout is already under way.';
    await store.saveProfile({ ...profileOf(handle), physique: { goal: 'v-taper' } });
    store.startWorkout();
    for (const entry of allEntries(session(handle).workout.blocks)) {
      for (const set of entry.sets) {
        await store.logSet(entry.id, set.index, {
          weight: set.targetWeight ?? 20,
          reps: set.targetReps[0],
          rir: 2,
        });
      }
    }
    const given = line();
    expect(given).toMatch(/^\+\d sets? for side delts/);
    const lifts = planOf(handle);
    // Through Balanced too, which has no line of its own.
    for (const physique of [
      { goal: 'lower-body' },
      { goal: 'balanced' },
      { goal: 'custom', emphasis: ['calves'] },
    ] satisfies UserProfile['physique'][]) {
      await store.saveProfile({ ...profileOf(handle), physique });
      expect(planOf(handle)).toEqual(lifts);
      const own = physique.goal === 'balanced';
      expect(session(handle).lastSummary?.headline).toBe(
        `Physique goal saved. ${own ? 'Today’s workout stays the same.' : none.replace('change', 'change today')}`,
      );
      if (!own) expect(line()).toBe(none);
    }
    // Back on the V-taper, they are its own again.
    await store.saveProfile({ ...profileOf(handle), physique: { goal: 'v-taper' } });
    expect(line()).toBe(given);
  });

  it('says today what the goal changed, and after its Undo that the day is from before it', async () => {
    const handle = await fourWeeksIn();
    const line = () =>
      physiqueDayLine(session(handle).workout, physiqueEmphasis(profileOf(handle)));
    await handle.store.saveProfile({ ...profileOf(handle), physique: { goal: 'v-taper' } });
    expect(session(handle).workout.physiqueShift).toBeDefined();
    expect(line()).toMatch(/^\+\d sets? for /);

    // Another goal, and its Undo: the day is the V-taper's again, and none of it is this one's.
    await handle.store.saveProfile({ ...profileOf(handle), physique: { goal: 'lower-body' } });
    await handle.store.undoRecalibration();
    expect(profileOf(handle).physique).toEqual({ goal: 'lower-body' });
    expect(session(handle).workout.physiqueShift).toBeDefined();
    expect(line()).toBe('No change: it was planned before you chose this goal.');
    const { workout } = session(handle);
    expect(labelsToday(workout, physiqueEmphasis(profileOf(handle)))).toEqual(
      workout.ownPriorities,
    );
  });

  it('leaves a saved workout as it was saved, and says so', async () => {
    const handle = await fourWeeksIn();
    await handle.store.saveProfile({ ...profileOf(handle), physique: { goal: 'v-taper' } });
    const lifts = planOf(handle);
    const saved = await handle.store.saveCurrentWorkout('Mine');
    expect(handle.store.loadSavedWorkout(saved.id)).toBe('loaded');
    expect(planOf(handle)).toEqual(lifts);
    const { workout } = session(handle);
    expect(physiqueDayLine(workout, physiqueEmphasis(profileOf(handle)))).toBe(
      'No change: a saved workout stays as you saved it.',
    );
    // What the goal of its own day changed of it stays with it, for the split's choice to read.
    expect(workout.physiqueShift).toBeDefined();

    // Nor does a goal chosen since change what was saved under another.
    await handle.store.saveProfile({ ...profileOf(handle), physique: { goal: 'lower-body' } });
    handle.store.loadSavedWorkout(saved.id);
    expect(physiqueDayLine(session(handle).workout, physiqueEmphasis(profileOf(handle)))).toBe(
      'No change: a saved workout stays as you saved it.',
    );

    // With no goal to build toward, nothing is said of one.
    await handle.store.saveProfile({ ...profileOf(handle), physique: undefined });
    handle.store.loadSavedWorkout(saved.id);
    expect(session(handle).workout.physiqueStill).toBeUndefined();
  });

  it('gives the week ahead today’s workout as it stands, on a day of the plan alone', async () => {
    const handle = await fourWeeksIn();
    const { store } = handle;
    const { workout, duration, constraints } = session(handle);
    expect(store.todayPlanned()).toEqual({
      workout,
      order: constraints.splitOrder ?? null,
      length: duration,
    });
    await store.recalibrate({ type: 'duration', choice: 45 });
    expect(store.todayPlanned()?.length).toBe(45);
    // Rested with a fever, today is trained by nobody.
    await store.recalibrate({
      type: 'readiness',
      readiness: {
        energy: 3,
        soreness: 1,
        sleep: 3,
        motivation: 3,
        jointDiscomfort: [],
        timePressure: false,
        illness: 'body',
      },
    });
    expect(store.todayPlanned()).toBeNull();
    // The day before is off the plan: its workout is an extra one.
    const { days } = plannedWeeks(defaults, 1);
    let now = addLocalDays(days[1]!.now, 1);
    const off = createTestStore({ now: () => now, minOverlayMs: 0 });
    await off.store.hydrate();
    await off.store.completeOnboarding(
      defaults,
      createDefaultLocations({ gymAccess: true }, days[0]!.now),
    );
    expect(off.store.getSnapshot().session).not.toBeNull();
    expect(off.store.todayPlanned()).toBeNull();
    // Left open past midnight, the screen still has the day before's workout: Thursday has its own.
    now = days[2]!.now;
    expect(off.store.todayPlanned()).toBeNull();
  });

  it('leaves nothing behind: back on Balanced, today is the plan the goals alone gave', async () => {
    // The last of the phone steps: a lifter on the defaults, through the V-taper and a Custom
    // emphasis, and back. Four weeks in, the arms have sets to spare, and both change the day's plan.
    const handle = await fourWeeksIn();
    const lifts = planOf(handle);
    const { carry } = session(handle).constraints;
    await handle.store.saveProfile({ ...profileOf(handle), physique: { goal: 'v-taper' } });
    expect(planOf(handle)).not.toEqual(lifts);
    const picks: MuscleId[] = ['chest', 'lats', 'quads', 'glutes', 'calves', 'obliques'];
    for (let count = 1; count <= picks.length; count += 1) {
      await handle.store.saveProfile({
        ...profileOf(handle),
        physique: { goal: 'custom', emphasis: picks.slice(0, count) },
      });
    }
    expect(planOf(handle)).not.toEqual(lifts);
    // The picks stay with the profile, and ask nothing while Balanced is chosen.
    await handle.store.saveProfile({
      ...profileOf(handle),
      physique: { goal: 'balanced', emphasis: picks },
    });
    expect(planOf(handle)).toEqual(lifts);
    expect(session(handle).constraints.carry).toEqual(carry);
    expect(session(handle).workout.explanation.fittingSteps.filter(isPhysiqueMoveLine)).toEqual([]);
  });

  it('changes nothing of a first day: with no week trained, no muscle has a set to spare', async () => {
    const TUESDAY = at(8, 9);
    const handle = createTestStore({ now: () => TUESDAY, minOverlayMs: 0 });
    await handle.store.hydrate();
    await handle.store.completeOnboarding(
      createDefaultProfile(TUESDAY),
      createDefaultLocations({ gymAccess: true }, TUESDAY),
    );
    const lifts = planOf(handle);
    await handle.store.saveProfile({ ...profileOf(handle), physique: { goal: 'v-taper' } });
    expect(targetOf(handle, 'lats')).toBeGreaterThan(10);
    expect(planOf(handle)).toEqual(lifts);
    expect(session(handle).workout.physiqueShift).toBeUndefined();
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

  it('keeps the need as it was for a save that changes no physique, as it always has', async () => {
    // The second review: reading the need again for every save changed plans with no physique.
    const handle = await lifter();
    const before = session(handle).constraints.carry;
    await handle.store.saveProfile({
      ...profileOf(handle),
      goals: { primary: 'bigger-arms', secondary: 'none' },
    });
    expect(targetOf(handle, 'biceps')).toBe(16);
    expect(session(handle).constraints.carry).toEqual(before);
    expect(session(handle).lastSummary?.headline).not.toContain('Physique goal');
  });

  it('carries no need onto a day off the plan', async () => {
    // The default schedule does not tick Wednesday: the day's plan is a catch-up, which is built
    // from the week already.
    const handle = await lifter({ ...base, schedule });
    expect(session(handle).constraints.catchUp?.kind).toBe('catch-up');
    await handle.store.saveProfile({ ...profileOf(handle), physique: { goal: 'v-taper' } });
    expect(session(handle).constraints.catchUp?.kind).toBe('catch-up');
    expect(physiqueDayLine(session(handle).workout, physiqueEmphasis(profileOf(handle)))).toBe(
      'No change: an extra workout fills what your week still lacks.',
    );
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
    ).toBe(6);
  });
});

describe('a save that moves the targets and something else', () => {
  // The review: a save is named by the first thing it finds changed (the place, then one
  // technique, then the rest), and the need was read again only for a save named "profile". Setup
  // run again, or two edits inside one save, moved the targets under a need read before them.
  it('reads the need again when the same save turns one technique off', async () => {
    const handle = await lifter();
    const before = session(handle).constraints.carry;
    const profile = profileOf(handle);
    const next: UserProfile = {
      ...profile,
      physique: { goal: 'v-taper' },
      techniques: { ...profile.techniques, supersets: !profile.techniques.supersets },
    };
    expect(profileTrigger(profile, next)).toEqual({
      type: 'technique',
      technique: 'supersets',
      physique: true,
    });

    await handle.store.saveProfile(next);

    expect(profileOf(handle).physique).toEqual({ goal: 'v-taper' });
    expect(profileOf(handle).techniques.supersets).toBe(!profile.techniques.supersets);
    expect(targetOf(handle, 'lats')).toBe(13);
    expect(needFor(handle, profileOf(handle))).not.toEqual(before);
    expect(session(handle).constraints.carry).toEqual(needFor(handle, profileOf(handle)));
  });

  it('reads the need again when the same save moves the place', async () => {
    const handle = await lifter();
    const profile = profileOf(handle);
    const other = handle.store
      .getSnapshot()
      .locations.find((place) => place.id !== profile.currentLocationId)!;
    const next: UserProfile = {
      ...profile,
      physique: { goal: 'v-taper' },
      currentLocationId: other.id,
    };
    expect(profileTrigger(profile, next)).toEqual({ type: 'location', physique: true });

    await handle.store.saveProfile(next);

    expect(profileOf(handle).currentLocationId).toBe(other.id);
    expect(targetOf(handle, 'side-delts')).toBe(13);
    expect(session(handle).constraints.carry).toEqual(needFor(handle, profileOf(handle)));
  });

  it('reads the need again when setup is run again with a physique, a goal and a technique changed', async () => {
    const handle = await lifter();
    const before = session(handle).constraints.carry;
    const profile = profileOf(handle);
    const result = await handle.store.completeOnboarding(
      {
        ...profile,
        goals: { primary: 'bigger-arms', secondary: 'none' },
        techniques: { ...profile.techniques, dropSets: !profile.techniques.dropSets },
        physique: { goal: 'v-taper' },
      },
      handle.store.getSnapshot().locations,
    );
    expect(result).toBe('saved');
    expect(targetOf(handle, 'biceps')).toBe(17);
    expect(needFor(handle, profileOf(handle))).not.toEqual(before);
    expect(session(handle).constraints.carry).toEqual(needFor(handle, profileOf(handle)));
  });

  it('keeps the need when setup is run again with no physique changed, as it always has', async () => {
    const handle = await lifter();
    const before = session(handle).constraints.carry;
    const profile = profileOf(handle);
    await handle.store.completeOnboarding(
      {
        ...profile,
        goals: { primary: 'bigger-arms', secondary: 'none' },
        techniques: { ...profile.techniques, dropSets: !profile.techniques.dropSets },
      },
      handle.store.getSnapshot().locations,
    );
    expect(session(handle).constraints.carry).toEqual(before);
  });

  it('plans the day the same whether the two changes land in one save or in two', async () => {
    // A 75-minute lifter: the session has minutes spare, so the need the plan carries decides sets.
    const roomy: UserProfile = {
      ...base,
      schedule: { ...base.schedule, typicalDurationMinutes: 75 },
    };
    const two = await lifter(roomy);
    const first = profileOf(two);
    await two.store.saveProfile({
      ...first,
      techniques: { ...first.techniques, supersets: false },
    });
    await two.store.saveProfile({ ...profileOf(two), physique: { goal: 'v-taper' } });

    const one = await lifter(roomy);
    const profile = profileOf(one);
    await one.store.saveProfile({
      ...profile,
      techniques: { ...profile.techniques, supersets: false },
      physique: { goal: 'v-taper' },
    });

    const stamped = (value: UserProfile) => ({ ...value, updatedAt: '' });
    expect(stamped(profileOf(one))).toEqual(stamped(profileOf(two)));
    expect(session(one).workout.templateId).toBe(session(two).workout.templateId);
    expect(planOf(one)).toEqual(planOf(two));
  });
});

describe('what reading the need again leaves alone', () => {
  it('a copy loaded keeps what it has: a Physique Goal saved reads no need onto it', async () => {
    const handle = await lifter();
    const saved = await handle.store.saveCurrentWorkout('Mine');
    expect(handle.store.loadSavedWorkout(saved.id)).toBe('loaded');
    expect(session(handle).constraints.carry).toBeUndefined();

    await handle.store.saveProfile({ ...profileOf(handle), physique: { goal: 'v-taper' } });

    expect(session(handle).constraints.dayChoices).toBeDefined();
    expect(session(handle).constraints.carry).toBeUndefined();
  });

  it('a deload week carries none through a Physique Goal saved', async () => {
    const handle = await lifter();
    await handle.store.planDeloadWeek({
      recommended: true,
      window: {
        startsAt: new Date(Date.parse(TEST_NOW) - DAY).toISOString(),
        endsAt: new Date(Date.parse(TEST_NOW) + 6 * DAY).toISOString(),
      },
      reasons: ['Fatigue high (score 5).'],
    });
    expect(session(handle).constraints.deload).not.toBeNull();

    await handle.store.saveProfile({ ...profileOf(handle), physique: { goal: 'v-taper' } });

    expect(session(handle).constraints.deload).not.toBeNull();
    expect(session(handle).constraints.carry).toBeUndefined();
  });

  it('a save that takes today off the plan drops the need the plan carried', async () => {
    const handle = await lifter();
    expect(session(handle).constraints.carry).toBeDefined();

    await handle.store.saveProfile({
      ...profileOf(handle),
      schedule: {
        ...profileOf(handle).schedule,
        availableDays: ['mon', 'tue', 'thu', 'fri'],
        weeklyFrequency: 4,
      },
      physique: { goal: 'v-taper' },
    });

    expect(session(handle).constraints.catchUp?.kind).toBe('catch-up');
    expect(session(handle).constraints.carry).toBeUndefined();
  });

  it('reads the need in the split’s order just read', async () => {
    const MONDAY = at(7, 9);
    const days: Weekday[] = ['mon', 'tue', 'thu'];
    const handle = createTestStore({ now: () => MONDAY, minOverlayMs: 0 });
    await handle.store.hydrate();
    await handle.store.completeOnboarding(
      {
        ...createDefaultProfile(MONDAY),
        bodyweight: 185,
        schedule: {
          ...createDefaultProfile(MONDAY).schedule,
          availableDays: days,
          weeklyFrequency: days.length,
        },
      },
      createDefaultLocations({ gymAccess: true }, MONDAY),
    );
    expect(session(handle).constraints.splitOrder).toBeDefined();

    // A save that makes the plan again and leaves the order standing: a physique chosen.
    await handle.store.saveProfile({ ...profileOf(handle), physique: { goal: 'v-taper' } });

    const order = session(handle).constraints.splitOrder ?? null;
    expect(order).not.toBeNull();
    const inOrder = needFor(handle, profileOf(handle), MONDAY, order);
    expect(inOrder).not.toEqual(needFor(handle, profileOf(handle), MONDAY, null));
    expect(session(handle).constraints.carry).toEqual(inOrder);
  });
});

describe('Undo after a save of the Physique Goal', () => {
  it('puts the plan back, and reads the need on the profile as it stands', async () => {
    // The review: Undo gave back the need read on the old targets with the old plan, and the next
    // rebuild planned on the physique's weights with it.
    const handle = await lifter();
    const before = session(handle).constraints.carry;
    const lifts = planOf(handle);

    await handle.store.saveProfile({ ...profileOf(handle), physique: { goal: 'v-taper' } });
    expect(session(handle).constraints.carry).not.toEqual(before);
    expect(session(handle).previous?.physique).toBe(true);

    await handle.store.undoRecalibration();
    // The profile stays as saved, and the plan is the one from before it.
    expect(profileOf(handle).physique).toEqual({ goal: 'v-taper' });
    expect(planOf(handle)).toEqual(lifts);
    expect(session(handle).constraints.carry).toEqual(needFor(handle, profileOf(handle)));

    expect((await handle.store.setDurationChoice(45))?.ok).toBe(true);
    expect(targetOf(handle, 'lats')).toBe(13);
    expect(session(handle).constraints.carry).toEqual(needFor(handle, profileOf(handle)));
  });

  it('keeps its mark with the session stored, and reads a mark it does not know as none', async () => {
    const handle = await lifter();
    await handle.store.saveProfile({ ...profileOf(handle), physique: { goal: 'v-taper' } });
    const storage = createMemoryStorage();
    writeSession(session(handle), storage);
    expect(readSession(storage)?.previous?.physique).toBe(true);
    const stored = JSON.parse(storage.getItem(SESSION_KEY) ?? '{}') as {
      previous: Record<string, unknown>;
    };
    storage.setItem(
      SESSION_KEY,
      JSON.stringify({ ...stored, previous: { ...stored.previous, physique: 'yes' } }),
    );
    const read = readSession(storage);
    expect(read).not.toBeNull();
    expect(read?.previous?.workout).toEqual(session(handle).previous?.workout);
    expect(read?.previous?.physique).toBeUndefined();
  });

  it('puts the need back with the plan after a save that changes no physique, as it always has', async () => {
    const handle = await lifter();
    const before = session(handle).constraints.carry;
    await handle.store.saveProfile({
      ...profileOf(handle),
      goals: { primary: 'bigger-arms', secondary: 'none' },
    });
    expect(session(handle).previous?.physique).toBeUndefined();
    await handle.store.undoRecalibration();
    expect(session(handle).constraints.carry).toEqual(before);
  });
});

describe('which saves make the plan again', () => {
  const profile = base;

  it('a physique chosen, changed or taken off does', () => {
    const taper: UserProfile = { ...profile, physique: { goal: 'v-taper' } };
    const changed = { type: 'profile', physique: true };
    expect(profileTrigger(profile, taper)).toEqual(changed);
    expect(profileTrigger(taper, { ...profile, physique: { goal: 'upper-body' } })).toEqual(
      changed,
    );
    expect(profileTrigger(taper, profile)).toEqual(changed);
    expect(
      profileTrigger(
        { ...profile, physique: { goal: 'custom', emphasis: ['lats'] } },
        { ...profile, physique: { goal: 'custom', emphasis: ['lats', 'calves'] } },
      ),
    ).toEqual(changed);
    // A save that changes something else and no physique is named as it always was.
    expect(profileTrigger(profile, { ...profile, age: 41 })).toEqual({ type: 'profile' });
    expect(
      profileTrigger(taper, { ...taper, techniques: { ...taper.techniques, circuits: true } }),
    ).toEqual({ type: 'technique', technique: 'circuits' });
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

describe('Undo of a swap kept for four weeks', () => {
  // The second review: Undo read the need again before the kept swaps were put back, so the plan
  // carried a need for a week with the swap it took back.
  /** What today owes each muscle with these kept swaps, as the store's `weekNeed` reads it. */
  function needWith(handle: Handle, swaps: readonly LastingSwap[]) {
    const state = handle.store.getSnapshot();
    const profile = state.profile!;
    const week = weekModel({
      profile,
      location: state.locations.find((place) => place.id === profile.currentLocationId),
      history: state.readHistory,
      now: TEST_NOW,
      resets: state.learnedResets,
      focus: state.coachFocus,
      swaps,
      order: state.session?.constraints.splitOrder ?? null,
    });
    const owed: Partial<Record<MuscleId, number>> = {};
    for (const muscle of MUSCLE_IDS) {
      const need = todaysNeedOf(week.muscles[muscle]);
      if (need >= 1) owed[muscle] = Math.round(need * 2) / 2;
    }
    return owed;
  }
  async function keptAndUndone(handle: Handle) {
    const chin = allEntries(session(handle).workout.blocks).find(
      (entry) => entry.exerciseId === 'chin-up',
    )!;
    expect(chin).toBeDefined();
    expect((await handle.store.swapExercise(chin.id, 'lat-pulldown', true))?.ok).toBe(true);
    expect(handle.store.getSnapshot().lastingSwaps).toHaveLength(1);
    await handle.store.undoRecalibration();
    expect(handle.store.getSnapshot().lastingSwaps).toEqual([]);
  }

  for (const [label, profile] of [
    ['Balanced', base],
    ['the V-taper', { ...base, physique: { goal: 'v-taper' as const } }],
  ] as const) {
    it(`puts back the need read without the swap, on ${label}`, async () => {
      const handle = await lifter(profile);
      expect(session(handle).constraints.carry).toEqual(needWith(handle, []));
      await keptAndUndone(handle);
      expect(session(handle).constraints.carry).toEqual(needWith(handle, []));
    });

    it(`then plans as a lifter who never swapped, on ${label}`, async () => {
      const roomy: UserProfile = {
        ...profile,
        schedule: { ...profile.schedule, typicalDurationMinutes: 75 },
      };
      const plain = await lifter(roomy);
      expect((await plain.store.setDurationChoice(45))?.ok).toBe(true);
      expect((await plain.store.setDurationChoice('default'))?.ok).toBe(true);
      const handle = await lifter(roomy);
      await keptAndUndone(handle);
      expect((await handle.store.setDurationChoice(45))?.ok).toBe(true);
      expect((await handle.store.setDurationChoice('default'))?.ok).toBe(true);
      expect(planOf(handle)).toEqual(planOf(plain));
    });
  }
});
