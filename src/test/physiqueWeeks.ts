import { getExercise } from '../catalog/exercises/catalog';
import { MUSCLE_IDS, type MuscleId } from '../catalog/muscles/muscles';
import { localDayKey } from '../core/time/localDate';
import { createDefaultLocations, type LocationProfile } from '../core/validation/location';
import {
  WEEKDAYS,
  createDefaultProfile,
  type PhysiqueGoal,
  type UserProfile,
  type Weekday,
} from '../core/validation/profile';
import type { WorkoutRecord } from '../core/validation/workoutRecord';
import { splitOrder } from '../engine/planning/splitOrder';
import { owedToday, plannedRecord, weekModel } from '../engine/planning/weekModel';
import { liftedAsPlanned } from '../engine/planning/weeklyPlan';
import { recoveryWindows, tooSoonToday } from '../engine/recovery/recovery';
import { physiqueMuscles } from '../engine/volume/physique';
import { INDIRECT_SET_WEIGHT, weeklyTargets } from '../engine/volume/weeklyVolume';
import { keepsWork } from '../engine/workoutGenerator/physiqueSpare';
import { allEntries, type DurationChoice, type GeneratedWorkout } from '../engine/workout/types';
import { generateWorkout, type GenerationConstraints } from '../engine/workoutGenerator/generate';

/**
 * Weeks of training as the app plans them, for the Physique Goal's tests: each ticked day planned as
 * the store plans it (the week's need read first and carried into the day's plan), then trained as
 * planned before the next. Every time is a clock time on this device, so a file that uses it runs
 * as written in any zone.
 */

/** A clock time on this device, as an instant. September 2026: the 7th is a Monday. */
export const clockAt = (day: number, hour = 9) => new Date(2026, 8, day, hour).toISOString();

const [, gymPlace] = createDefaultLocations({ gymAccess: true }, clockAt(1));
/** The default gym: every lift of the catalog fits it. */
export const GYM = gymPlace!;

/** A lifter on Build muscle alone, so every muscle starts from the same weight. */
export function lifter(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    ...createDefaultProfile(clockAt(1), 'gym'),
    bodyweight: 185,
    goals: { primary: 'build-muscle', secondary: 'none' },
    ...overrides,
  };
}

/** The same lifter with a Physique Goal. */
export function withPhysiqueGoal(
  profile: UserProfile,
  goal: PhysiqueGoal,
  emphasis?: MuscleId[],
): UserProfile {
  return { ...profile, physique: { goal, ...(emphasis ? { emphasis } : {}) } };
}

/** A muscle's working sets in a plan, a synergist's at half, as the week counts them. */
export function setsFor(workout: Pick<GeneratedWorkout, 'blocks'>, muscle: MuscleId): number {
  return allEntries(workout.blocks).reduce((sum, entry) => {
    const exercise = getExercise(entry.exerciseId);
    if (!exercise) return sum;
    const working = entry.sets.filter((set) => set.kind === 'working').length;
    if (exercise.primaryMuscles.includes(muscle)) return sum + working;
    if (exercise.secondaryMuscles.includes(muscle)) return sum + working * INDIRECT_SET_WEIGHT;
    return sum;
  }, 0);
}

/** An exercise's working sets in a plan; 0 where the plan has no such lift. */
export function workingSetsOf(workout: Pick<GeneratedWorkout, 'blocks'>, exerciseId: string) {
  return allEntries(workout.blocks)
    .filter((entry) => entry.exerciseId === exerciseId)
    .reduce((sum, entry) => sum + entry.sets.filter((set) => set.kind === 'working').length, 0);
}

export interface TrainedWeek {
  /** Each session's template, in the week's order. */
  templates: string[];
  /** Each muscle's sets over the week, a synergist's at half. */
  sets: Record<MuscleId, number>;
  /** The sets the week's need gave, with the muscles they were for. */
  carried: { exerciseId: string; sets: number; for: MuscleId[] }[];
  workouts: GeneratedWorkout[];
}

/**
 * When a workout begun at this instant ends: as long as it was planned to take. The app's own
 * forecasts end as they begin, and every reading in hours (recovery) is read from the end.
 */
export function endOf(started: string, workout: GeneratedWorkout): string {
  return new Date(
    Date.parse(started) + Math.round(workout.duration.estimatedMinutes) * 60_000,
  ).toISOString();
}

/** The week's need for today as the store reads it (`weekNeed`): what today owes each muscle. */
export function needToday(
  profile: UserProfile,
  history: readonly WorkoutRecord[],
  now: string,
): Partial<Record<MuscleId, number>> {
  return owedToday(weekModel({ profile, location: GYM, history, now })) ?? {};
}

/**
 * `weeks` weeks from Monday the 7th, each ticked day planned with the week's need and trained as
 * planned. The first weeks settle the rotation: read the later ones.
 */
export function trainWeeks(
  profile: UserProfile,
  weeks: number,
  length: DurationChoice = 'default',
): { weeks: TrainedWeek[]; history: WorkoutRecord[] } {
  let history: WorkoutRecord[] = [];
  const out: TrainedWeek[] = [];
  for (let week = 0; week < weeks; week += 1) {
    const trained: TrainedWeek = {
      templates: [],
      sets: Object.fromEntries(MUSCLE_IDS.map((muscle) => [muscle, 0])) as Record<MuscleId, number>,
      carried: [],
      workouts: [],
    };
    for (let day = 0; day < 7; day += 1) {
      if (!profile.schedule.availableDays.includes(WEEKDAYS[day]!)) continue;
      const now = clockAt(7 + week * 7 + day);
      const owed = needToday(profile, history, now);
      const workout = generateWorkout({
        profile,
        location: GYM,
        history,
        now,
        duration: length,
        constraints: Object.keys(owed).length > 0 ? { carry: owed } : {},
      });
      trained.templates.push(workout.templateId);
      trained.workouts.push(workout);
      for (const muscle of MUSCLE_IDS) trained.sets[muscle] += setsFor(workout, muscle);
      for (const entry of allEntries(workout.blocks)) {
        if ((entry.carried ?? 0) > 0) {
          trained.carried.push({
            exerciseId: entry.exerciseId,
            sets: entry.carried ?? 0,
            for: [...(entry.carriedFor ?? [])],
          });
        }
      }
      history = [
        ...history,
        {
          ...plannedRecord(now, workout),
          completedAt: endOf(now, workout),
          durationChoice: length,
        },
      ];
    }
    out.push(trained);
  }
  return { weeks: out, history };
}

/** A muscle's sets a week, averaged over these weeks. */
export function weeklyAverage(weeks: readonly TrainedWeek[], muscle: MuscleId): number {
  return weeks.reduce((sum, week) => sum + week.sets[muscle], 0) / weeks.length;
}

/** The same lifter on other days: one session for each day ticked. */
export function onDays(profile: UserProfile, days: readonly Weekday[]): UserProfile {
  return {
    ...profile,
    schedule: { ...profile.schedule, weeklyFrequency: days.length, availableDays: [...days] },
  };
}

/**
 * Where `plannedWeeks` starts: Monday the 6th of July 2026, as a day of September. Nine weeks from it
 * cross no clock change in any zone. From the 7th of September they crossed New York's, on the 1st of
 * November; the app then read the last seven days to the hour, so the week after it differed there
 * from the same week in UTC, and CI failed on numbers this machine passed. Recovery is still read in
 * hours.
 */
const FIRST_MONDAY = 7 - 9 * 7;

/**
 * Training times as a lifter keeps them: around five in the afternoon, up to an hour and a half
 * either way, the same for the same seed. Sessions at one same minute every day sit exactly on the
 * edges of what the app reads in hours (a muscle's recovery), which no lifter's do.
 */
export function aroundFive(seed: number): () => number {
  let state = seed * 7919 + 1;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return 17 * 60 + Math.round((state / 2147483648 - 0.5) * 180);
  };
}

/** A day of `plannedWeeks`: its plan, the log before it, and what it works too soon. */
export interface PlannedDay {
  /** Weeks from Monday the 6th of July 2026 (`FIRST_MONDAY`). */
  week: number;
  /** 0 is Monday. */
  day: number;
  now: string;
  workout: GeneratedWorkout;
  /** What the store gave its plan: the week's need, and the split's order. */
  constraints: Pick<GenerationConstraints, 'carry' | 'splitOrder'>;
  /** The log before this session. */
  before: WorkoutRecord[];
  /** The muscles the plan works hard well inside their recovery windows (`tooSoonToday`). */
  tooSoon: MuscleId[];
}

/**
 * `weeks` weeks from week `from`, after the log `start`, each ticked day planned as the store plans
 * it (`ensureSession`): the split's order read for the week ahead, the week's need read in that
 * order and carried into the day's plan; then trained as planned, every working set at the reserve
 * its target asks (`liftedAsPlanned`) and as long as planned, so the recovery windows read real sets
 * and real hours. A lifter who changes
 * physique runs this twice: the weeks before on one profile, the log they leave as the next start.
 * Each session starts at the minute of its day `minuteOf` gives: nine every morning, unless told. A day
 * the lifter does not make (`makes`, Monday 0) leaves nothing, and one they train shorter is planned at
 * the length they give it (`lengthOf`).
 */
export function plannedWeeks(
  profile: UserProfile,
  weeks: number,
  start: readonly WorkoutRecord[] = [],
  from = 0,
  place: LocationProfile = GYM,
  minuteOf: () => number = () => 9 * 60,
  makes: (day: number, week: number) => boolean = () => true,
  lengthOf: (day: number) => DurationChoice = () => 'default',
): { days: PlannedDay[]; history: WorkoutRecord[] } {
  let history = [...start];
  const days: PlannedDay[] = [];
  for (let week = from; week < from + weeks; week += 1) {
    for (let day = 0; day < 7; day += 1) {
      if (!profile.schedule.availableDays.includes(WEEKDAYS[day]!)) continue;
      if (!makes(day, week)) continue;
      const now = new Date(2026, 8, FIRST_MONDAY + week * 7 + day, 0, minuteOf()).toISOString();
      const duration = lengthOf(day);
      const order = splitOrder({
        profile,
        location: place,
        history,
        now,
        ...(duration === 'default' ? {} : { todayLength: duration }),
      });
      const owed = owedToday(weekModel({ profile, location: place, history, now, order }));
      const constraints = {
        ...(owed ? { carry: owed } : {}),
        ...(order ? { splitOrder: order } : {}),
      };
      const workout = generateWorkout({
        profile,
        location: place,
        history,
        now,
        duration,
        constraints,
      });
      const tooSoon = tooSoonToday(workout, recoveryWindows(history, { now }), now).map(
        (item) => item.muscle,
      );
      days.push({ week, day, now, workout, constraints, before: history, tooSoon });
      const own = order?.days.find((item) => item.day === localDayKey(now));
      history = [
        ...history,
        {
          ...liftedAsPlanned(now, workout),
          ...(duration === 'default' ? {} : { durationChoice: duration }),
          completedAt: endOf(now, workout),
          ...(order && own?.templateId === workout.templateId ? { splitOrder: order } : {}),
        },
      ];
    }
  }
  return { days, history };
}

/** A muscle's sets in each week of a run, in order, a synergist's at half. */
export function weeklySets(days: readonly PlannedDay[], muscle: MuscleId): number[] {
  const byWeek = new Map<number, number>();
  for (const day of days) {
    byWeek.set(day.week, (byWeek.get(day.week) ?? 0) + setsFor(day.workout, muscle));
  }
  return [...byWeek.values()];
}

/** A muscle's sets a week over a run, averaged. */
export function averageSets(days: readonly PlannedDay[], muscle: MuscleId): number {
  const weeks = weeklySets(days, muscle);
  return weeks.reduce((sum, sets) => sum + sets, 0) / weeks.length;
}

/** Two runs' averages a week apart by less than this read the same: a set in four weeks. */
const ABOUT = 0.25 + 1e-9;

/**
 * What a physique cost the same weeks (docs/research/physique-delivery.md), as lines to read; empty
 * where it kept every promise: the sessions as the goals have them, no muscle down where it ends
 * under its own week (one the goals name, under the higher target they set it), nothing from the legs
 * and the core, and the lifts of more than one joint, the minutes and the recovery as they were.
 */
export function costsOf(
  profile: UserProfile,
  plain: readonly PlannedDay[],
  shaped: readonly PlannedDay[],
): string[] {
  const costs: string[] = [];
  const order = (days: readonly PlannedDay[]) => templatesOf(days).map((week) => week.join(' '));
  if (order(plain).join(' | ') !== order(shaped).join(' | ')) {
    costs.push(`the sessions: ${order(plain).join(' | ')} > ${order(shaped).join(' | ')}`);
  }
  const targets = weeklyTargets(profile);
  for (const muscle of MUSCLE_IDS) {
    const was = averageSets(plain, muscle);
    const is = averageSets(shaped, muscle);
    if (is >= was - ABOUT) continue;
    if (!keepsWork(muscle) && is >= targets[muscle]) continue;
    costs.push(`${muscle}: ${was.toFixed(2)} > ${is.toFixed(2)} sets, of ${targets[muscle]}`);
  }
  const compounds = (days: readonly PlannedDay[]) =>
    days
      .flatMap((day) => allEntries(day.workout.blocks))
      .filter((entry) => getExercise(entry.exerciseId)?.compound)
      .reduce((sum, entry) => sum + entry.sets.filter((set) => set.kind === 'working').length, 0);
  if (compounds(shaped) < compounds(plain)) {
    costs.push(`compound sets: ${compounds(plain)} > ${compounds(shaped)}`);
  }
  const minutes = (days: readonly PlannedDay[]) =>
    days.reduce((sum, day) => sum + day.workout.duration.estimatedMinutes, 0) / days.length;
  if (minutes(shaped) > minutes(plain) + 1.5) {
    costs.push(`minutes: ${minutes(plain).toFixed(1)} > ${minutes(shaped).toFixed(1)}`);
  }
  const soon = (days: readonly PlannedDay[]) => days.filter((day) => day.tooSoon.length > 0).length;
  if (soon(shaped) > soon(plain)) costs.push(`too soon: ${soon(plain)} > ${soon(shaped)} days`);
  return costs;
}

/**
 * What a physique brought, in sets a week each, the muscles it names that were short of its target
 * without it; one with its week already, as the arms often have, gives and takes nothing.
 */
export function gainOf(
  profile: UserProfile,
  plain: readonly PlannedDay[],
  shaped: readonly PlannedDay[],
): number {
  const targets = weeklyTargets(profile);
  const short = physiqueMuscles(profile).filter(
    (muscle) => averageSets(plain, muscle) < targets[muscle],
  );
  const more = (muscle: MuscleId) => averageSets(shaped, muscle) - averageSets(plain, muscle);
  return short.reduce((sum, muscle) => sum + more(muscle), 0) / Math.max(1, short.length);
}

/** Each week's sessions by template, in order. */
export function templatesOf(days: readonly PlannedDay[]): string[][] {
  const byWeek = new Map<number, string[]>();
  for (const day of days) {
    byWeek.set(day.week, [...(byWeek.get(day.week) ?? []), day.workout.templateId]);
  }
  return [...byWeek.values()];
}

/** Each week's sessions, with what each works too soon, for a failure's message. */
export function sessionsOf(days: readonly PlannedDay[]): string {
  const byWeek = new Map<number, string[]>();
  for (const day of days) {
    const soon = day.tooSoon.length > 0 ? `(too soon: ${day.tooSoon.join(', ')})` : '';
    byWeek.set(day.week, [...(byWeek.get(day.week) ?? []), `${day.workout.templateId}${soon}`]);
  }
  return [...byWeek.values()].map((week) => week.join(' ')).join(' | ');
}
