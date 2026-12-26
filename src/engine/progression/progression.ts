import { getExercise } from '../../catalog/exercises/catalog';
import { curveLoad, liftCurve } from './personalCurve';
import { loggedReserveOf } from './reserveCheck';
import {
  isHold,
  type CatalogExercise,
  type TrainingRole,
} from '../../catalog/exercises/exerciseSchema';
import type { UserProfile } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { coachingPolicy, policyLabel } from '../coach/experience';
import { enteredBy, enteredMaxFor, maxFromSet, type StrengthMaxes } from './maxes';
import { overrideBias } from './overrides';
import { ownLines } from './ownSettings';
import type { LearnedResets } from '../learned/resets';
import {
  ENTERED_FRACTION,
  START_FRACTION,
  barWeightFor,
  convertEstimate,
  estimateStartingMax,
  hasNoLoad,
  loggedLoad,
  startRatio,
} from './startingLoad';
import { weightStep } from '../plateMath/plateMath';
import { EFFORT_REPS_CEILING } from './effortCeiling';
import { estimateFromOtherLifts } from './crossEstimate';
import { fatigueSteps, precedingWorkInRecord, sessionStepLine } from '../recovery/sessionContext';
import { RULES } from '../rules/ruleTable';
import { fitWeight, snapDown, type Loading } from '../loading/loading';
import { platesFor } from '../plateMath/plateMath';
import type {
  EntryProgression,
  ProgressionMode,
  RackNote,
  SetPrescription,
  ShortRun,
} from '../workout/types';
import { ownRest, prescribeFor, restCategory, type Prescription } from './roles';
import { SHORT_BY_REPS, shortBy } from './shortfall';

/**
 * The progression engine: the next target for an exercise from its actual
 * completed records. Strength roles progress by load once every set clears the
 * rep floor with reps in reserve; hypertrophy and isolation roles use double
 * progression (reps to the top of the range, then load). One poor session is
 * never punished; two in a row earn a micro-deload and three a reset, except
 * at bodyweight, where nothing can come off: the target stays and fewer reps
 * over more sets is offered. A new exercise in the same progression family
 * inherits its family's history when both are measured the same way.
 */

export interface PerformanceSet {
  reps: number;
  weight: number | null;
  rir: number | null;
  /** What was logged, where the rules read the reserve through item 43's checks. */
  loggedRir?: number | null;
  targetReps: [number, number] | null;
  targetRir: number | null;
  /** What a set the weights at the place pushed stood in for (Maintenance 23). */
  asked?: { weight: number; reps: [number, number] };
  /** The weight the plan showed for a pushed set, beside `asked`. */
  shownWeight?: number | null;
}

export interface PerformancePoint {
  date: string;
  /** The saved workout the point was read from. */
  recordId: string;
  exerciseId: string;
  viaFamily: boolean;
  sets: PerformanceSet[];
  bestWeight: number | null;
  bestReps: number;
  /** Every completed working set reached the top of its target range. */
  topAll: boolean;
  /** Every completed working set reached the floor of its target range. */
  floorAll: boolean;
  /** At least one completed working set fell below its floor. */
  under: boolean;
  avgRir: number | null;
  /** The average reserve as logged, where the rules read it through item 43's checks. */
  loggedAvgRir?: number | null;
  /** Estimated one-rep max of the best set (Epley), null without a weight. */
  e1rm: number | null;
  plannedSets: number;
  /**
   * The sets the weights at the place pushed, lighter with more reps, read as the sets they stood
   * in for (Maintenance 23). The rules read this; the lines the lifter sees read the point itself.
   */
  asked?: PerformancePoint;
  /** In `asked`: a push stopped short of the effort asked, so it cannot show the load was beaten. */
  pushedShort?: boolean;
  /** Read from a session's top set alone, its back-offs passed over (Maintenance 32, item 11). */
  topSet?: boolean;
  /** Some set was lifted under the load asked: a session the weights at a place pushed. */
  light?: boolean;
  /** The session as the lifter rated it, where they said too easy or too hard. */
  rated?: 'too-easy' | 'too-hard';
}

export interface NextTarget {
  weight: number | null;
  reps: [number, number];
  rir: number;
  mode: ProgressionMode;
  increment: number;
  sessions: number;
  viaFamily: boolean;
  confidence: EntryProgression['confidence'];
  evidence: string[];
  /** 1 when an extra set is worth offering (never applied automatically). */
  setsAdvice: 0 | 1;
  /** Set when the target was held at the heaviest weight available and the reps pushed instead. */
  capped?: { at: number };
  /** The weight the target moved from: the last one lifted, when there is one. */
  from?: number | null;
  /**
   * Steps the work before the lift today or the lifter's own habit moved the target, down when
   * negative (Maintenance 24).
   */
  nudged?: number;
  /** The weights here could not make the load asked for; the line says what they make instead. */
  rack?: RackNote;
  /** A hold: `reps` is [today's seconds, the top of the range], and loads never move the seconds. */
  hold?: boolean;
  /** A lift done at bodyweight fell short of its floor: there is no weight to take off. */
  short?: ShortRun;
  /**
   * The session the target was read from fell short on its first working set: under its floor, or
   * as far short of what it asked as a hard start reads (Maintenance 26, item 42): a hard start
   * does not read the lift today.
   */
  missed?: boolean;
  /** An entered max raised the target over the log's (Maintenance 26): a hard start does not read it. */
  fromMax?: boolean;
  /**
   * No session at today's rep range is fresh enough: the target was read from another range
   * (Maintenance 26, the fourth pass of item 42), and a hard start does not read it.
   */
  otherRange?: boolean;
  /** The weight stays because the lifter rated the session too hard: no step of habit goes on it. */
  ratedHold?: true;
  /** The logged session the target was read from, and whether that day met its reps and reserve. */
  reference?: { recordId: string; exerciseId: string; clean: boolean };
  /** The weights here made less than asked: the load and range its sets stand in for. */
  asked?: SetPrescription['asked'];
  /**
   * The load an estimate asked for before it was rounded to a step (Maintenance 25). Rounding can
   * land it on the heaviest weight a place has when it asks for more; the place judges it from
   * this while the target still stands at that rounding.
   */
  exact?: number;
}

export function estimateOneRepMax(weight: number, reps: number): number {
  return Math.round(weight * (1 + Math.min(reps, 12) / 30) * 10) / 10;
}

/**
 * A session's completed working sets of an exercise, as the rules read them: of a lift on top set
 * plus back-offs, the top set alone (Maintenance 32, item 11): the back-offs follow it, and one
 * missed never holds it back nor pulls its estimate down. A session logged before, every set.
 */
function completedWorking(record: WorkoutRecord, exerciseId: string, everySet = false) {
  const exercise = getExercise(exerciseId);
  return record.entries
    .filter((entry) => entry.exerciseId === exerciseId)
    .flatMap((entry) =>
      entry.sets
        .filter(
          (set) => set.kind === 'working' && set.completed && (everySet || set.tier !== 'back-off'),
        )
        .map((set) => ({
          reps: set.reps,
          weight: loggedLoad(exercise, set.weight),
          rir: set.rir,
          ...(loggedReserveOf(set) !== set.rir ? { loggedRir: loggedReserveOf(set) } : {}),
          targetReps: set.targetReps ?? null,
          targetRir: typeof set.targetRir === 'number' ? set.targetRir : null,
          ...(set.asked ? { asked: set.asked, shownWeight: set.targetWeight ?? null } : {}),
          planned: entry.plannedSets ?? 0,
          tier: set.tier,
        })),
    );
}

/**
 * A session's best loaded set, chosen as its estimate is (the most weight times reps): the set a
 * lift's own curve reads from (Maintenance 27, item 41).
 */
function bestSetOf(
  point: PerformancePoint,
): { weight: number; reps: number; rir: number | null } | null {
  const loaded = point.sets.filter(
    (set): set is PerformanceSet & { weight: number } => set.weight !== null,
  );
  const best = [...loaded].sort(
    (a, b) => b.weight * b.reps - a.weight * a.reps || b.reps - a.reps,
  )[0];
  return best ? { weight: best.weight, reps: best.reps, rir: best.rir } : null;
}

/**
 * The reserve a "Last" line quotes: as logged, with what the rules read it as where item 43's
 * checks read it otherwise (the review of item 43).
 */
function reserveText(point: PerformancePoint): string {
  if (point.avgRir === null) return '';
  const logged = point.loggedAvgRir;
  return logged !== undefined && logged !== null && logged !== point.avgRir
    ? ` @ RIR ${logged}, read as ${point.avgRir} from your reserve checks`
    : ` @ RIR ${point.avgRir}`;
}

/** Reps at `target` that match `reps` at `weight`: the same estimated max (Epley). */
function repsAt(target: number, weight: number, reps: number): number {
  return Math.max(0, Math.round(30 * (weight / target) * (1 + reps / 30) - 30));
}

/** Whether a pushed set was lifted at the weight the plan showed for it. */
function asShown(set: PerformanceSet): boolean {
  return (
    typeof set.shownWeight === 'number' &&
    set.weight !== null &&
    Math.abs(set.weight - set.shownWeight) < 1e-6
  );
}

/** The reps the push added to a set, as shown: the same at both ends of its range. */
function pushedBy(set: PerformanceSet): number {
  if (!set.asked || !set.targetReps) return 0;
  return Math.max(0, set.targetReps[0] - set.asked.reps[0]);
}

/** Whether a set was lifted under the load its plan asked for (Maintenance 23). */
function liftedLight(set: PerformanceSet): boolean {
  return (
    set.asked !== undefined &&
    set.weight !== null &&
    set.weight > 0 &&
    set.weight < set.asked.weight - 1e-6
  );
}

/**
 * A set judged against what it showed (Maintenance 23). Lifted light at the weight shown, it is
 * judged as logged, against the reps shown. Lifted light at another weight, its reps are read at
 * the weight shown by the same effort (Epley). Lifted at the load asked or heavier, nothing was
 * pushed: it answers to the range asked. Any other set reads as logged.
 */
function asJudged(set: PerformanceSet): PerformanceSet {
  const asked = set.asked;
  if (!asked || set.weight === null || set.weight <= 0) return set;
  if (!liftedLight(set)) return { ...set, targetReps: asked.reps };
  const shown = set.shownWeight;
  if (asShown(set) || typeof shown !== 'number' || shown <= 0) return set;
  return { ...set, reps: repsAt(shown, set.weight, set.reps) };
}

/**
 * A logged set's reps and range as the rules read them (Maintenance 23), so the finish summary
 * grades a set the way the next target does.
 */
export function judgedSet(set: {
  reps: number;
  weight: number | null;
  targetReps?: [number, number] | null;
  targetWeight?: number | null;
  asked?: { weight: number; reps: [number, number] };
}): { reps: number; targetReps: [number, number] | null } {
  const judged = asJudged({
    reps: set.reps,
    weight: set.weight,
    rir: null,
    targetReps: set.targetReps ?? null,
    targetRir: null,
    ...(set.asked ? { asked: set.asked, shownWeight: set.targetWeight ?? null } : {}),
  });
  return { reps: judged.reps, targetReps: judged.targetReps };
}

/**
 * Whether a push stopped short of the effort asked: a strength set, a small push, or one held at
 * thirty reps shows fewer reps than the same effort takes at its weight, so meeting them shows
 * the reps were met, not that the load asked was.
 */
function pushedShort(set: PerformanceSet): boolean {
  const asked = set.asked;
  if (!asked || !liftedLight(set)) return false;
  const shown =
    typeof set.shownWeight === 'number' && set.shownWeight > 0
      ? set.shownWeight
      : (set.weight as number);
  if (shown >= asked.weight - 1e-6) return false;
  const middle = (asked.reps[0] + asked.reps[1]) / 2;
  const effort = Math.max(
    1,
    Math.round(30 * (asked.weight / shown) * (1 + middle / 30) - 30 - middle),
  );
  return pushedBy(set) < effort;
}

/**
 * The estimated max a pushed session shows: a set lifted light counts every rep, as its push
 * counted them; any other set as usual. Only the rules read it: Progress keeps the one it names.
 */
function pushedMax(sets: readonly PerformanceSet[], exerciseId: string): number | null {
  if (isHold(getExercise(exerciseId))) return null;
  const maxes = sets.flatMap((set) => {
    if (set.weight === null) return [];
    return [
      liftedLight(set)
        ? Math.round(set.weight * (1 + set.reps / 30) * 10) / 10
        : estimateOneRepMax(set.weight, set.reps),
    ];
  });
  return maxes.length > 0 ? Math.max(...maxes) : null;
}

type PointMeta = Pick<
  PerformancePoint,
  'date' | 'recordId' | 'exerciseId' | 'viaFamily' | 'plannedSets' | 'topSet' | 'rated'
>;

function toPoint(
  record: WorkoutRecord,
  exerciseId: string,
  viaFamily: boolean,
  everySet = false,
): PerformancePoint | null {
  const logged = completedWorking(record, exerciseId, everySet);
  if (logged.length === 0) return null;
  const effort = record.rating?.effort;
  const meta: PointMeta = {
    date: record.completedAt ?? record.startedAt,
    recordId: record.id,
    exerciseId,
    viaFamily,
    plannedSets: logged[0]?.planned ?? 0,
    ...(!everySet && logged.some((set) => set.tier === 'top') ? { topSet: true } : {}),
    ...(effort === 'too-easy' || effort === 'too-hard' ? { rated: effort } : {}),
  };
  const sets: PerformanceSet[] = logged.map(
    ({ reps, weight, rir, loggedRir, targetReps, targetRir, asked, shownWeight }) => ({
      reps,
      weight,
      rir,
      ...(loggedRir !== undefined ? { loggedRir } : {}),
      targetReps,
      targetRir,
      ...(asked ? { asked, shownWeight: shownWeight ?? null } : {}),
    }),
  );
  const point = summarize(meta, sets);
  if (!sets.some((set) => set.asked)) return point;
  const light = sets.some(liftedLight);
  const short = sets.some(pushedShort);
  const judged = summarize(meta, sets.map(asJudged));
  // The load the session stands for: what was asked of a set lifted light.
  const stands = sets.flatMap((set) =>
    set.weight === null ? [] : [set.asked && liftedLight(set) ? set.asked.weight : set.weight],
  );
  return {
    ...point,
    ...(light ? { light: true } : {}),
    asked: {
      ...judged,
      bestWeight: stands.length > 0 ? Math.max(...stands) : judged.bestWeight,
      topAll: judged.topAll,
      e1rm: pushedMax(sets, exerciseId),
      ...(light ? { light: true } : {}),
      ...(short ? { pushedShort: true } : {}),
    },
  };
}

function summarize(meta: PointMeta, sets: PerformanceSet[]): PerformancePoint {
  const weights = sets.map((set) => set.weight).filter((w): w is number => w !== null);
  const bestWeight = weights.length > 0 ? Math.max(...weights) : null;
  const best = [...sets].sort(
    (a, b) => (b.weight ?? 0) * b.reps - (a.weight ?? 0) * a.reps || b.reps - a.reps,
  )[0] as PerformanceSet;
  const withTarget = sets.filter((set) => set.targetReps !== null);
  const rirs = sets.map((set) => set.rir).filter((r): r is number => r !== null);
  const average = (list: number[]) =>
    list.length > 0 ? Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 10) / 10 : null;
  const loggedRirs = sets
    .map((set) => (set.loggedRir !== undefined ? set.loggedRir : set.rir))
    .filter((r): r is number => r !== null);
  return {
    date: meta.date,
    recordId: meta.recordId,
    exerciseId: meta.exerciseId,
    viaFamily: meta.viaFamily,
    sets,
    bestWeight,
    bestReps: best.reps,
    topAll:
      withTarget.length > 0 &&
      withTarget.every((set) => set.reps >= (set.targetReps as [number, number])[1]),
    floorAll:
      withTarget.length > 0 &&
      withTarget.every((set) => set.reps >= (set.targetReps as [number, number])[0]),
    under: withTarget.some((set) => set.reps < (set.targetReps as [number, number])[0]),
    avgRir: average(rirs),
    ...(sets.some((set) => set.loggedRir !== undefined)
      ? { loggedAvgRir: average(loggedRirs) }
      : {}),
    // A hold's reps are seconds: no strength estimate reads from them.
    e1rm:
      best.weight !== null && !isHold(getExercise(meta.exerciseId))
        ? estimateOneRepMax(best.weight, best.reps)
        : null,
    plannedSets: meta.plannedSets,
    ...(meta.topSet ? { topSet: true } : {}),
    ...(meta.rated ? { rated: meta.rated } : {}),
  };
}

/** The reps left beyond the reserve asked, on average over the sets that say; none where none does. */
function spareReps(point: PerformancePoint): number {
  const spare = point.sets.flatMap(({ rir, targetRir }) =>
    rir === null || targetRir === null ? [] : [rir - targetRir],
  );
  return spare.length === 0 ? 0 : spare.reduce((sum, reps) => sum + reps, 0) / spare.length;
}

/**
 * Whether every set would have reached the top of its range at the reserve asked: the reps done, and
 * those the lifter says were left beyond it. A set with no reserve logged counts the reps it did.
 */
function reachesTop(point: PerformancePoint): boolean {
  const asked = point.sets.filter((set) => set.targetReps !== null);
  return (
    asked.length > 0 &&
    asked.every((set) => {
      const spare =
        set.rir !== null && set.targetRir !== null ? Math.max(0, set.rir - set.targetRir) : 0;
      return set.reps + spare >= (set.targetReps as [number, number])[1];
    })
  );
}

/**
 * Completed performances of an exercise, newest first. Without any for the
 * exact exercise, the same progression family stands in (marked viaFamily).
 */
export function performanceHistory(
  history: readonly WorkoutRecord[],
  exercise: Pick<CatalogExercise, 'id' | 'progressionFamily'> &
    Partial<Pick<CatalogExercise, 'measure'>>,
  limit = 6,
  /** Every working set, back-offs too, as the Progress tab shows a session (Maintenance 32). */
  everySet = false,
): PerformancePoint[] {
  const newestFirst = [...history].sort((a, b) =>
    (b.completedAt ?? b.startedAt).localeCompare(a.completedAt ?? a.startedAt),
  );
  const exact: PerformancePoint[] = [];
  for (const record of newestFirst) {
    const point = toPoint(record, exercise.id, false, everySet);
    if (point) exact.push(point);
    if (exact.length >= limit) break;
  }
  if (exact.length > 0) return exact;
  const family: PerformancePoint[] = [];
  for (const record of newestFirst) {
    for (const entry of record.entries) {
      if (entry.exerciseId === exercise.id) continue;
      const other = getExercise(entry.exerciseId);
      if (!other || other.progressionFamily !== exercise.progressionFamily) continue;
      // A hold's seconds never stand in for a lift's reps, nor reps for seconds.
      if (other.measure !== (exercise.measure ?? 'reps')) continue;
      const point = toPoint(record, entry.exerciseId, true, everySet);
      if (point) family.push(point);
    }
    if (family.length >= limit) break;
  }
  return family.slice(0, limit);
}

function roundToStep(value: number, step: number): number {
  return Math.max(step, Math.round(value / step) * step);
}

/**
 * The plan's next load step: one ordinary step up, rounded onto the step grid. The coach steps
 * from the weight last lifted without the rounding, so an off-grid weight takes one step
 * (Maintenance 24); it reads this one to know when the plan took its step itself.
 */
export function stepUp(weight: number, step: number): number {
  return roundToStep(weight + step, step);
}

/**
 * A micro-deload: a tenth off, and at least one ordinary step down. The coach offers the same
 * (Maintenance 24).
 */
export function microDeload(weight: number, step: number): number {
  return Math.min(roundToStep(weight * 0.9, step), Math.max(step, weight - step));
}

function shortDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export interface NextTargetInput {
  exercise: CatalogExercise;
  role: TrainingRole;
  prescription: Prescription;
  history: readonly WorkoutRecord[];
  profile: UserProfile;
  fatigueLevel?: 'fresh' | 'normal' | 'elevated' | 'high';
  /** When given, a gap of RETURN_AFTER_DAYS or more since the last session starts from the estimate. */
  now?: string;
  /** Maxes the lifter entered by hand; they set the first target of a lift without its own history. */
  maxes?: StrengthMaxes | null;
  /** Session context: overlap-weighted working sets that come before this exercise today. */
  session?: { precedingSets: number };
  /**
   * When the lifter reset what the app learned of their habit and of each lift's own curve
   * (Maintenance 27, item 47): each reads only what was logged after.
   */
  resets?: Pick<LearnedResets, 'curves' | 'habit'> | null;
  /**
   * Every session of the lift, where the history given passes over some (a top set reading past
   * straight days at the back-offs' load, Maintenance 32): a break is measured from them, since the
   * lift had none (the fifth review of round N: from its newest session; the seventh: between two
   * top sets too).
   */
  sessionsAt?: readonly string[];
}

const DAY_MS = 86_400_000;
/** A break this long makes the last load an unsafe guess; the estimated max carries over. */
export const RETURN_AFTER_DAYS = 21;
export const LONG_BREAK_DAYS = 42;

/**
 * Whether a break of RETURN_AFTER_DAYS or more, with no session of the lift at any rep range,
 * falls between two sessions (Maintenance 23). A lift that rotates its ranges weekly meets each
 * range three weeks apart; the sessions between are not a break.
 */
function breakBetween(
  newer: PerformancePoint,
  older: PerformancePoint | undefined,
  sessions: readonly number[],
): boolean {
  if (!older) return false;
  const from = Date.parse(older.date);
  const to = Date.parse(newer.date);
  const dates = sessions.filter((date) => date >= from && date <= to).sort((a, b) => b - a);
  return dates.some(
    (date, at) =>
      at + 1 < dates.length && date - (dates[at + 1] as number) >= RETURN_AFTER_DAYS * DAY_MS,
  );
}

/**
 * Load for a rep target at a given reserve from an estimated one-rep max (Epley, inverted), before
 * it is rounded to a step (Maintenance 25).
 */
function exactLoadFromEstimate(e1rm: number, reps: number, rir: number, fraction: number): number {
  const effective = Math.min(reps + rir, 12);
  return (e1rm / (1 + effective / 30)) * fraction;
}

/**
 * The load a set's reps take with `more` reps more in reserve, by the rule targets are read with
 * (Epley, reps and reserve read to twelve), before it is rounded (Maintenance 26, the sixth pass of
 * item 42). At twelve or more already, the load is the same: the reps answer for the reserve.
 */
export function loadAtMoreReserve(weight: number, reps: number, rir: number, more: number): number {
  const e1rm = weight * (1 + Math.min(reps + rir, 12) / 30);
  return exactLoadFromEstimate(e1rm, reps, rir + more, 1);
}

/** Load for a rep target at a given reserve from an estimated one-rep max (Epley, inverted). */
export function loadFromEstimate(
  e1rm: number,
  reps: number,
  rir: number,
  fraction: number,
  step: number,
): number {
  return roundToStep(exactLoadFromEstimate(e1rm, reps, rir, fraction), step);
}

/**
 * A target's load from an estimate, rounded to its step, with the load before rounding kept
 * (`exact`): at the heaviest weight a place has, the push is judged from that (Maintenance 25).
 */
function estimated(
  e1rm: number,
  reps: number,
  rir: number,
  fraction: number,
  step: number,
): { weight: number; exact: number } {
  const exact = exactLoadFromEstimate(e1rm, reps, rir, fraction);
  return { weight: roundToStep(exact, step), exact };
}

/** Modes that follow the lifter's own habit of lifting above or below the suggestion. */
const BIASABLE: ReadonlySet<ProgressionMode> = new Set(['weight', 'reps', 'maintain', 'double']);

const FATIGUE_MODES: ReadonlySet<ProgressionMode> = new Set([
  'weight',
  'double',
  'reps',
  'maintain',
]);

/**
 * Session context: the overlapping work before this exercise today against
 * the same measure on the day its target came from, and the load moved by the
 * difference. A target read from a logged set already carries that day's
 * fatigue, so the usual order changes nothing and nothing drifts.
 */
function withSessionFatigue(target: NextTarget, input: NextTargetInput): NextTarget {
  const session = input.session;
  const reference = target.reference;
  if (!session || !reference || target.weight === null || !FATIGUE_MODES.has(target.mode)) {
    return target;
  }
  const record = input.history.find((candidate) => candidate.id === reference.recordId);
  if (!record) return target;
  const before = precedingWorkInRecord(record, reference.exerciseId, getExercise);
  if (before === null) return target;
  const { steps, line } = fatigueSteps(session.precedingSets, before, reference.clean);
  if (steps === 0 || line === null) return target;
  // Held for one more session because the last was too hard, it goes up for nothing else either.
  if (target.ratedHold && steps > 0) return target;
  return stepped(
    target,
    steps,
    (taken) => sessionStepLine(session.precedingSets, before, taken),
    input,
  );
}

/**
 * A target moved some steps with the line that says why, never under the empty bar (Maintenance
 * 25): a step the bar cancels outright moves nothing, so it says nothing either, and a step the bar
 * cuts short is said for the steps the load took. `line` words it for that many steps.
 */
function stepped(
  target: NextTarget,
  steps: number,
  line: (taken: number) => string,
  input: NextTargetInput,
): NextTarget {
  if (target.weight === null) return target;
  const moved = floorTarget(
    { ...target, weight: roundToStep(target.weight + steps * target.increment, target.increment) },
    input,
  );
  if (moved.weight === null || moved.weight === target.weight) return target;
  const delta = (moved.weight - target.weight) / target.increment;
  const taken = Math.sign(delta) * Math.max(1, Math.round(Math.abs(delta)));
  return {
    ...moved,
    // The step's line, then the bar's when the bar stopped it.
    evidence: [...target.evidence, line(taken), ...moved.evidence.slice(target.evidence.length)],
    nudged: (target.nudged ?? 0) + taken,
  };
}

/** A typed max outweighs the log only when it says at least this much more. */
export const ENTERED_MAX_MARGIN = 1.025;
/** How far one session moves toward an entered max. */
export const ENTERED_MAX_STEPS = 2;
/**
 * The share of what an entered max implies that a lift with logged history is asked for. A first
 * target on a lift never done stays more careful (`ENTERED_FRACTION`); here the movement is known
 * and the step limit is the safety.
 */
const ENTERED_WITH_HISTORY_FRACTION = 0.95;

/**
 * A logged session read by the rule a recent set entered on the max sheet is read by
 * (Maintenance 25): its best set's estimated max, every rep counted up to thirty. An entered max
 * is judged against this, so one set logged and entered says the same; the rules that set a
 * target from the log keep their own reading. Null without a weighed set.
 */
function loggedLikeEntered(point: PerformancePoint): number | null {
  const maxes = point.sets.flatMap((set) =>
    set.weight === null || set.weight <= 0 ? [] : [maxFromSet(set.weight, set.reps)],
  );
  return maxes.length > 0 ? Math.max(...maxes) : null;
}

/**
 * The targets an entered max can move on a lift with logged sets: those the log sets, at today's
 * range or read from the log's estimate at another range (Maintenance 25).
 */
const MAX_MODES: ReadonlySet<ProgressionMode> = new Set([...FATIGUE_MODES, 'estimate']);

/**
 * A max entered on a lift that already has logged sets. The log is the better
 * evidence, so the max only counts while it is newer than the last logged
 * session and says more than those sets do; then the target moves toward what
 * the max implies, two steps at most, and the next logged session takes over
 * again. A lift without its own history takes its first target from the max
 * in `recommendBaseTarget`, as before.
 */
/**
 * When a saved session began a lift: its first set logged, of any kind (Maintenance 23). A max
 * entered after it could not set that session's target, since a lift under way keeps its sets,
 * so it counts from the next. A record whose sets carry no time falls back to its end.
 */
function liftBegan(history: readonly WorkoutRecord[], point: PerformancePoint): string {
  const record = history.find((one) => one.id === point.recordId);
  const times = (record?.entries ?? [])
    .filter((entry) => entry.exerciseId === point.exerciseId)
    .flatMap((entry) => entry.sets.flatMap((set) => (set.loggedAt ? [set.loggedAt] : [])));
  return times.length > 0
    ? times.reduce((a, b) => (Date.parse(b) < Date.parse(a) ? b : a))
    : point.date;
}

function withEnteredMax(target: NextTarget, input: NextTargetInput): NextTarget {
  const maxes = input.maxes ?? null;
  if (!maxes || target.weight === null || !MAX_MODES.has(target.mode)) return target;
  const entry = maxes.maxes[input.exercise.id];
  if (!entry) return target;
  const last = performanceHistory(input.history, input.exercise, 1)[0];
  if (!last || last.viaFamily || last.e1rm === null) return target;
  if (
    !enteredBy(entry.enteredAt, input.now) ||
    !(Date.parse(entry.enteredAt) > Date.parse(liftBegan(input.history, last)))
  ) {
    return target;
  }
  const units = input.profile.units;
  const entered = enteredMaxFor(maxes, input.exercise.id, units);
  // Judged against the log read as the max was: the same set logged and entered says the same.
  const logged = loggedLikeEntered(last);
  if (entered === null || logged === null || entered < logged * ENTERED_MAX_MARGIN) return target;
  const step = target.increment;
  const implied = loadFromEstimate(
    entered,
    input.prescription.reps[1],
    input.prescription.rir,
    ENTERED_WITH_HISTORY_FRACTION,
    step,
  );
  const lifted = Math.min(implied, roundToStep(target.weight + ENTERED_MAX_STEPS * step, step));
  if (!(lifted > target.weight)) return target;
  const steps = Math.round((lifted - target.weight) / step);
  return floorTarget(
    {
      ...target,
      weight: lifted,
      fromMax: true,
      evidence: [
        ...target.evidence,
        `Your max of ${Math.round(entered)} ${units}, entered after you began this lift last time, says more than your logged sets: up ${
          steps === 1 ? 'a step' : `${steps} steps`
        } toward it. Your next logged session takes over.`,
      ],
    },
    input,
  );
}

export function recommendNextTarget(input: NextTargetInput): NextTarget {
  const target = withSessionFatigue(withEnteredMax(recommendBiasedTarget(input), input), input);
  const settled = settleHold(target, input.profile.units);
  // What its sets, reps and rest have of the lifter's own, said last.
  const { exercise, role, history, prescription } = input;
  const { reps, restSeconds } = prescription;
  const restBy = ownRest(restSeconds, exercise.id, role, history) - restSeconds;
  const own = ownLines(exercise.id, history, reps, restBy);
  return own.length > 0 ? { ...settled, evidence: [...settled.evidence, ...own] } : settled;
}

/** Seconds a hold's target grows by once every set reaches it. */
export const HOLD_STEP_SECONDS = 5;

/**
 * A hold's seconds (Maintenance 20). Its target is `reps[0]`, and `reps[1]` stays the top of the
 * range. It starts at the bottom; once every set of the last session reached its target it grows
 * by five seconds past the shortest hold, never beyond the top; a set short of it holds the
 * target. At the top on every set, a loaded carry takes the next weight (the load decision below
 * made that call) and starts again at the bottom, and a bodyweight hold is ready for a harder
 * variation. Only the hold's own sessions count: a related exercise's reps are not seconds.
 */
function withHoldSeconds(target: NextTarget, input: NextTargetInput): NextTarget {
  const [bottom, top] = input.prescription.reps;
  const units = input.profile.units;
  const hold = (seconds: number, line: string, mode: NextTarget['mode'] = target.mode) => ({
    ...target,
    hold: true,
    mode,
    // The seconds are the lever here; an extra set or fewer reps is not offered on a hold.
    setsAdvice: 0 as const,
    short: undefined,
    // The load moves only once the seconds reach the top; until then the last load stays.
    weight:
      mode === 'weight' || target.mode !== 'weight'
        ? target.weight
        : (target.from ?? target.weight),
    reps: [Math.min(top, Math.max(bottom, seconds)), top] as [number, number],
    evidence: [line],
  });
  const last = performanceHistory(input.history, input.exercise, 1).find(
    (point) => !point.viaFamily,
  );
  if (!last || last.sets.length === 0) {
    return hold(
      bottom,
      `First time: hold ${bottom} s, and the seconds grow as it gets easier.`,
      'start',
    );
  }
  const asked = last.sets.find((set) => set.targetReps !== null)?.targetReps?.[0] ?? bottom;
  const lastTarget = Math.min(top, Math.max(bottom, asked));
  const shortest = Math.min(...last.sets.map((set) => set.reps));
  // A long break starts the seconds again from the bottom, and a carry a step lighter.
  const daysSince = input.now
    ? Math.floor((Date.parse(input.now) - Date.parse(last.date)) / DAY_MS)
    : 0;
  if (daysSince >= RETURN_AFTER_DAYS) {
    const lastWeight = last.bestWeight;
    const lighter =
      lastWeight === null
        ? null
        : Math.max(target.increment, roundToStep(lastWeight - target.increment, target.increment));
    return {
      ...hold(
        bottom,
        lighter === null
          ? `${daysSince} days since the last session: back to ${bottom} s.`
          : `${daysSince} days since the last session: back to ${bottom} s at ${lighter} ${units}.`,
        'return',
      ),
      weight: lighter,
    };
  }
  if (shortest < lastTarget) {
    // Missed twice or more in a row, a carry comes down in load as any lift does; the seconds stay.
    if ((target.mode === 'deload' || target.mode === 'regress') && target.weight !== null) {
      return hold(
        lastTarget,
        `Short of ${lastTarget} s more than once in a row: ${target.weight} ${units} for ${lastTarget} s.`,
      );
    }
    return hold(
      lastTarget,
      `A set came in under ${lastTarget} s: ${lastTarget} s again.`,
      'maintain',
    );
  }
  if (input.fatigueLevel === 'high') {
    return hold(lastTarget, `Fatigue is high: ${lastTarget} s again.`, 'maintain');
  }
  if (last.sets.every((set) => set.reps >= top)) {
    if (target.mode === 'weight' && target.weight !== null) {
      return hold(
        bottom,
        `The full ${top} s on every set: ${target.weight} ${units} next, from ${bottom} s again.`,
      );
    }
    return target.weight === null
      ? hold(top, `The full ${top} s on every set: ready for a harder variation.`, 'maintain')
      : hold(top, `The full ${top} s on every set: the load goes up once it stays this steady.`);
  }
  const next = Math.max(lastTarget, Math.floor(shortest / HOLD_STEP_SECONDS) * HOLD_STEP_SECONDS);
  const grown = Math.min(top, next + HOLD_STEP_SECONDS);
  return hold(grown, `Held ${lastTarget} s or more on every set: ${grown} s next.`, 'reps');
}

function recommendBiasedTarget(input: NextTargetInput): NextTarget {
  const base = floorTarget(recommendBaseTarget(input), input);
  // A hold's seconds are decided on the base; the steps after it move only the load.
  const target = isHold(input.exercise) ? withHoldSeconds(base, input) : base;
  if (target.weight === null || !BIASABLE.has(target.mode)) return target;
  const bias = overrideBias(
    input.history,
    input.exercise.id,
    target.increment,
    input.resets?.habit ?? null,
  );
  const evidence = bias.evidence;
  if (bias.steps === 0 || !evidence) return target;
  // A weight held for a session rated too hard takes no step up of habit instead.
  if (target.ratedHold && bias.steps > 0) return target;
  return stepped(target, bias.steps, () => evidence, input);
}

/**
 * A bar lift never targets less than the empty bar, whatever the mode said. Its line comes once:
 * a step the bar then cancels adds nothing (`stepped`, Maintenance 25).
 */
function floorTarget(target: NextTarget, input: NextTargetInput): NextTarget {
  const bar = barWeightFor(input.exercise, input.profile.units);
  if (bar === null || target.weight === null || target.weight >= bar) return target;
  const line = `Never below the empty bar (${bar} ${input.profile.units}).`;
  return {
    ...target,
    weight: bar,
    evidence: target.evidence.includes(line) ? target.evidence : [...target.evidence, line],
  };
}

/** Rep ranges whose tops sit this close are the same zone; holding at a cap moves a range by two. */
export const SAME_ZONE_REPS = 2;
/** A same-zone session older than this, with newer sessions in other zones, is no longer the reference. */
export const ZONE_REFERENCE_DAYS = 42;
/** The share of what the latest estimated max implies that a lift new to a rep range is asked for. */
export const ZONE_FRACTION = 0.95;

/** The top of the rep range a logged session was run at, when the log says. */
function zoneTop(point: PerformancePoint): number | null {
  // A set the weights at a place pushed belongs to the range it stood in for (Maintenance 23).
  const set = point.sets.find((candidate) => candidate.targetReps !== null);
  const range = set?.asked?.reps ?? set?.targetReps ?? null;
  return range ? range[1] : null;
}

/**
 * The sessions run at about the same rep range as the newest one. An estimated
 * max read from fives and one read from fifteens differ by a few percent for
 * the same lifter, so anything that compares them session to session (a stall)
 * has to compare like with like.
 */
export function sameZoneAsLatest(points: readonly PerformancePoint[]): PerformancePoint[] {
  const latest = points[0];
  const top = latest ? zoneTop(latest) : null;
  if (top === null) return [...points];
  return points.filter((point) => {
    const other = zoneTop(point);
    return other === null || Math.abs(other - top) <= SAME_ZONE_REPS;
  });
}

function sameZone(point: PerformancePoint, reps: [number, number]): boolean {
  const top = zoneTop(point);
  return top === null || Math.abs(top - reps[1]) <= SAME_ZONE_REPS;
}

/**
 * At bodyweight the first session back from a break runs at the bottom of the range
 * (Maintenance 23). A session done at bodyweight from today's floor to a lower top is read as
 * today's range: its floor is today's, and the top it reached is judged against today's top.
 * Null for any other session.
 */
function bottomOfToday(point: PerformancePoint, reps: [number, number]): PerformancePoint | null {
  const target = point.sets.find((set) => set.targetReps !== null)?.targetReps ?? null;
  if (point.bestWeight !== null || !target || target[0] !== reps[0] || target[1] >= reps[1]) {
    return null;
  }
  return {
    ...point,
    topAll: point.sets.every((set) => set.targetReps === null || set.reps >= reps[1]),
  };
}

function recommendBaseTarget(input: NextTargetInput): NextTarget {
  const { exercise, role, prescription, history, profile } = input;
  const units = profile.units;
  const step = weightStep(exercise, units);
  // A weight belongs to the rep range it was lifted at. When the range moves (an undulating
  // day, a new style, the same lift in a different role) the sessions run at today's range
  // are the reference, and without one the latest estimated max sets the load.
  // A set the weights at a place pushed reads as the set it stood in for (Maintenance 23); the
  // "Last:" line still shows what was lifted.
  const logged = performanceHistory(history, exercise, 12);
  const recent = logged.map((point) => point.asked ?? point);
  // A break is measured from every session of the lift, those the read passes over too (the
  // seventh review of round N: a straight day at the back-offs' load between two top sets).
  const sessionDates = [
    ...recent.map((point) => Date.parse(point.date)),
    ...(input.sessionsAt ?? []).map((at) => Date.parse(at)),
  ];
  const latest = recent[0];
  const zoned = latest && !latest.viaFamily;
  const noLoad = hasNoLoad(exercise);
  const inZone = zoned
    ? recent.flatMap((point) => {
        if (sameZone(point, prescription.reps)) return [point];
        const today = noLoad ? bottomOfToday(point, prescription.reps) : null;
        return today ? [today] : [];
      })
    : recent;
  const zoneFresh =
    zoned &&
    inZone[0] !== undefined &&
    Date.parse(latest.date) - Date.parse(inZone[0].date) <= ZONE_REFERENCE_DAYS * DAY_MS;
  const newToZone = zoned && !zoneFresh;
  const points = (newToZone ? recent : inZone).slice(0, 6);
  const base: Omit<NextTarget, 'mode' | 'weight' | 'evidence' | 'confidence'> = {
    reps: prescription.reps,
    rir: prescription.rir,
    increment: step,
    sessions: points.length,
    viaFamily: points[0]?.viaFamily ?? false,
    setsAdvice: 0,
  };
  const last = points[0];
  if (newToZone) base.otherRange = true;
  // The session the target is read from fell short on its first working set: under its floor, or
  // as far short of what the plan asks as a hard start reads (reps plus the reserve logged, against
  // the plan's reserve, so a day asked harder or easier neither makes nor breaks the mark). Marked,
  // so a hard start does not read the lift today (Maintenance 26, item 42: its re-check, and the
  // third and fourth passes: a beginner who goes to failure at the floor read as a hard start
  // every session).
  const firstSet = last?.sets[0];
  if (
    firstSet?.targetReps &&
    (firstSet.reps < firstSet.targetReps[0] ||
      (firstSet.rir !== null &&
        shortBy(
          firstSet.targetReps[0],
          prescribeFor(exercise, role, profile, history).rir,
          firstSet.reps,
          firstSet.rir,
        ) >= SHORT_BY_REPS))
  ) {
    base.missed = true;
  }
  const maxes = input.maxes ?? null;
  // A max the lifter entered sets the first target of a lift without its own history.
  const entered =
    maxes && (!last || last.viaFamily) ? enteredMaxFor(maxes, exercise.id, units) : null;
  if (entered !== null) {
    return {
      ...base,
      viaFamily: false,
      mode: 'start',
      ...estimated(entered, prescription.reps[1], prescription.rir, ENTERED_FRACTION, step),
      confidence: 'low',
      evidence: [
        `Your max for ${exercise.name}: ${entered} ${units}. The first target is ${Math.round(ENTERED_FRACTION * 100)}% of what it implies for ${prescription.reps[0]}-${prescription.reps[1]} reps at RIR ${prescription.rir}; log a set and the target follows.`,
      ],
    };
  }
  // The first target of a lift: from other lifts, then the reference table, then the bar.
  const firstTarget = (): NextTarget => {
    // Lifts with history say how strong the lifter is against the reference table.
    const cross = estimateFromOtherLifts(
      exercise,
      history,
      input.now ?? new Date().toISOString(),
      units,
      input.maxes ?? null,
    );
    if (cross) {
      return {
        ...base,
        mode: 'start',
        ...estimated(cross.e1rm, prescription.reps[1], prescription.rir, START_FRACTION, step),
        confidence: cross.confidence,
        evidence: [cross.evidence],
      };
    }
    const estimate = estimateStartingMax(exercise, profile);
    if (estimate) {
      return {
        ...base,
        mode: 'start',
        ...estimated(estimate.e1rm, prescription.reps[1], prescription.rir, START_FRACTION, step),
        confidence: 'low',
        evidence: [estimate.evidence],
      };
    }
    const hint =
      profile.bodyweight === undefined && startRatio(exercise) !== null
        ? ' Add your bodyweight in Settings for a starting estimate.'
        : '';
    const bar = barWeightFor(exercise, units);
    if (bar !== null) {
      return {
        ...base,
        mode: 'start',
        weight: bar,
        confidence: 'low',
        evidence: [
          `First time logged: start with the empty bar (${bar} ${units}), log what you do, and the next target follows from it.${hint}`,
        ],
      };
    }
    // A lift done at bodyweight or with a band has no weight to enter.
    const noWeight = hasNoLoad(exercise);
    return {
      ...base,
      mode: 'start',
      weight: null,
      confidence: 'low',
      evidence: [
        noWeight
          ? 'First time logged: log what you do and the next target follows from it.'
          : `First time logged: enter the weight you use and the next target follows from it.${hint}`,
      ],
    };
  };
  if (!last) return firstTarget();

  const strength = restCategory(role) === 'strength';
  const shown =
    logged.find(
      (point) => point.recordId === last.recordId && point.exerciseId === last.exerciseId,
    ) ?? last;
  const lastLine = `Last${shown.viaFamily ? ` (${getExercise(shown.exerciseId)?.name ?? 'same family'})` : ''}: ${
    shown.bestWeight === null ? 'bodyweight' : `${shown.bestWeight} ${units}`
  } × ${shown.sets.map((set) => set.reps).join(', ')}${reserveText(shown)} (${shortDate(shown.date)})`;
  const evidence: string[] = [lastLine];
  // What a session the weights at a place pushed stood in for (Maintenance 23).
  if (
    !last.pushedShort &&
    !last.under &&
    shown.bestWeight !== null &&
    last.bestWeight !== null &&
    Math.abs(last.bestWeight - shown.bestWeight) > 1e-6
  ) {
    evidence.push(
      `At ${shown.bestWeight} ${units}, those reps stood in for ${last.bestWeight} ${units}.`,
    );
  }
  // Misses from before a break of three weeks or more no longer count (Maintenance 23). A push
  // short of the effort that met its reps says nothing either way about the load asked, so the
  // run passes over it between misses of that same load, lifted where the weights made it. Next
  // to a miss of the set it showed, it met that set; standing in for less, the deload those
  // misses earned was served: either way the run ends there. A push that missed is a miss.
  const sameLoad = (a: PerformancePoint, b: PerformancePoint) =>
    a.bestWeight !== null && b.bestWeight !== null && Math.abs(a.bestWeight - b.bestWeight) < 1e-6;
  const passesOver = (at: number): boolean => {
    const point = points[at] as PerformancePoint;
    let next = at + 1;
    while (
      points[next]?.pushedShort &&
      !points[next]?.under &&
      sameLoad(points[next] as PerformancePoint, point)
    ) {
      next += 1;
    }
    const behind = points[next];
    return behind !== undefined && behind.under && !behind.pushedShort && sameLoad(behind, point);
  };
  let consecutiveUnder = 0;
  for (const [at, point] of points.entries()) {
    if (point.pushedShort && !point.under) {
      if (!passesOver(at) || breakBetween(point, points[at + 1], sessionDates)) break;
      continue;
    }
    if (!point.under) break;
    consecutiveUnder += 1;
    if (breakBetween(point, points[at + 1], sessionDates)) break;
  }
  // A push short of the effort says nothing either way about the load asked, so the runs that
  // move the load pass over it rather than end at it (Maintenance 23).
  let consecutiveTop = 0;
  for (const point of points) {
    if (point.pushedShort) continue;
    if (!point.topAll) break;
    consecutiveTop += 1;
  }
  const policy = coachingPolicy(profile.experience);
  // A push short of the effort shows its reps were met, never that the load asked was.
  const clean = (point: PerformancePoint) =>
    !point.pushedShort &&
    point.floorAll &&
    (point.avgRir === null || point.avgRir >= prescription.rir - policy.reserveTolerance);
  let consecutiveClean = 0;
  for (const point of points) {
    if (point.pushedShort) continue;
    if (!clean(point)) break;
    consecutiveClean += 1;
  }
  const confidence: NextTarget['confidence'] =
    points.length >= 3 && !last.viaFamily ? 'high' : points.length >= 2 ? 'medium' : 'low';
  const weight = last.bestWeight;

  // A lift's own reps-to-weight curve (Maintenance 27, item 41): where item 43's sets to failure
  // pin it down, a target turned from the last session's best set at other reps follows it, within
  // the reps the curve speaks for; elsewhere the rule everyone gets.
  // Without a clock there is no window for its readings: no curve.
  const curve =
    last.viaFamily || !input.now
      ? null
      : liftCurve(input.history, exercise.id, input.now, input.resets?.curves ?? null);
  const fromLast = (fraction: number) => {
    if (last.e1rm === null) return null;
    const rule = estimated(last.e1rm, prescription.reps[1], prescription.rir, fraction, step);
    const best = bestSetOf(last);
    const exact =
      curve && best
        ? curveLoad(curve, rule.exact, best, prescription.reps[1] + prescription.rir)
        : null;
    if (exact === null) return { ...rule, lines: [] as string[] };
    const ownWeight = roundToStep(exact, step);
    return {
      weight: ownWeight,
      exact,
      lines:
        ownWeight === rule.weight
          ? []
          : [
              `Your own reps-to-weight curve on ${exercise.name}, from ${curve?.readings ?? 0} sets to failure, sets this weight; the usual rule gives ${rule.weight} ${units}.`,
            ],
    };
  };

  const result = (
    mode: ProgressionMode,
    nextWeight: number | null,
    line: string,
    extra: Partial<NextTarget> = {},
  ): NextTarget => ({
    ...base,
    ...extra,
    mode,
    weight: nextWeight,
    from: weight,
    reference: { recordId: last.recordId, exerciseId: last.exerciseId, clean: clean(last) },
    confidence,
    evidence: [...evidence, line, ...(extra.evidence ?? [])],
  });

  if (last.viaFamily) {
    // A dumbbell per hand is not a barbell: convert the family estimate between load types.
    const source = getExercise(last.exerciseId);
    // A family estimate passes only between lifts measured the same way (Maintenance 21): a
    // bench press says nothing about weight to add to a push-up, and the weight added to a
    // chin-up is not a pulldown's load.
    const measuredAlike =
      !source || (startRatio(source) === null) === (startRatio(exercise) === null);
    if (!measuredAlike) {
      if (startRatio(exercise) !== null) return firstTarget();
      return {
        ...base,
        mode: 'estimate',
        weight: null,
        confidence,
        evidence: ['New variation: log what you do and the next target follows from it.'],
      };
    }
    const familyMax =
      last.e1rm === null
        ? null
        : source
          ? convertEstimate(last.e1rm, source, exercise)
          : { e1rm: last.e1rm, converted: false };
    const estimate =
      familyMax === null
        ? null
        : estimated(familyMax.e1rm, prescription.reps[1], prescription.rir, 0.9, step);
    return result(
      'estimate',
      estimate?.weight ?? null,
      familyMax === null
        ? 'New variation with no load history in its family: log a set and the target follows.'
        : `New variation: 90% of the family estimate (${familyMax.e1rm} ${units} max${familyMax.converted ? `, converted from ${source?.name ?? 'the family lift'}` : ''}) for ${prescription.reps[0]}-${prescription.reps[1]} reps at RIR ${prescription.rir}; log a set and the target follows.`,
      estimate ? { exact: estimate.exact } : {},
    );
  }
  const lastTrained = Math.max(Date.parse((latest ?? last).date), ...sessionDates);
  const daysSince = input.now ? Math.floor((Date.parse(input.now) - lastTrained) / DAY_MS) : 0;
  const enteredRecord = maxes?.maxes[exercise.id];
  if (
    daysSince >= RETURN_AFTER_DAYS &&
    maxes &&
    enteredRecord &&
    enteredBy(enteredRecord.enteredAt, input.now) &&
    Date.parse(enteredRecord.enteredAt) > Date.parse(liftBegan(input.history, last))
  ) {
    const fresh = enteredMaxFor(maxes, exercise.id, units);
    if (fresh !== null) {
      // After a break the logged sets are old (Maintenance 25). A max that says less counts, since
      // the break may have cost strength: the start is the lighter of the two. One that says more
      // moves the start toward it two steps at most over where the logged sets put it, as on a
      // lift trained lately (docs/research/entered-maxes.md).
      const fraction = daysSince >= LONG_BREAK_DAYS ? 0.85 : 0.9;
      const fromMax = estimated(
        fresh,
        prescription.reps[1],
        prescription.rir,
        ENTERED_FRACTION,
        step,
      );
      const fromSets = fromLast(fraction);
      if (fromSets === null || fromMax.weight < fromSets.weight) {
        return result(
          'return',
          fromMax.weight,
          `${daysSince} days since the last session: starting from the max you entered (${fresh} ${units}) at ${Math.round(ENTERED_FRACTION * 100)}%; log a set and the target follows.`,
          { exact: fromMax.exact },
        );
      }
      const logged = loggedLikeEntered(last);
      const says = logged !== null && fresh >= logged * ENTERED_MAX_MARGIN;
      const top = says
        ? roundToStep(fromSets.weight + ENTERED_MAX_STEPS * step, step)
        : fromSets.weight;
      const weight = Math.min(fromMax.weight, top);
      const steps = Math.round((weight - fromSets.weight) / step);
      const back = `${daysSince} days since the last session: back at ${Math.round(fraction * 100)}% of the estimated max (${last.e1rm} ${units}) and rebuilding from there.`;
      if (steps > 0) {
        return result('return', weight, back, {
          // The start sits at the max's own estimate only when the two steps reach it.
          ...(weight === fromMax.weight ? { exact: fromMax.exact } : {}),
          evidence: [
            ...fromSets.lines,
            `Your max of ${Math.round(fresh)} ${units}, entered after you began this lift last time, says more than your logged sets: up ${
              steps === 1 ? 'a step' : `${steps} steps`
            } toward it. Your next logged session takes over.`,
          ],
        });
      }
      return result('return', fromSets.weight, back, {
        exact: fromSets.exact,
        evidence: fromSets.lines,
      });
    }
  }
  const backFrom =
    daysSince >= RETURN_AFTER_DAYS ? fromLast(daysSince >= LONG_BREAK_DAYS ? 0.85 : 0.9) : null;
  if (backFrom !== null) {
    const fraction = daysSince >= LONG_BREAK_DAYS ? 0.85 : 0.9;
    return result(
      'return',
      backFrom.weight,
      `${daysSince} days since the last session: back at ${Math.round(fraction * 100)}% of the estimated max (${last.e1rm} ${units}) and rebuilding from there.`,
      { exact: backFrom.exact, evidence: backFrom.lines },
    );
  }
  // At bodyweight nothing comes off after a break (Maintenance 23): the first session back starts
  // at the bottom of the range with more in reserve, as a weighted lift starts lighter.
  if (daysSince >= RETURN_AFTER_DAYS && weight === null && hasNoLoad(exercise)) {
    const more = daysSince >= LONG_BREAK_DAYS ? 2 : 1;
    const [low, high] = prescription.reps;
    const reps: [number, number] = [low, Math.min(high, low + 2)];
    // Reserve tops out at 4: the line names only what is added.
    const rir = Math.min(4, prescription.rir + more);
    const added = rir - prescription.rir;
    const start =
      reps[1] < high
        ? `start at the bottom of the range, ${reps[0]}-${reps[1]} reps`
        : `start at ${reps[0]}-${reps[1]} reps`;
    const reserve =
      added === 0 ? '' : `, with ${added === 1 ? 'a rep' : 'two reps'} more in reserve`;
    return result('return', null, `${daysSince} days since the last session: ${start}${reserve}.`, {
      reps,
      rir,
    });
  }
  const zone = newToZone ? fromLast(ZONE_FRACTION) : null;
  if (zone !== null) {
    const range = last.sets.find((set) => set.targetReps !== null)?.targetReps ?? null;
    return result(
      'estimate',
      zone.weight,
      `${range ? `Last run at ${range[0]}-${range[1]} reps` : 'Last run at a different rep range'}; today is ${prescription.reps[0]}-${prescription.reps[1]}. The weight follows the reps: ${Math.round(ZONE_FRACTION * 100)}% of what your estimated max (${last.e1rm} ${units}) implies for ${prescription.reps[0]}-${prescription.reps[1]} at RIR ${prescription.rir}; log a set and the target follows.`,
      { exact: zone.exact, evidence: zone.lines },
    );
  }
  // At bodyweight there is no weight to take off: the target stays, and the coach offers fewer
  // reps over more sets (Maintenance 21). Nothing here is lowered, so it is never a deload, and
  // falling short is judged against today's floor.
  if (weight === null && consecutiveUnder >= 1) {
    const floor = prescription.reps[0];
    const lastFloor = last.sets.find((set) => set.targetReps !== null)?.targetReps?.[0] ?? floor;
    // The advice is about today's range only: a floor missed at another range says nothing about
    // how many reps today's sets should take.
    if (lastFloor !== floor) {
      return result(
        'maintain',
        null,
        'Last time was a different rep range: log what you do today and the target follows.',
      );
    }
    // The run is counted against today's floor: a session that missed a higher floor of its own
    // (after "Aim one rep higher", or one raised mid-session) but reached today's was not short.
    // A break of three weeks or more ends the run: misses from before it no longer count
    // (Maintenance 23).
    let sessions = 0;
    for (const [at, point] of points.entries()) {
      if (!point.sets.some((set) => set.reps < floor)) break;
      sessions += 1;
      if (breakBetween(point, points[at + 1], sessionDates)) break;
    }
    if (sessions >= 2) {
      const short: ShortRun = { sessions, floor };
      return result(
        'maintain',
        null,
        sessions >= 3
          ? `Short of ${floor} reps ${sessions} sessions running: try fewer reps over more sets.`
          : `Short of ${floor} reps twice in a row: try fewer reps over more sets.`,
        { short },
      );
    }
    if (sessions === 1) {
      return result(
        'maintain',
        null,
        'Missed the floor last time; one session is not a trend, so the same target again.',
      );
    }
    // Today's floor was reached after all: the ordinary rules below say what comes next.
  }
  // A push short of the effort missed at the weights shown comes down from what was lifted, as
  // any lift does (Maintenance 23): lowering only the load asked would show the same set again.
  const missedFrom =
    last.pushedShort && last.under && shown.bestWeight !== null ? shown.bestWeight : (weight ?? 0);
  if (weight !== null && consecutiveUnder >= 3) {
    return result(
      'regress',
      Math.min(roundToStep(missedFrom * 0.85, step), Math.max(step, missedFrom - step)),
      'Below the rep floor three sessions running: reset 15% and rebuild; an alternative may fit better.',
    );
  }
  if (weight !== null && consecutiveUnder >= 2) {
    return result(
      'deload',
      microDeload(missedFrom, step),
      'Missed the floor twice in a row: micro-deload 10% and win the reps back.',
    );
  }
  if (weight !== null && last.under) {
    return result(
      'maintain',
      weight,
      'Missed the floor last time; one session is not a trend, so repeat the load.',
    );
  }
  // A push short of the effort asked (a strength set, a small push, thirty reps at most) met its
  // reps at a lighter load: the load asked holds until the weights make it (Maintenance 23).
  if (weight !== null && last.pushedShort) {
    return result(
      'maintain',
      weight,
      `The weights last time made less than ${weight} ${units}: the same target again.`,
    );
  }
  if (input.fatigueLevel === 'high') {
    return result(
      'maintain',
      weight,
      weight === null
        ? 'Fatigue is high: the same target, and hit the reps cleanly.'
        : 'Fatigue is high: hold the load and hit the reps cleanly.',
    );
  }
  // How the lifter rated the last session (docs/research/adaptive-learning.md, Rating). Too hard: a
  // weight that would go up is lifted once more first, so a lift always rated so still moves, a
  // session later. Too easy: a lift with a rep or more to spare over the reserve asked waits for no
  // second session, and an accessory whose sets had the reps to reach the top counts as there. The
  // rating is of the whole session, so it never moves a lift its own sets do not bear out.
  const hard = last.rated === 'too-hard';
  const light = last.rated === 'too-easy';
  const easy = light && spareReps(last) >= RULES.ratedEasySpare.value;
  const atThisLoad = (met: (point: PerformancePoint) => boolean): number => {
    let run = 0;
    for (const point of points) {
      if (point.pushedShort) continue;
      if (!met(point) || !sameLoad(point, last)) break;
      run += 1;
    }
    return run;
  };
  const due = (run: number, needed: number, met: (point: PerformancePoint) => boolean): boolean =>
    easy || (run >= needed && (!hard || atThisLoad(met) >= needed + RULES.ratedHardMore.value));
  const heldForRating = (weightNow: number) =>
    result(
      'maintain',
      weightNow,
      `You rated that session too hard: ${weightNow} ${units} once more before it goes up.`,
      { ratedHold: true },
    );
  const setsAdvice: 0 | 1 = !strength && !hard && consecutiveTop >= 2 ? 1 : 0;
  const setsLine =
    setsAdvice === 1 ? ['Two sessions at the top of the range: an extra set is on the table.'] : [];

  if (weight === null) {
    return result(
      last.topAll ? 'reps' : 'maintain',
      null,
      last.topAll
        ? 'Bodyweight at the top of the range: add reps or load the movement.'
        : 'Bodyweight inside the range: keep building reps.',
      { setsAdvice, evidence: setsLine },
    );
  }

  if (strength) {
    if (clean(last)) {
      if (due(consecutiveClean, policy.cleanSessionsToProgress, clean)) {
        return result(
          'weight',
          stepUp(weight, step),
          consecutiveClean < policy.cleanSessionsToProgress
            ? `You rated that session too easy, and this lift had reps to spare: add ${step} ${units}.`
            : policy.cleanSessionsToProgress > 1
              ? `${consecutiveClean} clean sessions in a row, ${last.topSet ? 'the top set' : 'every set'} past the floor with reps in reserve: add ${step} ${units}.`
              : `${last.topSet ? 'The top set' : 'Every set'} cleared the floor with reps in reserve: add ${step} ${units}.`,
          { setsAdvice, evidence: setsLine },
        );
      }
      if (consecutiveClean >= policy.cleanSessionsToProgress) return heldForRating(weight);
      return result(
        'maintain',
        weight,
        `${policyLabel(policy)} policy: load moves after ${policy.cleanSessionsToProgress} clean sessions in a row; ${consecutiveClean} banked, hold the load once more.`,
        { setsAdvice, evidence: setsLine },
      );
    }
    return result(
      'maintain',
      weight,
      last.floorAll
        ? policy.reserveTolerance === 0
          ? 'Hit the reps but under the prescribed reserve: hold the load and bank a cleaner session.'
          : 'Hit the reps with little in reserve: hold the load and bank a cleaner session.'
        : `Hold the load until ${last.topSet ? 'the top set clears' : 'every set clears'} the floor.`,
    );
  }

  const top = (point: PerformancePoint) => point.topAll;
  if (last.topAll) {
    if (due(consecutiveTop, policy.topSessionsToProgress, top)) {
      return result(
        'weight',
        stepUp(weight, step),
        consecutiveTop < policy.topSessionsToProgress
          ? `You rated that session too easy, and every set reached the top of the range with reps to spare: add ${step} ${units} and work back up the range.`
          : policy.topSessionsToProgress > 1
            ? `Top of the range on every set ${consecutiveTop} sessions running: add ${step} ${units} and work back up the range.`
            : `Top of the range on every set: add ${step} ${units} and work back up the range.`,
        { setsAdvice, evidence: setsLine },
      );
    }
    if (consecutiveTop >= policy.topSessionsToProgress) return heldForRating(weight);
    return result(
      'reps',
      weight,
      `${policyLabel(policy)} policy: load moves after ${policy.topSessionsToProgress} sessions at the top of the range; ${consecutiveTop} so far, so one more rep per set first.`,
      { setsAdvice, evidence: setsLine },
    );
  }
  // Counted as there, it goes up as a lift that got there does: at once, or, where the policy asks for
  // a second session, with a rep or more to spare.
  if (light && last.floorAll && reachesTop(last) && (easy || policy.topSessionsToProgress === 1)) {
    return result(
      'weight',
      stepUp(weight, step),
      `You rated that session too easy, and every set had the reps to spare to reach the top of the range: add ${step} ${units} and work back up the range.`,
    );
  }
  if (last.floorAll) {
    return result('reps', weight, 'Inside the range: same load, one more rep per set.', {
      setsAdvice,
      evidence: setsLine,
    });
  }
  return result('maintain', weight, 'Hold the load until every set clears the floor.');
}

/** Ramp-set loads for a working weight: one ramp at 60%, two at 50% and 75%. */
export function rampWeights(
  working: number | null,
  count: number,
  step: number,
  /** The empty bar for bar lifts: no ramp goes under it. */
  floor: number | null = null,
): (number | null)[] {
  if (working === null || count <= 0) return Array.from({ length: Math.max(0, count) }, () => null);
  // Past three (ramps added by hand), evenly from 40% to 80%: every ramp gets a weight.
  const fractions =
    count === 1
      ? [0.6]
      : count === 2
        ? [0.5, 0.75]
        : count === 3
          ? [0.4, 0.6, 0.8]
          : Array.from({ length: count }, (_, index) => 0.4 + (0.4 * index) / (count - 1));
  const start = floor ?? step;
  // A ramp never sits at the working weight: at least a step under it, never under the bar,
  // and each one heavier than the last.
  const top = Math.max(start, working - step);
  const weights = fractions
    .slice(0, count)
    .map((fraction) => roundToStep(working * fraction, step));
  const last = count - 1;
  weights[last] = Math.min(top, weights[last] as number);
  for (let index = last - 1; index >= 0; index -= 1) {
    weights[index] = Math.min(weights[index] as number, (weights[index + 1] as number) - step);
  }
  weights[0] = Math.max(start, weights[0] as number);
  for (let index = 1; index <= last; index += 1) {
    weights[index] = Math.min(
      top,
      Math.max(weights[index] as number, (weights[index - 1] as number) + step),
    );
  }
  return weights;
}

/**
 * Writes the target loads and reps into a set list: working sets get the next
 * target, ramp sets get calculated loads, and a drop set about 80% of the
 * working load. Sets the user set by hand are left alone.
 */
export function applyProgression(
  sets: SetPrescription[],
  target: NextTarget,
  step: number,
  manual: { weight?: boolean; reps?: boolean } = {},
  /** The empty bar for bar lifts: no ramp, drop, or working load goes under it. */
  floor: number | null = null,
  /** What the place can load: every weight written lands on something that exists there. */
  loading: Loading | null = null,
): SetPrescription[] {
  const warmups = sets.filter((set) => set.kind === 'warmup');
  const ramps = rampWeights(target.weight, warmups.length, step, floor);
  const clamp = (weight: number | null) => {
    if (weight === null) return weight;
    const floored = floor === null ? weight : Math.max(weight, floor);
    return loading ? fitWeight(floored, loading, floor) : floored;
  };
  let rampIndex = 0;
  return sets.map((set) => {
    if (set.kind === 'warmup') {
      const weight = clamp(ramps[rampIndex] ?? null);
      rampIndex += 1;
      return { ...set, targetWeight: manual.weight ? set.targetWeight : weight };
    }
    if (set.kind === 'drop') {
      return {
        ...set,
        targetWeight:
          manual.weight || target.weight === null
            ? set.targetWeight
            : clamp(roundToStep(target.weight * 0.8, step)),
      };
    }
    const next: SetPrescription = {
      ...set,
      targetWeight: manual.weight ? set.targetWeight : clamp(target.weight),
      targetReps: manual.reps ? set.targetReps : [target.reps[0], target.reps[1]],
      targetRir: manual.reps ? set.targetRir : target.rir,
    };
    // A set pushed by the weights here remembers what it stands in for; one set by hand does not.
    if (target.asked && !manual.weight && !manual.reps) {
      next.asked = {
        weight: target.asked.weight,
        reps: [target.asked.reps[0], target.asked.reps[1]],
      };
    } else {
      delete next.asked;
    }
    return next;
  });
}

export function summarizeProgression(target: NextTarget): EntryProgression {
  return {
    mode: target.mode,
    evidence: target.evidence,
    sessions: target.sessions,
    viaFamily: target.viaFamily,
    confidence: target.confidence,
    setsAdvice: target.setsAdvice,
    capped: target.capped,
    ...(target.rack ? { rack: target.rack } : {}),
    ...(target.short ? { short: target.short } : {}),
    ...(typeof target.from === 'number' ? { from: target.from } : {}),
    ...(target.nudged ? { nudged: target.nudged } : {}),
    ...(target.missed ? { missed: true } : {}),
    ...(target.fromMax ? { fromMax: true } : {}),
    ...(target.otherRange ? { otherRange: true } : {}),
  };
}

const EXTRA_WORDS = ['', 'one extra rep', 'two extra reps', 'three extra reps'] as const;

/**
 * A load this far under the one asked for is well short (Maintenance 23): a muscle-building set
 * then runs to its reps in reserve rather than stopping three reps on (docs/research/lighter-loads.md).
 */
export const WELL_SHORT = 0.9;
/** The most reps a set run to its reserve is asked for (shared with a recent set's estimate). */
export { EFFORT_REPS_CEILING };

/** Whether a muscle-building set at this load runs to its reserve (see `WELL_SHORT`). */
function toReserve(asked: number, loaded: number, reserve: number | null): boolean {
  return reserve !== null && loaded < asked * WELL_SHORT;
}

/**
 * Reps that keep the effort the same at a lighter load: the estimated max stays where it was
 * (Epley). One to three more, and never past twenty; a muscle-building set well short of its
 * load takes as many as the effort needs, up to thirty.
 */
export function extraRepsFor(
  asked: number,
  loaded: number,
  reps: readonly [number, number],
  reserve: number | null = null,
): number {
  const middle = (reps[0] + reps[1]) / 2;
  const matched = 30 * (asked / loaded) * (1 + middle / 30) - 30;
  const effort = toReserve(asked, loaded, reserve);
  return Math.min(
    effort ? Number.POSITIVE_INFINITY : 3,
    Math.max(1, Math.round(matched - middle)),
    Math.max(0, (effort ? EFFORT_REPS_CEILING : 20) - reps[1]),
  );
}

/** Whether reaching the reserve would take a set past the most it is asked for (thirty reps). */
function pastCeiling(
  asked: number,
  loaded: number,
  reps: readonly [number, number],
  reserve: number | null,
): boolean {
  if (!toReserve(asked, loaded, reserve)) return false;
  const middle = (reps[0] + reps[1]) / 2;
  const matched = 30 * (asked / loaded) * (1 + middle / 30) - 30;
  return Math.round(matched - middle) > Math.max(0, EFFORT_REPS_CEILING - reps[1]);
}

/**
 * The words for extra reps that run a set to its reserve: "about 8 more reps, to 2 in reserve".
 * Stopped at thirty reps, the set ends short of its reserve, so the line promises none.
 */
function reserveWords(extra: number, reserve: number, ceiling: boolean): string {
  if (extra === 0) return 'the reps are already at the top';
  const more = `about ${extra} more ${extra === 1 ? 'rep' : 'reps'}`;
  if (ceiling) return `${more}, up to ${EFFORT_REPS_CEILING}`;
  const to = reserve === 0 ? 'to the last clean rep' : `to ${reserve} in reserve`;
  return `${more}, ${to}`;
}

/**
 * A set the weights at the place pushed to its planned effort (Maintenance 23): well short of the
 * load asked, on any role since Maintenance 25. Its reps bring the effort, so it takes neither the
 * slower tempo of the heaviest weight nor a drop set. Reps the lifter set by hand (`own`) are not
 * such a push.
 */
export function pushedToEffort(
  set: Pick<SetPrescription, 'kind'> & Partial<Pick<SetPrescription, 'asked' | 'targetWeight'>>,
  own = false,
): boolean {
  return (
    !own &&
    set.kind === 'working' &&
    set.asked !== undefined &&
    typeof set.targetWeight === 'number' &&
    set.targetWeight < set.asked.weight * WELL_SHORT
  );
}

/** An entry whose working sets the weights at the place pushed to their effort. */
export function entryPushedToEffort(entry: {
  role: TrainingRole;
  sets: readonly SetPrescription[];
  manual?: { reps?: boolean };
}): boolean {
  const own = entry.manual?.reps === true;
  return entry.sets.some((set) => pushedToEffort(set, own));
}

function plateNames(plates: readonly number[]): string {
  const names = [...plates].sort((a, b) => a - b).map((plate) => `${plate}s`);
  return names.length <= 1
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
}

/**
 * Where the weights here cannot make a load: the one they make under it, the reps that keep
 * the effort, and the line that says so by the target. A plate missing today is named, since
 * that is why. Null when they make it, or when nothing here is that light.
 */
export function rackFit(
  asked: number,
  reps: readonly [number, number],
  loading: Loading,
  units: string,
  /** A hold's seconds stay as they are: only the load comes down. */
  hold = false,
  /** A muscle-building set's reps in reserve: well short, it runs to them. Null: a strength set. */
  reserve: number | null = null,
): (RackNote & { missing: boolean }) | null {
  const available = loading.available;
  if (available === null || available.length === 0) return null;
  const loaded = snapDown(asked, available);
  if (loaded >= asked - 1e-6) return null;
  const extra = hold ? 0 : extraRepsFor(asked, loaded, reps, reserve);
  const what = hold
    ? ''
    : reserve !== null && toReserve(asked, loaded, reserve)
      ? reserveWords(extra, reserve, pastCeiling(asked, loaded, reps, reserve))
      : extra === 0
        ? 'the reps are already at the top'
        : EXTRA_WORDS[extra];
  const missingToday = loading.missingToday ?? [];
  const usually = (loading.usual ?? []).some((weight) => Math.abs(weight - asked) < 1e-6);
  if (missingToday.length > 0 && usually && loading.perSide !== null) {
    // Name the plates whose return alone would make it; failing that, all of today's missing.
    const side = (asked - (available[0] as number)) / 2;
    const alone = missingToday.filter(
      (plate) => platesFor(side, [...(loading.perSide ?? []), plate]) !== null,
    );
    return {
      asked,
      loaded,
      extra,
      missing: true,
      line: `No ${plateNames(alone.length > 0 ? alone : missingToday)} today: ${loaded} instead of ${asked}${what ? `, ${what}` : ''}.`,
    };
  }
  const things = loading.perSide !== null ? 'plates' : 'weights';
  return {
    asked,
    loaded,
    extra,
    missing: false,
    line: `The ${things} here make ${loaded}, not ${asked} ${units}${what ? `: ${what}` : ''}.`,
  };
}

/** How the line on a target held at the heaviest weight here begins. */
export const HELD_AT_CAP = 'Held at the heaviest weight here';

/**
 * Holds a target at the heaviest weight the place has and pushes the reps
 * instead, saying so. The next levers, a harder variation and an extra set,
 * are the coach's to offer, never applied here.
 */
export function capTarget(
  target: NextTarget,
  loading: Loading | null,
  units: string,
  /**
   * The entry's role. A set well short of its load runs to its reserve, a strength set too since
   * Maintenance 25: at a load that light only the effort trains it (docs/research/lighter-loads.md).
   */
  role?: TrainingRole,
): NextTarget {
  const reserve = role === undefined || target.hold ? null : target.rir;
  return settleHold(fitToPlace(target, loading, units, reserve), units);
}

/**
 * A hold at the top of its range starts again from the bottom only for a heavier load. When the
 * weights here cannot go heavier than the load it was held at, it stays at the full seconds.
 */
function settleHold(target: NextTarget, units: string): NextTarget {
  const from = target.from ?? null;
  if (!target.hold || target.mode !== 'weight' || target.weight === null || from === null) {
    return target;
  }
  if (target.weight > from + 1e-6) return target;
  const top = target.reps[1];
  return {
    ...target,
    mode: 'maintain',
    reps: [top, top],
    evidence: [
      `The full ${top} s on every set, and no heavier weight here than ${from} ${units}: ${top} s again.`,
      ...target.evidence.slice(1),
    ],
  };
}

/**
 * An estimate rounded down onto the heaviest weight a place has, that asked for more than it
 * (Maintenance 25). Rounded to a 5 lb step, an estimate asking 22 lb lands on 20: at 20 lb
 * dumbbells it read as met, and every estimate between 17.5 and 22.5 lb gave the same plain set.
 * `exact` counts only while the target still stands at its rounding.
 */
function roundedOntoCap(target: NextTarget, cap: number): boolean {
  const { weight, exact, increment } = target;
  if (weight === null || exact === undefined || target.hold) return false;
  return (
    Math.abs(weight - cap) < 1e-6 &&
    exact > cap + 1e-6 &&
    Math.abs(roundToStep(exact, increment) - weight) < 1e-6
  );
}

function fitToPlace(
  target: NextTarget,
  loading: Loading | null,
  units: string,
  reserve: number | null = null,
): NextTarget {
  if (!loading || target.weight === null) return target;
  const [low, high] = target.reps;
  // What the sets stand in for when the weights here make less (a hold's seconds never move).
  const asked = target.hold
    ? {}
    : { asked: { weight: target.weight, reps: [low, high] as [number, number] } };
  // A hold's seconds are its own target; the load alone answers to the weights here. At the
  // heaviest weight here, a muscle-building set well short of its load runs to its reserve.
  const capShort =
    loading.cap !== null &&
    target.weight > loading.cap + 1e-6 &&
    toReserve(target.weight, loading.cap, reserve);
  const shift = target.hold
    ? 0
    : capShort && loading.cap !== null
      ? extraRepsFor(target.weight, loading.cap, target.reps, reserve)
      : Math.min(2, Math.max(0, 20 - high));
  const holdAndPushReps = (weight: number, line: string, capped?: { at: number }): NextTarget => ({
    ...target,
    ...(capped ? { capped } : {}),
    weight,
    reps: [low + shift, high + shift],
    evidence: [...target.evidence, line],
  });
  if (loading.cap !== null && target.weight > loading.cap + 1e-6) {
    return {
      ...holdAndPushReps(
        loading.cap,
        target.hold
          ? `${HELD_AT_CAP} (${loading.cap} ${units}).`
          : capShort && reserve !== null
            ? `${HELD_AT_CAP} (${loading.cap} ${units}): ${reserveWords(
                shift,
                reserve,
                pastCeiling(target.weight, loading.cap, target.reps, reserve),
              )}.`
            : `${HELD_AT_CAP} (${loading.cap} ${units}): the reps go up instead${
                shift === 0 ? ', and they are already at the top' : ''
              }.`,
        { at: loading.cap },
      ),
      ...asked,
    };
  }
  // The estimate asked for more than the heaviest weight, and rounding hid it: held there, the
  // reps go up a little, as for any target over it by a step or less (Maintenance 25). The sets
  // stand in for nothing heavier: they read as they show.
  if (loading.cap !== null && roundedOntoCap(target, loading.cap)) {
    return holdAndPushReps(
      loading.cap,
      `${HELD_AT_CAP} (${loading.cap} ${units}): the reps go up instead${
        shift === 0 ? ', and they are already at the top' : ''
      }.`,
      { at: loading.cap },
    );
  }
  const fit = rackFit(target.weight, target.reps, loading, units, target.hold === true, reserve);
  if (!fit) return target;
  const { missing, ...note } = fit;
  // A step the place cannot make: snapped onto the weights here, the target would land on or
  // under the weight it moved from. The load holds there and the reps go up until the next
  // real weight is earned, rather than the increase being rounded away in silence. A plate
  // missing today says so instead: that is the reason, not the step.
  const from = target.from ?? null;
  const next = loading.available?.find((weight) => from !== null && weight > from + 1e-6);
  if (
    !missing &&
    from !== null &&
    target.weight > from + 1e-6 &&
    Math.abs(fit.loaded - from) < 1e-6
  ) {
    // A hold has no reps to earn the step with: it takes the next real weight, from the bottom.
    if (next !== undefined && target.hold) {
      return {
        ...target,
        weight: next,
        evidence: [
          ...target.evidence,
          `The next weight here after ${from} ${units} is ${next}: ${next} ${units}, from ${low} s.`,
        ],
      };
    }
    if (next !== undefined) {
      const line = `The next weight here after ${from} ${units} is ${next}: the reps go up first, and the load follows once they are earned.`;
      return {
        ...holdAndPushReps(fit.loaded, line),
        rack: { asked: target.weight, loaded: fit.loaded, extra: shift, line },
      };
    }
  }
  // Otherwise the load comes down to what the weights here make, and the reps keep the effort.
  return {
    ...target,
    weight: fit.loaded,
    reps: [low + fit.extra, high + fit.extra],
    evidence: [...target.evidence, fit.line],
    rack: note,
    ...asked,
  };
}
