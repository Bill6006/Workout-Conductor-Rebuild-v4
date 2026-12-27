import { dropSetWeight } from './dropSet';
import {
  CHECK_IN_ITEMS,
  REST_TODAY,
  illnessOf,
  readCheckIn,
  worseWords,
  type CheckInRead,
} from '../readiness/checkIn';
import { RULES } from '../rules/ruleTable';
import { allExercises, requireExercise } from '../../catalog/exercises/catalog';
import { holdById, targetText } from '../workout/setText';
import type { CatalogExercise, Joint, TrainingRole } from '../../catalog/exercises/exerciseSchema';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { localDayKey, localWeekday } from '../../core/time/localDate';
import { MUSCLE_IDS, muscleName, muscleVerb, type MuscleId } from '../../catalog/muscles/muscles';
import { rankAlternatives, type AlternativeResult } from '../alternatives/rankAlternatives';
import {
  PAIN_FLAGS,
  blocksCandidate,
  checkExerciseFit,
  checkWorkoutConflicts,
  isBlocked,
  type ConflictContext,
} from '../conflicts/conflictEngine';
import { preferredIdsOf } from '../conflicts/context';
import { CATCH_UP, offPlanFloor, type CatchUpSpec } from '../planning/catchUp';
import { choiceMinutes, expectedLength, isShortDay } from '../planning/expectedLengths';
import { copyOrder } from '../planning/orderKept';
import { labelsToday, physiqueChange, stillReason } from '../workout/physiqueDay';
import { priorityLine, withPriorityLine } from '../workout/todaysPriorities';
import { physiqueEmphasis } from '../volume/physique';
import { parsePushLine, pushDay, pushRir } from '../planning/pushLift';
import {
  estimateWorkout,
  generalWarmupMinutes,
  planLength,
  resolveTargetMinutes,
  type SetDonePredicate,
} from '../duration/duration';
import type { PersonalPace } from '../duration/trainingTime';
import { fitWeight, loadingFor, nudge, stepFloor, type Loading } from '../loading/loading';
import {
  BACK_OFF,
  backOffLoad,
  backOffLoadAfter,
  backOffCap,
  backOffRir,
  backOffStepped,
  backOffsReplayed,
  backOffsSuit,
  ownRepsOf,
  owedBackOffLoads,
  ranOnTopSet,
  carriesDayRir,
  effortRir,
  mainLiftTarget,
  topSetLoad,
  topSetRead,
  topSetRir,
  withBackOffs,
} from '../progression/backOffs';
import { weightStep } from '../plateMath/plateMath';
import {
  applyProgression,
  capTarget,
  entryPushedToEffort,
  extraRepsFor,
  loadAtMoreReserve,
  rampWeights,
  recommendNextTarget,
  summarizeProgression,
  type NextTarget,
} from '../progression/progression';
import {
  MOST_SETS,
  buildSets,
  easyWarmupReps,
  prescribeFor,
  rampRoom,
  rampSetsFor,
  restCategory,
  rirFloor,
  type Prescription,
  type RampContext,
} from '../progression/roles';
import { atOwnCount, withTrials } from '../progression/ownSettings';
import { barWeightFor, hasNoLoad } from '../progression/startingLoad';
import { interpretFatigue } from '../recovery/fatigue';
import {
  holdsOpenLift,
  isOpenLift,
  moveEdges,
  moveNames,
  postponeBehind,
  postponeRefusal,
  rowsWaitingOn,
  type PostponeRefusal,
} from '../workout/sequence';
import { precedingWorkToday } from '../recovery/sessionContext';
import { workoutDay } from '../volume/lastDays';
import { withOrderLines } from '../workoutGenerator/orderLines';
import { settleGiven } from '../workoutGenerator/physiqueMove';
import { fewerPlacedOn, setsPlacedOn, withPhysiqueLines } from '../workoutGenerator/physiquePlace';
import { setsIn, spares } from '../workoutGenerator/physiqueSpare';
import { giveAsked, takesAsked } from '../workoutGenerator/setGiven';
import { liftSets, shiftLeftOut, shiftSettled, toldSettled } from '../volume/physiqueShift';
import { DELOAD_LOAD_SCALE, DELOAD_RIR_DELTA } from '../planning/deload';
import {
  closeAtLogged,
  deloadReason,
  extraBase,
  generateWorkout,
  physiqueAskedAgain,
  type GenerationInput,
  isPaceLine,
  paceReason,
  pushedPrescription,
  setFloor,
  mainLiftName,
  prescriptionForDay,
  rampContextFor,
  builtCatchUp,
  catchUpHold,
  exercisesCount,
  musclesInWords,
  restingInPlan,
  sessionConflictContext,
  sessionWork,
  targetAtPlace,
  warmupNote,
  type GenerationConstraints,
  type KeptEntry,
  type PrescriptionAdjustment,
  dayRirFloor,
  withCatchUpLines,
  offPlanSpec,
  emptiedLayoutsFor,
  marksOfDay,
  offerKey,
  withSwapLines,
  carryGate,
  type CarryGate,
  movedToCome,
  notHandedOn,
  dropCarried,
  dropGiven,
  entryValue,
  holdsCarry,
  sayCarried,
  spareReading,
} from '../workoutGenerator/generate';
import {
  allEntries,
  fewerGiven,
  givenOn,
  isStopped,
  markGiven,
  pushMarkOf,
  keepsTheEase,
  stoppedBefore,
  roundsOf,
  roundsRun,
  withoutEase,
  withoutHandTargets,
  withoutStops,
  workingSets,
  type DurationChoice,
  type EmptiedPlan,
  type EntryProgression,
  type GeneratedWorkout,
  type ManualEdits,
  type ProgressionMode,
  type RackNote,
  type PlaceGiven,
  type SetPrescription,
  type SplitOrder,
  type WorkoutBlock,
  type WorkoutEntry,
} from '../workout/types';
import { composeSummary, diffWorkouts, type SummaryInput } from './diff';
import { TRIGGER_REGISTRY, jointLabel } from './triggers';
import type {
  CompletedWork,
  MaxHeldBy,
  MaxOutcome,
  Postponed,
  Readiness,
  RecalibrationRequest,
  RecalibrationResult,
  RecalibrationScope,
  SessionConstraints,
  TriggerType,
} from './types';

/**
 * The central Recalibration Engine. Every change to a workout after it is
 * generated goes through `recalibrate`: one typed request in, one result out.
 *
 * Scope is decided here, never by a screen:
 * - local: one exercise changes (replace, busy station, pain, skip, pin, reps
 *   far from target, target weight). Everything else stays byte-for-byte.
 * - partial: the remaining workout is rebuilt around logged and locked work
 *   (readiness, resume, finish early, harder or easier, exact end time, and
 *   any full trigger once the workout has started or something is locked).
 * - full: nothing has started and nothing is locked, so the generator runs
 *   again with the session's constraints.
 *
 * The engine is pure: it never mutates the request. A failed or invalid
 * rebuild returns `ok: false` with the previous workout so the caller can keep
 * it, which is the rollback.
 */

const LOCAL_TRIGGERS = new Set<TriggerType>([
  'equipment-busy',
  'replace',
  'skip',
  'pain',
  'uncomfortable',
  'pin',
  'performance',
  'target-weight',
  'max',
  'add-exercise',
  'sets',
  'add-warmup',
  'rep-range',
  'reorder',
  'split-superset',
  'drop-set',
  'rest-adjust',
]);
const PARTIAL_TRIGGERS = new Set<TriggerType>([
  'readiness',
  'resume',
  'finish-early',
  'intensity',
  'bad-start',
  'end-by',
]);
const LONG_INTERRUPTION_SECONDS = 20 * 60;
/** Targets whose load is read from an estimate for a rep range, not from the lift's own sets. */
export const ESTIMATED_MODES: ReadonlySet<ProgressionMode> = new Set([
  'start',
  'estimate',
  'return',
]);
/** One exercise never carries more working sets than this in a session, however the sets are added. */
export const MAX_WORKING_SETS = 8;
const MIN_REMAINING_MINUTES = 5;
const FAR_FROM_TARGET_REPS = 3;
const TECHNIQUE_LABEL = { supersets: 'Supersets', dropSets: 'Drop sets', circuits: 'Circuits' };

export function emptyConstraints(): SessionConstraints {
  return {
    busyEquipment: [],
    postponed: [],
    avoidExerciseIds: [],
    painJoints: [],
    endBy: null,
    deload: null,
    focus: null,
    readiness: null,
    intensity: 0,
  };
}

export function emptyCompleted(): CompletedWork {
  return { startedAt: null, elapsedSeconds: 0, currentEntryId: null, sets: [] };
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export function hasStarted(completed: CompletedWork): boolean {
  return completed.startedAt !== null || completed.elapsedSeconds > 0 || completed.sets.length > 0;
}

/**
 * Whether a lift stays through a rebuild as the lifter's pick does: locked or pinned, or in a
 * catch-up or a second workout, one that came in for another (for comfort or pain, at a place): the
 * day's slots are laid out with the plan, and a slot may have no lift of its own movement to take it
 * again (the thirteenth review of round M). Every rebuild reads it, the plan's scope and the day's
 * settings too (the fourteenth: a length picked left it out, "Make it easier" passed it over).
 */
function keptAsPicked(
  entry: WorkoutEntry,
  request: Pick<RecalibrationRequest, 'constraints' | 'workout'>,
): boolean {
  if (entry.locked || entry.pinned) return true;
  if (entry.replacedFrom === undefined || isStopped(entry)) return false;
  return offPlanSpec(request.constraints, request.workout) !== null;
}

export function scopeFor(request: RecalibrationRequest): RecalibrationScope {
  const type = request.trigger.type;
  if (LOCAL_TRIGGERS.has(type)) return 'local';
  if (PARTIAL_TRIGGERS.has(type)) return 'partial';
  // The full session, or the catch-up again, is another plan: built whole, nothing of the one before
  // kept in a place of its own (the second review of round M: a swap made on the catch-up took a
  // slot of the full session). So is the plan a save gives in place of the day's offer (the third
  // review: today ticked, a swap on the catch-up took a slot of the split's session).
  if ((type === 'session-kind' || request.offerChanged) && !hasStarted(request.completed)) {
    return 'full';
  }
  // A day off the plan with a slot the lifter's change closed keeps its layout: built whole, it would
  // lay the slot out again (the seventeenth review of round M).
  if ((request.constraints.closedSlots?.length ?? 0) > 0) return 'partial';
  const anyLocked =
    request.lockedEntryIds.length > 0 ||
    allEntries(request.workout.blocks).some((entry) => keptAsPicked(entry, request));
  return hasStarted(request.completed) || anyLocked ? 'partial' : 'full';
}

export function recalibrate(request: RecalibrationRequest): RecalibrationResult {
  const started = nowMs();
  const scope = scopeFor(request);
  const evaluated = [...TRIGGER_REGISTRY[request.trigger.type].evaluating];
  try {
    // A hard start's ease lies over the plan (Maintenance 26, the sixth pass of item 42): the change
    // is made to the plan under it, and the ease is laid again over what the change leaves.
    const shown = request.workout;
    // The day's floor lies over the ease as the ease over the plan: taken off first, laid again last.
    const bare = underTheEase(underTheFloor(shown, request.completed), request.completed);
    const plain = bare === shown ? request : { ...request, workout: bare };
    const layer: Layer = {
      shown,
      finish: (workout, constraints) => {
        const picked = lighterPickedUp(workout, plain, constraints);
        const held = heldCarry(picked, plain, constraints);
        // A set moved for the Physique Goal, as the change leaves the two lifts (`movesSettled`).
        const settled = shiftSettled(picked, movesSettled(held, plain));
        return easeLaid(toldSettled(picked, settled), plain, constraints);
      },
    };
    const outcome = physiqueAgain(plain, execute(plain, scope, layer), scope);
    const constraints = outcome.constraints;
    const next = heldToTheDay(layer.finish(outcome.workout, constraints), request, constraints);
    markEmptied(constraints, request, next);
    // The time and the lines say what the plan now holds, eased or given back.
    if (next !== outcome.workout || bare !== shown) {
      refresh(
        next,
        { ...plain, duration: outcome.duration, constraints },
        constraints,
        outcome.warmup,
      );
    }
    const context = contextFor(request, constraints);
    // Judged by the day's settings as the change leaves them: the way back to an emptied catch-up
    // or second workout is the catch-up again (the fifteenth review of round M).
    validateWorkout(next, { ...request, constraints }, context);
    const changes = diffWorkouts(shown, next);
    const { trigger } = request;
    const summary = composeSummary({
      prefix: outcome.prefix,
      headline: outcome.headline,
      unchanged: outcome.unchanged,
      ...(trigger.type === 'profile' && trigger.physique ? physiqueSaved(request, next) : {}),
      previous: shown,
      next,
      changes,
      notes: weeksSetsWait(shown, outcome.workout, next)
        ? [...(outcome.notes ?? []), CARRY_HELD]
        : outcome.notes,
    });
    const workout: GeneratedWorkout = {
      ...next,
      id: request.workout.id,
      // A line about a kept swap says only what is still true of this workout.
      explanation: {
        ...next.explanation,
        reasons: withSwapLines(
          next.explanation.reasons,
          next.blocks,
          request.swaps ?? [],
          preferredIdsOf(request.profile),
        ),
      },
      recalibration: {
        version: request.workout.recalibration.version + 1,
        lastTrigger: request.trigger.type,
      },
    };
    return {
      ok: true,
      scope,
      workout,
      duration: outcome.duration,
      constraints,
      changes,
      summary,
      evaluated,
      durationMs: Math.round((nowMs() - started) * 10) / 10,
      ...(outcome.max ? { max: outcome.max } : {}),
      ...(outcome.maxHeldBy ? { maxHeldBy: outcome.maxHeldBy } : {}),
    };
  } catch (error) {
    return {
      ok: false,
      scope,
      error: error instanceof Error ? error.message : 'Recalibration failed.',
      workout: request.workout,
      durationMs: Math.round((nowMs() - started) * 10) / 10,
    };
  }
}

/** The conflict context for this request with the session's constraints applied. */
export function contextFor(
  request: Pick<RecalibrationRequest, 'profile' | 'location'>,
  constraints: SessionConstraints,
): ConflictContext {
  return sessionConflictContext(request.profile, request.location, {
    excludeExerciseIds: constraints.avoidExerciseIds,
    painJoints: constraints.painJoints,
  });
}

interface Outcome {
  workout: GeneratedWorkout;
  constraints: SessionConstraints;
  duration: DurationChoice;
  prefix?: string;
  headline?: string;
  /** The headline when the change leaves the workout as it was. */
  unchanged?: string;
  notes: string[];
  /** A max entered: what it did to the lift today (Maintenance 25). */
  max?: MaxOutcome;
  maxHeldBy?: MaxHeldBy;
  /** The general warm-up a rebuild after a pause set: the time counts it once the ease is laid. */
  warmup?: number;
}

/**
 * A hard start's ease as a layer over the plan (Maintenance 26, the sixth pass of item 42): the
 * workout as the lifter sees it, and what the day lays over a plan made under it. A change returns
 * the plan, never the plan laid over: one whose words say what was eased reads them off `finish`.
 */
interface Layer {
  shown: GeneratedWorkout;
  finish: (workout: GeneratedWorkout, constraints: SessionConstraints) => GeneratedWorkout;
}

function cloneConstraints(constraints: SessionConstraints): SessionConstraints {
  return {
    busyEquipment: [...constraints.busyEquipment],
    postponed: (constraints.postponed ?? []).map((item) => ({
      exerciseId: item.exerciseId,
      after: [...item.after],
      ...(item.was ? { was: [...item.was] } : {}),
    })),
    avoidExerciseIds: [...constraints.avoidExerciseIds],
    painJoints: [...constraints.painJoints],
    // Each report keeps its exercise through every later change (the review of item 45).
    ...(constraints.painReports
      ? { painReports: constraints.painReports.map((report) => ({ ...report })) }
      : {}),
    endBy: constraints.endBy,
    readiness: constraints.readiness ? { ...constraints.readiness } : null,
    ...(constraints.checkInAfterStart ? { checkInAfterStart: true as const } : {}),
    ...(constraints.checkInAt ? { checkInAt: constraints.checkInAt } : {}),
    intensity: constraints.intensity,
    ...(constraints.badStart ? { badStart: true } : {}),
    ...(constraints.lighter ? { lighter: [...constraints.lighter] } : {}),
    deload: constraints.deload ? { ...constraints.deload } : null,
    focus: constraints.focus ?? null,
    ...(constraints.catchUp !== undefined ? { catchUp: cloneSpec(constraints.catchUp) } : {}),
    ...(constraints.fullSession ? { fullSession: true } : {}),
    ...(constraints.emptied ? { emptied: constraints.emptied.map((plan) => ({ ...plan })) } : {}),
    ...(constraints.closedSlots ? { closedSlots: [...constraints.closedSlots] } : {}),
    ...(constraints.swappedAway ? { swappedAway: [...constraints.swappedAway] } : {}),
    ...(constraints.leftOut ? { leftOut: constraints.leftOut.map((lift) => ({ ...lift })) } : {}),
    // The week's need the plan was made with goes with it through every change (Maintenance 34).
    ...(constraints.carry ? { carry: { ...constraints.carry } } : {}),
    ...(constraints.carryAsked ? { carryAsked: { ...constraints.carryAsked } } : {}),
    // So does the split's order (Maintenance 38), until a change holds the day at another template.
    ...(constraints.splitOrder ? { splitOrder: copyOrder(constraints.splitOrder) } : {}),
    // The day's own choices a saved workout loaded keeps aside go with it through every change (the
    // twenty-third review of round M).
    ...(constraints.dayChoices
      ? {
          dayChoices: {
            ...(constraints.dayChoices.catchUp !== undefined
              ? { catchUp: cloneSpec(constraints.dayChoices.catchUp) }
              : {}),
            ...(constraints.dayChoices.fullSession ? { fullSession: true } : {}),
            ...(constraints.dayChoices.emptied
              ? { emptied: constraints.dayChoices.emptied.map((plan) => ({ ...plan })) }
              : {}),
          },
        }
      : {}),
  };
}

/** A lift the lifter left out today, once, by the latest reason (`SessionConstraints.leftOut`). */
function noteLeftOut(
  constraints: SessionConstraints,
  exerciseId: string,
  why: 'skip' | 'comfort',
  more: { before?: string[]; cameFor?: string } = {},
): void {
  const others = (constraints.leftOut ?? []).filter((lift) => lift.exerciseId !== exerciseId);
  constraints.leftOut = [...others, { exerciseId, why, ...more }];
}

function cloneSpec(spec: CatchUpSpec | null): CatchUpSpec | null {
  return spec
    ? {
        ...spec,
        muscles: spec.muscles.map((item) => ({ ...item })),
        sitOut: [...spec.sitOut],
      }
    : null;
}

type ShownBefore = NonNullable<ManualEdits['from']>;

/** What a lift showed before each kind of change by hand: the first of a kind stands (`ownMark`). */
function shownBefore(entry: WorkoutEntry, now: ShownBefore): Pick<ManualEdits, 'from'> {
  return { from: { ...now, ...entry.manual?.from } };
}

/**
 * What it showed, once a coach's card changed it for the day: the sets the card put on are shown as the
 * plan's are, and with a range of the card's the day says nothing of the lifter's. A card tapped in three
 * sessions had become a setting of theirs.
 */
function shownWithCard(
  { manual }: WorkoutEntry,
  sets: number,
  range: boolean,
): Pick<ManualEdits, 'from'> {
  if (!manual?.from) return {};
  const from = { ...manual.from };
  if (from.sets !== undefined) from.sets += sets;
  if (range) delete from.reps;
  return { from };
}

function cloneSet(set: SetPrescription): SetPrescription {
  return { ...set, targetReps: [set.targetReps[0], set.targetReps[1]] };
}

function cloneWorkout(workout: GeneratedWorkout): GeneratedWorkout {
  return {
    ...workout,
    duration: { ...workout.duration },
    musclePriorities: workout.musclePriorities.map((priority) => ({ ...priority })),
    ...(workout.ownPriorities
      ? { ownPriorities: workout.ownPriorities.map((priority) => ({ ...priority })) }
      : {}),
    blocks: workout.blocks.map((block) => ({
      ...block,
      entries: block.entries.map((entry) => ({
        ...entry,
        sets: entry.sets.map(cloneSet),
        chosenFor: [...entry.chosenFor],
      })),
    })),
    warmup: { ...workout.warmup, rampEntryIds: [...workout.warmup.rampEntryIds] },
    explanation: {
      ...workout.explanation,
      reasons: [...workout.explanation.reasons],
      fittingSteps: [...workout.explanation.fittingSteps],
      time: { ...workout.explanation.time },
    },
    compromises: [...workout.compromises],
    recalibration: { ...workout.recalibration },
  };
}

interface Classified {
  frozenIds: Set<string>;
  lockedIds: Set<string>;
  isDone: SetDonePredicate;
}

function classify(request: RecalibrationRequest): Classified {
  const doneKeys = new Set(request.completed.sets.map((set) => `${set.entryId}:${set.setIndex}`));
  const frozenIds = new Set(request.completed.sets.map((set) => set.entryId));
  const lockedIds = new Set<string>(request.lockedEntryIds);
  for (const entry of allEntries(request.workout.blocks)) {
    if (keptAsPicked(entry, request)) lockedIds.add(entry.id);
  }
  if (request.currentEntryId) lockedIds.add(request.currentEntryId);
  return {
    frozenIds,
    lockedIds,
    isDone: (entryId, setIndex) => doneKeys.has(`${entryId}:${setIndex}`),
  };
}

function keptEntries(
  request: RecalibrationRequest,
  classified: Classified,
  context: ConflictContext,
  trimmable: ReadonlySet<string> = new Set(),
): KeptEntry[] {
  const among = allEntries(request.workout.blocks);
  return (
    among
      .filter((entry) => classified.frozenIds.has(entry.id) || classified.lockedIds.has(entry.id))
      .map((entry) => ({
        entry,
        frozen: classified.frozenIds.has(entry.id),
        fits: !isBlocked(checkExerciseFit(requireExercise(entry.exerciseId), context)),
      }))
      // A locked pick that no longer fits the place or the joint cannot be performed, so it is rebuilt.
      .filter((kept) => kept.frozen || kept.fits)
      // Logged work that cannot go on here stays as history, and the rest of it is replaced.
      .map(({ entry, frozen, fits }) =>
        frozen && !fits
          ? { entry, frozen, closed: true, among }
          : { entry, frozen, ...(trimmable.has(entry.id) ? { trimmable: true } : {}) },
      )
  );
}

interface RebuildOptions {
  choice: DurationChoice;
  constraints: SessionConstraints;
  resume?: boolean;
  /** Kept lifts fitted to the time like lifts not begun (`settleKept`). */
  trimmable?: ReadonlySet<string>;
  /**
   * Every lift but those the Physique Goal changed is kept, and only its slots open (`physiqueAgain`), in
   * the minutes the day took, before the change or after it: a lift left out leaves its own to what comes
   * back for it.
   */
  held?: number;
}

/**
 * A change with what the Physique Goal has in the day asked again. A rebuild asks for it itself
 * (`withPlaces`); a change made in place, a lift skipped or swapped or a count set by hand, left it as it
 * was planned, and a muscle that had given its spare sets ended the day short of its week
 * (`physiqueAskedAgain`). A set more by hand leaves none short, and the day as the lifter has it: asked
 * again, a chin-up given a fifth set lost the one the curl had given it.
 */
function physiqueAgain(
  request: RecalibrationRequest,
  outcome: Outcome,
  scope: RecalibrationScope,
): Outcome {
  const workout = toldSettled(request.workout, shiftLeftOut(request.workout, outcome.workout));
  const { trigger } = request;
  const was = setsIn(request.workout.blocks, requireExercise);
  const is = setsIn(workout.blocks, requireExercise);
  if (
    scope !== 'local' ||
    ('workingDelta' in trigger && (trigger.workingDelta ?? 0) > 0) ||
    !workout.physiqueShift ||
    MUSCLE_IDS.every((muscle) => is(muscle) === was(muscle))
  ) {
    return workout === outcome.workout ? outcome : { ...outcome, workout };
  }
  const { constraints, duration } = outcome;
  const minutes = [request.workout, workout].map((day) => day.duration.estimatedMinutes);
  return {
    ...outcome,
    workout: rebuild({ ...request, workout, constraints, duration }, 'partial', {
      choice: duration,
      constraints,
      held: Math.max(...minutes),
    }),
  };
}

/**
 * The rows of a day changed in place as it had them, by hand or behind busy equipment. A lift that came
 * back stands where the one in its slot stood, whose id it has, and one whose slot was empty behind the
 * row the plan has before it.
 */
function inTheirOrder(rows: WorkoutBlock[], day: readonly WorkoutBlock[]): WorkoutBlock[] {
  const had = allEntries(day);
  let behind = -1;
  const placed = rows.map((row) => {
    const at = had.findIndex((one) => row.entries.some(({ id }) => id === one.id));
    if (at >= 0) behind = at;
    return { row, at: behind };
  });
  return placed.sort((a, b) => a.at - b.at).map(({ row }) => row);
}

/**
 * The places of a day whose lift is still in it. One the lifter left out is over: asked again, the cable
 * raise they had skipped came back as a band raise.
 */
function placesStanding(workout: GeneratedWorkout): PlaceGiven[] {
  const standing = new Set(allEntries(workout.blocks).map(({ slot }) => slot));
  return (workout.places ?? []).filter((place) => standing.has(place.to ?? place.slot));
}

/**
 * What saving another Physique Goal says of today's workout: before what changed of it, or where
 * nothing did, why. The day is planned again, and what changes is not always the goal's: one the goal
 * before had changed goes back to the goals' own plan, and a set or a swap of the lifter's is planned
 * again with the rest. Said as "Today's workout" alone, both stood over "No change" for the new goal.
 */
function physiqueSaved(
  { workout: before, completed, profile }: RecalibrationRequest,
  workout: GeneratedWorkout,
): Pick<SummaryInput, 'prefix' | 'unchanged' | 'movesSets'> {
  const saved = 'Physique goal saved.';
  const changed = physiqueChange(workout, physiqueEmphasis(profile)) !== null;
  const reason = stillReason(workout.physiqueStill);
  const same = !changed
    ? ''
    : hasStarted(completed)
      ? ': it is already under way'
      : ': this goal asks the same of it';
  // The day the goals alone give: with a goal, as its plan says, and with none, where nothing of the one
  // before stands in it.
  const own = !changed && !(workout.physiqueStill ? workout.physiqueToday : workout.physiqueShift);
  const had = before.physiqueToday !== undefined && !before.physiqueStill;
  const planned = own && had ? 'Today is back to your goals’ own plan' : 'Today’s workout';
  const again = own && !had && workout.physiqueStill;
  return {
    prefix: again
      ? `${saved} It changes nothing today, but the day was planned again`
      : `${saved} ${planned}`,
    movesSets: true,
    unchanged: reason
      ? `${saved} No change today: ${reason}`
      : `${saved} Today’s workout stays the same${same}.`,
  };
}

/** The lifts of a day the Physique Goal changed, but for one the lifter has made their own since. */
function thePhysiques(workout: GeneratedWorkout): WorkoutEntry[] {
  const lifts = workout.physiqueShift?.lifts ?? {};
  return allEntries(workout.blocks).filter(
    (entry) =>
      lifts[entry.exerciseId] !== undefined &&
      entry.manual === undefined &&
      entry.replacedFrom === undefined,
  );
}

/** "Make it harder" or "easier" in force: one set more or fewer, a rep less or more in reserve. */
function intensityAdjust(level: number): PrescriptionAdjustment | undefined {
  const sign = Math.sign(level);
  return sign === 0 ? undefined : { sets: sign, rir: -sign, restFactor: 1 };
}

/** A hard start (Maintenance 26, item 42): the low check-in's treatment, a set fewer and a rep more in reserve. */
const HARD_START: PrescriptionAdjustment = { sets: -1, rir: 1, restFactor: 1 };

/**
 * The lighter option of the "too soon" card (Maintenance 33, the owner's decision 2): on the
 * muscle's lifts a set fewer above the floor and a rep more in reserve at the same load, a rep
 * fewer (proposal part 2: "keep the load and add a rep in reserve or drop a set"; Robinson 2024:
 * strength gains were similar whether sets stopped closer to failure or further from it). The card
 * says the loads are kept, and they are (the first review of Maintenance 33: the hard start's ease
 * took the loads down).
 */
const LIGHTER = { sets: 1, rir: 1 } as const;

/** Whether two of the day's adjustments ask the same of the lifts still to come. */
function sameAdjust(
  a: PrescriptionAdjustment | undefined,
  b: PrescriptionAdjustment | undefined,
): boolean {
  return (
    (a?.sets ?? 0) === (b?.sets ?? 0) &&
    (a?.rir ?? 0) === (b?.rir ?? 0) &&
    (a?.restFactor ?? 1) === (b?.restFactor ?? 1) &&
    dayRirFloor(a) === dayRirFloor(b)
  );
}

/**
 * How the day is going: a check-in's adjustment, and a hard start's (docs/research/bad-start.md).
 * Both say the day is harder than planned, so together they take the larger of each part, never
 * both: a low check-in and a hard start leave one set fewer and one rep more in reserve.
 */
function feltAdjust(constraints: SessionConstraints): PrescriptionAdjustment | undefined {
  const checkIn = constraints.readiness ? readinessAdjustment(constraints.readiness) : undefined;
  if (!constraints.badStart) return checkIn;
  if (!checkIn) return HARD_START;
  return {
    sets: Math.min(checkIn.sets, HARD_START.sets),
    rir: Math.max(checkIn.rir, HARD_START.rir),
    restFactor: Math.max(checkIn.restFactor, HARD_START.restFactor),
    ...(checkIn.rirFloor !== undefined ? { rirFloor: checkIn.rirFloor } : {}),
  };
}

/** "Make it harder" or "easier" in force, with how the day is going on top. */
function withIntensity(
  constraints: SessionConstraints,
  felt: PrescriptionAdjustment | undefined,
): PrescriptionAdjustment | undefined {
  const harder = intensityAdjust(constraints.intensity);
  if (!harder) return felt;
  if (!felt) return harder;
  return {
    sets: harder.sets + felt.sets,
    rir: harder.rir + felt.rir,
    restFactor: harder.restFactor * felt.restFactor,
    ...(felt.rirFloor !== undefined ? { rirFloor: felt.rirFloor } : {}),
  };
}

/**
 * The day's adjustments the plan is built with (Maintenance 24, docs/research/effort-setting.md):
 * "Make it harder" or "easier", and a check-in's own on top. Every rebuild of the rest of the
 * workout applies them, as the button and the check-in do. A hard start is no part of them since
 * the sixth pass of item 42: its ease is laid over the plan (`easeTheRest`), so a rebuild works on
 * the plan under it and can neither lose the ease nor ease a lift twice.
 */
export function dayAdjust(constraints: SessionConstraints): PrescriptionAdjustment | undefined {
  return withIntensity(
    constraints,
    constraints.readiness ? readinessAdjustment(constraints.readiness) : undefined,
  );
}

/** The day's adjustments as the lifter sees them: the plan's, with a hard start's ease over it. */
function shownAdjust(constraints: SessionConstraints): PrescriptionAdjustment | undefined {
  return withIntensity(constraints, feltAdjust(constraints));
}

function minutesUntil(iso: string, from: string): number | null {
  const minutes = (Date.parse(iso) - Date.parse(from)) / 60000;
  return Number.isFinite(minutes) ? minutes : null;
}

/**
 * The minutes the rest of a session has (Maintenance 25): to an end time set, or, under way, the
 * chosen length less the time done; as a rebuild fits the plan to them. Null before the start.
 */
function minutesLeft(
  request: Pick<
    RecalibrationRequest,
    'completed' | 'duration' | 'profile' | 'timestamp' | 'workout'
  >,
  constraints: SessionConstraints,
): number | null {
  if (constraints.endBy) {
    const left = minutesUntil(constraints.endBy, request.timestamp);
    if (left !== null) return Math.max(MIN_REMAINING_MINUTES, Math.round(left));
  }
  if (!hasStarted(request.completed)) return null;
  const full = planLength(
    request.duration,
    request.profile.schedule.typicalDurationMinutes,
    request.workout.templateId,
  );
  return Math.max(MIN_REMAINING_MINUTES, Math.round(full - request.completed.elapsedSeconds / 60));
}

/** The changes by which the lifter's own hand takes a lift out of the plan. */
const BY_HAND = new Set<TriggerType>(['skip', 'uncomfortable', 'pain']);

/**
 * Marks today's catch-up or second workout the lifter's own change emptied (the eighteenth to
 * twentieth reviews of round M): its last lift gone by the lifter's hand, skipped or left out for
 * comfort or pain, the plan known by its offer and its layout, the offer's own or the split's own
 * day a place with no lift for the offer put in its place (`emptied`). A place with no lift for what
 * was left leaves no mark: another place may have one (the fifth review). Each mark holds through
 * the full session and back, whose plan is the split's own, of no offer marked; lifts back in that
 * plan end it, and a plan of another offer or layout leaves it as it is (the twentieth review: a trip
 * to a place that read another offer, or laid out another plan, ended the mark, and the plan the
 * lifter emptied came back whole).
 */
function markEmptied(
  constraints: SessionConstraints,
  request: RecalibrationRequest,
  next: GeneratedWorkout,
): void {
  const offer = offerKey(constraints);
  const marked = constraints.emptied ?? [];
  const isThis = (plan: EmptiedPlan) => plan.offer === offer && plan.layout === next.templateId;
  // A day of the plan never comes to nothing: the change that would empty it is refused.
  if (allEntries(next.blocks).length > 0) {
    if (!marked.some(isThis)) return;
    const others = marked.filter((plan) => !isThis(plan));
    if (others.length > 0) constraints.emptied = others;
    else delete constraints.emptied;
  } else if (BY_HAND.has(request.trigger.type) && !marked.some(isThis)) {
    constraints.emptied = [...marked, { offer, layout: next.templateId }];
  }
}

function rebuild(
  request: RecalibrationRequest,
  scope: RecalibrationScope,
  options: RebuildOptions,
): GeneratedWorkout {
  const { choice, constraints } = options;
  const context = contextFor(request, constraints);
  const classified = classify(request);
  const { held } = options;
  const physiques = held ? thePhysiques(request.workout) : [];
  if (held) {
    for (const entry of allEntries(request.workout.blocks)) {
      if (!physiques.includes(entry)) classified.frozenIds.add(entry.id);
    }
  }
  const started = hasStarted(request.completed);
  const fullTarget = planLength(
    choice,
    request.profile.schedule.typicalDurationMinutes,
    request.workout.templateId,
  );
  // A catch-up or a second workout the lifter's changes emptied stays so through every rebuild
  // (no screen offers the full session since the owner's word of 2026-10-31; the fourteenth review of
  // round M: a skipped lift's slot took a lift
  // back, a length picked planned the split's day), a rebuild of the whole plan too (the sixteenth:
  // a length picked brought back the lift swapped away): the generator lays out each plan the
  // lifter emptied today, for the day's offer, with no lift (`emptiedLayouts`), and says where it
  // was built (the twentieth review: one kept as it was named the place it was emptied at). A plan
  // built for another offer, or laid out another way, is another plan (the fifteenth and nineteenth
  // reviews); one the lifter emptied stays the catch-up there as well (`emptiedByLifter`). Emptied
  // by the lifter's hand, not by a place with no lift for what was left (the eighteenth review: a
  // trip with a slot closed lost the catch-up's other lifts for the day).
  let targetMinutesOverride: number | undefined = started
    ? Math.max(
        MIN_REMAINING_MINUTES,
        Math.round(fullTarget - request.completed.elapsedSeconds / 60),
      )
    : undefined;
  let hardCap = false;
  if (constraints.endBy) {
    const left = minutesUntil(constraints.endBy, request.timestamp);
    if (left !== null) {
      targetMinutesOverride = Math.max(MIN_REMAINING_MINUTES, Math.round(left));
      hardCap = true;
    }
  }
  // Changed in place, the day is not fitted to its time again: a swap leaves every other lift its sets.
  const { targetMinutes } = request.workout.duration;
  if (held && !hardCap && held > (targetMinutesOverride ?? fullTarget)) {
    targetMinutesOverride = held;
  }
  const keep = holdToOffer(
    scope === 'full' ? [] : keptEntries(request, classified, context, options.trimmable),
    request,
    constraints,
  );
  // A plan not begun, with nothing of it kept, reads the split's order again at the length it takes
  // (the review of Maintenance 38), a check-in short on time's too; where today's session moves with
  // the order, the plan is built whole in it.
  const whole =
    (!held && !started && keep.length === 0 && orderAgain(request, choice, constraints)) ||
    scope === 'full';
  // A layout made again opens the slots the lifter's changes closed: they were the plan's (the
  // eighteenth review of round M).
  if (scope === 'full') delete constraints.closedSlots;
  // Another Physique Goal chosen under way: the need the plan carries was read for the one before.
  if (started && 'physique' in request.trigger && request.trigger.physique) {
    constraints.carryAsked ??= askedInPlan(request.workout);
  }
  const generation: GenerationConstraints = {
    keep,
    keepBlocks: request.workout.blocks,
    excludeExerciseIds: constraints.avoidExerciseIds,
    painJoints: constraints.painJoints,
    templateId: whole ? undefined : request.workout.templateId,
    targetMinutesOverride,
    generalWarmupMinutesOverride: started ? (options.resume ? 1.5 : 0) : undefined,
    hardCap,
    isSetDone: classified.isDone,
    completedSets: request.completed.sets,
    adjust: dayAdjust(constraints),
    readiness: constraints.readiness,
    deload: constraints.deload,
    focusMuscle: constraints.focus,
    // A catch-up or a second workout stays one through every rebuild, unless the lifter took the
    // full session (Maintenance 31). A plan rebuilt around what it keeps is built from the offer
    // as it was built: a catch-up with no lift at the last place was the split's own session, and
    // stays so, a pin or a workout begun on it with it (the fourth review of round M: the pinned
    // push-up took the triceps' slot of the catch-up the gym could build). A plan built whole
    // reads the offer afresh.
    catchUp: constraints.fullSession
      ? null
      : scope === 'full'
        ? (constraints.catchUp ?? null)
        : catchUpToday(constraints, request.workout),
    // ... and in the slots the plan laid it out in, each lift kept in its own (the seventh review).
    ...(scope !== 'full' && request.workout.catchUpSlots
      ? { catchUpSlots: request.workout.catchUpSlots }
      : {}),
    ...(constraints.closedSlots ? { closedSlots: constraints.closedSlots } : {}),
    ...(held
      ? {
          inPlace: {
            slots: [...physiques, ...(request.workout.places ?? [])].flatMap(({ slot }) =>
              slot === undefined ? [] : [slot],
            ),
            most: liftSets(request.workout.blocks),
          },
        }
      : {}),
    ...(constraints.swappedAway ? { awayIds: constraints.swappedAway } : {}),
    ...emptiedLayoutsFor(constraints),
    ...carryOf(constraints),
    // The split's order kept with the plan (Maintenance 38): a plan built whole plans the day in it.
    ...(orderHeld(constraints, request, whole) ? { splitOrder: constraints.splitOrder } : {}),
    // The places the plan gave the Physique Goal are asked for again, beside what it had changed; a plan
    // built whole gives them afresh.
    ...(!whole && request.workout.places
      ? { places: held ? placesStanding(request.workout) : request.workout.places }
      : {}),
    ...(!whole && request.workout.physiqueShift ? { shift: request.workout.physiqueShift } : {}),
    ...(started || held ? { begun: true } : {}),
    sessionLoading: request.loading,
    swaps: request.swaps,
  };
  const input: GenerationInput = {
    profile: request.profile,
    location: request.location,
    history: request.history,
    now: request.timestamp,
    day: dayOfPlan(request),
    duration: choice,
    constraints: generation,
    maxes: request.maxes,
    resets: request.resets ?? null,
  };
  const workout = held ? physiqueAskedAgain(input, request.workout) : generateWorkout(input);
  if (held) {
    if (workout === request.workout) return workout;
    workout.duration = { ...workout.duration, targetMinutes };
    workout.blocks = inTheirOrder(workout.blocks, request.workout.blocks);
    for (const block of workout.blocks) if (block.kind !== 'straight') relabel(block);
  }
  // The plan puts a kept lift back in its own slot: one moved for busy equipment goes behind what
  // it gave way to again (Maintenance 25), since the equipment may still be taken.
  const kept = settleMoves(
    workout,
    { ...request, workout, constraints },
    constraints.postponed,
    classified.isDone,
  );
  constraints.postponed = kept.postponed;
  // Rows moved take new targets: the plan says the time and the lines its rows now add up to, held
  // to the length this rebuild picked (a check-in short on time picks one of its own).
  if (kept.moved) {
    refresh(workout, { ...request, duration: choice }, constraints, workout.warmup.generalMinutes);
  }
  return workout;
}

/** An instant of the calendar day the plan is of: the one the workout was begun on (`workoutDay`). */
const dayOfPlan = (
  request: Pick<RecalibrationRequest, 'completed' | 'history' | 'timestamp'>,
): string => workoutDay(request.completed.startedAt, request.history, request.timestamp);

/**
 * The week's need the plan carries into a rebuild (Maintenance 34), with the muscles the lifter chose
 * to go lighter on (Maintenance 33, the "too soon" card's option), whose lifts take none of it, so
 * their room goes to the rest (the review of Maintenance 34: a set for the chest stayed on the bench
 * press with the triceps gone lighter). What the day holds back after the change comes off in
 * `heldCarry`; what a hard start holds back is laid over the plan with its ease (`easeLaid`).
 */
function carryOf(
  constraints: SessionConstraints,
): Pick<GenerationConstraints, 'carry' | 'carryAsked' | 'carryHold'> {
  return {
    ...(constraints.carry ? { carry: { ...constraints.carry } } : {}),
    ...(constraints.carryAsked ? { carryAsked: { ...constraints.carryAsked } } : {}),
    ...((constraints.lighter?.length ?? 0) > 0 ? { carryHold: [...constraints.lighter!] } : {}),
  };
}

/** What the Physique Goal a plan was made for asks of each muscle's week over the goals alone. */
function askedInPlan({
  musclePriorities,
  ownPriorities = musclePriorities,
}: GeneratedWorkout): Partial<Record<MuscleId, number>> {
  const own = new Map(ownPriorities.map((one) => [one.muscle, one.weeklyTarget]));
  return Object.fromEntries(
    musclePriorities.flatMap(({ muscle, weeklyTarget }) => {
      const over = weeklyTarget - (own.get(muscle) ?? weeklyTarget);
      return over > 0 ? [[muscle, over]] : [];
    }),
  );
}

/**
 * Whether the split's order kept with the plan still holds it (Maintenance 38): a plan built whole
 * plans the day in it, and one kept at the day's template (begun, or a lift kept) holds it while
 * the order gives the day that template. Otherwise the order goes from the plan: today's session is
 * no longer the one it gives the day, so the week's sessions would no longer be the rotation's.
 */
function orderHeld(
  constraints: SessionConstraints,
  request: RecalibrationRequest,
  whole: boolean,
): boolean {
  const order = constraints.splitOrder;
  if (!order) return false;
  const today = order.days.find((day) => day.day === localDayKey(dayOfPlan(request)));
  if (whole || today === undefined || today.templateId === request.workout.templateId) {
    return true;
  }
  delete constraints.splitOrder;
  return false;
}

/** The template an order gives a day, or null where it has none for it. */
const orderedOn = (order: SplitOrder | null | undefined, day: string) =>
  order?.days.find((item) => item.day === day)?.templateId ?? null;

/**
 * The split's order read again at the length a plan not begun is rebuilt at (Maintenance 38, the
 * review), kept with the plan, and the week's need with it where the order moved: read for the
 * order before, it asked today for what the week in it gave another day. True where today's
 * session moves with the order.
 */
function orderAgain(
  request: RecalibrationRequest,
  choice: DurationChoice,
  constraints: SessionConstraints,
): boolean {
  const again = request.weekAgain;
  if (!again) return false;
  const before = constraints.splitOrder;
  const order = again.order(choice);
  if (order) constraints.splitOrder = order;
  else delete constraints.splitOrder;
  const days = (from: SplitOrder | null | undefined) =>
    (from?.days ?? []).map((day) => `${day.day}:${day.templateId}:${day.was}`).join();
  if (days(before) === days(order)) return false;
  const need = again.need(order);
  if (need) constraints.carry = need;
  else delete constraints.carry;
  const today = localDayKey(request.timestamp);
  return orderedOn(before, today) !== orderedOn(order, today);
}

/** The line a change says where the sets the week's need gave came off (Maintenance 34). */
const CARRY_HELD = 'Sets for what this week is short of wait for another day.';

/**
 * Whether a change holds back sets of the week's need the lifter saw on a lift: still on it in the
 * plan the change left, off it as the day lays that plan. Held back by a hard start already, they
 * are not said again at every change after it.
 */
function weeksSetsWait(
  shown: GeneratedWorkout,
  plan: GeneratedWorkout,
  next: GeneratedWorkout,
): boolean {
  const on = (workout: GeneratedWorkout) =>
    new Map(allEntries(workout.blocks).map((entry) => [entry.id, entry]));
  const [plans, nexts] = [on(plan), on(next)];
  return allEntries(shown.blocks).some((entry) => {
    const [left, now] = [plans.get(entry.id), nexts.get(entry.id)];
    if (!entry.carried || !left) return false;
    // One that stays as the lift's own (`heldCarry`) waits for no other day.
    return (
      (now?.carried ?? 0) < (left.carried ?? 0) &&
      (now ? workingSets(now).length : 0) < workingSets(left).length
    );
  });
}

/**
 * Takes sets the week's need gave off a workout's lifts, in place, as many as `off` takes of each:
 * their blocks' rounds and the week's lines follow. The lifts that lost any.
 */
function weeksSetsOff(
  workout: GeneratedWorkout,
  off: (entry: WorkoutEntry, block: WorkoutBlock) => number,
): Set<string> {
  const lost = new Set<string>();
  for (const block of workout.blocks) {
    const fewer = block.entries.filter((entry) => off(entry, block) > 0);
    if (fewer.length === 0) continue;
    for (const entry of fewer) lost.add(entry.id);
    syncRounds(block);
    relabel(block);
  }
  if (lost.size > 0) sayCarried(workout);
  return lost;
}

/**
 * The sets the week's need gave, kept only where the day still allows them after a change (the
 * review of Maintenance 34): "Lighter" or a check-in can hold a muscle back with nothing built
 * again. Their sets still to do go, never one logged; the lines say what is left.
 *
 * What a hard start holds back is laid over the plan with its ease (`easeLaid`), but for what
 * taking it back could not give again. On a lift that keeps its sets for good, under way as the hard
 * start came or keeping an ease, the week's sets still to do go for good too. A set moved for the
 * Physique Goal goes home for good: the lift that gave it may be under way by then.
 *
 * A hard start never takes a lift under its fewest sets, as its ease never does (`fewestLeft`). Where
 * an end time trimmed a lift's own to one and a set moved to it made two, that set is the lift's own
 * from here: sent home, it left the lift one set (the review of the planning-limits round).
 */
function heldCarry(
  workout: GeneratedWorkout,
  request: RecalibrationRequest,
  constraints: SessionConstraints,
): GeneratedWorkout {
  if (!allEntries(workout.blocks).some((entry) => (entry.carried ?? 0) > 0)) return workout;
  const gate = dayGate(workout, request, constraints);
  const hardStart = constraints.badStart === true;
  const begun = new Set(request.completed.sets.map((set) => set.entryId));
  const { isDone } = classify(request);
  const held = cloneWorkout(workout);
  let owned = false;
  const lost = weeksSetsOff(held, (entry, block) => {
    if (!holdsCarry(gate, entry.exerciseId)) return dropCarried(entry, isDone);
    if (!hardStart || isStopped(entry)) return 0;
    const own = workingSets(entry).length - (entry.carried ?? 0);
    if (fewerOfTheWeeks(held, entry, fewestLeft(entry, held.blocks) - own)) owned = true;
    const keeps = entry.eased?.kept === true || block.entries.some((one) => begun.has(one.id));
    if (keeps) return dropCarried(entry, isDone);
    const among = allEntries(held.blocks);
    const went = dropGiven(entry, isDone, movedToCome(entry, isDone, among), among);
    return went.own + went.coach + went.week;
  });
  return owned || lost.size > 0 ? held : workout;
}

/**
 * Whether the day as it now stands holds the week's sets, for each lift (`heldCarry`). A hard start
 * is no part of it: what it holds back lies over the plan (`easeLaid`).
 */
function dayGate(
  workout: GeneratedWorkout,
  request: Pick<RecalibrationRequest, 'history' | 'timestamp' | 'resets'>,
  constraints: SessionConstraints,
): CarryGate {
  return carryGate({
    history: request.history,
    now: request.timestamp,
    readiness: constraints.readiness,
    resets: request.resets ?? null,
    closed:
      offPlanSpec(constraints, workout) !== null ||
      constraints.deload !== null ||
      (dayAdjust(constraints)?.sets ?? 0) < 0,
    lighter: constraints.lighter,
  });
}

/** What the coach's set more is read from (`withCoachSet`): the workout, its day and the log. */
export type CoachSetRequest = Pick<
  RecalibrationRequest,
  | 'workout'
  | 'completed'
  | 'constraints'
  | 'duration'
  | 'history'
  | 'profile'
  | 'resets'
  | 'timestamp'
>;

/**
 * Today's plan with a coach's set more on a lift not begun, by the rule its next sessions have it by
 * (`giveAsked`, the generator's 6c): on a day open to the week's sets, for muscles outside their
 * recovery windows and within what one session may give them, into the minutes the day has spare, from
 * a lift that can give it one, or a few minutes over a usual day. Null where the day takes none.
 */
export function withCoachSet(request: CoachSetRequest, entryId: string): GeneratedWorkout | null {
  const { completed, constraints, history, profile, timestamp } = request;
  const workout = cloneWorkout(request.workout);
  const { entry, block } = findEntry(workout, entryId);
  const logged = new Set(completed.sets.map((set) => `${set.entryId}:${set.setIndex}`));
  const isDone = (id: string, index: number) => logged.has(`${id}:${index}`);
  const begun = (one: WorkoutEntry) => one.sets.some((set) => isDone(one.id, set.index));
  const working = entry.sets.filter((set) => set.kind === 'working');
  const today = setsIn(workout.blocks, requireExercise);
  if (
    coachSetWaits(request, entryId) ||
    block.kind === 'circuit' ||
    entry.push !== undefined ||
    entry.dropSet ||
    working.length === 0 ||
    working.length >= MOST_SETS ||
    working[working.length - 1]?.tier === 'top' ||
    !takesAsked(requireExercise(entry.exerciseId), today)
  ) {
    return null;
  }
  const weights = new Map(workout.musclePriorities.map(({ muscle, weight }) => [muscle, weight]));
  const preferred = preferredIdsOf(profile);
  const given = giveAsked(
    {
      blocks: workout.blocks,
      exerciseOf: requireExercise,
      untouchable: (one) =>
        one.pinned ||
        one.locked ||
        one.push !== undefined ||
        one.manual !== undefined ||
        begun(one) ||
        atOwnCount(one.exerciseId, history),
      spares: spares(spareReading({ profile, history, now: timestamp, constraints })),
      isDone,
      value: (one) => entryValue(one, weights, preferred),
      sync: (one) => {
        const at = workout.blocks.find((candidate) => candidate.entries.includes(one));
        if (at) syncRounds(at);
      },
    },
    entry,
    'coach',
    {
      minutes: () =>
        estimateWorkout(
          workout.blocks,
          completed.sets.length > 0 ? 0 : workout.warmup.generalMinutes,
          requireExercise,
          isDone,
          workout.duration.pace ?? 1,
        ).totalMinutes,
      length: minutesLeft(request, constraints) ?? workout.duration.targetMinutes,
      over: isShortDay(lengthOf(request), profile.schedule.typicalDurationMinutes)
        ? 0
        : RULES.askedOver.value,
    },
  );
  if (!given) return null;
  sayCarried(workout);
  return workout;
}

const lengthOf = ({ constraints, duration }: CoachSetRequest) => ({
  hardCap: constraints.endBy !== null,
  timePressure: constraints.readiness?.timePressure,
  duration,
});

/**
 * Whether the day has less time than its weekday usually has (`expectedLength`): what it has no room for,
 * the days after may.
 */
export function isShorterToday(request: CoachSetRequest): boolean {
  const { completed, constraints, history, profile, timestamp, workout } = request;
  const typical = profile.schedule.typicalDurationMinutes;
  const usual = expectedLength(history, localWeekday(timestamp), timestamp, typical);
  // The whole of it, as the plan's length was picked, or from the start to a time to end by: the plan's
  // own minutes are those left, once it is built again under way. One set at the day's own length is no
  // shorter day, and nor are a few minutes under it, those a set asked for may run over.
  const { endBy } = constraints;
  const whole =
    (endBy ? minutesUntil(endBy, completed.startedAt ?? timestamp) : null) ??
    planLength(workout.duration.choice, typical, workout.templateId);
  return whole < choiceMinutes(usual, typical) - RULES.askedOver.value;
}

/** Whether a lift's sets are settled for the day: begun, stopped, set by hand, or with a coach's already. */
export function setsSettled({ completed, workout }: CoachSetRequest, entryId: string): boolean {
  const { entry } = findEntry(workout, entryId);
  return (
    isStopped(entry) ||
    entry.manual?.sets === true ||
    givenOn(entry).coach > 0 ||
    completed.sets.some((set) => set.entryId === entryId)
  );
}

/**
 * Whether a coach's set more on a lift waits for another day, whatever this one's room: a day made
 * easier, off the plan, in a deload week, of an illness or high fatigue, or with a muscle the lift works
 * still inside its recovery window; one whose check-in is low or sore, as for a reserve check (the
 * round's review: very sore after a short night, a set more was on offer); and a lift whose sets are
 * settled for it (`setsSettled`).
 */
export function coachSetWaits(request: CoachSetRequest, entryId: string): boolean {
  const { constraints, workout } = request;
  const { entry } = findEntry(workout, entryId);
  return (
    constraints.badStart === true ||
    lowCheckIn(constraints.readiness, request.history, request.timestamp) ||
    setsSettled(request, entryId) ||
    !holdsCarry(dayGate(workout, request, constraints), entry.exerciseId)
  );
}

/**
 * A set added by hand under a hard start is one on what the lifter sees, and the count stays when the
 * ease comes off (the sixth pass of item 42): the sets of the week's need the hard start holds back
 * are no part of it, and go from the plan first. A set taken off needs no such step: it takes them
 * first of itself (`fewerOfTheWeeks`).
 */
function withoutHeldSets(
  workout: GeneratedWorkout,
  entry: WorkoutEntry,
  request: RecalibrationRequest,
): void {
  if (!request.constraints.badStart) return;
  if (dropCarried(entry, classify(request).isDone) > 0) sayCarried(workout);
}

/**
 * Marks so many fewer of a lift's sets as the week's, its sets as they stand; true where any was. Sets
 * the lifter takes off by hand come off the week's first: left standing past the sets the lift still
 * has, the mark had the day hold back the lift's own after them, to none at all. And a set that keeps
 * a lift at its fewest through a hard start is its own (`heldCarry`). One of them moved for the
 * Physique Goal is given for good, and goes to no other lift.
 */
function fewerOfTheWeeks(workout: GeneratedWorkout, entry: WorkoutEntry, count: number): boolean {
  if (!entry.carried || count <= 0) return false;
  fewerGiven(entry, count);
  // The sets moved go with what they were for: one of the lifter's own taken off had left the line of the
  // lift that gave it, by a set of the week's the lift still had.
  const left = givenOn(entry);
  const givers = new Map(allEntries(workout.blocks).map((one) => [one.id, one]));
  const kept = (entry.carriedFrom ?? []).filter((id) => {
    const giver = givers.get(id);
    const why = giver?.gave?.by ?? 'week';
    left[why] -= 1;
    if (left[why] >= 0) return true;
    if (giver?.gave?.to === entry.id) delete giver.gave;
    return false;
  });
  if (kept.length > 0) entry.carriedFrom = kept;
  else delete entry.carriedFrom;
  sayCarried(workout);
  return true;
}

/**
 * The sets moved for the Physique Goal made true of the plan as a change leaves it
 * (docs/research/physique-goal.md, `settleGiven`): a set held back, or whose lift was skipped,
 * swapped or stopped, goes back to the lift that gave it, and the plan's lines for the sets moved,
 * and for the lifts that came in for the goal, are read from the plan again. In place, the set held
 * back left the lift that gave it a set short and its line standing (the review). The day's ease is
 * laid after it, over the lift with its set back; one a lift keeps for good is not laid again, and
 * `settleGiven` keeps the set off where it held the lift at its floor. The plan itself where it has
 * no set moved and its lines hold.
 */
function movesSettled(workout: GeneratedWorkout, request: RecalibrationRequest): GeneratedWorkout {
  const linked = allEntries(workout.blocks).some(
    (entry) => entry.gave !== undefined || entry.carriedFrom !== undefined,
  );
  const said = workout.explanation.fittingSteps;
  const says = (plan: GeneratedWorkout) => withPhysiqueLines(said, plan, requireExercise);
  if (!linked && says(workout).join('\n') === said.join('\n')) return workout;
  const { isDone } = classify(request);
  const settled = cloneWorkout(workout);
  const changed = new Set<WorkoutBlock>();
  settleGiven(
    allEntries(settled.blocks),
    isDone,
    (entry) => {
      const block = settled.blocks.find((candidate) => candidate.entries.includes(entry));
      if (block) changed.add(block);
    },
    (entry) => setFloor(entry.role),
  );
  for (const block of changed) {
    syncRounds(block);
    relabel(block);
  }
  settled.explanation = {
    ...settled.explanation,
    fittingSteps: says(settled),
  };
  // A lift stopped part done gives up its set still to come with the stop (`closeAtLogged`).
  sayCarried(settled);
  return settled;
}

/**
 * The lifts a catch-up or a second workout keeps through a rebuild, each held to the dose its offer
 * asks now, as every lift it picks is (the seventeenth review of round M: a save that lowered the
 * dose left a pinned lift, a swap or what came in for comfort at the old one): no more sets than its
 * muscles are given a lift, no less reserve than they ask. One begun, with targets set by hand, or
 * keeping a hard start's ease keeps its sets, as a change of the day's settings leaves it.
 */
function holdToOffer(
  keep: KeptEntry[],
  request: RecalibrationRequest,
  constraints: SessionConstraints,
): KeptEntry[] {
  const spec = catchUpToday(constraints, request.workout);
  if (!spec || keep.length === 0) return keep;
  const logged = new Set(request.completed.sets.map((set) => set.entryId));
  const next = { ...request, constraints };
  return keep.map((kept) => {
    const entry = kept.entry;
    if (
      kept.closed ||
      logged.has(entry.id) ||
      isStopped(entry) ||
      entry.manual?.sets ||
      entry.manual?.reps ||
      entry.manual?.weight ||
      keepsTheEase(entry) ||
      (entry.locked && entry.slot === undefined)
    ) {
      return kept;
    }
    const exercise = requireExercise(entry.exerciseId);
    const hold = heldIn(spec, exercise, request.profile);
    const working = entry.sets.filter((set) => set.kind === 'working');
    if (!hold || working.length === 0) return kept;
    const sets = Math.min(working.length, hold.sets);
    const least = Math.min(...working.map((set) => set.targetRir));
    if (sets === working.length && least >= hold.minRir) return kept;
    const rir = Math.max(hold.minRir, least);
    const built = targetedSets(
      next,
      request.workout,
      entry.id,
      exercise,
      entry.role,
      sets,
      entry.restSeconds,
      {
        shift: rir - prescriptionToday(next, exercise, entry.role).rir,
        warmups: entry.sets.filter((set) => set.kind === 'warmup').length,
      },
    );
    return {
      ...kept,
      entry: {
        ...entry,
        sets: entry.dropSet ? [...built.sets, dropSetAt(built.sets.length)] : built.sets,
        warmupSets: built.warmupSets,
        progression: built.progression,
      },
    };
  });
}

/**
 * Each lift moved for busy equipment behind the lifts it gave way to, as the plan now stands
 * (Maintenance 25): the rows put in one order that meets every move, kept as they were wherever no
 * move asks otherwise (the sixth review: moves settled one at a time could miss an order that
 * existed). The lift in front of the lifter has its equipment: its move ends, and nothing moves it
 * (a lift moved while under way keeps its move). A move whose lifts given way to are all gone, its
 * lift leading, waits behind the next row with a set to do that is not waiting on it, since its
 * equipment may still be taken. Moves that ask for opposite orders (a rebuild can pair against
 * them) cannot all be met: in each loop, the move holding back its earliest row ends, and that
 * lift stays where the plan put it. (A busy tap's own move is on no loop: the row it goes behind
 * never waits on it.) Returns the moves as they now stand, and whether a row moved.
 */
function settleMoves(
  workout: GeneratedWorkout,
  request: RecalibrationRequest,
  postponed: readonly Postponed[],
  isDone: SetDonePredicate,
): { moved: boolean; postponed: Postponed[] } {
  const front = workout.blocks.find((block) =>
    block.entries.some((entry) => entry.id === request.currentEntryId),
  );
  // The moves of the lifts in the lifter's row end; a lift stopped earlier holds no move (the
  // seventh review: a set of one undone put the lifter on it, and moves under its old name ended,
  // a busy tap's own among them).
  let moves = postponed.filter(
    (move) =>
      !front?.entries.some(
        (entry) => isOpenLift(entry, isDone) && movedLift(move, entry.exerciseId),
      ),
  );
  let order = workout.blocks.map((_, index) => index);
  for (let round = 0; round <= postponed.length; round += 1) {
    const sorted = orderRows(workout, moves, isDone);
    moves = sorted.moves;
    order = sorted.order;
    const fallback = fallbackMove(workout, order, moves, isDone);
    if (!fallback) break;
    moves = moves.map((move) => (move === fallback.move ? fallback.next : move));
  }
  const moved = order.some((index, at) => index !== at);
  if (moved) {
    const before = [...workout.blocks];
    workout.blocks.splice(0, before.length, ...order.map((index) => before[index] as WorkoutBlock));
    // Rows whose work before them changed take targets for their places, by the plan's own rule:
    // the work before a lift today moves its load (docs/research/equipment-busy.md). A row changed
    // when it moved, or when a row from behind it now comes before it, its own place the same (the
    // seventh review: such a row kept the target the plan set for its own order). A lift under way
    // keeps its sets, a lift stopped earlier is left as it is, and every lift keeps the ramps it
    // has, one added by hand included.
    let latest = -1;
    order.forEach((index, at) => {
      const changed = index !== at || latest >= at;
      latest = Math.max(latest, index);
      if (!changed) return;
      for (const entry of (before[index] as WorkoutBlock).entries) {
        if (isOpenLift(entry, isDone)) {
          refitEntry(entry, workout, request, isDone, { keepRamps: true });
        }
      }
    });
  }
  return { moved, postponed: moves };
}

/**
 * The rows in the order the moves ask, each row as early as they let it (the earliest row free
 * goes first), with the moves still standing. When the rows left all wait (a loop of moves), the
 * way back from the earliest row left is walked to a loop, and the moves holding back that loop's
 * earliest row end: a row left behind a loop, not on it, keeps its move.
 */
function orderRows(
  workout: GeneratedWorkout,
  postponed: readonly Postponed[],
  isDone: SetDonePredicate,
): { order: number[]; moves: Postponed[] } {
  let moves = [...postponed];
  const count = workout.blocks.length;
  for (;;) {
    const edges = moveEdges(workout, moves, isDone) as Map<Postponed, [number, number][]>;
    const waitingFor = new Array<number>(count).fill(0);
    for (const pairs of edges.values())
      for (const [, to] of pairs) waitingFor[to] = (waitingFor[to] ?? 0) + 1;
    const placed = new Array<boolean>(count).fill(false);
    const order: number[] = [];
    for (;;) {
      const row = waitingFor.findIndex((left, index) => left === 0 && !placed[index]);
      if (row < 0) break;
      placed[row] = true;
      order.push(row);
      for (const pairs of edges.values()) {
        for (const [from, to] of pairs)
          if (from === row) waitingFor[to] = (waitingFor[to] ?? 0) - 1;
      }
    }
    if (order.length === count) return { order, moves };
    const holding = (row: number) =>
      [...edges].flatMap(([move, pairs]) =>
        pairs.filter(([from, to]) => to === row && !placed[from]).map(([from]) => ({ move, from })),
      );
    const path: number[] = [];
    let row = placed.findIndex((done) => !done);
    while (!path.includes(row)) {
      path.push(row);
      row = (holding(row)[0] as { from: number }).from;
    }
    const loop = path.slice(path.indexOf(row));
    const earliest = Math.min(...loop);
    const ending = holding(earliest);
    moves = moves.filter((move) => !ending.some((each) => each.move === move));
  }
}

/**
 * A move whose lifts given way to are all gone (left out, or swapped out of what it knows), its
 * lift leading in `order`: it waits behind the next row with a set to do that is not waiting on it
 * and holds a lift other than itself. Null when no move needs it.
 */
function fallbackMove(
  workout: GeneratedWorkout,
  order: readonly number[],
  moves: readonly Postponed[],
  isDone: SetDonePredicate,
): { move: Postponed; next: Postponed } | null {
  const live = new Set(
    allEntries(workout.blocks)
      .filter((entry) => !isStopped(entry))
      .map((entry) => entry.exerciseId),
  );
  const first = order.find((index) => holdsOpenLift(workout.blocks[index] as WorkoutBlock, isDone));
  if (first === undefined) return null;
  const leadingRow = workout.blocks[first] as WorkoutBlock;
  const edges = moveEdges(workout, moves, isDone);
  for (const move of moves) {
    if (move.after.some((id) => live.has(id))) continue;
    const names = moveNames(move);
    const leads = leadingRow.entries.some(
      (entry) => names.includes(entry.exerciseId) && isOpenLift(entry, isDone),
    );
    if (!leads) continue;
    const others = [...edges].filter(([each]) => each !== move).map(([, pairs]) => pairs);
    const waiting = rowsWaitingOn(others, first);
    // The next row holding a lift still to do, other than this move's own, not waiting on it.
    const next = order.slice(order.indexOf(first) + 1).find((index) => {
      const block = workout.blocks[index] as WorkoutBlock;
      return (
        !waiting.has(index) &&
        block.entries.some(
          (entry) => isOpenLift(entry, isDone) && !names.includes(entry.exerciseId),
        )
      );
    });
    if (next === undefined) continue;
    const after = (workout.blocks[next] as WorkoutBlock).entries
      .map((entry) => entry.exerciseId)
      .filter((id) => !names.includes(id));
    return { move, next: { ...move, after } };
  }
  return null;
}

/** What the engine says when Equipment busy cannot move a lift (Maintenance 25). */
function busyRefusal(refusal: PostponeRefusal, name: string): string {
  if (refusal === 'done') return `${name} is done: nothing is left to move.`;
  if (refusal === 'waiting') {
    return `Everything left after ${name} is waiting for it, moved there for busy equipment: do it now, skip it today, or finish the workout.`;
  }
  return `Nothing after ${name} is left to do: do it now, skip it today, or finish the workout.`;
}

/**
 * A lift swapped for another keeps its part in a busy move (Maintenance 25): moved for busy
 * equipment, the lift swapped in stays where the old one was moved to; given way to, the lift
 * swapped in is the one the busy lift stays behind. Every swap (by hand, for comfort, for a sore
 * joint) comes through here, and only a swap gives a name to another lift, so the names are kept
 * right here: a name another lift takes is never the moved lift's (the fourth and fifth reviews).
 * A rebuild changes no name: it reads the old ones to hold a lift it brought back.
 */
function renamePostponed(
  constraints: SessionConstraints,
  from: string,
  to: string,
  workout: GeneratedWorkout,
): void {
  if (from === to) return;
  const live = new Set(
    allEntries(workout.blocks)
      .filter((entry) => !isStopped(entry))
      .map((entry) => entry.exerciseId),
  );
  constraints.postponed = constraints.postponed.flatMap((item) => {
    const names = moveNames(item);
    if (names.includes(from)) {
      // The moved lift, under its name now or an old one (the sixth review: one a rebuild brought
      // back), swapped. The old names are kept too: a rebuild can bring one back (a sore joint's
      // swap undone). It never waits on itself: its new name leaves what it gave way to.
      const was = [...new Set(names)].filter((id) => id !== to);
      return [{ ...item, exerciseId: to, was, after: item.after.filter((id) => id !== to) }];
    }
    // Another lift takes the moved lift's own name, the moved lift being out of the plan today (a
    // swap never offers a lift in it): the move goes on under an old name still planned, or ends
    // (the fifth review: it waited on itself; the sixth: one held by an old name was lost).
    if (item.exerciseId === to) {
      const planned = (item.was ?? []).find((id) => id !== to && live.has(id));
      if (!planned) return [];
      return [
        {
          ...item,
          exerciseId: planned,
          was: (item.was ?? []).filter((id) => id !== planned),
          after: item.after.filter((id) => id !== planned),
        },
      ];
    }
    // An old name of its own that another lift takes is that lift's now.
    const was = item.was?.filter((id) => id !== to);
    const named = was ? { ...item, was } : item;
    // So is an old name of a lift it gave way to, taken by a lift it did not give way to.
    if (!named.after.includes(from)) {
      return [{ ...named, after: named.after.filter((id) => id !== to) }];
    }
    return [{ ...named, after: [...new Set([...named.after, to])] }];
  });
}

/** Whether a lift is the one a busy move moved, under its name now or before a swap today. */
function movedLift(item: Postponed, exerciseId: string): boolean {
  return item.exerciseId === exerciseId || (item.was ?? []).includes(exerciseId);
}

/**
 * The busy moves a lift left out today ends (Maintenance 25): its own, and one whose lifts it gave
 * way to are all gone, a skip of them meaning they are done with.
 */
function dropGoneMoves(constraints: SessionConstraints, workout: GeneratedWorkout): void {
  const present = new Set(
    allEntries(workout.blocks)
      .filter((entry) => !isStopped(entry))
      .map((entry) => entry.exerciseId),
  );
  constraints.postponed = constraints.postponed.filter(
    (item) =>
      [item.exerciseId, ...(item.was ?? [])].some((id) => present.has(id)) &&
      item.after.some((id) => present.has(id)),
  );
}

/** The maxes had one lift's not been entered (Maintenance 25). */
function withoutMax(
  maxes: RecalibrationRequest['maxes'],
  exerciseId: string,
): RecalibrationRequest['maxes'] {
  if (!maxes?.maxes[exerciseId]) return maxes;
  return {
    ...maxes,
    maxes: Object.fromEntries(Object.entries(maxes.maxes).filter(([id]) => id !== exerciseId)),
  };
}

/**
 * Whether two targets ask the same: weight, reps and reserve. At the heaviest weight here a max
 * moves the reps alone (Maintenance 25).
 */
function sameTarget(a: NextTarget, b: NextTarget): boolean {
  return (
    a.weight === b.weight && a.reps[0] === b.reps[0] && a.reps[1] === b.reps[1] && a.rir === b.rir
  );
}

/** Targets lighter to win back missed reps, which an entered max does not move (Maintenance 25). */
const EASED_MODES: ReadonlySet<NextTarget['mode']> = new Set(['deload', 'regress']);

/**
 * Whether a lift moved for busy equipment still comes behind the lifts it gave way to (Maintenance
 * 25), by the moves' own rule: a lift done, or stopped, holds nothing and waits on nothing. Put back
 * in front of one still to do by hand, it has its equipment again, and the move lapses (the sixth
 * review: a finished row after it, which the reorder never touched, ended the move).
 */
function stillBehind(
  workout: GeneratedWorkout,
  item: Postponed,
  isDone: SetDonePredicate,
): boolean {
  return (moveEdges(workout, [item], isDone).get(item) ?? []).every(([from, to]) => from < to);
}

/**
 * The plan's lines that name the order, made true of it again (Maintenance 25): the summary names
 * the lift that comes first, and the main lift "leads" only while it does. A lift moved for busy
 * equipment, or moved by hand, would otherwise still be named first; a lift swapped out or taken
 * out is never named to lead (`withOrderLines`, the owner, 2026-11-02).
 */
function keepOrderLines(workout: GeneratedWorkout): void {
  const reasons = withOrderLines(workout.explanation.reasons, workout.blocks, true);
  const first = allEntries(workout.blocks).find((entry) => !isStopped(entry));
  const summary = first
    ? workout.explanation.summary.replace(
        /, ([^,]+?) first(?=(?:, fitted to [^.]+)?\.$)/,
        `, ${requireExercise(first.exerciseId).name} first`,
      )
    : workout.explanation.summary;
  workout.explanation = { ...workout.explanation, reasons, summary };
}

function findEntry(
  workout: GeneratedWorkout,
  entryId: string,
): { entry: WorkoutEntry; block: WorkoutBlock } {
  for (const block of workout.blocks) {
    const entry = block.entries.find((candidate) => candidate.id === entryId);
    if (entry) return { entry, block };
  }
  throw new Error('That exercise is no longer in the workout.');
}

function relabel(block: WorkoutBlock): void {
  const names = block.entries.map((entry) => requireExercise(entry.exerciseId).name);
  if (block.kind === 'straight') block.label = names[0] ?? block.label;
  else if (block.kind === 'superset')
    block.label = names.map((name, index) => `A${index + 1} ${name}`).join(' + ');
  else block.label = `Circuit ×${block.rounds}: ${names.join(' / ')}`;
}

/**
 * Today's prescription: a deload week covering the session adds a rep in reserve, as for every
 * exercise the plan picks; every rebuild keeps it (Maintenance 23).
 */
function prescriptionToday(
  request: RecalibrationRequest,
  exercise: CatalogExercise,
  role: TrainingRole,
): Prescription {
  const base = prescribeFor(exercise, role, request.profile, request.history);
  const planned =
    request.constraints.deload !== null
      ? { ...base, rir: Math.min(4, base.rir + DELOAD_RIR_DELTA) }
      : base;
  // The day's reserve floor, a head cold's (Maintenance 33).
  const floor = dayFloor(request.constraints);
  return planned.rir < floor ? { ...planned, rir: floor } : planned;
}

/**
 * Whether the day keeps every set short of failure (an illness, Maintenance 33): no drop set, no set
 * to failure, nor the coach's offer of one (the first review: it offered a drop set the tap refused).
 */
export function keepsShortOfFailure(constraints: SessionConstraints): boolean {
  return dayFloor(constraints) > 0;
}

/** The fewest reps in reserve the day's settings allow any set (a head cold: 2), or none. */
function dayFloor(constraints: SessionConstraints): number {
  return dayRirFloor(dayAdjust(constraints));
}

/**
 * The day's catch-up or second workout as the plan was built from it: none once the full session is
 * taken (Maintenance 31).
 */
function catchUpToday(
  constraints: SessionConstraints,
  workout: Pick<GeneratedWorkout, 'templateId'>,
): CatchUpSpec | null {
  const stored = constraints.catchUp;
  return stored && !constraints.fullSession ? builtCatchUp(stored, workout) : null;
}

/**
 * The sets the day's catch-up or second workout leaves a lift (the third review of round M): the
 * fewest any of its muscles is given, less what the plan's other lifts give that muscle directly, a
 * stopped one's sets done, as the plan's own budget counts them. Infinity for a lift that works none
 * of them, or a day of the plan.
 */
function catchUpRoom(
  spec: CatchUpSpec | null,
  workout: GeneratedWorkout,
  entry: WorkoutEntry,
  isDone: SetDonePredicate,
): number {
  const exercise = requireExercise(entry.exerciseId);
  return Math.min(
    ...(spec?.muscles ?? [])
      .filter((item) => exercise.primaryMuscles.includes(item.muscle))
      .map((item) => item.sets - givenBeside(workout, entry, item.muscle, isDone)),
  );
}

/**
 * The working sets the plan's lifts other than `entry` give a muscle directly, a stopped one's sets
 * done, as the plan's own budget counts them.
 */
function givenBeside(
  workout: GeneratedWorkout,
  entry: WorkoutEntry,
  muscle: MuscleId,
  isDone: SetDonePredicate,
): number {
  return allEntries(workout.blocks)
    .filter(
      (other) =>
        other.id !== entry.id && requireExercise(other.exerciseId).primaryMuscles.includes(muscle),
    )
    .reduce(
      (sum, other) =>
        sum +
        other.sets.filter(
          (set) => set.kind === 'working' && (!isStopped(other) || isDone(other.id, set.index)),
        ).length,
      0,
    );
}

/**
 * Why a lift the lifter swaps in cannot come in on the day's catch-up or second workout, where it
 * cannot (the thirteenth review of round M): what comes in keeps to the day's muscles as what comes
 * in for comfort or pain does, no muscle given more than it lacks, none that rests today (the
 * fourteenth: a trap-bar deadlift gave the quads trained yesterday three sets), and never a lift of
 * fewer than two sets. Null where it can, for a lift stopped earlier swapped back to, and on a day
 * of the plan. The swap sheet reads it too, and offers no lift it refuses.
 */
export function catchUpRefusal(
  day: {
    constraints: SessionConstraints;
    completed: Pick<CompletedWork, 'sets'>;
    history: readonly WorkoutRecord[];
    timestamp: string;
  },
  workout: GeneratedWorkout,
  entry: WorkoutEntry,
  next: CatalogExercise,
): string | null {
  const spec = offPlanSpec(day.constraints, workout);
  if (!spec) return null;
  const doneKeys = new Set(day.completed.sets.map((set) => `${set.entryId}:${set.setIndex}`));
  const isDone: SetDonePredicate = (entryId, setIndex) => doneKeys.has(`${entryId}:${setIndex}`);
  const current = requireExercise(entry.exerciseId);
  const working = entry.sets.filter((set) => set.kind === 'working');
  const done = working.filter((set) => isDone(entry.id, set.index)).length;
  // Every set done, nothing is left to swap, as the swap itself says (the fifteenth review).
  if (working.length > 0 && done === working.length) return doneWords(current.name);
  // A lift stopped earlier picked up again carries on its own sets, one owed too, within what its
  // muscles have left (the fifteenth review: swapped back, the shoulder press gave the triceps
  // five sets for three).
  const back = stoppedBefore(workout.blocks, entry).some(
    (earlier) => earlier.exerciseId === next.id,
  );
  if (!back && done > 0 && working.length - done < CATCH_UP.MIN_SETS) {
    return oneSetLeft(current.name);
  }
  const resting = restingInPlan(day.constraints, workout, day.history, day.timestamp);
  const rests = next.primaryMuscles.filter((muscle) => resting.has(muscle));
  if (rests.length > 0) {
    const verb = rests.length === 1 ? muscleVerb(rests[0]!, 'rests', 'rest') : 'rest';
    return `${next.name} works the ${musclesInWords(rests)}, which ${verb} today`;
  }
  const short = spec.muscles
    .filter(
      (item) =>
        next.primaryMuscles.includes(item.muscle) &&
        item.sets -
          givenBeside(workout, entry, item.muscle, isDone) -
          (current.primaryMuscles.includes(item.muscle) ? done : 0) <
          (back ? 1 : CATCH_UP.MIN_SETS),
    )
    .map((item) => item.muscle);
  if (short.length === 0) return null;
  const lack = short.length === 1 ? muscleVerb(short[0]!, 'it lacks', 'they lack') : 'they lack';
  return `${next.name} would give the ${musclesInWords(short)} more than ${lack} today`;
}

/**
 * Whether a lift begun in a catch-up or a second workout has fewer sets owed than a lift takes:
 * nothing comes in for it, whatever fits (the thirteenth review of round M).
 */
function oneSetOwed(
  request: RecalibrationRequest,
  workout: GeneratedWorkout,
  entry: WorkoutEntry,
): boolean {
  if (offPlanSpec(request.constraints, workout) === null) return false;
  const { isDone } = classify(request);
  const working = entry.sets.filter((set) => set.kind === 'working');
  const done = working.filter((set) => isDone(entry.id, set.index)).length;
  return done > 0 && working.length - done < CATCH_UP.MIN_SETS;
}

/** Whether the day is off the plan: a catch-up built, or any second workout (`offPlanSpec`). */
function offPlanToday(request: RecalibrationRequest, workout: GeneratedWorkout): boolean {
  return offPlanSpec(request.constraints, workout) !== null;
}

/**
 * The check-in's lines beside what it changed (Maintenance 33): the expectation it lowered, where
 * the words above do not say so, and soreness at its worst, which changes nothing.
 */
function checkInNotes(read: CheckInRead, lowered: boolean, restSaid = false): string[] {
  return [
    // A fever or aches all over are a rest day, said here where the headline names another change.
    read.illness === 'body' && !restSaid ? REST_TODAY : '',
    lowered
      ? `${capitalize(worseWords(read))}: today's first sets are judged a step easier; the plan stays.`
      : '',
    read.wrecked
      ? 'Very sore: your first work set decides, and a swap is a tap away if soreness limits your range.'
      : '',
  ].filter(Boolean);
}

const capitalize = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** A lift begun with one set left, as a refusal and a stop say it. */
function oneSetLeft(name: string): string {
  return `${name} has one set left, too few for another lift to take over`;
}

/** A lift with every set done, as a refusal says it. */
function doneWords(name: string): string {
  return `${name} is done: nothing is left to swap`;
}

/**
 * The swap sheet's lifts, less any the day's catch-up or second workout refuses (`catchUpRefusal`),
 * so the sheet never offers a swap the engine turns down.
 */
export function swapsOffered(
  result: AlternativeResult,
  day: Parameters<typeof catchUpRefusal>[0],
  workout: GeneratedWorkout,
  entry: WorkoutEntry,
): AlternativeResult {
  // A lift with every set done says so, though nothing ranked to be refused (the sixteenth review:
  // a calf raise at a bare home said no alternative fitted), and one with one set left, where
  // nothing ranked, says that (the seventeenth review).
  const name = requireExercise(entry.exerciseId).name;
  // Done on any day, as the swap itself refuses it: a set logged and no working set left (the
  // twenty-second review of round M: on a day of the plan the sheet listed swaps its taps refused).
  const doneKeys = new Set(day.completed.sets.map((set) => `${set.entryId}:${set.setIndex}`));
  const finished =
    day.completed.sets.some((set) => set.entryId === entry.id) &&
    !entry.sets.some((set) => set.kind === 'working' && !doneKeys.has(`${entry.id}:${set.index}`));
  if (finished) return { candidates: [], emptyReason: `${doneWords(name)}.` };
  const itself = catchUpRefusal(day, workout, entry, requireExercise(entry.exerciseId));
  if (itself === oneSetLeft(name) && result.candidates.length === 0) {
    return { candidates: [], emptyReason: `${itself}.` };
  }
  const refusals = result.candidates.map((candidate) =>
    catchUpRefusal(day, workout, entry, candidate.exercise),
  );
  const candidates = result.candidates.filter((_, at) => refusals[at] === null);
  if (candidates.length === result.candidates.length) return result;
  // The reason every one was refused, where they share it (the fourteenth review: the sheet blamed
  // the muscles for a lift with one set left); else the lift's own, one set left, where any gives it
  // (the sixteenth: a swap back refused for its muscles beside the rest refused for that).
  const reasons = [...new Set(refusals)];
  const own = reasons.find((reason) => reason === oneSetLeft(name));
  return {
    candidates,
    emptyReason:
      candidates.length > 0
        ? null
        : reasons.length === 1 && reasons[0]
          ? `${reasons[0]}.`
          : own
            ? `${own}.`
            : 'Every alternative would give the day’s muscles more than they lack, or work one that rests today.',
  };
}

/**
 * What the day's catch-up or second workout asks of a lift as the plan holds it: its own muscles'
 * sets and reserve, and for a lift for none of them (one the lifter swapped in) the least reserve
 * any of them asks (the twelfth review of round M: a curl for the forearms' hammer curl came in at
 * none in reserve), or, with none, a set short of failure. None on a day of the plan.
 */
function heldIn(
  spec: CatchUpSpec | null,
  exercise: CatalogExercise,
  profile: Pick<RecalibrationRequest['profile'], 'experience'>,
): { sets: number; minRir: number } | null {
  const own = catchUpHold(spec, exercise);
  if (own || !spec || (spec.kind !== 'second' && spec.muscles.length === 0)) return own;
  // On any day off the plan, no set goes to failure (the twentieth review of round M: "harder"
  // took a second workout with nothing behind, or the split's day standing in for one, to none in
  // reserve).
  return {
    sets: Infinity,
    minRir:
      spec.muscles.length > 0
        ? Math.min(...spec.muscles.map((item) => item.minRir))
        : offPlanFloor(profile),
  };
}

/**
 * The shift that keeps a lift to the reserve the day's catch-up or second workout asks of it (the
 * second review of round M): what comes in for a lift, or carries it on, is no harder than the
 * plan holds every lift.
 */
function heldShift(
  request: RecalibrationRequest,
  workout: GeneratedWorkout,
  exercise: CatalogExercise,
  role: TrainingRole,
  shift: number,
): number {
  const hold = heldIn(catchUpToday(request.constraints, workout), exercise, request.profile);
  if (!hold) return shift;
  return Math.max(shift, hold.minRir - prescriptionToday(request, exercise, role).rir);
}

/**
 * How far a lift's effort sits from its plain target (Maintenance 24): "Make it harder" or
 * "easier" and a check-in move its reps in reserve, and a refit, a max or a swap keeps that. It
 * counts only as far as the day's own settings reach: a deload week is in the plain target
 * already, so a lift planned before it cannot cancel it, and a setting since taken back does not
 * stay on.
 */
function effortShift(request: RecalibrationRequest, entry: WorkoutEntry, plainRir: number): number {
  // Read on the first set still to come: a set done may be from before the day's settings.
  const working = entry.sets.filter((set) => set.kind === 'working');
  const done = (index: number) =>
    request.completed.sets.some((set) => set.entryId === entry.id && set.setIndex === index);
  // On top set plus back-offs, a back-off: it carries the day's reserve (Maintenance 32, item 11).
  const toCome = working.filter((set) => !done(set.index));
  const sets = toCome.length > 0 ? toCome : working;
  const current = effortRir(sets);
  if (current === undefined) return 0;
  const day = dayAdjust(request.constraints)?.rir ?? 0;
  // The day's settings, the whole of them first: a reserve held at its limit (4, or the
  // exercise's floor) shows them as much as any.
  const floor = Math.max(
    rirFloor(requireExercise(entry.exerciseId)),
    dayFloor(request.constraints),
  );
  for (let shift = day; shift !== 0; shift -= Math.sign(day)) {
    if (carriesDayRir(sets, Math.min(4, Math.max(floor, plainRir + shift)))) return shift;
  }
  return Math.max(Math.min(0, day), Math.min(Math.max(0, day), current - plainRir));
}

/**
 * Whether the day leaves a lift top set plus back-offs (Maintenance 32, item 11), as the plan
 * builds it: not in a deload week, a catch-up or a second workout, nor the lift to push, nor a lift
 * standing in for one stopped, which has no top set of its own (the second review of round N: a
 * refit gave one a second top set).
 */
function backOffDay(
  request: RecalibrationRequest,
  workout: GeneratedWorkout,
  entry: WorkoutEntry,
): boolean {
  const spec = catchUpToday(request.constraints, workout);
  const offPlan = spec !== null && (spec.muscles.length > 0 || spec.kind === 'second');
  const standsIn =
    !isStopped(entry) &&
    entry.slot !== undefined &&
    allEntries(workout.blocks).some(
      (other) => other !== entry && other.slot === entry.slot && isStopped(other),
    );
  // The lift to push and the day's extra keep the push's sets, swapped too (the first review).
  return request.constraints.deload === null && !offPlan && entry.push === undefined && !standsIn;
}

/** Fatigue high today: a main lift goes straight (item 11, the research). */
function fatigueHigh(request: RecalibrationRequest): boolean {
  return interpretFatigue(request.history, request.timestamp).level === 'high';
}

/**
 * A day that runs a main lift straight whatever its structure: fatigue high (item 11), or a reserve
 * floor over the top set's (a head cold, Maintenance 33).
 */
function straightToday(request: RecalibrationRequest): boolean {
  return fatigueHigh(request) || dayFloor(request.constraints) > BACK_OFF.TOP_RIR;
}

/**
 * On a day that keeps every set short of failure (an illness, Maintenance 33), every set still to
 * come keeps the day's reserve at least, a lift under way's too, at its load, a rep fewer for each
 * rep more in reserve as "Lighter" eases one; and no drop set is still to come. One done stays as
 * logged (the second review of Maintenance 33: a head cold told under way left the lift under way
 * at its reserve, a finisher to failure). The floor lies over the plan as a hard start's ease does:
 * each set it holds keeps what it was (`floored`), every change is made to the plan under it
 * (`underTheFloor`) and the floor laid again over what the change leaves, so with the floor gone the
 * plan is back (the third review: an illness taken back left the lift under way at its floor under
 * "Planned effort back").
 */
function heldToTheDay(
  workout: GeneratedWorkout,
  request: FloorContext,
  constraints: SessionConstraints,
): GeneratedWorkout {
  const floor = dayFloor(constraints);
  if (floor === 0) return workout;
  const done = new Set(request.completed.sets.map((set) => `${set.entryId}:${set.setIndex}`));
  const toCome = (entry: WorkoutEntry, set: SetPrescription) =>
    !done.has(`${entry.id}:${set.index}`);
  const short = (entry: WorkoutEntry, set: SetPrescription) =>
    toCome(entry, set) &&
    (set.kind === 'drop' || (set.kind === 'working' && set.targetRir < floor));
  if (!allEntries(workout.blocks).some((entry) => entry.sets.some((set) => short(entry, set)))) {
    return workout;
  }
  const held = cloneWorkout(workout);
  for (const entry of allEntries(held.blocks)) {
    if (!entry.sets.some((set) => short(entry, set))) continue;
    const exercise = requireExercise(entry.exerciseId);
    const loading = loadingOf(request, exercise);
    const bar = barWeightFor(exercise, request.profile.units);
    // What each set the floor holds was, for the plan under it.
    const kept = new Map((entry.floored ?? []).map((set) => [set.index, set]));
    for (const set of entry.sets) {
      if (short(entry, set) && !kept.has(set.index)) kept.set(set.index, cloneSet(set));
    }
    entry.floored = [...kept.values()].sort((a, b) => a.index - b.index);
    entry.sets = entry.sets
      .filter((set) => !(set.kind === 'drop' && toCome(entry, set)))
      .map((set) => {
        if (!short(entry, set)) return set;
        const eased = easedSet(
          set,
          floor - set.targetRir,
          exercise,
          entry.manual,
          loading,
          bar,
          true,
        );
        return eased.targetRir >= floor ? eased : { ...eased, targetRir: floor };
      });
    entry.dropSet = entry.sets.some((set) => set.kind === 'drop');
  }
  return held;
}

/** What the day's floor reads of a request: what is done, and the weights at the place. */
type FloorContext = Pick<RecalibrationRequest, 'completed' | 'location' | 'loading' | 'profile'>;

/**
 * The workout with the day's floor laid again over the sets still to come (`heldToTheDay`), for a
 * log the store takes back outside the engine ("Undo last set", Delete): its set is one still to
 * come, held at the floor, and a drop set taken back on a day with none goes (the fifth review of
 * Maintenance 33: they came back below the floor until the next change laid it).
 */
export function floorLaidAgain(
  workout: GeneratedWorkout,
  context: FloorContext & Pick<RecalibrationRequest, 'constraints'>,
): GeneratedWorkout {
  return heldToTheDay(workout, context, context.constraints);
}

/**
 * The plan under the day's floor (`heldToTheDay`): each set still to come that it held has its reps
 * and reserve back, its load as it stands (the floor never moved one), and a drop set it took comes
 * back; a set done stays as logged, and keeps its record of what the plan asked of it, which the
 * hard start's reading reads. The same object when no lift carries the floor.
 */
function underTheFloor(workout: GeneratedWorkout, completed: CompletedWork): GeneratedWorkout {
  if (!allEntries(workout.blocks).some((entry) => entry.floored !== undefined)) return workout;
  const done = new Set(completed.sets.map((set) => `${set.entryId}:${set.setIndex}`));
  const bare = cloneWorkout(workout);
  for (const entry of allEntries(bare.blocks)) {
    const was = entry.floored;
    if (!was) continue;
    const toCome = (index: number) => !done.has(`${entry.id}:${index}`);
    const logged = was.filter((set) => !toCome(set.index));
    if (logged.length > 0) entry.floored = logged;
    else delete entry.floored;
    const byIndex = new Map(was.map((set) => [set.index, set]));
    entry.sets = entry.sets.map((set) => {
      const before = byIndex.get(set.index);
      if (!before || !toCome(set.index) || set.kind !== before.kind) return set;
      return {
        ...set,
        targetReps: [before.targetReps[0], before.targetReps[1]],
        targetRir: before.targetRir,
      };
    });
    const present = new Set(entry.sets.map((set) => set.index));
    const drops = was.filter(
      (set) => set.kind === 'drop' && toCome(set.index) && !present.has(set.index),
    );
    if (drops.length > 0) {
      entry.sets = [...entry.sets, ...drops.map(cloneSet)];
      entry.dropSet = true;
    }
  }
  return bare;
}

/** The reserve the day asks of a lift as the plan holds it: its effort and the catch-up's kept. */
function dayReserve(
  request: RecalibrationRequest,
  workout: GeneratedWorkout,
  entry: WorkoutEntry,
): number {
  const exercise = requireExercise(entry.exerciseId);
  return shifted(
    prescriptionToday(request, exercise, entry.role),
    heldShift(request, workout, exercise, entry.role, dayShiftOf(request, workout, entry)),
    exercise,
    dayFloor(request.constraints),
  ).rir;
}

/**
 * The sets a lift whose top set is done still has to come as back-offs (item 11): the drop off the
 * top set as it was lifted, its reps, the day's reserve. A lift picked up again, or a set added,
 * after its top set carries on its back-offs. A set added (`hand`) keeps what the back-offs took by
 * hand, their weight and their reps, as every replay of them does (the twelfth review of round N:
 * it came in at the drop's load, at the top set's reps); a lift picked up again drops both.
 */
function asBackOffs(
  request: RecalibrationRequest,
  workout: GeneratedWorkout,
  entry: WorkoutEntry,
  sets: readonly SetPrescription[],
  isDone: SetDonePredicate,
  hand = false,
  /**
   * The plan's own top set, where an ease changed the one the lift shows (Maintenance 33: "Lighter"
   * taken before it): the back-offs' reps and reserve are the plan's, for the ease to lay once.
   */
  planTop?: Pick<SetPrescription, 'targetReps' | 'targetRir' | 'asked'>,
): SetPrescription[] {
  const after = afterTopSet(request, entry, isDone, hand);
  if (!after) return [...sets];
  // The plan's own top set gives the back-offs their reps: one an ease changed (`planTop`), or the
  // copy of one the day's floor holds (`floored`); and their reserve is the day's back-off reserve,
  // never the top set's as it stands (the fresh review before shipping: a head cold's floor, or an
  // effort change the top set took before it was lifted, reached the back-offs picked up again).
  const shape = planTop ?? entry.floored?.find((set) => set.tier === 'top') ?? after.top;
  const day = dayReserve(request, workout, entry);
  const reserve = backOffRir(topSetRir(day), day);
  const handReps = hand && entry.manual?.reps === true;
  // At the top set's own reps, never a stand-in's (the thirteenth review of round N: a set added
  // took the reps a stand-in for the weights here added); a set added keeps the reps set by hand. A
  // lift picked up again drops them, so the top set's as the plan has them: the mark is the lift's,
  // and a rep range set after its top set reaches only the sets after it (the fourteenth review: the
  // back-offs picked up again took the reps a top set standing in added).
  const reps = ownRepsOf(shape, false);
  return sets.map((set) => {
    if (set.kind !== 'working') return set;
    const own = handReps ? set.targetReps : reps;
    const next: SetPrescription = {
      ...set,
      tier: 'back-off',
      targetReps: [own[0], own[1]],
      targetRir: reserve,
      ...(after.owed === null ? {} : { targetWeight: after.owed.last }),
    };
    delete next.asked;
    return next;
  });
}

/**
 * What a lift's top set done gives its back-offs (item 11): the drop off it as lifted, the step its
 * log gave them kept (the second review of round N), each back-off it logged moving the ones after
 * it as its log did (the seventh review; in turn, the thirteenth: a refit put the load after the
 * last log on every one), capped as every replay of them is (`backOffCap`). Each back-off not logged
 * at its own load (`owed.loads`), and the load after every log (`owed.last`) for sets the lift owes
 * past them; `owed` is null where it gives no load. Null while the top set is still to come.
 */
function afterTopSet(
  request: RecalibrationRequest,
  entry: WorkoutEntry,
  isDone: SetDonePredicate,
  hand: boolean,
): {
  top: SetPrescription;
  owed: { loads: Map<number, number>; last: number } | null;
} | null {
  const top = entry.sets.find((set) => set.tier === 'top');
  const drop = entry.backOffDrop;
  if (!top || drop === undefined || !isDone(entry.id, top.index)) return null;
  // A top set skipped is no top set lifted: the back-offs as planned (the third review).
  const done = request.completed.sets.find(
    (set) => set.entryId === entry.id && set.setIndex === top.index && !set.skipped,
  );
  const exercise = requireExercise(entry.exerciseId);
  const loading = loadingOf(request, exercise);
  const floor = barWeightFor(exercise, request.profile.units);
  const own = hand ? entry.manual?.backOffs : undefined;
  const load =
    own ??
    backOffLoadAfter(
      top,
      {
        reps: done?.reps ?? top.targetReps[0],
        rir: done?.rir ?? null,
        weight: done?.weight ?? null,
      },
      drop,
      { step: loading.step, floor, loading },
    );
  const owed =
    load === null
      ? null
      : owedBackOffLoads(
          entry.sets,
          load,
          (set) =>
            request.completed.sets.find(
              (log) => log.entryId === entry.id && log.setIndex === set.index && !log.skipped,
            ) ?? null,
          {
            step: loading.step,
            floor,
            loading,
            top: backOffCap(
              top,
              request.completed.sets.find(
                (set) => set.entryId === entry.id && set.setIndex === top.index,
              ),
            ),
            ...(own === undefined ? {} : { own }),
          },
        );
  return { top, owed };
}

/**
 * A lift's target today fitted to the place, and the prescription it was read at: on top set plus
 * back-offs (item 11), the top set's reserve and the back-offs' drop, where the day, the lift and
 * the target allow; else the day's own, straight.
 */
function targetBuilt(
  request: RecalibrationRequest,
  workout: GeneratedWorkout,
  entryId: string | null,
  exercise: CatalogExercise,
  role: TrainingRole,
  prescription: Prescription,
  loading: Loading,
  backOffs: boolean,
): { fitted: NextTarget; asked: Prescription; drop?: number; straight?: true } {
  const built = mainLiftTarget({
    read: (asked, history, sessionsAt) =>
      fitToday(
        request,
        targetToday(
          { ...request, history },
          workout,
          entryId,
          exercise,
          role,
          asked,
          sessionsAt,
          request.history,
        ),
        loading,
        exercise,
        role,
      ),
    prescription,
    suits: backOffsSuit(exercise, role, request.profile),
    profile: request.profile,
    day: backOffs && !straightToday(request),
    exerciseId: exercise.id,
    history: request.history,
    load: { step: loading.step, floor: barWeightFor(exercise, request.profile.units), loading },
    units: request.profile.units,
  });
  return {
    fitted: built.target,
    asked: built.asked,
    ...(built.drop !== undefined ? { drop: built.drop } : {}),
    ...(built.straight ? { straight: true as const } : {}),
  };
}

/** A prescription carrying an effort shift, within the reserve its exercise and the day allow. */
function shifted(
  prescription: Prescription,
  shift: number,
  exercise: CatalogExercise,
  /** The day's own floor (a head cold, Maintenance 33). */
  floor = 0,
): Prescription {
  if (shift === 0) return prescription;
  return {
    ...prescription,
    rir: Math.min(4, Math.max(rirFloor(exercise), floor, prescription.rir + shift)),
  };
}

/** A lift's target today from a prescription, with the work before it this session. */
function targetToday(
  request: RecalibrationRequest,
  workout: GeneratedWorkout,
  /** Null for an exercise not in the workout yet: all of today's work comes before it. */
  entryId: string | null,
  exercise: CatalogExercise,
  role: TrainingRole,
  prescription: Prescription,
  /** When the lift was last trained, where the history passes over its newest sessions (item 11). */
  sessionsAt?: readonly string[],
  /**
   * The whole log the day's fatigue is read from, where the history the target reads passes over
   * the lift's straight days at the back-offs' load (the eighth review of round N: a refit read it
   * off that history, and its reserve drift, as the plan reads it off the whole log).
   */
  log: readonly WorkoutRecord[] = request.history,
): NextTarget {
  const context = sessionContextFor(request, workout, entryId, exercise);
  return recommendNextTarget({
    exercise,
    role,
    prescription,
    history: request.history,
    profile: request.profile,
    fatigueLevel: interpretFatigue(log, request.timestamp).level,
    now: request.timestamp,
    maxes: request.maxes,
    session: { precedingSets: context.precedingSets },
    resets: request.resets ?? null,
    ...(sessionsAt ? { sessionsAt } : {}),
  });
}

/** The effort shift a lift carries, read against its own plain target today. */
function effortShiftOf(
  request: RecalibrationRequest,
  workout: GeneratedWorkout,
  entry: WorkoutEntry,
): number {
  const exercise = requireExercise(entry.exerciseId);
  const plain = prescriptionToday(request, exercise, entry.role);
  return effortShift(
    request,
    entry,
    targetToday(request, workout, entry.id, exercise, entry.role, plain).rir,
  );
}

/** A target on the weights here: lighter in a deload week, and never under the bar. */
function fitToday(
  request: RecalibrationRequest,
  target: NextTarget,
  loading: Loading,
  exercise: CatalogExercise,
  role: TrainingRole,
): NextTarget {
  const deload = request.constraints.deload !== null;
  return targetAtPlace(
    target,
    deload ? { sets: 0, rir: 0, restFactor: 1, loadScale: DELOAD_LOAD_SCALE } : undefined,
    loading,
    barWeightFor(exercise, request.profile.units),
    request.profile.units,
    role,
  );
}

/**
 * A pushed set autoregulation or the coach moved up (Maintenance 23): at the load asked or
 * heavier it takes the range asked and stands in for nothing; still under it, it takes the reps
 * the push gives at its new weight. Reps set by hand (`own`) stay as the lifter set them.
 */
function repush(set: SetPrescription, role: TrainingRole, own = false): void {
  const asked = set.asked;
  if (!asked || set.targetWeight === null) return;
  if (set.targetWeight >= asked.weight - 1e-6) {
    if (!own) set.targetReps = [asked.reps[0], asked.reps[1]];
    delete set.asked;
    return;
  }
  if (own) return;
  const reserve = restCategory(role) === 'strength' ? null : set.targetRir;
  const extra = extraRepsFor(asked.weight, set.targetWeight, asked.reps, reserve);
  set.targetReps = [asked.reps[0] + extra, asked.reps[1] + extra];
}

/** Reps set by hand on a working set, and whether the set was already pushed when they were. */
interface HandReps {
  reps: [number, number];
  rir: number;
  /** The range the set already stands in for, when it has a record. */
  record?: [number, number];
  /** The set's place on a main lift (Maintenance 32, item 11): its reserve is that place's. */
  tier?: SetPrescription['tier'];
}

/** The reps and reserve of an entry's working sets, in order, when the lifter set them by hand. */
function ownReps(entry: WorkoutEntry): HandReps[] {
  if (entry.manual?.reps !== true) return [];
  return entry.sets
    .filter((set) => set.kind === 'working')
    .map((set) => ({
      reps: [set.targetReps[0], set.targetReps[1]],
      rir: set.targetRir,
      ...(set.asked ? { record: [set.asked.reps[0], set.asked.reps[1]] as [number, number] } : {}),
      ...(set.tier ? { tier: set.tier } : {}),
    }));
}

/**
 * Rebuilt working sets take back the reps the lifter set by hand, in order, and the record of
 * what they stand in for where the weights here make less (Maintenance 23).
 */
function withReps(
  sets: SetPrescription[],
  hand: readonly HandReps[],
  asked: SetPrescription['asked'],
): SetPrescription[] {
  let at = 0;
  return sets.map((set) => {
    if (set.kind !== 'working') return set;
    const kept = hand[at];
    at += 1;
    // The reserve stays with the set's place: a top set rebuilt straight takes the day's, not the
    // top set's (the tenth review of round N: the first straight set kept 1 in reserve).
    const next = kept
      ? {
          ...set,
          targetReps: [kept.reps[0], kept.reps[1]] as [number, number],
          targetRir: kept.tier === set.tier ? kept.rir : set.targetRir,
        }
      : { ...set };
    // What they stand in for: the load asked, at the range the set already stood in for (the
    // plan's, where the reps were set on a set already pushed), or at the reps set where they
    // were set at the load (Maintenance 23), as a refit of a started lift records them.
    if (asked) {
      const reps = kept ? (kept.record ?? kept.reps) : asked.reps;
      next.asked = { weight: asked.weight, reps: [reps[0], reps[1]] };
    }
    return next;
  });
}

/**
 * Reps set by hand back on sets rebuilt from an entered max (Maintenance 23), with the record of
 * what they stand in for where the weights here make less: the load asked as the plan fits it,
 * so where the step rule holds the load they stand in for nothing, as when the reps are set after
 * the max. A lift with no load warms up with a few easy reps under them.
 */
function restoreHandReps(
  entry: WorkoutEntry,
  hand: readonly HandReps[],
  request: RecalibrationRequest,
  target: NextTarget,
  loading: Loading,
  exercise: CatalogExercise,
): void {
  const stands = fitToday(request, target, loading, exercise, entry.role).asked;
  entry.sets = withReps(entry.sets, hand, stands);
  const lead = hand[0];
  if (lead && hasNoLoad(exercise)) {
    entry.sets = entry.sets.map((set) =>
      set.kind === 'warmup' ? { ...set, targetReps: easyWarmupReps(lead.reps) } : set,
    );
  }
}

/**
 * A target fitted without moving the reps: reps set by hand stay, so the line names the load
 * alone and no set stands in for anything (Maintenance 23).
 */
function ownTarget(target: NextTarget): NextTarget {
  return { ...target, hold: true, from: null };
}

/** The target a pushed set stands in for (Maintenance 23), to fit again to the weights here. */
function standInTarget(
  asked: NonNullable<SetPrescription['asked']>,
  rir: number,
  hold: boolean,
  from: number | null = null,
): NextTarget {
  return {
    weight: asked.weight,
    reps: [asked.reps[0], asked.reps[1]],
    rir,
    mode: 'maintain',
    increment: 0,
    sessions: 0,
    viaFamily: false,
    confidence: 'low',
    evidence: [],
    setsAdvice: 0,
    from,
    ...(hold ? { hold: true } : {}),
  };
}

function sameAsked(a: SetPrescription['asked'], b: SetPrescription['asked']): boolean {
  if (!a || !b) return a === b;
  return a.weight === b.weight && a.reps[0] === b.reps[0] && a.reps[1] === b.reps[1];
}

/** The line of the note an entry carries by its target: a rack note's, or its cap's. */
function noteLine(progression: EntryProgression | undefined): string | undefined {
  if (!progression) return undefined;
  if (progression.rack) return progression.rack.line;
  if (!progression.capped) return undefined;
  return progression.evidence.find((line) => line.startsWith('Held at the heaviest weight here ('));
}

/** The line and note a refit leaves on the entry: a plate or weight it could not make, or its cap. */
interface RefitNote {
  line: string;
  rack?: RackNote;
  capped?: { at: number };
}

/**
 * A started exercise under new weights: the sets it has logged stay as they are, and the ones
 * still to come land on what the weights here make, with the reps that keep the effort. A load
 * the weights changed goes back to the one asked for once they make it again; reps set by hand
 * stay. True when a set moved.
 */
function refitStarted(
  entry: WorkoutEntry,
  loading: Loading,
  request: RecalibrationRequest,
  isDone: SetDonePredicate,
): boolean {
  const units = request.profile.units;
  const floor = barWeightFor(requireExercise(entry.exerciseId), units);
  const before = entry.progression?.rack;
  // The load the weights here last fitted the lift to, when they made less than asked.
  const planned = before?.loaded ?? entry.progression?.capped?.at ?? null;
  const hold = holdById(entry.exerciseId);
  // Reps set by hand are the lifter's: they stay, and only the load is fitted (Maintenance 23).
  const own = entry.manual?.reps === true;
  // The first working weight still to come, before the refit: ramps follow it only if it moves.
  const leadBefore =
    entry.sets.find(
      (set) => set.kind === 'working' && !isDone(entry.id, set.index) && set.targetWeight !== null,
    )?.targetWeight ?? null;
  let note: RefitNote | null = null;
  let moved = false;
  let changed = false;
  let toCome = false;
  // Whether every set still to come says what it stands in for, so the note can be rewritten.
  let known = true;
  entry.sets = entry.sets.map((set) => {
    if (isDone(entry.id, set.index) || set.targetWeight === null) return set;
    if (set.kind !== 'working') {
      const weight = fitWeight(set.targetWeight, loading, floor);
      if (weight === set.targetWeight) return set;
      moved = true;
      return { ...set, targetWeight: weight };
    }
    toCome = true;
    // What the plan asked for, before any weights changed it: the set says so (Maintenance 23),
    // and a plan saved before then says so through its rack note.
    const changedBefore =
      !set.asked && before !== undefined && Math.abs(set.targetWeight - before.loaded) < 1e-6;
    // Reps set by hand are fitted from the weight they were set at (Maintenance 23): the load a
    // refit recorded them standing in for, at their own range, so it comes back where the weights
    // make it again; otherwise the weight they show.
    const setAt =
      own &&
      set.asked &&
      set.asked.reps[0] === set.targetReps[0] &&
      set.asked.reps[1] === set.targetReps[1]
        ? set.asked.weight
        : set.targetWeight;
    const base: NonNullable<SetPrescription['asked']> = (!own && set.asked) || {
      weight: changedBefore && !own ? before.asked : setAt,
      reps:
        changedBefore && !own
          ? [set.targetReps[0] - before.extra, set.targetReps[1] - before.extra]
          : [set.targetReps[0], set.targetReps[1]],
    };
    // Fitted again as the plan fits a target, the heaviest weight here included: the weights
    // coming back give the load back, and a muscle-building set well short runs to its reserve.
    // It fits from the weight the lift's target moved from, so the step rule holds where the
    // plan's did (Maintenance 23); reps set by hand take no step.
    const from = own ? null : (entry.progression?.from ?? null);
    const fitted = capTarget(
      standInTarget(base, set.targetRir, hold || own, from),
      loading,
      units,
      entry.role,
    );
    const weight = fitted.weight ?? base.weight;
    const targetReps: [number, number] = [fitted.reps[0], fitted.reps[1]];
    // Reps set by hand, fitted under the load they were set at, stand in for it, and back at the
    // load they stand in for nothing (Maintenance 23).
    const asked = own
      ? set.asked && weight >= set.asked.weight - 1e-6
        ? undefined
        : (set.asked ??
          (!hold && weight < base.weight - 1e-6
            ? { weight: base.weight, reps: [base.reps[0], base.reps[1]] as [number, number] }
            : undefined))
      : fitted.asked;
    // The note by the target comes from what the set stands in for; for reps set by hand it
    // names the load alone.
    const askedFit =
      own && asked
        ? capTarget(standInTarget(asked, set.targetRir, true), loading, units, entry.role)
        : null;
    const noteFit =
      askedFit?.weight !== null &&
      askedFit?.weight !== undefined &&
      Math.abs(askedFit.weight - weight) < 1e-6
        ? askedFit
        : fitted;
    if (!(own ? asked : set.asked || changedBefore)) known = false;
    if (!note && (noteFit.rack || noteFit.capped)) {
      note = {
        line: noteFit.evidence.at(-1) ?? '',
        ...(noteFit.rack ? { rack: noteFit.rack } : {}),
        ...(noteFit.capped ? { capped: noteFit.capped } : {}),
      };
    }
    // A pushed set, or one with reps set by hand, stays as it is where the change leaves its lift
    // alone, the fit standing in for what the set does: at the same weight as before, reps a rule
    // moved included, or where the lift's own fit is unchanged and the set sits at a weight
    // autoregulation moved it to that the weights here still make.
    if (
      set.asked &&
      sameAsked(own ? asked : fitted.asked, set.asked) &&
      (Math.abs(weight - set.targetWeight) < 1e-6 ||
        (planned !== null &&
          Math.abs(weight - planned) < 1e-6 &&
          Math.abs(fitWeight(set.targetWeight, loading, floor) - set.targetWeight) < 1e-6))
    ) {
      return set;
    }
    const same =
      weight === set.targetWeight &&
      targetReps[0] === set.targetReps[0] &&
      targetReps[1] === set.targetReps[1];
    if (same && sameAsked(asked, set.asked)) return set;
    changed = true;
    if (!same) moved = true;
    const next: SetPrescription = { ...set, targetWeight: weight, targetReps };
    if (asked) next.asked = asked;
    else delete next.asked;
    return next;
  });
  // Ramps still to come follow a working weight that moved (Maintenance 23): the rest of the
  // ramp the plan makes for the new weight, each heavier than the ramp before it and lighter than
  // the working weight, and gone where there is no room. Only the ramps after the last working
  // set done lead into it. The plan's own ramps sit under its working sets' numbers; a ramp put in
  // since (put back after a long break, or on a lift picked up again) has a later number and
  // climbs on its own, whatever was lifted before the break. A working weight that did not move
  // leaves them as they are.
  const lead =
    entry.sets.find(
      (set) => set.kind === 'working' && !isDone(entry.id, set.index) && set.targetWeight !== null,
    )?.targetWeight ?? null;
  if (lead !== null && leadBefore !== null && Math.abs(lead - leadBefore) > 1e-6) {
    const firstNumber = Math.min(
      ...entry.sets.filter((set) => set.kind === 'working').map((set) => set.index),
    );
    let lastDone = -1;
    entry.sets.forEach((set, at) => {
      if (set.kind === 'working' && isDone(entry.id, set.index)) lastDone = at;
    });
    const leading = entry.sets.filter((set, at) => set.kind === 'warmup' && at > lastDone);
    const liftedOf = (sets: SetPrescription[]) =>
      sets.flatMap((set) => {
        const logged = request.completed.sets.find(
          (one) => one.entryId === entry.id && one.setIndex === set.index,
        );
        const weight = logged && !logged.skipped ? logged.weight : null;
        return weight === null || weight === undefined ? [] : [weight];
      });
    const gone: SetPrescription[] = [];
    const climb = (group: SetPrescription[], lifted: number[]) => {
      const done = group.filter((set) => isDone(entry.id, set.index));
      const pending = group.filter(
        (set) => !isDone(entry.id, set.index) && set.targetWeight !== null,
      );
      if (pending.length === 0) return;
      let below = lifted.length > 0 ? Math.max(...lifted) : null;
      const loads = rampWeights(lead, done.length + pending.length, loading.step, floor).slice(
        done.length,
      );
      pending.forEach((set, index) => {
        const load = loads[index];
        const weight = load === null || load === undefined ? null : fitWeight(load, loading, floor);
        if (
          weight === null ||
          weight >= lead - 1e-6 ||
          (below !== null && weight <= below + 1e-6)
        ) {
          gone.push(set);
          return;
        }
        below = weight;
        if (weight !== set.targetWeight) {
          set.targetWeight = weight;
          moved = true;
        }
      });
    };
    const since = leading.filter((set) => set.index > firstNumber);
    climb(
      leading.filter((set) => set.index < firstNumber),
      liftedOf(leading.filter((set) => isDone(entry.id, set.index))),
    );
    climb(since, liftedOf(since.filter((set) => isDone(entry.id, set.index))));
    if (gone.length > 0) {
      entry.sets = entry.sets.filter((set) => !gone.includes(set));
      entry.warmupSets = Math.max(0, entry.warmupSets - gone.length);
      moved = true;
    }
  }
  // A drop set still to come leaves a lift now pushed to its effort (Maintenance 23).
  if (
    entry.dropSet &&
    entryPushedToEffort(entry) &&
    !entry.sets.some((set) => set.kind === 'drop' && isDone(entry.id, set.index))
  ) {
    entry.sets = entry.sets.filter((set) => set.kind !== 'drop');
    entry.dropSet = false;
    moved = true;
  }
  // The lines change with the sets: a lift the change did not touch keeps what it said, and a
  // finished one keeps the lines it was done with. Where the sets say what they stand in for, a
  // note that no longer fits is rewritten: no "Held at the heaviest weight here (20 lb)" where
  // 50 lb is made, or where a pair of 40s makes it a gap instead.
  // Reps set by hand on a lift the step rule held: its note goes where the weights now make the
  // load it held back from (Maintenance 23).
  const gapClosed =
    own &&
    before !== undefined &&
    Math.abs(fitWeight(before.asked, loading, floor) - before.asked) < 1e-6;
  const stale =
    toCome &&
    (known || gapClosed) &&
    (note as RefitNote | null)?.line !== noteLine(entry.progression);
  if (entry.progression && (changed || stale)) {
    const rest = { ...entry.progression };
    delete rest.rack;
    delete rest.capped;
    const evidence = rest.evidence.filter(
      (line) => line !== before?.line && !line.startsWith('Held at the heaviest weight here ('),
    );
    const found = note as RefitNote | null;
    entry.progression = found
      ? {
          ...rest,
          evidence: [...evidence, found.line],
          ...(found.rack ? { rack: found.rack } : {}),
          ...(found.capped ? { capped: found.capped } : {}),
        }
      : { ...rest, evidence };
  }
  return moved;
}

/**
 * A lift's back-offs still to come at the load the drop gives them with the weights here: off its
 * top set as lifted (`afterTopSet`), or off the load its top set still to come asks (`topSetLoad`),
 * each back-off logged moving the ones after it as its log did, as every replay of them does. At
 * their own reps (`ownRepsOf`): a load a refit fitted them to before, and the reps it added, give
 * way; reps set by hand stay. False where nothing moved.
 */
function refitBackOffs(
  entry: WorkoutEntry,
  request: RecalibrationRequest,
  isDone: SetDonePredicate,
  loading: Loading,
): boolean {
  const top = entry.sets.find((set) => set.tier === 'top');
  const toCome = entry.sets.filter(
    (set) => set.tier === 'back-off' && set.kind === 'working' && !isDone(entry.id, set.index),
  );
  if (toCome.length === 0 || !top || entry.backOffDrop === undefined) return false;
  const after = afterTopSet(request, entry, isDone, false);
  const asks = after ? null : topSetLoad(top);
  const floor = barWeightFor(requireExercise(entry.exerciseId), request.profile.units);
  // Its top set still to come, each back-off still logged moves the ones after it as its log did
  // (the fourteenth review of round N: its top set's log taken back, a refit put every one at the
  // drop, the step an easy back-off gave the ones after it gone).
  const planned =
    asks === null
      ? null
      : owedBackOffLoads(
          entry.sets,
          backOffLoad(asks, entry.backOffDrop, { step: loading.step, floor, loading }),
          (set) =>
            request.completed.sets.find(
              (log) => log.entryId === entry.id && log.setIndex === set.index && !log.skipped,
            ) ?? null,
          { step: loading.step, floor, loading, top: backOffCap(top, undefined) },
        );
  const handReps = entry.manual?.reps === true;
  // Its top set still to come, at its own reps as it now stands, as the plan gives them
  // (`withBackOffs`): a held step's reps, pushed at a place that cannot make the load or given back
  // where it can, move them too (the fifteenth review of round N: fitted to a rack that made the
  // step, the top set came back to 140 × 4-6 and its back-offs stayed at the held step's 6-8).
  const reps = after || handReps ? null : ownRepsOf(top, false);
  let moved = false;
  entry.sets = entry.sets.map((set) => {
    if (!toCome.includes(set)) return set;
    const weight = (after ? after.owed : planned)?.loads.get(set.index) ?? null;
    if (weight === null) return set;
    const next: SetPrescription = { ...set, targetWeight: weight };
    if (reps) next.targetReps = [reps[0], reps[1]];
    else if (set.asked) next.targetReps = ownRepsOf(set, handReps);
    delete next.asked;
    if (
      next.targetWeight !== set.targetWeight ||
      next.targetReps[0] !== set.targetReps[0] ||
      next.targetReps[1] !== set.targetReps[1] ||
      set.asked
    ) {
      moved = true;
    }
    return next;
  });
  return moved;
}

/**
 * The record of a lift's plan that keeps a hard start's ease, fitted to the weights here as the lift
 * is (`fit`), so a copy saved after gives the plan back at this place (the tenth pass of item 42: it
 * gave back the last place's weights; the fourteenth review of round N: on top set plus back-offs,
 * the record was left at weights the place cannot make).
 */
function refitRecord(entry: WorkoutEntry, fit: (record: WorkoutEntry) => void): void {
  const was = entry.eased;
  if (!keepsTheEase(entry) || !was?.sets) return;
  const record: WorkoutEntry = { ...entry, sets: was.sets.map(cloneSet) };
  if (was.progression) record.progression = was.progression;
  else delete record.progression;
  if (was.settings?.manual) record.manual = { ...was.settings.manual };
  else if (was.settings) delete record.manual;
  fit(record);
  entry.eased = {
    ...was,
    sets: record.sets,
    ...(record.progression ? { progression: record.progression } : {}),
    // Its ramps and drop set as the refit left them (the eleventh pass: a copy said "2 warm-up" over
    // one ramp).
    ...(was.settings
      ? {
          settings: {
            ...was.settings,
            warmupSets: record.sets.filter((set) => set.kind === 'warmup').length,
            dropSet: record.sets.some((set) => set.kind === 'drop'),
          },
        }
      : {}),
  };
}

/**
 * One entry's sets still to come, fitted to the weights at the request's place, after a change
 * of weights or, since Maintenance 23, of place: a lift under way or with reps set by hand from
 * what its sets stand in for, one not started from a fresh target there. Logged sets, weights set
 * by hand and a stopped entry stay as they are. True when the entry was fitted again.
 */
function refitEntry(
  entry: WorkoutEntry,
  workout: GeneratedWorkout,
  request: RecalibrationRequest,
  isDone: SetDonePredicate,
  options: { keepRamps?: boolean } = {},
): boolean {
  // A weight set by hand stays as it is (Maintenance 23). On top set plus back-offs one set before
  // the top set was done is the top set's (item 11): its back-offs follow it at the drop, never set
  // by hand, and fit the weights here as any lift's sets do (the twelfth review of round N: they
  // stayed at a load the place could not make, and the next replay moved them).
  const top = entry.sets.find((set) => set.tier === 'top');
  const handTop =
    entry.manual?.weight === true &&
    entry.manual.backOffs === undefined &&
    entry.backOffDrop !== undefined &&
    top !== undefined;
  if ((entry.manual?.weight && !handTop) || isStopped(entry)) return false;
  // Its top set done, its weight set by hand, or the lift fitted in place (under way, or with reps
  // set by hand: below), the back-offs still to come take the drop's load off it, onto the weights
  // here, as every replay of them does: the load item 11 gives them, at the same reps, never a
  // stand-in's (the twelfth review of round N: fitted down as any set, with reps added, they stood a
  // step from where the next replay put them; the thirteenth: before the top set, fitted as stand-ins
  // for its own load, they came back at it). Its other sets still to come fit as ever, a top set's
  // weight set by hand left as it is.
  const touched =
    request.completed.sets.some((set) => set.entryId === entry.id) || keepsTheEase(entry);
  if (
    top !== undefined &&
    entry.backOffDrop !== undefined &&
    entry.manual?.backOffs === undefined &&
    (handTop || isDone(entry.id, top.index) || touched || entry.manual?.reps === true)
  ) {
    const loading = loadingOf(request, requireExercise(entry.exerciseId));
    const fit = (lift: WorkoutEntry) => {
      const backOff = (index: number) =>
        lift.sets.some((set) => set.index === index && set.tier === 'back-off');
      const others = refitStarted(
        lift,
        loading,
        request,
        (id, index) => isDone(id, index) || backOff(index) || (handTop && index === top.index),
      );
      return refitBackOffs(lift, request, isDone, loading) || others;
    };
    const moved = fit(entry);
    refitRecord(entry, fit);
    return moved;
  }
  // A lift with any set done or skipped is fitted in place, so those sets keep their kind and
  // their number (Maintenance 23), and so is one with reps set by hand: they are fitted from the
  // weight they were set at, as on a lift under way. Only a lift untouched takes a fresh target.
  // So is one that keeps a hard start's ease, its sets since undone: it keeps the ease and the
  // changes it had for good (the ninth pass of item 42: refitted fresh, it lost the ease's reserve
  // and its words).
  if (touched || entry.manual?.reps === true) {
    const loading = loadingOf(request, requireExercise(entry.exerciseId));
    const fit = (lift: WorkoutEntry) => refitStarted(lift, loading, request, isDone);
    const moved = fit(entry);
    refitRecord(entry, fit);
    return moved;
  }
  const exercise = requireExercise(entry.exerciseId);
  const plain = prescriptionToday(request, exercise, entry.role);
  const plainTarget = targetToday(request, workout, entry.id, exercise, entry.role, plain);
  // The effort the lift carries ("Make it harder" or "easier", a check-in) stays (Maintenance 24),
  // and so does the reserve the day's catch-up asks of it (the third review of round M: the place's
  // weights, a change of place or busy equipment took it to the lift's own).
  const prescription = shifted(
    plain,
    heldShift(request, workout, exercise, entry.role, effortShift(request, entry, plainTarget.rir)),
    exercise,
    dayFloor(request.constraints),
  );
  const working = entry.sets.filter((set) => set.kind === 'working').length || prescription.sets;
  const context = sessionContextFor(request, workout, entry.id, exercise);
  const loading = loadingOf(request, exercise);
  // On top set plus back-offs where the day and the target leave it (item 11), as the plan builds it.
  const built = targetBuilt(
    request,
    workout,
    entry.id,
    exercise,
    entry.role,
    prescription,
    loading,
    backOffDay(request, workout, entry),
  );
  // As built: a straight day after a session on the structure at the back-offs' load (the second
  // review of round N: the plain target in its place gave the top set's).
  const fitted = built.fitted;
  const floor = barWeightFor(exercise, request.profile.units);
  const load = { weight: fitted.weight, step: loading.step, floor };
  // A lift moved for busy equipment keeps the ramps it has, one added by hand included
  // (Maintenance 25); those past the room under the working weight come first with no weight, as
  // a ramp added by hand comes.
  const warmupSets = Math.max(
    options.keepRamps ? entry.warmupSets : 0,
    rampSetsFor(exercise, entry.role, workout.duration.targetMinutes, context.ramp, load),
  );
  const weighed = Math.min(warmupSets, rampRoom(load));
  entry.warmupSets = warmupSets;
  const sets = [
    ...buildSets({ ...built.asked, sets: 0 }, warmupSets - weighed, exercise),
    ...applyProgression(
      buildSets(
        { ...built.asked, sets: working, restSeconds: entry.restSeconds },
        weighed,
        exercise,
      ),
      fitted,
      loading.step,
      entry.manual ?? {},
      floor,
      loading,
    ),
  ].map((set, index) => ({ ...set, index }));
  entry.sets =
    built.drop === undefined
      ? sets
      : withBackOffs(sets, built.drop, {
          step: loading.step,
          floor,
          loading,
          manual: entry.manual ?? {},
          dayRir: prescription.rir,
        });
  if (built.drop !== undefined) entry.backOffDrop = built.drop;
  else delete entry.backOffDrop;
  if (built.straight) entry.atBackOffs = true;
  else delete entry.atBackOffs;
  // A plan from before an exercise stopped suiting a drop set loses it (Maintenance 23).
  entry.dropSet = entry.dropSet && exercise.dropSetSafe && !entryPushedToEffort(entry);
  if (entry.dropSet) entry.sets.push(dropSetAt(entry.sets.length));
  entry.progression = summarizeProgression(fitted);
  return true;
}

/** What this exercise can be loaded to at the request's place today. */
function loadingOf(
  request: Pick<RecalibrationRequest, 'location' | 'loading' | 'profile'>,
  exercise: CatalogExercise,
): Loading {
  return loadingFor(request.location?.loading, request.loading, exercise, request.profile.units);
}

/**
 * Session context for one entry: what the entries before it have done today
 * (all of them, for an entry not yet in the workout), and the ramp it deserves.
 * `through` counts the entry's own logged sets too, for an exercise picking up again.
 * Sets already logged on lifts that now come after it count too (Maintenance 25): a lift moved
 * for busy equipment, or a row done out of order, was work done before it all the same.
 */
function sessionContextFor(
  request: RecalibrationRequest,
  workout: GeneratedWorkout,
  entryId: string | null,
  exercise: CatalogExercise,
  through = false,
): { precedingSets: number; afterBreak: boolean; ramp: RampContext } {
  const before: WorkoutEntry[] = [];
  const after: WorkoutEntry[] = [];
  let passed = false;
  for (const entry of allEntries(workout.blocks)) {
    if (passed) after.push(entry);
    else if (entry.id === entryId) {
      passed = true;
      if (through) before.push(entry);
    } else before.push(entry);
  }
  // Only what they have done: none of their sets still to come is before it.
  const done = sessionWork(after, request.completed.sets, requireExercise)
    .filter((item) => item.doneAt.length > 0)
    .map((item) => ({ ...item, planned: item.doneAt.length + item.skipped }));
  const earlier = [...sessionWork(before, request.completed.sets, requireExercise), ...done];
  const preceding = precedingWorkToday(exercise, earlier, request.timestamp);
  return {
    precedingSets: preceding.sets,
    afterBreak: preceding.afterBreak,
    ramp: rampContextFor(exercise, earlier, preceding.afterBreak),
  };
}

/**
 * Sets for an exercise taking a place in today's workout: its own target from its history, with
 * the work already done before it today and what this place can load, and the ramps the session
 * calls for. `working` null takes the prescription's count; set indices start at `from`.
 */
function targetedSets(
  request: RecalibrationRequest,
  workout: GeneratedWorkout,
  entryId: string,
  exercise: CatalogExercise,
  role: TrainingRole,
  working: number | null,
  restSeconds: number,
  options: {
    from?: number;
    through?: boolean;
    shift?: number;
    warmups?: number;
    /** The day leaves the lift top set plus back-offs (item 11). */
    backOffs?: boolean;
  } = {},
): {
  sets: SetPrescription[];
  warmupSets: number;
  progression: EntryProgression;
  backOffDrop?: number;
  atBackOffs?: true;
} {
  // A deload week covering the session lightens it like every exercise the plan picks: one
  // more rep in reserve and lighter loads; its set count is the one it takes over. The effort
  // the entry it replaces carried comes with it (Maintenance 24).
  const prescription = shifted(
    prescriptionToday(request, exercise, role),
    options.shift ?? 0,
    exercise,
    dayFloor(request.constraints),
  );
  const context = sessionContextFor(request, workout, entryId, exercise, options.through);
  const loading = loadingOf(request, exercise);
  const floor = barWeightFor(exercise, request.profile.units);
  const targetAt = (
    asked: Prescription,
    history: readonly WorkoutRecord[],
    sessionsAt?: readonly string[],
  ) =>
    fitToday(
      request,
      recommendNextTarget({
        exercise,
        role,
        prescription: asked,
        history,
        profile: request.profile,
        fatigueLevel: interpretFatigue(request.history, request.timestamp).level,
        now: request.timestamp,
        maxes: request.maxes,
        session: { precedingSets: context.precedingSets },
        resets: request.resets ?? null,
        ...(sessionsAt ? { sessionsAt } : {}),
      }),
      loading,
      exercise,
      role,
    );
  // On top set plus back-offs where the day, the lift and the target leave it (item 11); straight
  // after a session on it, at its back-offs' load (the second review of round N).
  const built = mainLiftTarget({
    read: targetAt,
    prescription,
    suits: backOffsSuit(exercise, role, request.profile),
    profile: request.profile,
    day: options.backOffs === true && !straightToday(request),
    exerciseId: exercise.id,
    history: request.history,
    load: { step: loading.step, floor, loading },
    units: request.profile.units,
  });
  const fitted = built.target;
  const asked = built.asked;
  // At least the ramps the lift already has, one added by hand included; those past the room
  // under the working weight come first and keep no weight, as a ramp added by hand comes.
  const load = { weight: fitted.weight, step: loading.step, floor };
  const warmupSets = Math.max(
    options.warmups ?? 0,
    rampSetsFor(exercise, role, workout.duration.targetMinutes, context.ramp, load),
  );
  const weighed = Math.min(warmupSets, rampRoom(load));
  const from = options.from ?? 0;
  const count = working ?? prescription.sets;
  const sets = [
    ...buildSets({ ...asked, sets: 0 }, warmupSets - weighed, exercise),
    ...applyProgression(
      buildSets({ ...asked, sets: count, restSeconds }, weighed, exercise),
      fitted,
      loading.step,
      {},
      floor,
      loading,
    ),
  ].map((set, index) => ({ ...set, index: index + from }));
  const drop = built.drop;
  return {
    sets:
      drop === undefined
        ? sets
        : withBackOffs(sets, drop, {
            step: loading.step,
            floor,
            loading,
            dayRir: prescription.rir,
          }),
    warmupSets,
    progression: summarizeProgression(fitted),
    ...(drop !== undefined ? { backOffDrop: drop } : {}),
    ...(built.straight ? { atBackOffs: true as const } : {}),
  };
}

/**
 * Lifts the rebuild keeps with nothing of them logged yet take a change of the day's settings like
 * every lift not begun, keeping their exercise and place (Maintenance 24): the lift in front, one
 * you pinned, and one you swapped in. Their sets go to the plan's own count under the new settings
 * (`prescriptionForDay`, the generator's rule), never above the sets it has on a cut or under them
 * on a restore, since the fit to time may have trimmed it already, with the new settings' effort
 * and load and the ramps it has; the rebuild then fits them to the time like any lift not begun.
 * One the coach added, one standing in for a stopped lift, and one whose sets, reps or weight you
 * set by hand keep their sets.
 */
function settleKept(
  request: RecalibrationRequest,
  constraints: SessionConstraints,
): { workout: GeneratedWorkout; trimmable: Set<string> } {
  const entries = allEntries(request.workout.blocks);
  const logged = new Set(request.completed.sets.map((set) => set.entryId));
  const standsIn = (entry: WorkoutEntry) =>
    entry.slot !== undefined &&
    entries.some((other) => other !== entry && other.slot === entry.slot && isStopped(other));
  const settling = entries.filter(
    (entry) =>
      (entry.id === request.currentEntryId || keptAsPicked(entry, request)) &&
      // One the coach added sits outside the plan's places, with the sets it offered.
      !(entry.locked && entry.slot === undefined) &&
      !logged.has(entry.id) &&
      !entry.manual?.reps &&
      !entry.manual?.weight &&
      !entry.manual?.sets &&
      !isStopped(entry) &&
      !standsIn(entry) &&
      // One that keeps a hard start's ease, its sets since undone, keeps them, as one under way
      // does (the ninth pass of item 42); a mark alone keeps nothing (the tenth).
      !keepsTheEase(entry),
  );
  const trimmable = new Set<string>();
  if (settling.length === 0) return { workout: request.workout, trimmable };
  const { isDone } = classify(request);
  const workout = cloneWorkout(request.workout);
  const next = { ...request, workout, constraints };
  for (const kept of settling) {
    const { entry, block } = findEntry(workout, kept.id);
    const exercise = requireExercise(entry.exerciseId);
    const base = prescribeFor(exercise, entry.role, request.profile, request.history);
    // The lift to push and the day's extra take the plan's own rule for them (Maintenance 27, the
    // re-check of item 44): a fresh plan and a kept lift agree.
    const mark = pushMarkOf(entry) ?? (entry.push === 'extra' ? ('extra' as const) : undefined);
    const pushedFor = (settings: SessionConstraints) => {
      if (!mark) return null;
      const push = pushDay({
        profile: request.profile,
        history: request.history,
        now: dayOfPlan(request),
        deload: settings.deload !== null && settings.deload !== undefined,
      });
      if (!push || (mark === 'extra' && push.extraSets === null)) return null;
      const own = mark === 'extra' ? extraBase(exercise, request.profile) : base;
      return pushedPrescription(
        push,
        mark,
        own,
        entry.role,
        dayAdjust(settings),
        rirFloor(exercise),
      );
    };
    const planned = (settings: SessionConstraints) =>
      pushedFor(settings) ??
      prescriptionForDay(
        base,
        entry.role,
        dayAdjust(settings),
        settings.deload,
        rirFloor(exercise),
      );
    const ruled = pushedFor(constraints) !== null && pushedFor(request.constraints) !== null;
    const before = planned(request.constraints);
    const after = planned(constraints);
    if (before.sets === after.sets && before.rir === after.rir) continue;
    // The sets the week's need gave are no part of a lift's own count: a day made easier sets it from
    // its own sets, and the week's lie on top, for the day to hold back once (`heldCarry`). Counted
    // as its own, a pinned lift lost them to "Make it easier" and then again to the hold, down to
    // none. On a day made harder they count toward the sets it asks, as they always have.
    // A set moved for the Physique Goal is counted where it belongs: the lift that gave it counts it
    // as its own, and the lift that took it is set from its own sets. The day's settings set each
    // from that count, and the move is laid again on top; where the day now holds it back, it goes
    // home as every such set does (`heldCarry`, `movesSettled`). The second review: rebuilt from
    // the sets it kept and then given the set back, a pinned pushdown had three sets on a day made
    // easier where with no set moved it had two, and a pinned lateral raise, cut with the set and
    // then held back, one where it had two. The re-check's fuzz: a curl in front, made harder from
    // the two it kept, had the set back on top of the harder day's four.
    const taker = entry.gave
      ? workout.blocks.flatMap((b) => b.entries).find((other) => other.id === entry.gave?.to)
      : undefined;
    const gives = taker?.carriedFrom?.includes(entry.id) ? 1 : 0;
    // The sets another lift's place gave it lie on top as well (`givePlaces`), to the most a lift takes
    // for the physique: made easier, the raise in front went from five sets to two.
    const placed = setsPlacedOn(request.workout.places, entry.slot);
    const holds = (entry.carried ?? 0) + placed;
    const weeks = Math.max(0, (entry.carried ?? 0) - (entry.carriedFrom?.length ?? 0));
    const working = entry.sets.filter((set) => set.kind === 'working').length + gives - holds;
    const count =
      after.sets < before.sets
        ? Math.min(after.sets, working)
        : after.sets > before.sets
          ? Math.max(after.sets - weeks, working)
          : working;
    // The lift to push keeps to the push's sets and never goes to failure (Maintenance 27, the
    // review of item 44): a harder day adds no set to it and takes its reserve no lower than one.
    // By the plan's rule it has its count; without one (the push ended since), it adds none.
    const pushed = mark !== undefined;
    const own = pushed && !ruled ? Math.max(Math.min(count, working), Math.min(2, working)) : count;
    // A catch-up or a second workout holds it as it holds every lift (the reviews of round M): a
    // day's setting adds it no set its muscles have no room for beside the plan's other lifts (the
    // third review: "harder" took the pushdown past the triceps' sets, and the bench press out), and
    // takes it under no reserve they ask.
    const spec = catchUpToday(constraints, request.workout);
    const hold = heldIn(spec, exercise, request.profile);
    const room = catchUpRoom(spec, workout, entry, isDone);
    const fitted = Math.min(own, Math.max(room, Math.min(own, working)));
    // The move laid again: the set still given, the sets still taken. A lift the day leaves at its
    // floor gives none: its set comes home now.
    const giving = gives > 0 && fitted - 1 >= setFloor(entry.role) ? 1 : 0;
    const most = placed > 0 ? RULES.physiqueLiftSets.value : MAX_WORKING_SETS;
    const sets = Math.min(most, fitted - giving + holds);
    const over = Math.min(placed, fitted - giving + holds - sets);
    if (over > 0) workout.places = fewerPlacedOn(workout.places, entry.slot, over);
    const rir = Math.max(hold?.minRir ?? 0, pushed ? pushRir(after.rir) : after.rir);
    const built = targetedSets(
      next,
      workout,
      entry.id,
      exercise,
      entry.role,
      sets,
      entry.restSeconds,
      {
        shift: rir - prescriptionToday(next, exercise, entry.role).rir,
        warmups: entry.sets.filter((set) => set.kind === 'warmup').length,
        backOffs: backOffDay(next, workout, entry),
      },
    );
    entry.sets = entry.dropSet ? [...built.sets, dropSetAt(built.sets.length)] : built.sets;
    if (built.backOffDrop !== undefined) entry.backOffDrop = built.backOffDrop;
    else delete entry.backOffDrop;
    if (built.atBackOffs) entry.atBackOffs = true;
    else delete entry.atBackOffs;
    entry.warmupSets = built.warmupSets;
    entry.progression = built.progression;
    if (gives > 0 && giving === 0) {
      // Left at its floor, the lift takes its set home, and the lift that took it gives it up where
      // it is still to come (the second pass of the re-check: kept there too, it counted twice).
      delete entry.gave;
      if (taker && dropCarried(taker, isDone, 1) > 0) {
        const { block: home } = findEntry(workout, taker.id);
        syncRounds(home);
        relabel(home);
      }
    }
    syncRounds(block);
    relabel(block);
    trimmable.add(entry.id);
  }
  return { workout, trimmable };
}

/**
 * The day's ease laid over the plan a change leaves (`easeTheRest`), or the marks of one no longer in
 * force taken off. A hard start holds back the sets the week's need gave the lifts not begun as well,
 * laid with its ease and before it, so the ease takes from a lift's own sets alone; the record each
 * of them keeps is the plan's, those sets still marked, so the next change is made to the plan as it
 * was and holds them back again. Taken off the plan after the ease, they cost the lift a set of its
 * own as well, down to one, and came back with the record as its own at the next change.
 */
function easeLaid(
  workout: GeneratedWorkout,
  request: RecalibrationRequest,
  constraints: SessionConstraints,
): GeneratedWorkout {
  if (!constraints.badStart) {
    return (constraints.lighter?.length ?? 0) > 0
      ? easeTheRest(workout, request, constraints)
      : withoutMarks(workout);
  }
  const { isDone } = classify(request);
  const held = cloneWorkout(workout);
  const lost = weeksSetsOff(held, (entry) => dropCarried(entry, isDone));
  // The plan under the ease says its line for them (`underTheEase`). Where the change took the last
  // lift that held any (a skip, a finish early), none is held back here and the line goes all the same.
  const said = lost.size > 0 || sayCarried(held);
  const eased = easeTheRest(said ? held : workout, request, constraints);
  for (const id of lost) {
    const plan = findEntry(workout, id);
    findEntry(eased, id).entry.eased = recordOf(plan.entry, plan.block);
  }
  return eased;
}

/**
 * A hard start's ease over the lifts still to come (Maintenance 26, the owner's item 42,
 * docs/research/bad-start.md), laid over the plan and never built into it (the sixth pass): every
 * change is made to the plan under it (`underTheEase`), and the ease is laid again over what the
 * change leaves, so no rebuild loses it or eases a lift twice. It is what the day shows beyond what
 * the plan was built with (`shownAdjust` less `dayAdjust`): with a check-in, the larger of each
 * part, never both. A set comes off a lift above the floor a check-in keeps (`setFloor`), never
 * off a count the lifter set, the coach offered or a stopped lift handed on; each set left takes a
 * rep more in reserve (`easedSet`), never heavier. What an eased lift had is kept on it (`eased`),
 * its sets and its own settings, so taking the ease off gives exactly that back. A block with a
 * lift begun keeps its sets, as a lift under way does.
 */
function easeTheRest(
  workout: GeneratedWorkout,
  request: RecalibrationRequest,
  constraints: SessionConstraints,
): GeneratedWorkout {
  const day = easeOf(constraints);
  // A muscle the lifter chose to go lighter on (Maintenance 33, the "too soon" card) takes the hard
  // start's ease too, never on top of one: the larger of each part.
  const lighter = new Set(constraints.lighter ?? []);
  if (day.fewer === 0 && day.reserve === 0 && lighter.size === 0) return workout;
  // With no hard start in force, a mark that keeps a lift's sets has nothing to keep them from, the
  // lighter option in force or not (the first review of Maintenance 33: a lift begun and undone kept
  // its mark, and neither "Lighter" for its own muscle nor a hard start eased it).
  const hardStart = constraints.badStart === true;
  const begun = new Set(request.completed.sets.map((set) => set.entryId));
  const eased = cloneWorkout(hardStart ? workout : withoutMarks(workout));
  for (const block of eased.blocks) {
    if (block.entries.some((entry) => begun.has(entry.id))) {
      // Under way before the ease, a lift keeps its sets for good: an undo of them never brings the
      // ease on unsaid (the eighth pass of item 42). The lighter option's own lifts under way are
      // eased when it is taken (`lightenUnderWay`), and keep its record.
      if (hardStart) {
        for (const entry of block.entries) {
          entry.eased ??= { exerciseId: entry.exerciseId, kept: true };
        }
      }
      continue;
    }
    let changed = false;
    for (const entry of block.entries) {
      const working = entry.sets.filter((set) => set.kind === 'working');
      if (entry.eased || isStopped(entry) || working.length === 0) continue;
      const exercise = requireExercise(entry.exerciseId);
      const light = exercise.primaryMuscles.filter((muscle) => lighter.has(muscle));
      const fewer = Math.max(day.fewer, light.length > 0 ? LIGHTER.sets : 0);
      const reserve = Math.max(day.reserve, light.length > 0 ? LIGHTER.rir : 0);
      if (fewer === 0 && reserve === 0) continue;
      // The hard start's ease takes the loads down as it always has (item 42); the lighter option
      // alone keeps them.
      const hard = day.fewer > 0 || day.reserve > 0;
      const take = easeTake(entry, eased.blocks, fewer, working.length, hard);
      const why = hard
        ? 'Eased for a hard start'
        : `Lighter today for the ${musclesInWords(light)}`;
      if (easeEntry(entry, block, take, reserve, exercise, request, take, why, !hard)) {
        changed = true;
      }
    }
    if (changed) {
      syncRounds(block);
      relabel(block);
    }
  }
  return eased;
}

/**
 * The effort the day's settings put on a lift: read from its sets (Maintenance 24), or, where it
 * keeps a hard start's ease, whose rep in reserve its sets carry too and whose record may be from
 * before a check-in, the day's settings themselves (the fifteenth pass of item 42: read off the
 * eased sets, the ease's rep cancelled "harder"; off the record, a later check-in was missed).
 */
function dayShiftOf(
  request: RecalibrationRequest,
  workout: GeneratedWorkout,
  entry: WorkoutEntry,
): number {
  return keepsTheEase(entry)
    ? (dayAdjust(request.constraints)?.rir ?? 0)
    : effortShiftOf(request, workout, entry);
}

/**
 * The sets the ease takes off a lift of `count` working sets: above the floor a check-in keeps
 * (`setFloor`), never off a count the lifter set, the coach offered, or a stopped lift handed on.
 * The coach's lifts sit outside the plan's places, pinned or unpinned (the seventh pass: an unpin
 * let the ease take a set), and what stands in for a lift stopped under way carries the count it
 * showed, eased already or set by hand (the ninth pass: it lost a set the lifter set).
 */
function easeTake(
  entry: WorkoutEntry,
  blocks: readonly WorkoutBlock[],
  fewer: number,
  count: number,
  /** The hard start's ease, or the lighter option's alone (Maintenance 33). */
  hard = true,
): number {
  // A count a stopped lift handed on: the hard start never takes from it (item 42's ninth pass);
  // the lighter option takes from it unless an ease took from that lift first, which its record of
  // the plan shows (the fifth review of Maintenance 33: taken after a swap, it took no set off what
  // stood in, a set more for the chest than the other order).
  const handed = stoppedBefore(blocks, entry);
  const kept =
    entry.manual?.sets === true ||
    entry.slot === undefined ||
    (hard ? handed.length > 0 : handed.some((lift) => lift.stopped?.record?.sets !== undefined));
  const room = count - fewestLeft(entry, blocks);
  return kept ? 0 : Math.min(fewer, Math.max(0, room));
}

/**
 * The fewest working sets an ease leaves a lift not begun, and a hard start holds the week's back to
 * (`heldCarry`): the floor a check-in keeps (`setFloor`). The floor is the slot's: what stands in
 * counts the sets the lift it took over did, and keeps one of its own, as the lift under way would
 * have kept its sets to the floor. Read without them, a squat stopped at three of its four sets for a
 * sore back left the hack squat after it three more under a hard start, two of them the week's.
 */
function fewestLeft(entry: WorkoutEntry, blocks: readonly WorkoutBlock[]): number {
  const did = stoppedBefore(blocks, entry).reduce(
    (sum, lift) => sum + lift.sets.filter((set) => set.kind === 'working').length,
    0,
  );
  return Math.max(1, setFloor(entry.role) - did);
}

/**
 * The ease laid on one lift: `take` working sets off its end, and each set left `reserve` reps more
 * in reserve (`easedSet`), what it had kept on it as its record and the reason said first. False,
 * and the lift as it was, when nothing moves.
 */
function easeEntry(
  entry: WorkoutEntry,
  block: WorkoutBlock,
  take: number,
  reserve: number,
  exercise: CatalogExercise,
  request: RecalibrationRequest,
  /** The sets the ease itself took, for its words, where `take` holds others too. */
  said = take,
  /** Why, in the lift's reasons: a hard start, or the lighter option (Maintenance 33). */
  why = 'Eased for a hard start',
  /** The lighter option's ease: the loads kept (`easedSet`). */
  keepLoad = false,
): boolean {
  const working = entry.sets.filter((set) => set.kind === 'working');
  const gone = new Set(working.slice(working.length - take));
  const loading = loadingOf(request, exercise);
  const bar = barWeightFor(exercise, request.profile.units);
  const kept = entry.sets.filter((set) => !gone.has(set));
  const sets = easedBackOffs(
    entry,
    kept,
    kept.map((set) =>
      set.kind === 'working'
        ? easedSet(set, reserve, exercise, entry.manual, loading, bar, keepLoad)
        : set,
    ),
    reserve,
    loading,
    bar,
  );
  const moved = sets.some((set) => !entry.sets.includes(set));
  if (take === 0 && !moved) return false;
  entry.eased = recordOf(entry, block);
  entry.sets = sets;
  const what = [said > 0 ? 'a set fewer' : '', moved ? 'a rep more in reserve' : '']
    .filter(Boolean)
    .join(' and ');
  // Said only where the ease itself did something: a set a check-in took is the check-in's (the
  // sixteenth pass: "Eased for a hard start: ." was said).
  if (entry.progression && what) {
    entry.progression = {
      ...entry.progression,
      evidence: [`${why}: ${what}.`, ...entry.progression.evidence],
    };
  }
  return true;
}

/**
 * The lighter option on a lift under way, or paired with one (Maintenance 33): a set fewer off its
 * sets still to come, above the floor and never off a count the lifter set, and each set still to
 * come a rep more in reserve at its load (`easedSet`). Its record is kept for good: the workout
 * never gives it back, a saved copy does.
 */
function lightenUnderWay(
  entry: WorkoutEntry,
  block: WorkoutBlock,
  request: RecalibrationRequest,
  isDone: SetDonePredicate,
  why: string,
): boolean {
  const exercise = requireExercise(entry.exerciseId);
  const working = entry.sets.filter((set) => set.kind === 'working');
  const toCome = working.filter((set) => !isDone(entry.id, set.index));
  if (toCome.length === 0) return false;
  const take =
    entry.manual?.sets === true
      ? 0
      : Math.min(LIGHTER.sets, Math.max(0, working.length - setFloor(entry.role)), toCome.length);
  const gone = new Set(toCome.slice(toCome.length - take));
  const loading = loadingOf(request, exercise);
  const bar = barWeightFor(exercise, request.profile.units);
  const sets = entry.sets
    .filter((set) => !gone.has(set))
    .map((set) =>
      set.kind === 'working' && !isDone(entry.id, set.index)
        ? easedSet(set, LIGHTER.rir, exercise, entry.manual, loading, bar, true)
        : set,
    );
  const moved = sets.some((set) => !entry.sets.includes(set));
  if (take === 0 && !moved) return false;
  entry.eased = { ...recordOf(entry, block), kept: true, lighter: true };
  entry.sets = sets;
  entry.dropSet = sets.some((set) => set.kind === 'drop');
  const what = [take > 0 ? 'a set fewer' : '', moved ? 'a rep more in reserve' : '']
    .filter(Boolean)
    .join(' and ');
  if (entry.progression) {
    entry.progression = {
      ...entry.progression,
      evidence: [`${why}: ${what}.`, ...entry.progression.evidence],
    };
  }
  return true;
}

/**
 * A lift stopped at a place and picked up again where it fits, its muscle under "Lighter": what it
 * owes comes back eased as it went, its loads kept, with the record of the plan the stop kept, as a
 * swap back gives it (`swapBack`; the fourth review of Maintenance 33: the generator's pick-up built
 * it at the plan's level, and the ease, which never lands on a lift begun, passed it by).
 */
function lighterPickedUp(
  workout: GeneratedWorkout,
  request: RecalibrationRequest,
  constraints: SessionConstraints,
): GeneratedWorkout {
  const lighter = new Set(constraints.lighter ?? []);
  if (lighter.size === 0) return workout;
  const stopped = new Map(
    allEntries(request.workout.blocks)
      .filter((entry) => entry.stopped !== undefined)
      .map((entry) => [entry.id, entry]),
  );
  const picked = (entry: WorkoutEntry) =>
    stopped.has(entry.id) &&
    !isStopped(entry) &&
    entry.eased === undefined &&
    requireExercise(entry.exerciseId).primaryMuscles.some((muscle) => lighter.has(muscle));
  if (!allEntries(workout.blocks).some(picked)) return workout;
  const { isDone } = classify(request);
  const next = cloneWorkout(workout);
  for (const block of next.blocks) {
    for (const entry of block.entries) {
      if (!picked(entry)) continue;
      const exercise = requireExercise(entry.exerciseId);
      const loading = loadingOf(request, exercise);
      const bar = barWeightFor(exercise, request.profile.units);
      const record = stopped.get(entry.id)?.stopped?.record;
      entry.eased = { ...(record?.sets ? record : recordOf(entry, block)), kept: true };
      // Its top set done under the ease, the back-offs the pick-up built off it take the plan's own
      // top set's reps and reserve first, as a swap back works them out (`asBackOffs`' `planTop`),
      // so the ease is laid once (the fifth review of Maintenance 33: "Lighter" taken before the top
      // set, back at the gym they came back eased twice).
      const planTop = record?.sets?.find((set) => set.tier === 'top');
      const top = entry.sets.find((set) => set.tier === 'top');
      const shape =
        planTop && top && isDone(entry.id, top.index)
          ? {
              targetReps: ownRepsOf(planTop, false),
              targetRir: backOffRir(planTop.targetRir, dayReserve(request, workout, entry)),
            }
          : null;
      // Stopped before the ease reached it (no record), it takes the ease's set as a lift under way
      // does (`lightenUnderWay`), as what stood in for it took it (the fifth review of Maintenance
      // 33: "Lighter" taken at home, the bench press came back at the gym with the set the dumbbells
      // had given up); one the ease reached before it stopped owes the ease's count already.
      const working = entry.sets.filter((set) => set.kind === 'working');
      const toCome = working.filter((set) => !isDone(entry.id, set.index));
      const take =
        record?.sets || entry.manual?.sets === true
          ? 0
          : Math.min(
              LIGHTER.sets,
              Math.max(0, working.length - setFloor(entry.role)),
              toCome.length,
            );
      const gone = new Set(toCome.slice(toCome.length - take));
      entry.sets = entry.sets
        .filter((set) => !gone.has(set))
        .map((set) => {
          if (set.kind !== 'working' || isDone(entry.id, set.index)) return set;
          const planned = shape && set.tier === 'back-off' ? { ...set, ...shape } : set;
          return easedSet(planned, LIGHTER.rir, exercise, entry.manual, loading, bar, true);
        });
      if (take > 0) {
        syncRounds(block);
        relabel(block);
      }
    }
  }
  return next;
}

/**
 * The ease a hard start lays beyond what the plan was built with (`shownAdjust` less `dayAdjust`):
 * none with no hard start in force, or where a check-in already does as much.
 */
function easeOf(constraints: SessionConstraints): { fewer: number; reserve: number } {
  const shown = shownAdjust(constraints);
  const plan = dayAdjust(constraints);
  return {
    fewer: Math.max(0, (plan?.sets ?? 0) - (shown?.sets ?? 0)),
    reserve: Math.max(0, (shown?.rir ?? 0) - (plan?.rir ?? 0)),
  };
}

/**
 * A lift's record as it stands: its sets, those the week's need gave among them, and reasons, and its
 * own settings with them (its rest, its block's when it has one of its own, its ramps and drop set,
 * and what was set by hand).
 */
function recordOf(entry: WorkoutEntry, block: WorkoutBlock): NonNullable<WorkoutEntry['eased']> {
  return {
    exerciseId: entry.exerciseId,
    sets: entry.sets.map(cloneSet),
    ...weeksMarks(entry),
    ...(entry.progression ? { progression: entry.progression } : {}),
    settings: {
      restSeconds: entry.restSeconds,
      warmupSets: entry.warmupSets,
      dropSet: entry.dropSet,
      ...(entry.manual ? { manual: { ...entry.manual } } : {}),
      ...(block.kind === 'straight' ? { blockRest: block.restBetweenRoundsSeconds } : {}),
    },
  };
}

/** How many of a lift's sets the week's need gave, and for which muscles, to lay on its record. */
function weeksMarks(
  from: Pick<WorkoutEntry, 'carried' | 'carriedFor' | 'asks'>,
): Pick<WorkoutEntry, 'carried' | 'carriedFor' | 'asks'> {
  return {
    ...(from.carried !== undefined ? { carried: from.carried } : {}),
    ...(from.carriedFor !== undefined ? { carriedFor: [...from.carriedFor] } : {}),
    ...(from.asks !== undefined ? { asks: { ...from.asks } } : {}),
  };
}

/**
 * A working set `up` reps more in reserve, never heavier (Maintenance 26, the sixth pass of item
 * 42). Its reps stay on the load the place makes nearest the plan's own rule for that reserve
 * (`loadAtMoreReserve`), where that load is lighter; otherwise it keeps its load and does a rep
 * fewer, a rep more in reserve by the reserve's own meaning. The lighter option keeps every load so
 * (`keepLoad`, Maintenance 33). A hold's seconds stay, as the plan keeps them; a set pushed past what
 * the weights here make keeps its load; a weight set by hand keeps its load, and reps set by hand
 * their reps. The reserve stops at four, as the plan's does.
 */
function easedSet(
  set: SetPrescription,
  up: number,
  exercise: CatalogExercise,
  manual: WorkoutEntry['manual'],
  loading: Loading,
  bar: number | null,
  keepLoad = false,
): SetPrescription {
  const rir = Math.min(4, set.targetRir + up);
  const more = rir - set.targetRir;
  if (more <= 0 || exercise.measure === 'seconds') return set;
  const [low, high] = set.targetReps;
  const weight = set.targetWeight;
  if (!keepLoad && !manual?.weight && !set.asked && weight !== null && weight > 0) {
    const exact = loadAtMoreReserve(weight, high, set.targetRir, more);
    let load = weight;
    for (;;) {
      const lighter = fitWeight(load - 0.01, loading, bar);
      if (lighter >= load - 1e-6 || Math.abs(lighter - exact) >= Math.abs(load - exact) - 1e-6) {
        break;
      }
      load = lighter;
    }
    if (load < weight - 1e-6) return { ...set, targetRir: rir, targetWeight: load };
  }
  if (manual?.reps || high - more < 1) return set;
  return { ...set, targetReps: [Math.max(1, low - more), high - more], targetRir: rir };
}

/**
 * A lift on top set plus back-offs eased (item 42): its back-offs are the plan's own, eased once, as
 * every replay of them works them out: the drop off the top set as eased (`topSetLoad`), at its reps,
 * each a rep more in reserve (the fifteenth review of round N: eased set by set they stood at 140
 * under a top set at 150, where the drop off it puts them at 145; the sixteenth: a rep fewer by
 * `easedSet` and then the lighter drop as well, 90 × 3-5 under a top set at 4-6). A weight they
 * took by hand stays, eased as any set is; reps set by hand stay.
 */
function easedBackOffs(
  entry: WorkoutEntry,
  plan: SetPrescription[],
  eased: SetPrescription[],
  up: number,
  loading: Loading,
  bar: number | null,
): SetPrescription[] {
  const top = eased.find((set) => set.tier === 'top');
  const asks = top ? topSetLoad(top) : null;
  const drop = entry.backOffDrop;
  if (!top || asks === null || drop === undefined || entry.manual?.backOffs !== undefined) {
    return eased;
  }
  const load = backOffLoad(asks, drop, { step: loading.step, floor: bar, loading });
  const handReps = entry.manual?.reps === true;
  const reps = ownRepsOf(top, false);
  return plan.map((set, index) => {
    if (set.tier !== 'back-off') return eased[index] as SetPrescription;
    const own: [number, number] = handReps
      ? [set.targetReps[0], set.targetReps[1]]
      : [reps[0], reps[1]];
    const rir = Math.min(4, set.targetRir + up);
    if (
      set.targetWeight === load &&
      set.targetReps[0] === own[0] &&
      set.targetReps[1] === own[1] &&
      set.targetRir === rir &&
      !set.asked
    ) {
      return set;
    }
    const next: SetPrescription = { ...set, targetWeight: load, targetReps: own, targetRir: rir };
    delete next.asked;
    return next;
  });
}

/**
 * The plan a saved copy keeps (Maintenance 26, the seventh to ninth passes of item 42): every lift a
 * hard start eased has back what it had, under way or not, its own settings too, and no record is
 * kept; a lift stopped on the day goes, its sets to what stood in for it, as a copy loads; and the
 * copy is timed, warmed up and summed up whole for its own length, not for the minutes a rebuild
 * under way left or an end time of the day (the ninth pass: "about 38 min, 8 over" a 30 min left).
 * A saved workout is a plan for another day, and the ease was today's, as an illness's floor is:
 * every set it holds has back what it had, logged or not, and no record of it is kept (the fourth
 * review of Maintenance 33: a copy saved under a head cold gave its plan back at a change to another
 * lift, the day the copy was loaded).
 */
/**
 * What stands in for lifts the lighter option eased under way, once they stopped, holds with their
 * sets done no fewer working sets than their records of the plan (`lighter`): the ease took a set
 * from the lift, and the stand-in came in with what was left, so a copy gives the slot the plan's
 * sets back (the fifth review of Maintenance 33: "Lighter", then a swap or a place, saved the
 * chest's main lift a set short). A hard start's copy keeps what its ease left (item 42's known
 * limit); a slot whose own lift came back holds the plan already (`swapBack`'s record).
 */
function withLighterTaken(workout: GeneratedWorkout): GeneratedWorkout {
  const working = (entry: WorkoutEntry) => entry.sets.filter((set) => set.kind === 'working');
  for (const block of workout.blocks) {
    const [entry] = block.entries;
    if (block.kind !== 'straight' || block.entries.length !== 1 || !entry || isStopped(entry)) {
      continue;
    }
    const handed = stoppedBefore(workout.blocks, entry);
    const eased = handed.filter(
      (lift) => lift.stopped?.record?.lighter && lift.stopped.record.sets,
    );
    const last = working(entry).at(-1);
    if (eased.length === 0 || !last) continue;
    const planned = eased.reduce(
      (sum, lift) =>
        sum + (lift.stopped?.record?.sets ?? []).filter((set) => set.kind === 'working').length,
      0,
    );
    const have =
      working(entry).length + handed.reduce((sum, lift) => sum + working(lift).length, 0);
    let index = Math.max(...entry.sets.map((set) => set.index)) + 1;
    for (let more = planned - have; more > 0; more -= 1) {
      entry.sets.push({ ...cloneSet(last), index: index++ });
    }
  }
  return workout;
}

export function planUnderTheEase(workout: GeneratedWorkout): GeneratedWorkout {
  const restored = cloneWorkout(underTheFloor(workout, emptyCompleted()));
  for (const block of restored.blocks) {
    let changed = false;
    for (const entry of block.entries) {
      const was = entry.eased;
      if (!was) continue;
      if (was.sets && (was.exerciseId === undefined || was.exerciseId === entry.exerciseId)) {
        giveBack(entry, block, was);
        changed = true;
      }
      delete entry.eased;
    }
    if (changed) {
      syncRounds(block);
      relabel(block);
    }
  }
  const plan = withoutStops(withLighterTaken(restored));
  const target = planLength(plan.duration.choice, plan.duration.defaultMinutes, plan.templateId);
  const general = generalWarmupMinutes(target);
  const time = estimateWorkout(
    plan.blocks,
    general,
    requireExercise,
    () => false,
    plan.duration.pace ?? 1,
  );
  const entries = allEntries(plan.blocks);
  const overBy = Math.max(0, Math.round((time.totalMinutes - target) * 10) / 10);
  plan.warmup = {
    generalMinutes: general,
    rampEntryIds: entries.filter((entry) => entry.warmupSets > 0).map((entry) => entry.id),
    note: warmupNote(general, target),
  };
  // Its lines name only lifts it holds (the tenth pass: a lift finished before a place change, which
  // a copy leaves out, was named first), and a fit to another length (minutes left, an end time)
  // says nothing of it.
  keepOrderLines(plan);
  const held = new Set(entries.map((entry) => requireExercise(entry.exerciseId).name));
  plan.explanation = {
    ...plan.explanation,
    time,
    summary: plan.explanation.summary
      .replace(
        /: [0-9]+ exercises in about [0-9]+ min/,
        `: ${entries.length} exercises in about ${Math.round(time.totalMinutes)} min`,
      )
      .replace(/, fitted to the [0-9]+ min left/, ''),
    reasons: plan.explanation.reasons.filter((line) => {
      const named = mainLiftName(line) ?? parsePushLine(line)?.name ?? null;
      return named === null || held.has(named);
    }),
    fittingSteps: plan.duration.targetMinutes === target ? plan.explanation.fittingSteps : [],
  };
  // How far over says the copy's own length, as `refresh` says it, never a length of that day.
  plan.compromises = [
    ...plan.compromises.filter(
      (line) => !/^(Runs about|Even the leanest version runs about) [0-9]+ min over /.test(line),
    ),
    ...(overBy > 1 ? [`Runs about ${Math.round(overBy)} min over ${target} min.`] : []),
  ];
  plan.duration = {
    ...plan.duration,
    targetMinutes: target,
    estimatedMinutes: Math.round(time.totalMinutes),
    overByMinutes: overBy,
  };
  // The line for the week's sets counts those the copy holds, in the room its own length leaves: a
  // lift stopped is out of it, and the minutes left that day are not its own.
  sayCarried(plan);
  return withoutEase(plan);
}

/**
 * A saved plan as it loads (Maintenance 28, the review of item 4): its lifts as saved, timed at the
 * lifter's pace as it reads now, with the line that says so. A pace forgotten since the plan was
 * saved is gone from it, and one learned since is in it.
 */
export function planAtPace(workout: GeneratedWorkout, pace: PersonalPace): GeneratedWorkout {
  const plan = cloneWorkout(workout);
  const time = estimateWorkout(
    plan.blocks,
    plan.warmup.generalMinutes,
    requireExercise,
    () => false,
    pace.factor,
  );
  const target = plan.duration.targetMinutes;
  const overBy = Math.max(0, Math.round((time.totalMinutes - target) * 10) / 10);
  const reasons = plan.explanation.reasons.filter((line) => !isPaceLine(line));
  const line = paceReason(pace);
  if (line) {
    // Where a plan built today says it: before the line on rests and techniques.
    const at = reasons.findIndex((reason) => / rests; supersets (on|off), /.test(reason));
    reasons.splice(at < 0 ? reasons.length : at, 0, line);
  }
  plan.explanation = {
    ...plan.explanation,
    time,
    reasons,
    summary: plan.explanation.summary.replace(
      /: ([0-9]+) exercises in about [0-9]+ min/,
      `: $1 exercises in about ${Math.round(time.totalMinutes)} min`,
    ),
  };
  plan.compromises = [
    ...plan.compromises.filter(
      (line) => !/^(Runs about|Even the leanest version runs about) [0-9]+ min over /.test(line),
    ),
    ...(overBy > 1 ? [`Runs about ${Math.round(overBy)} min over ${target} min.`] : []),
  ];
  const duration = {
    ...plan.duration,
    estimatedMinutes: Math.round(time.totalMinutes),
    overByMinutes: overBy,
  };
  delete duration.pace;
  if (pace.factor !== 1) duration.pace = pace.factor;
  plan.duration = duration;
  return plan;
}

/**
 * The plan under a hard start's ease (Maintenance 26, the sixth pass of item 42): each lift eased
 * in a block not begun has back what it had. A lift under way keeps the ease for good (the eighth
 * pass): its record is kept, never given back, so neither an undo of its sets nor a later change
 * puts back a plan that other changes have since passed by, and its own changes stand. The same
 * object when nothing comes back or is kept.
 */
function underTheEase(workout: GeneratedWorkout, completed: CompletedWork): GeneratedWorkout {
  const begun = new Set(completed.sets.map((set) => set.entryId));
  const kept = keepUnderWay(workout, begun);
  const held = (entry: WorkoutEntry) => entry.eased !== undefined && !entry.eased.kept;
  if (!kept.blocks.some((block) => block.entries.some(held))) return kept;
  const bare = cloneWorkout(kept);
  let weeks = false;
  for (const block of bare.blocks) {
    if (!block.entries.some(held)) continue;
    for (const entry of block.entries) {
      const was = entry.eased;
      if (!was || was.kept) continue;
      // A record of another exercise is none of this one's (the seventh pass): it goes.
      if (was.exerciseId !== undefined && was.exerciseId !== entry.exerciseId) {
        delete entry.eased;
        continue;
      }
      giveBack(entry, block, was);
      weeks ||= was.carried !== undefined;
      delete entry.eased;
    }
    syncRounds(block);
    relabel(block);
  }
  if (weeks) sayCarried(bare);
  return bare;
}

/**
 * The records of blocks begun kept for good (the eighth pass of item 42), the same object when there
 * are none to keep: a change made while a lift is under way passes its record by, which then could
 * only give a stale plan back. A set logged and undone before any change ran leaves the record the
 * plan it was, and the lift takes it back with the rest (the twelfth pass took back the eleventh's
 * keeping on every undo, which held a set logged by mistake out of "Back to plan").
 */
function keepUnderWay(workout: GeneratedWorkout, begun: ReadonlySet<string>): GeneratedWorkout {
  const held = (entry: WorkoutEntry) => entry.eased !== undefined && !entry.eased.kept;
  const under = (block: WorkoutBlock) =>
    block.entries.some((entry) => begun.has(entry.id)) && block.entries.some(held);
  if (!workout.blocks.some(under)) return workout;
  return {
    ...workout,
    blocks: workout.blocks.map((block) =>
      under(block)
        ? {
            ...block,
            entries: block.entries.map((entry) =>
              held(entry) ? { ...entry, eased: { ...entry.eased, kept: true } } : entry,
            ),
          }
        : block,
    ),
  };
}

/**
 * A lift's record given back: its sets, those the week's need gave marked again, and reasons, and,
 * from a record made since the ninth pass of item 42, its own settings with them (its rest, its
 * block's when it has one of its own, its ramps and drop set, and what was set by hand). The plan's
 * own line for the week's sets is the caller's to say again (`sayCarried`).
 */
function giveBack(
  entry: WorkoutEntry,
  block: WorkoutBlock,
  was: NonNullable<WorkoutEntry['eased']>,
): void {
  // A record whose sets cannot be read gives back none, nor marks for them: laid on the sets the ease
  // left, they had the next hold take the lift's own, to none at all.
  if (was.sets) {
    entry.sets = was.sets.map(cloneSet);
    Object.assign(entry, weeksMarks(was));
  }
  if (was.progression) entry.progression = was.progression;
  else delete entry.progression;
  const settings = was.settings;
  if (!settings) return;
  entry.restSeconds = settings.restSeconds;
  entry.warmupSets = settings.warmupSets;
  entry.dropSet = settings.dropSet;
  if (settings.manual) entry.manual = { ...settings.manual };
  else delete entry.manual;
  if (block.kind === 'straight' && settings.blockRest !== undefined) {
    block.restBetweenRoundsSeconds = settings.blockRest;
  }
}

/**
 * With no hard start in force, a mark that keeps a lift's sets has nothing to keep them from: it
 * goes, so a hard start told later eases that lift where nothing of it is logged (the ninth pass of
 * item 42: a lift begun before one hard start, its sets undone, was never eased by the next). A
 * record with sets, on a lift that was under way, stays: that lift keeps the ease for good.
 */
function withoutMarks(workout: GeneratedWorkout): GeneratedWorkout {
  const marked = (entry: WorkoutEntry) => entry.eased?.kept === true && !entry.eased.sets;
  if (!allEntries(workout.blocks).some(marked)) return workout;
  const plain = cloneWorkout(workout);
  for (const entry of allEntries(plain.blocks)) if (marked(entry)) delete entry.eased;
  return plain;
}

/**
 * What a change of the day's settings did to the lifts still to come (Maintenance 24): fewer or
 * more sets, more or less in reserve. The check-in's words come from it, so at their fewest sets a
 * cut that takes none says only what moved. A lift stopped here, for a sore joint or the place,
 * gave its sets to a stand-in, which is no cut.
 */
function dayChange(
  request: RecalibrationRequest,
  workout: GeneratedWorkout,
): { fewer: boolean; more: boolean; easier: boolean; harder: boolean } {
  const { isDone } = classify(request);
  const before = new Map(allEntries(request.workout.blocks).map((entry) => [entry.id, entry]));
  const toDo = (entry: WorkoutEntry) =>
    entry.sets.filter((set) => set.kind === 'working' && !isDone(entry.id, set.index));
  const change = { fewer: false, more: false, easier: false, harder: false };
  for (const entry of allEntries(workout.blocks)) {
    const old = before.get(entry.id);
    if (!old || old.exerciseId !== entry.exerciseId || isStopped(entry)) continue;
    const [was, now] = [toDo(old), toDo(entry)];
    if (now.length < was.length) change.fewer = true;
    if (now.length > was.length) change.more = true;
    const [from, to] = [was[0]?.targetRir, now[0]?.targetRir];
    if (from === undefined || to === undefined) continue;
    if (to > from) change.easier = true;
    if (to < from) change.harder = true;
  }
  return change;
}

/**
 * After a long break the entry in front of the lifter gets one light ramp
 * set back before its remaining working sets, at three fifths of the load; a lift with no load
 * takes a few easy reps with no weight (Maintenance 23).
 * Nothing changes when its sets are all logged or a ramp is already waiting.
 */
function rampBack(workout: GeneratedWorkout, request: RecalibrationRequest): string | null {
  if (!request.currentEntryId) return null;
  const { isDone } = classify(request);
  const found = allEntries(workout.blocks).find((entry) => entry.id === request.currentEntryId);
  if (!found) return null;
  const nextIndex = found.sets.findIndex(
    (set) => set.kind !== 'drop' && !isDone(found.id, set.index),
  );
  if (nextIndex < 0) return null;
  const next = found.sets[nextIndex] as SetPrescription;
  if (next.kind === 'warmup') return null;
  const exercise = requireExercise(found.exerciseId);
  const loading = loadingOf(request, exercise);
  const floor = barWeightFor(exercise, request.profile.units);
  const room = rampRoom({ weight: next.targetWeight, step: loading.step, floor });
  if (room < 1) return null;
  const [weight] = rampWeights(next.targetWeight, 1, loading.step, floor);
  // A pushed set's ramp reads the range it stands in for, never the push's extra reps.
  const reps = next.asked?.reps ?? next.targetReps;
  found.sets.splice(nextIndex, 0, {
    index: nextSetIndex(found),
    kind: 'warmup',
    targetReps: hasNoLoad(exercise)
      ? easyWarmupReps(reps)
      : [Math.max(3, reps[0]), Math.max(5, reps[1])],
    targetRir: 5,
    // No working weight, no ramp weight: never a made-up one.
    targetWeight:
      weight === undefined || weight === null ? null : fitWeight(weight, loading, floor),
    restSeconds: 45,
  });
  found.warmupSets += 1;
  if (!workout.warmup.rampEntryIds.includes(found.id)) workout.warmup.rampEntryIds.push(found.id);
  return exercise.name;
}

function dropSetAt(index: number): SetPrescription {
  return {
    index,
    kind: 'drop',
    targetReps: [8, 12],
    targetRir: 0,
    targetWeight: null,
    restSeconds: 0,
  };
}

/** An entry id the workout does not use yet. */
function spareEntryId(workout: GeneratedWorkout, before: GeneratedWorkout): string {
  // Past the names the plan had before the change too: a lift the change left out has freed its
  // name, and the change list would read the stand-in as its replacement (the seventeenth review of
  // round M: "Hurts" left the plank out, then named the reverse lunge for the split squat after it).
  const numbers = [...allEntries(workout.blocks), ...allEntries(before.blocks)].map((entry) =>
    Number(/^e(\d+)$/.exec(entry.id)?.[1] ?? 0),
  );
  return `e${Math.max(0, ...numbers) + 1}`;
}

/** The muscles an entry was chosen for, as far as the exercise swapped in trains them. */
function chosenForSwap(chosenFor: readonly MuscleId[], exercise: CatalogExercise): MuscleId[] {
  const overlap = chosenFor.filter((muscle) => exercise.primaryMuscles.includes(muscle));
  return overlap.length > 0 ? overlap : [...exercise.primaryMuscles];
}

function pairedId(kind: WorkoutBlock['kind'], members: readonly WorkoutEntry[]): string {
  return `${kind === 'circuit' ? 'c' : 's'}-${members.map((member) => member.id).join('-')}`;
}

function straightFor(member: WorkoutEntry): WorkoutBlock {
  return {
    id: `b-${member.id}`,
    kind: 'straight',
    label: requireExercise(member.exerciseId).name,
    entries: [member],
    rounds: roundsOf(member),
    restBetweenRoundsSeconds: member.restSeconds,
  };
}

/**
 * Ends a pairing whose rounds can no longer line up: the entry leaving (and a stand-in after it)
 * runs its own sets, and the moves left run theirs, still paired when two or more are left.
 */
function endPairing(
  workout: GeneratedWorkout,
  block: WorkoutBlock,
  leaving: WorkoutEntry,
  following: WorkoutEntry[] = [],
): void {
  const at = workout.blocks.indexOf(block);
  const others = block.entries.filter((member) => member !== leaving);
  const rest: WorkoutBlock[] =
    others.length >= 2
      ? [
          {
            ...block,
            kind: others.length === 2 ? 'superset' : 'circuit',
            id: pairedId(others.length === 2 ? 'superset' : 'circuit', others),
            entries: others,
          },
        ]
      : others.map(straightFor);
  for (const paired of rest) {
    syncRounds(paired);
    relabel(paired);
  }
  workout.blocks.splice(at, 1, straightFor(leaving), ...following.map(straightFor), ...rest);
}

/**
 * Puts a stand-in right after the entry it follows. In a pairing whose rounds have not started
 * it takes the stopped move's place and the pairing goes on. Once rounds are under way the
 * moves' sets no longer line up round by round, so the pairing ends and each move runs its own
 * sets from here.
 */
function placeStandIn(
  workout: GeneratedWorkout,
  entry: WorkoutEntry,
  block: WorkoutBlock,
  stand: WorkoutEntry,
  isDone: SetDonePredicate,
): void {
  const at = workout.blocks.indexOf(block);
  if (block.kind === 'straight') {
    workout.blocks.splice(at + 1, 0, straightFor(stand));
    return;
  }
  const others = block.entries.filter((member) => member !== entry);
  const underway = others.some((member) =>
    member.sets.some((set) => set.kind === 'working' && isDone(member.id, set.index)),
  );
  if (!underway) {
    block.entries = block.entries.map((member) => (member === entry ? stand : member));
    block.id = pairedId(block.kind, block.entries);
    syncRounds(block);
    relabel(block);
    workout.blocks.splice(at, 0, straightFor(entry));
    return;
  }
  endPairing(workout, block, entry, [stand]);
}

/**
 * A lift not begun, planned at another range for a coach's step (`trialsOf`): its own target there,
 * weight and all, at the sets and the effort it has, as its next session is planned. Set by hand, the
 * range alone changed, and a squat of 180 for 4 to 6 was asked for 8 to 12.
 */
function planAtRange(
  request: RecalibrationRequest,
  workout: GeneratedWorkout,
  entry: WorkoutEntry,
  reps: [number, number],
): void {
  const exercise = requireExercise(entry.exerciseId);
  const history = withTrials(request.history, new Map([[exercise.id, { reps, left: 1 }]]));
  const built = targetedSets(
    { ...request, history: [...history] },
    workout,
    entry.id,
    exercise,
    entry.role,
    entry.sets.filter((set) => set.kind === 'working').length,
    entry.restSeconds,
    {
      shift: heldShift(request, workout, exercise, entry.role, dayShiftOf(request, workout, entry)),
      backOffs: backOffDay(request, workout, entry),
    },
  );
  const drops = entry.sets.filter((set) => set.kind === 'drop').length;
  entry.sets = built.sets;
  for (let left = drops; left > 0; left -= 1) entry.sets.push(dropSetAt(nextSetIndex(entry)));
  entry.warmupSets = built.warmupSets;
  entry.progression = built.progression;
  if (built.backOffDrop !== undefined) entry.backOffDrop = built.backOffDrop;
  else delete entry.backOffDrop;
  if (built.atBackOffs) entry.atBackOffs = true;
  else delete entry.atBackOffs;
  withoutHandTargets(entry);
}

/** A lift's working sets but those asked for on it alone: what one swapped in for it takes over. */
function setsHandedOn(from: Pick<WorkoutEntry, 'sets' | 'carried' | 'asks'>): number {
  const { own, coach } = givenOn(from);
  const all = from.sets.filter((set) => set.kind === 'working').length;
  return Math.max(Math.min(1, all), all - own - coach);
}

/** Takes the marks of what was asked for on a lift alone off it, and its links to sets moved for that. */
function withoutAsked(workout: GeneratedWorkout, entry: WorkoutEntry): void {
  const byId = new Map(allEntries(workout.blocks).map((one) => [one.id, one]));
  markGiven(entry, { own: 0, coach: 0, week: givenOn(entry).week });
  const moved = (entry.carriedFrom ?? []).filter((id) => !byId.get(id)?.gave?.by);
  if (moved.length > 0) entry.carriedFrom = moved;
  else delete entry.carriedFrom;
}

/** The marks of the sets a lift was given for the week, without those asked for on it alone. */
function weeksAlone(from: Pick<WorkoutEntry, 'carried' | 'carriedFor' | 'asks'>) {
  const marks = weeksMarks(from);
  markGiven(marks, { own: 0, coach: 0, week: givenOn(from).week });
  return marks;
}

/**
 * Swaps the exercise of one entry. An entry not started takes the new exercise whole, keeping
 * its role and rest. One with sets logged or skipped keeps them under the exercise they were
 * done on (Maintenance 22): it stops there, and the new exercise follows it for the working sets
 * still to come, targeted as its own lift after today's work. Before, the entry was renamed and
 * kept the old exercise's targets (a barbell's weight asked of each dumbbell) and filed the sets
 * already logged under the new name. Swapping to an exercise stopped earlier today picks that one
 * up again instead of adding it twice.
 */
function applySubstitution(
  workout: GeneratedWorkout,
  entry: WorkoutEntry,
  block: WorkoutBlock,
  exercise: CatalogExercise,
  request: RecalibrationRequest,
  locking: boolean,
): void {
  // The day's extra has no place of the plan's to fill again: a swap of it is kept, for comfort or
  // pain too, as a replacement is (the re-check of item 44).
  const lock = locking || entry.push === 'extra';
  const earlier = stoppedBefore(workout.blocks, entry).find(
    (candidate) => candidate.exerciseId === exercise.id,
  );
  if (earlier) {
    swapBack(workout, entry, earlier, request, lock);
    return;
  }
  if (request.completed.sets.some((set) => set.entryId === entry.id)) {
    standIn(workout, entry, block, exercise, request, lock);
    return;
  }
  const previousId = entry.exerciseId;
  // A lift keeping a hard start's ease, nothing of it logged, hands its place on as it stands: what
  // comes in is planned at the lift's plan and eased as the layer eases, to the count the lift
  // showed, kept for good as on the lift, the plan kept for a saved copy (the eleventh to fifteenth
  // passes of item 42: it was eased again, took the plan's count unsaid, came in at the plan's
  // reserve, undid an end time's trim, and was half-eased where its own plan asks another reserve).
  // A count set by hand comes in as set, and none of it is the week's: marked so, a copy of the one
  // set left held two of the week's. A lift marked under way before the hard start hands the mark
  // on, so no ease lands on what comes in.
  const plan = keepsTheEase(entry) ? entry.eased?.sets : undefined;
  const marked = entry.eased?.kept === true && entry.eased.sets === undefined;
  // What its lifter or a coach's step asked more of the lift swapped out is none of this one's: it comes
  // in with the rest of its sets, those of the week's marked. A count set by hand comes in as set, the
  // ease taking no set from it (the fifteenth pass).
  const byHand = entry.manual?.sets === true;
  const under = plan && !byHand ? { ...entry.eased, sets: plan } : undefined;
  const weeks = under ? weeksAlone(under) : {};
  const shown = byHand ? workingSets(entry).length : setsHandedOn(entry);
  const planned = under ? setsHandedOn(under) : shown;
  const shift = heldShift(
    request,
    workout,
    exercise,
    entry.role,
    dayShiftOf(request, workout, entry),
  );
  const taken = Math.max(0, planned - shown);
  // The ease as the layer lays it on what comes in: its sets for the words, and its rep in reserve,
  // as the day's settings leave it (the fifteenth pass: matched to the lift's reserve, what came in
  // was half-eased where its own plan asks another, and a check-in's rep counted twice).
  const ease = easeOf({ ...request.constraints, badStart: true });
  const said = Math.min(taken, easeTake(entry, workout.blocks, ease.fewer, planned));
  // No more sets than the day's muscles it works have left beside the plan's other lifts (the
  // twelfth review of round M: a Romanian deadlift for the squat gave the hamstrings three for two).
  const room = catchUpRoom(
    catchUpToday(request.constraints, workout),
    workout,
    { ...entry, exerciseId: exercise.id },
    classify(request).isDone,
  );
  const built = targetedSets(
    request,
    workout,
    entry.id,
    exercise,
    entry.role,
    planned > 0 ? Math.max(1, Math.min(planned, room)) : null,
    entry.restSeconds,
    { shift, backOffs: backOffDay(request, workout, entry) },
  );
  entry.sets = built.sets;
  entry.progression = built.progression;
  entry.warmupSets = built.warmupSets;
  if (built.backOffDrop !== undefined) entry.backOffDrop = built.backOffDrop;
  else delete entry.backOffDrop;
  if (built.atBackOffs) entry.atBackOffs = true;
  else delete entry.atBackOffs;
  withoutHandTargets(entry);
  if (entry.dropSet) {
    if (exercise.dropSetSafe && !entryPushedToEffort(entry)) {
      entry.sets.push(dropSetAt(nextSetIndex(entry)));
    } else entry.dropSet = false;
  }
  entry.exerciseId = exercise.id;
  // Its sets are built afresh for another exercise: a hard start's record of the old one is no
  // part of them (the seventh pass of item 42: a later change put the old exercise's back), nor is
  // what was asked more of the old one, a set moved for which goes home (`movesSettled`).
  delete entry.eased;
  withoutAsked(workout, entry);
  if (plan) {
    // Eased under way by the lighter option alone (`lightenUnderWay`), what comes in is eased as it
    // eases, its loads kept and in its words (the first review of Maintenance 33).
    const lighter = new Set(
      request.constraints.badStart ? [] : (request.constraints.lighter ?? []),
    );
    const light = requireExercise(previousId).primaryMuscles.filter((muscle) =>
      lighter.has(muscle),
    );
    if (light.length > 0) {
      const why = `Lighter today for the ${musclesInWords(light)}`;
      easeEntry(entry, block, taken, LIGHTER.rir, exercise, request, said, why, true);
    } else {
      easeEntry(entry, block, taken, ease.reserve, exercise, request, said);
    }
    entry.eased = { ...(entry.eased ?? recordOf(entry, block)), ...weeks, kept: true };
  } else if (marked) {
    entry.eased = { exerciseId: exercise.id, kept: true };
  }
  // Swapped again, it still says what today's plan had; swapped back to that, it says nothing.
  // What a kept swap put it in for (`standsFor`) stays: the keep switch reads it.
  const own = entry.replacedFrom ?? previousId;
  if (own === exercise.id) delete entry.replacedFrom;
  else entry.replacedFrom = own;
  entry.locked = lock || entry.locked;
  entry.chosenFor = chosenForSwap(entry.chosenFor, exercise);
  relabel(block);
}

/** The working sets a lift has still to come that what takes its place takes over (`notHandedOn`). */
function leftToHandOn(
  workout: GeneratedWorkout,
  entry: WorkoutEntry,
  isDone: (entryId: string, setIndex: number) => boolean,
): number {
  const { own, coach, week } = notHandedOn(entry, isDone, allEntries(workout.blocks), true);
  const toDo = entry.sets.filter((set) => set.kind === 'working' && !isDone(entry.id, set.index));
  return toDo.length - own - coach - week;
}

/**
 * What a swap comes to: where the sets left were others', moved here for the Physique Goal, the lift
 * stops at the sets done and nothing comes in for it (a swap that brought none said it had). They go
 * home, or nowhere where the lift that gave them is begun or settled.
 */
function swapSaid(
  workout: GeneratedWorkout,
  from: CatalogExercise,
  to: CatalogExercise,
  made: string,
): string {
  const cameIn = allEntries(workout.blocks).some(
    (entry) => entry.exerciseId === to.id && !isStopped(entry),
  );
  return cameIn
    ? made
    : `${from.name} stops at the sets done: what was left had come from another lift, so nothing comes in for it.`;
}

/** A started entry stops at its logged sets, and the new exercise follows it for the rest. */
function standIn(
  workout: GeneratedWorkout,
  entry: WorkoutEntry,
  block: WorkoutBlock,
  exercise: CatalogExercise,
  request: RecalibrationRequest,
  lock: boolean,
): void {
  const { isDone } = classify(request);
  // The lift owes what it shows still to come: under a hard start's ease, the sets the ease left,
  // and the stand-in takes no set more (the ninth pass of item 42). A set moved for the Physique
  // Goal goes back to the lift that gave it, and one asked for on this lift alone is no other's, but
  // for the last (`notHandedOn`).
  const owed = leftToHandOn(workout, entry, isDone);
  const dropOwed = entry.sets.some((set) => set.kind === 'drop' && !isDone(entry.id, set.index));
  // The effort the lift carried, read before it stops (Maintenance 24), and what the day's catch-up
  // asks of what comes in (the second review of round M).
  const shift = heldShift(
    request,
    workout,
    exercise,
    entry.role,
    dayShiftOf(request, workout, entry),
  );
  closeAtLogged(entry, isDone, allEntries(workout.blocks), 'swap', true);
  syncRounds(block);
  relabel(block);
  if (owed === 0) return;
  const stand: WorkoutEntry = {
    id: spareEntryId(workout, request.workout),
    exerciseId: exercise.id,
    role: entry.role,
    sets: [],
    restSeconds: entry.restSeconds,
    warmupSets: 0,
    dropSet: false,
    chosenFor: chosenForSwap(entry.chosenFor, exercise),
    locked: lock || entry.locked,
    pinned: false,
    ...(entry.slot === undefined ? {} : { slot: entry.slot }),
    replacedFrom: entry.exerciseId,
    // The stand-in carries on the day's extra: it leads in its place (the re-check of item 44).
    ...(entry.push === 'extra' ? { push: 'extra' as const } : {}),
  };
  placeStandIn(workout, entry, block, stand, isDone);
  // Within what the day's muscles have left, the lift's own sets done counted (the twelfth review).
  const room = catchUpRoom(catchUpToday(request.constraints, workout), workout, stand, isDone);
  const built = targetedSets(
    request,
    workout,
    stand.id,
    exercise,
    entry.role,
    Math.max(1, Math.min(owed, room)),
    entry.restSeconds,
    { shift },
  );
  stand.sets = built.sets;
  stand.warmupSets = built.warmupSets;
  stand.progression = built.progression;
  // A straight day at the back-offs' load, saved as one, as a change of place saves it (the fifth
  // review of round N).
  if (built.atBackOffs) stand.atBackOffs = true;
  if (dropOwed && exercise.dropSetSafe && !entryPushedToEffort(stand)) {
    stand.sets.push(dropSetAt(nextSetIndex(stand)));
    stand.dropSet = true;
  }
  const { block: home } = findEntry(workout, stand.id);
  syncRounds(home);
  relabel(home);
  if (stand.warmupSets > 0) workout.warmup.rampEntryIds.push(stand.id);
}

/**
 * Swapping to an exercise stopped earlier today picks it up again for the working sets the
 * swapped entry still owed, instead of adding it twice. The swapped entry stops at its logged
 * sets, or goes when it has none.
 */
function swapBack(
  workout: GeneratedWorkout,
  entry: WorkoutEntry,
  stopped: WorkoutEntry,
  request: RecalibrationRequest,
  lock: boolean,
): void {
  const { isDone } = classify(request);
  // The stand-in's own record, read before it stops (which drops it): the plan's sets it had still
  // to come where "Lighter" took one off it (the third review of Maintenance 33).
  const standIn =
    entry.eased?.sets &&
    (entry.eased.exerciseId === undefined || entry.eased.exerciseId === entry.exerciseId)
      ? entry.eased.sets.filter((set) => set.kind === 'working' && !isDone(entry.id, set.index))
          .length
      : 0;
  // The lift owes what it shows still to come, eased or set by hand (the ninth pass of item 42), but
  // for what no other takes over (`notHandedOn`).
  const owed = leftToHandOn(workout, entry, isDone);
  const dropOwed = entry.sets.some((set) => set.kind === 'drop' && !isDone(entry.id, set.index));
  // The effort the lift swapped away carried, read before it stops (Maintenance 24).
  const shift = dayShiftOf(request, workout, entry);
  if (request.completed.sets.some((set) => set.entryId === entry.id)) {
    const { block } = findEntry(workout, entry.id);
    closeAtLogged(entry, isDone, allEntries(workout.blocks), 'swap', true);
    // Stopped inside a pairing, it leaves it: the rounds no longer line up.
    if (block.kind === 'straight') {
      syncRounds(block);
      relabel(block);
    } else {
      endPairing(workout, block, entry);
    }
  } else {
    removeEntry(workout, entry.id);
  }
  if (owed === 0) return;
  const exercise = requireExercise(stopped.exerciseId);
  // Within what the day's muscles have left, its own sets done counted (the fifteenth review of
  // round M), as what stands in keeps to it.
  const spec = catchUpToday(request.constraints, workout);
  const room = spec
    ? catchUpRoom(spec, workout, stopped, isDone) -
      stopped.sets.filter((set) => set.kind === 'working' && isDone(stopped.id, set.index)).length
    : owed;
  const count = Math.min(owed, room);
  if (count <= 0) return;
  const topDone = stopped.sets.some((set) => set.tier === 'top' && isDone(stopped.id, set.index));
  // Begun on working sets straight, it stays straight; with none of them done, it is the day's as
  // the day plans it now, on top set plus back-offs where the day leaves it them (the sixteenth
  // review of round N: begun straight on a day of high fatigue, its ramp alone done, it came back
  // straight once the day planned its top set again).
  const workingDone = stopped.sets.some(
    (set) => set.kind === 'working' && isDone(stopped.id, set.index),
  );
  const built = targetedSets(
    request,
    workout,
    stopped.id,
    exercise,
    stopped.role,
    count,
    stopped.restSeconds,
    {
      from: nextSetIndex(stopped),
      through: true,
      shift: heldShift(request, workout, exercise, stopped.role, shift),
      // Its top set not yet done, a top set and back-offs, as the day plans them (item 11, the
      // first review of round N).
      backOffs:
        (stopped.backOffDrop !== undefined || !workingDone) &&
        !topDone &&
        backOffDay(request, workout, stopped),
    },
  );
  // Its top set still to come, it is the day's as built: on top set plus back-offs with their drop,
  // or straight at the back-offs' load where the day runs it so, saved as such a day, as a swap saves
  // it (the fifteenth review of round N: picked up straight on a day of high fatigue, it was saved
  // unmarked, and its next top set stepped from the back-offs' load), unless a load the lifter set,
  // or the coach's deload, made the day the lifter's own before it stopped (the sixth review's rule;
  // the sixteenth: picked up after a deload lifted, the day was marked and the deload passed over).
  if (!topDone) {
    if (built.backOffDrop !== undefined) stopped.backOffDrop = built.backOffDrop;
    const own = stopped.manual?.weight === true && workingDone;
    if (built.atBackOffs && !own) stopped.atBackOffs = true;
    else delete stopped.atBackOffs;
  }
  // A lift the lighter option eases (`lightenUnderWay`: the lift under way): what it owes comes back
  // eased as it went, its loads kept (the second review of Maintenance 33: swapped back, its sets
  // came back at the plan's reserve with "Lighter" still in force for its muscle), a hard start in
  // force too, whose ease never lands on a lift begun (the third: eased by neither).
  const lighter = new Set(request.constraints.lighter ?? []);
  const eased = exercise.primaryMuscles.some((muscle) => lighter.has(muscle));
  // Its record is the plan's: the one the lighter option kept when it eased the lift under way,
  // kept when it stopped (one whose sets this copy cannot read is none), or the lift with what it
  // owes as the plan has it, which a saved copy gives back (the third review: recorded before what
  // it owes was put back, the copy kept its top set alone, the line "Lighter today" with it).
  const stoppedBlock = findEntry(workout, stopped.id).block;
  const kept = stopped.stopped?.record?.sets ? stopped.stopped.record : null;
  // Its top set done, what it owes are its back-offs (item 11), worked out from the plan's own top
  // set where the ease changed the one it shows, so the ease is laid once (the fourth review of
  // Maintenance 33: "Lighter" taken before the top set, they came back eased twice).
  const owes = asBackOffs(
    request,
    workout,
    stopped,
    built.sets,
    isDone,
    false,
    eased ? kept?.sets?.find((set) => set.tier === 'top') : undefined,
  );
  // With none kept, the plan's own sets for what it owes, as many as the stand-in's record had,
  // at the plan's effort.
  const planned = spec ? Math.min(Math.max(count, standIn), room) : Math.max(count, standIn);
  const planOwes =
    eased && !kept && planned > count
      ? asBackOffs(
          request,
          workout,
          stopped,
          targetedSets(
            request,
            workout,
            stopped.id,
            exercise,
            stopped.role,
            planned,
            stopped.restSeconds,
            {
              from: nextSetIndex(stopped),
              through: true,
              shift: heldShift(request, workout, exercise, stopped.role, shift),
              // On the structure as what it owes was built, by one rule (the sixteenth review of
              // round N's pick-up).
              backOffs: built.backOffDrop !== undefined,
            },
          ).sets,
          isDone,
        )
      : owes;
  const recorded = eased
    ? (kept ?? recordOf({ ...stopped, sets: [...stopped.sets, ...planOwes] }, stoppedBlock))
    : null;
  const loading = loadingOf(request, exercise);
  const bar = barWeightFor(exercise, request.profile.units);
  stopped.sets = [
    ...stopped.sets,
    ...(eased
      ? owes.map((set) =>
          set.kind === 'working'
            ? easedSet(set, LIGHTER.rir, exercise, stopped.manual, loading, bar, true)
            : set,
        )
      : owes),
  ];
  if (recorded) stopped.eased = { ...recorded, kept: true };
  withoutHandTargets(stopped);
  if (dropOwed && exercise.dropSetSafe && !entryPushedToEffort(stopped)) {
    stopped.sets.push(dropSetAt(nextSetIndex(stopped)));
  }
  stopped.warmupSets = stopped.sets.filter((set) => set.kind === 'warmup').length;
  stopped.dropSet = stopped.sets.some((set) => set.kind === 'drop');
  // Its top set done, the lines are its top set's, not a straight day's (the third review).
  if (!topDone) stopped.progression = built.progression;
  stopped.locked = lock || stopped.locked;
  delete stopped.stopped;
  const { block } = findEntry(workout, stopped.id);
  syncRounds(block);
  relabel(block);
  if (built.warmupSets > 0 && !workout.warmup.rampEntryIds.includes(stopped.id)) {
    workout.warmup.rampEntryIds.push(stopped.id);
  }
}

/**
 * A lift begun stopped at its sets done, its pairing ended: what nothing can stand in for keeps
 * what was logged. False, and nothing changed, for one with nothing logged.
 */
function stopAtLogged(
  workout: GeneratedWorkout,
  entry: WorkoutEntry,
  request: RecalibrationRequest,
): boolean {
  if (!request.completed.sets.some((set) => set.entryId === entry.id)) return false;
  const { block } = findEntry(workout, entry.id);
  // Nothing comes in for it: on a day off the plan it owes nothing more, and no rebuild fills its
  // place with what the stop did not bring (the sixteenth review of round M: "Make it easier" did).
  closeAtLogged(
    entry,
    classify(request).isDone,
    allEntries(workout.blocks),
    offPlanToday(request, workout) ? 'skip' : 'swap',
  );
  if (block.kind === 'straight') {
    syncRounds(block);
    relabel(block);
  } else {
    endPairing(workout, block, entry);
  }
  return true;
}

/**
 * The slot of a lift left out with nothing to come in on a day off the plan closes (the seventeenth
 * review of round M), in a second workout with nothing behind too (the eighteenth): as a lift begun
 * owes nothing more once nothing could take it over, no rebuild that keeps the plan's layout puts a
 * lift in its place.
 */
function closeSlot(
  constraints: SessionConstraints,
  workout: GeneratedWorkout,
  request: RecalibrationRequest,
  gone: WorkoutEntry,
): void {
  if (gone.slot === undefined || !offPlanToday(request, workout)) return;
  constraints.closedSlots = [...new Set([...(constraints.closedSlots ?? []), gone.slot])];
}

function removeEntry(workout: GeneratedWorkout, entryId: string): WorkoutEntry {
  const { entry, block } = findEntry(workout, entryId);
  block.entries = block.entries.filter((candidate) => candidate.id !== entryId);
  if (block.entries.length === 0) {
    workout.blocks = workout.blocks.filter((candidate) => candidate.id !== block.id);
  } else if (block.entries.length === 1) {
    const only = block.entries[0] as WorkoutEntry;
    block.id = `b-${only.id}`;
    block.kind = 'straight';
    block.rounds = roundsOf(only);
    block.restBetweenRoundsSeconds = only.restSeconds;
    relabel(block);
  } else {
    if (block.kind === 'circuit' && block.entries.length === 2) {
      block.kind = 'superset';
      block.id = `s-${block.entries.map((member) => member.id).join('-')}`;
    }
    syncRounds(block);
    relabel(block);
  }
  workout.warmup.rampEntryIds = workout.warmup.rampEntryIds.filter((id) => id !== entryId);
  return entry;
}

function gentleOn(exercise: CatalogExercise, joint: Joint | undefined): boolean {
  if (!joint) return true;
  const stress = exercise.jointStress[joint];
  return stress === undefined || stress === 'low';
}

/**
 * A lift a sore joint rules out, as the conflict engine does: high stress on it, or a movement the
 * joint rules out. Moderate stress only warns, so it takes no lift out of a rebuild.
 */
function ruledOutBy(exercise: CatalogExercise, joint: Joint): boolean {
  const flag = PAIN_FLAGS[joint];
  return (
    exercise.jointStress[joint] === 'high' ||
    (flag !== undefined && exercise.limitationFlags.includes(flag))
  );
}

function bestAlternative(
  request: RecalibrationRequest,
  workout: GeneratedWorkout,
  entry: WorkoutEntry,
  block: WorkoutBlock,
  context: ConflictContext,
  options: { preferLowStressOn?: Joint; takenOut?: ReadonlySet<string> } = {},
): CatalogExercise | undefined {
  const current = requireExercise(entry.exerciseId);
  const others = allEntries(workout.blocks)
    .filter((candidate) => candidate.id !== entry.id)
    .map((candidate) => requireExercise(candidate.exerciseId));
  const partner =
    block.kind === 'superset' ? block.entries.find((member) => member.id !== entry.id) : undefined;
  // A catch-up or a second workout swaps in no lift for a muscle it leaves alone, as it plans none
  // (the review of round M), nor for one the plan's other lifts have given its sets, as its own picks
  // take none (the eleventh review: the Romanian deadlift for the leg curl gave the glutes the back
  // squat's sets again).
  // The lift's own sets done count against its muscles (the twelfth review: a leg press came in
  // for the squat's last set alone). What comes in works a muscle the lift went in for, as the
  // plan's own picks do (the twelfth review: a curl for the forearms' hammer curl).
  const spec = catchUpToday(request.constraints, workout);
  const { isDone } = classify(request);
  const doneHere = entry.sets.filter(
    (set) => set.kind === 'working' && isDone(entry.id, set.index),
  ).length;
  // A lift begun with fewer sets owed than a lift takes has nothing to come in for it: it stops at
  // its sets done (the thirteenth review of round M: the squat's one set owed took a one-set hack
  // squat where the quads had two left).
  const owed = entry.sets.filter(
    (set) => set.kind === 'working' && !isDone(entry.id, set.index),
  ).length;
  if (
    offPlanSpec(request.constraints, workout) !== null &&
    doneHere > 0 &&
    owed < CATCH_UP.MIN_SETS
  ) {
    return undefined;
  }
  const resting = new Set([
    ...restingInPlan(request.constraints, workout, request.history, request.timestamp),
    ...(spec?.muscles ?? [])
      .filter(
        (item) =>
          item.sets -
            givenBeside(workout, entry, item.muscle, isDone) -
            (current.primaryMuscles.includes(item.muscle) ? doneHere : 0) <
          CATCH_UP.MIN_SETS,
      )
      .map((item) => item.muscle),
  ]);
  const wentFor = (spec?.muscles ?? [])
    .map((item) => item.muscle)
    .filter((muscle) =>
      (entry.chosenFor.length > 0 ? entry.chosenFor : current.primaryMuscles).includes(muscle),
    );
  // Nor a lift the lifter turned away today, nor one the same change replaced (the eighteenth
  // review of round M: the plank came in for comfort for the dead bug it had been swapped for).
  const turnedAway = new Set([
    ...(request.constraints.swappedAway ?? []),
    ...(options.takenOut ?? []),
  ]);
  const result = rankAlternatives({
    current,
    context,
    ...(resting.size > 0 || wentFor.length > 0 || turnedAway.size > 0
      ? {
          catalog: allExercises().filter(
            (exercise) =>
              !turnedAway.has(exercise.id) &&
              !exercise.primaryMuscles.some((muscle) => resting.has(muscle)) &&
              (wentFor.length === 0 ||
                exercise.primaryMuscles.some(
                  (muscle) => wentFor.includes(muscle) && !resting.has(muscle),
                )),
          ),
        }
      : {}),
    otherExercises: others,
    supersetPartner: partner ? requireExercise(partner.exerciseId) : undefined,
    dropSetPlanned: entry.dropSet,
    plannedSets: { sets: workingSets(entry).length, restSeconds: entry.restSeconds },
    signals: { preferredIds: preferredIdsOf(request.profile) },
    limit: 8,
  });
  let candidates = result.candidates;
  if (options.preferLowStressOn) {
    const gentle = candidates.filter((candidate) =>
      gentleOn(candidate.exercise, options.preferLowStressOn),
    );
    if (gentle.length > 0) candidates = gentle;
  }
  return candidates.find(
    (candidate) =>
      !blocksCandidate(
        checkWorkoutConflicts([...others, candidate.exercise], context),
        candidate.exercise.id,
      ),
  )?.exercise;
}

/**
 * What Equipment busy says it did (Maintenance 25): a pair or circuit is named by its lifts, and
 * it is the tapped lift's equipment that is busy.
 */
function busyHeadline(moving: WorkoutBlock, behind: WorkoutBlock, name: string): string {
  const names = (block: WorkoutBlock) =>
    block.entries
      .map((entry) => requireExercise(entry.exerciseId).name)
      .join(', ')
      .replace(/, ([^,]*)$/, ' and $1');
  const one = moving.entries.length === 1;
  const whose = one ? 'its equipment' : `the equipment for ${name}`;
  const passed =
    behind.kind === 'straight'
      ? names(behind)
      : `that ${behind.kind === 'superset' ? 'pair' : 'circuit'}`;
  return `${names(moving)} moved after ${names(behind)}: ${whose} is busy. ${one ? 'It comes' : 'They come'} up again once ${passed} is done.`;
}

/** Re-estimates time and compromises after a local edit. */
function refresh(
  workout: GeneratedWorkout,
  request: RecalibrationRequest,
  constraints: SessionConstraints,
  // The general warm-up a rebuild just set (a short one on a return after a pause).
  generalWarmup?: number,
): void {
  const { isDone } = classify(request);
  // Once a set is logged the general warm-up is behind the lifter, as the rebuilds count it; a
  // rebuild's own short warm-up after a pause counts (the fifth review).
  const time = estimateWorkout(
    workout.blocks,
    generalWarmup ?? (request.completed.sets.length > 0 ? 0 : workout.warmup.generalMinutes),
    requireExercise,
    isDone,
    workout.duration.pace ?? 1,
  );
  // Under way, or with an end time, the plan is held to the minutes left, as a rebuild fits it.
  const left = minutesLeft(request, constraints);
  const target = left ?? workout.duration.targetMinutes;
  const overBy = Math.max(0, Math.round((time.totalMinutes - target) * 10) / 10);
  // The deload line names lighter loads only while a lift has them (Maintenance 24).
  const deload = constraints.deload;
  const reasons = deload
    ? workout.explanation.reasons.map((reason) =>
        reason.startsWith('Deload week (') ? deloadReason(workout.blocks, deload) : reason,
      )
    : workout.explanation.reasons;
  // The summary says the exercises the plan has and the minutes its timers add up to
  // (Maintenance 25), one in the singular; a catch-up a change emptied has nothing more for today
  // (the thirteenth review of round M).
  const count = allEntries(workout.blocks).length;
  const spec = offPlanSpec(constraints, workout);
  const offPlan = spec !== null;
  const summary =
    offPlan && count === 0
      ? 'Nothing more for today.'
      : workout.explanation.summary.replace(
          /: [0-9]+ exercises? in about [0-9]+ min/,
          `: ${exercisesCount(count)} in about ${Math.round(time.totalMinutes)} min`,
        );
  // The catch-up's lines name only what a lift went in for as the change leaves the plan, and
  // today's priority muscles only those it still trains (the owner, 2026-11-01).
  workout.explanation = {
    ...workout.explanation,
    time,
    reasons: withPriorityLine(
      offPlan ? withCatchUpLines(reasons, spec, workout.blocks) : reasons,
      priorityLine(labelsToday(workout, physiqueEmphasis(request.profile)), workout.blocks),
    ),
    summary,
  };
  keepOrderLines(workout);
  workout.duration = {
    ...workout.duration,
    estimatedMinutes: Math.round(time.totalMinutes),
    overByMinutes: overBy,
  };
  const context = contextFor(request, constraints);
  const warnings = checkWorkoutConflicts(
    allEntries(workout.blocks).map((entry) => requireExercise(entry.exerciseId)),
    context,
  )
    .filter((conflict) => conflict.severity === 'warn')
    .map((conflict) => conflict.message);
  const structural = workout.compromises.filter((line) => /^(No |Even the leanest)/.test(line));
  // No fit ran after a change to one lift (Maintenance 24): the line says only how far over.
  const over =
    overBy > 1
      ? [
          left === null
            ? `Runs about ${Math.round(overBy)} min over ${target} min.`
            : `Runs about ${Math.round(overBy)} min over the ${target} min left.`,
        ]
      : [];
  workout.compromises = [
    ...new Set([
      ...structural.filter((line) => !line.startsWith('Even the leanest')),
      ...over,
      ...warnings,
    ]),
  ];
}

/** Replaces or removes every entry that no longer fits the context; logged-out entries are left alone. */
function substituteUnfit(
  workout: GeneratedWorkout,
  request: RecalibrationRequest,
  context: ConflictContext,
  constraints: SessionConstraints,
  options: { joint?: Joint; forceEntryId?: string } = {},
): { replaced: number; removed: number; notes: string[] } {
  const { isDone } = classify(request);
  const notes: string[] = [];
  let replaced = 0;
  let removed = 0;
  // What this change replaces comes in for no other lift (the eighteenth review of round M: "Hurts"
  // on the triceps extension brought in the shoulder press the same change had replaced).
  const takenOut = new Set<string>();
  for (const entry of allEntries(workout.blocks)) {
    if (!entry.sets.some((set) => set.kind === 'working' && !isDone(entry.id, set.index))) continue;
    const exercise = requireExercise(entry.exerciseId);
    const blocked = isBlocked(checkExerciseFit(exercise, context));
    const forced = entry.id === options.forceEntryId;
    const moderate = options.joint ? exercise.jointStress[options.joint] === 'moderate' : false;
    if (!blocked && !forced && !moderate) continue;
    const { block } = findEntry(workout, entry.id);
    const alternative = bestAlternative(request, workout, entry, block, context, {
      preferLowStressOn: options.joint,
      takenOut,
    });
    if (alternative && (blocked || forced || gentleOn(alternative, options.joint))) {
      takenOut.add(exercise.id);
      // In a catch-up or a second workout, what comes in for pain is the lifter's pick (the
      // fifteenth review of round M: back at the gym, the lift it stood in for took it back).
      applySubstitution(
        workout,
        entry,
        block,
        alternative,
        request,
        offPlanToday(request, workout),
      );
      renamePostponed(constraints, exercise.id, alternative.id, workout);
      replaced += 1;
    } else if (blocked || forced) {
      // Begun, it stops at the sets done; its logged sets stay (the twelfth review of round M), one
      // set owed said as the reason (the fifteenth).
      const oneLeft = oneSetOwed(request, workout, entry);
      if (stopAtLogged(workout, entry, request)) {
        notes.push(
          oneLeft
            ? `${exercise.name} stops at the sets done: one set left is too few for another lift to take over.`
            : `${exercise.name} stops at the sets done: nothing safe fits right now.`,
        );
      } else {
        const gone = removeEntry(workout, entry.id);
        closeSlot(constraints, workout, request, gone);
        notes.push(`Left out ${exercise.name}: nothing safe fits right now.`);
      }
      removed += 1;
    }
  }
  return { replaced, removed, notes };
}

function formatClock(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

/**
 * A day a reserve check never takes (Maintenance 27, item 43, docs/research/reserve-check.md: none
 * "after a low or sore check-in"): a low or sore one as item 43 has always read it (energy, sleep or
 * motivation at 2 or under, soreness at 4 or over), a check-in that lowers what the app expects of
 * the day's first sets, or any illness (Maintenance 33, `readCheckIn`). The owner's decision 1 took
 * those single answers off the plan's sets, never off this rule: the check asks for a set to failure
 * (the first review of Maintenance 33: it came back on a "Wrecked" day).
 */
export function lowCheckIn(
  readiness: Readiness | null,
  history: readonly WorkoutRecord[],
  nowIso: string,
): boolean {
  if (readiness === null) return false;
  // Life Mirror's motivation is a weak hint (item 48): "the pull to do things", not training's,
  // so low it never blocks the check on its own (the review of item 48).
  const lowMotivation =
    readiness.motivation <= 2 && readiness.fromLifeMirror?.motivation === undefined;
  const lowOrSore =
    readiness.energy <= 2 || readiness.sleep <= 2 || lowMotivation || readiness.soreness >= 4;
  const read = readCheckIn(readiness, history, nowIso);
  return lowOrSore || read.lowered || read.illness !== null;
}

/**
 * What a check-in changes in the plan (Maintenance 33, the owner's decision 1 on the readiness
 * model, docs/research/readiness-and-soreness.md): energy, sleep, motivation and soreness lower
 * what the app expects, never the plan; a head cold keeps every set 2 or more short of failure. A
 * fever or aches all over are a rest day, and a workout already under way keeps at least the head
 * cold's floor (the first review of Maintenance 33: a fever told after a head cold gave the full
 * effort back, its drop set too).
 */
function readinessAdjustment(readiness: Readiness): PrescriptionAdjustment | undefined {
  return illnessOf(readiness) !== null
    ? { sets: 0, rir: 0, restFactor: 1, rirFloor: RULES.headColdRir.value }
    : undefined;
}

/** The illness a day's check-in names, in words: the head cold, or the fever or aches. */
function illnessWords(readiness: Readiness | null): string {
  return illnessOf(readiness) === 'body' ? 'the fever or aches' : 'the head cold';
}

/** Changes that make no sense on an exercise that has stopped: its sets went to a stand-in. */
const STOPPED_REFUSES: ReadonlySet<string> = new Set([
  'sets',
  'add-warmup',
  'rep-range',
  'drop-set',
  'target-weight',
  'rest-adjust',
  'pin',
  'equipment-busy',
]);

function execute(request: RecalibrationRequest, scope: RecalibrationScope, layer: Layer): Outcome {
  const { trigger } = request;
  if ('entryId' in trigger && STOPPED_REFUSES.has(trigger.type)) {
    const target = allEntries(request.workout.blocks).find((entry) => entry.id === trigger.entryId);
    if (target && isStopped(target)) {
      throw new Error(
        `${requireExercise(target.exerciseId).name} has stopped: nothing is left to change on it.`,
      );
    }
  }
  const constraints = cloneConstraints(request.constraints);
  const base: Outcome = {
    workout: request.workout,
    constraints,
    duration: request.duration,
    notes: [],
  };
  const place = request.location?.name ?? 'your place';

  switch (trigger.type) {
    case 'duration': {
      const workout = rebuild(request, scope, { choice: trigger.choice, constraints });
      const elapsed = Math.round(request.completed.elapsedSeconds / 60);
      return {
        ...base,
        workout,
        duration: trigger.choice,
        prefix:
          trigger.choice === 'default'
            ? 'Back to Default time'
            : hasStarted(request.completed)
              ? `Recalibrated to ${trigger.choice} min with ${elapsed} min done`
              : `Recalibrated to ${trigger.choice} min`,
      };
    }
    case 'location': {
      // Busy equipment was busy at the place left behind (Maintenance 25).
      constraints.postponed = [];
      // Every lift the rebuild keeps goes on at the weights at the new place, as when the weights
      // change (Maintenance 23): one under way or with reps set by hand from what its sets stand
      // in for, one kept but not started (the lift in front, a pinned one) from a fresh target
      // there. They are fitted
      // first, so the session is fitted to time with the sets they will have; the lifts the
      // rebuild picks are fitted there already.
      let from = request;
      if (scope !== 'full') {
        const classified = classify(request);
        const refitted = cloneWorkout(request.workout);
        const kept = new Set(
          keptEntries(request, classified, contextFor(request, constraints))
            .filter((item) => !item.closed)
            .map((item) => item.entry.id),
        );
        for (const entry of allEntries(refitted.blocks)) {
          if (kept.has(entry.id)) refitEntry(entry, refitted, request, classified.isDone);
        }
        from = { ...request, workout: refitted };
      }
      return {
        ...base,
        workout: rebuild(from, scope, { choice: request.duration, constraints }),
        prefix: `Rebuilt for ${place}`,
      };
    }
    case 'equipment':
      return {
        ...base,
        workout: rebuild(request, scope, { choice: request.duration, constraints }),
        prefix: `Updated for the equipment at ${place}`,
      };
    case 'technique':
      return {
        ...base,
        workout: rebuild(request, scope, { choice: request.duration, constraints }),
        prefix: `${TECHNIQUE_LABEL[trigger.technique]} ${request.profile.techniques[trigger.technique] ? 'on' : 'off'}`,
      };
    case 'profile':
      return {
        ...base,
        workout: rebuild(request, scope, { choice: request.duration, constraints }),
        prefix: 'Rebuilt for your updated profile',
      };
    case 'session-kind': {
      // The full session on a day that offers a catch-up or a second workout, or that again
      // (Maintenance 31). One the lifter's changes emptied is found so on the way back, for the
      // same offer, where it is laid out (`rebuild`).
      if (trigger.full) {
        constraints.fullSession = true;
        // Taken from a copy loaded that stands for none of the day's offer, the full session is the
        // day's own plan from then on: the day's offer its way back, the plans the lifter emptied
        // today its own, and nothing kept aside (the twenty-sixth review of round M: from a copy with
        // no lift it had no way back, the copy's own offer none; the twenty-seventh: given the day's
        // offer alone, it was still read as a copy, so a save read the offer again only into the
        // choices kept aside, the way back laid out whole a plan the lifter had emptied, and a full
        // session taken before the load outlasted the way back).
        const day = constraints.dayChoices;
        const offer = day?.catchUp;
        const offers =
          offer && (offer.kind === 'second' || offer.muscles.length > 0) ? offer.kind : null;
        if (day && offer && offers !== null && constraints.catchUp?.kind !== offers) {
          constraints.catchUp = cloneSpec(offer);
          const marks = marksOfDay(day.emptied ?? [], constraints.emptied ?? []);
          if (marks.length > 0) constraints.emptied = marks;
          else delete constraints.emptied;
          delete constraints.dayChoices;
        }
      } else delete constraints.fullSession;
      const workout = rebuild(request, scope, { choice: request.duration, constraints });
      return {
        ...base,
        workout,
        prefix: trigger.full
          ? 'The full session'
          : trigger.kind === 'second'
            ? 'The second workout'
            : 'The catch-up',
      };
    }

    case 'replace': {
      const workout = cloneWorkout(request.workout);
      const { entry, block } = findEntry(workout, trigger.entryId);
      const previous = requireExercise(entry.exerciseId);
      const next = requireExercise(trigger.exerciseId);
      const context = contextFor(request, constraints);
      const fit = checkExerciseFit(next, context);
      const blocked = fit.find((conflict) => conflict.severity === 'block');
      if (blocked) throw new Error(blocked.message);
      const { isDone } = classify(request);
      if (
        request.completed.sets.some((set) => set.entryId === entry.id) &&
        !entry.sets.some((set) => set.kind === 'working' && !isDone(entry.id, set.index))
      ) {
        throw new Error(`${previous.name} is done: nothing is left to swap.`);
      }
      const refused = catchUpRefusal(request, workout, entry, next);
      if (refused) throw new Error(`${refused}, so nothing was changed.`);
      // A swap back to what the plan had here, or to the lift begun here before this one, leaves
      // the plan as it was: it turns nothing away.
      const swappingBack = next.id === entry.replacedFrom;
      applySubstitution(workout, entry, block, next, request, true);
      renamePostponed(constraints, previous.id, next.id, workout);
      // The lift swapped away stays away today: no change brings it back by itself (the eighteenth
      // review of round M: a lift swapped away came back once a second swap, or what came in for
      // comfort, left). The lifter may put it back: where the plan had it, with a swap back, which
      // takes it off; or in another place, where it stands as theirs and stays away from the plan's
      // own picks (the nineteenth: swapped back out of that place, it came back as its own slot's).
      const before = constraints.swappedAway ?? [];
      const away = swappingBack ? before.filter((id) => id !== next.id) : before;
      constraints.swappedAway = swappingBack ? away : [...new Set([...away, previous.id])];
      // A lift a swap brings back (a lift stopped earlier, swapped back) comes to its old row: the
      // moves hold again (the sixth review).
      constraints.postponed = settleMoves(
        workout,
        request,
        constraints.postponed,
        isDone,
      ).postponed;
      refresh(workout, request, constraints);
      return {
        ...base,
        workout,
        headline: swapSaid(workout, previous, next, `Swapped ${previous.name} for ${next.name}.`),
        notes: fit.filter((conflict) => conflict.severity === 'warn').map((c) => c.message),
      };
    }

    case 'equipment-busy': {
      // Busy equipment is a wait, not a reason to lose the exercise (Maintenance 25): its row
      // moves behind the next one with a set to do, and leads again once that one is done. Nothing
      // is swapped or left out, and the move holds through any rebuild today.
      const workout = cloneWorkout(request.workout);
      const { isDone } = classify(request);
      const { entry, block: moving } = findEntry(workout, trigger.entryId);
      const name = requireExercise(entry.exerciseId).name;
      // The rule both screens read to turn the button off.
      const refusal = postponeRefusal(workout, entry.id, isDone, constraints.postponed);
      if (refusal) throw new Error(busyRefusal(refusal, name));
      // Not refused: there is a row to go behind, passing over the lifts waiting on it.
      const behind = postponeBehind(
        workout,
        entry.id,
        isDone,
        constraints.postponed,
      ) as WorkoutBlock;
      const after = behind.entries.map((each) => each.exerciseId);
      // The moves this one replaces are the lift's own: under its name now, or under an old name
      // when the move's own lift has left the plan. A move of another lift in the plan that knows
      // this one by an old name stays that lift's, the name now this one's (the eighth review: the
      // tap took the other lift's move, and the front rule then ended its own).
      const planned = new Set(
        allEntries(workout.blocks)
          .filter((each) => !isStopped(each))
          .map((each) => each.exerciseId),
      );
      const own = (item: Postponed) =>
        item.exerciseId === entry.exerciseId ||
        (!planned.has(item.exerciseId) && (item.was ?? []).includes(entry.exerciseId));
      // The lift's names before a swap today go with its new move, as its old move had them: a
      // rebuild that brings one back holds it too (the seventh review: they were lost, and the
      // rebuild put the old lift first). A name another lift in the plan has stays that lift's:
      // the move would hold it too.
      const was = [
        ...new Set(constraints.postponed.filter(own).flatMap((item) => moveNames(item))),
      ].filter((name) => !planned.has(name));
      const tapped: Postponed = {
        exerciseId: entry.exerciseId,
        after,
        ...(was.length > 0 ? { was } : {}),
      };
      const others = constraints.postponed.flatMap((item): Postponed[] => {
        if (own(item)) return [];
        const kept = (item.was ?? []).filter((name) => name !== entry.exerciseId);
        return [
          {
            exerciseId: item.exerciseId,
            after: item.after,
            ...(kept.length > 0 ? { was: kept } : {}),
          },
        ];
      });
      // The moves settle with this one among them, and that moves the row: it goes behind the row
      // it waits on, a lift waiting on it stays behind it, and each row moved takes its target for
      // its new place. The lift in front is the one the lifter is on, unless it is this one,
      // leaving the front (the sixth review: a lift under way elsewhere was moved; the fifth: a
      // lift paired with this one lost its move).
      const front = moving.entries.some((each) => each.id === request.currentEntryId)
        ? null
        : request.currentEntryId;
      constraints.postponed = settleMoves(
        workout,
        { ...request, currentEntryId: front },
        [...others, tapped],
        isDone,
      ).postponed;
      refresh(workout, request, constraints);
      return { ...base, workout, constraints, headline: busyHeadline(moving, behind, name) };
    }

    case 'pain': {
      const workout = cloneWorkout(request.workout);
      const { entry } = findEntry(workout, trigger.entryId);
      constraints.painJoints = [...new Set([...constraints.painJoints, trigger.joint])];
      // Which exercise it hurt on, kept into the saved workout (Maintenance 27, item 45).
      constraints.painReports = [
        ...(constraints.painReports ?? []),
        { exerciseId: entry.exerciseId, joint: trigger.joint },
      ];
      constraints.avoidExerciseIds = [
        ...new Set([...constraints.avoidExerciseIds, entry.exerciseId]),
      ];
      const context = contextFor(request, constraints);
      const outcome = substituteUnfit(workout, request, context, constraints, {
        joint: trigger.joint,
        forceEntryId: entry.id,
      });
      dropGoneMoves(constraints, workout);
      refresh(workout, request, constraints);
      return {
        ...base,
        workout,
        constraints,
        prefix: `Protecting your ${jointLabel(trigger.joint)}`,
        notes: outcome.notes,
      };
    }

    case 'uncomfortable': {
      const workout = cloneWorkout(request.workout);
      const { entry, block } = findEntry(workout, trigger.entryId);
      const previous = requireExercise(entry.exerciseId);
      const { isDone } = classify(request);
      if (!entry.sets.some((set) => set.kind === 'working' && !isDone(entry.id, set.index))) {
        throw new Error(`${previous.name} is done: nothing is left to swap.`);
      }
      constraints.avoidExerciseIds = [
        ...new Set([...constraints.avoidExerciseIds, entry.exerciseId]),
      ];
      noteLeftOut(
        constraints,
        entry.exerciseId,
        'comfort',
        entry.replacedFrom === undefined ? {} : { cameFor: entry.replacedFrom },
      );
      const context = contextFor(request, constraints);
      const alternative = bestAlternative(request, workout, entry, block, context);
      if (alternative) {
        // In a catch-up or a second workout, what comes in for comfort is the lifter's pick (the
        // fifteenth review of round M: back at the gym, the lift it stood in for took it back).
        applySubstitution(
          workout,
          entry,
          block,
          alternative,
          request,
          offPlanToday(request, workout),
        );
        renamePostponed(constraints, previous.id, alternative.id, workout);
        refresh(workout, request, constraints);
        return {
          ...base,
          workout,
          constraints,
          headline: swapSaid(
            workout,
            previous,
            alternative,
            `${previous.name} replaced by ${alternative.name} for comfort.`,
          ),
        };
      }
      // Begun, it stops at the sets done; its logged sets stay (the twelfth review of round M). One
      // set owed is read before it stops (the fifteenth: every set read as done after).
      const oneLeft = oneSetOwed(request, workout, entry);
      const stopped = stopAtLogged(workout, entry, request);
      if (!stopped) closeSlot(constraints, workout, request, removeEntry(workout, entry.id));
      dropGoneMoves(constraints, workout);
      refresh(workout, request, constraints);
      return {
        ...base,
        workout,
        constraints,
        headline: stopped
          ? oneLeft
            ? `${previous.name} stops at the sets done: one set left is too few for another lift to take over.`
            : `${previous.name} stops at the sets done: no comfortable alternative fits ${place}.`
          : `Left out ${previous.name}: no comfortable alternative fits ${place}.`,
      };
    }

    case 'skip': {
      const workout = cloneWorkout(request.workout);
      if (request.completed.sets.some((done) => done.entryId === trigger.entryId)) {
        const { entry } = findEntry(workout, trigger.entryId);
        throw new Error(
          `${requireExercise(entry.exerciseId).name} has logged sets, so it stays; skip the rest of it from its set list instead.`,
        );
      }
      const { isDone } = classify(request);
      const rows = allEntries(workout.blocks);
      const later = rows.slice(rows.findIndex((entry) => entry.id === trigger.entryId) + 1);
      const removed = removeEntry(workout, trigger.entryId);
      constraints.avoidExerciseIds = [
        ...new Set([...constraints.avoidExerciseIds, removed.exerciseId]),
      ];
      // Passed over for the lifts after it. The last one skipped says the day was long enough, and
      // nothing of the lift.
      if (
        later.some(
          (entry) =>
            !isStopped(entry) &&
            entry.sets.some((set) => set.kind === 'working' && !isDone(entry.id, set.index)),
        )
      ) {
        noteLeftOut(constraints, removed.exerciseId, 'skip', { before: later.map(({ id }) => id) });
      }
      // Skipping an exercise that carried a stopped one's sets skips those sets too: nothing
      // brings them back at the next rebuild.
      for (const stopped of stoppedBefore(workout.blocks, removed)) {
        stopped.stopped = { owed: stopped.stopped?.owed ?? 0, why: 'skip' };
      }
      dropGoneMoves(constraints, workout);
      refresh(workout, request, constraints);
      // The minutes saved are the lift's as it shows, a hard start's ease and all, both sides timed
      // alike (the seventh pass of item 42: an eased plan's time against the plan's said 0, and a
      // time kept from the workout's start counted the sets done since).
      const timed = (blocks: readonly WorkoutBlock[]) =>
        estimateWorkout(blocks, 0, requireExercise, isDone, layer.shown.duration.pace ?? 1)
          .totalMinutes;
      const without = cloneWorkout(layer.shown);
      removeEntry(without, trigger.entryId);
      const saved = Math.max(0, Math.round(timed(layer.shown.blocks) - timed(without.blocks)));
      return {
        ...base,
        workout,
        constraints,
        headline: `Skipped ${requireExercise(removed.exerciseId).name}: about ${saved} min saved.`,
      };
    }

    case 'pin': {
      const workout = cloneWorkout(request.workout);
      const { entry } = findEntry(workout, trigger.entryId);
      entry.pinned = trigger.pinned;
      entry.locked = trigger.pinned;
      const name = requireExercise(entry.exerciseId).name;
      return {
        ...base,
        workout,
        headline: trigger.pinned
          ? `Pinned ${name}: it stays through every recalibration.`
          : `Unpinned ${name}.`,
      };
    }

    case 'performance': {
      const workout = cloneWorkout(request.workout);
      const { entry } = findEntry(workout, trigger.entryId);
      const { isDone } = classify(request);
      const name = requireExercise(entry.exerciseId).name;
      const logged =
        entry.sets.find((set) => set.index === trigger.setIndex) ??
        entry.sets.find((set) => set.kind === 'working');
      if (!logged) return { ...base, workout, headline: `No sets left to adjust on ${name}.` };
      const [min, max] = logged.targetReps;
      const remaining = entry.sets.filter(
        (set) =>
          set.kind === 'working' && set.index > trigger.setIndex && !isDone(entry.id, set.index),
      );
      const plan = trigger.plan;
      // A top set logged (Maintenance 32, item 11): its back-offs follow it as lifted, the drop off
      // its load, a step up after one clearly easy and down after a grind.
      const backOffs = remaining.filter((set) => set.tier === 'back-off');
      // Read as every replay reads it: with no weight logged, at the load a top set asks, never a
      // stand-in's (`topSetLoad`, the fifteenth review of round N: a stand-in logged with no weight
      // took its back-offs to the drop off its own load).
      const lifted =
        trigger.actualWeight ?? (logged.tier === 'top' ? topSetLoad(logged) : logged.targetWeight);
      if (
        logged.tier === 'top' &&
        entry.backOffDrop !== undefined &&
        backOffs.length > 0 &&
        lifted !== null
      ) {
        const exercise = requireExercise(entry.exerciseId);
        const loading = loadingOf(request, exercise);
        const floor = barWeightFor(exercise, request.profile.units);
        const options = { step: loading.step, floor, loading };
        const fromTop = backOffLoad(lifted, entry.backOffDrop, options);
        // A weight the back-offs took by hand stays where they start (the ninth review of round N:
        // a typo corrected in the top set put them back at its drop); else never over the top set
        // as lifted (the second review).
        const own = entry.manual?.backOffs;
        const load =
          own ??
          backOffLoadAfter(
            logged,
            { reps: trigger.actualReps, rir: null, weight: lifted },
            entry.backOffDrop,
            options,
            plan ?? { kind: 'none', reason: '' },
          ) ??
          fromTop;
        // Each back-off still logged moves the ones after it as its log did (the sixth review: a
        // correction of the top set took the step a logged back-off gave them away).
        const logs = new Map((trigger.backOffLogs ?? []).map((log) => [log.setIndex, log]));
        entry.sets = backOffsReplayed(
          entry.sets,
          load,
          (set) =>
            isDone(entry.id, set.index)
              ? (logs.get(set.index) ?? { weight: null, plan: { kind: 'none', reason: '' } })
              : null,
          {
            ...options,
            top: lifted,
            ...(own === undefined ? {} : { own }),
            handReps: entry.manual?.reps === true,
          },
        );
        const units = request.profile.units;
        // Where the back-offs still to come stand, the steps the ones logged gave them replayed (the
        // twelfth review of round N: the words named the load before the replay).
        const next = entry.sets.find(
          (set) => set.tier === 'back-off' && !isDone(entry.id, set.index),
        );
        const standing = next?.targetWeight ?? load;
        // Named by the step itself, taken from the weight the back-off was lifted at: never against
        // the drop off the top set (the thirteenth review of round N: an easy back-off's step up,
        // under a top set corrected heavier, read as a step down after a hard one).
        // The step that put the back-off in front where it stands: the last of those before it
        // (the fourteenth review of round N: a back-off logged after it, its own log taken back,
        // named a step that moved nothing still to come).
        const stepped = entry.sets
          .filter(
            (set) =>
              set.tier === 'back-off' &&
              isDone(entry.id, set.index) &&
              (next === undefined || set.index < next.index),
          )
          .sort((a, b) => a.index - b.index)
          .flatMap((set) => {
            const plan = logs.get(set.index)?.plan;
            return plan?.kind === 'weight' ? [plan.delta] : [];
          })
          .at(-1);
        const byBackOff =
          standing === load || stepped === undefined || stepped === 0
            ? null
            : stepped > 0
              ? 'a step up after an easy back-off'
              : 'a step down after a hard back-off';
        if (own !== undefined) {
          return {
            ...base,
            workout,
            headline:
              byBackOff === null
                ? `${name}: back-offs kept at ${own} ${units}, the weight you set.`
                : `${name}: back-offs at ${standing} ${units}, from the weight you set, ${byBackOff}.`,
          };
        }
        // What the follow did, in its own words (the first review of round N: the step's reason
        // said "come down" while the back-offs went up after a heavier top set).
        const step =
          byBackOff !== null
            ? `, ${byBackOff}`
            : plan?.kind !== 'weight' || load === fromTop
              ? ''
              : load > fromTop
                ? ', a step up after an easy top set'
                : ', a step down after a hard top set';
        return {
          ...base,
          workout,
          headline: `${name}: back-offs at ${standing} ${units}, from the top set at ${lifted} ${units}${step}.`,
        };
      }
      if (plan?.kind === 'weight' && remaining.length > 0) {
        const lifted = requireExercise(entry.exerciseId);
        const loading = loadingOf(request, lifted);
        const stepSize = loading.step;
        const floor = barWeightFor(lifted, request.profile.units) ?? 0;
        // A back-off never goes over what caps it (`backOffCap`: the third and eleventh reviews of
        // round N), nor, set by hand over it, down from an easy one (`own`).
        const topSet = entry.sets.find((set) => set.tier === 'top');
        const own = entry.manual?.backOffs;
        const cap =
          topSet === undefined
            ? null
            : backOffCap(
                topSet,
                request.completed.sets.find(
                  (set) => set.entryId === entry.id && set.setIndex === topSet.index,
                ),
              );
        let changed = false;
        let heldAt: number | null = null;
        for (const set of remaining) {
          // The weight actually lifted is the ground truth; the plan moves from it, one real
          // step at a time where the place has a fixed set of weights.
          const current = trigger.actualWeight ?? set.targetWeight ?? null;
          if (current !== null) {
            const moved =
              loading.available !== null
                ? nudge(current, plan.delta > 0 ? 1 : -1, loading.available, stepSize)
                : Math.round((current + plan.delta) / stepSize) * stepSize;
            // A straight set's step lands on a weight the place has, as a back-off's does
            // (`stepFloor`, the fifteenth review of round N: held at one step, 50 lb on a 45 lb bar).
            const next =
              set.tier === 'back-off'
                ? backOffStepped(moved, {
                    step: stepSize,
                    floor,
                    cap,
                    loading,
                    ...(own === undefined ? {} : { own }),
                  })
                : Math.max(stepFloor(stepSize, floor, loading.available), moved);
            if (set.tier === 'back-off' && next < moved && next === set.targetWeight) heldAt = next;
            // Only a set that really moves changes: at the heaviest weight "up" stays where it is.
            // A pushed set moved up takes the reps its push gives there; moved down, it keeps
            // them and is easier (Maintenance 23).
            if (next !== set.targetWeight) {
              const up = set.targetWeight !== null && next > set.targetWeight;
              set.targetWeight = next;
              changed = true;
              if (up) repush(set, entry.role, entry.manual?.reps === true);
            }
          }
        }
        // A step the cap held says so, in its own words (the eleventh review of round N: "the next
        // 2 sets go up 5 lb" over back-offs that stayed, or came down).
        if (!changed && heldAt !== null) {
          const why =
            cap !== null && heldAt > cap ? 'the weight you set' : 'no heavier than the top set';
          return {
            ...base,
            workout,
            headline: `${name}: back-offs stay at ${heldAt} ${request.profile.units}, ${why}.`,
          };
        }
        return { ...base, workout, headline: `${name}: ${plan.reason}` };
      }
      const shift = plan
        ? plan.kind === 'reps'
          ? plan.shift
          : 0
        : trigger.actualReps >= max + FAR_FROM_TARGET_REPS
          ? 2
          : trigger.actualReps <= min - FAR_FROM_TARGET_REPS
            ? -2
            : 0;
      if (shift === 0 || remaining.length === 0) {
        return {
          ...base,
          workout,
          headline:
            shift === 0
              ? plan
                ? `${name}: ${plan.reason}`
                : `${trigger.actualReps} reps is close to the ${min}-${max} target on ${name}: no change.`
              : `No sets left to adjust on ${name}.`,
        };
      }
      for (const set of remaining) {
        set.targetReps = [
          Math.max(1, set.targetReps[0] + shift),
          Math.max(2, set.targetReps[1] + shift),
        ];
      }
      const first = remaining[0] as SetPrescription;
      if (plan) return { ...base, workout, headline: `${name}: ${plan.reason}` };
      return {
        ...base,
        workout,
        headline:
          shift > 0
            ? `Adjusted the next ${remaining.length} ${remaining.length === 1 ? 'set' : 'sets'} of ${name}: aim for ${first.targetReps[0]}-${first.targetReps[1]} reps and add a little weight.`
            : `Adjusted the next ${remaining.length} ${remaining.length === 1 ? 'set' : 'sets'} of ${name}: aim for ${first.targetReps[0]}-${first.targetReps[1]} reps at the same weight.`,
      };
    }

    case 'add-exercise': {
      // The coverage card's tap: a few sets of an accessory for a muscle with nothing today,
      // placed after the plan and locked so a later fit keeps it.
      const workout = cloneWorkout(request.workout);
      const exercise = requireExercise(trigger.exerciseId);
      if (allEntries(workout.blocks).some((entry) => entry.exerciseId === exercise.id)) {
        throw new Error(`${exercise.name} is already in the workout.`);
      }
      const role: TrainingRole = exercise.compound ? 'secondary-hypertrophy' : 'isolation';
      // Fitted as the plan fits an exercise (Maintenance 24): to the weights at the place, a
      // deload week, the day's fatigue and its "Make it harder" or "easier"; the sets are the
      // ones the coach offered.
      const prescription = {
        ...shifted(
          prescriptionToday(request, exercise, role),
          dayAdjust(constraints)?.rir ?? 0,
          exercise,
          dayFloor(constraints),
        ),
        sets: Math.max(1, Math.round(trigger.sets)),
      };
      const loading = loadingOf(request, exercise);
      const target = fitToday(
        request,
        targetToday(request, workout, null, exercise, role, prescription),
        loading,
        exercise,
        role,
      );
      const numbers = allEntries(workout.blocks)
        .map((entry) => Number(entry.id.replace(/^e/, '')))
        .filter((value) => Number.isFinite(value));
      const entry: WorkoutEntry = {
        id: `e${Math.max(0, ...numbers) + 1}`,
        exerciseId: exercise.id,
        role,
        sets: applyProgression(
          buildSets(prescription, 0, exercise),
          target,
          loading.step,
          {},
          barWeightFor(exercise, request.profile.units),
          loading,
        ),
        progression: summarizeProgression(target),
        restSeconds: prescription.restSeconds,
        warmupSets: 0,
        dropSet: false,
        chosenFor: [trigger.muscle],
        locked: true,
        pinned: false,
      };
      workout.blocks.push({
        id: `b-${entry.id}`,
        kind: 'straight',
        label: exercise.name,
        entries: [entry],
        rounds: roundsOf(entry),
        restBetweenRoundsSeconds: entry.restSeconds,
      });
      refresh(workout, request, constraints);
      return {
        ...base,
        workout,
        headline: `${exercise.name} added: ${prescription.sets} sets for ${muscleName(trigger.muscle).toLowerCase()}.`,
      };
    }

    case 'loading': {
      // The place's weights changed, or a plate is missing today: every entry's sets still to
      // come take loads that exist here, a started one included. Logged sets and weights set by
      // hand stay as they are. Nothing is swapped, added, or removed.
      const workout = cloneWorkout(request.workout);
      const { isDone } = classify(request);
      let updated = 0;
      for (const entry of allEntries(workout.blocks)) {
        if (refitEntry(entry, workout, request, isDone)) updated += 1;
      }
      // The session's length follows the sets as they now stand (Maintenance 23).
      if (updated > 0) refresh(workout, request, constraints);
      const place = request.location?.name ?? 'this place';
      return {
        ...base,
        workout,
        headline: updated > 0 ? `Loads matched to what ${place} has.` : 'No loads to change.',
      };
    }

    case 'max': {
      // The lifter entered a max: every unlogged, untouched entry of that lift starts from it,
      // and so does every other lift never logged, through the cross-exercise estimate.
      const workout = cloneWorkout(request.workout);
      const named = requireExercise(trigger.exerciseId);
      // The same plan had this max not been entered: a target the max did not move is kept, however
      // today's work before the lift has moved it since the plan was made (Maintenance 25).
      const bare: RecalibrationRequest = { ...request, maxes: withoutMax(request.maxes, named.id) };
      let updated = 0;
      let others = 0;
      let moved = 0;
      let held = 0;
      let heldBy: MaxHeldBy | undefined;
      let eased = 0;
      let hasHistory = false;
      for (const entry of allEntries(workout.blocks)) {
        const own = entry.exerciseId === trigger.exerciseId;
        if (isStopped(entry)) continue;
        if (!own && entry.progression?.mode !== 'start') continue;
        // A lift with any set done or skipped, its ramp included, keeps its sets and their
        // numbers: its max counts from the next session (Maintenance 23).
        // So does one that keeps a hard start's ease, its sets since undone (the ninth pass of
        // item 42); a mark alone keeps nothing (the tenth).
        const touched =
          request.completed.sets.some((set) => set.entryId === entry.id) || keepsTheEase(entry);
        if (touched || entry.manual?.weight) continue;
        const exercise = requireExercise(entry.exerciseId);
        const context = sessionContextFor(request, workout, entry.id, exercise);
        const byHand = entry.manual?.reps === true;
        const handReps = ownReps(entry);
        const loading = loadingOf(request, exercise);
        // The lift's target today from the maxes a request holds.
        const fittedFrom = (from: RecalibrationRequest) => {
          const plain = prescriptionToday(from, exercise, entry.role);
          const targetFor = (
            asked: Prescription,
            history = from.history,
            sessionsAt: readonly string[] | undefined = undefined,
          ) =>
            targetToday(
              { ...from, history },
              workout,
              entry.id,
              exercise,
              entry.role,
              asked,
              sessionsAt,
              from.history,
            );
          const plainTarget = targetFor(plain);
          // The effort the lift carries ("Make it harder" or "easier", a check-in) stays
          // (Maintenance 24), and the reserve the day's catch-up asks of it (the third review of
          // round M).
          const prescription = shifted(
            plain,
            heldShift(
              from,
              workout,
              exercise,
              entry.role,
              effortShift(from, entry, plainTarget.rir),
            ),
            exercise,
            dayFloor(from.constraints),
          );
          // A load read from an estimate for a rep range, with reps set by hand: the load for those
          // reps, as the max sheet shows it, never the heavier one for the plan's (Maintenance 23).
          const hand = handReps[0];
          // Reps set by hand at another range than the plan's: the lift's own target for those
          // reps, straight (the fourth review of round N), read as every plan reads a straight
          // day: past its straight days at the back-offs' load once it has run on the structure (the
          // eighth: it read the whole history), and at the back-offs' load after a session on it
          // (the ninth: the top set read at a straight set's reserve said "little in reserve: hold
          // the load"). At the plan's own range, it reads as the plan does.
          const otherRange =
            hand !== undefined &&
            (hand.reps[0] !== prescription.reps[0] || hand.reps[1] !== prescription.reps[1]);
          if (byHand && hand && otherRange) {
            const main = mainLiftTarget({
              read: (asked, history, sessionsAt) => targetFor(asked, history, sessionsAt),
              prescription,
              suits: false,
              profile: from.profile,
              day: false,
              exerciseId: exercise.id,
              history: from.history,
              load: {
                step: loading.step,
                floor: barWeightFor(exercise, from.profile.units),
                loading,
              },
              units: from.profile.units,
            });
            let target = main.target;
            if (ESTIMATED_MODES.has(target.mode)) {
              const past = ranOnTopSet(exercise.id, from.history)
                ? topSetRead(exercise.id, from.history, from.profile)
                : { history: from.history };
              target = targetFor(
                { ...prescription, reps: hand.reps, rir: hand.rir },
                past.history,
                past.sessionsAt,
              );
            }
            // A straight day at the back-offs' load stays marked as one, as every plan marks it (the
            // tenth review of round N: the mark went, and the next top set stepped from the
            // back-offs' load).
            return {
              prescription,
              target,
              fitted: fitToday(from, ownTarget(target), loading, exercise, entry.role),
              drop: undefined,
              straight: main.straight === true && target === main.target,
              day: prescription.rir,
            };
          }
          // On top set plus back-offs where the day and the target leave it (item 11); straight
          // after a session on it, at its back-offs' load, as every plan reads it (the second to
          // fourth reviews of round N: a max entered took the top set's load at a straight set's
          // reserve). Reps set by hand too, put back over the sets after (the eighth review: with
          // reps set by hand a max read the whole history and built the lift straight).
          {
            const suits = backOffsSuit(exercise, entry.role, from.profile);
            const built = mainLiftTarget({
              read: (asked, history, sessionsAt) =>
                fitToday(
                  from,
                  targetFor(asked, history, sessionsAt),
                  loading,
                  exercise,
                  entry.role,
                ),
              prescription,
              suits,
              profile: from.profile,
              day: backOffDay(from, workout, entry) && !straightToday(from),
              exerciseId: exercise.id,
              history: from.history,
              load: {
                step: loading.step,
                floor: barWeightFor(exercise, from.profile.units),
                loading,
              },
              units: from.profile.units,
            });
            if (built.drop !== undefined) {
              const past = topSetRead(exercise.id, from.history, from.profile);
              return {
                prescription: built.asked,
                target: targetFor(built.asked, past.history, past.sessionsAt),
                fitted: built.target,
                drop: built.drop,
                straight: false,
                day: prescription.rir,
              };
            }
            if (built.straight) {
              return {
                prescription,
                target: built.target,
                fitted: built.target,
                drop: undefined,
                straight: true,
                day: prescription.rir,
              };
            }
            // Else its own straight target as every plan reads it: past its straight days at the
            // back-offs' load once it has run on the structure (the seventh review of round N: a max
            // entered read the whole history, and lost the micro-deload the plan asked).
            const past =
              suits || ranOnTopSet(exercise.id, from.history)
                ? topSetRead(exercise.id, from.history, from.profile)
                : { history: from.history };
            return {
              prescription,
              target: targetFor(prescription, past.history, past.sessionsAt),
              fitted: built.target,
              drop: undefined,
              straight: false,
              day: prescription.rir,
            };
          }
        };
        const { prescription, target, fitted, drop, straight, day } = fittedFrom(request);
        const working =
          entry.sets.filter((set) => set.kind === 'working').length || prescription.sets;
        const warmupSets = rampSetsFor(
          exercise,
          entry.role,
          workout.duration.targetMinutes,
          context.ramp,
          {
            weight: fitted.weight,
            step: loading.step,
            floor: barWeightFor(exercise, request.profile.units),
          },
        );
        entry.warmupSets = warmupSets;
        entry.sets = applyProgression(
          buildSets(
            { ...prescription, sets: working, restSeconds: entry.restSeconds },
            warmupSets,
            exercise,
          ),
          fitted,
          loading.step,
          {},
          barWeightFor(exercise, request.profile.units),
          loading,
        );
        if (drop !== undefined) {
          entry.sets = withBackOffs(entry.sets, drop, {
            step: loading.step,
            floor: barWeightFor(exercise, request.profile.units),
            loading,
            dayRir: day,
          });
          entry.backOffDrop = drop;
        } else {
          delete entry.backOffDrop;
        }
        if (straight) entry.atBackOffs = true;
        else delete entry.atBackOffs;
        if (byHand) restoreHandReps(entry, handReps, request, target, loading, exercise);
        // A plan from before an exercise stopped suiting a drop set loses it (Maintenance 23).
        entry.dropSet = entry.dropSet && exercise.dropSetSafe && !entryPushedToEffort(entry);
        if (entry.dropSet) entry.sets.push(dropSetAt(entry.sets.length));
        entry.progression = summarizeProgression(fitted);
        if (own) {
          updated += 1;
          if (fitted.mode !== 'start') hasHistory = true;
          const without = fittedFrom(bare);
          if (!sameTarget(fitted, without.fitted)) {
            moved += 1;
          } else if (!sameTarget(target, without.target)) {
            // The max moved the target, and something held it: the heaviest weight here (with
            // or without reps set by hand), a deload week's lighter loads, or the reps set by hand.
            held += 1;
            heldBy ??= fitted.capped
              ? byHand
                ? 'hand'
                : 'weights'
              : constraints.deload !== null
                ? 'deload'
                : byHand
                  ? 'hand'
                  : 'weights';
          } else if (EASED_MODES.has(fitted.mode)) {
            eased += 1;
          }
        } else {
          others += 1;
        }
      }
      // The plan's lines follow the loads a max moved, a deload week's among them (Maintenance 24).
      refresh(workout, request, constraints);
      // What the max did, in one word the max sheet's preview reads too (Maintenance 25).
      const outcome: MaxOutcome =
        updated === 0
          ? request.completed.sets.some((set) => set.exerciseId === named.id && !set.skipped)
            ? 'logged'
            : request.completed.sets.some((set) => set.exerciseId === named.id) ||
                // One that keeps a hard start's ease is under way, its pair or its undone sets
                // aside (the tenth pass of item 42: "keeps the weight set for today" was said).
                allEntries(workout.blocks).some(
                  (entry) => entry.exerciseId === named.id && keepsTheEase(entry),
                )
              ? 'under-way'
              : // Nothing of it done: its weight was set for today (Maintenance 23).
                'by-hand'
          : !hasHistory
            ? 'first'
            : moved > 0
              ? 'moved'
              : held > 0
                ? 'held'
                : eased > 0
                  ? 'eased'
                  : 'kept';
      const headlines: Record<MaxOutcome, string> = {
        logged: `${named.name} already has logged sets today; your max counts from the next session.`,
        'under-way': `${named.name} is already under way today; your max counts from the next session.`,
        'by-hand': `Max saved. ${named.name} keeps the weight set for today.`,
        first: `First target for ${named.name} set from your max.`,
        moved: `${named.name}: the target moved toward your max.`,
        held:
          heldBy === 'deload'
            ? `Max saved. This deload week holds ${named.name} at this target.`
            : heldBy === 'hand'
              ? `Max saved. The weights here and the reps you set hold ${named.name} at this target.`
              : `Max saved. The weights here hold ${named.name} at this target.`,
        eased: `Max saved. ${named.name} is lighter today to win back missed reps; a max does not change that.`,
        kept: `Max saved. Your logged sets already put ${named.name} at this target.`,
      };
      return {
        ...base,
        workout,
        max: outcome,
        ...(outcome === 'held' && heldBy ? { maxHeldBy: heldBy } : {}),
        headline: headlines[outcome],
        notes:
          others > 0
            ? [
                `${others} other lift${others === 1 ? '' : 's'} never logged take${others === 1 ? 's' : ''} a first target from it too.`,
              ]
            : [],
      };
    }

    case 'target-weight': {
      const workout = cloneWorkout(request.workout);
      const { entry } = findEntry(workout, trigger.entryId);
      const { isDone } = classify(request);
      const name = requireExercise(entry.exerciseId).name;
      // On top set plus back-offs (item 11), a weight set before the top set is done is the top
      // set's, and its back-offs follow at the drop; once it is done, the back-offs take it.
      const topSet = entry.sets.find((set) => set.tier === 'top');
      const drop = entry.backOffDrop;
      const lifted = requireExercise(entry.exerciseId);
      const handLoading = loadingOf(request, lifted);
      // A deload the coach offered runs the lighter load on straight sets, as a micro-deload does,
      // at the back-offs' reserve (the first review of round N), after a top set skipped too: no top
      // set lifted (the twelfth review: every replay of the back-offs put them back at the drop off
      // the top set's plan, the deload thrown away).
      const topLog =
        topSet === undefined
          ? undefined
          : request.completed.sets.find(
              (set) => set.entryId === entry.id && set.setIndex === topSet.index,
            );
      const straight =
        trigger.deload === true &&
        topSet !== undefined &&
        (topLog === undefined || topLog.skipped === true);
      // A set skipped is no set lifted: in a lift deloaded so, a skip taken back brings its set
      // back at the deload, straight, as a deload before the skip has it (the thirteenth review of
      // round N: the top set came back at its plan in a deloaded lift).
      const skippedSet = (set: SetPrescription) =>
        request.completed.sets.some(
          (log) => log.entryId === entry.id && log.setIndex === set.index && log.skipped === true,
        );
      const takes = (set: SetPrescription) =>
        !isDone(entry.id, set.index) || (straight && skippedSet(set));
      if (straight && topSet) {
        const reserve =
          entry.sets.find((set) => set.tier === 'back-off')?.targetRir ??
          topSet.targetRir + (BACK_OFF.BACK_OFF_RIR - BACK_OFF.TOP_RIR);
        for (const set of entry.sets) {
          if (set.kind !== 'working' || !takes(set)) continue;
          delete set.tier;
          set.targetRir = reserve;
        }
        delete entry.backOffDrop;
      }
      const followed =
        topSet &&
        drop !== undefined &&
        trigger.weight !== null &&
        !trigger.deload &&
        !isDone(entry.id, topSet.index)
          ? backOffLoad(trigger.weight, drop, {
              step: handLoading.step,
              floor: barWeightFor(lifted, request.profile.units),
              loading: handLoading,
            })
          : null;
      for (const set of entry.sets) {
        if (set.kind !== 'warmup' && takes(set)) {
          const weight = followed !== null && set.tier === 'back-off' ? followed : trigger.weight;
          // A pushed set moved up takes the reps its push gives at the new weight, or the range
          // asked at the load asked; moved down it keeps its reps and is easier (Maintenance 23).
          const up = weight !== null && set.targetWeight !== null && weight > set.targetWeight;
          set.targetWeight = weight;
          if (trigger.weight === null) delete set.asked;
          else if (up) repush(set, entry.role, entry.manual?.reps === true);
        }
      }
      // The ramps still to come follow the weight you set: under it, never under the bar, and
      // gone when nothing lighter than the bar exists.
      if (trigger.weight !== null) {
        const exercise = requireExercise(entry.exerciseId);
        const loading = loadingOf(request, exercise);
        const floor = barWeightFor(exercise, request.profile.units);
        const pending = entry.sets.filter(
          (set) => set.kind === 'warmup' && !isDone(entry.id, set.index),
        );
        const room = rampRoom({ weight: trigger.weight, step: loading.step, floor });
        const dropped = pending.splice(0, Math.max(0, pending.length - room));
        entry.sets = entry.sets.filter((set) => !dropped.includes(set));
        entry.warmupSets = Math.max(0, entry.warmupSets - dropped.length);
        const loads = rampWeights(trigger.weight, pending.length, loading.step, floor);
        pending.forEach((set, index) => {
          const load = loads[index];
          set.targetWeight =
            load === null || load === undefined ? null : fitWeight(load, loading, floor);
        });
      }
      entry.manual = { ...entry.manual, weight: true };
      // Set once the top set is done, the weight is the back-offs' own: the top set's log,
      // corrected or taken back, moves them no more (the ninth review of round N); set before, it
      // is the top set's, and they follow it at the drop.
      if (
        topSet !== undefined &&
        drop !== undefined &&
        trigger.weight !== null &&
        !trigger.deload &&
        isDone(entry.id, topSet.index)
      ) {
        entry.manual.backOffs = trigger.weight;
      } else delete entry.manual.backOffs;
      // A load set by hand, or the coach's deload, is the lifter's own: no day at the back-offs'
      // load for the next top set to read past (the sixth review of round N: a deload taken there
      // was passed over, and the top set stepped up as if none was taken).
      delete entry.atBackOffs;
      return {
        ...base,
        workout,
        headline:
          trigger.weight === null
            ? `Target weight cleared for ${name}.`
            : `Target ${trigger.weight} ${request.profile.units} for ${name}.`,
      };
    }

    case 'readiness': {
      const readiness = trigger.readiness;
      constraints.readiness = { ...readiness, jointDiscomfort: [...readiness.jointDiscomfort] };
      // The check-in of the day it is told (the fourth review of Maintenance 33).
      constraints.checkInAt = request.timestamp;
      // Told with a hard start in force, it leaves the start's reading as it was.
      if (constraints.badStart) constraints.checkInAfterStart = true;
      else delete constraints.checkInAfterStart;
      constraints.painJoints = [
        ...new Set([...constraints.painJoints, ...readiness.jointDiscomfort]),
      ];
      const adjust = readinessAdjustment(readiness);
      // A check-in that takes back an earlier one's adjustment brings the full workout back
      // (Maintenance 24); kept as it was, the plan would stay cut while the check-in says otherwise.
      const earlier = request.constraints.readiness
        ? readinessAdjustment(request.constraints.readiness)
        : undefined;
      const restored = !adjust && earlier !== undefined;
      // What the check-in reads (Maintenance 33, the owner's decision 1): its items against the
      // lifter's own lower what the app expects of the day's first sets, never the plan; soreness at
      // its worst is a line; a fever or aches all over are a rest day.
      const read = readCheckIn(readiness, request.history, request.timestamp);
      // "Feeling good" only where every answer sits at the scale's middle or better and none is
      // under the lifter's own: a low or sore answer the plan keeps is still a check-in.
      const good =
        read.illness === null &&
        read.worse.length === 0 &&
        readiness.soreness <= 3 &&
        CHECK_IN_ITEMS.every((item) => readiness[item] >= 3) &&
        // Life Mirror's own where they came (item 48): stress no heavier than its middle, mood no
        // lower (the review of item 48: "Feeling good" beside a crushing stress).
        (readiness.stress === undefined || readiness.stress <= 3) &&
        (readiness.mood === undefined || readiness.mood >= 3);
      const checked = good ? 'Feeling good' : 'Checked in';
      // Short on time asks for 45 minutes, never longer than a catch-up's own shorter length (the
      // second review of round M).
      const defaultMinutes = request.profile.schedule.typicalDurationMinutes;
      const length = planLength(request.duration, defaultMinutes, request.workout.templateId);
      const catchUpLength = length < resolveTargetMinutes(request.duration, defaultMinutes);
      const choice: DurationChoice =
        readiness.timePressure && request.duration === 'default' && !(catchUpLength && length <= 45)
          ? 45
          : request.duration;
      if (
        !adjust &&
        !restored &&
        readiness.jointDiscomfort.length === 0 &&
        choice === request.duration
      ) {
        // A hard start still eases the rest: never "full workout kept" while it does (the review
        // of item 42).
        const headline =
          read.illness === 'body'
            ? REST_TODAY
            : constraints.badStart
              ? `${checked}: the rest stays eased for the hard start.`
              : read.lowered
                ? `Checked in: ${worseWords(read)}. The plan stays; today's first sets are judged a step easier.`
                : `${checked}: full workout kept.`;
        return {
          ...base,
          constraints,
          headline,
          // The headline says a lowered expectation itself unless it names the hard start or the
          // rest day; the line says it then, beside the hard start only.
          notes: checkInNotes(
            read,
            read.lowered && constraints.badStart === true && read.illness !== 'body',
            true,
          ),
        };
      }
      const settled = settleKept(request, constraints);
      const plan = rebuild({ ...request, workout: settled.workout }, scope, {
        choice,
        constraints,
        trimmable: settled.trimmable,
      });
      // The words see a hard start's ease laid over it (the sixth pass of item 42).
      const workout = layer.finish(plan, constraints);
      // The words say what changed on the lifts still to come, as the lifter sees them: at their
      // fewest sets a cut takes none, and only the reserve moves (Maintenance 24); with the day's
      // floor laid again, as it is after every change (the fourth review of Maintenance 33: told
      // again with a lift held at a head cold's floor, the words named "the planned effort back").
      const change = dayChange(
        { ...request, workout: layer.shown },
        heldToTheDay(workout, request, constraints),
      );
      // Sets are named only where the day's settings moved them that way: the rebuild also fits
      // the time (the minutes left once started, a new length), which is no part of the check-in.
      // The reserve moves with the settings alone.
      const sets =
        (shownAdjust(constraints)?.sets ?? 0) - (shownAdjust(request.constraints)?.sets ?? 0);
      const fewer = sets < 0 && change.fewer;
      const more = sets > 0 && change.more;
      const { easier, harder } = change;
      const parts: string[] = [];
      // A head cold's floor says what it is, never "an extra rep" (Maintenance 33).
      const floorNow = dayRirFloor(adjust) > dayRirFloor(earlier);
      const cut = [
        fewer ? 'fewer sets' : '',
        easier
          ? floorNow
            ? `every set ${dayRirFloor(adjust)} or more short of failure for ${illnessWords(readiness)}`
            : 'an extra rep in reserve'
          : '',
      ];
      if (fewer || easier) parts.push(cut.filter(Boolean).join(' with '));
      if (more || harder) {
        parts.push(
          more && harder
            ? 'the planned sets and effort back'
            : more
              ? 'the planned sets back'
              : 'the planned effort back',
        );
      }
      const back = restored && parts.length === 1 && (more || harder);
      // A head cold's floor taken back under a hard start: the lifts come back up only as far as
      // the hard start's ease lets them, and the words say it stays (Maintenance 33).
      const stillEased = back && constraints.badStart === true;
      const upWords = [more ? 'sets' : '', harder ? 'effort' : ''].filter(Boolean).join(' and ');
      // A sore joint is named only where a lift it rules out, with sets still to come, left the plan
      // or stopped for it.
      const { isDone } = classify(request);
      const going = new Set(
        allEntries(workout.blocks)
          .filter((entry) => !isStopped(entry))
          .map((entry) => entry.exerciseId),
      );
      const eased = readiness.jointDiscomfort.filter((joint) =>
        allEntries(request.workout.blocks).some(
          (entry) =>
            entry.sets.some((set) => set.kind === 'working' && !isDone(entry.id, set.index)) &&
            !going.has(entry.exerciseId) &&
            ruledOutBy(requireExercise(entry.exerciseId), joint),
        ),
      );
      if (eased.length > 0) parts.push(`easier on your ${eased.map(jointLabel).join(' and ')}`);
      if (choice !== request.duration) parts.push(`fitted to ${choice} min for time pressure`);
      const only = back && parts.length === 1 ? (parts[0] as string) : null;
      // A hard start the day still shows as it did is named when nothing changed (the sixth pass
      // of item 42). A check-in that changed the plan says what it changed: a low one's own
      // treatment stands for the hard start's, and its rep in reserve keeps a high-rep set's reps
      // where it moves no load (the seventh pass: "stays eased" was said over reps coming back).
      const asShown =
        constraints.badStart === true &&
        sameAdjust(shownAdjust(request.constraints), shownAdjust(constraints)) &&
        readiness.jointDiscomfort.length === 0 &&
        choice === request.duration;
      const stays = asShown && diffWorkouts(layer.shown, workout).length === 0;
      return {
        ...base,
        workout: plan,
        constraints,
        duration: choice,
        ...(stays ? { headline: `${checked}: the rest stays eased for the hard start.` } : {}),
        // A fever or aches all over are a rest day, whatever the plan now holds.
        ...(read.illness === 'body' ? { headline: REST_TODAY } : {}),
        notes: checkInNotes(read, read.lowered),
        prefix: stillEased
          ? `${checked} (${upWords} back up; the rest still eased for the hard start)`
          : only
            ? `${only.charAt(4).toUpperCase()}${only.slice(5)}`
            : parts.length > 0
              ? `Adjusted for today (${parts.join(', ')})`
              : asShown
                ? adjust
                  ? 'Checked in (the rest eased for it and the hard start)'
                  : 'Feeling good (the rest eased for the hard start)'
                : 'Checked in',
        // Nothing left to bring back (the lift under way keeps its sets, and sets at their fewest
        // stay): no claim that anything came back. Otherwise the words name only what changed.
        unchanged:
          restored && parts.length === 0 && readiness.jointDiscomfort.length === 0
            ? 'Feeling good: nothing left to change.'
            : undefined,
      };
    }

    case 'resume': {
      const away = Math.round(trigger.awaySeconds / 60);
      if (trigger.awaySeconds < LONG_INTERRUPTION_SECONDS || !hasStarted(request.completed)) {
        return { ...base, headline: `Back after ${away} min: nothing to change.` };
      }
      const workout = rebuild(request, scope, {
        choice: request.duration,
        constraints,
        resume: true,
      });
      const ramped = rampBack(workout, request);
      return {
        ...base,
        workout,
        warmup: workout.warmup.generalMinutes,
        prefix: `Back after ${away} min`,
        notes: [
          ramped
            ? `One light ramp set on ${ramped} before you continue; the rest of the session starts fresher too.`
            : 'The rest of the session starts fresher: ramps are back where they are needed.',
        ],
      };
    }

    case 'finish-early': {
      const workout = cloneWorkout(request.workout);
      const { frozenIds } = classify(request);
      const keepIds = new Set([
        ...frozenIds,
        ...(request.currentEntryId ? [request.currentEntryId] : []),
      ]);
      const leaving = allEntries(workout.blocks).filter((entry) => !keepIds.has(entry.id));
      for (const entry of leaving) removeEntry(workout, entry.id);
      refresh(workout, request, constraints);
      return {
        ...base,
        workout,
        headline:
          leaving.length === 0
            ? 'Finishing early: nothing left to remove.'
            : `Finishing early: ${leaving.length} ${leaving.length === 1 ? 'exercise' : 'exercises'} left out.`,
      };
    }

    case 'intensity': {
      const step = trigger.direction === 'harder' ? 1 : -1;
      constraints.intensity = Math.max(-2, Math.min(2, constraints.intensity + step));
      const settled = settleKept(request, constraints);
      const workout = rebuild({ ...request, workout: settled.workout }, scope, {
        choice: request.duration,
        constraints,
        trimmable: settled.trimmable,
      });
      return {
        ...base,
        workout,
        constraints,
        prefix: `Rest of the workout made ${trigger.direction}`,
      };
    }

    case 'lighter': {
      // Maintenance 33, the owner's decision 2: lighter today on a muscle the "too soon" card names.
      // A lift under way, or paired with one, takes it on its sets still to come, for good; every
      // other lift of the muscle takes it from the layer, as every change lays it (`easeTheRest`).
      const workout = cloneWorkout(request.workout);
      const muscle = trigger.muscle;
      constraints.lighter = [...new Set([...(constraints.lighter ?? []), muscle])];
      const { isDone } = classify(request);
      const begun = new Set(request.completed.sets.map((set) => set.entryId));
      const words = musclesInWords([muscle]);
      for (const block of workout.blocks) {
        if (!block.entries.some((entry) => begun.has(entry.id))) continue;
        let changed = false;
        for (const entry of block.entries) {
          // Never on top of a hard start's ease the lift keeps.
          if (isStopped(entry) || keepsTheEase(entry)) continue;
          if (!requireExercise(entry.exerciseId).primaryMuscles.includes(muscle)) continue;
          // The sets the week's need gave it go first: the lighter option takes from its own.
          if (dropCarried(entry, isDone) > 0) {
            sayCarried(workout);
            changed = true;
          }
          if (lightenUnderWay(entry, block, request, isDone, `Lighter today for the ${words}`)) {
            changed = true;
          }
        }
        if (changed) {
          syncRounds(block);
          relabel(block);
        }
      }
      return {
        ...base,
        workout,
        constraints,
        prefix: `Lighter today for the ${words}`,
        unchanged: `Lighter today for the ${words}: nothing left to lighten.`,
      };
    }

    case 'bad-start': {
      // Maintenance 26, item 42 (docs/research/bad-start.md): the first two lifts that can be
      // judged fell well short, or no longer do after an undo or a correction.
      if (trigger.low) constraints.badStart = true;
      else {
        delete constraints.badStart;
        // A check-in told under the hard start is read again once it is gone (the third review
        // of Maintenance 33: the mark outlived the hard start it was for).
        delete constraints.checkInAfterStart;
      }
      const before = shownAdjust(request.constraints);
      const after = shownAdjust(constraints);
      const names = trigger.lifts.map((id) => requireExercise(id).name).join(' and ');
      // No check-in eases the day as a hard start does since Maintenance 33 (a head cold's floor
      // takes no set and adds no rep to a lift above it), so the hard start always changes it.
      // The ease is laid over the plan, or taken off it, as a layer (the sixth pass): the words read
      // it here, and the plan stays as it was.
      const workout = layer.finish(request.workout, constraints);
      // As a check-in's words: only what changed on the lifts still to come (Maintenance 24). The
      // day's floor never moves them: a hard start taken names what it eased, and one taken back
      // the eased lifts it gives back (the fourth review of Maintenance 33).
      const change = dayChange({ ...request, workout: layer.shown }, workout);
      const sets = (after?.sets ?? 0) - (before?.sets ?? 0);
      const fewer = sets < 0 && change.fewer;
      const more = sets > 0 && change.more;
      const cut = [fewer ? 'fewer sets' : '', change.easier ? 'an extra rep in reserve' : '']
        .filter(Boolean)
        .join(' with ');
      const back =
        more && change.harder
          ? 'the planned sets and effort back'
          : more
            ? 'the planned sets back'
            : change.harder
              ? 'the planned effort back'
              : '';
      // "Back to plan" only when nothing else of the day's settings stays (a check-in, harder or
      // easier): otherwise the lifts come back to those (the review of item 42).
      const settings = after !== undefined || (constraints.lighter?.length ?? 0) > 0;
      const up = [more ? 'sets' : '', change.harder ? 'effort' : ''].filter(Boolean).join(' and ');
      return {
        ...base,
        constraints,
        prefix: trigger.low
          ? `Eased for a hard start (${names} fell well short${cut ? `; ${cut}` : ''})`
          : settings
            ? `Your start no longer falls short (${up ? `${up} back up` : 'eased no more'}; today's other settings stay)`
            : `Back to plan${back ? ` (${back})` : ''}`,
        unchanged: trigger.low
          ? `A hard start (${names} fell well short): nothing left to change.`
          : settings
            ? "Your start no longer falls short: today's other settings stay."
            : 'Back to plan: nothing left to change.',
      };
    }

    case 'sets': {
      if (trigger.tried) {
        const stepped = withCoachSet(request, trigger.entryId);
        const on = findEntry(stepped ?? request.workout, trigger.entryId).entry;
        const { name } = requireExercise(on.exerciseId);
        if (!stepped) throw new Error(`Today has no room for a set more of ${name}.`);
        refresh(stepped, request, constraints);
        return {
          ...base,
          workout: stepped,
          headline: `${name}: ${workingSets(on).length} working sets from this session.`,
        };
      }
      const workout = cloneWorkout(request.workout);
      const { entry, block } = findEntry(workout, trigger.entryId);
      const { isDone } = classify(request);
      const exercise = requireExercise(entry.exerciseId);
      const working = () => entry.sets.filter((set) => set.kind === 'working').length;
      // The count the lifter sees, a hard start's ease and all: a set added or taken is one on it,
      // and the count set by hand stays when the ease comes off (the sixth pass of item 42).
      const seen = findEntry(layer.shown, entry.id).entry.sets.filter(
        (set) => set.kind === 'working',
      ).length;
      const want = seen + trigger.workingDelta;
      const shownGiven = givenOn(entry);
      if (trigger.workingDelta > 0) {
        if (seen >= MAX_WORKING_SETS) {
          return {
            ...base,
            workout,
            headline: `${exercise.name} stays at ${seen} working sets: past that another set adds fatigue, not growth.`,
          };
        }
        withoutHeldSets(workout, entry, request);
      }
      while (trigger.workingDelta > 0 && working() < want) {
        const last = [...entry.sets].reverse().find((set) => set.kind === 'working');
        const prescription = prescribeFor(exercise, entry.role, request.profile, request.history);
        const added: SetPrescription = {
          index: nextSetIndex(entry),
          kind: 'working',
          targetReps: last ? [last.targetReps[0], last.targetReps[1]] : prescription.reps,
          targetRir: last?.targetRir ?? prescription.rir,
          targetWeight: last?.targetWeight ?? null,
          restSeconds: entry.restSeconds,
          ...(last?.asked
            ? {
                asked: {
                  weight: last.asked.weight,
                  reps: [last.asked.reps[0], last.asked.reps[1]] as [number, number],
                },
              }
            : {}),
        };
        // On top set plus back-offs, a set added is a back-off (item 11), at the load its top set
        // and the back-offs logged give it, as every replay of them does (the eleventh review of
        // round N: added after a grind, it kept the grind's load until a replay moved it).
        const [backOff] =
          last?.tier === 'top'
            ? asBackOffs(request, workout, entry, [added], () => true, true)
            : last?.tier
              ? asBackOffs(
                  request,
                  workout,
                  entry,
                  [{ ...added, tier: 'back-off' as const }],
                  isDone,
                  true,
                )
              : [added];
        const dropAt = entry.sets.findIndex((set) => set.kind === 'drop');
        if (dropAt >= 0) entry.sets.splice(dropAt, 0, backOff as SetPrescription);
        else entry.sets.push(backOff as SetPrescription);
      }
      if (trigger.workingDelta < 0) {
        const removable = () =>
          [...entry.sets]
            .reverse()
            .find((set) => set.kind === 'working' && !isDone(entry.id, set.index));
        if (!removable() || want < 1) {
          return { ...base, workout, headline: `${exercise.name} keeps its last working set.` };
        }
        const before = working();
        while (working() > want) {
          const gone = removable();
          if (!gone) break;
          entry.sets = entry.sets.filter((set) => set !== gone);
        }
        fewerOfTheWeeks(workout, entry, before - working());
      }
      entry.manual = {
        ...entry.manual,
        sets: true,
        ...(trigger.card
          ? shownWithCard(entry, working() - seen, false)
          : shownBefore(entry, { sets: seen, given: shownGiven })),
      };
      syncRounds(block);
      refresh(workout, request, constraints);
      const count = entry.sets.filter((set) => set.kind === 'working').length;
      return {
        ...base,
        workout,
        headline: `${exercise.name}: ${count} working ${count === 1 ? 'set' : 'sets'}.`,
      };
    }

    case 'add-warmup': {
      const workout = cloneWorkout(request.workout);
      const { entry } = findEntry(workout, trigger.entryId);
      const name = requireExercise(entry.exerciseId).name;
      const { isDone } = classify(request);
      // The ramp leads into the working sets still to come, so it reads their range: a pushed
      // set's, the one it stands in for, never the push's extra reps (Maintenance 23).
      const first =
        entry.sets.find((set) => set.kind === 'working' && !isDone(entry.id, set.index)) ??
        entry.sets.find((set) => set.kind === 'working');
      const reps = first?.asked?.reps ?? first?.targetReps ?? [8, 10];
      // A lift with no load warms up with one set of a few easy reps (Maintenance 23), well under
      // the working sets: a second would only tire it. One skipped was never done.
      const noLoad = hasNoLoad(requireExercise(entry.exerciseId));
      const skipped = new Set(
        request.completed.sets
          .filter((set) => set.entryId === entry.id && set.skipped)
          .map((set) => set.setIndex),
      );
      if (noLoad && entry.sets.some((set) => set.kind === 'warmup' && !skipped.has(set.index))) {
        throw new Error(`${name} already has its warm-up set.`);
      }
      entry.sets.unshift({
        index: nextSetIndex(entry),
        kind: 'warmup',
        targetReps: noLoad ? easyWarmupReps(reps) : [Math.max(3, reps[0]), Math.max(5, reps[1])],
        targetRir: 5,
        targetWeight: null,
        restSeconds: 45,
      });
      entry.warmupSets += 1;
      if (!workout.warmup.rampEntryIds.includes(entry.id))
        workout.warmup.rampEntryIds.push(entry.id);
      refresh(workout, request, constraints);
      return {
        ...base,
        workout,
        headline: `Added a ramp set to ${name}; ramp sets never count as working sets.`,
      };
    }

    case 'rep-range': {
      const [low, high] = trigger.reps;
      if (!(
        Number.isInteger(low) &&
        Number.isInteger(high) &&
        low >= 1 &&
        high >= low &&
        high <= 120
      )) {
        throw new Error('The rep range must be whole numbers between 1 and 120, low first.');
      }
      const workout = cloneWorkout(request.workout);
      const { entry, block } = findEntry(workout, trigger.entryId);
      const { isDone } = classify(request);
      const name = requireExercise(entry.exerciseId).name;
      if (trigger.tried && !request.completed.sets.some((set) => set.entryId === entry.id)) {
        planAtRange(request, workout, entry, [low, high]);
        syncRounds(block);
        refresh(workout, request, constraints);
        return {
          ...base,
          workout,
          headline: `${name}: ${targetText([low, high], holdById(entry.exerciseId))} from this session.`,
        };
      }
      const shown = entry.sets.find((set) => set.kind === 'working');
      const range = shown?.asked?.reps ?? shown?.targetReps;
      let changed = 0;
      for (const set of entry.sets) {
        if (set.kind === 'working' && !isDone(entry.id, set.index)) {
          set.targetReps = [low, high];
          changed += 1;
        }
      }
      if (changed > 0) {
        entry.manual = {
          ...entry.manual,
          reps: true,
          ...(trigger.card
            ? shownWithCard(entry, 0, true)
            : shownBefore(entry, range ? { reps: [range[0], range[1]] } : {})),
        };
      }
      // A lift with no load warms up with a few easy reps: they follow the working range down or
      // up, and stay well under it (Maintenance 23).
      if (changed > 0 && hasNoLoad(requireExercise(entry.exerciseId))) {
        for (const set of entry.sets) {
          if (set.kind === 'warmup' && !isDone(entry.id, set.index)) {
            set.targetReps = easyWarmupReps([low, high]);
          }
        }
      }
      // The note by the target names the load alone once the reps are the lifter's, as after a
      // change of weights: no push's extra reps beside them (Maintenance 23).
      if (changed > 0) refitEntry(entry, workout, request, isDone);
      // Fewer reps over more sets: the work moves into one more set at the new range than the
      // lifter sees, a hard start's ease and all (the seventh pass of item 42: two came).
      const seen = findEntry(layer.shown, entry.id).entry.sets.filter(
        (set) => set.kind === 'working',
      ).length;
      const addSet = trigger.workingDelta === 1 && changed > 0 && seen < MAX_WORKING_SETS;
      if (addSet) withoutHeldSets(workout, entry, request);
      while (addSet && entry.sets.filter((set) => set.kind === 'working').length <= seen) {
        const last = [...entry.sets].reverse().find((set) => set.kind === 'working');
        const added: SetPrescription = {
          index: nextSetIndex(entry),
          kind: 'working',
          targetReps: [low, high],
          targetRir: last?.targetRir ?? 2,
          targetWeight: last?.targetWeight ?? null,
          restSeconds: entry.restSeconds,
          ...(last?.asked
            ? {
                asked: {
                  weight: last.asked.weight,
                  reps: [last.asked.reps[0], last.asked.reps[1]] as [number, number],
                },
              }
            : {}),
        };
        // On top set plus back-offs, a set added is a back-off (Maintenance 32, item 11), made as
        // the sets trigger makes one, at the reps just set (the thirteenth review of round N: after
        // a lone top set it copied the top set's load and reserve).
        const [made] =
          last?.tier === 'top'
            ? asBackOffs(request, workout, entry, [added], () => true, true)
            : last?.tier
              ? asBackOffs(
                  request,
                  workout,
                  entry,
                  [{ ...added, tier: 'back-off' as const }],
                  isDone,
                  true,
                )
              : [added];
        const dropAt = entry.sets.findIndex((set) => set.kind === 'drop');
        if (dropAt >= 0) entry.sets.splice(dropAt, 0, made as SetPrescription);
        else entry.sets.push(made as SetPrescription);
      }
      if (addSet) {
        entry.manual = {
          ...entry.manual,
          sets: true,
          ...(trigger.card
            ? shownWithCard(entry, workingSets(entry).length - seen, true)
            : shownBefore(entry, { sets: seen })),
        };
      }
      // The session's length follows the sets it now has.
      syncRounds(block);
      refresh(workout, request, constraints);
      const count = entry.sets.filter((set) => set.kind === 'working').length;
      return {
        ...base,
        workout,
        headline: addSet
          ? `${name}: ${count} sets of ${low}-${high}.`
          : changed > 0
            ? `${name}: ${targetText([low, high], holdById(entry.exerciseId))} for the remaining ${changed === 1 ? 'set' : 'sets'}.`
            : `No sets left to change on ${name}.`,
      };
    }

    case 'reorder': {
      const workout = cloneWorkout(request.workout);
      const { frozenIds, isDone } = classify(request);
      const index = workout.blocks.findIndex((block) =>
        block.entries.some((entry) => entry.id === trigger.entryId),
      );
      if (index < 0) throw new Error('That exercise is no longer in the workout.');
      const target = trigger.direction === 'up' ? index - 1 : index + 1;
      const moving = workout.blocks[index] as WorkoutBlock;
      if (target < 0 || target >= workout.blocks.length) {
        return {
          ...base,
          workout,
          headline: `${moving.label} is already ${trigger.direction === 'up' ? 'first' : 'last'}.`,
        };
      }
      const started = (block: WorkoutBlock) =>
        block.entries.some(
          (entry) => frozenIds.has(entry.id) || entry.id === request.currentEntryId,
        );
      const other = workout.blocks[target] as WorkoutBlock;
      if (started(moving) || started(other)) {
        throw new Error('Started exercises keep their place in the order.');
      }
      workout.blocks[index] = other;
      workout.blocks[target] = moving;
      // Put back in front of what it gave way to by hand, a lift moved for busy equipment has its
      // equipment again: its move lapses, and no rebuild puts it back (Maintenance 25).
      constraints.postponed = constraints.postponed.filter((item) =>
        stillBehind(workout, item, isDone),
      );
      refresh(workout, request, constraints);
      return { ...base, workout, headline: `Moved ${moving.label} ${trigger.direction}.` };
    }

    case 'split-superset': {
      const workout = cloneWorkout(request.workout);
      const at = workout.blocks.findIndex((block) => block.id === trigger.blockId);
      const block = workout.blocks[at];
      if (!block || block.kind === 'straight') throw new Error('That row is not a superset.');
      const { frozenIds } = classify(request);
      if (block.entries.some((entry) => frozenIds.has(entry.id))) {
        throw new Error('A superset with logged rounds stays together.');
      }
      const straight: WorkoutBlock[] = block.entries.map((entry) => ({
        id: `b-${entry.id}`,
        kind: 'straight',
        label: requireExercise(entry.exerciseId).name,
        entries: [entry],
        rounds: roundsOf(entry),
        restBetweenRoundsSeconds: entry.restSeconds,
      }));
      workout.blocks.splice(at, 1, ...straight);
      // Each lift a row of its own: one moved for busy equipment that was paired with a lift it
      // gave way to goes behind that lift now (the sixth review).
      constraints.postponed = settleMoves(
        workout,
        request,
        constraints.postponed,
        classify(request).isDone,
      ).postponed;
      refresh(workout, request, constraints);
      return {
        ...base,
        workout,
        constraints,
        headline: `Split ${block.label} into straight sets.`,
      };
    }

    case 'drop-set': {
      const workout = cloneWorkout(request.workout);
      const { entry, block } = findEntry(workout, trigger.entryId);
      const { isDone } = classify(request);
      const exercise = requireExercise(entry.exerciseId);
      const existing = entry.sets.find((set) => set.kind === 'drop');
      if (trigger.on) {
        if (!exercise.dropSetSafe) throw new Error(`${exercise.name} is not safe for a drop set.`);
        // A drop set goes to failure; an illness keeps every set 2 or more short of it (Maintenance 33).
        if (keepsShortOfFailure(request.constraints)) {
          const ill =
            illnessOf(request.constraints.readiness) === 'body'
              ? 'A fever or aches'
              : 'A head cold';
          throw new Error(
            `${ill} today: every set stops ${dayFloor(request.constraints)} or more short of failure, so no drop set.`,
          );
        }
        if (existing)
          return { ...base, workout, headline: `${exercise.name} already has a drop set.` };
        // The load comes from a working set actually lifted, never from the plan. Until the
        // last working set is logged the drop set carries none, and the store fills it in then.
        const lifted = request.completed.sets
          .filter((done) => done.entryId === entry.id && done.kind === 'working' && !done.skipped)
          .sort((a, b) => a.setIndex - b.setIndex)
          .map((done) => done.weight)
          .filter((weight): weight is number => typeof weight === 'number' && weight > 0);
        const workingLeft = entry.sets.some(
          (set) => set.kind === 'working' && !isDone(entry.id, set.index),
        );
        const last = lifted[lifted.length - 1];
        const step = weightStep(exercise, request.profile.units);
        entry.sets.push({
          index: nextSetIndex(entry),
          kind: 'drop',
          targetReps: [8, 12],
          targetRir: 0,
          targetWeight:
            last !== undefined && !workingLeft
              ? fitWeight(dropSetWeight(last, step), loadingOf(request, exercise))
              : null,
          restSeconds: 0,
        });
        entry.dropSet = true;
      } else {
        if (!existing) return { ...base, workout, headline: `${exercise.name} has no drop set.` };
        if (isDone(entry.id, existing.index)) throw new Error('A logged drop set stays.');
        entry.sets = entry.sets.filter((set) => set !== existing);
        entry.dropSet = false;
      }
      syncRounds(block);
      refresh(workout, request, constraints);
      return {
        ...base,
        workout,
        headline: trigger.on
          ? `Drop set added to ${exercise.name}: strip about 20% after the last set and go.`
          : `Drop set removed from ${exercise.name}.`,
      };
    }

    case 'rest-adjust': {
      const workout = cloneWorkout(request.workout);
      const { entry, block } = findEntry(workout, trigger.entryId);
      const { isDone } = classify(request);
      const name = requireExercise(entry.exerciseId).name;
      const next = Math.max(30, Math.min(300, entry.restSeconds + trigger.deltaSeconds));
      entry.restSeconds = next;
      for (const set of entry.sets) {
        if (set.kind === 'working' && !isDone(entry.id, set.index)) set.restSeconds = next;
      }
      block.restBetweenRoundsSeconds =
        block.kind === 'straight'
          ? next
          : Math.max(30, Math.min(300, block.restBetweenRoundsSeconds + trigger.deltaSeconds));
      entry.manual = { ...entry.manual, rest: true };
      refresh(workout, request, constraints);
      return {
        ...base,
        workout,
        headline: `${name}: ${next >= 60 ? `${Math.round((next / 60) * 10) / 10} min` : `${next} s`} rest for the remaining sets.`,
      };
    }

    case 'end-by': {
      constraints.endBy = trigger.time;
      const workout = rebuild(request, scope, { choice: request.duration, constraints });
      return {
        ...base,
        workout,
        constraints,
        prefix: trigger.time ? `Ends by ${formatClock(trigger.time)}` : 'Exact end time off',
      };
    }
  }
}

function nextSetIndex(entry: WorkoutEntry): number {
  return Math.max(-1, ...entry.sets.map((set) => set.index)) + 1;
}

/**
 * A block's rounds after a change; a circuit's are the rounds it runs (Maintenance 24). Its working
 * sets alone count, as the plan counts them: a drop set is no round (Maintenance 26, the sixth pass
 * of item 42).
 */
function syncRounds(block: WorkoutBlock): void {
  // A pair runs its longer member's rounds, as a circuit does (the eighth pass: the list said 2
  // while the pair ran 3).
  block.rounds =
    block.kind === 'straight' ? roundsOf(block.entries[0] as WorkoutEntry) : roundsRun(block);
}

/** Invariants every result must satisfy before it can replace the previous workout. */
function validateWorkout(
  workout: GeneratedWorkout,
  request: RecalibrationRequest,
  context: ConflictContext,
): void {
  const entries = allEntries(workout.blocks);
  // A catch-up or a second workout may come to nothing more for today, as one with nothing to give
  // does (the thirteenth review of round M: "Uncomfortable" on a one-lift catch-up was refused).
  const offPlan = offPlanSpec(request.constraints, workout) !== null;
  if (entries.length === 0 && request.trigger.type !== 'finish-early' && !offPlan) {
    throw new Error('The rebuilt workout came back empty, so nothing was changed.');
  }
  const ids = new Set<string>();
  for (const entry of entries) {
    if (ids.has(entry.id))
      throw new Error('The rebuilt workout repeated a row, so nothing was changed.');
    ids.add(entry.id);
    requireExercise(entry.exerciseId);
    if (entry.sets.length === 0)
      throw new Error(
        `${requireExercise(entry.exerciseId).name} came back with no sets, so nothing was changed.`,
      );
  }
  const exerciseIds = entries.map((entry) => entry.exerciseId);
  if (new Set(exerciseIds).size !== exerciseIds.length) {
    throw new Error('The same exercise appeared twice, so nothing was changed.');
  }
  for (const block of workout.blocks) {
    if (block.entries.length === 0)
      throw new Error('An empty row was produced, so nothing was changed.');
    if (block.kind === 'superset' && block.entries.length !== 2)
      throw new Error('A superset must hold exactly two moves, so nothing was changed.');
    if (block.kind === 'circuit' && block.entries.length < 3)
      throw new Error('A circuit must hold three moves, so nothing was changed.');
  }
  for (const done of request.completed.sets) {
    const entry = entries.find((candidate) => candidate.id === done.entryId);
    const name = requireExercise(done.exerciseId).name;
    if (!entry)
      throw new Error(`Logged sets for ${name} would have been lost, so nothing was changed.`);
    if (!entry.sets.some((set) => set.index === done.setIndex))
      throw new Error(`A logged set of ${name} would have been lost, so nothing was changed.`);
  }
  const frozen = new Set(request.completed.sets.map((set) => set.entryId));
  const future = entries
    .filter((entry) => !frozen.has(entry.id))
    .map((entry) => requireExercise(entry.exerciseId));
  const blocked = checkWorkoutConflicts(future, context).find((c) => c.severity === 'block');
  if (blocked) throw new Error(blocked.message);
}
