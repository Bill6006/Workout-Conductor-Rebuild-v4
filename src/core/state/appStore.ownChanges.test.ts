import { describe, expect, it } from 'vitest';
import { requireExercise } from '../../catalog/exercises/catalog';
import type { CoachAction } from '../../engine/coach/coachConductor';
import { leftOutOften } from '../../engine/planning/turnedAway';
import { ownSettings, type OwnMark } from '../../engine/progression/ownSettings';
import { ruleFor } from '../../engine/progression/roles';
import { allEntries, givenOn, type WorkoutEntry } from '../../engine/workout/types';
import { createTestStore } from '../../test/testStore';
import { createDefaultLocations } from '../validation/location';
import { createDefaultProfile } from '../validation/profile';
import type { CompletionSummary } from './session';

/**
 * What the lifter keeps changing by hand, learned through the app itself
 * (docs/research/adaptive-learning.md, Your own changes): plan, change, train, save, and plan again,
 * over weeks. Every workout here is made up.
 */

const PUSHDOWN = 'cable-triceps-pushdown';
const PRESS = 'dumbbell-shoulder-press';
// Less suited than the pushdown: picked by the lifter, never by the plan.
const DIP = 'bench-dip';
const FIRST = Date.parse('2026-08-31T17:00:00.000Z');
const TICKED = [1, 2, 4, 5];

type Gym = Awaited<ReturnType<typeof openGym>>;

/** A lifter on the default schedule, and a clock that goes from one ticked day to the next. */
async function openGym() {
  let at = FIRST - 86_400_000;
  const now = () => new Date(at).toISOString();
  const { store } = createTestStore({ now });
  await store.hydrate();
  await store.completeOnboarding(
    createDefaultProfile(now()),
    createDefaultLocations({ gymAccess: true }, now()),
  );
  const session = () => {
    const open = store.getSnapshot().session;
    if (!open) throw new Error('no session');
    return open;
  };
  const lifts = () => allEntries(session().workout.blocks);
  const lift = (id: string): WorkoutEntry | undefined =>
    lifts().find((entry) => entry.exerciseId === id);
  /** The next ticked day's plan, on the screen. */
  const nextDay = () => {
    do at += 86_400_000;
    while (!TICKED.includes(new Date(at).getUTCDay()));
    store.dismissCompletion();
    store.refreshSession();
  };
  /** Today trained as planned, each rest changed as said. */
  const train = async (restBy: (id: string) => number = () => 0): Promise<CompletionSummary> => {
    if (session().status === 'preview') await store.startWorkout();
    for (const entry of lifts()) {
      for (const set of entry.sets) {
        at += 60_000;
        await store.logSet(entry.id, set.index, {
          weight: set.targetWeight ?? 20,
          reps: set.targetReps[0],
          rir: set.targetRir ?? 2,
        });
        const change = set.kind === 'working' ? restBy(entry.exerciseId) : 0;
        if (change !== 0) store.adjustRest(change);
      }
    }
    const summary = await store.finishWorkout(null);
    await store.flushPendingWork();
    return summary;
  };
  const saved = (id: string) =>
    store
      .getSnapshot()
      .history.flatMap((record) => record.entries)
      .filter((entry) => entry.exerciseId === id)
      .map((entry) => entry.own);
  return { store, session, lifts, lift, nextDay, train, saved };
}

const working = (entry: WorkoutEntry | undefined) =>
  entry?.sets.filter((set) => set.kind === 'working') ?? [];

/** Trains on until the lift has been in the plan `times` more, changing it by hand each time. */
async function changing(
  gym: Gym,
  id: string,
  times: number,
  change: (entry: WorkoutEntry) => Promise<unknown>,
  restBy?: (id: string) => number,
): Promise<CompletionSummary> {
  let summary: CompletionSummary | null = null;
  for (let left = times; left > 0;) {
    gym.nextDay();
    const entry = gym.lift(id);
    if (entry) {
      await change(entry);
      left -= 1;
    }
    summary = await gym.train(restBy);
  }
  return summary!;
}

/** Trains on until a day plans the lift, in the place of `standsFor` where one is named. */
async function untilPlanned(gym: Gym, id: string, standsFor?: string): Promise<WorkoutEntry> {
  for (let day = 0; day < 12; day += 1) {
    gym.nextDay();
    const entry = gym.lift(id);
    if (entry && (standsFor === undefined || entry.standsFor === standsFor)) return entry;
    await gym.train();
  }
  throw new Error(`${id} never planned`);
}

const inForce = (gym: Gym, id: string) => ownSettings(id, gym.store.getSnapshot().readHistory);

describe('sets the lifter keeps adding', () => {
  it('are in its plan once it is a habit, said so, and gone the first time they come off', async () => {
    const gym = await openGym();
    const add = (entry: WorkoutEntry) =>
      gym.store.recalibrate({ type: 'sets', entryId: entry.id, workingDelta: 1 });
    await changing(gym, PUSHDOWN, 2, add);
    expect(inForce(gym, PUSHDOWN)).toEqual({});
    // Each is one more than the plan's own count for it, whatever the week's need had added.
    const rule = () => {
      const { profile, readHistory } = gym.store.getSnapshot();
      return ruleFor(requireExercise(PUSHDOWN), 'isolation', profile!, readHistory);
    };
    for (let more = 0; more < 6 && inForce(gym, PUSHDOWN).sets === undefined; more += 1) {
      await changing(gym, PUSHDOWN, 1, add);
    }
    expect(inForce(gym, PUSHDOWN).sets).toBeGreaterThan(0);
    const planned = await untilPlanned(gym, PUSHDOWN);
    const own = inForce(gym, PUSHDOWN).sets!;
    // Over the rule's sets and those the week's need gave it, and marked as theirs.
    const given = givenOn(planned);
    expect(given).toMatchObject({ own, coach: 0 });
    expect(planned.carried).toBe(own + given.week);
    expect(working(planned)).toHaveLength(Math.min(5, rule().sets + own + given.week));
    expect(planned.manual).toBeUndefined();
    expect(planned.progression?.evidence[0]).toMatch(/^You keep adding (a set|2 sets) here/);
    // Left as it is, it is saved again, and stands.
    await gym.train();
    expect(gym.saved(PUSHDOWN).at(-1)).toEqual({ sets: own });
    // Taken off by hand, the plan's own count is back the next time: no setting, for more or for fewer.
    await changing(gym, PUSHDOWN, 1, async (entry) => {
      for (let off = own; off > 0; off -= 1) {
        await gym.store.recalibrate({ type: 'sets', entryId: entry.id, workingDelta: -1 });
      }
    });
    expect(gym.saved(PUSHDOWN).at(-1)).toBeUndefined();
    expect(inForce(gym, PUSHDOWN)).toEqual({});
    expect(givenOn(await untilPlanned(gym, PUSHDOWN)).own).toBe(0);
  }, 60_000);

  it('count from what the plan showed before the first of them, however many were tapped', async () => {
    const gym = await openGym();
    let shown = 0;
    await changing(gym, PUSHDOWN, 1, async (entry) => {
      shown = working(entry).length;
      for (let more = 0; more < 2; more += 1) {
        await gym.store.recalibrate({ type: 'sets', entryId: entry.id, workingDelta: 1 });
      }
    });
    const { profile, readHistory } = gym.store.getSnapshot();
    const { sets } = ruleFor(requireExercise(PUSHDOWN), 'isolation', profile!, readHistory);
    expect(shown).toBe(sets);
    expect(gym.saved(PUSHDOWN).at(-1)).toEqual({ sets: 2 });
  }, 60_000);

  it("say nothing on a day of its own: shorter, harder, or a saved workout's", async () => {
    const gym = await openGym();
    const last = async (change: () => Promise<unknown>) => {
      const entry = await untilPlanned(gym, PUSHDOWN);
      await change();
      const now = gym.lift(PUSHDOWN) ?? entry;
      await gym.store.recalibrate({ type: 'sets', entryId: now.id, workingDelta: 1 });
      expect(gym.lift(PUSHDOWN)?.manual?.from?.sets).toBeGreaterThan(0);
      await gym.train();
      return gym.saved(PUSHDOWN).at(-1);
    };
    const { store } = gym;
    expect(await last(() => Promise.resolve())).toEqual({ sets: 1 });
    expect(
      await last(() => store.recalibrate({ type: 'intensity', direction: 'harder' })),
    ).toBeUndefined();
    expect(await last(() => store.recalibrate({ type: 'duration', choice: 45 }))).toBeUndefined();
    let copy = '';
    expect(
      await last(async () => {
        copy = (await store.saveCurrentWorkout('Arms')).id;
        expect(store.loadSavedWorkout(copy)).toBe('loaded');
      }),
    ).toBeUndefined();
  }, 60_000);
});

describe('a rep range the lifter keeps setting', () => {
  it('is what the lift is planned in, its load for it, and a main lift keeps its own', async () => {
    const gym = await openGym();
    const set = (entry: WorkoutEntry) =>
      gym.store.recalibrate({ type: 'rep-range', entryId: entry.id, reps: [6, 9] });
    for (let more = 0; more < 8 && !inForce(gym, PUSHDOWN).reps; more += 1) {
      await changing(gym, PUSHDOWN, 1, set);
    }
    expect(inForce(gym, PUSHDOWN).reps?.to).toEqual([6, 9]);
    const planned = await untilPlanned(gym, PUSHDOWN);
    for (const one of working(planned)) expect(one.targetReps).toEqual([6, 9]);
    expect(planned.progression?.evidence.at(-1)).toMatch(/^You keep setting 6–9 here/);
  }, 60_000);
});

describe('a coach’s card for the day', () => {
  type Change = Extract<CoachAction, { kind: 'recalibrate' }>;
  const signal = { source: 'a card', exerciseId: PUSHDOWN, headline: 'A set more today' };

  it('is no setting of theirs, however often it is taken', async () => {
    const gym = await openGym();
    const take = async (entry: WorkoutEntry) => {
      const { sets } = entry;
      for (const trigger of [
        { type: 'sets', entryId: entry.id, workingDelta: 1 },
        { type: 'rep-range', entryId: entry.id, reps: [6, 9] },
      ] satisfies Change['trigger'][]) {
        await gym.store.takeCoachChange({ kind: 'recalibrate', trigger, label: 'Take it' }, signal);
      }
      expect(gym.lift(PUSHDOWN)?.sets.length).toBe(sets.length + 1);
    };
    await changing(gym, PUSHDOWN, 6, take);
    expect(gym.saved(PUSHDOWN).filter(Boolean)).toEqual([]);
    expect(inForce(gym, PUSHDOWN)).toEqual({});
    // A set of their own on the same day is one, and the card's no part of it.
    await changing(gym, PUSHDOWN, 1, async (entry) => {
      await take(entry);
      await gym.store.recalibrate({ type: 'sets', entryId: entry.id, workingDelta: 1 });
    });
    expect(gym.saved(PUSHDOWN).at(-1)).toEqual({ sets: 1 });
  }, 60_000);
});

describe('a rest the lifter keeps changing', () => {
  it('is where the timer starts between the sets of that lift, and nowhere else', async () => {
    const gym = await openGym();
    // The shoulder press has a row of its own here; the pushdown shares one, whose rests are the pair's.
    const longer = (id: string) => (id === PRESS || id === PUSHDOWN ? 30 : 0);
    for (let more = 0; more < 8 && inForce(gym, PRESS).rest === undefined; more += 1) {
      await changing(gym, PRESS, 1, () => Promise.resolve(), longer);
    }
    expect(inForce(gym, PRESS)).toEqual({ rest: 30 });
    expect(inForce(gym, PUSHDOWN)).toEqual({});
    const planned = await untilPlanned(gym, PRESS);
    await gym.store.startWorkout();
    const rests: Record<string, number[]> = {};
    for (const entry of gym.lifts()) {
      for (const one of entry.sets) {
        await gym.store.logSet(entry.id, one.index, {
          weight: one.targetWeight ?? 20,
          reps: one.targetReps[0],
          rir: 2,
        });
        const rest = gym.session().rest;
        if (one.kind === 'working' && rest) {
          (rests[entry.exerciseId] ??= []).push(rest.seconds - entry.restSeconds);
        }
      }
    }
    const between = working(planned).length - 1;
    expect(rests[PRESS]!.slice(0, between)).toEqual(Array(between).fill(30));
    expect(rests[PRESS]!.slice(between).every((seconds) => seconds <= 0)).toBe(true);
    for (const [id, over] of Object.entries(rests)) {
      if (id !== PRESS) expect(over.every((seconds) => seconds <= 0)).toBe(true);
    }
    // Untouched, it is saved again: the timer's own start is no tap.
    await gym.store.finishWorkout(null);
    expect(gym.saved(PRESS).at(-1)).toEqual({ rest: 30 } satisfies OwnMark);

    // Short of time, the timer runs the plan's own rest.
    gym.nextDay();
    while (!gym.lift(PRESS)) {
      await gym.train();
      gym.nextDay();
    }
    await gym.store.setDurationChoice(45);
    const short = gym.lift(PRESS)!;
    expect(inForce(gym, PRESS).rest).toBe(30);
    await gym.store.startWorkout();
    const [first] = working(short);
    for (const entry of gym.lifts().slice(0, gym.lifts().indexOf(short) + 1)) {
      for (const one of entry.sets) {
        if (entry === short && one.index > first!.index) break;
        await gym.store.logSet(entry.id, one.index, { weight: 20, reps: 10, rir: 2 });
      }
    }
    expect(gym.session().rest).toMatchObject({ entryId: short.id, seconds: short.restSeconds });
  }, 60_000);

  it('counts a set logged again once: the rest after it is set anew', async () => {
    const gym = await openGym();
    const press = await untilPlanned(gym, PRESS);
    await gym.store.startWorkout();
    const [first] = working(press);
    const done = { weight: 20, reps: 10, rir: 2 };
    const taps = () => Object.values(gym.session().restTaps ?? {});
    await gym.store.logSet(press.id, first!.index, done);
    gym.store.adjustRest(30);
    expect(taps()).toEqual([30]);
    gym.store.undoLastSet();
    expect(taps()).toEqual([]);
    await gym.store.logSet(press.id, first!.index, done);
    gym.store.adjustRest(30);
    expect(taps()).toEqual([30]);
    gym.store.deleteLoggedSet(press.id, first!.index);
    expect(taps()).toEqual([]);
  }, 60_000);
});

describe('a lift the lifter keeps swapping for the same one', () => {
  const swap = (gym: Gym) => (entry: WorkoutEntry) =>
    gym.store.swapExercise(entry.id, DIP).then((result) => expect(result?.ok).toBe(true));

  /** Swaps it by hand until the app keeps the swap, or eight times. */
  async function untilKept(gym: Gym): Promise<{ summary: CompletionSummary; times: number }> {
    for (let times = 1; times <= 8; times += 1) {
      const summary = await changing(gym, PUSHDOWN, 1, swap(gym));
      if (gym.store.getSnapshot().lastingSwaps.length > 0) return { summary, times };
    }
    throw new Error('never kept');
  }

  it('is kept for them, said so at the finish, and planned from then on', async () => {
    const gym = await openGym();
    const { summary, times } = await untilKept(gym);
    expect(times).toBeGreaterThanOrEqual(3);
    expect(summary.nextImplication).toContain(
      `You swapped Cable Triceps Pushdown for ${requireExercise(DIP).name} ${times} times in a row, so the plan does it for you for the next 12 weeks.`,
    );
    const [kept] = gym.store.getSnapshot().lastingSwaps;
    expect(kept).toMatchObject({ from: PUSHDOWN, to: DIP, learned: true });
    await untilPlanned(gym, DIP, PUSHDOWN);
    expect(gym.lift(PUSHDOWN)).toBeUndefined();
    expect(gym.session().workout.explanation.reasons).toContain(
      `${requireExercise(DIP).name} in place of Cable Triceps Pushdown, the swap you keep making.`,
    );
    // Stopped on the Plan tab, the plan's own lift is back at once.
    await gym.store.stopLastingSwap(PUSHDOWN);
    expect(gym.lift(PUSHDOWN)).toBeDefined();
  }, 60_000);

  it('keeps its place in the plan for its weeks, and ends once they swap back by hand', async () => {
    const gym = await openGym();
    await untilKept(gym);
    const from = gym.session().createdAt;
    let done = 0;
    let days = 0;
    for (; Date.parse(gym.session().createdAt) - Date.parse(from) < 42 * 86_400_000; days += 1) {
      gym.nextDay();
      expect(gym.lift(PUSHDOWN)).toBeUndefined();
      if (gym.lift(DIP)?.standsFor === PUSHDOWN) done += 1;
      await gym.train();
    }
    // Six weeks on it is still the plan's own turn for the lift, not one the rotation has let go.
    expect(done).toBeGreaterThanOrEqual(6);
    expect(gym.store.getSnapshot().lastingSwaps).toHaveLength(1);
    const planned = await untilPlanned(gym, DIP, PUSHDOWN);
    expect((await gym.store.swapExercise(planned.id, PUSHDOWN))?.ok).toBe(true);
    await gym.train();
    expect(gym.store.getSnapshot().lastingSwaps).toEqual([]);
    expect(await untilPlanned(gym, PUSHDOWN)).toMatchObject({ exerciseId: PUSHDOWN });
  }, 60_000);

  it('goes with a reset of the changes, and one they chose to keep stays', async () => {
    const gym = await openGym();
    await untilKept(gym);
    gym.nextDay();
    const curl = gym.lifts().find((entry) => entry.exerciseId.includes('curl'));
    if (curl) {
      const other = curl.exerciseId === 'dumbbell-curl' ? 'cable-curl' : 'dumbbell-curl';
      expect((await gym.store.swapExercise(curl.id, other, true))?.ok).toBe(true);
    }
    const chosen = gym.store.getSnapshot().lastingSwaps.filter((one) => !one.learned);
    await gym.store.resetLearned('changes');
    expect(gym.store.getSnapshot().lastingSwaps).toEqual(chosen);
    // The swaps before the reset say nothing more: one more by hand keeps nothing.
    await changing(gym, PUSHDOWN, 1, swap(gym));
    expect(gym.store.getSnapshot().lastingSwaps).toEqual(chosen);
  }, 60_000);
});

describe('a lift the lifter keeps leaving out', () => {
  const out = (gym: Gym, id: string) =>
    gym.store
      .getSnapshot()
      .history.flatMap((record) => record.turnedAway ?? [])
      .filter((away) => away.exerciseId === id);

  it('gives way to another in its place once it is a habit', async () => {
    const gym = await openGym();
    const id = 'lateral-raise';
    const givesWay = () => {
      const { readHistory, session } = gym.store.getSnapshot();
      return leftOutOften(id, readHistory, session!.createdAt) !== null;
    };
    let times = 0;
    while (times < 10 && !givesWay()) {
      await changing(gym, id, 1, (entry) =>
        gym.store.recalibrate({ type: 'skip', entryId: entry.id }),
      );
      times += 1;
    }
    expect(times).toBeGreaterThanOrEqual(3);
    expect(out(gym, id)).toEqual(Array(times).fill({ exerciseId: id, why: 'skip' }));
    // Its next days have another lift for the same work, never the same one skipped again.
    const raises: string[] = [];
    for (let day = 0; day < 6; day += 1) {
      gym.nextDay();
      expect(gym.lift(id)).toBeUndefined();
      raises.push(
        ...gym
          .lifts()
          .filter((entry) =>
            requireExercise(entry.exerciseId).primaryMuscles.includes('side-delts'),
          )
          .map((entry) => entry.exerciseId),
      );
      await gym.train();
    }
    expect(raises.length).toBeGreaterThan(0);
  }, 60_000);

  it('is not one skipped as the last of the day, nor on a day ended early', async () => {
    const gym = await openGym();
    gym.nextDay();
    const last = gym.lifts().at(-1)!;
    await gym.store.recalibrate({ type: 'skip', entryId: last.id });
    await gym.train();
    expect(out(gym, last.exerciseId)).toEqual([]);
    gym.nextDay();
    const [first] = gym.lifts();
    await gym.store.recalibrate({ type: 'skip', entryId: first!.id });
    await gym.store.startWorkout();
    const next = gym.lifts()[0]!;
    await gym.store.logSet(next.id, next.sets[0]!.index, { weight: 20, reps: 8, rir: 2 });
    await gym.store.finishWorkout(null, { endedEarly: true });
    expect(out(gym, first!.exerciseId)).toEqual([]);
    // The lifts after it done before it, it is the last one left.
    gym.nextDay();
    await gym.store.startWorkout();
    const [left, ...others] = gym.lifts();
    for (const entry of others) {
      for (const one of entry.sets) {
        await gym.store.logSet(entry.id, one.index, { weight: 20, reps: 8, rir: 2 });
      }
    }
    await gym.store.recalibrate({ type: 'skip', entryId: left!.id });
    await gym.store.finishWorkout(null);
    expect(out(gym, left!.exerciseId)).toEqual([]);
  }, 60_000);

  it('tells comfort from a swap, and from pain, which has a record of its own', async () => {
    const gym = await openGym();
    gym.nextDay();
    const [a, b, c] = gym.lifts().slice(0, 3);
    await gym.store.recalibrate({ type: 'uncomfortable', entryId: a!.id });
    const cameIn = gym.lifts()[0]!.exerciseId;
    expect(cameIn).not.toBe(a!.exerciseId);
    await gym.store.recalibrate({ type: 'pain', entryId: c!.id, joint: 'shoulder' });
    await gym.train();
    // A day with pain says nothing of a preference; what was uncomfortable was so whatever the day.
    expect(gym.store.getSnapshot().history.at(-1)!.turnedAway).toEqual([
      { exerciseId: a!.exerciseId, why: 'comfort', for: cameIn },
    ]);
    expect(b).toBeDefined();
  }, 60_000);
});
