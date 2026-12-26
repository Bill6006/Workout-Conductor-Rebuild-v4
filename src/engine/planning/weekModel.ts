import { getExercise } from '../../catalog/exercises/catalog';
import { MUSCLE_IDS, type MuscleId } from '../../catalog/muscles/muscles';
import { addLocalDays, localDayKey, localWeekKey, localWeekday } from '../../core/time/localDate';
import type { LocationProfile } from '../../core/validation/location';
import { WEEKDAYS, type UserProfile } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import type { LearnedResets } from '../learned/resets';
import {
  attendedWeeks,
  daysToCome,
  sessionsLikely,
  standsIn,
  type AttendedWeek,
} from './attendance';
import { focusSatisfiedBy, type CoachFocus } from './focus';
import type { LastingSwap } from './lastingSwaps';
import { withoutPhysique } from '../volume/physique';
import { INDIRECT_SET_WEIGHT, computeExposure, weeklyTargets } from '../volume/weeklyVolume';
import {
  allEntries,
  type DurationChoice,
  type GeneratedWorkout,
  type SplitOrder,
} from '../workout/types';
import { plannedId } from '../workout/planned';
import { generateWorkout } from '../workoutGenerator/generate';
import { expectedLength } from './expectedLengths';
import { keepingOrder } from './orderKept';

/**
 * The week model (Maintenance 31, docs/proposals/week-model-readiness-time.md part 1): one picture
 * of the lifter's Monday-to-Sunday week on this device, per muscle, that the catch-up and the second
 * workout of a day read (items 12 and 32), and the later rounds build on. Weekly sets per muscle are
 * what drive results; spreading them over the week hardly matters for size (Schoenfeld, Grgic and
 * Krieger 2019, PMID 30558493; Pelland et al. 2026, PMID 41343037). A set counts once for each of
 * its exercise's primary muscles and half for each secondary one (Pelland et al. 2026), as the
 * weekly volume does.
 */

export interface MuscleWeek {
  /** Sets done this week so far, today's included. */
  done: number;
  /** Of those, today's, a secondary muscle's at half. */
  today: number;
  /** Today's direct sets: a muscle with none was not trained today (the review of round M). */
  todayDirect: number;
  /**
   * Sets the week's sessions still to come deliver, each at its expected length (Maintenance 34:
   * the forecast at real lengths; Round M planned them at the Default), today's at its own, and each
   * after today as often as the lifter trains it (`sessionsLikely`).
   */
  planned: number;
  /** Of those, today's own plan's: what the need carried leaves out (Maintenance 34). */
  plannedToday: number;
  /** The goal's weekly sets for the muscle. */
  target: number;
  /** What the lifter's goals alone ask of it, where the Physique Goal asks for more on top. */
  ownTarget?: number;
  /** Days since the muscle was last trained directly, as elapsed time; null when never. */
  daysSince: number | null;
  /** The same, leaving today's workouts out: the 48 hours before today (the review of round M). */
  daysBefore: number | null;
}

export interface WeekModel {
  /** The Monday that starts this week on the device, `YYYY-MM-DD`. */
  week: string;
  /** The sessions still to come this week that `planned` reads. */
  sessionsAhead: number;
  /** Whether a workout was begun today. */
  trainedToday: boolean;
  muscles: Record<MuscleId, MuscleWeek>;
}

/** The sets the week will hold for a muscle: done, and planned on the days to come. */
export const projectedSets = (muscle: MuscleWeek): number => muscle.done + muscle.planned;

/** How far the week falls short of the muscle's target, with the days to come; never below 0. */
export const shortfallOf = (muscle: MuscleWeek): number =>
  Math.max(0, muscle.target - projectedSets(muscle));

/**
 * The sets today's plan owes a muscle for the week to reach its target (Maintenance 34, the need
 * carried forward): its target, less what is done and what the sessions after today deliver at
 * their expected lengths; never below 0. Today's own plan is left out, so the plan can read it
 * against what it gives the muscle itself.
 */
export const todaysNeedOf = (muscle: MuscleWeek): number =>
  Math.max(0, muscle.target - muscle.done - (muscle.planned - muscle.plannedToday));

/**
 * What today's plan is given of the week's need (Maintenance 34): the sets it owes each muscle, to
 * the half set a synergist counts for, a muscle owed less than a set left out; null with none owed.
 */
export function owedToday(week: WeekModel): Partial<Record<MuscleId, number>> | null {
  const owed: Partial<Record<MuscleId, number>> = {};
  for (const muscle of MUSCLE_IDS) {
    const need = todaysNeedOf(week.muscles[muscle]);
    if (need >= 1) owed[muscle] = Math.round(need * 2) / 2;
  }
  return Object.keys(owed).length > 0 ? owed : null;
}

function emptyWeek(profile: UserProfile): Record<MuscleId, MuscleWeek> {
  const targets = weeklyTargets(profile);
  const own = weeklyTargets(withoutPhysique(profile));
  return Object.fromEntries(
    MUSCLE_IDS.map((muscle) => [
      muscle,
      {
        done: 0,
        today: 0,
        todayDirect: 0,
        planned: 0,
        plannedToday: 0,
        target: targets[muscle],
        ...(targets[muscle] > own[muscle] ? { ownTarget: own[muscle] } : {}),
        daysSince: null,
        daysBefore: null,
      },
    ]),
  ) as Record<MuscleId, MuscleWeek>;
}

/** Adds an exercise's sets to its muscles: a primary muscle's in full, a secondary one's at half. */
function credit(
  muscles: Record<MuscleId, MuscleWeek>,
  exerciseId: string,
  sets: number,
  field: 'done' | 'today' | 'planned' | 'plannedToday',
): void {
  const exercise = getExercise(exerciseId);
  if (!exercise || sets <= 0) return;
  for (const muscle of exercise.primaryMuscles) {
    muscles[muscle][field] += sets;
    if (field === 'today') muscles[muscle].todayDirect += sets;
  }
  for (const muscle of exercise.secondaryMuscles) {
    muscles[muscle][field] += sets * INDIRECT_SET_WEIGHT;
  }
}

/** A planned session as the record it would leave: its working sets, done at the bottom of range. */
export function plannedRecord(date: string, workout: GeneratedWorkout): WorkoutRecord {
  return {
    id: plannedId(date),
    startedAt: date,
    completedAt: date,
    locationId: workout.locationId,
    templateId: workout.templateId,
    endedEarly: false,
    rating: null,
    skippedExerciseIds: [],
    painJoints: [],
    readiness: null,
    prs: [],
    // What its time fit cut, as a saved session keeps it: the plans after it spare those muscles
    // (Maintenance 34).
    ...(workout.fitCut ? { fitCut: [...workout.fitCut] } : {}),
    // What the Physique Goal changed of it: the days after are chosen as if it had not.
    ...(workout.physiqueShift ? { physiqueShift: { ...workout.physiqueShift } } : {}),
    entries: allEntries(workout.blocks).map((entry) => ({
      exerciseId: entry.exerciseId,
      sets: entry.sets
        .filter((set) => set.kind === 'working')
        .map((set) => ({
          kind: 'working' as const,
          reps: set.targetReps[0],
          weight: null,
          rir: null,
          completed: true,
        })),
    })),
  };
}

/**
 * The days still to come this week that hold a session: those planned (`daysToCome`) after today, and
 * today when nothing was begun yet and it is ticked, or one of the lifter's own (`standsIn`). With more
 * days ticked than sessions a week, only as many as the week has left (the sessions a week less the
 * days trained so far).
 */
function daysAhead(
  {
    profile,
    history,
    now,
    resets = null,
  }: Pick<Parameters<typeof weekModel>[0], 'profile' | 'history' | 'now' | 'resets'>,
  trainedDays: number,
  trainedToday: boolean,
) {
  const later = new Set(daysToCome(profile, history, now, resets));
  const today =
    profile.schedule.availableDays.includes(localWeekday(now)) ||
    standsIn(profile, history, now, resets);
  const week = localWeekKey(now);
  const days: string[] = [];
  for (let offset = 0; offset < 7; offset += 1) {
    const date = addLocalDays(now, offset);
    if (localWeekKey(date) !== week) break;
    if (offset === 0 ? today && !trainedToday : later.has(localWeekday(date))) days.push(date);
  }
  const capped = profile.schedule.availableDays.length > profile.schedule.weeklyFrequency;
  const left = Math.max(0, profile.schedule.weeklyFrequency - trainedDays);
  return capped ? days.slice(0, left) : days;
}

export function weekModel(input: {
  profile: UserProfile;
  location: LocationProfile | undefined;
  history: readonly WorkoutRecord[];
  now: string;
  /** What the lifter reset (Maintenance 27, item 47): the week reads as today's plan does. */
  resets?: LearnedResets | null;
  /**
   * What every plan of the days ahead reads, as today's does (the fresh review before shipping: the
   * week was planned without them, so a catch-up was built for a week that would not happen): the
   * coach focus, held until a session trains its muscle, as a saved session clears it; and the
   * lasting swaps.
   */
  focus?: CoachFocus | null;
  swaps?: readonly LastingSwap[];
  /**
   * Today's plan's own length, which stands at once over every forecast (Maintenance 34; the owner,
   * 2026-10-31); the Default without one.
   */
  todayLength?: DurationChoice;
  /** The split's order for the week ahead (Maintenance 38): each day planned with its template. */
  order?: SplitOrder | null;
  /**
   * The weeks the lifter's attendance is read from; `history`'s own without them. A forecast of
   * weeks to come gives the real log's: its own days are all trained.
   */
  attended?: readonly AttendedWeek[];
}): WeekModel {
  const { profile, location, history, now } = input;
  const week = localWeekKey(now);
  const today = localDayKey(now);
  const muscles = emptyWeek(profile);
  const trained = new Set<string>();
  for (const record of history) {
    if (record.startedAt > now || localWeekKey(record.startedAt) !== week) continue;
    const day = localDayKey(record.startedAt);
    for (const entry of record.entries) {
      const sets = entry.sets.filter((set) => set.completed && set.kind !== 'warmup').length;
      if (sets === 0) continue;
      trained.add(day);
      credit(muscles, entry.exerciseId, sets, 'done');
      if (day === today) credit(muscles, entry.exerciseId, sets, 'today');
    }
  }
  const exposure = computeExposure(history, now);
  const earlier = computeExposure(
    history.filter((record) => localDayKey(record.startedAt) !== today),
    now,
  );
  for (const muscle of MUSCLE_IDS) {
    muscles[muscle].daysSince = exposure.daysSinceMuscle[muscle] ?? null;
    muscles[muscle].daysBefore = earlier.daysSinceMuscle[muscle] ?? null;
  }
  const trainedToday = trained.has(today);
  const ahead = daysAhead(input, trained.size, trainedToday);
  const later = ahead.filter((date) => localDayKey(date) !== today);
  const likely = sessionsLikely(
    input.attended ?? attendedWeeks(history, profile, now, input.resets ?? null),
    later.length,
    WEEKDAYS.indexOf(localWeekday(now)),
  );
  // Each session to come, as the plan would build it after the ones before it, at the length the
  // lifter trains that weekday (Maintenance 34), today's at its own.
  let simulated: WorkoutRecord[] = [...history];
  let focus = input.focus ?? null;
  for (const date of ahead) {
    const own = localDayKey(date) === today;
    const workout = generateWorkout({
      profile,
      location,
      history: simulated,
      now: date,
      duration: own
        ? (input.todayLength ?? 'default')
        : expectedLength(history, localWeekday(date), now, profile.schedule.typicalDurationMinutes),
      resets: input.resets ?? null,
      constraints: {
        ...(input.swaps && input.swaps.length > 0 ? { swaps: input.swaps } : {}),
        ...(focus ? { focusMuscle: focus.muscle } : {}),
        ...(input.order ? { splitOrder: input.order } : {}),
      },
    });
    const chance = own ? 1 : (likely[later.indexOf(date)] as number);
    for (const entry of allEntries(workout.blocks)) {
      const sets = entry.sets.filter((set) => set.kind === 'working').length;
      credit(muscles, entry.exerciseId, sets * chance, 'planned');
      if (own) credit(muscles, entry.exerciseId, sets, 'plannedToday');
    }
    // A day of the split's order keeps it, as Plan's week and the workouts trained in it do (the
    // re-check of Maintenance 38's review: the days after the order planned another session here).
    const planned = keepingOrder(plannedRecord(date, workout), input.order);
    simulated = [...simulated, planned];
    if (focus && focusSatisfiedBy(focus, planned)) focus = null;
  }
  return { week, sessionsAhead: ahead.length, trainedToday, muscles };
}
