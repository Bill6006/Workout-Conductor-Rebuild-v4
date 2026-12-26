import { beforeAll, describe, expect, it } from 'vitest';
import type { Readiness, SessionConstraints } from '../../engine/recalibration/types';
import { allEntries, type WorkoutEntry } from '../../engine/workout/types';
import { RECORD_NOW, record } from '../../test/records';
import { TEST_NOW, createTestStore } from '../../test/testStore';
import { createDefaultLocations } from '../validation/location';
import { createDefaultProfile } from '../validation/profile';
import { ownChangesOf, restKey, type PlannedFrom } from './ownMarks';
import type { WorkoutSession } from './session';

/**
 * Which days say anything of the lifter's own preferences (docs/research/adaptive-learning.md, Your
 * own changes): the same workout, with a set added, a lift swapped, one skipped and one left out for
 * comfort, on a day as it comes and on each day that is not. Every workout here is made up.
 */

let session: WorkoutSession;
let from: PlannedFrom;
/** The lifts of the plan by what was done with each. */
let more: { id: string; exerciseId: string };
let away: { swapped: string; to: string; skipped: string; sore: string; for: string };

beforeAll(async () => {
  const { store } = createTestStore();
  await store.hydrate();
  await store.completeOnboarding(
    createDefaultProfile(TEST_NOW),
    createDefaultLocations({ gymAccess: true }, TEST_NOW),
  );
  const lifts = () => allEntries(store.getSnapshot().session!.workout.blocks);
  const [first, second, third, fourth] = lifts();
  await store.recalibrate({ type: 'sets', entryId: first!.id, workingDelta: 1 });
  more = { id: first!.id, exerciseId: first!.exerciseId };
  const other = 'machine-chest-press';
  expect((await store.swapExercise(second!.id, other))?.ok).toBe(true);
  await store.recalibrate({ type: 'skip', entryId: third!.id });
  await store.recalibrate({ type: 'uncomfortable', entryId: fourth!.id });
  const came = lifts().find((entry) => entry.replacedFrom === fourth!.exerciseId)!;
  away = {
    swapped: second!.exerciseId,
    to: other,
    skipped: third!.exerciseId,
    sore: fourth!.exerciseId,
    for: came.exerciseId,
  };
  await store.startWorkout();
  for (const entry of lifts()) {
    for (const set of entry.sets) {
      await store.logSet(entry.id, set.index, { weight: 20, reps: set.targetReps[0], rir: 2 });
    }
  }
  session = store.getSnapshot().session!;
  from = { profile: store.getSnapshot().profile!, history: [] };
});

const said = (
  change: Partial<SessionConstraints> = {},
  over: Partial<WorkoutSession> = {},
  endedEarly = false,
) => {
  const day = { ...session, ...over, constraints: { ...session.constraints, ...change } };
  const { marks, turnedAway } = ownChangesOf(day, from, TEST_NOW, endedEarly);
  return { mark: marks.get(more.id), away: turnedAway };
};
/** The workout with a lift of it changed. */
const withLift = (exerciseId: string, over: (entry: WorkoutEntry) => Partial<WorkoutEntry>) => ({
  ...session.workout,
  blocks: session.workout.blocks.map((block) => ({
    ...block,
    entries: block.entries.map((entry) =>
      entry.exerciseId === exerciseId ? { ...entry, ...over(entry) } : entry,
    ),
  })),
});
const liftOf = (exerciseId: string) =>
  allEntries(session.workout.blocks).find((entry) => entry.exerciseId === exerciseId)!;
const sore = () => ({ exerciseId: away.sore, why: 'comfort', for: away.for });

const window = { startsAt: TEST_NOW, endsAt: '2026-09-09T12:00:00.000Z' };
const fine: Readiness = {
  energy: 4,
  soreness: 2,
  sleep: 4,
  motivation: 4,
  jointDiscomfort: [],
  timePressure: false,
};

describe('a day as it comes', () => {
  it('says each change made on it', () => {
    expect(said().mark).toEqual({ sets: 1 });
    expect(said().away).toEqual([
      { exerciseId: away.swapped, why: 'swap', for: away.to },
      { exerciseId: away.skipped, why: 'skip' },
      sore(),
    ]);
  });

  it('is one with a check-in as good as any other, and one longer than the default', () => {
    expect(said({ readiness: fine }).mark).toEqual({ sets: 1 });
    expect(said({ readiness: fine }).away).toHaveLength(3);
    expect(said({}, { duration: 45 }).mark).toBeUndefined();
    const short = {
      ...from.profile,
      schedule: { ...from.profile.schedule, typicalDurationMinutes: 45 },
    };
    const at45 = { ...session, duration: 45 as const };
    const read = ownChangesOf(at45, { ...from, profile: short }, TEST_NOW, false);
    expect(read.marks.get(more.id)).toEqual({ sets: 1 });
  });

  it('says nothing of a lift skipped where the workout was ended early, and all of the rest', () => {
    const { marks, turnedAway } = ownChangesOf(session, from, TEST_NOW, true);
    expect(marks.get(more.id)).toEqual({ sets: 1 });
    expect(turnedAway.map(({ why }) => why)).toEqual(['swap', 'comfort']);
  });
});

describe('a day of its own', () => {
  const days: [string, Partial<SessionConstraints>][] = [
    ['made easier', { intensity: -1 }],
    ['made harder', { intensity: 1 }],
    ['of a hard start', { badStart: true }],
    ['lighter for a muscle', { lighter: ['chest'] }],
    ['in a deload week', { deload: window }],
    ['with an end time', { endBy: '2026-09-02T13:00:00.000Z' }],
    ['with a sore joint', { painJoints: ['shoulder'] }],
    ['short of time', { readiness: { ...fine, timePressure: true } }],
    ['of a low check-in', { readiness: { ...fine, sleep: 2 } }],
    ['from a saved copy', { dayChoices: {} }],
    [
      'off the plan',
      { catchUp: { kind: 'second', muscles: [], sitOut: [] } as SessionConstraints['catchUp'] },
    ],
  ];

  it.each(days)('%s says nothing but what was left out for comfort', (_, change) => {
    expect(said(change)).toEqual({ mark: undefined, away: [sore()] });
  });

  it('keeps a setting in force as it was: it is no session without it', () => {
    const own = { rest: 30 };
    const history = [16, 9, 2].map((day) => {
      const logged = record(day, more.exerciseId, [[5, 100, 2]]);
      return { ...logged, entries: logged.entries.map((entry) => ({ ...entry, own })) };
    });
    const read = (change: Partial<SessionConstraints>) =>
      ownChangesOf(
        { ...session, constraints: { ...session.constraints, ...change } },
        { ...from, history },
        RECORD_NOW,
        false,
      ).marks.get(more.id);
    expect(read({})).toEqual({ rest: 30, sets: 1 });
    expect(read({ intensity: 1 })).toEqual(own);
    // A lift never done says nothing, not even that it stands.
    const sets = session.completed.sets.filter((set) => set.entryId !== more.id);
    const undone = { ...session, completed: { ...session.completed, sets } };
    const { marks } = ownChangesOf(undone, { ...from, history }, RECORD_NOW, false);
    expect(marks.get(more.id)).toBeUndefined();
  });
});

describe('a lift turned away', () => {
  it('is none that was trained in the workout after all, or that nothing trained came in for', () => {
    const undone = (exerciseId: string) => ({
      ...session.completed,
      sets: session.completed.sets.filter((set) => set.exerciseId !== exerciseId),
    });
    // The one swapped in was not lifted: the lift was dropped, not swapped.
    const swaps = said({}, { completed: undone(away.to) }).away;
    expect(swaps.map(({ exerciseId }) => exerciseId)).toEqual([away.skipped, away.sore]);
    expect(said({}, { completed: undone(away.for) }).away.at(-1)).toEqual({
      exerciseId: away.sore,
      why: 'comfort',
    });
    // Skipped once and picked up again: it was trained.
    const again = said({ leftOut: [{ exerciseId: more.exerciseId, why: 'skip' }] }).away;
    expect(again.map(({ exerciseId }) => exerciseId)).toEqual([away.swapped]);
  });

  it('is one skipped for the lifts after it, never one skipped on the way out', () => {
    const skipped = (before: string[] | undefined) =>
      said({
        leftOut: [{ exerciseId: 'face-pull', why: 'skip', ...(before ? { before } : {}) }],
      }).away.some(({ exerciseId }) => exerciseId === 'face-pull');
    expect(skipped([more.id])).toBe(true);
    // Those after it were not trained either, or there was none.
    expect(skipped(['never-done'])).toBe(false);
    expect(skipped([])).toBe(false);
    expect(skipped(undefined)).toBe(false);
  });

  it('is one left out for comfort after a set of it too: it hurt all the same', () => {
    const { away: left } = said({ leftOut: [{ exerciseId: more.exerciseId, why: 'comfort' }] });
    expect(left).toContainEqual({ exerciseId: more.exerciseId, why: 'comfort' });
  });

  it('is the lift a kept swap had put there, once the plan’s own is swapped back, a set of it done', () => {
    const swapped = { swappedAway: [more.exerciseId] };
    const back = withLift(away.to, () => ({ replacedFrom: more.exerciseId }));
    const forIt = { exerciseId: more.exerciseId, why: 'swap', for: away.to };
    expect(said(swapped, { workout: back }).away).not.toContainEqual(forIt);
    const stood = {
      ...back,
      blocks: back.blocks.map((block) => ({
        ...block,
        entries: block.entries.map((entry) =>
          entry.id === more.id ? { ...entry, standsFor: away.to } : entry,
        ),
      })),
    };
    expect(said(swapped, { workout: stood }).away).toContainEqual(forIt);
  });

  it('is no swap of theirs where the lift they took was left out in turn, and the app picked one', () => {
    const leftOut = session.constraints.leftOut ?? [];
    const swaps = (extra: NonNullable<SessionConstraints['leftOut']>) =>
      said({ leftOut: [...leftOut, ...extra] }).away.filter(({ why }) => why === 'swap');
    expect(swaps([])).toHaveLength(1);
    expect(swaps([{ exerciseId: 'dip', why: 'comfort', cameFor: away.swapped }])).toEqual([]);
  });
});

describe('a lift’s own settings', () => {
  const entryOf = (over: Partial<WorkoutEntry>) => withLift(more.exerciseId, () => over);

  it('are not read from a lift to push, one stopped part done, or one never done', () => {
    expect(said({}, { workout: entryOf({ push: 'natural' }) }).mark).toBeUndefined();
    expect(said({}, { workout: entryOf({ stopped: {} as WorkoutEntry['stopped'] }) }).mark).toBe(
      undefined,
    );
    const none = session.completed.sets.filter((set) => set.entryId !== more.id);
    expect(said({}, { completed: { ...session.completed, sets: none } }).mark).toBeUndefined();
  });

  it('stand through a session of it stopped part done, or pushed', () => {
    const own = { sets: 1 };
    const history = [16, 9, 2].map((day) => {
      const logged = record(day, more.exerciseId, [[5, 100, 2]]);
      return { ...logged, entries: logged.entries.map((entry) => ({ ...entry, own })) };
    });
    const read = (over: Partial<WorkoutEntry>) =>
      ownChangesOf(
        { ...session, workout: entryOf(over) },
        { ...from, history },
        RECORD_NOW,
        false,
      ).marks.get(more.id);
    expect(read({ push: 'natural' })).toEqual(own);
    expect(read({ stopped: {} as WorkoutEntry['stopped'] })).toEqual(own);
  });

  it('are not read from a set taken off on the way out', () => {
    // Shown the plan's own, and one of them taken off, where the day of this file added one.
    const { manual, sets } = liftOf(more.exerciseId);
    const shown = sets.filter((set) => set.kind === 'working').slice(0, -1);
    const given = { own: 0, coach: 0, week: 0 };
    const off = entryOf({
      sets: shown.slice(0, -1),
      manual: { ...manual, from: { sets: shown.length, given } },
    });
    expect(said({}, { workout: off }).mark).toEqual({ sets: -1 });
    expect(said({}, { workout: off }, true).mark).toBeUndefined();
    // One added and done on a day ended early was wanted all the same.
    expect(said({}, {}, true).mark).toEqual({ sets: 1 });
  });

  it('are the range most of its sets were done at, not the last one’s alone', () => {
    const at = (
      reps: readonly [number, number],
      which: (index: number, all: number) => boolean,
    ) => {
      const workout = withLift(away.to, (entry) => {
        const count = entry.sets.length;
        return {
          role: 'isolation',
          manual: { ...entry.manual, from: { reps: entry.sets.at(-1)!.targetReps } },
          sets: entry.sets.map((set, index) =>
            which(index, count) ? { ...set, targetReps: [reps[0], reps[1]] } : set,
          ),
        };
      });
      const { marks } = ownChangesOf({ ...session, workout }, from, TEST_NOW, false);
      return marks.get(liftOf(away.to).id);
    };
    expect(at([20, 30], (index, all) => index === all - 1)).toBeUndefined();
    expect(at([20, 30], () => true)).toMatchObject({ reps: [20, 30] });
    expect(at([20, 30], (index) => index > 0)).toMatchObject({ reps: [20, 30] });
  });

  it('count a set added only once it is done', () => {
    const working = allEntries(session.workout.blocks)
      .find((entry) => entry.id === more.id)!
      .sets.filter((set) => set.kind === 'working');
    const last = working.at(-1)!.index;
    const without = session.completed.sets.map((set) =>
      set.entryId === more.id && set.setIndex === last ? { ...set, skipped: true } : set,
    );
    expect(said({}, { completed: { ...session.completed, sets: without } }).mark).toBeUndefined();
  });

  it('read the rests between its own sets, not the one after its last, nor those of a pair', () => {
    const working = allEntries(session.workout.blocks)
      .find((entry) => entry.id === more.id)!
      .sets.filter((set) => set.kind === 'working');
    const taps = (indexes: number[]) =>
      Object.fromEntries(indexes.map((index) => [restKey(more.id, index), 30]));
    const all = working.map((set) => set.index);
    expect(said({}, { restTaps: taps(all.slice(0, -1)) }).mark).toEqual({ sets: 1, rest: 30 });
    expect(said({}, { restTaps: taps(all.slice(-1)) }).mark).toEqual({ sets: 1 });
    // Two of the four between its sets are not most of them, the one after the last as well.
    expect(all).toHaveLength(5);
    const [first, second, third, , last] = all as [number, number, number, number, number];
    expect(said({}, { restTaps: taps([first, second, last]) }).mark).toEqual({ sets: 1 });
    expect(said({}, { restTaps: taps([first, second, third]) }).mark).toEqual({
      sets: 1,
      rest: 30,
    });
    const paired = {
      ...session.workout,
      blocks: session.workout.blocks.map((block) => ({ ...block, kind: 'superset' as const })),
    };
    expect(said({}, { restTaps: taps(all), workout: paired }).mark).toEqual({ sets: 1 });
  });
});
