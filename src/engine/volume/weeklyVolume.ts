import { getExercise } from '../../catalog/exercises/catalog';
import {
  MUSCLE_IDS,
  muscleGroupOf,
  muscleName,
  type MuscleId,
} from '../../catalog/muscles/muscles';
import type { UserProfile } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { CATCH_UP_TEMPLATE_IDS, type MusclePriority } from '../workout/types';
import { physiqueEmphasis, withPhysique } from './physique';

const OFF_ROTATION: ReadonlySet<string> = new Set(Object.values(CATCH_UP_TEMPLATE_IDS));

/**
 * Weekly volume, recent exposure, targets, and the muscle priorities that
 * drive generation. Direct sets count 1, indirect (secondary muscle) 0.5.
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
  /** Days since the muscle was last trained directly; null when never. */
  daysSinceMuscle: Partial<Record<MuscleId, number>>;
  /** Days since each exercise was last performed. */
  daysSinceExercise: Record<string, number>;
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

export function computeWeeklyVolume(
  history: readonly WorkoutRecord[],
  nowIso: string,
): WeeklyVolume {
  const volume = emptyVolume();
  for (const record of history) {
    const when = record.completedAt ?? record.startedAt;
    if (daysBetween(when, nowIso) > 7) continue;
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

export function computeExposure(history: readonly WorkoutRecord[], nowIso: string): Exposure {
  const daysSinceMuscle: Partial<Record<MuscleId, number>> = {};
  const daysSinceExercise: Record<string, number> = {};
  const recent: { days: number; templateId: string | null }[] = [];
  for (const record of history) {
    const when = record.completedAt ?? record.startedAt;
    const days = daysBetween(when, nowIso);
    if (days <= 14) recent.push({ days, templateId: record.templateId });
    for (const logged of record.entries) {
      const exercise = getExercise(logged.exerciseId);
      if (!exercise) continue;
      if (!logged.sets.some((set) => set.completed && set.kind !== 'warmup')) continue;
      const previous = daysSinceExercise[logged.exerciseId];
      if (previous === undefined || days < previous) daysSinceExercise[logged.exerciseId] = days;
      for (const muscle of exercise.primaryMuscles) {
        const current = daysSinceMuscle[muscle];
        if (current === undefined || days < current) daysSinceMuscle[muscle] = days;
      }
    }
  }
  recent.sort((a, b) => a.days - b.days);
  return {
    daysSinceMuscle,
    daysSinceExercise,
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

function freshnessFactor(daysSince: number | null): number {
  if (daysSince === null) return 1.1;
  if (daysSince < 1.5) return 0.4;
  if (daysSince < 2.5) return 0.85;
  if (daysSince < 4) return 1;
  return 1.1;
}

/** Each muscle's priority this day: the reading every engine shares. */
export function computeMusclePriorities(
  profile: UserProfile,
  volume: WeeklyVolume,
  exposure: Exposure,
): MusclePriority[] {
  return rankMuscles(profile, volume, exposure, true);
}

/**
 * The muscles ranked as the goals alone rank them, with no share of the Physique Goal's, each one's
 * week still read against the physique's target while it asks for more: what a session the
 * physique does not bring forward is scored by (`chooseTemplate`). With no physique, exactly
 * `computeMusclePriorities`.
 */
export function unsharedPriorities(
  profile: UserProfile,
  volume: WeeklyVolume,
  exposure: Exposure,
): MusclePriority[] {
  return rankMuscles(profile, volume, exposure, false);
}

function rankMuscles(
  profile: UserProfile,
  volume: WeeklyVolume,
  exposure: Exposure,
  share: boolean,
): MusclePriority[] {
  const weights = goalWeights(profile);
  const targets = weeklyTargets(profile);
  // The Physique Goal in the rank (docs/research/physique-goal.md). Its share ranks a muscle up
  // only while it asks for more of it: the muscle is short of the weekly sets the physique asks,
  // and has had the days the rank reads as recovered (`freshnessFactor` at 1 or over: two and a
  // half days, or never trained). A muscle with its week in, or trained since, ranks exactly as
  // the goals alone rank it. Left to rank every day, Bigger lower body brought the lower session
  // back 48 hours on, the legs still inside their recovery windows, and trained 30 sets of quads
  // a week against the 13 it asks for (the review).
  const emphasis = physiqueEmphasis(profile);
  const shaped = Object.keys(emphasis).length > 0;
  const plain: UserProfile = shaped ? { ...profile, physique: undefined } : profile;
  const ownWeights = shaped ? goalWeights(plain) : weights;
  const ownTargets = shaped ? weeklyTargets(plain) : targets;
  return MUSCLE_IDS.map((muscle) => {
    const done = volume[muscle].direct + volume[muscle].indirect;
    const daysSince = exposure.daysSinceMuscle[muscle] ?? null;
    const named = (emphasis[muscle] ?? 0) > 0;
    const asks = named && done < targets[muscle] && freshnessFactor(daysSince) >= 1;
    const rank = asks && share ? weights[muscle] : ownWeights[muscle];
    const target = asks ? targets[muscle] : ownTargets[muscle];
    const deficit = target > 0 ? Math.max(0, Math.min(1, (target - done) / target)) : 0;
    const weight = Math.round((rank * freshnessFactor(daysSince) + deficit) * 100) / 100;
    const reasons: string[] = [];
    // A muscle the goals weight up says so; one only the Physique Goal names says that.
    if (ownWeights[muscle] > 1.05) reasons.push('goal priority');
    else if (named) reasons.push('physique priority');
    if (daysSince !== null && daysSince < 1.5) reasons.push('trained in the last day');
    else if (daysSince === null) reasons.push('not trained yet this cycle');
    else if (daysSince >= 4) reasons.push(`${Math.floor(daysSince)} days since trained`);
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
