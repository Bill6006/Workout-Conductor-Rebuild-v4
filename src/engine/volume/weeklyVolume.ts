import { getExercise } from '../../catalog/exercises/catalog';
import {
  MUSCLE_IDS,
  muscleGroupOf,
  muscleName,
  type MuscleId,
} from '../../catalog/muscles/muscles';
import { localDaysBetween } from '../../core/time/localDate';
import type { UserProfile } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { CATCH_UP_TEMPLATE_IDS, type MusclePriority } from '../workout/types';
import { inLastDays } from './lastDays';
import { physiqueEmphasis, withPhysique, withoutPhysique } from './physique';

const OFF_ROTATION: ReadonlySet<string> = new Set(Object.values(CATCH_UP_TEMPLATE_IDS));

/**
 * Weekly volume, recent exposure, targets, and the muscle priorities that
 * drive generation. Direct sets count 1, indirect (secondary muscle) 0.5.
 *
 * The plan reads all of it by the calendar (docs/research/week-reading-and-leg-weeks.md): the week and
 * the last two weeks (`inLastDays`), and how many days ago a muscle or a lift was trained. Read in
 * hours, a session that many days back fell to one side of an edge or the other by the minute. How
 * long a muscle takes to recover stays elapsed time (`daysSinceMuscle`, `recoveryWindows`).
 */

const DAY_MS = 86_400_000;

/**
 * A set as work for a secondary muscle: half a set. Counting indirect sets at half predicted
 * growth and strength best across 67 studies (Pelland et al. 2026, PMID 41343037).
 */
export const INDIRECT_SET_WEIGHT = 0.5;

export interface MuscleVolume {
  direct: number;
  indirect: number;
}

export type WeeklyVolume = Record<MuscleId, MuscleVolume>;

export interface Exposure {
  /** The time since each muscle was last trained directly, in days: elapsed, as recovery is. */
  daysSinceMuscle: Partial<Record<MuscleId, number>>;
  /** How many days ago on the calendar that was, 0 for today: what the plan ranks and chooses by. */
  daysAgoMuscle: Partial<Record<MuscleId, number>>;
  /** How many days ago on the calendar each exercise was last performed. */
  daysAgoExercise: Record<string, number>;
  /** Template ids of sessions in the last 14 days, newest first. */
  recentTemplates: string[];
  sessionsLast14Days: number;
}

function emptyVolume(): WeeklyVolume {
  return Object.fromEntries(
    MUSCLE_IDS.map((muscle) => [muscle, { direct: 0, indirect: 0 }]),
  ) as WeeklyVolume;
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.max(0, (new Date(toIso).getTime() - new Date(fromIso).getTime()) / DAY_MS);
}

/** Each muscle's sets in the last seven days, or with `back` in as many weeks before them. */
export function computeWeeklyVolume(
  history: readonly WorkoutRecord[],
  nowIso: string,
  back = 0,
): WeeklyVolume {
  return volumeOf(inLastDays(history, nowIso, 7, back));
}

/** Each muscle's sets in these workouts. */
export function volumeOf(records: readonly WorkoutRecord[]): WeeklyVolume {
  const volume = emptyVolume();
  for (const record of records) {
    for (const logged of record.entries) {
      const exercise = getExercise(logged.exerciseId);
      if (!exercise) continue;
      const sets = logged.sets.filter((set) => set.completed && set.kind !== 'warmup').length;
      for (const muscle of exercise.primaryMuscles) volume[muscle].direct += sets;
      for (const muscle of exercise.secondaryMuscles)
        volume[muscle].indirect += sets * INDIRECT_SET_WEIGHT;
    }
  }
  return volume;
}

/**
 * The weeks a muscle's usual week is read over: three, since most splits bring three sessions round,
 * and at four or five days a week it takes three weeks for each to come as often as the others.
 */
const USUAL_WEEKS = 3;

/**
 * Each of the last weeks a muscle's usual week is read from, the latest first, as seven days each:
 * the last seven whatever they hold, and those before them that held a workout.
 */
export function latestWeeks(history: readonly WorkoutRecord[], nowIso: string): WeeklyVolume[] {
  return Array.from({ length: USUAL_WEEKS }, (_, back) => back)
    .filter((back) => back === 0 || inLastDays(history, nowIso, 7, back).length > 0)
    .map((back) => computeWeeklyVolume(history, nowIso, back));
}

/** A muscle's sets in its usual week, the mean of `weeks`, with `today` more in the last of them. */
export function usualWeek(weeks: readonly WeeklyVolume[], muscle: MuscleId, today = 0): number {
  const sets = weeks.reduce((sum, week) => sum + week[muscle].direct + week[muscle].indirect, 0);
  return (sets + today) / Math.max(1, weeks.length);
}

/**
 * How long ago each muscle and lift was trained: elapsed to `nowIso`, and on the calendar to the day
 * of `dayIso`, the day a workout under way was begun.
 */
export function computeExposure(
  history: readonly WorkoutRecord[],
  nowIso: string,
  dayIso = nowIso,
): Exposure {
  const daysSinceMuscle: Partial<Record<MuscleId, number>> = {};
  const daysAgoMuscle: Partial<Record<MuscleId, number>> = {};
  const daysAgoExercise: Record<string, number> = {};
  const when = (record: WorkoutRecord) => record.completedAt ?? record.startedAt;
  const recent = inLastDays(history, dayIso, 14).map((record) => ({
    days: daysBetween(when(record), nowIso),
    templateId: record.templateId,
  }));
  for (const record of history) {
    const days = daysBetween(when(record), nowIso);
    // On the day it was begun, as every count of training days.
    const ago = Math.max(0, localDaysBetween(record.startedAt, dayIso));
    for (const logged of record.entries) {
      const exercise = getExercise(logged.exerciseId);
      if (!exercise) continue;
      if (!logged.sets.some((set) => set.completed && set.kind !== 'warmup')) continue;
      daysAgoExercise[logged.exerciseId] = Math.min(
        ago,
        daysAgoExercise[logged.exerciseId] ?? Infinity,
      );
      for (const muscle of exercise.primaryMuscles) {
        daysSinceMuscle[muscle] = Math.min(days, daysSinceMuscle[muscle] ?? Infinity);
        daysAgoMuscle[muscle] = Math.min(ago, daysAgoMuscle[muscle] ?? Infinity);
      }
    }
  }
  recent.sort((a, b) => a.days - b.days);
  return {
    daysSinceMuscle,
    daysAgoMuscle,
    daysAgoExercise,
    // A catch-up or a second workout takes no place in the rotation (the review of round M).
    recentTemplates: recent
      .map((item) => item.templateId)
      .filter((id): id is string => Boolean(id) && !OFF_ROTATION.has(id as string)),
    sessionsLast14Days: recent.length,
  };
}

/**
 * Emphasis per muscle: 1.0 is normal, and the goals take a priority muscle up to 1.75. The Physique
 * Goal's layer goes on top (`physique.ts`, docs/research/physique-goal.md): a muscle it names takes
 * its share over what the goals give it, a small muscle over its discounted weight, never past the
 * cap. This is the one place the engines read a muscle's priority from, so the layer reaches each
 * of them from here and none has rules of its own for it.
 */
export function goalWeights(profile: UserProfile): Record<MuscleId, number> {
  const weights = Object.fromEntries(MUSCLE_IDS.map((muscle) => [muscle, 1])) as Record<
    MuscleId,
    number
  >;
  const boost = (muscles: MuscleId[], amount: number) => {
    for (const muscle of muscles) weights[muscle] += amount;
  };
  const apply = (
    goal: UserProfile['goals']['primary'] | UserProfile['goals']['secondary'],
    amount: number,
  ) => {
    switch (goal) {
      case 'bigger-arms':
        boost(['biceps', 'triceps', 'forearms'], amount);
        break;
      case 'bigger-chest':
        boost(['chest', 'upper-chest'], amount);
        break;
      case 'overall-size':
        // The biggest muscles carry the most size: legs, back, and chest lead.
        boost(['quads', 'hamstrings', 'glutes', 'lats', 'upper-back', 'chest'], amount / 2);
        break;
      case 'strength':
        boost(['quads', 'glutes', 'chest', 'upper-back', 'lats'], amount / 2);
        break;
      case 'build-muscle':
      case 'balanced': // no longer offered; reads as Build muscle
      case 'none':
        break;
    }
  };
  apply(profile.goals.primary, 0.6);
  apply(profile.goals.secondary, 0.3);
  // Small muscles that recover fast still deserve a floor, not a spotlight.
  for (const muscle of [
    'calves',
    'forearms',
    'abs',
    'obliques',
    'traps',
    'lower-back',
  ] as MuscleId[]) {
    weights[muscle] = Math.min(weights[muscle], 1.2) * 0.75;
  }
  // The Physique Goal's shares, on top of what the goals and the small-muscle rule leave: every
  // muscle it names rises by the same share of its base, so none is asked for more than three
  // weekly sets over what the goals alone ask (the review: shedding the discount first asked five
  // more of the traps).
  return withPhysique(weights, physiqueEmphasis(profile));
}

/** Weekly direct-set targets: 10 per muscle scaled by goal weight, smaller muscles lower. */
export function weeklyTargets(profile: UserProfile): Record<MuscleId, number> {
  const weights = goalWeights(profile);
  const targets = {} as Record<MuscleId, number>;
  for (const muscle of MUSCLE_IDS) {
    const base =
      muscleGroupOf(muscle) === 'core' || muscle === 'calves' || muscle === 'forearms' ? 6 : 10;
    targets[muscle] = Math.round(base * weights[muscle]);
  }
  return targets;
}

/** How rested a muscle ranks, by how many days ago it was trained on the calendar; null for never. */
function freshnessFactor(daysAgo: number | null): number {
  if (daysAgo === null) return 1.1;
  if (daysAgo < 2) return 0.4;
  if (daysAgo < 3) return 0.85;
  if (daysAgo < 4) return 1;
  return 1.1;
}

/** Each muscle's priority this day: the reading every engine shares. */
export function computeMusclePriorities(
  profile: UserProfile,
  volume: WeeklyVolume,
  exposure: Exposure,
): MusclePriority[] {
  const weights = goalWeights(profile);
  const targets = weeklyTargets(profile);
  // The Physique Goal in the rank (docs/research/physique-goal.md). Its share ranks a muscle up
  // only while it asks for more of it: the muscle is short of the weekly sets the physique asks,
  // and has had the days the rank reads as recovered (`freshnessFactor` at 1 or over: three days
  // on, or never trained). A muscle with its week in, or trained since, ranks exactly as
  // the goals alone rank it. Left to rank every day, Bigger lower body brought the lower session
  // back 48 hours on, the legs still inside their recovery windows, and trained 30 sets of quads
  // a week against the 13 it asks for (the review).
  const emphasis = physiqueEmphasis(profile);
  const shaped = Object.keys(emphasis).length > 0;
  const plain = shaped ? withoutPhysique(profile) : profile;
  const ownWeights = shaped ? goalWeights(plain) : weights;
  const ownTargets = shaped ? weeklyTargets(plain) : targets;
  return MUSCLE_IDS.map((muscle) => {
    const done = volume[muscle].direct + volume[muscle].indirect;
    const daysSince = exposure.daysSinceMuscle[muscle] ?? null;
    const daysAgo = exposure.daysAgoMuscle[muscle] ?? null;
    const named = (emphasis[muscle] ?? 0) > 0;
    const asks = named && done < targets[muscle] && freshnessFactor(daysAgo) >= 1;
    const rank = asks ? weights[muscle] : ownWeights[muscle];
    const target = asks ? targets[muscle] : ownTargets[muscle];
    const deficit = target > 0 ? Math.max(0, Math.min(1, (target - done) / target)) : 0;
    const weight = Math.round((rank * freshnessFactor(daysAgo) + deficit) * 100) / 100;
    const reasons: string[] = [];
    // A muscle the goals weight up says so; one only the Physique Goal names says that.
    if (ownWeights[muscle] > 1.05) reasons.push('goal priority');
    else if (named) reasons.push('physique priority');
    if (daysAgo !== null && daysAgo < 2) {
      reasons.push(daysAgo < 1 ? 'trained today' : 'trained yesterday');
    } else if (daysAgo === null) reasons.push('not trained yet this cycle');
    else if (daysAgo >= 4) reasons.push(`${daysAgo} days since trained`);
    if (deficit >= 0.6) reasons.push(`${Math.round(done)} of ${targets[muscle]} weekly sets`);
    return {
      muscle,
      weight,
      reason:
        reasons.length > 0 ? `${muscleName(muscle)}: ${reasons.join(', ')}` : muscleName(muscle),
      weeklySetsDone: Math.round(done * 10) / 10,
      // The sets the week is asked for, the physique's with it, whether or not it ranks today.
      weeklyTarget: targets[muscle],
      daysSinceTrained: daysSince === null ? null : Math.round(daysSince * 10) / 10,
    };
  }).sort((a, b) => b.weight - a.weight || a.muscle.localeCompare(b.muscle));
}
