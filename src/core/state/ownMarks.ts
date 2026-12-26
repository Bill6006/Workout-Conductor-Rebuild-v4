import { requireExercise } from '../../catalog/exercises/catalog';
import { isShortDay } from '../../engine/planning/expectedLengths';
import type { TurnedAway } from '../../engine/planning/turnedAway';
import {
  ownKept,
  ownMark,
  ownSettings,
  sameRange,
  type OwnMark,
} from '../../engine/progression/ownSettings';
import { ownRest, ruleFor, takesOwnRange } from '../../engine/progression/roles';
import { lowCheckIn } from '../../engine/recalibration/recalibrate';
import {
  allEntries,
  givenOn,
  isStopped,
  type SetPrescription,
  type WorkoutBlock,
  type WorkoutEntry,
} from '../../engine/workout/types';
import { offPlanSpec } from '../../engine/workoutGenerator/generate';
import type { UserProfile } from '../validation/profile';
import type { WorkoutRecord } from '../validation/workoutRecord';
import type { WorkoutSession } from './session';

/** What the day was planned from: the lifter's changes are read against it. */
export interface PlannedFrom {
  profile: UserProfile;
  /** The log as the plan read it, this workout not in it. */
  history: readonly WorkoutRecord[];
}

/** A rest's key: the lift and the set it comes after. */
export const restKey = (entryId: string, setIndex: number): string => `${entryId}:${setIndex}`;

/** The rests set by hand without the one after a set taken back: logged again, it rests anew. */
export function withoutRestTaps(
  { restTaps }: Pick<WorkoutSession, 'restTaps'>,
  { entryId, setIndex }: { entryId: string; setIndex: number },
): Pick<WorkoutSession, 'restTaps'> {
  if (!restTaps) return {};
  const gone = restKey(entryId, setIndex);
  return {
    restTaps: Object.fromEntries(Object.entries(restTaps).filter(([key]) => key !== gone)),
  };
}

/**
 * Whether the day's settings left the plan as it comes. A change by hand on a day made easier or
 * harder, shorter, off the plan or from a saved copy, in a deload week, of a low check-in or with a
 * joint in pain is that day's: it says nothing of the lifter's own settings, for or against.
 */
function usualDay(session: WorkoutSession, from: PlannedFrom, now: string): boolean {
  const { constraints, workout } = session;
  return (
    !isShort(session, from.profile) &&
    constraints.intensity === 0 &&
    !constraints.badStart &&
    (constraints.lighter ?? []).length === 0 &&
    constraints.deload === null &&
    constraints.painJoints.length === 0 &&
    !lowCheckIn(constraints.readiness, from.history, now) &&
    constraints.dayChoices === undefined &&
    offPlanSpec(constraints, workout) === null
  );
}

/** Whether the lifter has less time than usual today: an end time, a shorter length, short of time. */
export function isShort(
  { constraints, duration }: Pick<WorkoutSession, 'constraints' | 'duration'>,
  { schedule }: Pick<UserProfile, 'schedule'>,
): boolean {
  return isShortDay(
    {
      hardCap: constraints.endBy !== null,
      timePressure: constraints.readiness?.timePressure,
      duration,
    },
    schedule.typicalDurationMinutes,
  );
}

/** What a finished workout says of its lifter's own changes. */
export interface OwnChangesSaid {
  /** Of their own settings for each lift, by its entry. */
  marks: ReadonlyMap<string, OwnMark>;
  /** The entries a coach's step being tried was trained on (`stepTried`). */
  tried: ReadonlySet<string>;
  /** The lifts of its plan they turned away. */
  turnedAway: TurnedAway[];
}

export function ownChangesOf(
  session: WorkoutSession,
  from: PlannedFrom,
  now: string,
  endedEarly: boolean,
): OwnChangesSaid {
  const usual = usualDay(session, from, now);
  const marks = new Map<string, OwnMark>();
  const tried = new Set<string>();
  for (const block of session.workout.blocks) {
    for (const entry of block.entries) {
      const mark = markOf(session, from, usual, block, entry, endedEarly);
      if (mark) marks.set(entry.id, mark);
      if (stepTried(session, from, entry)) tried.add(entry.id);
    }
  }
  return { marks, tried, turnedAway: turnedAwayIn(session, usual, endedEarly) };
}

/** The working sets of an entry its lifter did. */
function setsDone(session: WorkoutSession, entry: WorkoutEntry): SetPrescription[] {
  const done = new Set(
    session.completed.sets
      .filter((set) => set.entryId === entry.id && !set.skipped)
      .map((set) => set.setIndex),
  );
  return entry.sets.filter((set) => set.kind === 'working' && done.has(set.index));
}

const rangeOf = (set: SetPrescription): readonly [number, number] =>
  set.asked?.reps ?? set.targetReps;

/**
 * Whether a lift was trained with a coach's step being tried on it: a set done past its own where the
 * plan gave it the step's, or its sets at the step's range. One stopped part done judges no step.
 */
function stepTried(session: WorkoutSession, from: PlannedFrom, entry: WorkoutEntry): boolean {
  const done = setsDone(session, entry);
  if (done.length === 0 || isStopped(entry)) return false;
  if (givenOn(entry).coach > 0) {
    const working = entry.sets.filter((set) => set.kind === 'working').length;
    return done.length > working - (entry.carried ?? 0);
  }
  const reps = ownSettings(entry.exerciseId, from.history).trial?.reps;
  return reps !== undefined && done.every((set) => sameRange(rangeOf(set), reps));
}

/**
 * The lifts of the plan the lifter turned away, with the one trained in their place: swapped by hand,
 * skipped for those after them, or left out for comfort. A swap and a skip say something of the lift on
 * a usual day alone, and a skip only where a lift after it was trained: with none, the lifter was on the
 * way out. Comfort says it on any day, and of a lift that had a set done too: it hurt all the same. So
 * does the plan's own lift swapped back in for the one a kept swap had put there, after a set of that
 * (`swapsToEnd`). Any other trained in the workout was not turned away. One that gave way to pain or to
 * the place is none of these: pain has its own record.
 */
function turnedAwayIn(session: WorkoutSession, usual: boolean, endedEarly: boolean): TurnedAway[] {
  const { swappedAway = [], leftOut = [] } = session.constraints;
  if (swappedAway.length === 0 && leftOut.length === 0) return [];
  const trained = allEntries(session.workout.blocks).filter(
    (entry) => setsDone(session, entry).length > 0,
  );
  const cameIn = new Map(
    trained.flatMap((entry) =>
      entry.replacedFrom === undefined ? [] : [[entry.replacedFrom, entry.exerciseId] as const],
    ),
  );
  const away = new Map<string, TurnedAway>();
  for (const id of swappedAway) {
    const to = cameIn.get(id);
    // Left out for comfort in its turn, the lift swapped in gave way to the app's pick, not theirs.
    const theirs = !leftOut.some((one) => one.cameFor === id);
    if (usual && to !== undefined && theirs) away.set(id, { exerciseId: id, why: 'swap', for: to });
  }
  const done = new Map(trained.map((entry) => [entry.exerciseId, entry]));
  const ids = new Set(trained.map(({ id }) => id));
  for (const { exerciseId, why, before } of leftOut) {
    if (why !== 'comfort') {
      if (!usual || endedEarly || !(before ?? []).some((id) => ids.has(id))) continue;
    }
    const to = cameIn.get(exerciseId);
    away.set(exerciseId, { exerciseId, why, ...(to !== undefined ? { for: to } : {}) });
  }
  return [...away.values()].filter(({ exerciseId, why, for: to }) => {
    const entry = done.get(exerciseId);
    return !entry || why === 'comfort' || (why === 'swap' && entry.standsFor === to);
  });
}

function markOf(
  session: WorkoutSession,
  from: PlannedFrom,
  usual: boolean,
  block: WorkoutBlock,
  entry: WorkoutEntry,
  endedEarly: boolean,
): OwnMark | undefined {
  const { exerciseId, role, restSeconds } = entry;
  const working = entry.sets.filter((set) => set.kind === 'working');
  const trained = setsDone(session, entry);
  if (trained.length === 0) return undefined;
  // The lift to push has its sets by its push, and a lift stopped part done ended by the stop: neither
  // says anything new of a setting, nor ends one.
  if (!usual || entry.push !== undefined || isStopped(entry)) {
    return ownKept(exerciseId, from.history);
  }
  const shown = entry.manual?.from;
  const exercise = requireExercise(exerciseId);
  const rule = ruleFor(exercise, role, from.profile, from.history);
  // A set added and never done was not wanted after all; one taken off on the way out early was for time.
  const to = Math.min(working.length, Math.max(shown?.sets ?? 0, trained.length));
  const cutShort = endedEarly && to < (shown?.sets ?? 0);
  // The range most of its sets were done at: a last set taken further says nothing of the lift.
  const range = trained
    .map(rangeOf)
    .find((one, _, all) => 2 * all.filter((other) => sameRange(one, other)).length > all.length);
  return ownMark(exerciseId, from.history, rule, {
    ...(shown?.sets !== undefined && !cutShort
      ? { sets: { from: shown.sets, to, given: shown.given ?? { own: 0, coach: 0, week: 0 } } }
      : {}),
    ...(shown?.reps && range && takesOwnRange(exercise, role, from.profile, from.history)
      ? { reps: { from: shown.reps, to: [range[0], range[1]] } }
      : {}),
    restFrom: ownRest(restSeconds, exerciseId, role, from.history) - restSeconds,
    // Between the lift's own sets: the rest after its last is the way to the next lift.
    rests:
      block.kind === 'straight'
        ? trained.slice(0, -1).map((set) => session.restTaps?.[restKey(entry.id, set.index)] ?? 0)
        : [],
  });
}
