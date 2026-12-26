import { describe, expect, it } from 'vitest';
import { requireExercise } from '../../catalog/exercises/catalog';
import { createDefaultProfile } from '../../core/validation/profile';
import { WorkoutRecordSchema, type WorkoutRecord } from '../../core/validation/workoutRecord';
import { RECORD_NOW, record, type SetSpec } from '../../test/records';
import { plannedId } from '../workout/planned';
import type { GivenSets } from '../workout/types';
import {
  allOwnSettings,
  askedLines,
  atOwnCount,
  isAskedLine,
  ownKept,
  ownLines,
  ownMark,
  ownSettings,
  setsAsked,
  withTrials,
  withoutOwnBefore,
  type OwnMark,
} from './ownSettings';
import { recommendNextTarget } from './progression';
import { ownRest, prescribeFor, ruleFor } from './roles';

/**
 * A lift's own settings, learned from the changes its lifter keeps making by hand
 * (docs/research/adaptive-learning.md, Your own changes). Synthetic data only.
 */

const FLY = 'cable-fly';
const BENCH = 'barbell-bench-press';
const profile = createDefaultProfile(RECORD_NOW);
const three = Array<SetSpec>(3).fill([12, 40, 2]);

/** A session of a lift `daysAgo`, saying `own` of its lifter's changes. */
function session(daysAgo: number, own?: OwnMark, id = FLY): WorkoutRecord {
  const saved = record(daysAgo, id, three, [10, 15]);
  return own ? { ...saved, entries: [{ ...saved.entries[0]!, own }] } : saved;
}

const more: OwnMark = { sets: 1 };
const flyRule = (history: readonly WorkoutRecord[]) =>
  ruleFor(requireExercise(FLY), 'isolation', profile, history);
const flyPlan = (history: readonly WorkoutRecord[]) =>
  prescribeFor(requireExercise(FLY), 'isolation', profile, history);

describe('a change made again and again is a setting of the lift', () => {
  it('stands once three of the last four sessions make it, a fortnight apart', () => {
    const once = [session(16), session(9), session(2, more)];
    expect(ownSettings(FLY, once)).toEqual({});
    const twice = [session(16), session(9, more), session(2, more)];
    expect(ownSettings(FLY, twice)).toEqual({});
    expect(atOwnCount(FLY, twice)).toBe(false);
    const kept = [session(16, more), session(9, more), session(2, more)];
    expect(ownSettings(FLY, kept)).toEqual({ sets: 1 });
    expect(atOwnCount(FLY, kept)).toBe(true);
    // One of the four without it does not break it, whichever of the older three it is.
    const gap = [session(20, more), session(14), session(8, more), session(2, more)];
    expect(ownSettings(FLY, gap)).toEqual({ sets: 1 });
    // Three in all, only two of them in the last four.
    const old = [session(40, more), session(30, more), session(20), session(14), session(8)];
    expect(ownSettings(FLY, [...old, session(2, more)])).toEqual({});
    // It is asked of the day on top of the lift's rule, which is as it was.
    expect(setsAsked(FLY, kept)).toEqual({ own: 1, coach: 0 });
    expect(flyPlan(kept)).toEqual(flyRule(kept));
    expect(setsAsked(FLY, twice)).toEqual({ own: 0, coach: 0 });
  });

  it('is no habit in one busy week: the first is a fortnight or more before the newest', () => {
    const week = [session(6, more), session(4, more), session(2, more)];
    expect(ownSettings(FLY, week)).toEqual({});
    expect(ownSettings(FLY, [session(13, more), ...week])).toEqual({});
    expect(ownSettings(FLY, [session(16, more), ...week])).toEqual({ sets: 1 });
  });

  it('ends at once with a session that does not ask it, or asks the other way', () => {
    const kept = [session(23, more), session(15, more), session(8, more)];
    expect(ownSettings(FLY, kept)).toEqual({ sets: 1 });
    expect(ownSettings(FLY, [...kept, session(2)])).toEqual({});
    expect(ownSettings(FLY, [...kept, session(2, { sets: -1 })])).toEqual({});
    expect(ownSettings(FLY, [...kept, session(2, { sets: 0 })])).toEqual({});
    // A range of theirs too, with a session after it that says nothing of one.
    const range: OwnMark = { reps: [6, 9], of: [10, 15] };
    const ranged = [session(23, range), session(15, range), session(8, range)];
    expect(ownSettings(FLY, ranged).reps?.to).toEqual([6, 9]);
    expect(ownSettings(FLY, [...ranged, session(2)])).toEqual({});
    expect(ownSettings(FLY, [...ranged, session(2, more)])).toEqual({});
  });

  it('reads a lift met twice in a workout, stopped and picked up again, as one session of it', () => {
    const twice = (daysAgo: number): WorkoutRecord => {
      const [first] = session(daysAgo, more).entries;
      const [again] = session(daysAgo).entries;
      return { ...session(daysAgo), entries: [first!, { ...again!, id: 'again' }] };
    };
    expect(ownSettings(FLY, [twice(16), twice(9), twice(2)])).toEqual({ sets: 1 });
    // One session, not two: two workouts are none of a habit.
    expect(ownSettings(FLY, [twice(16), twice(2)])).toEqual({});
  });

  it('takes the least of what the sessions ask, and never more than two sets', () => {
    const asked = (...sets: number[]) =>
      ownSettings(
        FLY,
        sets.map((count, index) => session(16 - index * 7, { sets: count })),
      ).sets;
    expect(asked(3, 1, 2)).toBe(1);
    expect(asked(4, 3, 3)).toBe(2);
    expect(asked(-1, -2, -1)).toBe(-1);
    expect(asked(-5, -4, -6)).toBe(-2);
    // Sets the week added, taken off each time: no more than the rule's.
    expect(asked(0, 0, 0)).toBe(0);
  });

  it('forgets one not used for twelve weeks of training, and none over a break from it', () => {
    const old = [session(110, more), session(103, more), session(2, more)];
    const trained = Array.from({ length: 15 }, (_, week) =>
      record(week * 7 + 3, 'push-up', three, [8, 15]),
    );
    expect(ownSettings(FLY, [...old, ...trained])).toEqual({});
    // Fourteen weeks away from the gym forget nothing: the lifter comes back to their own plan.
    expect(ownSettings(FLY, old)).toEqual({ sets: 1 });
    // Nor does one workout dated months ahead, by a clock set wrong.
    const kept = [session(16, more), session(9, more), session(2, more)];
    const wrong = record(-200, 'push-up', three, [8, 15]);
    expect(ownSettings(FLY, [...kept, wrong])).toEqual({ sets: 1 });
  });

  it('reads no session with no set done', () => {
    const undone = session(9, more);
    undone.entries[0]!.sets.forEach((set) => (set.completed = false));
    expect(ownSettings(FLY, [session(16, more), undone, session(2, more)])).toEqual({});
  });

  it('keeps each lift its own', () => {
    const history = [16, 9, 2].flatMap((day) => [
      session(day, more),
      session(day, { rest: 30 }, BENCH),
    ]);
    expect([...allOwnSettings(history)]).toEqual([
      [FLY, { sets: 1 }],
      [BENCH, { rest: 30 }],
    ]);
    expect(ownSettings('push-up', history)).toEqual({});
  });
});

describe('what a plan does with a setting', () => {
  const days = [16, 9, 2];
  const with_ = (own: OwnMark, id = FLY) => days.map((day) => session(day, own, id));

  it('takes sets off a lift, never its last, and asks the day for the ones to add', () => {
    const rule = flyRule([]).sets;
    expect(flyPlan(with_({ sets: 2 })).sets).toBe(rule);
    expect(setsAsked(FLY, with_({ sets: 2 }))).toEqual({ own: 2, coach: 0 });
    expect(flyPlan(with_({ sets: -2 })).sets).toBe(Math.max(1, rule - 2));
    expect(setsAsked(FLY, with_({ sets: -2 }))).toEqual({ own: 0, coach: 0 });
    // A corrective lift has two sets: two off it would leave none.
    const fly = requireExercise(FLY);
    expect(ruleFor(fly, 'corrective', profile, []).sets).toBe(2);
    expect(prescribeFor(fly, 'corrective', profile, with_({ sets: -2 })).sets).toBe(1);
  });

  it('plans an accessory in the range its lifter keeps setting, while its rule is the same', () => {
    const [low, high] = flyRule([]).reps;
    const own: OwnMark = { reps: [6, 9], of: [low, high] };
    expect(flyPlan(with_(own)).reps).toEqual([6, 9]);
    // Another goal, another range for the lift: what was set against the old one no longer stands.
    expect(flyPlan(with_({ reps: [6, 9], of: [low + 1, high] })).reps).toEqual([low, high]);
    // A range is the same or another: none is drawn from two that differ.
    const mixed = [session(16, own), session(9, { ...own, reps: [5, 8] }), session(2, own)];
    expect(flyPlan(mixed).reps).toEqual([low, high]);
  });

  it("leaves a main lift the reps of its goal, its lifter's sets and rest with them", () => {
    const bench = requireExercise(BENCH);
    const rule = ruleFor(bench, 'primary-strength', profile, []);
    const own: OwnMark = { sets: -1, reps: [8, 12], of: [rule.reps[0], rule.reps[1]], rest: 30 };
    const plan = prescribeFor(bench, 'primary-strength', profile, with_(own, BENCH));
    expect(plan.reps).toEqual(rule.reps);
    expect(plan.sets).toBe(rule.sets - 1);
    expect(ownRest(180, BENCH, 'primary-strength', with_(own, BENCH))).toBe(210);
  });

  it('leaves an undulating lift the range of the day it is on', () => {
    const fly = requireExercise(FLY);
    const plan = (as: typeof profile) => {
      const [low, high] = ruleFor(fly, 'primary-hypertrophy', as, with_(more)).reps;
      const own: OwnMark = { reps: [6, 9], of: [low, high] };
      const { reps } = prescribeFor(fly, 'primary-hypertrophy', as, with_(own));
      return { rule: [low, high], reps };
    };
    const undulating = plan({ ...profile, programStyle: 'undulating' });
    expect(undulating.reps).toEqual(undulating.rule);
    expect(plan(profile).reps).toEqual([6, 9]);
  });

  it("starts the rest timer at the lifter's own, within the role's floor and five minutes", () => {
    const longer = with_({ rest: 45 });
    expect(ownRest(60, FLY, 'isolation', longer)).toBe(105);
    expect(ownRest(60, FLY, 'isolation', [])).toBe(60);
    expect(ownRest(0, FLY, 'isolation', longer)).toBe(0);
    expect(ownRest(60, FLY, 'isolation', with_({ rest: -50 }))).toBe(45);
    expect(ownRest(270, FLY, 'isolation', with_({ rest: 90 }))).toBe(300);
  });

  it('says what it is and what ends it, under the target', () => {
    const range = flyRule([]).reps;
    // The sets more are said by the plan that has them, for as many as it has.
    const lines = (own: OwnMark, reps: readonly number[] = range) =>
      ownLines(FLY, with_(own), reps, 0);
    expect(lines({ sets: 1 })).toEqual([]);
    const added = askedLines({ own: 1, coach: 0 });
    expect(added).toEqual([
      'You keep adding a set here, so its plan has it. Take it off once and that ends.',
    ]);
    expect(askedLines({ own: 2, coach: 1 })).toEqual([
      'You keep adding 2 sets here, so its plan has them. Take them off once and that ends.',
      'The coach’s step being tried here: one set more.',
    ]);
    expect(askedLines({ own: 0, coach: 0 })).toEqual([]);
    expect(askedLines({ own: 2, coach: 1 }).every(isAskedLine)).toBe(true);
    expect(lines({ sets: -2 }).some(isAskedLine)).toBe(false);
    expect(lines({ sets: -2 })).toEqual([
      'You keep taking 2 sets off here, so its plan does. Put them back once and that ends.',
    ]);
    expect(lines({ sets: 0 })).toEqual([
      'You keep taking off the sets added here for the week, so its plan adds none.',
    ]);
    const own: OwnMark = { reps: [6, 9], of: [range[0], range[1]] };
    expect(lines(own, [6, 9])).toEqual([
      'You keep setting 6–9 here, so its plan does. Change it once and that ends.',
    ]);
    // Not where the plan has another range: a main lift keeps its goal's.
    expect(lines(own)).toEqual([]);
    expect(ownLines(FLY, [], range, 0)).toEqual([]);
  });

  it('says how far its rest timer really moves, and nothing where it does not', () => {
    const says = (rest: number, restSeconds: number) => {
      const history = with_({ rest });
      return recommendNextTarget({
        exercise: requireExercise(FLY),
        role: 'isolation',
        prescription: { ...flyPlan(history), restSeconds },
        history,
        profile,
      }).evidence.filter((line) => line.includes('rest timer'));
    };
    expect(says(30, 60)).toEqual([
      'Its rest timer starts up to 30 s longer between its sets, as you keep setting it. In a pair, or short on time, it starts as planned.',
    ]);
    // Set to 30 s again and again, it starts at the least such a lift rests, 45.
    expect(says(-30, 60).join()).toMatch(
      /^Its rest timer starts up to 15 s shorter between its sets/,
    );
    expect(says(-30, 45)).toEqual([]);
  });
});

describe('plans read ahead', () => {
  const ahead = (days: number): WorkoutRecord => ({
    ...session(-days),
    id: plannedId(new Date(Date.parse(RECORD_NOW) + days * 86_400_000).toISOString()),
  });

  it('say nothing of what the lifter does: a setting stands through them', () => {
    const kept = [session(16, more), session(9, more), session(2, more)];
    expect(ownSettings(FLY, [...kept, ahead(2), ahead(5), ahead(9)])).toEqual({ sets: 1 });
  });

  it("run a coach's step on for the sessions it is tried for, then are the plan's own", () => {
    const history = withTrials([session(9), session(2)], new Map([[FLY, { sets: 1, left: 2 }]]));
    const asked = (read: readonly WorkoutRecord[]) => setsAsked(FLY, read).coach;
    expect(asked(history)).toBe(1);
    expect(asked([...history, ahead(2)])).toBe(1);
    expect(asked([...history, ahead(2), ahead(5)])).toBe(0);
    const range = withTrials([session(2)], new Map([[FLY, { reps: [6, 10], left: 1 }]]));
    expect(flyPlan(range).reps).toEqual([6, 10]);
    expect(flyPlan([...range, ahead(2)]).reps).toEqual(flyRule([]).reps);
  });
});

describe("a coach's step being tried", () => {
  it('is on the newest session of the lift, in a copy: the records given stay as they are', () => {
    const history = [session(9), session(2), record(1, 'push-up', three, [8, 15])];
    const before = structuredClone(history);
    const read = withTrials(history, new Map([[FLY, { reps: [6, 10], left: 1 }]]));
    expect(history).toEqual(before);
    expect(read[0]).toBe(history[0]);
    expect(read[2]).toBe(history[2]);
    expect(ownSettings(FLY, read)).toEqual({ trial: { reps: [6, 10], left: 1 } });
    expect(ownSettings(FLY, history)).toEqual({});
    expect(withTrials(history, new Map())).toBe(history);
    // A lift with no session in the log has none to carry it.
    expect(withTrials([], new Map([[FLY, { sets: 1, left: 2 }]]))).toEqual([]);
  });

  it('plans any lift at its range, a main lift too, and asks the day for its set more', () => {
    const bench = requireExercise(BENCH);
    const tried = (trial: { sets?: 1; reps?: [number, number]; left: number }) =>
      prescribeFor(
        bench,
        'primary-strength',
        profile,
        withTrials([session(2, undefined, BENCH)], new Map([[BENCH, trial]])),
      );
    const rule = ruleFor(bench, 'primary-strength', profile, []);
    expect(tried({ reps: [6, 10], left: 2 })).toEqual({ ...rule, reps: [6, 10] });
    expect(tried({ sets: 1, left: 2 })).toEqual(rule);
    // Beside the lifter's own, each told apart: the coach's is judged, and theirs is kept.
    const own = [16, 9, 2].map((day) => session(day, { sets: 2 }, BENCH));
    const both = withTrials(own, new Map([[BENCH, { sets: 1, left: 2 }]]));
    expect(setsAsked(BENCH, both)).toEqual({ own: 2, coach: 1 });
  });

  it('says so under the target, its range over the one its lifter keeps setting', () => {
    const lines = (trial: { sets?: 1; reps?: [number, number]; left: number }, own?: OwnMark) =>
      ownLines(
        FLY,
        withTrials(
          [16, 9, 2].map((day) => session(day, own)),
          new Map([[FLY, trial]]),
        ),
        [10, 15],
        0,
      );
    expect(lines({ sets: 1, left: 2 })).toEqual([]);
    const theirs: OwnMark = { reps: [10, 15], of: [8, 12] };
    expect(lines({ sets: 1, left: 2 }, theirs)).toEqual([
      'You keep setting 10–15 here, so its plan does. Change it once and that ends.',
    ]);
    expect(lines({ reps: [6, 10], left: 1 }, theirs)).toEqual([
      'The coach’s step being tried here: 6–10.',
    ]);
  });
});

describe('what a session says of its lift', () => {
  const rule = { sets: 3, reps: [10, 15] as [number, number] };
  const mark = (
    changes: Partial<Parameters<typeof ownMark>[3]>,
    history: readonly WorkoutRecord[] = [],
  ) => ownMark(FLY, history, rule, { rests: [], restFrom: 0, ...changes });
  const kept = (own: OwnMark) => [16, 9, 2].map((day) => session(day, own));
  /** The working sets shown and ended with, and what of those shown the lift had been given. */
  const sets = (from: number, to: number, given: Partial<GivenSets> = {}) => ({
    sets: { from, to, given: { own: 0, coach: 0, week: 0, ...given } },
  });

  it('is nothing where the lifter changed nothing, or ended where they began', () => {
    expect(mark({})).toBeUndefined();
    expect(mark(sets(3, 3))).toBeUndefined();
    expect(mark({ reps: { from: [10, 15], to: [10, 15] } })).toBeUndefined();
  });

  it("counts a set more or fewer against the plan's own rule", () => {
    expect(mark(sets(3, 4))).toEqual({ sets: 1 });
    expect(mark(sets(3, 2))).toEqual({ sets: -1 });
    // Put back what the time fit had cut: the plan's own sets, and no wish for more.
    expect(mark(sets(2, 3))).toBeUndefined();
    expect(mark(sets(2, 4))).toEqual({ sets: 1 });
    // On top of what the week's need had added, it is a set of theirs all the same.
    expect(mark(sets(4, 5, { week: 1 }))).toEqual({ sets: 1 });
    // Taken off what the week's need had added: no more than the rule, and not a set under it.
    expect(mark(sets(5, 3, { week: 2 }))).toEqual({ sets: 0 });
    expect(mark(sets(5, 4, { week: 2 }))).toEqual({ sets: 0 });
    expect(mark(sets(5, 2, { week: 2 }))).toEqual({ sets: -1 });
  });

  it('reads sets over the rule that nothing marks, a physique’s place, as the day’s too', () => {
    expect(mark(sets(5, 4))).toEqual({ sets: 0 });
    expect(mark(sets(5, 3))).toEqual({ sets: 0 });
    expect(mark(sets(5, 2))).toEqual({ sets: -1 });
    expect(mark(sets(5, 3, { week: 1 }))).toEqual({ sets: 0 });
    expect(mark(sets(5, 6))).toEqual({ sets: 1 });
    // On a lift they keep a set off, one more over that: taken off, their setting is as it was.
    const less = kept({ sets: -1 });
    expect(mark(sets(3, 2), less)).toEqual({ sets: -1 });
    expect(mark(sets(3, 2, { week: 1 }), less)).toEqual({ sets: -1 });
    expect(mark(sets(3, 1, { week: 1 }), less)).toEqual({ sets: -2 });
  });

  it('counts on from the setting in force, by what the plan showed of it', () => {
    const less = kept({ sets: -1 });
    // Shown two: one put back ends it, two are one more than the rule, one off is another.
    expect(mark(sets(2, 3), less)).toBeUndefined();
    expect(mark(sets(2, 4), less)).toEqual({ sets: 1 });
    expect(mark(sets(2, 1), less)).toEqual({ sets: -2 });
    // The time fit had cut one more: put back, the setting is as it was.
    expect(mark(sets(1, 2), less)).toEqual({ sets: -1 });
    const two = kept({ sets: 2 });
    expect(mark(sets(5, 4, { own: 2 }), two)).toEqual({ sets: 1 });
    expect(mark(sets(5, 3, { own: 2 }), two)).toBeUndefined();
    expect(mark(sets(5, 2, { own: 2 }), two)).toEqual({ sets: -1 });
    // The day had room for one of the two: that one off ends it, one more leaves it as it is.
    expect(mark(sets(4, 3, { own: 1 }), two)).toBeUndefined();
    expect(mark(sets(4, 5, { own: 1 }), two)).toEqual({ sets: 2 });
    // For none of them: a set off is one of the rule's own.
    expect(mark(sets(3, 2), two)).toEqual({ sets: -1 });
    // Theirs come off first, then the week's.
    expect(mark(sets(5, 4, { own: 1, week: 1 }), kept(more))).toBeUndefined();
    expect(mark(sets(5, 3, { own: 1, week: 1 }), kept(more))).toEqual({ sets: 0 });
  });

  it('saves a setting in force again where it was left as it is', () => {
    const own: OwnMark = { sets: 1, reps: [6, 9], of: [10, 15], rest: 30 };
    expect(ownKept(FLY, kept(own))).toEqual(own);
    expect(mark({}, kept(own))).toEqual(own);
    expect(ownKept(FLY, [])).toBeUndefined();
  });

  it('ends a setting put back by hand, and moves one changed again', () => {
    // Four with the lifter's own set: taken off, the rule's three.
    const one = kept(more);
    expect(mark(sets(4, 3, { own: 1 }), one)).toBeUndefined();
    expect(ownSettings(FLY, [...one, session(0)])).toEqual({});
    expect(mark(sets(4, 5, { own: 1 }), one)).toEqual({ sets: 2 });
    const reps = kept({ reps: [6, 9], of: [10, 15] });
    expect(mark({ reps: { from: [6, 9], to: [10, 15] } }, reps)).toBeUndefined();
    expect(mark({ reps: { from: [6, 9], to: [5, 8] } }, reps)).toEqual({
      reps: [5, 8],
      of: [10, 15],
    });
    const rest = kept({ rest: 30 });
    expect(mark({ rests: [-30, -30], restFrom: 30 }, rest)).toBeUndefined();
    expect(mark({ rests: [15, 15], restFrom: 30 }, rest)).toEqual({ rest: 45 });
    // The timer can go no shorter than the lift's floor: set back from there, it ends too.
    const shorter = kept({ rest: -60 });
    expect(mark({ rests: [15, 15], restFrom: -15 }, shorter)).toBeUndefined();
    expect(mark({ rests: [30, 30], restFrom: -15 }, shorter)).toEqual({ rest: 15 });
  });

  it("counts no set a coach's step put there, only one past it", () => {
    const read = withTrials([session(2)], new Map([[FLY, { sets: 1 as const, left: 2 }]]));
    expect(mark(sets(4, 4, { coach: 1 }), read)).toBeUndefined();
    expect(mark(sets(4, 5, { coach: 1 }), read)).toEqual({ sets: 1 });
    // Taken off again, it says nothing of the lifter's own sets; one more off is one of the rule's.
    expect(mark(sets(4, 3, { coach: 1 }), read)).toBeUndefined();
    expect(mark(sets(4, 2, { coach: 1 }), read)).toEqual({ sets: -1 });
    // Nor does it touch what they keep: a day with no room for theirs, and the coach's taken off.
    const both = withTrials(kept(more), new Map([[FLY, { sets: 1 as const, left: 2 }]]));
    expect(mark(sets(4, 3, { coach: 1 }), both)).toEqual(more);
    // With both on the day, the first off is theirs.
    expect(mark(sets(5, 4, { own: 1, coach: 1 }), both)).toBeUndefined();
    expect(mark(sets(5, 3, { own: 1, coach: 1 }), both)).toBeUndefined();
  });

  it("reads the rests as most of them were set: one longer rest is that set's", () => {
    expect(mark({ rests: [30, 30, 30] })).toEqual({ rest: 30 });
    expect(mark({ rests: [60, 0, 0] })).toBeUndefined();
    expect(mark({ rests: [60, 30, 0] })).toEqual({ rest: 30 });
    expect(mark({ rests: [60, 0] })).toBeUndefined();
    expect(mark({ rests: [60, 30] })).toEqual({ rest: 30 });
    expect(mark({ rests: [30, -30] })).toBeUndefined();
    expect(mark({ rests: [-15, -30, -15] })).toEqual({ rest: -15 });
  });
});

describe('a reset', () => {
  it('takes out what was changed up to it, in a copy, and reads what came after', () => {
    const away = [{ exerciseId: BENCH, why: 'swap', for: 'push-up' }];
    const history = [16, 9, 2].map((day) => ({ ...session(day, more), turnedAway: away }));
    const before = structuredClone(history);
    const read = withoutOwnBefore(history, history[1]!.completedAt);
    expect(history).toEqual(before);
    expect(read.map((one) => one.entries[0]!.own)).toEqual([undefined, undefined, more]);
    expect(read.map((one) => one.turnedAway)).toEqual([undefined, undefined, away]);
    expect(ownSettings(FLY, read)).toEqual({});
    expect(withoutOwnBefore(history, null)).toBe(history);
    const plain = [session(9), session(2)];
    expect(withoutOwnBefore(plain, RECORD_NOW)).toBe(plain);
  });
});

describe('the record', () => {
  it('keeps what it says, and drops a part that does not read, never the lift', () => {
    const parse = (own: unknown) => {
      const saved = session(2);
      return WorkoutRecordSchema.parse({
        ...saved,
        entries: [{ ...saved.entries[0]!, own }],
      }).entries[0]!.own;
    };
    const own: OwnMark = { sets: 1, reps: [6, 9], of: [10, 15], rest: -30 };
    expect(parse(own)).toEqual(own);
    expect(parse({ ...own, sets: 'more' })).toEqual({ ...own, sets: undefined });
    expect(parse({ ...own, rest: 9000 })).toEqual({ ...own, rest: undefined });
    expect(parse('own')).toBeUndefined();
  });
});
