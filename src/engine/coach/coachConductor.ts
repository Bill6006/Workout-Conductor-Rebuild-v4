import { getExercise, requireExercise } from '../../catalog/exercises/catalog';
import { isHold, type CatalogExercise, type Joint } from '../../catalog/exercises/exerciseSchema';
import { MUSCLE_IDS, muscleName, muscleVerb, type MuscleId } from '../../catalog/muscles/muscles';
import { UNFINISHED_STALE_HOURS } from '../../core/alerts/cues';
import { localDayKey, localWeekKey } from '../../core/time/localDate';
import type { LocationProfile } from '../../core/validation/location';
import {
  WEEKDAYS,
  type ProgramStyle,
  type UserProfile,
  type Weekday,
} from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { remainingMinutes } from '../duration/duration';
import { blockSequence } from '../workout/sequence';
import { fitWeight, loadingFor, type SessionLoading } from '../loading/loading';
import { weightStep } from '../plateMath/plateMath';
import type {
  CompletedSet,
  CompletedWork,
  RecalibrationTrigger,
  SessionConstraints,
} from '../recalibration/types';
import type { LastingSwap } from '../planning/lastingSwaps';
import { plannedWorkouts, tooSoonAhead, type PlannedSession } from '../planning/weeklyPlan';
import { createFocus } from '../planning/focus';
import { splitOrder } from '../planning/splitOrder';
import { activePush } from '../planning/pushLift';
import type { LearnedResets } from '../learned/resets';
import { dayList, scheduleFit } from '../planning/scheduleFit';
import { changedRecently, goneFlat, isAccessory, varietyFor } from '../strategy/variety';
import {
  PUSH_PACE,
  READING_RULE,
  paceReadings,
  pushPace,
  shortTwiceRunning,
  targetIn,
} from '../planning/pushPace';
import { REST_TODAY, illnessOf, readCheckIn } from '../readiness/checkIn';
import { readLoggedReserve, type ReserveEstimate } from '../progression/reserveCheck';
import {
  FIRST_SET,
  againstRested,
  hoursSince,
  readFirstSet,
  recoveryWindows,
  tooSoonToday,
  checkInOfDay,
  dayRecovery,
} from '../recovery/recovery';
import { RULES } from '../rules/ruleTable';
import { goalsTimeChanged, goalsTimeReading } from '../planning/goalsTime';
import { timePattern } from '../planning/timeAnswers';
import type { TimeOffers } from '../../core/validation/timeOffers';
import type { CoachSwitches } from '../../core/validation/coachSwitches';
import type { ScheduleMove } from '../../core/validation/scheduleMove';
import { scheduleWatch } from '../planning/scheduleWatch';
import type { FatigueSignal } from '../recovery/fatigue';
import { painPatterns } from '../recovery/painPattern';
import { lastPainReport, painSourceLine } from '../recovery/painReport';
import { stepsOfSessionLine } from '../recovery/sessionContext';
import { stepsOfHabitLine } from '../progression/overrides';
import {
  ROUTE_STEPS,
  describeRoute,
  detectStalls,
  emptyRoutes,
  openedRoute,
  shortOfSets,
  stepAfter,
  stepNumber,
  waitedOut,
  wentPast,
  type CoachRoute,
  type CoachRoutes,
  type StallDiagnosis,
} from '../strategy/plateau';
import type { StrategyInsight } from '../strategy/strategy';
import { coachingPolicy, type CoachingPolicy } from './experience';
import { adviseStyle, allowsFailure, resolveStyle, undulatingCase } from '../planning/styleAdvice';
import { leadEvidence, styleInfo } from '../planning/styles';
import { inLastDays } from '../volume/lastDays';
import {
  computeExposure,
  computeMusclePriorities,
  computeWeeklyVolume,
} from '../volume/weeklyVolume';
import { checkExerciseFit, isBlocked } from '../conflicts/conflictEngine';
import { entryAlternatives, harderAlternatives } from '../alternatives/entryAlternatives';
import type { AlternativeResult } from '../alternatives/rankAlternatives';
import { preferredIdsOf } from '../conflicts/context';
import { barWeightFor, startRatio } from '../progression/startingLoad';
import {
  EFFORT_REPS_CEILING,
  WELL_SHORT,
  entryPushedToEffort,
  microDeload,
  stepUp,
} from '../progression/progression';
import {
  coachSetWaits,
  isShorterToday,
  setsSettled,
  withCoachSet,
  type CoachSetRequest,
  MAX_WORKING_SETS,
  catchUpRefusal,
  keepsShortOfFailure,
} from '../recalibration/recalibrate';
import {
  accessoryPicker,
  builtCatchUp,
  pickAccessoryFor,
  restingInPlan,
  sessionConflictContext,
  splitFor,
  swappedOutIds,
  musclesInWords,
} from '../workoutGenerator/generate';
import { ADDS_TO_BODYWEIGHT, LOADED_VERSIONS } from '../workoutGenerator/loadedVersions';
import {
  allEntries,
  isStopped,
  workingSets,
  type DurationChoice,
  type EntryProgression,
  type GeneratedWorkout,
  type WorkoutEntry,
} from '../workout/types';

/**
 * The Coach Conductor: one adaptive coach surface fed by every smart system.
 * Each system contributes signals; conflicts resolve by fixed priority
 * (safety/form > save/storage > recovery/fatigue > plateau > progression >
 * exercise fit > weekly coverage > rest > tips). The winner becomes the one
 * gold card with at most one action and concise Why evidence. Nothing is ever
 * applied automatically; every action is a tap the user makes.
 */

export type CoachDomain =
  'safety' | 'save' | 'recovery' | 'plateau' | 'progression' | 'fit' | 'coverage' | 'rest' | 'tips';

export const DOMAIN_PRIORITY: readonly CoachDomain[] = [
  'safety',
  'save',
  'recovery',
  'plateau',
  'progression',
  'fit',
  'coverage',
  'rest',
  'tips',
];

/** Ties an action to the coach route step it carries out, so the store can record it. */
export interface RouteRef {
  exerciseId: string;
  step: number;
  baselineE1rm: number;
  /** The route takes its set more first (`CoachRoute.volumeFirst`): one opened by the tap does too. */
  volumeFirst?: true;
  /** The range a new rep range shifts the lift to, for as long as the step is tried (`trialsOf`). */
  reps?: [number, number];
}

type CoachActionBase =
  | { kind: 'recalibrate'; trigger: RecalibrationTrigger; label: string; major?: boolean }
  | { kind: 'rest'; deltaSeconds: number; label: string }
  | { kind: 'readiness'; label: string }
  | { kind: 'alternatives'; entryId: string; label: string }
  | { kind: 'backup'; label: string }
  /** The next session leads with this muscle (a coach focus). */
  | { kind: 'focus'; muscle: MuscleId; label: string }
  /** Opens the end-of-workout sheet, where the day is saved as it stands. */
  | { kind: 'finish'; label: string }
  /** Sets the programming style; the plan is rebuilt under it. */
  | { kind: 'style'; style: ProgramStyle; label: string }
  /**
   * Ends the lift to push (Maintenance 27, item 44): its extra session goes, and the lift keeps its
   * own place in the plan.
   */
  | { kind: 'end-push'; label: string }
  /**
   * Uses another exercise in place of the entry's, today and for the next four weeks: a lasting
   * swap (Maintenance 22), offered by a pain pattern (Maintenance 27, item 45).
   */
  | { kind: 'lasting-swap'; entryId: string; exerciseId: string; label: string }
  /**
   * Moves the schedule to the week the lifter trains (Maintenance 27, item 46): its sessions a week
   * and its days; the split follows the new number.
   */
  | {
      kind: 'schedule';
      weeklyFrequency: number;
      availableDays: Weekday[];
      label: string;
      /** The schedule watch's way back (Maintenance 36): the change it makes is never watched. */
      back?: true;
    }
  /**
   * Opens Settings at the schedule, where the lifter sets their days and their Default length
   * (Maintenance 34, the honest goals-versus-time card): nothing changes until they change it.
   */
  | { kind: 'settings'; section: 'schedule'; label: string };

export type CoachAction = CoachActionBase & { route?: RouteRef };

export interface CoachSignal {
  domain: CoachDomain;
  headline: string;
  why: string[];
  action: CoachAction | null;
  confidence: 'low' | 'medium' | 'high';
  severity: number;
  source: string;
  /** Restates a target the lifter can read from the card; hidden past beginner level. */
  obvious?: boolean;
  /** The lift the signal is about, when it is about one; declines are remembered per lift. */
  exerciseId?: string;
  /**
   * What a safety card is about (a joint, or last session's pain). Not now sets that aside
   * for the rest of the workout; the same worry about another exercise stays quiet with it,
   * and a new one still shows.
   */
  concern?: string;
  /**
   * The one occasion an offer is about, when the same offer can rightly come again for a new one
   * (Maintenance 25): the longer rest names the rest after one logged set. Taking it puts away
   * that occasion only.
   */
  occasion?: string;
  /**
   * Not now keeps the card away until what it is about changes (Maintenance 27, item 45): its
   * source names the newest report it reads, so a new report brings it back, and nothing else does.
   */
  untilNew?: boolean;
  /** A line under the card that is always shown, never cut with the Why lines. */
  footnote?: string;
  /**
   * The honest goals-versus-time card's reading (Maintenance 34): Not now keeps it, and the card
   * comes back only when the reading changes materially (`goalsTimeChanged`).
   */
  goalsTime?: { muscles: MuscleId[]; minutes: number };
}

/** Declined offers, kept in the meta store: key `source|exerciseId` (or `*`). */
export interface CoachDeclines {
  id: 'coach-declines';
  declines: Record<string, { count: number; lastAt: string }>;
}

export const COACH_DECLINES_ID = 'coach-declines';
/** A declined offer stays away this long; twice declined, it stays away until the count is cleared. */
export const DECLINE_SUPPRESS_DAYS = 7;

export function emptyDeclines(): CoachDeclines {
  return { id: COACH_DECLINES_ID, declines: {} };
}

export function declineKey(signal: Pick<CoachSignal, 'source' | 'exerciseId'>): string {
  return `${signal.source}|${signal.exerciseId ?? '*'}`;
}

/**
 * Two records of declined offers as one (the re-check of item 47): every offer either holds, the
 * higher count and the later time where both hold one.
 */
export function mergeDeclines(saved: CoachDeclines, shown: CoachDeclines): CoachDeclines {
  const declines = { ...saved.declines };
  for (const [key, entry] of Object.entries(shown.declines)) {
    const other = declines[key];
    declines[key] = other
      ? {
          ...other,
          ...entry,
          count: Math.max(other.count, entry.count),
          lastAt:
            Date.parse(other.lastAt) >= Date.parse(entry.lastAt) ? other.lastAt : entry.lastAt,
        }
      : entry;
  }
  return { ...saved, ...shown, declines };
}

export function recordDecline(
  declines: CoachDeclines,
  signal: Pick<CoachSignal, 'source' | 'exerciseId'>,
  now: string,
): CoachDeclines {
  const key = declineKey(signal);
  const current = declines.declines[key];
  return {
    ...declines,
    declines: { ...declines.declines, [key]: { count: (current?.count ?? 0) + 1, lastAt: now } },
  };
}

/**
 * A safety card's Not now lasts for this workout only: safety is never declined for days, but
 * a warning the lifter has read and set aside must not sit on the screen for the rest of it.
 * A card with nothing to tap is a note, not an offer, and is set aside the same way
 * (Maintenance 21): it is never remembered for days, so a must-know comes back next workout.
 */
export function setAsideKey(
  signal: Pick<CoachSignal, 'source' | 'concern'> & Partial<Pick<CoachSignal, 'exerciseId'>>,
): string {
  return `set aside|${signal.source}|${signal.concern ?? signal.exerciseId ?? '*'}`;
}

/** Whether Not now puts this card away for the workout rather than declining it for days. */
export function setAsideForWorkout(
  signal: Partial<Pick<CoachSignal, 'domain' | 'action' | 'untilNew'>>,
): boolean {
  return (signal.domain === 'safety' && !signal.untilNew) || signal.action === null;
}

export function isSetAside(accepted: readonly string[] | undefined, signal: CoachSignal): boolean {
  return (
    setAsideForWorkout(signal) && accepted !== undefined && accepted.includes(setAsideKey(signal))
  );
}

/**
 * What identifies an offer once it has been taken: where it came from, and what it said, and the
 * occasion when it names one (Maintenance 25).
 */
export function acceptKey(
  signal: Pick<CoachSignal, 'source' | 'exerciseId' | 'headline'> &
    Partial<Pick<CoachSignal, 'occasion'>>,
): string {
  const key = `${declineKey(signal)}|${signal.headline}`;
  return signal.occasion ? `${key}|${signal.occasion}` : key;
}

/**
 * An offer the lifter already took this session. The evidence behind many
 * offers is the last weeks of history, which a tap does not change, so without
 * this the same button comes straight back and a second tap stacks the change.
 */
export function isAccepted(accepted: readonly string[] | undefined, signal: CoachSignal): boolean {
  return accepted !== undefined && accepted.includes(acceptKey(signal));
}

/** A signal the lifter already took or put away: it will not show, so it holds no place. */
function putAway(input: CoachInput, signal: CoachSignal): boolean {
  return (
    isDeclined(input.declines, signal, input.now) ||
    isAccepted(input.accepted, signal) ||
    isSetAside(input.accepted, signal)
  );
}

export function isDeclined(
  declines: CoachDeclines | undefined,
  signal: CoachSignal,
  now: string,
): boolean {
  if (!declines) return false;
  const entry = declines.declines[declineKey(signal)];
  // Put away until what it is about changes: its source names that, so any decline of it holds.
  if (signal.untilNew) return entry !== undefined;
  if (signal.domain === 'safety') return false;
  if (!entry) return false;
  if (entry.count >= 2) return true;
  return Date.parse(now) - Date.parse(entry.lastAt) < DECLINE_SUPPRESS_DAYS * DAY_MS;
}

export interface CoachCard {
  signal: CoachSignal;
  considered: number;
  domains: CoachDomain[];
  policy: CoachingPolicy;
}

export interface CoachInput {
  workout: GeneratedWorkout;
  status: 'preview' | 'active' | 'paused' | 'completed';
  /** When the session was made: its check-in is that day's (`dayRecovery`); absent, today's. */
  madeAt?: string | null;
  duration: DurationChoice;
  completed: CompletedWork;
  constraints: SessionConstraints;
  profile: UserProfile;
  history: readonly WorkoutRecord[];
  now: string;
  /**
   * An instant of the day the workout is of (`workoutDay`), which the week is read by: one under way
   * past midnight reads the week it was begun in. Absent, now's.
   */
  day?: string;
  fatigue: FatigueSignal;
  strategy: readonly StrategyInsight[];
  lastExportAt: string | null;
  /** The cloud copy is on and holds everything logged, so a backup reminder would be noise. */
  cloudCurrent?: boolean;
  /** The new cards the lifter has seen (Maintenance 33): the card limits read it. */
  shown?: CoachShown;
  /**
   * What "Longer would help" learned, and the honest card put away (Maintenance 34): the card reads
   * the pattern of the answers, and its reading put away.
   */
  timeOffers?: TimeOffers;
  /** The kinds of card the lifter turned off in Settings (Maintenance 34); each absent is on. */
  switches?: Partial<Pick<CoachSwitches, 'tooSoon' | 'goalsTime' | 'scheduleWatch'>>;
  /** The last change of the schedule, for the schedule watch (Maintenance 36); absent, none. */
  scheduleMove?: ScheduleMove | null;
  /** Offers already taken this session (see `acceptKey`): they are not made twice. */
  accepted?: readonly string[];
  /** The rest now: when it ends, or what is left of it while paused (Maintenance 25). */
  rest?: RestNow | null;
  /** The workout clock, so the room left today is what the clock has not already used. */
  elapsedSeconds?: number;
  workoutCount: number;
  /** Defaults derive from the profile and history; tests and the store pass them in. */
  policy?: CoachingPolicy;
  stalls?: StallDiagnosis[];
  routes?: CoachRoutes;
  declines?: CoachDeclines;
  /** The place today trains at, so the coverage action can pick an exercise that fits. */
  location?: LocationProfile;
  /** Plates missing today, so a load offer names only a weight the place makes (Maintenance 24). */
  loading?: SessionLoading;
  /** The sessions the generator would produce this week; coverage stays quiet when one reaches the muscle. */
  upcoming?: readonly PlannedSession[];
  /** The current coach focus, so it is never offered twice. */
  focus?: MuscleId | null;
  /** The lifter's lasting swaps: an exercise swapped out is never offered. */
  swaps?: readonly LastingSwap[];
  /** What the lifter reset of what the app learned (Maintenance 27, item 47). */
  resets?: LearnedResets | null;
  /**
   * The reserve-check estimate the history is read through (item 43): today's sets are read through
   * it too (the second review of Maintenance 33). Absent: today's sets as logged.
   */
  reserveEstimate?: Pick<ReserveEstimate, 'correction' | 'band'> | null;
}

const DAY_MS = 86_400_000;

function doneKeys(completed: CompletedWork): Set<string> {
  return new Set(completed.sets.map((set) => `${set.entryId}:${set.setIndex}`));
}

/** Entries with work still to do. A stopped one has none: its sets went to its stand-in. */
function remainingEntries(input: CoachInput): WorkoutEntry[] {
  const keys = doneKeys(input.completed);
  return allEntries(input.workout.blocks).filter(
    (entry) =>
      !isStopped(entry) &&
      entry.sets.some((set) => set.kind === 'working' && !keys.has(`${entry.id}:${set.index}`)),
  );
}

/** Today's entry for a lift an offer is about; a stopped one takes no change (Maintenance 22). */
function liveEntryFor(input: CoachInput, exerciseId: string): WorkoutEntry | undefined {
  return allEntries(input.workout.blocks).find(
    (candidate) => candidate.exerciseId === exerciseId && !isStopped(candidate),
  );
}

function started(input: CoachInput, entry: WorkoutEntry): boolean {
  return input.completed.sets.some((set) => set.entryId === entry.id && !set.skipped);
}

/** A deload week covers today (Maintenance 24): see pushesForMore. */
function inDeloadWeek(input: CoachInput): boolean {
  return input.constraints.deload !== null;
}

/**
 * A deload week is the week's change (Maintenance 24): its lighter loads and extra rep in reserve
 * answer a lift that stalled and a muscle behind its week. Meanwhile the coach says nothing that
 * pushes for more: no plateau or weekly-coverage card, nothing at the heaviest weight here, and no
 * offer of an extra set, a new rep range or a drop set. A longer rest still speaks.
 */
function pushesForMore(signal: CoachSignal): boolean {
  const trigger = signal.action?.kind === 'recalibrate' ? signal.action.trigger : null;
  // A longer rest pushes for nothing.
  if (trigger?.type === 'rest-adjust') return false;
  // Moving the schedule to the real week pushes for nothing (Maintenance 27, item 46).
  if (signal.source === SCHEDULE_SOURCE) return false;
  if (signal.domain === 'plateau' || signal.domain === 'coverage' || signal.source === 'capped') {
    return true;
  }
  return (
    (trigger?.type === 'sets' && trigger.workingDelta > 0) ||
    trigger?.type === 'rep-range' ||
    (trigger?.type === 'drop-set' && trigger.on)
  );
}

/**
 * A load step at the place (Maintenance 24): the weight it lands on, the step it was fitted from
 * and the weight that step goes from, and whether today's target has it already: the plan took it
 * itself (its own step, one for the session, a deload, a return after a break).
 */
interface PlaceStep {
  weight: number;
  step: number;
  base: number;
  taken: boolean;
}

/** Modes whose target is lighter by the plan's own rule. */
const LIGHTER_MODES: ReadonlySet<EntryProgression['mode']> = new Set([
  'return',
  'estimate',
  'deload',
  'regress',
]);

/**
 * The steps the session or the lifter's habit moved a target (Maintenance 24). A plan saved before
 * targets recorded them, one kept from the day this update lands, is read by its own lines.
 */
function nudgedOf(progression: EntryProgression): number {
  return (
    progression.nudged ??
    progression.evidence.reduce(
      (total, line) => total + stepsOfSessionLine(line) + stepsOfHabitLine(line),
      0,
    )
  );
}

/**
 * A lighter day (Maintenance 24): one the plan chose itself (back after a break, a new rep range,
 * a deload or a reset, or a step down for the work before the lift today or the lifter's own
 * habit), or a weight set by hand under the one last lifted, the coach's own deload among them. No
 * step up is offered on it, and its own lighter load stands for a micro-deload.
 */
function lighterDay(entry: WorkoutEntry, loads: { from: number; asked: number }): boolean {
  const progression = entry.progression;
  if (!progression) return false;
  return (
    LIGHTER_MODES.has(progression.mode) ||
    nudgedOf(progression) < 0 ||
    (entry.manual?.weight === true && loads.asked < loads.from - 1e-6)
  );
}

/**
 * A lift's loads today (Maintenance 24): the weight last lifted, today's target as the plan asks
 * it, and the weight its sets show. A set the weights here push shows less than the plan asks.
 */
function loadsOf(entry: WorkoutEntry): { from: number; asked: number; shown: number } | null {
  const first = workingSets(entry).find((set) => set.kind === 'working');
  const shown = first?.targetWeight ?? null;
  if (shown === null) return null;
  const asked = first?.asked?.weight ?? shown;
  return { from: entry.progression?.from ?? asked, asked, shown };
}

/**
 * The next load step for a lift: one ordinary step up from the weight last lifted, onto a weight
 * the place makes today, missing plates counted (Maintenance 24). Taken when today's target has a
 * step up already. None on a lighter day the plan chose (back after a break, a new rep range, a
 * step down for the session), for a set the weights here push already, or where the step lands
 * back on today's target (the heaviest weight here, a gap in the dumbbells, a plate missing): the
 * plan then holds the load and raises the reps.
 */
function heavierHere(
  input: CoachInput,
  exercise: CatalogExercise,
  entry: WorkoutEntry,
): PlaceStep | null {
  const loads = loadsOf(entry);
  if (!loads) return null;
  const { from, asked, shown } = loads;
  const units = input.profile.units;
  const increment = weightStep(exercise, units);
  const step = from + increment;
  // The plan took its step: its own, or one for the session.
  if (asked >= Math.min(stepUp(from, increment), step) - 1e-6) {
    return { weight: asked, step, base: from, taken: true };
  }
  if (lighterDay(entry, loads) || asked > shown + 1e-6) return null;
  const loading = loadingFor(input.location?.loading, input.loading, exercise, units);
  const weight = fitWeight(step, loading, barWeightFor(exercise, units));
  return weight > asked + 1e-6 ? { weight, step, base: from, taken: false } : null;
}

/**
 * The plan's micro-deload for a lift, onto a weight the place makes today (Maintenance 24): a
 * tenth off and at least one step, from today's target or the weight last lifted, whichever is
 * heavier, or from the weight a set the weights here push shows. Taken when today's target is that
 * far down already (the plan's deload, a reset, a return after a break). None when nothing
 * lighter is made here.
 */
function lighterHere(
  input: CoachInput,
  exercise: CatalogExercise,
  entry: WorkoutEntry,
): PlaceStep | null {
  const loads = loadsOf(entry);
  if (!loads) return null;
  const { from, asked, shown } = loads;
  const units = input.profile.units;
  const increment = weightStep(exercise, units);
  const base = asked > shown + 1e-6 ? shown : Math.max(from, asked);
  const step = microDeload(base, increment);
  if (lighterDay(entry, loads) || asked <= microDeload(from, increment) + 1e-6) {
    return { weight: shown, step, base, taken: true };
  }
  const loading = loadingFor(input.location?.loading, input.loading, exercise, units);
  const weight = fitWeight(step, loading, barWeightFor(exercise, units));
  return weight < base - 1e-6 ? { weight, step, base, taken: false } : null;
}

function jointLabel(joint: Joint): string {
  return joint.replace('-', ' ');
}

/** Joints an offer must spare today: those reported this session, and the one named last time. */
function jointsToProtect(input: CoachInput): Joint[] {
  const report = lastPainReport(input.history);
  const joints = [...input.constraints.painJoints];
  if (report && !joints.includes(report.joint)) joints.push(report.joint);
  return joints;
}

/** Where a pain pattern's card comes from; the source names the pair and its newest report. */
export const PAIN_PATTERN_SOURCE = 'pain pattern';

const shortDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** The always-shown line under a pain pattern's card: when to see someone, not swap. */
export const PAIN_HELP_LINE =
  'Swelling, numbness or tingling, pain at night, or pain that is severe or getting worse: a health professional can check it, rather than a swap.';

/**
 * The pain pattern card's footnote, shown at every experience level (a brief card shows only two
 * reasons): what the card is not, then when to see someone.
 */
export const PAIN_PATTERN_FOOTNOTE = `A pattern in what you logged, not a diagnosis. ${PAIN_HELP_LINE}`;

/**
 * The lifts the day sets aside from every offer the coach makes: the day's avoid list and the lifts
 * the lifter swapped away today, which no change brings back by itself (the nineteenth review of
 * round M: the coverage card offered the curl swapped away; the twentieth: so did the pain pattern's
 * card).
 */
function dayExclusions(input: CoachInput): string[] {
  return [...input.constraints.avoidExerciseIds, ...(input.constraints.swappedAway ?? [])];
}

/**
 * A lift's alternatives sheet as the lifter would open it: the same list (`entryAlternatives`).
 * The coach offers a button into it only where it lists something (the owner, 2026-10-31: "do not
 * show a dead-end button").
 */
function sheetOf(input: CoachInput, entry: WorkoutEntry): AlternativeResult {
  const block = input.workout.blocks.find((one) => one.entries.includes(entry));
  if (!block) return { candidates: [], emptyReason: null };
  return entryAlternatives({
    profile: input.profile,
    location: input.location,
    workout: input.workout,
    block,
    entry,
    constraints: input.constraints,
    completed: input.completed,
    history: input.history,
    now: input.now,
    ...(input.routes ? { coachRoutes: input.routes } : {}),
  });
}

/** A button into a lift's sheet, or none where the sheet lists nothing. */
function sheetAction(
  input: CoachInput,
  entry: WorkoutEntry,
  label: string,
  route?: RouteRef,
): CoachAction | null {
  if (sheetOf(input, entry).candidates.length === 0) return null;
  return { kind: 'alternatives', entryId: entry.id, label, ...(route ? { route } : {}) };
}

/** The sheet of a lift whose route has no step left. */
const otherLift = (input: CoachInput, entry: WorkoutEntry, route?: RouteRef): CoachAction | null =>
  sheetAction(input, entry, 'Pick a different exercise', route);

/** A safety card's line where its lift's sheet has nothing to swap in. */
const NO_SWAP_HERE = 'Nothing here swaps in for it today: skip it, or stop the set if it bites.';

/**
 * Whether the day's catch-up or second workout turns down a swap the coach would offer
 * (`catchUpRefusal`, as the swap and its sheet read it): an offer is a swap the day takes (the
 * twenty-first review of round M: the four-week swaps offered taps the swap refused).
 */
function dayRefuses(input: CoachInput, entry: WorkoutEntry, next: CatalogExercise): boolean {
  const day = {
    constraints: input.constraints,
    completed: input.completed,
    history: input.history,
    timestamp: input.now,
  };
  return catchUpRefusal(day, input.workout, entry, next) !== null;
}

/**
 * The pain pattern's card (Maintenance 27, item 45, docs/research/pain-patterns.md): it names the
 * joint, the exercise, the counts and the dates, says it is a pattern in what was logged and not a
 * diagnosis, and offers the four-week swap to the alternative. No condition, no cause, no promise.
 */
function painPatternSignal(
  input: CoachInput,
  remaining: readonly WorkoutEntry[],
): { signal: CoachSignal; joint: Joint } | null {
  // The alternative fits the place, the day's list and the joints flagged today, and is not in
  // today's plan already, where the swap would be refused (the twentieth and twenty-second reviews
  // of round M: a dip offered with the shoulder flagged today).
  const context = sessionConflictContext(input.profile, input.location, {
    excludeExerciseIds: dayExclusions(input),
    painJoints: [...input.constraints.painJoints],
  });
  const today = new Set(allEntries(input.workout.blocks).map((entry) => entry.exerciseId));
  const found = painPatterns({
    history: input.history,
    now: input.now,
    swaps: input.swaps,
    fits: (exercise) => !today.has(exercise.id) && !isBlocked(checkExerciseFit(exercise, context)),
    since: input.resets?.pain ?? null,
  });
  for (const pattern of found) {
    const entry = remaining.find((candidate) => candidate.exerciseId === pattern.exerciseId);
    if (!entry) continue;
    const exercise = requireExercise(pattern.exerciseId);
    const other = requireExercise(pattern.alternativeId);
    if (dayRefuses(input, entry, other)) continue;
    const joint = jointLabel(pattern.joint);
    const count = pattern.reportDates.length;
    const share =
      count === pattern.sessions
        ? `in each of your last ${count} sessions`
        : `in ${count} of your last ${pattern.sessions} sessions`;
    const latest = pattern.reportDates.at(-1) as string;
    const signal: CoachSignal = {
      domain: 'safety',
      headline: `${joint.charAt(0).toUpperCase()}${joint.slice(1)} pain with ${exercise.name}, not with ${other.name}`,
      why: [
        `You noted ${joint} pain ${share} with ${exercise.name}: ${pattern.reportDates.map(shortDay).join(', ')}.`,
        `None in ${pattern.cleanDates.length} sessions with ${other.name}: ${pattern.cleanDates.map(shortDay).join(', ')}.`,
        `After 4 weeks ${exercise.name} comes back at a lighter load.`,
      ],
      action: {
        kind: 'lasting-swap',
        entryId: entry.id,
        exerciseId: other.id,
        label: `Use ${other.name} for 4 weeks`,
      },
      confidence: 'medium',
      severity: 2,
      source: `${PAIN_PATTERN_SOURCE}|${pattern.exerciseId}|${pattern.joint}|${latest}`,
      exerciseId: pattern.exerciseId,
      concern: `${pattern.exerciseId}|${pattern.joint}`,
      untilNew: true,
      footnote: PAIN_PATTERN_FOOTNOTE,
    };
    // One put away holds no place: the next pattern, or the last workout's pain card for the
    // joint, can show (the review of item 45).
    if (putAway(input, signal)) continue;
    return { joint: pattern.joint, signal };
  }
  return null;
}

function safetySignals(input: CoachInput): CoachSignal[] {
  // A finished workout has nothing left to swap: its warnings were for the sets still to come.
  if (input.status === 'completed') return [];
  const signals: CoachSignal[] = [];
  // A fever or aches all over reported under way (Maintenance 33, the readiness model's illness
  // gate): no day to train, so the coach offers to finish here. Before the start, Today itself
  // says it is a rest day.
  if (restToday(input) && input.status !== 'preview') {
    signals.push({
      domain: 'safety',
      headline: 'Fever or aches: finish here',
      why: [REST_TODAY],
      action: { kind: 'finish', label: 'Finish here' },
      confidence: 'high',
      severity: 3,
      source: 'illness',
    });
  }
  const remaining = remainingEntries(input);
  for (const joint of input.constraints.painJoints) {
    const loaded = remaining.find((entry) => {
      const stress = requireExercise(entry.exerciseId).jointStress[joint];
      return stress === 'moderate' || stress === 'high';
    });
    if (loaded) {
      const name = requireExercise(loaded.exerciseId).name;
      const swap = sheetAction(input, loaded, `Swap ${name}`);
      signals.push({
        domain: 'safety',
        headline: `Protect your ${jointLabel(joint)}: ${name} loads it`,
        why: [
          `You reported ${jointLabel(joint)} pain this session.`,
          `${name} puts ${requireExercise(loaded.exerciseId).jointStress[joint]} stress on it.`,
          ...(swap ? [] : [NO_SWAP_HERE]),
        ],
        action: swap,
        confidence: 'high',
        severity: 3,
        source: 'session pain',
        concern: joint,
      });
    }
  }
  // A joint that keeps hurting with one exercise and not with its alternative (Maintenance 27,
  // item 45): one card, for an exercise still to do today, the pattern with the most reports first.
  const pattern = painPatternSignal(input, remaining);
  if (pattern) signals.push(pattern.signal);
  // Pain reported where it hurt when the last workout was saved: only exercises that load that
  // joint are named, and never the workout that report came from.
  const report = lastPainReport(input.history);
  // Pain marked on the same joint today already has its own card, and its Not now covers both.
  // A pattern on the same joint says more, and stands in its place.
  if (
    report &&
    !input.constraints.painJoints.includes(report.joint) &&
    pattern?.joint !== report.joint
  ) {
    const loading = remaining.filter((entry) => {
      const stress = requireExercise(entry.exerciseId).jointStress[report.joint];
      return (stress === 'moderate' || stress === 'high') && !started(input, entry);
    });
    const [first, ...others] = loading;
    if (first) {
      const exercise = requireExercise(first.exerciseId);
      const joint = jointLabel(report.joint);
      const swap = sheetAction(input, first, `Swap ${exercise.name}`);
      signals.push({
        domain: 'safety',
        headline: `${joint.charAt(0).toUpperCase()}${joint.slice(1)} pain last time: ${exercise.name} loads it`,
        why: [
          `${painSourceLine(report)}.`,
          `${exercise.name} puts ${exercise.jointStress[report.joint]} stress on it${
            others.length === 0
              ? ''
              : `, and ${others.length === 1 ? 'one more exercise' : `${others.length} more exercises`} today ${others.length === 1 ? 'does' : 'do'} too`
          }.`,
          ...(swap ? [] : [NO_SWAP_HERE]),
        ],
        action: swap,
        confidence: 'high',
        severity: 2,
        source: RATING_PAIN_SOURCE,
        concern: `${report.recordId}|${report.joint}`,
      });
    }
  }
  for (const joint of input.profile.limitations.painAreas) {
    const watch = remaining.find(
      (entry) => requireExercise(entry.exerciseId).jointStress[joint] === 'moderate',
    );
    if (watch) {
      const name = requireExercise(watch.exerciseId).name;
      const swap = sheetAction(input, watch, `Swap ${name}`);
      signals.push({
        domain: 'safety',
        headline: `Watch your ${jointLabel(joint)} on ${name}`,
        why: [
          `${jointLabel(joint)} is a flagged pain area in your profile.`,
          swap
            ? `${name} carries moderate stress there; swap it now, or stop the set if it bites.`
            : `${name} carries moderate stress there, and nothing here swaps in for it: stop the set if it bites.`,
        ],
        action: swap,
        confidence: 'medium',
        severity: 1,
        source: 'profile limitations',
        concern: joint,
      });
      break;
    }
  }
  return signals;
}

/**
 * A workout started hours ago and never finished stays open until it is ended,
 * so its sets are not in the history and tomorrow's plan does not know them.
 * The card says how long it has been open and offers the way to save it.
 */
/** The source of the card that names a workout left open; Not now on it lasts for that workout only. */
export const UNFINISHED_SOURCE = 'unfinished workout';

/** The card for pain reported, and where, when the last workout was saved. */
export const RATING_PAIN_SOURCE = 'rating pain';

function unfinishedSignals(input: CoachInput): CoachSignal[] {
  if (input.status !== 'active' && input.status !== 'paused') return [];
  // Not now on this card is about this workout, not the next one left open.
  if (input.accepted?.includes(UNFINISHED_SOURCE)) return [];
  const stamps = [
    input.completed.startedAt,
    ...input.completed.sets.map((set) => set.completedAt),
  ].filter((stamp): stamp is string => typeof stamp === 'string');
  if (stamps.length === 0) return [];
  const last = stamps.reduce((latest, stamp) => (stamp > latest ? stamp : latest));
  const hours = (Date.parse(input.now) - Date.parse(last)) / 3_600_000;
  if (!(hours >= UNFINISHED_STALE_HOURS)) return [];
  const entries = allEntries(input.workout.blocks);
  const touched = new Set(
    input.completed.sets.filter((set) => !set.skipped).map((set) => set.entryId),
  );
  const logged = entries.filter((entry) => touched.has(entry.id)).length;
  const open =
    hours >= 48
      ? `${Math.floor(hours / 24)} days`
      : hours >= 24
        ? 'a day'
        : `${Math.floor(hours)} hours`;
  return [
    {
      domain: 'save',
      headline: `This workout has been open for ${open}`,
      why: [
        `${logged} of ${entries.length} exercises have logged sets, and nothing is lost.`,
        'End it to save the day as it stands, or carry on where you left off.',
      ],
      action: { kind: 'finish', label: 'End and save it' },
      confidence: 'high',
      severity: 3,
      source: UNFINISHED_SOURCE,
    },
  ];
}

function saveSignals(input: CoachInput): CoachSignal[] {
  if (input.workoutCount < 3) return [];
  // Everything logged is already in the cloud copy: nothing to remind about.
  if (input.cloudCurrent) return [];
  const age = input.lastExportAt
    ? (Date.parse(input.now) - Date.parse(input.lastExportAt)) / DAY_MS
    : null;
  if (age !== null && age < 14) return [];
  return [
    {
      domain: 'save',
      headline: 'Back up your history',
      why: [
        `${input.workoutCount} workouts are stored only on this device.`,
        age === null
          ? 'No backup has been exported yet.'
          : `The last backup is ${Math.floor(age)} days old.`,
      ],
      action: { kind: 'backup', label: 'Export a backup' },
      confidence: 'high',
      severity: age === null ? 2 : 1 + Math.min(2, Math.floor((age - 14) / 14)),
      source: 'backup age',
    },
  ];
}

/**
 * "Too soon" (Maintenance 33, the owner's decision 2; docs/research/recovery-time-course.md): a
 * muscle today's plan still works hard well inside its window, or whose first set today confirms it
 * (8% or more under the lift's rested sessions, each set read against what it asked, a step more
 * with a low check-in, while the muscle is inside its window). A warning with the lighter option a
 * tap away, never a block and never by itself; light work is never flagged. Not now keeps it away
 * for that muscle until the week ends (decision 5): its source names the week.
 */
function tooSoonSignals(input: CoachInput): CoachSignal[] {
  if (input.status === 'completed') return [];
  const readiness = input.constraints.readiness;
  // A fever or aches all over make the day a rest day, with no workout to lighten: the rest day
  // offers nothing that changes today's workout (`changesToday`, the first and third reviews of
  // Maintenance 33).
  // The day's context as every reader of the windows takes it, the check-in the day's its session
  // was made on (the third review of Maintenance 33: past midnight the completion, the Plan screen
  // and the coach read three windows).
  const day = dayRecovery({
    readiness,
    madeAt: input.madeAt ?? null,
    history: input.history,
    now: input.now,
    resets: input.resets,
  });
  const read = readCheckIn(
    checkInOfDay(readiness, input.madeAt, input.now),
    input.history,
    input.now,
  );
  const windows = recoveryWindows(input.history, day);
  if (windows.size === 0) return [];
  // The lifts still to come, none eased already (a hard start's ease, or the lighter option): the
  // option would add nothing to them, never on top of either.
  const ahead = remainingEntries(input).filter((entry) => !entry.eased?.sets);
  const aheadIds = new Set(ahead.map((entry) => entry.id));
  const plan: GeneratedWorkout = {
    ...input.workout,
    blocks: input.workout.blocks.map((block) => ({
      ...block,
      entries: block.entries.filter((entry) => aheadIds.has(entry.id)),
    })),
  };
  const found = new Map<
    MuscleId,
    { hours: number; window: number; first?: { name: string; under: number } }
  >();
  for (const item of tooSoonToday(plan, windows, input.now)) {
    found.set(item.muscle, { hours: item.hours, window: item.window });
  }
  // A lift's first working set today against its rested sessions, each set read against what it
  // asked (proposal part 2: one session is noisy, about 4%, so a single day acts only on a drop of
  // 8% or more; the first review of Maintenance 33: a deload's first set lifted as asked read 11%
  // under the rested sessions' heavier ones).
  const need = FIRST_SET.DROP + (read.lowered ? RULES.expectationShare.value : 0);
  for (const entry of allEntries(input.workout.blocks)) {
    const first = input.completed.sets
      .filter((set) => set.entryId === entry.id && set.kind === 'working' && !set.skipped)
      .sort((a, b) => Date.parse(a.completedAt) - Date.parse(b.completedAt))[0];
    if (!first) continue;
    const asked = entry.sets.find((set) => set.index === first.setIndex);
    const reading = readFirstSet({
      reps: first.reps,
      weight: first.weight,
      // As the rules read the rested sessions it is set against (`readLoggedReserve`).
      rir: readLoggedReserve(first, input.reserveEstimate ?? null),
      targetWeight: asked?.targetWeight,
      targetReps: asked?.targetReps,
      targetRir: asked?.targetRir,
    });
    const share =
      reading === null ? null : againstRested(reading, entry.exerciseId, input.history, input.now);
    if (share === null || 1 - share < need) continue;
    const exercise = requireExercise(entry.exerciseId);
    for (const muscle of exercise.primaryMuscles) {
      const window = windows.get(muscle);
      if (!window) continue;
      const since = hoursSince(window, first.completedAt);
      if (since < 0 || since >= window.hours) continue;
      // The hours when the first set read so: later in the workout they may have passed the window
      // (the first review of Maintenance 33: "Worked hard 37 h ago; about 36 h to recover").
      found.set(muscle, {
        hours: Math.round(since),
        window: window.hours,
        first: { name: exercise.name, under: Math.round((1 - share) * 100) },
      });
    }
  }
  const lighter = new Set(input.constraints.lighter ?? []);
  const week = localWeekKey(input.now);
  const signals: CoachSignal[] = [];
  for (const [muscle, item] of found) {
    if (lighter.has(muscle)) continue;
    // Only where a lift still to come works it directly, and the option would ease it.
    if (!ahead.some((entry) => requireExercise(entry.exerciseId).primaryMuscles.includes(muscle))) {
      continue;
    }
    const window = windows.get(muscle);
    const words = musclesInWords([muscle]);
    signals.push({
      domain: 'recovery',
      headline: `The ${words} may not have recovered`,
      why: [
        `Worked hard ${item.hours} h ${item.first ? `before your first ${item.first.name} set` : 'ago'}; about ${item.window} h to recover${window ? ` (${window.reasons.join('; ')})` : ''}.`,
        ...(item.first
          ? [
              `Your first ${item.first.name} set read ${item.first.under}% under your rested sessions.`,
            ]
          : []),
        'Lighter keeps the loads: a set fewer and a rep more in reserve on its lifts today.',
      ],
      action: {
        kind: 'recalibrate',
        trigger: { type: 'lighter', muscle },
        label: `Lighter for the ${words}`,
      },
      confidence: 'medium',
      severity: 2,
      source: `${TOO_SOON_SOURCE}|${muscle}|${week}`,
      untilNew: true,
    });
  }
  return signals;
}

/** The "too soon" card's source, before the muscle and the week (Maintenance 33). */
export const TOO_SOON_SOURCE = 'too-soon';

/** The honest goals-versus-time card's source (Maintenance 34). */
export const GOALS_TIME_SOURCE = 'goals-time';

/** The schedule watch's card's source (Maintenance 36), with the change and the lifts it found. */
export const WATCH_SOURCE = 'schedule watch';

/**
 * The honest goals-versus-time card (Maintenance 34; the approved proposal: "Compare the weekly sets
 * your real time delivers with what your goal needs; if clearly below for several weeks, one plain
 * card says so, with options. It's shown once, and again only if things change."): three weeks
 * running of the goals' muscles under the floor at lengths shorter than the Default
 * (`goalsTimeReading`), aimed at the training and paired with one step (the nudges report: Kluger
 * 1996, Brehaut 2016): Adjust time opens the schedule. Not now keeps the reading, and the card
 * comes back only on a material change. What "Longer would help" learned says which it is: time the
 * lifter has, or chooses, or lacks. On Today's plan before it starts; off in Settings.
 */
function goalsTimeSignals(input: CoachInput): CoachSignal[] {
  if (input.status !== 'preview' || input.switches?.goalsTime === false) return [];
  const reading = goalsTimeReading(input.profile, input.history, input.now);
  if (!reading || !goalsTimeChanged(reading, input.timeOffers?.goalsTime ?? null)) return [];
  const words = musclesInWords(reading.muscles);
  const pattern = input.timeOffers ? timePattern(input.timeOffers, input.now)?.pattern : undefined;
  const learned =
    pattern === 'limited'
      ? 'When a longer session was offered and taken, the time ran short: goals fitted to the time you have may serve you better.'
      : pattern === 'chooses-short'
        ? 'When a longer session was offered, you chose the shorter one.'
        : pattern === 'has-time'
          ? 'When a longer session was offered, you used it.'
          : null;
  return [
    {
      domain: 'coverage',
      headline: `${words.charAt(0).toUpperCase()}${words.slice(1)} under ${RULES.floorSets.value} sets a week for ${RULES.shortWeeks.value} weeks`,
      why: [
        `About ${RULES.floorSets.value} hard sets a week is the least that grows a muscle.`,
        `Your weeks held about ${reading.sessions} ${reading.sessions === 1 ? 'session' : 'sessions'} of ${reading.minutes} min.`,
        ...(learned ? [learned] : []),
      ],
      action: { kind: 'settings', section: 'schedule', label: 'Adjust time' },
      confidence: 'medium',
      severity: 1,
      source: GOALS_TIME_SOURCE,
      goalsTime: { muscles: [...reading.muscles], minutes: reading.minutes },
    },
  ];
}

/**
 * The approved proposal's new cards (Maintenance 33: "too soon"; Maintenance 34's honest
 * goals-versus-time card; Maintenance 36's schedule watch), held to the owner's card limits
 * (decision 5): at most one new card a day and three a week. A card the lifter has seen shows on as
 * before; the limits hold back only one not yet seen.
 */
export const NUDGE_SOURCES: readonly string[] = [TOO_SOON_SOURCE, GOALS_TIME_SOURCE, WATCH_SOURCE];

export function isNudge(signal: Pick<CoachSignal, 'source'>): boolean {
  return NUDGE_SOURCES.some(
    (source) => signal.source === source || signal.source.startsWith(`${source}|`),
  );
}

/** The new cards the lifter has seen, kept in the meta store: key `source|exerciseId`, when first. */
export interface CoachShown {
  id: 'coach-shown';
  shown: Record<string, string>;
}

export const COACH_SHOWN_ID = 'coach-shown';

export function emptyShown(): CoachShown {
  return { id: COACH_SHOWN_ID, shown: {} };
}

/** A new card seen now, if it is one: the record kept to the last two weeks. */
export function recordShown(
  shown: CoachShown,
  signal: Pick<CoachSignal, 'source' | 'exerciseId'>,
  now: string,
): CoachShown {
  const key = declineKey(signal);
  if (!isNudge(signal) || shown.shown[key] !== undefined) return shown;
  const since = Date.parse(now) - 14 * DAY_MS;
  const kept = Object.fromEntries(
    Object.entries(shown.shown).filter(([, at]) => Date.parse(at) >= since),
  );
  return { ...shown, shown: { ...kept, [key]: now } };
}

/** Whether a new card not yet seen waits for the card limits: one a day, three a week. */
function overCardLimits(input: CoachInput, signal: CoachSignal): boolean {
  if (!isNudge(signal)) return false;
  const shown = input.shown?.shown ?? {};
  if (shown[declineKey(signal)] !== undefined) return false;
  const times = Object.values(shown);
  const day = localDayKey(input.now);
  if (times.filter((at) => localDayKey(at) === day).length >= RULES.cardsPerDay.value) return true;
  const week = localWeekKey(input.now);
  return times.filter((at) => localWeekKey(at) === week).length >= RULES.cardsPerWeek.value;
}

function recoverySignals(input: CoachInput): CoachSignal[] {
  const { fatigue } = input;
  const signals: CoachSignal[] = [...tooSoonSignals(input)];
  const checkedIn = input.constraints.readiness !== null;
  // A check-in adjusts today's workout, so a finished one is not offered it.
  const finished = input.status === 'completed';
  if (fatigue.level === 'high') {
    const shorten = input.status === 'preview' && input.duration === 'default';
    signals.push({
      domain: 'recovery',
      headline: 'Recovery first today',
      why: [...fatigue.evidence.slice(0, 3)],
      action: shorten
        ? {
            kind: 'recalibrate',
            trigger: { type: 'duration', choice: 45 },
            label: 'Fit to 45 min at held loads',
          }
        : checkedIn || finished
          ? null
          : { kind: 'readiness', label: 'Quick check-in' },
      confidence: 'medium',
      severity: 3,
      source: 'fatigue',
    });
  } else if (fatigue.level === 'elevated') {
    signals.push({
      domain: 'recovery',
      headline: 'Fatigue is building',
      why: [
        ...fatigue.evidence.slice(0, 2),
        // Nothing holds at this level (the review of Maintenance 33): the words say so.
        "Nothing changes on this alone: today's first sets show how you have recovered.",
      ],
      action: checkedIn || finished ? null : { kind: 'readiness', label: 'Quick check-in' },
      confidence: 'medium',
      severity: 1,
      source: 'fatigue',
    });
  }
  return signals;
}

function actionForInsight(input: CoachInput, insight: StrategyInsight): CoachAction | null {
  const entry = insight.exerciseId ? liveEntryFor(input, insight.exerciseId) : undefined;
  // A finished workout takes no change to today: only a note, or a focus for the next session.
  const finished = input.status === 'completed';
  const untouched = entry !== undefined && !started(input, entry) && !finished;
  const exercise = insight.exerciseId ? requireExercise(insight.exerciseId) : null;
  switch (insight.recommendation) {
    case 'add-weight':
    case 'micro-deload': {
      // A weight the place makes, never one it does not (Maintenance 24).
      const step = loadOfferStep(input, insight);
      if (!entry || !untouched || !step) return null;
      const { weight } = step;
      const units = input.profile.units;
      return insight.recommendation === 'add-weight'
        ? {
            kind: 'recalibrate',
            trigger: { type: 'target-weight', entryId: entry.id, weight },
            label: `Take ${weight} ${units} today`,
          }
        : {
            kind: 'recalibrate',
            trigger: { type: 'target-weight', entryId: entry.id, weight, deload: true },
            label: `Micro-deload to ${weight} ${units}`,
            major: true,
          };
    }
    case 'add-reps': {
      if (!entry || !untouched || (exercise && isHold(exercise))) return null;
      const first = workingSets(entry).find((set) => set.kind === 'working');
      if (!first) return null;
      return {
        kind: 'recalibrate',
        trigger: {
          type: 'rep-range',
          entryId: entry.id,
          reps: [first.targetReps[0] + 1, first.targetReps[1] + 1],
        },
        label: 'Aim one rep higher',
      };
    }
    case 'increase-rest':
      if (!entry || finished) return null;
      return {
        kind: 'recalibrate',
        trigger: { type: 'rest-adjust', entryId: entry.id, deltaSeconds: 30 },
        label: 'Rest 30 s longer',
      };
    case 'adjust-volume': {
      const muscle = insight.muscle;
      if (!muscle) return null;
      if (finished) {
        // A focus already set would only be saved again, its end pushed out.
        if (input.focus === muscle) return null;
        return {
          kind: 'focus',
          muscle,
          label: `Lead the next session with ${muscleName(muscle).toLowerCase()}`,
        };
      }
      // The extra set goes on direct work for the muscle. The heavy compounds that open the
      // session are the costliest place to add one and the least direct, so they never take
      // it; neither does an exercise whose sets were already changed today.
      const candidates = allEntries(input.workout.blocks).filter((candidate) => {
        if (isStopped(candidate) || started(input, candidate) || candidate.manual?.sets) {
          return false;
        }
        if (candidate.role === 'primary-strength' || candidate.role === 'secondary-strength')
          return false;
        return requireExercise(candidate.exerciseId).primaryMuscles.includes(muscle);
      });
      const rank = (candidate: WorkoutEntry) => {
        const exercise = requireExercise(candidate.exerciseId);
        return (exercise.primaryMuscles[0] === muscle ? 0 : 2) + (exercise.compound ? 1 : 0);
      };
      const target = [...candidates].sort((a, b) => rank(a) - rank(b))[0];
      if (target) {
        return {
          kind: 'recalibrate',
          trigger: { type: 'sets', entryId: target.id, workingDelta: 1 },
          label: `Add a set to ${requireExercise(target.exerciseId).name}`,
        };
      }
      // Nothing direct today: two sets of an accessory when there is room, else the next session.
      return (
        accessoryActionFor(input, muscle) ?? {
          kind: 'focus',
          muscle,
          label: `Lead the next session with ${muscleName(muscle).toLowerCase()}`,
        }
      );
    }
    case 'open-alternatives':
      if (!entry || !untouched) return null;
      return sheetAction(input, entry, 'Open alternatives');
    case 'hold':
    default:
      return null;
  }
}

/**
 * Minutes of today's length not yet spoken for: the length, less what the clock has used, less
 * everything still to do (the general warm-up included until the first set is logged). Counting
 * only the work still to do made the room grow as the workout went on.
 */
export function spareMinutes(
  input: Pick<CoachInput, 'completed' | 'elapsedSeconds' | 'workout'>,
): number {
  const keys = doneKeys(input.completed);
  const elapsed = input.elapsedSeconds ?? 0;
  const left = remainingMinutes({
    blocks: input.workout.blocks,
    exerciseOf: requireExercise,
    isDone: (id, index) => keys.has(`${id}:${index}`),
    generalWarmupMinutes: input.workout.warmup.generalMinutes,
    anythingLogged: input.completed.sets.length > 0,
    elapsedSeconds: elapsed,
    restSecondsLeft: 0,
    pace: input.workout.duration.pace ?? 1,
  });
  return input.workout.duration.targetMinutes - elapsed / 60 - left;
}

/**
 * The muscles today's catch-up or second workout leaves alone, as it was built (Maintenance 31):
 * the coach offers no work for one, nor a lift that works one.
 */
function restingToday(input: CoachInput): Set<MuscleId> {
  return restingInPlan(input.constraints, input.workout, input.history, input.now);
}

/**
 * A day off the plan, as the plan was built (the review of round M): a catch-up built from what is
 * behind, or a second workout, the full session not taken. It holds its sets and its reserve: the
 * coach offers it no extra set, drop set, longer range or added exercise, as the plan adds none.
 */
function offPlanToday(input: CoachInput): boolean {
  const stored = input.constraints.catchUp;
  if (!stored || input.constraints.fullSession) return false;
  return stored.kind === 'second' || builtCatchUp(stored, input.workout).muscles.length > 0;
}

/**
 * A fever or aches all over (Maintenance 33, the readiness model's illness gate): a rest day, with
 * no workout to add to (the second review of Maintenance 33: the coverage card offered two sets).
 */
function restToday(input: CoachInput): boolean {
  return illnessOf(input.constraints.readiness) === 'body';
}

/**
 * An offer that keeps today's workout going in another shape: any change to it, a rest, a swap, a
 * swap kept for weeks that starts today. A rest day has none (the third review of Maintenance 33: a
 * stalled lift's load and "Fit to 45 min" were offered on it); what is for later days stays, and so
 * does the way out of the workout, the rest day's own advice (the fourth review: "Fever or aches:
 * finish here" was held back with the rest).
 */
function changesToday(signal: CoachSignal): boolean {
  const kind = signal.action?.kind;
  return (
    kind === 'recalibrate' || kind === 'rest' || kind === 'alternatives' || kind === 'lasting-swap'
  );
}

/** An offer that adds work: a set, a drop set, a range with a set more, or an exercise. */
function addsWork(signal: CoachSignal): boolean {
  const trigger = signal.action?.kind === 'recalibrate' ? signal.action.trigger : null;
  return (
    (trigger?.type === 'sets' && trigger.workingDelta > 0) ||
    (trigger?.type === 'rep-range' && (trigger.workingDelta ?? 0) > 0) ||
    (trigger?.type === 'drop-set' && trigger.on) ||
    trigger?.type === 'add-exercise'
  );
}

/** Two sets of the best accessory for a muscle, when today still has room for them. */
function accessoryActionFor(input: CoachInput, muscle: MuscleId): CoachAction | null {
  const entries = allEntries(input.workout.blocks);
  if (spareMinutes(input) < ROOM_MINUTES) return null;
  const resting = restingToday(input);
  if (resting.has(muscle)) return null;
  const accessory = pickAccessoryFor(
    muscle,
    entries.map((entry) => requireExercise(entry.exerciseId)),
    accessoryPicker({
      profile: input.profile,
      location: input.location,
      constraints: {
        excludeExerciseIds: dayExclusions(input),
        painJoints: jointsToProtect(input),
      },
      history: input.history,
      now: input.now,
      focus: input.focus ?? null,
      swaps: input.swaps,
      resting,
    }),
  );
  if (!accessory) return null;
  return {
    kind: 'recalibrate',
    trigger: { type: 'add-exercise', exerciseId: accessory.id, muscle, sets: 2 },
    label: `Add 2 sets of ${accessory.name}`,
  };
}

function strategySignals(input: CoachInput): CoachSignal[] {
  const domainOf = (insight: StrategyInsight): CoachDomain =>
    insight.kind === 'fit'
      ? 'fit'
      : insight.kind === 'coverage'
        ? 'coverage'
        : insight.kind === 'fatigue' || insight.kind === 'recovery'
          ? 'recovery'
          : 'plateau';
  return (
    input.strategy
      // A step the place cannot make, or one the plan took itself, leaves the card out: the
      // plan's own note says what it did (Maintenance 24).
      .filter((insight) => {
        const step = loadOfferStep(input, insight);
        return step !== null && step?.taken !== true;
      })
      .map((insight): CoachSignal => ({
        domain: domainOf(insight),
        headline: insight.headline,
        why: loadWhy(input, insight),
        action: actionForInsight(input, insight),
        confidence: insight.confidence,
        severity: insight.severity,
        source: `strategy: ${insight.kind}`,
        exerciseId: insight.exerciseId,
        obvious: insight.recommendation === 'add-weight' || insight.recommendation === 'add-reps',
      }))
      // A coverage note with nothing to tap is the conductor's job, not a card.
      .filter((signal) => !(signal.domain === 'coverage' && signal.action === null))
  );
}

/**
 * The weight a load insight names at the place today (Maintenance 24): the plan's next step up or
 * its micro-deload, onto a weight made there. Null when the place makes none, and then the card is
 * left out, the lift under way or not, rather than shown with a step the app cannot take here;
 * undefined for any other insight, or a lift with no weight today.
 */
function loadOfferStep(input: CoachInput, insight: StrategyInsight): PlaceStep | null | undefined {
  const load = insight.recommendation === 'add-weight' || insight.recommendation === 'micro-deload';
  const entry = load && insight.exerciseId ? liveEntryFor(input, insight.exerciseId) : undefined;
  if (!entry || !loadsOf(entry)) return undefined;
  const exercise = requireExercise(entry.exerciseId);
  return insight.recommendation === 'add-weight'
    ? heavierHere(input, exercise, entry)
    : lighterHere(input, exercise, entry);
}

/**
 * A load card's why (Maintenance 24): where the place moves the plan's step onto a weight it makes,
 * the step names that weight, so the reason and the button agree.
 */
function loadWhy(input: CoachInput, insight: StrategyInsight): string[] {
  const offer = loadOfferStep(input, insight);
  if (!offer || offer.taken) return insight.why;
  const units = input.profile.units;
  if (insight.recommendation === 'add-weight') {
    if (Math.abs(offer.weight - offer.step) < 1e-6) return insight.why;
    return [
      ...insight.why.slice(0, -1),
      `Next step: ${offer.weight} ${units}, the nearest weight here, then work back up the range.`,
    ];
  }
  // The card's own line names a tenth off; a bigger cut, at a light weight or onto the weights
  // here, says how big.
  const cut = Math.round((1 - offer.weight / offer.base) * 100);
  if (cut <= 12) return insight.why;
  return [
    ...insight.why.slice(0, -1),
    `${offer.weight} ${units}, ${cut}% lighter, rebuilds the reps before adding load again.`,
  ];
}

/** Where the fewer-reps offer comes from; a decline is remembered per lift. */
export const FEWER_REPS_SOURCE = 'fewer reps';

/**
 * A lift done at bodyweight that ended under the bottom of its range twice or more: the same
 * work in one more set of fewer reps. The swap is named only when a listed alternative with a
 * load fits this place and is not already in today's workout.
 */
function fewerRepsOffer(input: CoachInput, entry: WorkoutEntry): CoachSignal | null {
  const progression = entry.progression;
  const short = progression?.short;
  if (!progression || !short || short.sessions < 2) return null;
  const exercise = requireExercise(entry.exerciseId);
  const working = workingSets(entry).filter((set) => set.kind === 'working');
  const first = working[0];
  if (!first || first.targetWeight !== null || isHold(exercise)) return null;
  if (started(input, entry) || entry.manual?.reps || entry.manual?.sets) return null;
  const floor = first.targetReps[0];
  // Only when the floor missed is today's floor: a different range today is a different target.
  if (floor !== short.floor || floor < 3 || working.length >= MAX_WORKING_SETS) return null;
  const reps: [number, number] = [Math.max(1, floor - 3), floor - 1];
  const today = new Set(allEntries(input.workout.blocks).map((candidate) => candidate.exerciseId));
  const context = sessionConflictContext(input.profile, input.location, {
    excludeExerciseIds: dayExclusions(input),
    painJoints: jointsToProtect(input),
  });
  // Never one the lifter swapped out for weeks, nor the same move made heavier: its loaded
  // version is no help to a lifter short of its range at bodyweight (Maintenance 30).
  const swappedOut = swappedOutIds(input.swaps ?? [], context, preferredIdsOf(input.profile));
  const heavier = new Set(
    (LOADED_VERSIONS[exercise.id] ?? []).filter((id) => ADDS_TO_BODYWEIGHT.has(id)),
  );
  const swap = exercise.substitutions
    .map((id) => getExercise(id))
    .find(
      (candidate) =>
        candidate !== undefined &&
        startRatio(candidate) !== null &&
        !heavier.has(candidate.id) &&
        !today.has(candidate.id) &&
        !swappedOut.has(candidate.id) &&
        !checkExerciseFit(candidate, context).some((conflict) => conflict.severity === 'block'),
    );
  return {
    domain: 'progression',
    headline:
      short.sessions >= 3
        ? `${exercise.name}: short of ${short.floor} reps ${short.sessions} sessions running`
        : `${exercise.name}: short of ${short.floor} reps twice in a row`,
    why: [
      ...progression.evidence.slice(0, 1),
      swap
        ? `Do fewer reps over more sets, or swap in ${swap.name} for a few weeks.`
        : 'Do fewer reps over more sets.',
    ],
    action: {
      kind: 'recalibrate',
      trigger: { type: 'rep-range', entryId: entry.id, reps, workingDelta: 1 },
      label: `${working.length + 1} sets of ${reps[0]}-${reps[1]} today`,
    },
    confidence: progression.confidence,
    severity: 2,
    source: FEWER_REPS_SOURCE,
    exerciseId: entry.exerciseId,
  };
}

function progressionSignals(input: CoachInput): CoachSignal[] {
  const signals: CoachSignal[] = [];
  const units = input.profile.units;
  const leanDown = resolveStyle(input.profile) === 'lean-down';
  // A finished workout takes no more "today" offers: a tap there would change nothing.
  const finished = input.status === 'completed';
  let lowered = false;
  let offered = false;
  for (const entry of remainingEntries(input)) {
    const progression = entry.progression;
    if (!progression || progression.mode === 'start') continue;
    const exercise = requireExercise(entry.exerciseId);
    const load = workingSets(entry).find((set) => set.kind === 'working')?.targetWeight ?? null;
    // A lowered load is a must-know: the plan already changed, and the card says why. With no
    // load there is nothing lowered, whatever an older copy of the plan says.
    if (
      !lowered &&
      load !== null &&
      (progression.mode === 'deload' || progression.mode === 'regress')
    ) {
      const note: CoachSignal = {
        domain: 'progression',
        headline: `${exercise.name}: ${progression.mode === 'deload' ? 'micro-deload' : 'reset and rebuild'}${
          load === null ? '' : ` to ${load} ${units}`
        }`,
        why: progression.evidence.slice(0, 3),
        action: null,
        confidence: progression.confidence,
        severity: 2,
        source: 'progression',
        exerciseId: entry.exerciseId,
      };
      signals.push(note);
      // One set aside with Not now leaves the place to the next lift's lowered load.
      lowered = !putAway(input, note);
    }
    // A lift done at bodyweight that keeps falling short has no weight to take off: fewer reps
    // over more sets is the one tap (Maintenance 21).
    // One offer per lift: a lift whose offer was put away is not offered the next thing instead.
    let thisLift = false;
    const fewer: CoachSignal | null = !offered && !finished ? fewerRepsOffer(input, entry) : null;
    if (fewer) {
      signals.push(fewer);
      thisLift = true;
      // A declined or taken offer holds no place: the next lift's offer can still show.
      offered = !putAway(input, fewer);
    }
    // An extra set on offer ends in a tap. Not while losing fat: more sets kept no more muscle
    // in a deficit (Roth et al., 2023), so the plan holds its volume.
    if (
      !offered &&
      !thisLift &&
      !finished &&
      !leanDown &&
      progression.setsAdvice === 1 &&
      !started(input, entry) &&
      !entry.manual?.sets
    ) {
      const extra: CoachSignal = {
        domain: 'progression',
        headline: `${exercise.name}: an extra set is on the table`,
        why: [
          progression.evidence.find((line) => /extra set/i.test(line)) ??
            'Two sessions at the top of the range.',
          'One more working set adds the volume without touching the load.',
        ],
        action: {
          kind: 'recalibrate',
          trigger: { type: 'sets', entryId: entry.id, workingDelta: 1 },
          label: 'Add the set',
        },
        confidence: progression.confidence,
        severity: 1,
        source: 'extra set',
        exerciseId: entry.exerciseId,
      };
      signals.push(extra);
      thisLift = true;
      offered = !putAway(input, extra);
    }
    // Held at the heaviest weight the place has: the reps are already climbing; the next
    // levers are a harder variation, then an extra set. Each ends in a tap. A harder variation is
    // offered only where the lift's sheet lists one, by the sheet's own list (the owner, 2026-10-31:
    // the button opened a sheet that said no safe alternative fitted). With none, nothing is offered
    // until the reps reach the top: they climb on, as the lift's own line says, and the extra set
    // comes then.
    // A hold's seconds already climb on their own rule, so the rep levers here do not apply.
    if (
      !offered &&
      !thisLift &&
      !finished &&
      progression.capped &&
      !started(input, entry) &&
      !isHold(exercise)
    ) {
      const top = workingSets(entry).find((set) => set.kind === 'working')?.targetReps[1] ?? 0;
      // The reps stop at twenty, or at thirty on a set run to its effort (Maintenance 23). An
      // exercise whose sets were already changed today is not offered another one.
      const ceiling = entryPushedToEffort(entry) ? EFFORT_REPS_CEILING : 20;
      const atCeiling = top >= ceiling;
      // A set more is the lever only where the plan takes one (the review of the fix, 2026-10-31):
      // not while losing fat, as the extra set's own offer holds, and not on a day off the plan,
      // which adds no work.
      const setLever = atCeiling && !entry.manual?.sets && !leanDown && !offPlanToday(input);
      const block = input.workout.blocks.find((one) => one.entries.includes(entry));
      // Never one the coach's own rules keep out of every offer: a lift swapped away today, or out
      // for four weeks (the nineteenth and twentieth reviews of round M). A deload week holds the
      // card back whatever it offers (`pushesForMore`).
      const keptOut = (): Set<string> =>
        new Set([
          ...dayExclusions(input),
          ...swappedOutIds(
            input.swaps ?? [],
            sessionConflictContext(input.profile, input.location, {
              excludeExerciseIds: dayExclusions(input),
              painJoints: input.constraints.painJoints,
            }),
            preferredIdsOf(input.profile),
          ),
        ]);
      const harder =
        !setLever &&
        block !== undefined &&
        harderAlternatives({
          profile: input.profile,
          location: input.location,
          workout: input.workout,
          block,
          entry,
          constraints: input.constraints,
          completed: input.completed,
          history: input.history,
          now: input.now,
          ...(input.routes ? { coachRoutes: input.routes } : {}),
        }).some((candidate) => !keptOut().has(candidate.exercise.id));
      if (setLever || harder) {
        const capped: CoachSignal = {
          domain: 'progression',
          headline: `${exercise.name}: at the heaviest weight here (${progression.capped.at} ${units})`,
          why: [
            atCeiling
              ? 'The reps are already at the top of the range.'
              : `The reps go up instead, to ${top} this session.`,
            setLever
              ? 'One more working set adds volume the weight cannot.'
              : 'A harder variation keeps the same weight heavy.',
          ],
          action: setLever
            ? {
                kind: 'recalibrate',
                trigger: { type: 'sets', entryId: entry.id, workingDelta: 1 },
                label: 'Add a set',
              }
            : { kind: 'alternatives', entryId: entry.id, label: 'A harder variation' },
          confidence: progression.confidence,
          severity: 1,
          source: 'capped',
          exerciseId: entry.exerciseId,
        };
        signals.push(capped);
        offered = !putAway(input, capped);
      }
    }
  }
  return signals;
}

/** A rest as the coach reads it: the set it follows, when it ends, or what is left of it while paused. */
export interface RestNow {
  /** The lift and the set the rest follows, and when it began (Maintenance 25). */
  entryId: string;
  setIndex: number;
  startedAt: string;
  endsAt: string;
  pausedRemaining: number | null;
}

/** Whether a rest is still running at `now` (Maintenance 25): paused with time left, or not over. */
export function restRunning(
  rest: Pick<RestNow, 'endsAt' | 'pausedRemaining'>,
  now: string,
): boolean {
  return rest.pausedRemaining !== null
    ? rest.pausedRemaining > 0
    : Date.parse(rest.endsAt) > Date.parse(now);
}

/** A lift's working sets lifted today, in the order logged: a skip lifts nothing. */
function liftedSets(completed: CompletedWork, entryId: string): CompletedSet[] {
  return completed.sets.filter(
    (set) => set.entryId === entryId && set.kind === 'working' && !set.skipped,
  );
}

/**
 * What a longer-rest offer is about (Maintenance 25): the set that fell short, as it was logged,
 * and the rest it lengthens. A set corrected keeps its time; a set undone and lifted again is a
 * new set; a rest started again (the partner's set undone and logged again) is a new rest.
 */
export function restOccasion(
  set: Pick<CompletedSet, 'entryId' | 'setIndex' | 'completedAt'>,
  rest: Pick<RestNow, 'startedAt'>,
): string {
  return `${set.entryId}#${set.setIndex}@${set.completedAt}~${rest.startedAt}`;
}

/**
 * The lifts a running rest comes before (Maintenance 25): those of the row whose set it follows,
 * while the next set to do is in that row, each with a set still to do. For a lift on its own that
 * is its next set; in a pair or a circuit the rest runs after the round, before the next set of each
 * lift in it. A rest before another row's set (the lift moved behind it for busy equipment) is not
 * before this lift's next set: the whole row between rests it far longer.
 */
function liftsRestedFor(
  workout: GeneratedWorkout,
  completed: CompletedWork,
  rest: Pick<RestNow, 'entryId' | 'setIndex'>,
): WorkoutEntry[] {
  const block = workout.blocks.find((candidate) =>
    candidate.entries.some((entry) => entry.id === rest.entryId),
  );
  const next = completed.currentEntryId;
  if (!block || next === null || !block.entries.some((entry) => entry.id === next)) return [];
  const done = new Set(completed.sets.map((set) => `${set.entryId}:${set.setIndex}`));
  return block.entries.filter((entry) =>
    entry.sets.some((set) => set.kind === 'working' && !done.has(`${entry.id}:${set.index}`)),
  );
}

/**
 * The set each lift lifted in the round a running rest follows (Maintenance 25), with the one it
 * lifted before it: on its own, the set the rest follows; in a pair or a circuit, each lift's set of
 * that round. A lift that skipped its set of the round says nothing about this rest, and a rest
 * after a warm-up says nothing about any.
 */
function roundLifts(
  workout: GeneratedWorkout,
  completed: CompletedWork,
  rest: Pick<RestNow, 'entryId' | 'setIndex'>,
): { latest: CompletedSet; previous: CompletedSet | undefined }[] {
  const lifts = liftsRestedFor(workout, completed, rest);
  const block = workout.blocks.find((candidate) =>
    candidate.entries.some((entry) => entry.id === rest.entryId),
  );
  if (!block || lifts.length === 0) return [];
  const sequence = blockSequence(block);
  const after = sequence.find(
    (item) => item.entryId === rest.entryId && item.setIndex === rest.setIndex,
  );
  if (!after || after.kind !== 'working') return [];
  return lifts.flatMap((entry) => {
    const position = sequence.find(
      (item) => item.entryId === entry.id && item.kind === 'working' && item.round === after.round,
    );
    const lifted = liftedSets(completed, entry.id);
    const at = position ? lifted.findIndex((set) => set.setIndex === position.setIndex) : -1;
    return at < 0 ? [] : [{ latest: lifted[at] as CompletedSet, previous: lifted[at - 1] }];
  });
}

/** A set that fell short, as a longer rest reads it: two reps or more fewer, nothing in reserve. */
function fellShort(latest: CompletedSet, previous: CompletedSet | undefined): boolean {
  // A shorter second hold is how holds go; it says nothing about the rest.
  if (!previous || isHold(requireExercise(latest.exerciseId))) return false;
  return previous.reps - latest.reps >= 2 && (latest.rir ?? 1) <= 0;
}

/**
 * Whether a longer-rest offer still stands (Maintenance 25): the rest running comes before the next
 * set of the lift it is about, and that lift's last set lifted is still the one that fell short.
 */
export function restOfferStands(
  workout: GeneratedWorkout,
  completed: CompletedWork,
  rest: Pick<RestNow, 'entryId' | 'setIndex' | 'startedAt'>,
  occasion: string,
): boolean {
  return roundLifts(workout, completed, rest).some(
    ({ latest }) => restOccasion(latest, rest) === occasion,
  );
}

/**
 * Whether the coach already lengthened the rest running (Maintenance 25): an offer taken for the
 * last set of a lift it comes before. A rest is lengthened once; taken for one lift of a pair, it
 * is longer for the whole round.
 */
export function restLengthened(
  workout: GeneratedWorkout,
  completed: CompletedWork,
  rest: Pick<RestNow, 'entryId' | 'setIndex' | 'startedAt'>,
  accepted: readonly string[] | undefined,
): boolean {
  return roundLifts(workout, completed, rest).some(({ latest }) =>
    (accepted ?? []).some((key) => key.endsWith(`|${restOccasion(latest, rest)}`)),
  );
}

function restSignals(input: CoachInput): CoachSignal[] {
  if (input.status !== 'active') return [];
  // The offer lengthens the rest running now, so it stands only while that rest runs (Maintenance
  // 25), and only for the lifts it comes before.
  const rest = input.rest;
  if (!rest || !restRunning(rest, input.now)) return [];
  if (restLengthened(input.workout, input.completed, rest, input.accepted)) return [];
  // The lift whose drop is newest: the set just lifted, or its partner's this round.
  const drops = roundLifts(input.workout, input.completed, rest)
    .filter(({ latest, previous }) => fellShort(latest, previous))
    .sort((a, b) => Date.parse(b.latest.completedAt) - Date.parse(a.latest.completedAt));
  const drop = drops[0];
  if (!drop?.previous) return [];
  const { previous, latest } = drop;
  const name = requireExercise(latest.exerciseId).name;
  return [
    {
      domain: 'rest',
      headline: `Rest 30 s longer before the next ${name} set`,
      why: [
        `Reps fell from ${previous.reps} to ${latest.reps} with nothing in reserve.`,
        'A longer rest keeps the next set in range instead of grinding.',
      ],
      action: { kind: 'rest', deltaSeconds: 30, label: 'Add 30 s to this rest' },
      confidence: 'medium',
      severity: 2,
      source: 'in-session reps',
      occasion: restOccasion(latest, rest),
    },
  ];
}

/** A muscle under this share of its weekly target counts as a gap. */
const COVERAGE_GAP = 0.4;
/** Minutes of room today before two sets of an accessory are offered. */
const ROOM_MINUTES = 4;

/**
 * Coverage that acts or stays quiet. The card fires only once half the week's
 * sessions are done, for a muscle still under 40 percent of its target with
 * nothing for it today, and only when no session still to come this week
 * reaches it. With room today the tap adds two sets of the best accessory;
 * without room it sets a focus so the next session leads with the muscle.
 */
function coverageSignals(input: CoachInput): CoachSignal[] {
  if (input.status === 'completed') return [];
  const day = input.day ?? input.now;
  const exposure = computeExposure(input.history, input.now, day);
  if (exposure.sessionsLast14Days < 2) return [];
  const planned = input.profile.schedule.weeklyFrequency;
  const doneThisWeek = inLastDays(input.history, day, 7).length;
  if (doneThisWeek < Math.ceil(planned / 2)) return [];
  const volume = computeWeeklyVolume(input.history, day);
  const priorities = computeMusclePriorities(input.profile, volume, exposure);
  const entries = allEntries(input.workout.blocks);
  const covered = new Set(
    entries.flatMap((entry) => requireExercise(entry.exerciseId).primaryMuscles),
  );
  // Never a muscle today's catch-up or second workout leaves alone (Maintenance 31).
  const resting = restingToday(input);
  const gap = priorities.find(
    (priority) =>
      priority.weeklyTarget > 0 &&
      priority.weeklySetsDone / priority.weeklyTarget < COVERAGE_GAP &&
      priority.weight >= 1.1 &&
      !covered.has(priority.muscle) &&
      !resting.has(priority.muscle),
  );
  if (!gap) return [];
  const left = Math.max(0, planned - doneThisWeek - 1);
  const later = (input.upcoming ?? []).filter((session) => !session.today).slice(0, left);
  if (later.some((session) => session.muscles.includes(gap.muscle))) return [];
  if (input.focus === gap.muscle) return [];

  const name = muscleName(gap.muscle);
  const spare = spareMinutes(input);
  const why = [
    `${gap.weeklySetsDone} of ${gap.weeklyTarget} weekly sets so far and nothing for it today.`,
  ];
  const base = {
    domain: 'coverage' as const,
    headline: `${name} ${muscleVerb(gap.muscle)} under target this week`,
    confidence: 'medium' as const,
    severity: 1,
    source: 'weekly coverage',
  };
  const accessory =
    spare >= ROOM_MINUTES
      ? pickAccessoryFor(
          gap.muscle,
          entries.map((entry) => requireExercise(entry.exerciseId)),
          accessoryPicker({
            profile: input.profile,
            location: input.location,
            constraints: {
              excludeExerciseIds: dayExclusions(input),
              painJoints: jointsToProtect(input),
            },
            history: input.history,
            now: input.now,
            focus: input.focus ?? null,
            swaps: input.swaps,
            resting,
          }),
        )
      : undefined;
  if (accessory) {
    return [
      {
        ...base,
        why: [
          ...why,
          `About ${Math.round(spare)} min of room today: two sets of ${accessory.name} close most of the gap.`,
        ],
        action: {
          kind: 'recalibrate',
          trigger: { type: 'add-exercise', exerciseId: accessory.id, muscle: gap.muscle, sets: 2 },
          label: `Add 2 sets of ${accessory.name}`,
        },
      },
    ];
  }
  return [
    {
      ...base,
      why: [
        ...why,
        `No room today and no session left this week reaches ${name.toLowerCase()}; the next session can lead with ${muscleVerb(gap.muscle, 'it', 'them')}.`,
      ],
      action: {
        kind: 'focus',
        muscle: gap.muscle,
        label: `Lead the next session with ${name.toLowerCase()}`,
      },
    },
  ];
}

function tipSignals(input: CoachInput): CoachSignal[] {
  const signals: CoachSignal[] = [];
  if (
    input.profile.techniques.dropSets &&
    input.status !== 'completed' &&
    allowsFailure(resolveStyle(input.profile)) &&
    // A day that keeps every set short of failure (an illness) takes no drop set, as the tap would
    // refuse (the first review of Maintenance 33).
    !keepsShortOfFailure(input.constraints)
  ) {
    const day = input.day ?? input.now;
    const volume = computeWeeklyVolume(input.history, day);
    const exposure = computeExposure(input.history, input.now, day);
    const priorities = computeMusclePriorities(input.profile, volume, exposure);
    const deficit = new Map(priorities.map((priority) => [priority.muscle, priority]));
    const alreadyPlanned = allEntries(input.workout.blocks).some((entry) => entry.dropSet);
    const spare = spareMinutes(input);
    const candidate = !alreadyPlanned
      ? remainingEntries(input).find((entry) => {
          const exercise = requireExercise(entry.exerciseId);
          const muscle = deficit.get(entry.chosenFor[0] as never);
          return (
            exercise.dropSetSafe &&
            (entry.role === 'isolation' || entry.role === 'finisher') &&
            !entryPushedToEffort(entry) &&
            !started(input, entry) &&
            muscle !== undefined &&
            muscle.weeklyTarget > 0 &&
            muscle.weeklySetsDone / muscle.weeklyTarget < 0.7
          );
        })
      : undefined;
    if (candidate && spare >= 2) {
      const name = requireExercise(candidate.exerciseId).name;
      signals.push({
        domain: 'tips',
        headline: `Optional drop set on ${name}`,
        why: [
          `${muscleName(candidate.chosenFor[0] as never)} still needs weekly volume and ${name} is drop-set safe.`,
          `About ${Math.round(spare)} min of slack in the plan; strip 20% after the last set and go.`,
        ],
        action: {
          kind: 'recalibrate',
          trigger: { type: 'drop-set', entryId: candidate.id, on: true },
          label: 'Add the drop set',
        },
        confidence: 'medium',
        severity: 1,
        source: 'drop-set opportunity',
        exerciseId: candidate.exerciseId,
      });
    }
  }
  return signals;
}

/** Whether a route passed over a step it could not give (Maintenance 24). */
function passedOver(route: CoachRoute): boolean {
  return ROUTE_STEPS.some((_, step) => wentPast(route, step));
}

/**
 * An accessory's variety offer (Maintenance 27, item 49): one alternative, named, as a four-week
 * swap, or null for a main lift or where none fits. Never within four weeks of a change to the lift,
 * nor on a lift with a pain pattern (its own card and its own swap come first), and the alternative
 * fits today as every offer reads it: the place, the lifter's limits, what they avoid today and the
 * joints protected today (the review of item 49).
 */
function varietyOffer(
  input: CoachInput,
  exercise: CatalogExercise,
  entry: WorkoutEntry,
  route?: RouteRef,
): CoachAction | null {
  if (!isAccessory(exercise)) return null;
  if (changedRecently(input.history, exercise.id, input.swaps ?? [], input.now)) return null;
  const painful = painPatterns({
    history: input.history,
    now: input.now,
    since: input.resets?.pain ?? null,
  }).some((pattern) => pattern.exerciseId === exercise.id);
  if (painful) return null;
  const other = varietyFor({
    exercise,
    history: input.history,
    now: input.now,
    context: sessionConflictContext(input.profile, input.location, {
      excludeExerciseIds: dayExclusions(input),
      painJoints: jointsToProtect(input),
    }),
    swaps: input.swaps,
    today: allEntries(input.workout.blocks).map((one) => one.exerciseId),
  });
  if (!other || dayRefuses(input, entry, other)) return null;
  return {
    kind: 'lasting-swap',
    entryId: entry.id,
    exerciseId: other.id,
    label: `Use ${other.name} for 4 weeks`,
    ...(route ? { route } : {}),
  };
}

/** Where a flat accessory's offer comes from. */
export const VARIETY_SOURCE = 'variety: flat';

/**
 * An accessory gone flat (Maintenance 27, item 49): in the plan twelve weeks or more and no higher
 * than eight weeks before, with no stall diagnosed or stall route open on it, not changed in the
 * last four weeks, and no pain pattern on it (its own card comes first). One alternative, for four
 * weeks; one put away leaves the place to the next accessory gone flat (the review).
 */
function varietySignals(input: CoachInput, stalled: ReadonlySet<string>): CoachSignal[] {
  if (input.status === 'completed') return [];
  const signals: CoachSignal[] = [];
  // A lift with a pain pattern has its own card and its own swap: no variety beside it.
  const painful = new Set(
    painPatterns({ history: input.history, now: input.now, since: input.resets?.pain ?? null }).map(
      (pattern) => pattern.exerciseId,
    ),
  );
  for (const entry of remainingEntries(input)) {
    const exercise = requireExercise(entry.exerciseId);
    if (!isAccessory(exercise) || started(input, entry) || stalled.has(exercise.id)) continue;
    // A route still open waits for its own next step, whatever today's diagnosis reads.
    if (input.routes?.routes[exercise.id]) continue;
    if (painful.has(exercise.id)) continue;
    if (changedRecently(input.history, exercise.id, input.swaps ?? [], input.now)) continue;
    const flat = goneFlat(input.history, exercise.id, input.now);
    if (!flat) continue;
    const action = varietyOffer(input, exercise, entry);
    if (!action || action.kind !== 'lasting-swap') continue;
    const units = input.profile.units;
    const signal: CoachSignal = {
      domain: 'plateau',
      headline: `${exercise.name}: no higher in eight weeks`,
      why: [
        `Your estimated max on it is about ${Math.round(flat.now)} ${units}, against ${Math.round(flat.before)} ${units} eight weeks ago.`,
        `${requireExercise(action.exerciseId).name} works the same muscle at least as well. A change offered now and then, not on a timer, neither costs nor adds size (Kassiano et al. 2022), and four weeks gives it time to settle.`,
      ],
      action,
      confidence: 'low',
      severity: 1,
      source: VARIETY_SOURCE,
      exerciseId: exercise.id,
    };
    signals.push(signal);
    if (!putAway(input, signal)) break;
  }
  return signals;
}

function routeAction(
  input: CoachInput,
  entry: WorkoutEntry | undefined,
  route: CoachRoute,
): {
  action: CoachAction | null;
  explain: string;
  /** The step cannot be taken here: it is passed over, and the next is offered. */
  blocked?: boolean;
  /** The plan took it itself, or the day takes none: nothing to say today. */
  taken?: boolean;
} {
  const exercise = requireExercise(route.exerciseId);
  const units = input.profile.units;
  const ref: RouteRef = {
    exerciseId: route.exerciseId,
    step: route.step,
    baselineE1rm: route.baselineE1rm,
    ...(route.volumeFirst ? { volumeFirst: true } : {}),
  };
  const number = stepNumber(route);
  const policy = input.policy ?? coachingPolicy(input.profile.experience);
  const tries = policy.exposuresPerRouteStep;
  // A finished workout cannot take a route step: the tap would record a step never applied.
  const usable = entry !== undefined && !started(input, entry) && input.status !== 'completed';
  const first = entry ? workingSets(entry).find((set) => set.kind === 'working') : undefined;
  const applied = route.applied.find((entry) => entry.step === route.step);
  if (applied && !route.exhausted) {
    return {
      action: null,
      explain: `Step ${number} is in place since ${new Date(applied.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}; the next ${policy.exposuresPerRouteStep} exposures decide whether it moved the max.`,
    };
  }
  // An accessory's change is one alternative, named, for four weeks (Maintenance 27, item 49).
  const variety = entry && usable ? varietyOffer(input, exercise, entry, ref) : null;
  if (route.exhausted) {
    return {
      action: entry && usable ? (variety ?? otherLift(input, entry, ref)) : null,
      explain: passedOver(route)
        ? 'The steps taken did not move the max, and the others were passed over where the weights could not give them: change the exercise for this pattern for a block.'
        : 'Every step was tried without the max moving: change the exercise for this pattern for a block.',
    };
  }
  const step = ROUTE_STEPS[route.step];
  switch (step) {
    case 'rep-range': {
      // Weights well short of the load the sets stand in for cannot follow a new rep range: the
      // step is passed over here (Maintenance 24).
      if (
        first?.asked !== undefined &&
        first.targetWeight !== null &&
        first.targetWeight < first.asked.weight * WELL_SHORT
      ) {
        return {
          action: null,
          explain: `Step ${number}, a new rep range, needs weights this place does not make.`,
          blocked: true,
        };
      }
      // A set a little short of its load reads the range it stands in for, not its extra reps.
      const current = first?.asked?.reps ?? first?.targetReps ?? exercise.repRanges.hypertrophy;
      const strengthRange = exercise.repRanges.strength ?? exercise.repRanges.hypertrophy;
      const target: [number, number] =
        current[0] === strengthRange[0] && current[1] === strengthRange[1]
          ? exercise.repRanges.hypertrophy
          : strengthRange;
      const same = target[0] === current[0] && target[1] === current[1];
      const reps: [number, number] = same ? [current[0] + 2, current[1] + 2] : target;
      return {
        action:
          entry && usable
            ? {
                kind: 'recalibrate',
                trigger: { type: 'rep-range', entryId: entry.id, reps, tried: true },
                label: `Shift to ${reps[0]}-${reps[1]} reps for ${tries} sessions`,
                route: { ...ref, reps },
              }
            : null,
        explain: `Step ${number}: a different rep range gives the lift a new stimulus at the same effort.`,
      };
    }
    case 'variation':
      // A variation the lift's sheet does not list cannot be taken: the step is passed over, as a
      // rep range or a deload the weights cannot give is (the review of the fix, 2026-10-31).
      if (
        entry &&
        usable &&
        !variety &&
        !sheetOf(input, entry).candidates.some(
          (candidate) => candidate.exercise.movementPattern === exercise.movementPattern,
        )
      ) {
        return {
          action: null,
          explain: `Step ${number}, a variation of the same pattern, has none that fits here.`,
          blocked: true,
        };
      }
      return {
        action:
          entry && usable
            ? (variety ?? {
                kind: 'alternatives',
                entryId: entry.id,
                label: 'Swap for a variation',
                route: ref,
              })
            : null,
        explain: variety
          ? `Step ${number}: another exercise for the same muscle, at least as good for it, for four weeks; the plan looks again after.`
          : `Step ${number}: a variation of the same pattern moves the weak point without losing the lift.`,
      };
    case 'deload': {
      const current = first?.targetWeight ?? null;
      // A weight the place makes; with nothing lighter here the step is passed over, and a deload
      // the plan took itself this week leaves the card out (Maintenance 24).
      const lighter = current === null || !entry ? null : lighterHere(input, exercise, entry);
      if (current !== null && lighter === null) {
        return {
          action: null,
          explain: `Step ${number}, a short deload, needs a lighter weight than this place makes.`,
          blocked: true,
        };
      }
      if (lighter?.taken) return { action: null, explain: '', taken: true };
      return {
        action:
          entry && usable && lighter
            ? {
                kind: 'recalibrate',
                trigger: {
                  type: 'target-weight',
                  entryId: entry.id,
                  weight: lighter.weight,
                  deload: true,
                },
                label: `Deload to ${lighter.weight} ${units} this week`,
                major: true,
                route: ref,
              }
            : null,
        explain: `Step ${number}: a short deload sheds fatigue that hides progress.`,
      };
    }
    case 'volume':
    default: {
      const trigger = entry && usable ? setToTry(entry.id) : null;
      const today = coachSetRequest(input);
      const silent = { action: null, explain: '', taken: true };
      if (trigger && setsSettled(today, trigger.entryId)) return silent;
      // Where the day has no room for it without another muscle going short, the lift has as many as a
      // plan gives, or its muscles hold at a push's sets, it is passed over: the days after have no more
      // room. A day made easier, of an illness, shorter than its weekday usually is, or with the lift's
      // muscles still resting takes no set more, and the step waits for one that does, but not for ever:
      // a time to end by leaves nothing in the log, and who always ends early had a coach with no step.
      const waits = trigger !== null && coachSetWaits(today, trigger.entryId);
      const pushed = trigger !== null && !waits && addsToPush(input, trigger);
      if (trigger && (waits || pushed || !withCoachSet(today, trigger.entryId))) {
        const another = waits || (!pushed && isShorterToday(today));
        const without = another ? waitedOut(route, input.history, policy) : null;
        if (another && without === null) return silent;
        const why = another
          ? `today takes no set more, and ${without} sessions have gone by without it`
          : pushed
            ? 'its muscles hold at their sets while a lift is pushed'
            : 'it has as many here as the day has room for with no muscle going short';
        return {
          action: null,
          explain: `Step ${number}, a set more, is no step: ${why}.`,
          blocked: true,
        };
      }
      return {
        action: trigger
          ? {
              kind: 'recalibrate',
              trigger,
              label: `Add a working set for ${tries} sessions`,
              route: ref,
            }
          : null,
        explain: `${
          route.volumeFirst
            ? `Step ${number}: one more working set. The muscles it trains have been well short of their weekly sets, where a set more does most.`
            : `Step ${number}: one more working set adds the volume a stalled lift often needs.`
        }${trigger ? " It is in today's plan and the lift's next one with room for it." : ''}`,
      };
    }
  }
}

/** The change a coach's set more makes to today's plan. */
const setToTry = (entryId: string) =>
  ({ type: 'sets', entryId, workingDelta: 1, tried: true }) as const;

/** What today's plan reads to say whether it has room for a coach's set more. */
const coachSetRequest = (input: CoachInput): CoachSetRequest => ({
  workout: input.workout,
  completed: {
    ...input.completed,
    elapsedSeconds: input.elapsedSeconds ?? input.completed.elapsedSeconds,
  },
  constraints: input.constraints,
  duration: input.duration,
  history: input.history,
  profile: input.profile,
  resets: input.resets ?? null,
  timestamp: input.now,
});

function plateauSignals(input: CoachInput, policy: CoachingPolicy): CoachSignal[] {
  const stalls = input.stalls ?? detectStalls(input.history, input.profile, policy);
  const routes = input.routes ?? emptyRoutes();
  const signals: CoachSignal[] = [];
  for (const stall of stalls) {
    const exercise = requireExercise(stall.exerciseId);
    const entry = liveEntryFor(input, stall.exerciseId);
    if (stall.kind === 'undershooting') {
      const first = entry ? workingSets(entry).find((set) => set.kind === 'working') : undefined;
      const current = first?.targetWeight ?? null;
      const open = entry !== undefined && !started(input, entry) && input.status !== 'completed';
      // The plan's next step at the place; where it makes none, no step to offer, the lift under
      // way or not, and where the plan took it itself, its own note says so (Maintenance 24).
      const heavier = current === null || !entry ? null : heavierHere(input, exercise, entry);
      if (current !== null && (heavier === null || heavier.taken)) continue;
      signals.push({
        domain: 'plateau',
        headline: `${exercise.name}: ${stall.exposures} exposures without progress, sets ending too easy`,
        why: [...stall.why, 'Work to the prescribed effort, or take the next load step now.'],
        action:
          entry && open && heavier
            ? {
                kind: 'recalibrate',
                trigger: { type: 'target-weight', entryId: entry.id, weight: heavier.weight },
                label: `Take ${heavier.weight} ${input.profile.units} today`,
              }
            : null,
        confidence: 'medium',
        severity: 2,
        source: 'stall: undershooting',
        exerciseId: stall.exerciseId,
      });
      continue;
    }
    const route: CoachRoute =
      routes.routes[stall.exerciseId] ??
      openedRoute(
        stall.exerciseId,
        stall.latestE1rm,
        input.now,
        shortOfSets(stall.exerciseId, input.profile, input.history, input.now),
      );
    // A step the weights here cannot give (a new rep range or a deload), or a variation the place
    // has none of, is passed over: the next step is offered, and taking it moves the route on
    // (Maintenance 24; the review of the fix, 2026-10-31: each step passed over in turn).
    let shown = route;
    let offer = routeAction(input, entry, route);
    const passed: string[] = [];
    for (let next = stepAfter(shown); offer.blocked && next !== null; next = stepAfter(shown)) {
      passed.push(offer.explain);
      shown = { ...shown, step: next };
      offer = routeAction(input, entry, shown);
    }
    // With the last one passed over too the route is at its end for the day: another lift, as after
    // every step was tried, and no step marked as taken.
    const ended = offer.blocked === true;
    // The lift to push is not one to leave: its push has offers of its own.
    if (ended && activePush(input.profile)?.exercise.id === stall.exerciseId) continue;
    if (ended) {
      passed.push(offer.explain);
      const open = entry !== undefined && !started(input, entry) && input.status !== 'completed';
      offer = {
        action: open ? (varietyOffer(input, exercise, entry) ?? otherLift(input, entry)) : null,
        explain: 'No step is left for it here: change the exercise for this pattern for a block.',
      };
    }
    if (passed.length > 0) {
      offer = { ...offer, explain: [...passed, offer.explain].join(' ') };
    }
    if (offer.taken) continue;
    signals.push({
      domain: 'plateau',
      headline: route.exhausted
        ? passedOver(route)
          ? `${exercise.name}: the route is done, still stalled`
          : `${exercise.name}: every route step tried, still stalled`
        : `${exercise.name} has stalled for ${stall.exposures} exposures${
            stall.effortUnknown < stall.exposures ? ' at the prescribed effort' : ''
          }`,
      why: [
        stall.why[0] as string,
        `Route: ${describeRoute(ended ? { ...shown, exhausted: true } : shown)}.`,
        offer.explain,
      ],
      action: offer.action,
      confidence: stall.effortUnknown === 0 ? 'high' : 'medium',
      severity: route.exhausted ? 3 : 2,
      source: 'stall: route',
      exerciseId: stall.exerciseId,
    });
  }
  return signals;
}

/** Sources of the two style offers; a decline is remembered per source. */
export const STYLE_GOALS_SOURCE = 'style: goals';
export const STYLE_UNDULATING_SOURCE = 'style: undulating';

/**
 * The programming style, as an offer. A profile from before Auto existed is
 * offered it once: the goals and settings pick the style, and the card says
 * which one they point to and why. And when several lifts are stuck at a fixed
 * rep range, rotating the ranges is offered, with the research and its limits.
 * A style change rebuilds the plan, so neither is offered once a workout is
 * under way, and a style the lifter picked by hand is never second-guessed.
 */
function styleSignals(input: CoachInput): CoachSignal[] {
  if (input.status !== 'preview') return [];
  const profile = input.profile;
  const signals: CoachSignal[] = [];
  if (profile.programStyle === undefined) {
    const advice = adviseStyle(profile);
    const advised = styleInfo(advice.style);
    const current = styleInfo(profile.trainingStyle);
    const differs = advice.style !== profile.trainingStyle;
    const research = leadEvidence(advice.style);
    signals.push({
      domain: differs ? 'progression' : 'tips',
      headline: differs
        ? `Your goals point to ${advised.name}, not ${current.name}`
        : 'Your goals can pick the programming style',
      why: differs
        ? [advice.reasons[0] as string, research]
        : [
            `They point to ${advised.name}, the style you have now, and the plan follows if your goals change.`,
            research,
          ],
      action: { kind: 'style', style: 'auto', label: 'Let my goals choose' },
      confidence: 'high',
      severity: 1,
      source: STYLE_GOALS_SOURCE,
    });
  }
  const stuck = undulatingCase(profile, input.stalls ?? []);
  if (stuck.length > 0) {
    const names = stuck.slice(0, 3).map((stall) => requireExercise(stall.exerciseId).name);
    signals.push({
      domain: 'plateau',
      headline: `${stuck.length} lifts have stalled at a fixed rep range`,
      // Two lines, so the limits of the research are on the card at every experience level.
      why: [
        `${names.join(', ')}${stuck.length > names.length ? ' and more' : ''}: no better estimated max in weeks, at the prescribed effort.`,
        'Rotating the rep range built more max strength in trained lifters (Moesgaard 2022). The evidence is mixed (ACSM 2026), and nothing is given up for size.',
      ],
      action: { kind: 'style', style: 'undulating', label: 'Rotate the rep ranges' },
      confidence: 'medium',
      severity: 3,
      source: STYLE_UNDULATING_SOURCE,
    });
  }
  return signals;
}

/**
 * While a lift is pushed (Maintenance 27, item 44), the other work for its muscles holds: no offer
 * adds a set, an exercise or a drop set to a lift that trains one of them, the pushed lift
 * included, whose sets the push sets.
 */
export function addsToPushedMuscles(input: CoachInput, signal: CoachSignal): boolean {
  return signal.action?.kind === 'recalibrate' && addsToPush(input, signal.action.trigger);
}

function addsToPush(input: CoachInput, trigger: RecalibrationTrigger): boolean {
  const active = activePush(input.profile);
  if (!active) return false;
  const muscles = new Set<MuscleId>(active.exercise.primaryMuscles);
  const trains = (exerciseId: string | undefined) =>
    exerciseId !== undefined &&
    (getExercise(exerciseId)?.primaryMuscles.some((muscle) => muscles.has(muscle)) ?? false);
  const onEntry = (entryId: string) =>
    allEntries(input.workout.blocks).find((entry) => entry.id === entryId)?.exerciseId;
  if (trigger.type === 'add-exercise') {
    return muscles.has(trigger.muscle) || trains(trigger.exerciseId);
  }
  if (trigger.type === 'sets' && trigger.workingDelta > 0) return trains(onEntry(trigger.entryId));
  if (trigger.type === 'rep-range' && (trigger.workingDelta ?? 0) > 0) {
    return trains(onEntry(trigger.entryId));
  }
  if (trigger.type === 'drop-set' && trigger.on) return trains(onEntry(trigger.entryId));
  return false;
}

/** Where a push's offers come from; a new push on the same lift is asked afresh. */
/**
 * Where a push's own offers come from: to end it after falling short (each run of it its own,
 * named by its latest session), to end it at a flat pace, and each twelve-week review. Each has its
 * own Not now (the review of item 44).
 */
export function pushSource(
  kind: 'short' | 'flat' | 'review',
  since: string,
  detail: string | number = 0,
): string {
  return kind === 'review'
    ? `push: review|${since}|${detail}`
    : `push: stop|${since}|${kind}|${detail}`;
}

const PERCENT = (share: number) => {
  const value = Math.round(share * 1000) / 10;
  return `${value > 0 ? '+' : ''}${value}%`;
};

/**
 * The lift to push's own offers (Maintenance 27, item 44, docs/research/push-lift.md): to end it
 * when its pace has gone flat after six weeks, or when it fell well short two sessions running,
 * the one marker of overreaching the evidence trusts (Grandou et al. 2020); and a review every
 * twelve weeks, the length almost all the evidence covers. Each shows on a day the lift is in.
 */
function pushSignals(input: CoachInput): CoachSignal[] {
  const active = activePush(input.profile);
  if (!active || input.status === 'completed') return [];
  const { push, exercise } = active;
  const weeks = (Date.parse(input.now) - Date.parse(push.since)) / (7 * DAY_MS);
  const state = pushPace({
    readings: paceReadings(input.history, exercise.id, push.since),
    since: push.since,
    now: input.now,
    target: targetIn(push, input.profile.units),
  });
  const band =
    state.kind === 'pace'
      ? `about ${PERCENT(state.weekly)} a week (likely ${PERCENT(state.low)} to ${PERCENT(state.high)})`
      : null;
  const signals: CoachSignal[] = [];
  // Only sessions since the push began say anything of it.
  const falling = shortTwiceRunning(input.history, exercise.id, push.since);
  const flat = weeks >= PUSH_PACE.STALL_WEEKS && state.kind === 'pace' && state.high <= 0;
  const ending = 'Ending the push takes away its extra session; the lift keeps its own place.';
  if (falling || flat) {
    signals.push({
      domain: falling ? 'recovery' : 'plateau',
      headline: falling
        ? `${exercise.name} fell short two sessions running`
        : `${exercise.name} has stopped climbing`,
      why: [
        falling
          ? 'Its first working set fell well short of its target in each of its last two sessions: a fall that lasts is the one sign of overreaching the evidence trusts (Grandou et al. 2020).'
          : `After ${Math.floor(weeks)} weeks of the push, its pace is ${band ?? 'flat'}: no better than flat.`,
        ending,
      ],
      action: { kind: 'end-push', label: 'End the push' },
      confidence: 'medium',
      severity: 2,
      source: falling ? pushSource('short', push.since, falling) : pushSource('flat', push.since),
      exerciseId: exercise.id,
    });
  }
  const block = Math.floor(weeks / PUSH_PACE.REVIEW_WEEKS);
  // From twelve weeks a pace shows once there are readings enough: without one, say which.
  const unclear =
    state.kind === 'none'
      ? `No reading of it yet: the pace reads ${READING_RULE}.`
      : state.kind === 'baseline' && state.sessionsToGo > 0
        ? `Its pace needs ${state.sessionsToGo} more ${state.sessionsToGo === 1 ? 'reading' : 'readings'} of its first working set.`
        : 'Its readings do not make a pace yet.';
  if (block >= 1) {
    signals.push({
      domain: 'tips',
      headline: `${block * PUSH_PACE.REVIEW_WEEKS} weeks of pushing ${exercise.name}`,
      // Two lines, so what ending the push does is on the card at every experience level.
      why: [
        `${band ? `Its pace is ${band}.` : unclear} Almost all the evidence on pushing a lift covers ${PUSH_PACE.STALL_WEEKS} to ${PUSH_PACE.REVIEW_WEEKS} weeks.`,
        'Keep it, change the target in Settings, or end it: ending takes away its extra session, and the lift keeps its own place.',
      ],
      action: { kind: 'end-push', label: 'End the push' },
      confidence: 'medium',
      severity: 1,
      source: pushSource('review', push.since, block),
      exerciseId: exercise.id,
    });
  }
  return signals;
}

/** Where the card to move the schedule comes from. */
export const SCHEDULE_SOURCE = 'schedule move';

/**
 * The real week against the schedule (Maintenance 27, item 46, docs/research/real-week.md): four
 * complete weeks of training on one side of the schedule, or on other days, bring one card to move
 * it. It shows the weeks, the schedule and the move; the split follows the new number on the tap.
 */
/** The moved week's "too soon" check, kept while what it reads stays the same (`crowdedDays`). */
let crowdedKept: {
  refs: readonly unknown[];
  key: string;
  days: ReturnType<typeof tooSoonAhead>;
} | null = null;

/**
 * The days of the moved week whose plan would work a muscle hard well inside its window. It builds
 * the week, and the coach reads its cards each minute and at every set logged, so it is kept while
 * the profile, place, log and resets are the same objects, for the same move and hour.
 */
function crowdedDays(
  input: CoachInput,
  proposal: { weeklyFrequency: number; availableDays: readonly Weekday[] },
): ReturnType<typeof tooSoonAhead> {
  const resets = input.resets ?? null;
  const refs = [input.profile, input.location, input.history, resets, input.swaps];
  const key = `${proposal.weeklyFrequency}|${proposal.availableDays.join()}|${input.history.length}|${input.now.slice(0, 13)}|${input.focus ?? ''}`;
  if (crowdedKept?.key === key && crowdedKept.refs.every((ref, at) => ref === refs[at])) {
    return crowdedKept.days;
  }
  const moved = {
    ...input.profile,
    schedule: {
      ...input.profile.schedule,
      weeklyFrequency: proposal.weeklyFrequency,
      availableDays: [...proposal.availableDays],
    },
  };
  // The moved week in the split's best order for those days (Maintenance 38, the owner: the split
  // is reordered automatically where that is meaningfully better): the days it names are those no
  // order spares. Both read with the coach focus and the lasting swaps, as every plan of the store
  // does (the review of Maintenance 38: without the quads' focus, the card named the hamstrings and
  // glutes on a Wednesday where the week the store would build worked only the triceps too soon).
  const focus = input.focus ? createFocus(input.focus, input.now) : null;
  const swaps = input.swaps ?? [];
  const order = splitOrder({
    profile: moved,
    location: input.location,
    history: input.history,
    now: input.now,
    resets,
    focus,
    swaps,
  });
  const days = tooSoonAhead(
    plannedWorkouts(moved, input.location, input.history, input.now, resets, 'default', {
      order,
      focus,
      swaps,
    }),
    input.history,
    resets,
  );
  crowdedKept = { refs, key, days };
  return days;
}

function scheduleSignals(input: CoachInput): CoachSignal[] {
  if (input.status === 'completed') return [];
  const fit = scheduleFit(input.history, input.profile, input.now);
  if (!fit) return [];
  const { schedule } = input.profile;
  const { proposal } = fit;
  const plural = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;
  // The split follows only where the move changes it (the review of item 46).
  const moved = {
    ...input.profile,
    schedule: { ...schedule, weeklyFrequency: proposal.weeklyFrequency },
  };
  const ids = (list: readonly { id: string }[]) => list.map((template) => template.id).join();
  const follows =
    ids(splitFor(input.profile)) !== ids(splitFor(moved)) ? ', and the split follows' : '';
  const fewest =
    fit.measured !== null && fit.measured < proposal.weeklyFrequency
      ? ` (the fewest the plan sets)`
      : fit.measured !== null && fit.measured > proposal.weeklyFrequency
        ? ` (the most the plan sets)`
        : '';
  // The same check as "too soon" (Maintenance 33, proposal part 5): a day of the moved week whose
  // plan works a muscle hard well inside its window from the days before is said, never refused,
  // and said under the card, never cut with the Why lines a brief card shortens.
  const ahead = crowdedDays(input, proposal);
  const days = WEEKDAYS.filter((day) => ahead.some((item) => item.weekday === day));
  const muscles = MUSCLE_IDS.filter((muscle) =>
    ahead.some((item) => item.muscles.includes(muscle)),
  );
  // The lighter option is the "too soon" card's: with the card off in Settings, the line says the
  // days alone (the review of Maintenance 34).
  const offered =
    input.switches?.tooSoon === false
      ? ''
      : `; the coach offers a lighter option ${days.length === 1 ? 'that day' : 'those days'}`;
  const crowded =
    ahead.length > 0
      ? `On ${dayList(days)} the plan would work the ${musclesInWords(muscles)} hard again when ${muscles.length === 1 ? 'it' : 'they'} may not have recovered${offered}.`
      : '';
  return [
    {
      domain: 'coverage',
      headline:
        fit.real !== null && fit.measured !== null
          ? `You train ${plural(fit.measured)} a week, not ${schedule.weeklyFrequency}`
          : `You train on ${dayList(fit.regular)}`,
      why: [
        `Your last ${fit.weeks.length} weeks of training: ${fit.weeks.map((week) => dayList(week.days)).join('; ')}.`,
        `Your schedule: ${plural(schedule.weeklyFrequency)} a week, on ${dayList(schedule.availableDays)}. Moved: ${plural(proposal.weeklyFrequency)}${fewest}, on ${dayList(proposal.availableDays)}${follows}; Settings, Schedule, changes it any time.`,
      ],
      ...(crowded ? { footnote: crowded } : {}),
      action: {
        kind: 'schedule',
        weeklyFrequency: proposal.weeklyFrequency,
        availableDays: proposal.availableDays,
        label: 'Move the schedule',
      },
      confidence: 'medium',
      severity: 1,
      source: SCHEDULE_SOURCE,
    },
  ];
}

/** Names as words: "A", "A and B", "A, B and C". */
const andWords = (names: readonly string[]) =>
  names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/**
 * The schedule watch's one card (Maintenance 36; the approved proposal, part 2: "If it's clearly
 * worse than normal week-to-week noise, show one card with the old schedule one tap away. If not,
 * stay silent."): before a workout starts, the lifts down since the change, by about how much,
 * and the schedule before it one tap away, under the card, never cut with the Why lines. Not now
 * keeps it away for that change: its recommendation, the schedule before, is the same whatever lift
 * falls or recovers since (the review of Maintenance 36). Below a same-day recovery card, which is
 * about the workout on the screen.
 */
function scheduleWatchSignals(input: CoachInput): CoachSignal[] {
  if (input.status !== 'preview' || input.switches?.scheduleWatch === false) return [];
  const finding = scheduleWatch(
    input.scheduleMove ?? null,
    input.profile.schedule,
    input.history,
    input.now,
  );
  if (!finding) return [];
  const names = finding.lifts.map((lift) => getExercise(lift.exerciseId)?.name ?? lift.exerciseId);
  const falls = finding.lifts.map(
    (lift, at) => `${names[at]} about ${Math.round(lift.fall * 100)}%`,
  );
  const { from } = finding;
  const plural = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;
  return [
    {
      domain: 'recovery',
      headline: `${andWords(names)} down since the schedule changed`,
      why: [
        `Your first sets in the four weeks after the change on ${shortDay(finding.at)}: ${andWords(falls)} under the weeks before.`,
        `Still under after ${RULES.watchEasierDays.value} days or more without hard sets for them: more than a hard week.`,
      ],
      footnote: `The schedule before: ${plural(from.weeklyFrequency)} a week, on ${dayList(from.availableDays)}.`,
      action: {
        kind: 'schedule',
        weeklyFrequency: from.weeklyFrequency,
        availableDays: from.availableDays,
        back: true,
        label: 'Go back to it',
      },
      confidence: 'medium',
      severity: 1,
      source: `${WATCH_SOURCE}|${finding.at}`,
      untilNew: true,
    },
  ];
}

export function gatherSignals(rawInput: CoachInput): CoachSignal[] {
  const policy = rawInput.policy ?? coachingPolicy(rawInput.profile.experience);
  // Stalls are read once: the plateau routes and the style offer both start from them.
  const input: CoachInput = {
    ...rawInput,
    stalls: rawInput.stalls ?? detectStalls(rawInput.history, rawInput.profile, policy),
  };
  const signals = [
    ...safetySignals(input),
    ...unfinishedSignals(input),
    ...saveSignals(input),
    ...recoverySignals(input),
    ...plateauSignals(input, policy),
    ...varietySignals(input, new Set((input.stalls ?? []).map((stall) => stall.exerciseId))),
    ...styleSignals(input),
    ...strategySignals(input),
    ...progressionSignals(input),
    ...restSignals(input),
    ...coverageSignals(input),
    ...goalsTimeSignals(input),
    ...scheduleSignals(input),
    ...scheduleWatchSignals(input),
    ...tipSignals(input),
    ...pushSignals(input),
  ]
    // A kind of card the lifter turned off in Settings (Maintenance 34).
    .filter(
      (signal) =>
        input.switches?.tooSoon !== false ||
        !(signal.source === TOO_SOON_SOURCE || signal.source.startsWith(`${TOO_SOON_SOURCE}|`)),
    )
    .filter((signal) => !addsToPushedMuscles(input, signal))
    .filter((signal) => !addsWork(signal) || !offPlanToday(input))
    .filter((signal) => !restToday(input) || !changesToday(signal));
  return inDeloadWeek(input) ? signals.filter((signal) => !pushesForMore(signal)) : signals;
}

const CONFIDENCE_RANK = { high: 3, medium: 2, low: 1 } as const;

/**
 * Picks the one card: highest-priority domain first, then severity, then whether it has
 * something to tap, then confidence. The coach talks only about the workout on the screen
 * (Maintenance 21): a note about a lift that is not in it waits for a day that has it, while
 * notes about the whole day, week or programme always count.
 */
export function conductCoach(input: CoachInput): CoachCard | null {
  const policy = input.policy ?? coachingPolicy(input.profile.experience);
  const today = new Set(allEntries(input.workout.blocks).map((entry) => entry.exerciseId));
  const all = gatherSignals(input).filter(
    (signal) =>
      (signal.exerciseId === undefined || today.has(signal.exerciseId)) &&
      !isDeclined(input.declines, signal, input.now) &&
      !isAccepted(input.accepted, signal) &&
      !isSetAside(input.accepted, signal) &&
      !overCardLimits(input, signal),
  );
  const signals = policy.hideObvious ? all.filter((signal) => !signal.obvious) : all;
  if (signals.length === 0) return null;
  const ranked = [...signals].sort(
    (a, b) =>
      DOMAIN_PRIORITY.indexOf(a.domain) - DOMAIN_PRIORITY.indexOf(b.domain) ||
      b.severity - a.severity ||
      Number(b.action !== null) - Number(a.action !== null) ||
      CONFIDENCE_RANK[b.confidence] - CONFIDENCE_RANK[a.confidence] ||
      a.headline.localeCompare(b.headline),
  );
  const winner = ranked[0] as CoachSignal;
  return {
    signal: { ...winner, why: winner.why.slice(0, policy.whyLines) },
    considered: all.length,
    domains: [...new Set(signals.map((signal) => signal.domain))],
    policy,
  };
}
