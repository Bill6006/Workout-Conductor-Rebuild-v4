import { describe, expect, it } from 'vitest';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { requireExercise } from '../../catalog/exercises/catalog';
import {
  GYM,
  lifter,
  onDays,
  plannedWeeks,
  withPhysiqueGoal,
  type PlannedDay,
} from '../../test/physiqueWeeks';
import { ownSettings, type OwnMark } from '../progression/ownSettings';
import { prescribeFor } from '../progression/roles';
import { allEntries, type WorkoutEntry } from '../workout/types';
import { generateWorkout } from './generate';

/**
 * The lifter's own number of sets under a Physique Goal (docs/research/adaptive-learning.md, Your own
 * changes): what the physique moves between lifts neither adds to a lift at a count of the lifter's own
 * nor takes from one. Weeks planned as the store plans them. Synthetic data only.
 */

const taper = withPhysiqueGoal(onDays(lifter(), ['mon', 'tue', 'thu', 'fri']), 'v-taper');
const working = (entry: WorkoutEntry) => entry.sets.filter((set) => set.kind === 'working').length;

/** A day of the weeks planned from a log, its side delts owed all a lift may be given. */
const planned = (day: PlannedDay, history: readonly WorkoutRecord[]) =>
  allEntries(
    generateWorkout({
      profile: taper,
      location: GYM,
      history: [...history],
      now: day.now,
      duration: 'default',
      constraints: { ...day.constraints, carry: { ...day.constraints.carry, 'side-delts': 9 } },
    }).blocks,
  );

/** The log as workouts done, not plans read ahead, every session of a lift saying what its lifter asks. */
const asking = (history: readonly WorkoutRecord[], id: string, own: OwnMark): WorkoutRecord[] =>
  history.map((record) => ({
    ...record,
    id: `done-${record.startedAt}`,
    entries: record.entries.map((entry) => (entry.exerciseId === id ? { ...entry, own } : entry)),
  }));

const plans = plannedWeeks(taper, 8).days.map((day) => ({
  day,
  entries: planned(day, day.before),
}));

/** Each day with a lift of the kind, done often enough for a setting: the lift, and the log with it. */
const daysWith = (kind: (entry: WorkoutEntry) => boolean, own: OwnMark) =>
  plans.flatMap(({ day, entries }) => {
    const entry = entries.find((one) => {
      const history = asking(day.before, one.exerciseId, own);
      return kind(one) && ownSettings(one.exerciseId, history).sets !== undefined;
    });
    return entry ? [{ day, entry, history: asking(day.before, entry.exerciseId, own) }] : [];
  });

const ruleOf = (entry: WorkoutEntry, history: readonly WorkoutRecord[]) =>
  prescribeFor(requireExercise(entry.exerciseId), entry.role, taper, history).sets;

describe('a lift at its lifter’s own count, under a Physique Goal', () => {
  it('takes none of the sets the physique moves', () => {
    const found = daysWith((entry) => entry.carriedFrom !== undefined, { sets: 0 });
    expect(found.length).toBeGreaterThan(0);
    for (const { day, entry, history } of found) {
      expect(working(entry)).toBeGreaterThan(ruleOf(entry, history));
      const now = planned(day, history).find((one) => one.exerciseId === entry.exerciseId);
      expect(now?.carriedFrom, day.now).toBeUndefined();
      expect(now?.carried).toBeUndefined();
      expect(working(now!)).toBe(ruleOf(entry, history));
    }
  }, 60_000);

  it('gives none', () => {
    const found = daysWith((entry) => entry.gave !== undefined, { sets: 0 });
    expect(found.length).toBeGreaterThan(0);
    for (const { day, entry, history } of found) {
      expect(working(entry)).toBeLessThan(ruleOf(entry, history));
      const now = planned(day, history).find((one) => one.exerciseId === entry.exerciseId);
      expect(now?.gave, day.now).toBeUndefined();
      expect(working(now!)).toBe(ruleOf(entry, history));
    }
  }, 60_000);
});
