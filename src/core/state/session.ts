import { FromLifeMirrorSchema } from '../validation/lifeMirrorLink';
import { z } from 'zod';
import type { LastingSwap } from '../../engine/planning/lastingSwaps';
import type { SessionLoading } from '../../engine/loading/loading';
import type { RouteStepTaken } from '../../engine/strategy/plateau';
import type { PersonalRecord } from '../../engine/scoring/personalRecords';
import { PersonalRecordSchema, ReserveCheckLogSchema } from '../validation/workoutRecord';
import { CatchUpSpecSchema } from '../validation/catchUpSpec';
import { SplitOrderSchema } from '../validation/splitOrder';
import { getExercise } from '../../catalog/exercises/catalog';
import { JOINTS } from '../../catalog/exercises/exerciseSchema';
import { MUSCLE_IDS } from '../../catalog/muscles/muscles';
import { ILLNESSES } from '../../engine/readiness/checkIn';
import { emptyCompleted, emptyConstraints } from '../../engine/recalibration/recalibrate';
import type {
  ChangeSummary,
  CompletedWork,
  EntryChange,
  RecalibrationScope,
  SessionConstraints,
} from '../../engine/recalibration/types';
import { allEntries, type DurationChoice, type GeneratedWorkout } from '../../engine/workout/types';
import { GeneratedWorkoutSchema } from '../../engine/workout/workoutSchema';
import { explanationOnce } from '../../engine/workoutGenerator/fittingLog';
import { readJson, removeKey, writeJson, type KeyValueStorage } from '../storage/localSettings';
import { localDayKey } from '../time/localDate';
import type { LocationProfile } from '../validation/location';
import type { UserProfile } from '../validation/profile';
import { SessionRatingSchema, type SessionRating } from '../validation/workoutRecord';

/**
 * The workout session: today's generated workout plus everything that is true
 * only for this session (length choice, busy stations, reported pain, skips,
 * pins, accepted alternatives, logged work, rest timer, pause state) and the
 * recalibration trail. It lives in localStorage so a reload mid-workout
 * changes nothing; a new day, an edited profile, or new history starts fresh,
 * except that an active or completed workout is never replaced underneath the
 * user.
 */

export const SESSION_KEY = 'wc.v1.session';

/** Kept swaps as a snapshot holds them; an unreadable list is dropped, never the workout. */
const SwapListSchema = z
  .array(
    z.looseObject({
      from: z.string(),
      to: z.string(),
      setAt: z.string(),
      until: z.string(),
    }),
  )
  .optional()
  .catch(undefined);
export const CALIBRATION_LOG_LIMIT = 8;

export type SessionStatus = 'preview' | 'active' | 'paused' | 'completed';

export interface CalibrationLogEntry {
  at: string;
  trigger: string;
  label: string;
  scope: RecalibrationScope;
  headline: string;
  durationMs: number;
}

/** What "Undo" restores: the workout and the session constraints as they were. */
export interface SessionSnapshot {
  workout: GeneratedWorkout;
  constraints: SessionConstraints;
  duration: DurationChoice;
  /**
   * The lasting swaps as they were before this change kept one (Maintenance 22): Undo puts them
   * back with the workout. Saved with the session, so Undo works after the app is reopened.
   */
  swapsBefore?: LastingSwap[];
  /** The lasting swaps right after that change, so Undo takes back only what it did. */
  swapsAfter?: LastingSwap[];
  /**
   * The change was a save that moved the Physique Goal (docs/research/physique-goal.md): its Undo
   * reads the week's need on the profile as it stands. Absent after any other change.
   */
  physique?: true;
  /** The coach's step this change took (`takeCoachChange`), which its Undo takes back too. */
  step?: RouteStepTaken;
}

export interface RestState {
  entryId: string;
  setIndex: number;
  /** Programmed rest, including quick adjustments. */
  seconds: number;
  startedAt: string;
  endsAt: string;
  /** Remaining seconds frozen while the workout is paused. */
  pausedRemaining: number | null;
  nextLabel: string;
}

/**
 * A hold counting down (Maintenance 20): kept on the session like the rest, so it freezes with a
 * pause and survives a reload. `held` is set when the lifter stops it early; a countdown that ran
 * out held the full `seconds`.
 */
export interface HoldState {
  entryId: string;
  setIndex: number;
  /** The seconds asked for: the countdown's length. */
  seconds: number;
  startedAt: string;
  endsAt: string;
  /** Remaining seconds frozen while the workout is paused. */
  pausedRemaining: number | null;
  /** Seconds held when stopped before the end; null while counting. */
  held: number | null;
}

/** The seconds a hold has finished with, or null while it still counts. */
export function heldSeconds(hold: HoldState, nowMs: number): number | null {
  if (hold.held !== null) return hold.held;
  if (hold.pausedRemaining !== null) return null;
  return nowMs >= Date.parse(hold.endsAt) ? hold.seconds : null;
}

export interface SetDraft {
  weight: number | null;
  reps: number | null;
  rir: number | null;
}

export interface CompletionSummary {
  recordId: string;
  completedAt: string;
  elapsedSeconds: number;
  /** The workout's training time (Maintenance 28, item 3): what Duration shows. */
  trainingSeconds?: number;
  plannedMinutes: number;
  exercisesCompleted: number;
  exercisesPlanned: number;
  setsCompleted: number;
  setsPlanned: number;
  warmupSets: number;
  /** Working-set volume in the profile's units. */
  volume: number;
  muscles: string[];
  skipped: string[];
  substitutions: string[];
  highlights: string[];
  endedEarly: boolean;
  nextImplication: string;
  /** Coach feedback on the session, exercise by exercise. */
  feedback: string[];
  prs: PersonalRecord[];
  recoveryNote: string;
  nextTargets: string[];
  nextFocus: string;
}

/**
 * Whether Undo can put the previous workout back (Maintenance 22): only while every set logged
 * so far has its place there, on the same exercise and as the same kind of set, so none is lost
 * or filed as something else. A set logged on an exercise a swap or the coach brought in, on a
 * set a change added, or where a new length turned a warm-up into a working set, ends it, and so
 * does finishing the workout.
 */
export function undoAvailable(session: WorkoutSession): boolean {
  const previous = session.previous;
  // A finished workout is saved as it was done: nothing takes it back.
  if (!previous || session.status === 'completed') return false;
  const byId = new Map(allEntries(previous.workout.blocks).map((entry) => [entry.id, entry]));
  return session.completed.sets.every((set) => {
    const entry = byId.get(set.entryId);
    return (
      entry !== undefined &&
      entry.exerciseId === set.exerciseId &&
      entry.sets.some((planned) => planned.index === set.setIndex && planned.kind === set.kind)
    );
  });
}

export interface WorkoutSession {
  id: string;
  /** Fingerprint of the inputs the workout was generated from. */
  baseKey: string;
  createdAt: string;
  status: SessionStatus;
  duration: DurationChoice;
  workout: GeneratedWorkout;
  /** Length of the complete Default session, shown in the dropdown's Default option. */
  defaultEstimatedMinutes: number;
  constraints: SessionConstraints;
  completed: CompletedWork;
  /** When the current active stretch began; null while paused or before start. */
  activeSince: string | null;
  pausedAt: string | null;
  rest: RestState | null;
  /** A hold counting down on a held exercise; null otherwise. */
  hold: HoldState | null;
  /** Per-exercise entry values the logger remembers between sets. */
  drafts: Record<string, SetDraft>;
  /** Session-only loading exceptions: plates that are not around today. */
  loading: SessionLoading;
  /** Coach offers already taken this session: the coach does not make them twice. */
  coachAccepted: string[];
  /**
   * The seconds put on (or taken off) each rest by hand, by the set it came after (`restKey`): what
   * the saved workout says of the lifter's own rests. Absent on a session saved before.
   */
  restTaps?: Record<string, number>;
  rating: SessionRating | null;
  completion: CompletionSummary | null;
  lastSummary: ChangeSummary | null;
  lastChanges: EntryChange[];
  previous: SessionSnapshot | null;
  log: CalibrationLogEntry[];
  /**
   * How the start read when the lifter took back the change it made (`startKey`, Maintenance 26,
   * the review of item 42): theirs to keep while the start reads the same. Absent otherwise.
   */
  startDeclined?: string;
  /**
   * How the start read when the change it called for could not be made (`startKey`): not tried
   * again while the start reads the same (Maintenance 26, the re-check of item 42).
   */
  startFailed?: string;
}

export type CalibrationStatus = 'idle' | 'running' | 'error';

export interface CalibrationState {
  status: CalibrationStatus;
  title: string;
  label: string;
  evaluating: string[];
  error: string | null;
}

export const IDLE_CALIBRATION: CalibrationState = {
  status: 'idle',
  title: '',
  label: '',
  evaluating: [],
  error: null,
};

const DurationChoiceSchema = z.union([
  z.literal(15),
  z.literal(30),
  z.literal(45),
  z.literal('default'),
]);

const ReadinessSchema = z.looseObject({
  energy: z.number().min(1).max(5),
  soreness: z.number().min(1).max(5),
  sleep: z.number().min(1).max(5),
  motivation: z.number().min(1).max(5),
  jointDiscomfort: z.array(z.enum(JOINTS)),
  timePressure: z.boolean(),
  // Maintenance 33: a check-in saved before has none; one this copy cannot read is none.
  illness: z.enum(ILLNESSES).optional().catch(undefined),
  // Item 48: Life Mirror's own, and where each value came from; a check-in saved before has none,
  // and one this copy cannot read is none.
  stress: z.number().int().min(1).max(5).optional().catch(undefined),
  mood: z.number().int().min(1).max(5).optional().catch(undefined),
  fromLifeMirror: FromLifeMirrorSchema,
});

/** A plan the lifter emptied today (`EmptiedPlan`): its offer, and the layout it was laid out on. */
const EmptiedPlanSchema = z.looseObject({ offer: z.string(), layout: z.string().min(1) });

/** The plans the lifter emptied, each that fails to read dropped alone. */
const EmptiedPlansSchema = z.array(z.unknown()).transform((items) =>
  items.flatMap((item) => {
    const read = EmptiedPlanSchema.safeParse(item);
    return read.success ? [{ offer: read.data.offer, layout: read.data.layout }] : [];
  }),
);

const ConstraintsSchema = z.looseObject({
  busyEquipment: z.array(z.string()),
  // Maintenance 25: a session saved before has none; one that fails to read keeps none.
  postponed: z
    .array(
      z.looseObject({
        exerciseId: z.string().min(1),
        after: z.array(z.string().min(1)),
        was: z.array(z.string().min(1)).optional().catch(undefined),
      }),
    )
    .catch([]),
  avoidExerciseIds: z.array(z.string()),
  painJoints: z.array(z.enum(JOINTS)),
  // Maintenance 27 (item 45): a session saved before has none; a report that fails to read is
  // dropped, never the rest.
  painReports: z
    .array(
      z
        .looseObject({ exerciseId: z.string().min(1), joint: z.enum(JOINTS) })
        .nullable()
        .catch(null),
    )
    .transform((reports) => reports.filter((report) => report !== null))
    .optional()
    .catch(undefined),
  endBy: z.iso.datetime().nullable(),
  readiness: ReadinessSchema.nullable(),
  // The second review of Maintenance 33: one that fails to read is dropped, and the check-in reads as
  // told before the start.
  checkInAfterStart: z.literal(true).optional().catch(undefined),
  // The fourth review of Maintenance 33: one that fails to read is dropped, and the check-in reads as
  // the day its session was made on.
  checkInAt: z.iso.datetime().optional().catch(undefined),
  intensity: z.number().int().min(-2).max(2),
  // Maintenance 26 (item 42): a session saved before has none; one that fails to read keeps none.
  badStart: z.boolean().optional().catch(undefined),
  // Maintenance 33: a session saved before has none; one that fails to read keeps none.
  lighter: z.array(z.enum(MUSCLE_IDS)).optional().catch(undefined),
  deload: z
    .object({ startsAt: z.iso.datetime(), endsAt: z.iso.datetime() })
    .nullable()
    .default(null),
  focus: z.enum(MUSCLE_IDS).nullable().default(null),
  // Maintenance 34, the need carried forward: a session saved before has none; one that fails to
  // read is dropped, and the plan carries nothing.
  carry: z.partialRecord(z.enum(MUSCLE_IDS), z.number().min(0)).optional().catch(undefined),
  // The Physique Goal's part of it, where another was chosen under way: one that fails to read is
  // dropped, and the need is read as the goal now chosen asks it.
  carryAsked: z.partialRecord(z.enum(MUSCLE_IDS), z.number().min(0)).optional().catch(undefined),
  // Maintenance 31 (items 12 and 32): a session saved before has none; one that fails to read is
  // dropped, and the day plans as usual.
  catchUp: CatchUpSpecSchema.nullable().optional().catch(undefined),
  fullSession: z.boolean().optional().catch(undefined),
  // The seventeenth to twentieth reviews of round M: each plan that fails to read is dropped alone,
  // and a plan of its offer and layout is built as usual.
  emptied: EmptiedPlansSchema.optional().catch(undefined),
  // The twenty-third review of round M: a saved workout loaded keeps the day's own choices aside;
  // each part that fails to read is dropped alone, and the later plans read the day as usual.
  dayChoices: z
    .looseObject({
      catchUp: CatchUpSpecSchema.nullable().optional().catch(undefined),
      fullSession: z.boolean().optional().catch(undefined),
      emptied: EmptiedPlansSchema.optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
  // The eighteenth review of round M: each dropped alone when unreadable.
  closedSlots: z.array(z.number().int().min(0)).optional().catch(undefined),
  swappedAway: z.array(z.string()).optional().catch(undefined),
  // Your own changes, learned: a session saved before has none; one that fails to read is dropped,
  // and the workout says nothing of the lifts left out.
  leftOut: z
    .array(
      z.looseObject({
        exerciseId: z.string().min(1),
        why: z.string().min(1),
        before: z.array(z.string()).optional().catch(undefined),
        cameFor: z.string().optional().catch(undefined),
      }),
    )
    .optional()
    .catch(undefined),
  // Maintenance 38, the split's order: a session saved before has none; one that fails to read is
  // dropped, and the day plans in the rotation's order.
  splitOrder: SplitOrderSchema.optional().catch(undefined),
});

const CompletedSchema = z.looseObject({
  startedAt: z.iso.datetime().nullable(),
  elapsedSeconds: z.number().min(0),
  currentEntryId: z.string().nullable(),
  sets: z.array(
    z.looseObject({
      entryId: z.string().min(1),
      exerciseId: z.string().min(1),
      setIndex: z.number().int().min(0),
      kind: z.enum(['warmup', 'working', 'drop']),
      reps: z.number().int().min(0),
      weight: z.number().min(0).nullable(),
      rir: z.number().min(0).max(10).nullable(),
      completedAt: z.iso.datetime(),
      skipped: z.boolean().optional(),
      // Maintenance 26, the review of item 42: optional, and dropped rather than refused.
      byHand: z.boolean().optional().catch(undefined),
      // The third pass of item 42: the plan's reserve when it was logged.
      planRir: z.number().min(0).max(10).optional().catch(undefined),
      // Maintenance 27, item 43: a reserve check's reps in all, beside the set at its stop.
      reserveCheck: ReserveCheckLogSchema.optional().catch(undefined),
    }),
  ),
  // Maintenance 28, the review of item 4: the general warm-up the workout started with.
  warmupMinutes: z.number().min(0).optional().catch(undefined),
});

const SummarySchema = z.looseObject({
  headline: z.string(),
  details: z.array(z.string()),
  counts: z.looseObject({
    added: z.number(),
    removed: z.number(),
    replaced: z.number(),
    adjusted: z.number(),
    supersetsAdded: z.number(),
    supersetsRemoved: z.number(),
    setsTrimmed: z.number(),
  }),
});

const ChangeSchema = z.looseObject({
  entryId: z.string(),
  kind: z.enum(['added', 'removed', 'replaced', 'adjusted']),
  exerciseId: z.string(),
  previousExerciseId: z.string().optional(),
  detail: z.string(),
});

const RestSchema = z.looseObject({
  entryId: z.string(),
  setIndex: z.number().int().min(0),
  seconds: z.number().min(0),
  startedAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  pausedRemaining: z.number().nullable(),
  nextLabel: z.string(),
});

const HoldSchema = z.looseObject({
  entryId: z.string(),
  setIndex: z.number().int().min(0),
  seconds: z.number().min(0),
  startedAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  pausedRemaining: z.number().nullable(),
  held: z.number().min(0).nullable(),
});

const DraftSchema = z.looseObject({
  weight: z.number().min(0).nullable(),
  reps: z.number().int().min(0).nullable(),
  rir: z.number().min(0).max(10).nullable(),
});

const CompletionSchema = z.looseObject({
  recordId: z.string(),
  completedAt: z.iso.datetime(),
  elapsedSeconds: z.number().min(0),
  // Maintenance 28, the review of item 3: optional, and dropped rather than refused.
  trainingSeconds: z.number().min(0).optional().catch(undefined),
  plannedMinutes: z.number().min(0),
  exercisesCompleted: z.number().int().min(0),
  exercisesPlanned: z.number().int().min(0),
  setsCompleted: z.number().int().min(0),
  setsPlanned: z.number().int().min(0),
  warmupSets: z.number().int().min(0),
  volume: z.number().min(0),
  muscles: z.array(z.enum(MUSCLE_IDS)),
  skipped: z.array(z.string()),
  substitutions: z.array(z.string()),
  highlights: z.array(z.string()),
  endedEarly: z.boolean(),
  nextImplication: z.string(),
  feedback: z.array(z.string()).default([]),
  prs: z.array(PersonalRecordSchema).default([]),
  recoveryNote: z.string().default(''),
  nextTargets: z.array(z.string()).default([]),
  nextFocus: z.string().default(''),
});

const SessionSchema = z.looseObject({
  id: z.string().min(1),
  baseKey: z.string().min(1),
  createdAt: z.iso.datetime(),
  status: z.enum(['preview', 'active', 'paused', 'completed']).default('preview'),
  duration: DurationChoiceSchema,
  workout: GeneratedWorkoutSchema,
  defaultEstimatedMinutes: z.number().min(0),
  constraints: ConstraintsSchema,
  completed: CompletedSchema,
  activeSince: z.iso.datetime().nullable().default(null),
  pausedAt: z.iso.datetime().nullable().default(null),
  rest: RestSchema.nullable().default(null),
  // A countdown that does not read is dropped, never the workout around it.
  hold: HoldSchema.nullable().default(null).catch(null),
  drafts: z.record(z.string(), DraftSchema).default({}),
  coachAccepted: z.array(z.string()).default([]),
  // Your own changes, learned: one that fails to read is dropped, and the workout says nothing of rests.
  restTaps: z.record(z.string(), z.number().int()).optional().catch(undefined),
  loading: z
    .object({ missingPlates: z.array(z.number().positive()).default([]) })
    .default({ missingPlates: [] }),
  rating: SessionRatingSchema.nullable().default(null),
  completion: CompletionSchema.nullable().default(null),
  lastSummary: SummarySchema.nullable(),
  lastChanges: z.array(ChangeSchema),
  previous: z
    .looseObject({
      workout: GeneratedWorkoutSchema,
      constraints: ConstraintsSchema,
      duration: DurationChoiceSchema,
      swapsBefore: SwapListSchema,
      swapsAfter: SwapListSchema,
      physique: z.literal(true).optional().catch(undefined),
      step: z
        .object({
          exerciseId: z.string(),
          step: z.number().int(),
          at: z.string(),
          from: z.number().int().optional().catch(undefined),
        })
        .optional()
        .catch(undefined),
    })
    .nullable(),
  log: z.array(
    z.looseObject({
      at: z.iso.datetime(),
      trigger: z.string(),
      label: z.string(),
      scope: z.enum(['local', 'partial', 'full']),
      headline: z.string(),
      durationMs: z.number(),
    }),
  ),
  startDeclined: z.string().optional().catch(undefined),
  startFailed: z.string().optional().catch(undefined),
});

export function computeBaseKey(
  day: string,
  profile: UserProfile,
  location: LocationProfile | undefined,
  historyLength: number,
): string {
  return `${day}|${profile.updatedAt}|${location?.id ?? ''}:${location?.updatedAt ?? ''}|${historyLength}`;
}

/**
 * When a session's check-in was told, for every reader of the day's check-in (`checkInOfDay`): the
 * time it was told (the fourth review of Maintenance 33: told after midnight on a plan made before
 * it, no reader read it), or the day its session was made on for one told before that was kept.
 */
export function checkInDayOf(session: Pick<WorkoutSession, 'createdAt' | 'constraints'>): string {
  return session.constraints.checkInAt ?? session.createdAt;
}

export function createSession(
  baseKey: string,
  workout: GeneratedWorkout,
  now: string,
): WorkoutSession {
  return {
    id: `session-${now.replace(/\D/g, '').slice(0, 14)}`,
    baseKey,
    createdAt: now,
    status: 'preview',
    duration: workout.duration.choice,
    workout,
    defaultEstimatedMinutes: workout.duration.estimatedMinutes,
    constraints: emptyConstraints(),
    completed: emptyCompleted(),
    activeSince: null,
    pausedAt: null,
    rest: null,
    hold: null,
    drafts: {},
    loading: { missingPlates: [] },
    coachAccepted: [],
    rating: null,
    completion: null,
    lastSummary: null,
    lastChanges: [],
    previous: null,
    log: [],
  };
}

/** Active seconds so far, counting the current active stretch up to `nowMs`. */
export function elapsedSeconds(session: WorkoutSession, nowMs: number): number {
  const running =
    session.status === 'active' && session.activeSince
      ? Math.max(0, (nowMs - Date.parse(session.activeSince)) / 1000)
      : 0;
  return Math.round(session.completed.elapsedSeconds + running);
}

export function doneKeys(completed: CompletedWork): Set<string> {
  return new Set(completed.sets.map((set) => `${set.entryId}:${set.setIndex}`));
}

function everyExerciseKnown(workout: GeneratedWorkout): boolean {
  return allEntries(workout.blocks).every((entry) => getExercise(entry.exerciseId) !== undefined);
}

/** The persisted session, or null when there is none or it cannot be trusted. */
export function readSession(storage: KeyValueStorage): WorkoutSession | null {
  const parsed = readJson(SESSION_KEY, SessionSchema, storage);
  if (!parsed) return null;
  const stored = parsed as unknown as WorkoutSession;
  if (!everyExerciseKnown(stored.workout)) return null;
  if (stored.previous && !everyExerciseKnown(stored.previous.workout)) return null;
  // A plan kept from before Maintenance 25 said a fitting step once per pass: read back, each
  // line is said once.
  return {
    ...stored,
    workout: explanationOnce(stored.workout),
    previous: stored.previous
      ? { ...stored.previous, workout: explanationOnce(stored.previous.workout) }
      : stored.previous,
  };
}

/** Where a stored workout that could not be read back is kept, newest first, so nothing writes over it. */
export const SESSION_RECOVERY_KEY = 'wc.v1.sessionRecovery';
/** Kept copies beyond this many are dropped, oldest first. */
export const SESSION_RECOVERY_KEPT = 3;

export interface SessionRecovery {
  keptAt: string;
  /** The stored status, when the copy says: active, paused, or completed. */
  status: string | null;
  /** How many sets the copy had logged, when it says. */
  setsLogged: number | null;
  /** False when even the kept copy could not be written; the notice then says so. */
  saved: boolean;
}

export interface KeptSession {
  keptAt: string;
  status: string | null;
  setsLogged: number | null;
  /** The stored session as it was: parsed JSON when it parses, the raw text when it does not. */
  session: unknown;
}

function describeUnreadable(raw: string): {
  value: unknown;
  status: string | null;
  setsLogged: number | null;
} {
  try {
    const value: unknown = JSON.parse(raw);
    const record =
      value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
    const status = typeof record.status === 'string' ? record.status : null;
    const completed = record.completed as { sets?: unknown } | undefined;
    const setsLogged = Array.isArray(completed?.sets) ? completed.sets.length : null;
    return { value, status, setsLogged };
  } catch {
    return { value: raw, status: null, setsLogged: null };
  }
}

/** The kept copies, newest first; anything unreadable there reads as none. */
export function readKeptSessions(storage: KeyValueStorage): KeptSession[] {
  try {
    const raw = storage.getItem(SESSION_RECOVERY_KEY);
    if (raw === null) return [];
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.filter(
      (item): item is KeptSession =>
        item !== null && typeof item === 'object' && typeof item.keptAt === 'string',
    );
  } catch {
    return [];
  }
}

/**
 * The stored session, or null when there is none to use. When something is
 * stored but cannot be read back and it may hold work (a workout started or
 * finished, sets logged, or a copy too damaged to tell), it is moved aside to
 * the recovery key before anything else happens, so the fresh session that
 * takes its place can never write over the only copy of that work. A preview
 * with nothing logged holds nothing of the lifter's and is simply replaced.
 */
export function readSessionOrKeep(
  storage: KeyValueStorage,
  now: string,
): { session: WorkoutSession | null; kept: SessionRecovery | null } {
  const session = readSession(storage);
  if (session) return { session: withDeviceDayKey(session), kept: null };
  let raw: string | null;
  try {
    raw = storage.getItem(SESSION_KEY);
  } catch {
    raw = null;
  }
  if (raw === null) return { session: null, kept: null };
  const { value, status, setsLogged } = describeUnreadable(raw);
  const plainPreview = status === 'preview' && (setsLogged ?? 0) === 0;
  if (plainPreview) return { session: null, kept: null };
  const kept: KeptSession = { keptAt: now, status, setsLogged, session: value };
  const saved = writeJson(
    SESSION_RECOVERY_KEY,
    [kept, ...readKeptSessions(storage)].slice(0, SESSION_RECOVERY_KEPT),
    storage,
  );
  return { session: null, kept: { keptAt: now, status, setsLogged, saved } };
}

/**
 * A preview kept by a build before Maintenance 28 named its day in UTC, so in the evening west of
 * UTC it named the next day: it names the device's day it was made on instead (item 1), and the
 * evening's choices are kept that evening, not carried into the morning. A key from this build
 * always names the device's day it was made on, so it is never touched.
 */
export function withDeviceDayKey(session: WorkoutSession): WorkoutSession {
  if (session.status !== 'preview') return session;
  const bar = session.baseKey.indexOf('|');
  if (bar < 0) return session;
  const day = session.baseKey.slice(0, bar);
  const local = localDayKey(session.createdAt);
  if (day === local || day !== session.createdAt.slice(0, 10)) return session;
  return { ...session, baseKey: `${local}${session.baseKey.slice(bar)}` };
}

export function writeSession(session: WorkoutSession, storage: KeyValueStorage): void {
  writeJson(SESSION_KEY, session, storage);
}

export function clearSession(storage: KeyValueStorage): void {
  removeKey(SESSION_KEY, storage);
}
