import { describe, expect, it } from 'vitest';
import type { Joint } from '../../catalog/exercises/exerciseSchema';
import type { MuscleId } from '../../catalog/muscles/muscles';
import { createDefaultLocations } from '../../core/validation/location';
import { createDefaultProfile } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { RECORD_NOW, record } from '../../test/records';
import {
  allEntries,
  isStopped,
  weeksSetsOver,
  withoutStops,
  type GeneratedWorkout,
  type WorkoutEntry,
} from '../workout/types';
import { GeneratedWorkoutSchema } from '../workout/workoutSchema';
import { generateWorkout, sayCarried } from '../workoutGenerator/generate';
import { emptyCompleted, emptyConstraints, planUnderTheEase, recalibrate } from './recalibrate';
import type { CompletedWork, RecalibrationTrigger, SessionConstraints } from './types';

/**
 * What comes in for a lift stopped part done carries on the sets that lift had left, however the day
 * is planned again after it (docs/reports/stand-in-sets.md). The step that gives lifts the sets the
 * week is short of (Maintenance 34) read it as a lift not begun: a lateral raise of five sets, one of
 * them done, stopped for a sore shoulder, had five more after it, and a back squat with one of its
 * four left had two.
 *
 * A 90-minute push day with room for the week's sets: the incline press holds one more than its own
 * three, the cable fly and the lateral raise two more. Synthetic data only.
 */

const base = createDefaultProfile(RECORD_NOW);
const profile = { ...base, schedule: { ...base.schedule, typicalDurationMinutes: 90 } };
const [home, gym] = createDefaultLocations({ gymAccess: true }, RECORD_NOW);
const history: WorkoutRecord[] = [
  'barbell-bench-press',
  'incline-dumbbell-press',
  'dumbbell-shoulder-press',
  'cable-fly',
  'cable-triceps-pushdown',
  'lateral-raise',
  'ez-bar-curl',
].map((id, index) =>
  record(
    16 + index,
    id,
    [
      [10, 60, 2],
      [10, 60, 2],
      [10, 60, 2],
    ],
    [8, 12],
  ),
);

interface State {
  workout: GeneratedWorkout;
  constraints: SessionConstraints;
  completed: CompletedWork;
}
function planned(templateId: string, carry: Partial<Record<MuscleId, number>>): State {
  const workout = generateWorkout({
    profile,
    location: gym!,
    history,
    now: RECORD_NOW,
    duration: 'default',
    constraints: { templateId, carry },
  });
  return { workout, constraints: { ...emptyConstraints(), carry }, completed: emptyCompleted() };
}
const push = planned('push-arms', { 'side-delts': 20, 'upper-chest': 20, chest: 20 });
const lower = planned('lower', { quads: 20, glutes: 20 });

function after(state: State, ...triggers: RecalibrationTrigger[]): State {
  return triggers.reduce((from, trigger) => {
    const result = recalibrate({
      trigger,
      workout: from.workout,
      completed: from.completed,
      lockedEntryIds: [],
      currentEntryId: null,
      duration: trigger.type === 'duration' ? trigger.choice : 'default',
      profile,
      location: trigger.type === 'location' ? home! : gym!,
      loading: { missingPlates: [] },
      history,
      constraints: from.constraints,
      reason: 'test',
      timestamp: RECORD_NOW,
    });
    if (!result.ok) throw new Error(result.error);
    return { ...from, workout: result.workout, constraints: result.constraints };
  }, state);
}

const working = (entry: WorkoutEntry) => entry.sets.filter((set) => set.kind === 'working');
const lift = (state: State, exerciseId: string): WorkoutEntry => {
  const found = allEntries(state.workout.blocks).find((entry) => entry.exerciseId === exerciseId);
  if (!found) throw new Error(`no ${exerciseId}`);
  return found;
};
/** A lift's working sets, those of the week's need after a plus. */
const count = (entry: WorkoutEntry) =>
  `${working(entry).length - (entry.carried ?? 0)}${entry.carried ? `+${entry.carried}` : ''}`;
const countsOf = (workout: GeneratedWorkout) =>
  Object.fromEntries(allEntries(workout.blocks).map((one) => [one.exerciseId, count(one)]));
const counts = (state: State) => countsOf(state.workout);
/** The plan's line for the week's sets, less the minutes its room is told in. */
const shortOf = (workout: GeneratedWorkout) =>
  workout.explanation.reasons.flatMap((line) => {
    const said = /^This week is short of (.*), in the room \d+ min leaves\.$/.exec(line);
    return said ? [said[1]!] : [];
  });
const short = (state: State) => shortOf(state.workout);
/** The first `done` working sets of a lift logged. */
function log(state: State, exerciseId: string, done: number): State {
  const entry = lift(state, exerciseId);
  const sets = working(entry)
    .slice(0, done)
    .map((set) => ({
      entryId: entry.id,
      exerciseId,
      setIndex: set.index,
      kind: set.kind,
      reps: set.targetReps[0],
      weight: set.targetWeight,
      rir: set.targetRir,
      completedAt: RECORD_NOW,
    }));
  return {
    ...state,
    completed: {
      ...state.completed,
      startedAt: RECORD_NOW,
      elapsedSeconds: state.completed.elapsedSeconds + 120 * done,
      sets: [...state.completed.sets, ...sets],
    },
  };
}

/** The last set logged taken back, as Undo does. */
const undo = (state: State): State => ({
  ...state,
  completed: { ...state.completed, sets: state.completed.sets.slice(0, -1) },
});

/** A change that plans the rest of the day again, everything else as it was. */
const REBUILD: RecalibrationTrigger = { type: 'technique', technique: 'supersets' };
const HOME: RecalibrationTrigger = { type: 'location' };
const checkIn = (...jointDiscomfort: Joint[]): RecalibrationTrigger => ({
  type: 'readiness',
  readiness: {
    energy: 3,
    soreness: 2,
    sleep: 3,
    motivation: 3,
    jointDiscomfort,
    timePressure: false,
  },
});
const hurts = (state: State, exerciseId: string, joint: Joint = 'shoulder') =>
  after(state, { type: 'pain', entryId: lift(state, exerciseId).id, joint });

/** The lifts in one place of the plan: those stopped part done, and what came in for them. */
const placeOf = (state: State, slot: number | undefined) =>
  allEntries(state.workout.blocks).filter((entry) => entry.slot === slot);
/** The sets of a place, done and to come; null where nothing stands in for a lift stopped. */
function placeSets(state: State, slot: number | undefined): number | null {
  const place = placeOf(state, slot);
  if (!place.some(isStopped) || place.every(isStopped)) return null;
  return place.reduce((sum, entry) => sum + working(entry).length, 0);
}

/** Every way a lift stopped part done leaves its sets to another, and the day planned again after. */
const WAYS: [string, (state: State, exerciseId: string) => State][] = [
  ['a sore joint, then another plan', (state, id) => after(hurts(state, id), REBUILD)],
  ['a sore joint, then a check-in', (state, id) => after(hurts(state, id), checkIn('shoulder'))],
  [
    'a sore joint, then the plan built twice more',
    (state, id) => after(hurts(state, id), REBUILD, checkIn('shoulder')),
  ],
  [
    'not comfortable, then another plan',
    (state, id) => after(state, { type: 'uncomfortable', entryId: lift(state, id).id }, REBUILD),
  ],
  ['a sore back told in the check-in', (state) => after(state, checkIn('lower-back'))],
  ['the rest of it at home', (state) => after(state, HOME)],
];

describe('what comes in for a lift part done', () => {
  it('the days: week’s sets on four lifts, and none on the rest', () => {
    expect(counts(push)).toEqual({
      'barbell-bench-press': '4',
      'incline-dumbbell-press': '3+1',
      'dumbbell-shoulder-press': '3',
      'cable-fly': '3+2',
      'cable-triceps-pushdown': '3',
      'lateral-raise': '3+2',
      'ez-bar-curl': '3',
    });
    expect(counts(lower)).toMatchObject({
      'back-squat': '4',
      'dumbbell-romanian-deadlift': '3',
      'bulgarian-split-squat': '3+1',
    });
  });

  it.each(WAYS)('carries on the sets that lift had left, no more: %s', (_way, run) => {
    let stoodIn = 0;
    for (const day of [push, lower]) {
      for (const entry of allEntries(day.workout.blocks)) {
        const total = working(entry).length;
        for (let done = 1; done < total; done += 1) {
          const next = run(log(day, entry.exerciseId, done), entry.exerciseId);
          const now = placeSets(next, entry.slot);
          if (now === null) continue;
          stoodIn += 1;
          expect(now, `${entry.exerciseId}, ${done} of ${total} done`).toBe(total);
        }
      }
    }
    expect(stoodIn).toBeGreaterThan(3);
  });

  it('has no more in a shorter session, and may have fewer', () => {
    const short: RecalibrationTrigger = { type: 'duration', choice: 45 };
    const now = (id: string, done: number) =>
      placeSets(after(hurts(log(push, id, done), id), short), lift(push, id).slot);
    expect([1, 2, 3, 4].map((done) => now('lateral-raise', done))).toEqual([3, 4, 5, 5]);
    // A lift the week gave nothing keeps its three.
    expect([1, 2].map((done) => now('dumbbell-shoulder-press', done))).toEqual([3, 3]);
  });

  it('carries on after a second lift stops in the same place', () => {
    const one = after(hurts(log(push, 'lateral-raise', 1), 'lateral-raise'), REBUILD);
    expect(counts(one)['cable-lateral-raise']).toBe('3+1');
    const two = after(hurts(log(one, 'cable-lateral-raise', 1), 'cable-lateral-raise'), REBUILD);
    const place = placeOf(two, lift(push, 'lateral-raise').slot);
    expect(place.map((entry) => working(entry).length)).toEqual([1, 1, 3]);
  });

  it('leaves the week’s sets on every lift not begun as they were', () => {
    const next = after(hurts(log(push, 'lateral-raise', 1), 'lateral-raise'), REBUILD);
    expect(counts(next)).toEqual({
      ...counts(push),
      'lateral-raise': '-1+2',
      'cable-lateral-raise': '3+1',
    });
  });

  it('has a set taken back after the stop as well, once the day is planned again', () => {
    // The raise's second set logged by mistake and taken back after the swap; the bench press's too,
    // a lift the week gave nothing.
    for (const [id, done, stands] of [
      ['lateral-raise', 2, '3+1'],
      ['lateral-raise', 3, '3'],
      ['barbell-bench-press', 2, '3'],
    ] as const) {
      const stopped = undo(hurts(log(push, id, done), id));
      const total = working(lift(push, id)).length;
      for (const way of [[REBUILD], [REBUILD, REBUILD], [checkIn('shoulder')]]) {
        const next = after(stopped, ...way);
        const place = placeOf(next, lift(push, id).slot);
        expect(place.filter((entry) => !isStopped(entry)).map(count), id).toEqual([stands]);
        expect(lift(next, id).stopped, id).toEqual({ owed: total - done + 1, why: 'swap' });
        expect(placeSets(next, lift(push, id).slot), id).toBe(total);
        expect(short(next), id).toEqual(short(push));
      }
    }
  });

  it('is read whole where an older copy of the app stopped the lift and kept no count', () => {
    // It says nothing of what was left: what comes in has a whole prescription, as it always had.
    const workout = structuredClone(push.workout);
    const raise = allEntries(workout.blocks).find((entry) => entry.exerciseId === 'lateral-raise')!;
    raise.sets = [];
    delete raise.carried;
    delete raise.carriedFor;
    const next = after({ ...push, workout }, checkIn('shoulder'));
    const place = placeOf(next, raise.slot).filter((entry) => !isStopped(entry));
    expect(place.map(count)).toEqual(['3+2']);
  });
});

describe('a set moved for the Physique Goal to a lift part done', () => {
  /** The raise's five sets, `from` of its last two taken from the curl and the pushdown. */
  function movedFrom(from: string[]): State {
    const workout = structuredClone(push.workout);
    const entries = allEntries(workout.blocks);
    const raise = entries.find((entry) => entry.exerciseId === 'lateral-raise')!;
    const givers = entries.filter((entry) => from.includes(entry.exerciseId));
    for (const giver of givers) {
      const given = working(giver).at(-1);
      giver.sets = giver.sets.filter((set) => set !== given);
      giver.gave = { to: raise.id, for: 'side-delts' };
    }
    raise.carriedFrom = givers.map((giver) => giver.id);
    return { ...push, workout };
  }

  it('went home with the stop, and what comes in may be given it again, never more', () => {
    for (const [from, direct, rebuilt] of [
      [['ez-bar-curl', 'cable-triceps-pushdown'], '2', '2+2'],
      [['ez-bar-curl'], '3', '3+1'],
    ] as const) {
      const stopped = hurts(log(movedFrom([...from]), 'lateral-raise', 1), 'lateral-raise');
      expect(lift(stopped, 'lateral-raise').stopped).toMatchObject({
        owed: Number(direct),
        moved: from.length,
      });
      expect(counts(stopped)['cable-lateral-raise']).toBe(direct);
      for (const way of [[REBUILD], [REBUILD, REBUILD], [checkIn('shoulder')]]) {
        const next = after(stopped, ...way);
        expect(counts(next)['cable-lateral-raise'], `${from.length}`).toBe(rebuilt);
        // Two of the five are the week's still, and the plan's line says as many. A copy keeps those
        // the lift that came in holds, in its pair.
        expect(short(next)).toEqual(short(push));
        expect(countsOf(planUnderTheEase(next.workout))['cable-lateral-raise']).toBe(rebuilt);
      }
    }
  });

  it('leaves the sets added by hand to what comes in the lifter’s own', () => {
    const cable = 'cable-lateral-raise';
    const add = (state: State) =>
      after(state, { type: 'sets', entryId: lift(state, cable).id, workingDelta: 1 });
    // Three of the raise's five its own, one the week's, and one moved to it, which went home.
    const one = hurts(log(movedFrom(['ez-bar-curl']), 'lateral-raise', 1), 'lateral-raise');
    const byHand = add(add(one));
    for (const state of [byHand, after(byHand, checkIn())]) {
      expect(counts(state)[cable]).toBe('5');
      expect(short(state)).toEqual(short(one));
      expect(countsOf(planUnderTheEase(state.workout))[cable]).toBe('4+1');
    }
    // Given again, that one is the week's too, and one more by hand still is not.
    const again = add(after(one, REBUILD));
    expect(counts(again)[cable]).toBe('4+1');
    expect(short(again)).toEqual(short(push));
    expect(countsOf(planUnderTheEase(again.workout))[cable]).toBe('3+2');
    // Both of the two moved to it, and home again: none of what came in is the week's.
    const givers = ['ez-bar-curl', 'cable-triceps-pushdown'];
    const both = add(add(hurts(log(movedFrom(givers), 'lateral-raise', 1), 'lateral-raise')));
    expect(countsOf(planUnderTheEase(both.workout))[cable]).toBe('4');
  });

  it('is counted with one that went home later, its set taken back after the stop', () => {
    // Four of the five done: one of the two moved went home, and nothing was left for another lift.
    const givers = ['ez-bar-curl', 'cable-triceps-pushdown'];
    const four = hurts(log(movedFrom(givers), 'lateral-raise', 4), 'lateral-raise');
    expect(lift(four, 'lateral-raise').stopped).toEqual({ owed: 0, why: 'swap', moved: 1 });
    const next = after(undo(undo(four)), REBUILD);
    expect(lift(next, 'lateral-raise').stopped).toEqual({ owed: 1, why: 'swap', moved: 2 });
    expect(counts(next)['cable-lateral-raise']).toBe('1+2');
    expect(placeSets(next, lift(push, 'lateral-raise').slot)).toBe(5);
  });

  it('is counted on the lift that stopped only where one was still to come', () => {
    const none = hurts(log(push, 'lateral-raise', 1), 'lateral-raise');
    expect(lift(none, 'lateral-raise').stopped).toEqual({ owed: 4, why: 'swap' });
  });

  it('keeps its count through storage, and drops one it cannot read alone', () => {
    const stored = (workout: GeneratedWorkout) =>
      GeneratedWorkoutSchema.parse(JSON.parse(JSON.stringify(workout))) as GeneratedWorkout;
    const stopped = hurts(log(movedFrom(['ez-bar-curl']), 'lateral-raise', 1), 'lateral-raise');
    expect(stored(stopped.workout)).toEqual(stopped.workout);
    for (const unreadable of ['one', 0, 1.5, -1, null]) {
      const broken = structuredClone(stopped.workout);
      const raise = allEntries(broken.blocks).find((one) => one.exerciseId === 'lateral-raise')!;
      Object.assign(raise.stopped!, { moved: unreadable });
      const read = allEntries(stored(broken).blocks).find((one) => one.id === raise.id)!;
      expect(read.stopped, `${unreadable}`).toEqual({ owed: 3, why: 'swap', moved: undefined });
    }
  });
});

describe('the week’s sets on a lift that stopped and on what came in for it', () => {
  const rebuilt = after(hurts(log(push, 'lateral-raise', 1), 'lateral-raise'), REBUILD);

  it('are said once: as many as the plan said before', () => {
    expect(short(push)).toEqual(['the upper chest, chest and side delts: 5 sets more for them']);
    for (const [id, done] of [
      ['lateral-raise', 1],
      ['lateral-raise', 3],
      ['cable-fly', 3],
      ['incline-dumbbell-press', 1],
    ] as const) {
      const stopped = hurts(log(push, id, done), id);
      expect(short(stopped), `${id}, ${done}`).toEqual(short(push));
      expect(short(after(stopped, REBUILD)), `${id}, ${done}, another plan`).toEqual(short(push));
    }
  });

  it('are said as many as a shorter session leaves', () => {
    const at45 = (done: number) =>
      short(
        after(hurts(log(push, 'lateral-raise', done), 'lateral-raise'), {
          type: 'duration',
          choice: 45,
        }),
      );
    // One set done and two to come are the lift's own three; three done leave both of the week's.
    expect(at45(1)).toEqual([]);
    expect(at45(2)).toEqual(['the side delts: a set more for it']);
    expect(at45(3)).toEqual(['the side delts: 2 sets more for it']);
  });

  it('are said by the lift’s marks where nothing comes in for it, as they always were', () => {
    const skipped = after(
      rebuilt,
      { type: 'skip', entryId: lift(rebuilt, 'cable-lateral-raise').id },
      REBUILD,
    );
    expect(placeOf(skipped, lift(push, 'lateral-raise').slot).every(isStopped)).toBe(true);
    expect(short(skipped)).toEqual(short(push));
    // Two of them stopped there, each with marks for the same sets, and the third skipped.
    const { slot } = lift(push, 'lateral-raise');
    const third = hurts(log(rebuilt, 'cable-lateral-raise', 1), 'cable-lateral-raise');
    const { id } = placeOf(third, slot).find((entry) => !isStopped(entry))!;
    const both = after(third, { type: 'skip', entryId: id }, REBUILD);
    const place = placeOf(both, slot);
    expect(place.map((entry) => entry.carried)).toEqual([2, 1]);
    expect(place.every(isStopped)).toBe(true);
    expect(short(both)).toEqual(short(push));
  });

  it('are said of no muscle that what came in does not work', () => {
    const day = planned('lower', { quads: 20, hamstrings: 20, calves: 20 });
    const romanian = 'dumbbell-romanian-deadlift';
    expect(counts(day)).toMatchObject({ [romanian]: '3+1', 'leg-press-calf-raise': '3+2' });
    expect(short(day)).toEqual(['the hamstrings and calves: 3 sets more for them']);
    // The hip thrust works the glutes: the hamstrings had one set, and three are the lift's own.
    const thrust = hurts(log(day, romanian, 1), romanian, 'lower-back');
    expect(counts(thrust)).toMatchObject({ [romanian]: '0+1', 'hip-thrust': '3' });
    const hard: RecalibrationTrigger = { type: 'bad-start', low: true, lifts: ['back-squat'] };
    const back: RecalibrationTrigger = { type: 'bad-start', low: false, lifts: [] };
    expect(short(after(thrust, hard, back))).toEqual(['the calves: 2 sets more for it']);
    // Three of the four done, the one left is the week's, and the hip thrust does it for no hamstring.
    const most = hurts(log(day, romanian, 3), romanian, 'lower-back');
    expect(counts(most)).toMatchObject({ [romanian]: '2+1', 'hip-thrust': '1' });
    expect(short(after(most, hard, back))).toEqual(['the calves: 2 sets more for it']);
  });

  it('are said with those of another muscle on the lift that came in', () => {
    // A hip thrust of three, one of them given for the glutes: it does no set for the hamstrings.
    const day = planned('lower', { quads: 20, hamstrings: 20, calves: 20 });
    const romanian = 'dumbbell-romanian-deadlift';
    const thrust = hurts(log(day, romanian, 3), romanian, 'lower-back');
    const workout = structuredClone(thrust.workout);
    const entry = allEntries(workout.blocks).find((one) => one.exerciseId === 'hip-thrust')!;
    Object.assign(entry, { carried: 1, carriedFor: ['glutes'] });
    // Four sets of the hamstrings' lift done, the last of them the week's.
    const stopped = allEntries(workout.blocks).find((one) => one.exerciseId === romanian)!;
    stopped.sets.push({ ...stopped.sets.at(-1)!, index: 9 });
    stopped.stopped!.owed = 0;
    sayCarried(workout);
    expect(shortOf(workout)).toEqual(['the glutes, hamstrings and calves: 4 sets more for them']);
  });

  it('are marked on a copy as many as it holds past the lift’s own', () => {
    // A lift of its own row does the plan's sets again; one in a pair keeps those that came in.
    for (const [id, standIn, held] of [
      ['incline-dumbbell-press', 'incline-barbell-bench-press', ['3+1', '3+1', '3+1']],
      ['lateral-raise', 'cable-lateral-raise', ['3+1', '3', '2', '1']],
    ] as const) {
      held.forEach((expected, at) => {
        const stopped = hurts(log(push, id, at + 1), id);
        for (const state of [stopped, after(stopped, REBUILD)]) {
          const copy = planUnderTheEase(state.workout);
          expect(countsOf(copy)[standIn], `${id}, ${at + 1} done`).toBe(expected);
          const entry = allEntries(copy.blocks).find((one) => one.exerciseId === standIn)!;
          expect(entry.carriedFor).toEqual(entry.carried ? lift(push, id).carriedFor : undefined);
        }
      });
    }
  });

  it('are said as before where sets were added by hand to what came in, and it stopped too', () => {
    const cable = 'cable-lateral-raise';
    const add = (state: State) =>
      after(state, { type: 'sets', entryId: lift(state, cable).id, workingDelta: 1 });
    // Four left and two more by hand: more to do than the raise had.
    const six = add(add(hurts(log(push, 'lateral-raise', 1), 'lateral-raise')));
    expect(counts(six)[cable]).toBe('6');
    const third = after(hurts(log(six, cable, 1), cable), REBUILD);
    const place = placeOf(third, lift(push, 'lateral-raise').slot);
    // Five were left with those by hand: planned again, a third lift has the least any of them left,
    // the raise's four (a known limit, docs/reports/stand-in-sets.md).
    expect(place.filter((entry) => !isStopped(entry)).map(count)).toEqual(['3+1']);
    expect(short(third)).toEqual(short(push));
  });

  it('leave a set added by hand the lifter’s own', () => {
    const incline = 'incline-barbell-bench-press';
    const next = after(
      hurts(log(push, 'incline-dumbbell-press', 1), 'incline-dumbbell-press'),
      REBUILD,
    );
    expect(counts(next)[incline]).toBe('3');
    const more = after(next, { type: 'sets', entryId: lift(next, incline).id, workingDelta: 1 });
    expect(counts(more)[incline]).toBe('4');
    expect(countsOf(planUnderTheEase(more.workout))[incline]).toBe('4+1');
    expect(short(after(more, checkIn()))).toEqual(short(push));
  });
});

describe('the week’s sets among a slot’s', () => {
  /** A lift stopped part done: its sets done, those it had left, and its marks. */
  const stopped = (done: number, owed: number, carried?: number, moved?: number): WorkoutEntry => {
    const entry = structuredClone(lift(push, 'lateral-raise'));
    entry.sets = working(entry).slice(0, done);
    entry.stopped = { owed, why: 'swap', ...(moved ? { moved } : {}) };
    if (carried) entry.carried = carried;
    else delete entry.carried;
    return entry;
  };

  it('are those over its lift’s own, none to all it was given', () => {
    // Five planned, two of them the week's: three are its own.
    const five = [stopped(1, 4, 2)];
    expect([1, 3, 4, 5, 6].map((sets) => weeksSetsOver(five, sets, 0))).toEqual([0, 0, 1, 2, 2]);
    expect(weeksSetsOver([stopped(1, 2)], 5, 0)).toBe(0);
    expect(weeksSetsOver([], 5, 0)).toBe(0);
  });

  it('have one moved to it, gone home with the stop, only as what came in is marked again', () => {
    const moved = stopped(1, 3, 1, 1);
    expect([3, 4, 5, 6].map((sets) => weeksSetsOver([moved], sets, 1))).toEqual([0, 1, 2, 2]);
    // Given again to none, the fifth set is the lifter's own, by hand.
    expect([3, 4, 5, 6].map((sets) => weeksSetsOver([moved], sets, 0))).toEqual([0, 1, 1, 1]);
    // Marked on a second that stopped in its turn, it was given again.
    expect(weeksSetsOver([moved, stopped(1, 3, 1)], 5, 0)).toBe(2);
    expect(weeksSetsOver([moved, stopped(1, 3)], 5, 0)).toBe(1);
  });

  it('are read from the lift the slot began with, wherever the list has it', () => {
    // The five's one done, then one of the four that came in, three its own and one the week's.
    const lifts = [stopped(1, 4, 2), stopped(1, 3, 1)];
    expect(weeksSetsOver(lifts, 5, 0)).toBe(2);
    expect(weeksSetsOver([...lifts].reverse(), 5, 0)).toBe(2);
    // Two marked alike: the one that had the most to do.
    const alike = [stopped(1, 4, 2), stopped(1, 3, 2)];
    expect(weeksSetsOver(alike, 4, 0)).toBe(1);
    expect(weeksSetsOver([...alike].reverse(), 4, 0)).toBe(1);
  });

  it('are marked on a copy for the muscles of both lifts', () => {
    const next = hurts(log(push, 'incline-dumbbell-press', 1), 'incline-dumbbell-press');
    const workout = structuredClone(next.workout);
    const all = allEntries(workout.blocks);
    Object.assign(
      all.find((one) => one.exerciseId === 'incline-dumbbell-press')!,
      { carried: 2 },
    );
    Object.assign(
      all.find((one) => one.exerciseId === 'incline-barbell-bench-press')!,
      {
        carried: 1,
        carriedFor: ['chest'],
      },
    );
    const copy = lift({ ...next, workout: withoutStops(workout) }, 'incline-barbell-bench-press');
    expect(count(copy)).toBe('2+2');
    expect(copy.carriedFor).toEqual(['chest', 'upper-chest']);
  });
});

describe('a session under way when the app updates', () => {
  /** As the app saved it before: what came in for the raise with the week's sets again, five. */
  function savedBefore(): State {
    const rebuilt = after(hurts(log(push, 'lateral-raise', 1), 'lateral-raise'), REBUILD);
    const workout = structuredClone(rebuilt.workout);
    const block = workout.blocks.find((one) =>
      one.entries.some((entry) => entry.exerciseId === 'cable-lateral-raise'),
    )!;
    const entry = block.entries.find((one) => one.exerciseId === 'cable-lateral-raise')!;
    const last = entry.sets.at(-1)!;
    entry.sets = [...entry.sets, { ...last, index: last.index + 1 }];
    entry.carried = 2;
    block.rounds = 5;
    return { ...rebuilt, workout };
  }

  it('has the sets that were left once the day is planned again', () => {
    const before = savedBefore();
    expect(counts(before)['cable-lateral-raise']).toBe('3+2');
    for (const change of [REBUILD, checkIn('shoulder')]) {
      expect(counts(after(before, change))['cable-lateral-raise']).toBe('3+1');
    }
  });

  it('keeps them on a lift begun since', () => {
    const begun = log(savedBefore(), 'cable-lateral-raise', 1);
    expect(counts(after(begun, checkIn('shoulder')))['cable-lateral-raise']).toBe('3+2');
  });
});
