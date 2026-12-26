import { describe, expect, it } from 'vitest';
import { WorkoutRecordSchema, type WorkoutRecord } from '../../core/validation/workoutRecord';
import { RECORD_NOW, record, type SetSpec } from '../../test/records';
import { plannedId } from '../workout/planned';
import { withSwap } from './lastingSwaps';
import {
  everTurnedAway,
  leftOutOften,
  swappedInFor,
  swapsToEnd,
  swapsToKeep,
  type TurnedAway,
} from './turnedAway';

/**
 * A lift the lifter keeps turning away (docs/research/adaptive-learning.md, Your own changes).
 * Synthetic data only.
 */

const ROW = 'barbell-row';
const CABLE = 'seated-cable-row';
const sets = Array<SetSpec>(3).fill([10, 100, 2]);

/** A workout `daysAgo` that trained `did` and turned the barbell row away as said. */
const day = (
  daysAgo: number,
  did: string,
  away?: Pick<TurnedAway, 'why' | 'for'>,
): WorkoutRecord => ({
  ...record(daysAgo, did, sets, [8, 12]),
  ...(away ? { turnedAway: [{ ...away, exerciseId: ROW }] } : {}),
});
const swapped = (daysAgo: number, to = CABLE) => day(daysAgo, to, { why: 'swap', for: to });
const skipped = (daysAgo: number) => day(daysAgo, 'push-up', { why: 'skip' });
const sore = (daysAgo: number) => day(daysAgo, CABLE, { why: 'comfort', for: CABLE });
const rowed = (daysAgo: number) => day(daysAgo, ROW);
const ago = (days: number) => new Date(Date.parse(RECORD_NOW) - days * 86_400_000).toISOString();

describe('a swap the lifter keeps making', () => {
  it('is the same lift in each of the last three turns, over a fortnight or more', () => {
    expect(swappedInFor(ROW, [swapped(16), swapped(9), swapped(2)])).toEqual({
      to: CABLE,
      times: 3,
    });
    expect(swappedInFor(ROW, [swapped(16), swapped(2)])).toBeNull();
    // Three in one fortnight are one busy spell; the run may be longer than three.
    expect(swappedInFor(ROW, [swapped(9), swapped(5), swapped(2)])).toBeNull();
    expect(swappedInFor(ROW, [swapped(16), swapped(9), swapped(5), swapped(2)])).toEqual({
      to: CABLE,
      times: 4,
    });
  });

  it('is none while the lifter trains the lift between, or takes another in its place', () => {
    expect(swappedInFor(ROW, [swapped(23), swapped(16), rowed(9), swapped(2)])).toBeNull();
    expect(swappedInFor(ROW, [swapped(16), swapped(9, 'pull-up'), swapped(2)])).toBeNull();
    expect(swappedInFor(ROW, [swapped(16), skipped(9), swapped(2)])).toBeNull();
    expect(swappedInFor(ROW, [swapped(16), swapped(9), swapped(5), rowed(2)])).toBeNull();
    expect(swappedInFor(ROW, [])).toBeNull();
    // Trained in the very workout that says it was turned away: it was not.
    const both = { ...swapped(9), entries: [...swapped(9).entries, ...rowed(9).entries] };
    expect(swappedInFor(ROW, [swapped(16), both, swapped(2)])).toBeNull();
  });

  it('is read whatever order the log is in, and past the plans read ahead', () => {
    const log = [swapped(2), swapped(16), swapped(9)];
    expect(swappedInFor(ROW, log)?.times).toBe(3);
    const ahead = { ...rowed(-3), id: plannedId(ago(-3)) };
    expect(swappedInFor(ROW, [...log, ahead])?.times).toBe(3);
  });

  it('ends when the lifter swaps the plan’s own back in, unless they said to keep it', () => {
    const back = day(2, ROW, { why: 'swap', for: ROW });
    const swappedBack = { ...back, turnedAway: [{ exerciseId: CABLE, why: 'swap', for: ROW }] };
    const learned = withSwap([], ROW, CABLE, RECORD_NOW, { weeks: 12 });
    const ends = (newest: WorkoutRecord, swaps = learned, before: WorkoutRecord[] = []) =>
      swapsToEnd([...before, newest], newest, swaps, RECORD_NOW);
    expect(ends(swappedBack)).toEqual([ROW]);
    expect(ends(swappedBack, withSwap([], ROW, CABLE, RECORD_NOW))).toEqual([]);
    // Another lift taken in the stand-in's place is the day's; so is the lift trained elsewhere.
    const other = { ...back, turnedAway: [{ exerciseId: CABLE, why: 'swap', for: 'pull-up' }] };
    expect(ends(other)).toEqual([]);
    const sorely = { ...back, turnedAway: [{ exerciseId: CABLE, why: 'comfort', for: ROW }] };
    expect(ends(sorely)).toEqual([]);
    expect(ends(rowed(2))).toEqual([]);
  });

  it('ends once the lift it brings in is left out as often itself, never one they said to keep', () => {
    const without = (daysAgo: number): WorkoutRecord => ({
      ...day(daysAgo, 'push-up'),
      turnedAway: [{ exerciseId: CABLE, why: 'skip' }],
    });
    const learned = withSwap([], ROW, CABLE, RECORD_NOW, { weeks: 12 });
    const log = [without(16), without(9), without(2)];
    const ends = (history: WorkoutRecord[], swaps = learned) =>
      swapsToEnd(history, history.at(-1)!, swaps, RECORD_NOW);
    expect(ends(log.slice(1))).toEqual([]);
    expect(ends(log)).toEqual([ROW]);
    expect(ends(log, withSwap([], ROW, CABLE, RECORD_NOW))).toEqual([]);
  });

  it('is kept once, from the workout that makes it one, and never over a choice of theirs', () => {
    const log = [swapped(16), swapped(9), swapped(2)];
    const newest = log[2]!;
    const none = new Set<string>();
    const due = [{ from: ROW, to: CABLE, times: 3 }];
    expect(swapsToKeep(log, newest, [], none)).toEqual(due);
    expect(swapsToKeep(log, record(2, CABLE, sets), [], none)).toEqual([]);
    expect(swapsToKeep(log, newest, [], new Set([ROW]))).toEqual([]);
    const kept = withSwap([], ROW, 'pull-up', RECORD_NOW);
    expect(swapsToKeep(log, newest, kept, none)).toEqual([]);
    expect(swapsToKeep(log.slice(1), newest, [], none)).toEqual([]);
  });
});

describe('a lift left out more often than not', () => {
  it('is one turned away in its newest turn and two of the three before', () => {
    expect(leftOutOften(ROW, [skipped(9), skipped(2)], RECORD_NOW)).toBeNull();
    expect(leftOutOften(ROW, [skipped(16), rowed(9), skipped(2)], RECORD_NOW)).toBeNull();
    expect(leftOutOften(ROW, [skipped(23), rowed(16), swapped(9), skipped(2)], RECORD_NOW)).toEqual(
      { comfort: false, times: 3, of: 4 },
    );
    // One busy week is no habit: the first is a fortnight or more before the newest.
    const week = [skipped(7), skipped(5), skipped(2)];
    expect(leftOutOften(ROW, week, RECORD_NOW)).toBeNull();
    expect(leftOutOften(ROW, [skipped(17), rowed(10), ...week], RECORD_NOW)?.times).toBe(3);
    // Trained the last time, it is the lifter's again, however often it was left out before.
    expect(
      leftOutOften(ROW, [skipped(23), skipped(16), skipped(9), rowed(2)], RECORD_NOW),
    ).toBeNull();
    // Only the last four turns are read.
    const old = [skipped(40), skipped(33), rowed(23), rowed(16), rowed(9), skipped(2)];
    expect(leftOutOften(ROW, old, RECORD_NOW)).toBeNull();
  });

  it('takes two for comfort, in one week too, the newest of any kind', () => {
    expect(leftOutOften(ROW, [sore(9)], RECORD_NOW)).toBeNull();
    expect(leftOutOften(ROW, [sore(5), skipped(2)], RECORD_NOW)).toBeNull();
    expect(leftOutOften(ROW, [sore(7), sore(5), skipped(2)], RECORD_NOW)?.comfort).toBe(true);
    expect(leftOutOften(ROW, [sore(16), rowed(9), sore(2)], RECORD_NOW)).toEqual({
      comfort: true,
      times: 2,
      of: 3,
    });
    expect(leftOutOften(ROW, [sore(16), sore(9), rowed(2)], RECORD_NOW)).toBeNull();
  });

  it('holds for eight weeks from the last time; left out once more, it holds again', () => {
    const log = [skipped(76), skipped(69), skipped(62)];
    expect(leftOutOften(ROW, log, ago(62 - 55))).not.toBeNull();
    expect(leftOutOften(ROW, log, ago(62 - 57))).toBeNull();
    expect(leftOutOften(ROW, [...log, skipped(2)], RECORD_NOW)).not.toBeNull();
  });

  it('reads a workout that trained it as trained, whatever else it says', () => {
    const both = [16, 9, 2].map((at) => day(at, ROW, { why: 'skip' }));
    expect(leftOutOften(ROW, both, RECORD_NOW)).toBeNull();
    expect(leftOutOften(ROW, [skipped(16), both[1]!, skipped(2)], RECORD_NOW)).toBeNull();
    expect(everTurnedAway(both)).toEqual([ROW]);
    expect(everTurnedAway([rowed(2)])).toEqual([]);
  });
});

describe('the record', () => {
  const parse = (turnedAway: unknown) =>
    WorkoutRecordSchema.parse({ ...rowed(2), turnedAway }).turnedAway;

  it('keeps each lift turned away, a reason this copy does not know too', () => {
    const lifts = [
      { exerciseId: ROW, why: 'swap', for: CABLE },
      { exerciseId: 'cable-fly', why: 'a reason from later' },
    ];
    expect(parse(lifts)).toEqual(lifts);
    expect(parse(undefined)).toBeUndefined();
  });

  it('drops one that does not read alone, and never the workout', () => {
    const good = { exerciseId: ROW, why: 'skip' };
    expect(parse([{ why: 'skip' }, good, 'row'])).toEqual([good]);
    expect(parse('rows')).toBeUndefined();
  });
});
