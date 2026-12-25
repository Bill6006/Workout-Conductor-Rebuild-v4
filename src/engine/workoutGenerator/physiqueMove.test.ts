import { describe, expect, it } from 'vitest';
import { requireExercise } from '../../catalog/exercises/catalog';
import type { TrainingRole } from '../../catalog/exercises/exerciseSchema';
import { MUSCLE_IDS, type MuscleId } from '../../catalog/muscles/muscles';
import { RULES } from '../rules/ruleTable';
import { PHYSIQUE_PRESETS, type PhysiqueEmphasis } from '../volume/physique';
import type { WeeklyVolume } from '../volume/weeklyVolume';
import type { BlockKind, SetPrescription, WorkoutBlock, WorkoutEntry } from '../workout/types';
import { WorkoutEntrySchema } from '../workout/workoutSchema';
import {
  giveToPhysique,
  isPhysiqueMoveLine,
  physiqueMoveLine,
  physiqueMoveLines,
  settleGiven,
  type MoveContext,
} from './physiqueMove';
import { withPhysiqueLines } from './physiquePlace';
import { spares } from './physiqueSpare';

/**
 * A set moved for the Physique Goal (docs/research/physique-goal.md), rule by rule, on plans made by
 * hand: a session "fits" here while it holds no more working sets than a limit, so each case says
 * exactly what room it has. The plans the app builds are read in physiquePlan.test.ts.
 */

const workingSet = (index: number): SetPrescription => ({
  index,
  kind: 'working',
  targetReps: [10, 12],
  targetRir: 2,
  targetWeight: null,
  restSeconds: 60,
});
const lift = (
  exerciseId: string,
  sets: number,
  role: TrainingRole = 'isolation',
  extra: Partial<WorkoutEntry> = {},
): WorkoutEntry => ({
  id: `e-${exerciseId}`,
  exerciseId,
  role,
  sets: Array.from({ length: sets }, (_, index) => workingSet(index)),
  restSeconds: 60,
  warmupSets: 0,
  dropSet: false,
  chosenFor: [],
  locked: false,
  pinned: false,
  ...extra,
});
const blockOf = (entries: WorkoutEntry[], kind: BlockKind = 'straight'): WorkoutBlock => ({
  id: `b-${entries[0]!.id}`,
  kind,
  label: '',
  entries,
  rounds: 1,
  restBetweenRoundsSeconds: 0,
});
const working = (entry: WorkoutEntry) => entry.sets.filter((set) => set.kind === 'working').length;
const allSets = (blocks: readonly WorkoutBlock[]) =>
  blocks.flatMap((block) => block.entries).reduce((sum, entry) => sum + working(entry), 0);

type Need = Partial<Record<MuscleId, number>>;

const each = <T>(value: T) =>
  Object.fromEntries(MUSCLE_IDS.map((muscle) => [muscle, value])) as Record<MuscleId, T>;
/** Every muscle with its week and more behind it: what today owes it alone says what it can spare. */
const PLENTY: WeeklyVolume = each({ direct: 30, indirect: 0 });

/** The step run on these lifts, each its own block, in a session with room for `limit` sets. */
function moved(
  lifts: WorkoutEntry[],
  carry: Need,
  limit: number,
  overrides: Partial<MoveContext> = {},
  emphasis: PhysiqueEmphasis = PHYSIQUE_PRESETS['v-taper'],
) {
  const blocks = overrides.blocks ?? lifts.map((entry) => blockOf([entry]));
  giveToPhysique({
    blocks,
    carry,
    emphasis,
    exerciseOf: requireExercise,
    takes: (_block, entry, muscle) =>
      requireExercise(entry.exerciseId).primaryMuscles.includes(muscle),
    untouchable: () => false,
    spares: spares({ carry, targets: each(10), weeks: [PLENTY], keeps: () => false }),
    isDone: () => false,
    value: () => 0,
    fits: () => allSets(blocks) <= limit,
    sync: () => undefined,
    ...overrides,
  });
  const byId = new Map(blocks.flatMap((block) => block.entries).map((entry) => [entry.id, entry]));
  return (exerciseId: string) => byId.get(`e-${exerciseId}`)!;
}

/** A lateral raise and a curl of three sets each: six sets, the side delts owed two more. */
const raiseAndCurl = () => [lift('lateral-raise', 3), lift('ez-bar-curl', 3)];
const OWED: Need = { 'side-delts': 5 };

describe('a set for a muscle the physique emphasises', () => {
  it('goes into the room the session has, with no lift giving one', () => {
    // The review: a set was moved in a session with the minute for it.
    const at = moved(raiseAndCurl(), OWED, 8);
    expect(working(at('lateral-raise'))).toBe(5);
    expect(working(at('ez-bar-curl'))).toBe(3);
    expect(at('lateral-raise').carried).toBe(2);
    expect(at('lateral-raise').carriedFor).toEqual(['side-delts']);
    expect(at('lateral-raise').carriedFrom).toBeUndefined();
    expect(at('ez-bar-curl').gave).toBeUndefined();
  });

  it('is moved from an isolation lift once the room is used, the two lifts keeping the link', () => {
    const at = moved(raiseAndCurl(), OWED, 7);
    expect(working(at('lateral-raise'))).toBe(5);
    expect(working(at('ez-bar-curl'))).toBe(2);
    expect(at('lateral-raise').carried).toBe(2);
    expect(at('lateral-raise').carriedFrom).toEqual(['e-ez-bar-curl']);
    expect(at('ez-bar-curl').gave).toEqual({ to: 'e-lateral-raise', for: 'side-delts' });
    // The session holds what it had room for, and no more.
    expect(working(at('lateral-raise')) + working(at('ez-bar-curl'))).toBe(7);
  });

  it('stops at what the week owes: nothing for under one set', () => {
    const at = moved(raiseAndCurl(), { 'side-delts': 3.5 }, 20);
    expect(working(at('lateral-raise'))).toBe(3);
    expect(at('lateral-raise').carried).toBeUndefined();
    expect(working(moved(raiseAndCurl(), { 'side-delts': 4 }, 20)('lateral-raise'))).toBe(4);
  });

  it('is given only to a muscle the physique names', () => {
    // The chest is owed two sets and the V-taper does not name it: the need's own pass is its.
    const lifts = [lift('barbell-bench-press', 3, 'primary-hypertrophy'), lift('ez-bar-curl', 3)];
    const at = moved(lifts, { chest: 5 }, 20);
    expect(working(at('barbell-bench-press'))).toBe(3);
    // Named by another physique, it takes them.
    const upper = moved(
      [lift('barbell-bench-press', 3, 'primary-hypertrophy'), lift('ez-bar-curl', 3)],
      { chest: 5 },
      20,
      {},
      PHYSIQUE_PRESETS['upper-body'],
    );
    expect(working(upper('barbell-bench-press'))).toBe(5);
  });

  it('does nothing with no physique, and nothing with no need', () => {
    expect(working(moved(raiseAndCurl(), OWED, 20, {}, {})('lateral-raise'))).toBe(3);
    expect(working(moved(raiseAndCurl(), {}, 20)('lateral-raise'))).toBe(3);
  });

  it('goes to a lift the need’s own rule lets take it, and to none where it lets none', () => {
    const at = moved(raiseAndCurl(), OWED, 20, { takes: () => false });
    expect(working(at('lateral-raise'))).toBe(3);
    expect(at('ez-bar-curl').gave).toBeUndefined();
  });

  it('goes to a lift that is not the main lift first, then to the one given fewest', () => {
    const lifts = [
      lift('dumbbell-shoulder-press', 3, 'primary-strength'),
      lift('lateral-raise', 3),
      lift('cable-lateral-raise', 3),
    ];
    const takes: MoveContext['takes'] = (_block, entry) =>
      entry.exerciseId !== 'dumbbell-shoulder-press' || true;
    const at = moved(lifts, { 'side-delts': 12 }, 20, {
      takes: (block, entry, muscle) =>
        takes(block, entry, muscle) &&
        [
          ...requireExercise(entry.exerciseId).primaryMuscles,
          ...requireExercise(entry.exerciseId).secondaryMuscles,
        ].includes(muscle),
    });
    // Each set goes to the raise given fewest so far; the press, the main lift, takes none.
    expect(working(at('dumbbell-shoulder-press'))).toBe(3);
    expect(at('lateral-raise').carried).toBe(at('cable-lateral-raise').carried);
    expect(at('lateral-raise').carried).toBeGreaterThanOrEqual(1);
  });

  it('serves the most emphasised muscle first, then the one owed more', () => {
    // One set of room: the side delts (the most) take it before the upper chest (the lesser).
    const lifts = () => [
      lift('incline-dumbbell-press', 3, 'secondary-hypertrophy'),
      lift('lateral-raise', 3),
    ];
    const one = moved(lifts(), { 'upper-chest': 5, 'side-delts': 5 }, 7);
    expect(working(one('lateral-raise'))).toBe(4);
    expect(working(one('incline-dumbbell-press'))).toBe(3);
    // Two muscles of the same share: the one owed more.
    const both = moved(
      [lift('lateral-raise', 3), lift('straight-arm-pulldown', 3)],
      { 'side-delts': 4, lats: 5 },
      7,
    );
    expect(working(both('straight-arm-pulldown'))).toBe(4);
    expect(working(both('lateral-raise'))).toBe(3);
  });
});

describe('the lift that gives a set', () => {
  const given = (curl: WorkoutEntry, carry: Need = OWED, overrides: Partial<MoveContext> = {}) => {
    // A session full at the sets it holds: the raise's set comes only from a lift that gives one.
    const at = moved([lift('lateral-raise', 3), curl], carry, 3 + working(curl), overrides);
    return at(curl.exerciseId).gave !== undefined;
  };

  it('is an isolation lift with three sets or more still to do', () => {
    expect(given(lift('ez-bar-curl', 3))).toBe(true);
    // Never under two sets.
    expect(given(lift('ez-bar-curl', 2))).toBe(false);
    // A compound lift gives none, whatever its muscles have.
    for (const role of ['primary-strength', 'secondary-strength', 'primary-hypertrophy'] as const) {
      expect(given(lift('ez-bar-curl', 4, role)), role).toBe(false);
    }
    expect(given(lift('ez-bar-curl', 4, 'secondary-hypertrophy'))).toBe(false);
    expect(given(lift('ez-bar-curl', 4, 'finisher'))).toBe(true);
  });

  it('keeps every muscle it works directly at what today owes it, within half a set', () => {
    // The biceps are owed two of the curl's three sets: one to spare. Half a set short is what a
    // muscle the need leaves out may be too.
    expect(given(lift('ez-bar-curl', 3), { ...OWED, biceps: 2 })).toBe(true);
    expect(given(lift('ez-bar-curl', 3), { ...OWED, biceps: 2.5 })).toBe(true);
    // Owed all three: none to spare.
    expect(given(lift('ez-bar-curl', 3), { ...OWED, biceps: 3 })).toBe(false);
  });

  it('keeps every muscle it works secondarily too: half a set of it goes with the set', () => {
    // The review: the curl gave a set the forearms were short of. Three sets of curls are a set and
    // a half for the forearms.
    expect(given(lift('ez-bar-curl', 3), { ...OWED, forearms: 1.5 })).toBe(true);
    expect(given(lift('ez-bar-curl', 3), { ...OWED, forearms: 2 })).toBe(false);
    // The leg curl works the calves secondarily: short of their week, it gives none.
    const legs = (carry: Need) =>
      moved(
        [lift('leg-extension', 3), lift('leg-curl', 3)],
        carry,
        6,
        {},
        PHYSIQUE_PRESETS['lower-body'],
      )('leg-curl').gave !== undefined;
    expect(legs({ quads: 5 })).toBe(true);
    expect(legs({ quads: 5, calves: 2 })).toBe(false);
  });

  it('is none that works a muscle under its own weekly target, whatever today owes it', () => {
    // The owner, 2026-12-24: emphasis on some muscles never leaves another neglected. The curl works
    // the forearms at half: short of their week, they lose nothing.
    const week = (sets: Partial<Record<MuscleId, number>>): WeeklyVolume => ({
      ...PLENTY,
      ...Object.fromEntries(
        Object.entries(sets).map(([muscle, direct]) => [muscle, { direct, indirect: 0 }]),
      ),
    });
    const after = (weeks: WeeklyVolume[], keeps: MuscleId[] = []) =>
      given(lift('ez-bar-curl', 3), OWED, {
        spares: spares({
          carry: OWED,
          targets: each(10),
          weeks,
          keeps: (muscle) => keeps.includes(muscle),
        }),
      });
    expect(after([week({ biceps: 8, forearms: 9 })])).toBe(true);
    expect(after([week({ biceps: 7.5, forearms: 9 })])).toBe(false);
    expect(after([week({ biceps: 8, forearms: 8.5 })])).toBe(false);
    expect(after([week({})], ['forearms'])).toBe(false);
  });

  it('is never a lift the plan holds, one stopped, one with a drop set, or one in a circuit', () => {
    expect(given(lift('ez-bar-curl', 3), OWED, { untouchable: () => true })).toBe(false);
    expect(
      given(lift('ez-bar-curl', 3, 'isolation', { stopped: { owed: 1 } as never }), OWED),
    ).toBe(false);
    expect(given(lift('ez-bar-curl', 3, 'isolation', { dropSet: true }), OWED)).toBe(false);
    const raise = lift('lateral-raise', 3);
    const curl = lift('ez-bar-curl', 3);
    const pushdown = lift('cable-triceps-pushdown', 3);
    const circuit = [blockOf([raise]), blockOf([curl, pushdown], 'circuit')];
    moved([], OWED, 9, { blocks: circuit });
    expect(curl.gave).toBeUndefined();
    expect(pushdown.gave).toBeUndefined();
    // The same two lifts in a superset give.
    const again = [
      lift('lateral-raise', 3),
      lift('ez-bar-curl', 3),
      lift('cable-triceps-pushdown', 3),
    ];
    const superset = [blockOf([again[0]!]), blockOf([again[1]!, again[2]!], 'superset')];
    // The side delts owed one set: one of the two gives it.
    moved([], { 'side-delts': 4 }, 9, { blocks: superset });
    expect([again[1]!.gave, again[2]!.gave].filter(Boolean)).toHaveLength(1);
  });

  it('gives one set at most, and keeps two sets still to do', () => {
    // Four sets of curls, the side delts owed three: one set from the curl, no second.
    const at = moved([lift('lateral-raise', 3), lift('ez-bar-curl', 4)], { 'side-delts': 6 }, 7);
    expect(working(at('ez-bar-curl'))).toBe(3);
    expect(working(at('lateral-raise'))).toBe(4);
    // With a set of it done, three sets leave two to do: it gives none.
    expect(given(lift('ez-bar-curl', 3), OWED, { isDone: (_id, index) => index === 0 })).toBe(
      false,
    );
    // The set that goes is the last one not yet done.
    const curl = lift('ez-bar-curl', 4);
    moved([lift('lateral-raise', 3), curl], OWED, 7, { isDone: (_id, index) => index === 0 });
    expect(curl.sets.map((set) => set.index)).toEqual([0, 1, 2]);
  });

  it('is the lift the plan values least', () => {
    const lifts = () => [
      lift('lateral-raise', 3),
      lift('ez-bar-curl', 3),
      lift('cable-triceps-pushdown', 3),
    ];
    const value = (low: string) => (entry: WorkoutEntry) => (entry.exerciseId === low ? 1 : 2);
    const first = moved(lifts(), { 'side-delts': 4 }, 9, { value: value('ez-bar-curl') });
    expect(first('ez-bar-curl').gave).toBeDefined();
    expect(first('cable-triceps-pushdown').gave).toBeUndefined();
    const second = moved(lifts(), { 'side-delts': 4 }, 9, {
      value: value('cable-triceps-pushdown'),
    });
    expect(second('cable-triceps-pushdown').gave).toBeDefined();
    expect(second('ez-bar-curl').gave).toBeUndefined();
  });

  it('gives at most two sets a session, whatever the week owes', () => {
    expect(RULES.physiqueMoves.value).toBe(2);
    const at = moved(
      [
        lift('lateral-raise', 3),
        lift('ez-bar-curl', 3),
        lift('cable-triceps-pushdown', 3),
        lift('leg-extension', 3),
        lift('cable-crunch', 3),
      ],
      { 'side-delts': 9 },
      15,
    );
    expect(working(at('lateral-raise'))).toBe(5);
    expect(at('lateral-raise').carriedFrom).toHaveLength(2);
    const givers = ['ez-bar-curl', 'cable-triceps-pushdown', 'leg-extension', 'cable-crunch'];
    expect(givers.filter((id) => at(id).gave !== undefined)).toHaveLength(2);
  });

  it('puts both lifts back where the set costs more than the one given frees', () => {
    // A session that fits at six sets only while the raise holds three: the move does not fit.
    const raise = lift('lateral-raise', 3);
    const curl = lift('ez-bar-curl', 3);
    const blocks = [blockOf([raise]), blockOf([curl])];
    moved([], OWED, 6, { blocks, fits: () => working(raise) <= 3 });
    expect(working(raise)).toBe(3);
    expect(working(curl)).toBe(3);
    expect(raise.carried).toBeUndefined();
    expect(raise.carriedFrom).toBeUndefined();
    expect(curl.gave).toBeUndefined();
    expect(curl.sets.map((set) => set.index)).toEqual([0, 1, 2]);
  });

  it('tells each lift’s block of the change', () => {
    const synced: string[] = [];
    moved(raiseAndCurl(), OWED, 7, { sync: (entry) => synced.push(entry.exerciseId) });
    expect(synced).toContain('lateral-raise');
    expect(synced).toContain('ez-bar-curl');
  });
});

describe('a set moved, once the plan changes', () => {
  /** A raise holding one set the curl gave it. */
  const linked = () => {
    const raise = lift('lateral-raise', 4, 'isolation', {
      carried: 1,
      carriedFor: ['side-delts'],
      carriedFrom: ['e-ez-bar-curl'],
    });
    const curl = lift('ez-bar-curl', 2, 'isolation', {
      gave: { to: 'e-lateral-raise', for: 'side-delts' },
    });
    return { raise, curl };
  };
  const never = () => false;

  it('stands while both lifts hold their ends of it', () => {
    const { raise, curl } = linked();
    expect(settleGiven([raise, curl], never)).toBe(false);
    expect(raise.carriedFrom).toEqual(['e-ez-bar-curl']);
    expect(curl.gave).toEqual({ to: 'e-lateral-raise', for: 'side-delts' });
    expect(working(curl)).toBe(2);
  });

  it('goes back to the lift that gave it when the set is held back', () => {
    // The review: the set moved was later held back, and the curl was left a set short.
    const { raise, curl } = linked();
    raise.sets = raise.sets.slice(0, 3);
    delete raise.carried;
    delete raise.carriedFor;
    const synced: string[] = [];
    expect(settleGiven([raise, curl], never, (entry) => synced.push(entry.exerciseId))).toBe(true);
    expect(raise.carriedFrom).toBeUndefined();
    expect(curl.gave).toBeUndefined();
    expect(working(curl)).toBe(3);
    // The set back is a copy of the lift's last, with an index of its own, in its place.
    expect(curl.sets.map((set) => set.index)).toEqual([0, 1, 2]);
    expect(curl.sets[2]).toEqual({ ...curl.sets[1], index: 2 });
    expect(synced).toEqual(['ez-bar-curl']);
  });

  it('goes back when the lift that took it is gone, or is another lift', () => {
    const gone = linked();
    expect(settleGiven([gone.curl], never)).toBe(true);
    expect(working(gone.curl)).toBe(3);
    expect(gone.curl.gave).toBeUndefined();
    // Swapped: what stands there holds no set of the curl's.
    const swapped = linked();
    const standIn = lift('cable-lateral-raise', 3, 'isolation', { id: 'e-lateral-raise' });
    expect(settleGiven([standIn, swapped.curl], never)).toBe(true);
    expect(working(swapped.curl)).toBe(3);
  });

  it('stays with the lift that took it, as a set the need gave, when the giver is gone', () => {
    const { raise } = linked();
    expect(settleGiven([raise], never)).toBe(false);
    expect(raise.carriedFrom).toBeUndefined();
    expect(raise.carried).toBe(1);
    expect(working(raise)).toBe(4);
    // A giver rebuilt, its link gone, is no giver either.
    const again = linked();
    delete again.curl.gave;
    again.curl.sets = lift('ez-bar-curl', 3).sets;
    expect(settleGiven([again.raise, again.curl], never)).toBe(false);
    expect(again.raise.carriedFrom).toBeUndefined();
    expect(working(again.curl)).toBe(3);
  });

  it('does not come back to a lift begun or stopped since: it keeps the sets it has', () => {
    const begun = linked();
    delete begun.raise.carried;
    expect(settleGiven([begun.raise, begun.curl], (_id, index) => index === 0)).toBe(false);
    expect(working(begun.curl)).toBe(2);
    expect(begun.curl.gave).toBeUndefined();
    const stopped = linked();
    delete stopped.raise.carried;
    stopped.curl.stopped = { owed: 1 } as never;
    expect(settleGiven([stopped.raise, stopped.curl], never)).toBe(false);
    expect(working(stopped.curl)).toBe(2);
  });

  it('does not come back to a count the lifter set by hand: the count is theirs', () => {
    // The review's fuzz: a set given back on top of a count set by hand left the curl a set more
    // than the lifter chose.
    const { raise, curl } = linked();
    delete raise.carried;
    curl.manual = { sets: true };
    expect(settleGiven([raise, curl], never)).toBe(false);
    expect(working(curl)).toBe(2);
    expect(curl.gave).toBeUndefined();
    expect(raise.carriedFrom).toBeUndefined();
  });

  it('keeps as many givers as the lift still holds sets from, the first of them', () => {
    const raise = lift('lateral-raise', 4, 'isolation', {
      carried: 1,
      carriedFor: ['side-delts'],
      carriedFrom: ['e-ez-bar-curl', 'e-cable-triceps-pushdown'],
    });
    const curl = lift('ez-bar-curl', 2, 'isolation', {
      gave: { to: 'e-lateral-raise', for: 'side-delts' },
    });
    const pushdown = lift('cable-triceps-pushdown', 2, 'isolation', {
      gave: { to: 'e-lateral-raise', for: 'side-delts' },
    });
    // Two sets were moved to it and one has been held back: the second giver takes its set back.
    expect(settleGiven([raise, curl, pushdown], never)).toBe(true);
    expect(raise.carriedFrom).toEqual(['e-ez-bar-curl']);
    expect(working(curl)).toBe(2);
    expect(working(pushdown)).toBe(3);
    expect(pushdown.gave).toBeUndefined();
  });
});

describe('what the plan says of a set moved', () => {
  const line = physiqueMoveLine('EZ-Bar Curl', 'Lateral Raise', ['biceps'], 'side-delts');

  it('names the two lifts, the muscle it is for, and the muscles the week has covered', () => {
    expect(line).toBe(
      'A set moved from EZ-Bar Curl to Lateral Raise: your physique goal asks the week for more side delts, and it already has the biceps covered.',
    );
    expect(physiqueMoveLine('Hammer Curl', 'Lateral Raise', ['biceps', 'forearms'], 'lats')).toBe(
      'A set moved from Hammer Curl to Lateral Raise: your physique goal asks the week for more lats, and it already has the biceps and forearms covered.',
    );
    expect(isPhysiqueMoveLine(line)).toBe(true);
    expect(isPhysiqueMoveLine('Trimmed one set from EZ-Bar Curl.')).toBe(false);
    expect(isPhysiqueMoveLine('A set moved from EZ-Bar Curl to Lateral Raise.')).toBe(false);
    // Nor one of another kind that starts the same way.
    expect(isPhysiqueMoveLine(`${line} The rest stays.`)).toBe(false);
  });

  it('is read from the plan as it stands: none for a set no longer held', () => {
    const raise = lift('lateral-raise', 4, 'isolation', {
      carried: 1,
      carriedFrom: ['e-ez-bar-curl'],
    });
    const curl = lift('ez-bar-curl', 2, 'isolation', {
      gave: { to: 'e-lateral-raise', for: 'side-delts' },
    });
    const blocks = [blockOf([raise]), blockOf([curl])];
    expect(physiqueMoveLines(blocks, requireExercise)).toEqual([line]);
    // The stale line of another move goes, and the plan's other steps stay, the move's last.
    const stale = physiqueMoveLine('Cable Triceps Pushdown', 'Lateral Raise', ['triceps'], 'lats');
    expect(
      withPhysiqueLines(['Trimmed one set from Leg Curl.', stale], { blocks }, requireExercise),
    ).toEqual(['Trimmed one set from Leg Curl.', line]);
    // The link broken at either end: no line.
    delete raise.carriedFrom;
    expect(physiqueMoveLines(blocks, requireExercise)).toEqual([]);
    expect(
      withPhysiqueLines(['Trimmed one set from Leg Curl.', line], { blocks }, requireExercise),
    ).toEqual(['Trimmed one set from Leg Curl.']);
    raise.carriedFrom = ['e-ez-bar-curl'];
    delete curl.gave;
    expect(physiqueMoveLines(blocks, requireExercise)).toEqual([]);
  });
});

describe('the link, as the plan stores it', () => {
  it('keeps a readable link, and drops an unreadable one alone, never the lift', () => {
    const raise = lift('lateral-raise', 4, 'isolation', {
      carried: 1,
      carriedFor: ['side-delts'],
      carriedFrom: ['e-ez-bar-curl'],
    });
    const curl = lift('ez-bar-curl', 2, 'isolation', {
      gave: { to: 'e-lateral-raise', for: 'side-delts' },
    });
    expect(WorkoutEntrySchema.parse(raise).carriedFrom).toEqual(['e-ez-bar-curl']);
    expect(WorkoutEntrySchema.parse(curl).gave).toEqual({
      to: 'e-lateral-raise',
      for: 'side-delts',
    });
    const damaged = WorkoutEntrySchema.parse({ ...raise, carriedFrom: [3, ''] });
    expect(damaged.carriedFrom).toBeUndefined();
    expect(damaged.carried).toBe(1);
    expect(damaged.sets).toEqual(raise.sets);
    for (const gave of [{ to: '', for: 'side-delts' }, { to: 'e-x', for: 'wings' }, 'e-x']) {
      const parsed = WorkoutEntrySchema.parse({ ...curl, gave });
      expect(parsed.gave, JSON.stringify(gave)).toBeUndefined();
      expect(parsed.sets).toEqual(curl.sets);
    }
    // What a newer copy wrote beside the link stays.
    expect(
      WorkoutEntrySchema.parse({ ...curl, gave: { to: 'e-x', for: 'lats', why: 'later' } }).gave,
    ).toEqual({ to: 'e-x', for: 'lats', why: 'later' });
  });
});
