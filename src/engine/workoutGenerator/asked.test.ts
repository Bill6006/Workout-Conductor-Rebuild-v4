import { describe, expect, it } from 'vitest';
import { requireExercise } from '../../catalog/exercises/catalog';
import { MUSCLES } from '../../catalog/muscles/muscles';
import type { UserProfile } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import {
  GYM,
  lifter,
  onDays,
  plannedWeeks,
  setsFor,
  withPhysiqueGoal,
  type PlannedDay,
} from '../../test/physiqueWeeks';
import { ownSettings, withTrials, type Trial } from '../progression/ownSettings';
import { MOST_SETS } from '../progression/roles';
import type { Readiness } from '../recalibration/types';
import { RULES } from '../rules/ruleTable';
import {
  allEntries,
  givenOn,
  type DurationChoice,
  type GeneratedWorkout,
  type WorkoutEntry,
} from '../workout/types';
import { generateWorkout, spareReading, type GenerationConstraints } from './generate';
import { spares } from './physiqueSpare';

/**
 * The sets asked for apart from the week (docs/research/adaptive-learning.md): those a lifter keeps
 * adding to a lift, and a coach's step being tried. In whole plans, the weeks planned as the store plans
 * them. Synthetic data only.
 */

const FOUR = ['mon', 'tue', 'thu', 'fri'] as const;
const plain = onDays(lifter(), FOUR);
const taper = withPhysiqueGoal(plain, 'v-taper');
const LIFTS = [
  'cable-triceps-pushdown',
  'dumbbell-curl',
  'lateral-raise',
  'leg-press-calf-raise',
  'cable-fly',
  'leg-curl',
];

const FINE: Readiness = {
  energy: 4,
  soreness: 2,
  sleep: 4,
  motivation: 4,
  jointDiscomfort: [],
  timePressure: false,
};

/** The log as workouts done, not plans read ahead, every session of a lift adding `sets` to it. */
const asking = (history: readonly WorkoutRecord[], id: string, sets: number): WorkoutRecord[] =>
  history.map((record) => ({
    ...record,
    id: `done-${record.startedAt}`,
    entries: record.entries.map((entry) =>
      entry.exerciseId === id && sets > 0 ? { ...entry, own: { sets } } : entry,
    ),
  }));

const working = (entry: WorkoutEntry) => entry.sets.filter((set) => set.kind === 'working').length;
const on = (workout: GeneratedWorkout, id: string) =>
  allEntries(workout.blocks).find((entry) => entry.exerciseId === id);

interface Asked {
  sets?: number;
  trial?: Trial;
  length?: DurationChoice;
  change?: Partial<GenerationConstraints>;
}
/** A day planned with sets asked for on a lift. */
const planned = (
  profile: UserProfile,
  day: PlannedDay,
  id: string,
  { sets = 0, trial, length = 'default', change = {} }: Asked,
) => {
  const own = asking(day.before, id, sets);
  const history = trial ? [...withTrials(own, new Map([[id, trial]]))] : own;
  const constraints = { ...day.constraints, ...change };
  const input = {
    profile,
    location: GYM,
    history,
    now: day.now,
    duration: length,
    constraints,
  };
  return { input, workout: generateWorkout(input) };
};

/** Each day of the last weeks with a lift of the list on it, and the lift. */
const daysOf = (profile: UserProfile) =>
  plannedWeeks(profile, 8)
    .days.filter((day) => day.week >= 5)
    .flatMap((day) => LIFTS.filter((id) => on(day.workout, id)).map((id) => ({ day, id })));

const PLANS = [
  { name: 'the goals alone', profile: plain, days: daysOf(plain) },
  { name: 'a physique', profile: taper, days: daysOf(taper) },
];

/** Every lift but one is the one it is without the sets asked for, unless it gave one of them. */
function expectTheRest(before: GeneratedWorkout, now: GeneratedWorkout, id: string) {
  const ids = (workout: GeneratedWorkout) =>
    allEntries(workout.blocks)
      .map((entry) => entry.exerciseId)
      .sort();
  expect(ids(now)).toEqual(ids(before));
  for (const entry of allEntries(now.blocks)) {
    if (entry.exerciseId === id) continue;
    const { own, coach, week } = givenOn(entry);
    expect([own, coach]).toEqual([0, 0]);
    expect(week).toBeLessThanOrEqual(givenOn(on(before, entry.exerciseId)!).week);
    const gave = entry.gave?.by === 'own' || entry.gave?.by === 'coach' ? 1 : 0;
    expect(working(entry)).toBe(working(on(before, entry.exerciseId)!) - gave);
  }
}

describe.each(PLANS)('sets a lifter keeps adding, on a plan of $name', ({ profile, days }) => {
  it('go on top of the plan as it is without them, and no muscle is short for them', () => {
    let given = 0;
    for (const { day, id } of days) {
      const before = planned(profile, day, id, {}).workout;
      const { workout, input } = planned(profile, day, id, { sets: 2 });
      const lift = on(workout, id)!;
      const { own, coach } = givenOn(lift);
      expect(ownSettings(id, input.history).sets).toBe(2);
      expect(coach).toBe(0);
      expect(own).toBeLessThanOrEqual(2);
      expect(working(lift)).toBe(working(on(before, id)!) + own);
      expectTheRest(before, workout, id);
      // A muscle with fewer sets today has its week all the same.
      const left = spares(spareReading(input));
      for (const { id: muscle } of MUSCLES) {
        if (setsFor(workout, muscle) < setsFor(before, muscle)) {
          expect(left(muscle, setsFor(workout, muscle))).toBe(true);
        }
      }
      if (own === 0) continue;
      given += own;
      expect(working(lift)).toBeLessThanOrEqual(MOST_SETS);
      for (const muscle of requireExercise(id).primaryMuscles) {
        expect(setsFor(workout, muscle)).toBeLessThanOrEqual(RULES.carryMuscleSets.value);
      }
      // A usual day may run over for them, by a few minutes, and says so.
      const over = workout.duration.estimatedMinutes - 60;
      expect(over).toBeLessThanOrEqual(1 + RULES.askedOver.value);
      const says = workout.compromises.filter((line) => line.endsWith('the sets you keep adding.'));
      expect(says).toEqual(
        workout.duration.overByMinutes > 1
          ? [
              `Runs about ${Math.round(workout.duration.overByMinutes)} min over 60 min, with the sets you keep adding.`,
            ]
          : [],
      );
    }
    // Most of those asked for go in.
    expect(given).toBeGreaterThan(days.length);
  }, 60_000);

  it('run a short day over by none of its minutes, nor one with an end time', () => {
    for (const { day, id } of days) {
      for (const [length, most, change] of [
        [45, 46, {}],
        ['default', 60, { hardCap: true, targetMinutesOverride: 60 }],
      ] as const) {
        const before = planned(profile, day, id, { length, change }).workout;
        if (!on(before, id)) continue;
        const { workout } = planned(profile, day, id, { sets: 2, length, change });
        expect(workout.duration.estimatedMinutes).toBeLessThanOrEqual(
          Math.max(most, before.duration.estimatedMinutes),
        );
      }
    }
  }, 60_000);

  it('are none on a day made easier, of an illness, or in a deload week', () => {
    const cold = { ...FINE, illness: 'head' as const };
    for (const { day, id } of days.slice(0, 4)) {
      const endsAt = new Date(Date.parse(day.now) + 7 * 86_400_000).toISOString();
      const changes: Partial<GenerationConstraints>[] = [
        { adjust: { sets: -1, rir: 1, restFactor: 1 } },
        { readiness: cold },
        { deload: { startsAt: day.now, endsAt } },
      ];
      for (const change of changes) {
        const before = planned(profile, day, id, { change }).workout;
        const { workout } = planned(profile, day, id, { sets: 2, change });
        for (const entry of allEntries(workout.blocks)) expect(givenOn(entry).own).toBe(0);
        expect(allEntries(workout.blocks).map(working)).toEqual(
          allEntries(before.blocks).map(working),
        );
      }
    }
  }, 60_000);
});

describe("a coach's step being tried", () => {
  it('is one set more by the same rules, before any its lifter keeps adding', () => {
    let given = 0;
    for (const { day, id } of PLANS[0]!.days) {
      const before = planned(plain, day, id, {}).workout;
      const { workout } = planned(plain, day, id, { trial: { sets: 1, left: 2 } });
      const { own, coach } = givenOn(on(workout, id)!);
      expect(own).toBe(0);
      expect(working(on(workout, id)!)).toBe(working(on(before, id)!) + coach);
      expectTheRest(before, workout, id);
      given += coach;
      if (coach > 0 && workout.duration.overByMinutes > 1) {
        expect(workout.compromises.join()).toMatch(
          / min over 60 min, with the set the coach added\./,
        );
      }
      const both = planned(plain, day, id, { sets: 2, trial: { sets: 1, left: 2 } }).workout;
      const mark = givenOn(on(both, id)!);
      expect(mark.coach).toBe(coach);
      if (coach === 0) expect(mark.own).toBe(0);
    }
    expect(given).toBeGreaterThan(PLANS[0]!.days.length / 2);
  }, 60_000);

  it('goes on a press by the muscle it leads with, though those that help have a full day', () => {
    const most = RULES.carryMuscleSets.value;
    const lead = { had: 0, none: 0 };
    for (const day of plannedWeeks(plain, 8).days.filter(({ week }) => week >= 5)) {
      for (const { exerciseId: id } of allEntries(day.workout.blocks)) {
        const [first, ...helpers] = requireExercise(id).primaryMuscles;
        const before = planned(plain, day, id, {}).workout;
        const lift = on(before, id);
        if (!lift || !helpers.some((muscle) => setsFor(before, muscle) + 1 > most)) continue;
        const { workout } = planned(plain, day, id, { trial: { sets: 1, left: 2 } });
        const { coach } = givenOn(on(workout, id)!);
        if (setsFor(before, first!) + 1 > most) {
          lead.none += 1;
          expect(coach).toBe(0);
        } else lead.had += coach;
      }
    }
    expect(lead.had).toBeGreaterThan(0);
    expect(lead.none).toBeGreaterThan(0);
  }, 60_000);
});
