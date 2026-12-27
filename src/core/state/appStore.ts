import {
  LEARNED_RESETS_ID,
  emptyResets,
  mergeResets,
  parseResets,
  withReset,
  withWantedBack,
  type LearnedKind,
  type LearnedResets,
} from '../../engine/learned/resets';
import {
  allExercises,
  getExercise,
  registerCustomExercises,
  requireExercise,
} from '../../catalog/exercises/catalog';
import { isHold } from '../../catalog/exercises/exerciseSchema';
import { holdById } from '../../engine/workout/setText';
import { MUSCLE_IDS, type MuscleId } from '../../catalog/muscles/muscles';
import type { MovementPatternId } from '../../catalog/movementPatterns/movementPatterns';
import { planLength } from '../../engine/duration/duration';
import {
  autoregulate,
  outcomeFor,
  type AutoregulationPlan,
} from '../../engine/recalibration/autoregulate';
import { readStart, startKey, type StartReading } from '../../engine/recalibration/badStart';
import { dropSetWeight, pendingDropSet, withDropWeight } from '../../engine/recalibration/dropSet';
import {
  LoadingSpecSchema,
  fitWeight,
  loadingFor,
  type LoadingSpec,
} from '../../engine/loading/loading';
import {
  clearSyncError,
  inspectCloud,
  noteDatabaseBirth,
  pendingCount,
  readDatabaseBirth,
  readCloudState,
  resetCloudState,
  restartPull,
  saveCloudUrl,
  seedOutbox,
  syncOnce,
  withinBound,
  type SyncOutcome,
} from '../cloud/cloudSync';
import { deviceLabel, ensureDeviceId } from '../cloud/deviceId';
import {
  TOKEN_LOG_KEY,
  TOKEN_MARK_KEY,
  TOKEN_MIRROR_KEY,
  URL_MIRROR_KEY,
  clearToken,
  liveNotice,
  readTokenLog,
  resolveCloudUrl,
  resolveToken,
  saveToken,
  type TokenEvent,
} from '../cloud/tokenVault';
import {
  BARCODE_MIRROR_KEY,
  MIRROR_PICTURE_MAX,
  dropFromMirror,
  keepInMirror,
  mirrorCopyOf,
  readBarcodeMirror,
  type MirrorCopy,
  type MirrorPicture,
} from './barcodeMirror';
import { SetupInterruptedError, setupBase } from './setupBase';
import { createLibsqlCloudClient } from '../cloud/libsqlClient';
import {
  DEFAULT_CLOUD_URL,
  PULL_INTERVAL_MS,
  looksLikeLibsqlUrl,
  type CloudClient,
} from '../cloud/model';
import {
  STRENGTH_MAXES_ID,
  emptyMaxes,
  enteredE1rm,
  parseStrengthMaxes,
  recordMax,
  snoozeMaxPrompt,
  type MaxInput,
  type StrengthMaxes,
} from '../../engine/progression/maxes';
import { barWeightFor, loggedLoad } from '../../engine/progression/startingLoad';
import {
  floorLaidAgain,
  lowCheckIn,
  planAtPace,
  planUnderTheEase,
  recalibrate as runRecalibration,
} from '../../engine/recalibration/recalibrate';
import { illnessOf } from '../../engine/readiness/checkIn';
import { personalPace } from '../../engine/duration/trainingTime';
import { wouldPair } from '../../engine/progression/personalCurve';
import {
  measuredReserve,
  readLoggedReserve,
  readReserve,
  reserveCheckSet,
  reserveCheckStatus,
  withReadReserve,
  type ReserveCheckSet,
  type ReserveEstimate,
} from '../../engine/progression/reserveCheck';
import { describeTrigger, type TriggerContext } from '../../engine/recalibration/triggers';
import type {
  CompletedSet,
  MaxHeldBy,
  ReserveCheckLog,
  MaxOutcome,
  RecalibrationRequest,
  RecalibrationResult,
  RecalibrationTrigger,
  WeekAgain,
} from '../../engine/recalibration/types';
import {
  currentPosition,
  restAfter,
  workoutSequence,
  type SetPosition,
} from '../../engine/workout/sequence';
import {
  allEntries,
  asSaved,
  isStopped,
  planOwnExercise,
  withoutStops,
  type DurationChoice,
  type EmptiedPlan,
  type GeneratedWorkout,
  type SetPrescription,
  type SplitOrder,
  type WorkoutEntry,
} from '../../engine/workout/types';
import { withTrials, withoutOwnBefore } from '../../engine/progression/ownSettings';
import { ownRest, prescribeFor } from '../../engine/progression/roles';
import { isShort, restKey, withoutRestTaps } from './ownMarks';
import {
  backOffLoad,
  backOffLoadAfter,
  backOffCap,
  backOffsReplayed,
  topSetLoad,
  topSetRir,
  withDropsToday,
} from '../../engine/progression/backOffs';
import {
  builtCatchUp,
  emptiedLayoutsFor,
  generateWorkout,
  marksOfDay,
  sessionDose,
  firstSessionDose,
  offPlanSpec,
  offerKey,
  sameOffer,
  secondOnAnotherDay,
  withoutOrderLines,
  withoutOrderLinesIn,
  withSwapLines,
} from '../../engine/workoutGenerator/generate';
import {
  catchUpKind,
  catchUpSpec,
  trainedIn,
  type CatchUpSpec,
} from '../../engine/planning/catchUp';
import { owedToday, weekModel } from '../../engine/planning/weekModel';
import type { DayPlanned, WeeksAheadInput } from '../../engine/planning/weeksAhead';
import { sessionOffsets } from '../../engine/planning/weeklyPlan';
import { splitOrder } from '../../engine/planning/splitOrder';
import { choiceMinutes } from '../../engine/planning/expectedLengths';
import { longerOffer, nextLonger, type LongerOffer } from '../../engine/planning/longerOffer';
import {
  mayShowLonger,
  mergeTimeOffers,
  resolvePending,
  skippedThisWeek,
  withAnswer,
  withShown,
} from '../../engine/planning/timeAnswers';
import { dayRecovery, hoursSince, recoveryWindows } from '../../engine/recovery/recovery';
import { interpretFatigue } from '../../engine/recovery/fatigue';
import { emphasisKey, physiqueEmphasis } from '../../engine/volume/physique';
import {
  TIME_OFFERS_ID,
  emptyTimeOffers,
  parseTimeOffers,
  type TimeOffers,
} from '../validation/timeOffers';
import {
  COACH_SWITCHES_ID,
  defaultCoachSwitches,
  parseCoachSwitches,
  type CoachSwitch,
  type CoachSwitches,
} from '../validation/coachSwitches';
import {
  LIFE_MIRROR_LINK_ID,
  defaultLifeMirrorLink,
  parseLifeMirrorLink,
  type LifeMirrorLink,
} from '../validation/lifeMirrorLink';
import {
  SCHEDULE_MOVE_ID,
  parseScheduleMove,
  scheduleMoved,
  type ScheduleDays,
  type ScheduleMove,
} from '../validation/scheduleMove';
import { nextScheduleMove, type WatchedSchedule } from '../../engine/planning/scheduleWatch';
import {
  EquipmentPresetSchema,
  PRESET_ID_PREFIX,
  isPresetId,
  parseEquipmentPreset,
  presetNameProblem,
  presetsFrom,
  sortPresets,
  type EquipmentPreset,
} from '../validation/equipmentPreset';
import { ALL_EQUIPMENT_IDS, normalizeEquipment } from '../../catalog/equipment/equipment';
import { readLifeMirrorDay } from '../cloud/lifeMirror';
import { lifeMirrorPrefill, type LifeMirrorPrefill } from '../../engine/readiness/lifeMirror';
import { explanationOnce } from '../../engine/workoutGenerator/fittingLog';
import { stillPlain } from '../../engine/workoutGenerator/physiqueStill';
import { normalizeName } from '../backup/legacyImport';
import {
  COACH_DECLINES_ID,
  COACH_SHOWN_ID,
  GOALS_TIME_SOURCE,
  UNFINISHED_SOURCE,
  acceptKey,
  declineKey,
  emptyShown,
  isNudge,
  recordShown,
  restLengthened,
  restOfferStands,
  restRunning,
  emptyDeclines,
  mergeDeclines,
  recordDecline,
  setAsideForWorkout,
  setAsideKey,
  type CoachAction,
  type CoachDeclines,
  type CoachShown,
  type CoachSignal,
} from '../../engine/coach/coachConductor';
import { coachingPolicy } from '../../engine/coach/experience';
import {
  COACH_FOCUS_ID,
  createFocus,
  focusSatisfiedBy,
  parseCoachFocus,
  type CoachFocus,
} from '../../engine/planning/focus';
import {
  LASTING_SWAPS_ID,
  lastingSwapsRecord,
  parseLastingSwaps,
  swapIsPast,
  sameSwaps,
  undoSwaps,
  withSwap,
  withoutSwap,
  type LastingSwap,
} from '../../engine/planning/lastingSwaps';
import { swapsToEnd, swapsToKeep } from '../../engine/planning/turnedAway';
import { RULES } from '../../engine/rules/ruleTable';
import { preferredIdsOf } from '../../engine/conflicts/context';
import { swapBackCovers } from '../../engine/workoutGenerator/loadedVersions';
import {
  DELOAD_WEEK_ID,
  deloadInWeek,
  inDeloadWindow,
  onDeviceDays,
  windowIsPast,
  type DeloadRecommendation,
  type DeloadWeek,
} from '../../engine/planning/deload';
import {
  COACH_ROUTES_ID,
  applyRouteStep,
  detectStalls,
  emptyRoutes,
  reconcileRoutes,
  shortOfSets,
  trialsOf,
  type CoachRoutes,
  routeStepTaken,
  withoutRouteStep,
  type RouteStepTaken,
} from '../../engine/strategy/plateau';
import { WorkoutRecordSchema } from '../validation/workoutRecord';
import {
  buildBackup,
  buildHistoryExport,
  buildSettingsExport,
  restoreBackup,
  summarizeBackup,
  type BackupAppInfo,
  type BackupSummary,
  type MetaRecord,
  type RestoreCounts,
  type WorkoutRecord,
} from '../backup/backup';
import {
  STORE_NAMES,
  openDatabase,
  type Database,
  type Identified,
  type StoreName,
} from '../storage/indexedDb';
import { localDayKey } from '../time/localDate';
import {
  LOCAL_SETTINGS_KEY,
  ONBOARDING_DRAFT_KEY,
  defaultStorage,
  readLocalSettings,
  removeKey,
  updateLocalSettings,
  type KeyValueStorage,
} from '../storage/localSettings';
import {
  deleteVerified,
  putVerified,
  structurallyEqual,
  type SaveReceipt,
} from '../storage/verifiedSave';
import {
  BackupSchema,
  type Backup,
  type HistoryExport,
  type SettingsExport,
} from '../validation/backup';
import { SESSION_KEY, SESSION_RECOVERY_KEY } from './session';
import {
  barcodeIdFor,
  parsePlaceBarcodes,
  PlaceBarcodeSchema,
  type PickedBarcode,
  type PlaceBarcode,
} from '../validation/placeBarcode';
import {
  CUSTOM_ID_PREFIX,
  CustomExerciseSchema,
  CustomInstructionSchema,
  CustomMediaSchema,
  customToCatalogExercise,
  type CustomExercise,
  type CustomInstruction,
  type CustomMedia,
} from '../validation/customExercise';
import {
  GYM_LOCATION_ID,
  HOME_LOCATION_ID,
  LocationProfileSchema,
  type LocationProfile,
} from '../validation/location';
import {
  UserProfileSchema,
  type ProgramStyle,
  type UserProfile,
  type Weekday,
  legacyStyleFor,
  normalizeProfile,
} from '../validation/profile';
import { resolveStyle } from '../../engine/planning/styleAdvice';
import type { LocalSettings } from '../validation/settings';
import {
  parseWorkoutRecords,
  type SessionRating,
  type WorkoutRecord as WorkoutHistoryRecord,
} from '../validation/workoutRecord';
import { parseSavedWorkouts, type SavedWorkout } from '../validation/savedWorkout';
import { detectPersonalRecords } from '../../engine/scoring/personalRecords';
import {
  CALIBRATION_LOG_LIMIT,
  IDLE_CALIBRATION,
  clearSession,
  computeBaseKey,
  createSession,
  doneKeys,
  elapsedSeconds,
  heldSeconds,
  readKeptSessions,
  readSessionOrKeep,
  writeSession,
  checkInDayOf,
  type CalibrationState,
  type CompletionSummary,
  type HoldState,
  type RestState,
  type SessionRecovery,
  type SetDraft,
  type WorkoutSession,
  undoAvailable,
} from './session';
import { buildCompletion, buildWorkoutRecord } from './workoutRecordBuilder';

/**
 * The single application state owner. Durable data goes through IndexedDB
 * with verified saves; small settings and the workout session go through
 * localStorage. React reads it with useSyncExternalStore (see AppStoreProvider).
 *
 * Every change to the generated workout runs through `recalibrate`, which
 * shows the calibration state, calls the pure Recalibration Engine, and either
 * commits the new workout with its change summary or keeps the previous one
 * and reports the error. The active workout (start, log, rest, pause, finish)
 * lives here too, so one set edit is one small state change.
 */

export type StoreStatus = 'loading' | 'ready' | 'error';

export interface AppState {
  status: StoreStatus;
  error: string | null;
  profile: UserProfile | null;
  locations: LocationProfile[];
  localSettings: LocalSettings;
  lastReceipt: SaveReceipt | null;
  workoutCount: number;
  /** Parsed workout history, oldest first; drives weekly volume and exposure. */
  history: WorkoutHistoryRecord[];
  /**
   * The log as the rules read it (Maintenance 27, item 43): the same records, with a logged reserve
   * the lifter's checked error covers read through it. For the engines only; screens that show
   * the log, its exports and its copies use `history`.
   */
  readHistory: WorkoutHistoryRecord[];
  /**
   * The reserve-check estimate the log is read through (`readHistory`), or none: today's sets are
   * read through it too (the second review of Maintenance 33).
   */
  readEstimate: ReserveEstimate | null;
  /** Today's workout session: the generated workout plus session-only state. */
  session: WorkoutSession | null;
  /** Today asked for the end-of-workout sheet; the workout screen opens it and clears this. */
  finishRequested: boolean;
  /** A stored workout could not be read back when the app opened and was kept aside; the notice says so. */
  sessionRecovery: SessionRecovery | null;
  /** Membership barcodes, one per place at most; device only, never synced or backed up. */
  barcodes: PlaceBarcode[];
  /** The place whose barcode popup is open, or null. */
  barcodeSheet: string | null;
  /** The place whose barcode is full screen, or null; opened from the popup. */
  barcodeFullScreen: string | null;
  /**
   * Barcodes brought back from the phone's second copy when the app opened, by id: the browser
   * had cleared the database they live in (Maintenance 25). Their popup says so.
   */
  restoredBarcodes: string[];
  /**
   * What the phone's second copy holds of each barcode, by id: its picture, its code alone, or
   * nothing usable (a big picture with no code read, short of room). Read back after each write.
   */
  barcodeCopies: Record<string, MirrorCopy>;
  /**
   * The phone's database was made since the cloud copy was last walked in full, with a token on
   * the device and no profile: its data is on its way back from the cloud copy, and setup waits
   * for it (the tenth review), unless the lifter chooses to set up anyway.
   */
  restoring: boolean;
  calibration: CalibrationState;
  customExercises: CustomExercise[];
  /** Per-exercise notes and cue memory. */
  customInstructions: CustomInstruction[];
  savedWorkouts: SavedWorkout[];
  customCounts: { exercises: number; instructions: number; media: number };
  /**
   * Bumped whenever a demonstration of the lifter's own is added, replaced or removed, or the
   * data is read again: a replacement keeps the count, and what shows it must still read it
   * again (the review of Maintenance 26, item 50).
   */
  customMediaRevision: number;
  /**
   * Exercises whose own demonstration this session removed, each at the revision its last removal
   * made: what shows one lets go what it read before, without a read of its own, which may fail, and
   * shows what it reads after (the eighth to tenth passes of item 50). A mark is never taken off, by
   * a pick or a read of the data: it lets go only what was read before it (the tenth pass: a sheet
   * kept shut showed the removed picture again once a pick or a read had cleared it).
   */
  customMediaGone: Readonly<Record<string, number>>;
  /** Coach routes for stalled lifts, kept in the meta store and backed up. */
  coachRoutes: CoachRoutes;
  /** Declined coach offers, kept in the meta store and backed up. */
  coachDeclines: CoachDeclines;
  /** The new coaching cards the lifter has seen (Maintenance 33): the card limits read it. */
  coachShown: CoachShown;
  /**
   * What "Longer would help" learned from its answers, and the honest goals-versus-time card put
   * away (Maintenance 34), kept in the meta store and copied to the cloud.
   */
  timeOffers: TimeOffers;
  /** The kinds of coaching the lifter turned off in Settings (Maintenance 34). */
  coachSwitches: CoachSwitches;
  /** Whether today's check-in reads Life Mirror's (item 48): off until the lifter turns it on. */
  lifeMirrorLink: LifeMirrorLink;
  /**
   * The last change of the schedule, for the schedule watch (Maintenance 36): when, and the
   * schedules before and after it; null before the first.
   */
  scheduleMove: ScheduleMove | null;
  /**
   * The lifter's own equipment presets (the owner, 2026-10-31), by name: templates a place's
   * equipment is filled from, beside the built-in Home and Full gym.
   */
  equipmentPresets: EquipmentPreset[];
  /** A planned deload week, kept in the meta store and backed up; null when none. */
  deloadWeek: DeloadWeek | null;
  /** Maxes the lifter entered by hand, kept in the meta store and backed up. */
  strengthMaxes: StrengthMaxes;
  /** A coach focus for the next session, kept in the meta store and backed up; null when none. */
  coachFocus: CoachFocus | null;
  /** Exercises the lifter swapped in and chose to keep for a few weeks (Maintenance 22). */
  lastingSwaps: LastingSwap[];
  /** When the lifter reset each thing the app learned (Maintenance 27, item 47). */
  learnedResets: LearnedResets;
  /** The optional cloud copy: on only while a token is on this device. */
  cloud: CloudStatus;
}

/** Why a sync waits while the device is offline: a wait, not a failure (Maintenance 25). */
export const CLOUD_OFFLINE = 'Offline; it will sync when the device is back online.';

export interface CloudStatus {
  url: string;
  configured: boolean;
  syncing: boolean;
  /** Local changes the cloud copy has not received yet. */
  pending: number;
  lastSyncAt: string | null;
  lastError: string | null;
  /**
   * Why the last setup link opened was not used (Maintenance 25). Its own field: no sync or
   * reload of the saved state says anything about the link, so none overwrites it. A token saved
   * or removed clears it.
   */
  linkError: string | null;
  deviceId: string | null;
  /**
   * The latest thing that happened to the token when it was a loss: a copy
   * written again from the other, or both copies gone. Null while all is well.
   */
  notice: TokenEvent | null;
}

/** Thrown when a database already holds another person's history; the card asks before it goes ahead. */
export class CloudOccupiedError extends Error {
  readonly rows: number;
  readonly devices: number;

  constructor(rows: number, devices: number) {
    super(
      `That database already holds ${rows} ${rows === 1 ? 'record' : 'records'} from ${devices === 1 ? 'another device' : `${devices} other devices`}. Using it would merge two people's histories.`,
    );
    this.name = 'CloudOccupiedError';
    this.rows = rows;
    this.devices = devices;
  }
}

const CLOUD_OFF: CloudStatus = {
  url: DEFAULT_CLOUD_URL,
  configured: false,
  syncing: false,
  pending: 0,
  lastSyncAt: null,
  lastError: null,
  linkError: null,
  deviceId: null,
  notice: null,
};

function sameNotice(a: TokenEvent | null, b: TokenEvent | null): boolean {
  return a === b || (a !== null && b !== null && a.at === b.at && a.kind === b.kind);
}

/** Pushes wait this long after the last write so a burst of saves goes as one batch. */
const DRAIN_DELAY_MS = 1500;

function parseDeloadWeek(raw: unknown, now: string): DeloadWeek | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<DeloadWeek>;
  if (typeof candidate.startsAt !== 'string' || typeof candidate.endsAt !== 'string') return null;
  // A window kept from before Maintenance 28 ran on UTC days: it runs on the device's (item 1).
  const days = onDeviceDays({ startsAt: candidate.startsAt, endsAt: candidate.endsAt });
  const week: DeloadWeek = {
    id: DELOAD_WEEK_ID,
    startsAt: days.startsAt,
    endsAt: days.endsAt,
    plannedAt: typeof candidate.plannedAt === 'string' ? candidate.plannedAt : now,
    reasons: Array.isArray(candidate.reasons)
      ? candidate.reasons.filter((r): r is string => typeof r === 'string')
      : [],
  };
  return windowIsPast(week, now) ? null : week;
}

/** The new cards seen as stored (Maintenance 33): an entry without a time is dropped, never the rest. */
function parseCoachShown(raw: unknown): CoachShown {
  const shown = raw && typeof raw === 'object' ? (raw as { shown?: unknown }).shown : undefined;
  if (!shown || typeof shown !== 'object' || Array.isArray(shown)) return emptyShown();
  const kept: CoachShown['shown'] = {};
  for (const [key, at] of Object.entries(shown as Record<string, unknown>)) {
    if (typeof at === 'string' && Number.isFinite(Date.parse(at))) kept[key] = at;
  }
  return { id: COACH_SHOWN_ID, shown: kept };
}

/** Two records of new cards seen as one: every card either holds, the earlier time where both do. */
function mergeShown(saved: CoachShown, shown: CoachShown): CoachShown {
  const merged = { ...saved.shown };
  for (const [key, at] of Object.entries(shown.shown)) {
    const other = merged[key];
    merged[key] = other !== undefined && Date.parse(other) <= Date.parse(at) ? other : at;
  }
  return { id: COACH_SHOWN_ID, shown: merged };
}

/**
 * The declined offers as stored: an entry that does not read (no count, no time) is dropped, never
 * the rest (the re-check of item 47: one such entry broke the page that lists them).
 */
function parseCoachDeclines(raw: unknown): CoachDeclines {
  if (raw && typeof raw === 'object') {
    const declines = (raw as { declines?: unknown }).declines;
    if (declines && typeof declines === 'object' && !Array.isArray(declines)) {
      const kept: CoachDeclines['declines'] = {};
      for (const [key, entry] of Object.entries(declines as Record<string, unknown>)) {
        if (!entry || typeof entry !== 'object') continue;
        const { count, lastAt } = entry as { count?: unknown; lastAt?: unknown };
        if (typeof count !== 'number' || !Number.isFinite(count) || count < 1) continue;
        if (typeof lastAt !== 'string' || !Number.isFinite(Date.parse(lastAt))) continue;
        kept[key] = entry as CoachDeclines['declines'][string];
      }
      return { id: COACH_DECLINES_ID, declines: kept };
    }
  }
  return emptyDeclines();
}

/** The routes with one lift's route as it was in `before`: a step taken back, and nothing else. */
function withRouteOf(routes: CoachRoutes, before: CoachRoutes, exerciseId: string): CoachRoutes {
  const was = before.routes[exerciseId];
  if (routes.routes[exerciseId] === was) return routes;
  const others = Object.entries(routes.routes).filter(([id]) => id !== exerciseId);
  return {
    ...routes,
    routes: Object.fromEntries(was ? [...others, [exerciseId, was]] : others),
  };
}

function parseCoachRoutes(raw: unknown): CoachRoutes {
  if (raw && typeof raw === 'object') {
    const routes = (raw as { routes?: unknown }).routes;
    if (routes && typeof routes === 'object') {
      return { id: COACH_ROUTES_ID, routes: routes as CoachRoutes['routes'] };
    }
  }
  return emptyRoutes();
}

export type SnapshotReason = 'workout' | 'pre-import' | 'manual' | 'legacy-import';

/** Automatic local backups kept on this device; the newest SNAPSHOTS_KEPT survive. */
export const SNAPSHOTS_KEPT = 3;

export interface BackupSnapshot extends Identified {
  createdAt: string;
  reason: SnapshotReason;
  seq: number;
  backup: Backup;
}

export interface BackupSnapshotSummary {
  id: string;
  createdAt: string;
  reason: SnapshotReason;
  seq: number;
  summary: BackupSummary;
}

export interface StorageDiagnostic {
  usageBytes: number | null;
  quotaBytes: number | null;
  persisted: boolean | null;
  counts: Record<StoreName, number>;
  localKeys: { key: string; present: boolean }[];
  /** What happened to the cloud token on this device, oldest first. Never the token. */
  tokenLog: TokenEvent[];
}

export type SaveCheckResult =
  | { ok: true; ms: number; bytes: number; checkedAt: string }
  | { ok: false; error: string; checkedAt: string };

export interface CleanupResult {
  removed: string[];
  kept: string[];
}

export const DIAGNOSTIC_PROBE_ID = 'diagnostic-probe';

/** A receipt for one legacy import, kept in `meta` so the import can be undone exactly. */
export interface LegacyImportReceipt extends Identified {
  kind: 'legacy-import';
  importedAt: string;
  recordIds: string[];
  snapshotId: string;
  fileName: string;
}

export interface AppStoreOptions {
  openDb?: () => Promise<Database>;
  storage?: KeyValueStorage;
  now?: () => string;
  /** The cloud client for a token; tests inject the fake, the app uses the libsql driver. */
  cloudClient?: (token: string) => Promise<CloudClient>;
  /** Whether the device is online; tests flip it to prove the outbox waits. */
  isOnline?: () => boolean;
  /** The recalibration engine; tests inject a failing one to prove rollback. */
  recalibrate?: typeof runRecalibration;
  /** Minimum time the calibration overlay stays up so a fast rebuild still reads as a change. */
  minOverlayMs?: number;
  /**
   * A smaller copy of a barcode picture too big for the phone's second copy; the app draws one on
   * a canvas, tests pass a stand-in. Without it a big picture's second copy keeps its code only.
   */
  shrinkPicture?: (picture: MirrorPicture) => Promise<MirrorPicture | null>;
}

export interface SetValues {
  weight: number | null;
  reps: number;
  rir: number | null;
  /**
   * Today's reserve check (Maintenance 27, item 43): the reps in all, and whether it stalled before
   * the usual stop or was stopped for pain or form. Kept only on the set the check is on.
   */
  reserveCheck?: Pick<ReserveCheckLog, 'total' | 'failedEarly' | 'stopped'>;
}

export interface NewCustomExercise {
  name: string;
  primaryMuscles: MuscleId[];
  secondaryMuscles?: MuscleId[];
  movementPattern: MovementPatternId;
  equipment: string[][];
  /** How it loads; left out, the equipment decides. */
  load?: CustomExercise['load'];
  notes?: string;
}

export interface NewCustomMedia {
  kind: 'image' | 'video';
  mimeType: string;
  sizeBytes: number;
  dataUrl: string;
}

type Listener = () => void;

const DEFAULT_MIN_OVERLAY_MS = 450;
const LONG_INTERRUPTION_SECONDS = 20 * 60;
const TECHNIQUES = ['supersets', 'dropSets', 'circuits'] as const;
/** The Web Lock barcode changes take, shared by this app's windows (never by another app's). */
const BARCODE_LOCK = 'workout-conductor-v4-barcodes';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * The day's own choices as every later plan the same day reads them (Maintenance 31): its offer, the
 * full session taken, the plans the lifter emptied and the lifts swapped away. A saved workout
 * loaded keeps the first three aside (`dayChoices`, the twenty-third review of round M), read with
 * what the lifter chose on the loaded plan: the full session taken from it, a plan of it emptied.
 */
function dayChoicesOf(constraints: WorkoutSession['constraints']): {
  catchUp: CatchUpSpec | null;
  fullSession: boolean;
  emptied: EmptiedPlan[];
  swappedAway: string[];
} {
  const kept = constraints.dayChoices;
  const own = constraints.emptied ?? [];
  return {
    catchUp: (kept ? kept.catchUp : constraints.catchUp) ?? null,
    fullSession: constraints.fullSession === true || kept?.fullSession === true,
    emptied: marksOfDay(kept?.emptied ?? [], own),
    swappedAway: [...(constraints.swappedAway ?? [])],
  };
}

function sortLocations(locations: LocationProfile[]): LocationProfile[] {
  const order = { home: 0, gym: 1, travel: 2, custom: 3 } as const;
  return [...locations].sort(
    (a, b) => order[a.kind] - order[b.kind] || a.createdAt.localeCompare(b.createdAt),
  );
}

function sameEquipment(a: readonly string[], b: readonly string[]): boolean {
  return [...a].sort().join('|') === [...b].sort().join('|');
}

/**
 * Once the newer style field is in use, `trainingStyle` follows it: always the
 * nearest style a copy of the app from before the newer ones can read and train by.
 */
export function alignLegacyStyle(profile: UserProfile): UserProfile {
  if (profile.programStyle === undefined) return profile;
  const trainingStyle = legacyStyleFor(resolveStyle(profile));
  return trainingStyle === profile.trainingStyle ? profile : { ...profile, trainingStyle };
}

/** What a profile's Physique Goal asks, to tell whether a save moved it. */
const physiqueAsked = (profile: UserProfile) => emphasisKey(physiqueEmphasis(profile));

/**
 * Which recalibration a profile save calls for; notes and units never trigger one. A save that
 * changes the Physique Goal's emphasis says so whatever else it changes (`physique`), so the week's
 * need is read again with it (docs/research/physique-goal.md).
 */
export function profileTrigger(
  previous: UserProfile,
  next: UserProfile,
): ProfileSaveTrigger | null {
  const trigger = plainTrigger(previous, next);
  return trigger && physiqueAsked(previous) !== physiqueAsked(next)
    ? { ...trigger, physique: true }
    : trigger;
}

/** The recalibrations a profile save can call for. */
type ProfileSaveTrigger = Extract<
  RecalibrationTrigger,
  { type: 'location' | 'technique' | 'profile' }
>;

function plainTrigger(previous: UserProfile, next: UserProfile): ProfileSaveTrigger | null {
  if (previous.currentLocationId !== next.currentLocationId) return { type: 'location' };
  const techniques = TECHNIQUES.filter((key) => previous.techniques[key] !== next.techniques[key]);
  if (techniques.length === 1)
    return { type: 'technique', technique: techniques[0] as (typeof TECHNIQUES)[number] };
  if (techniques.length > 1) return { type: 'profile' };
  // Losing fat counts through the style it resolves to: under a style picked by hand it changes
  // nothing the plan is built from, so it must not rebuild a session that is under way.
  const relevant = (profile: UserProfile) =>
    JSON.stringify([
      { ...profile.goals, bodyweight: undefined },
      resolveStyle(profile),
      profile.experience,
      profile.schedule,
      profile.exercisePreferences,
      { ...profile.limitations, notes: '' },
      profile.trainingStyle,
      profile.programStyle ?? null,
      profile.restStyle,
      profile.bodyweight ?? null,
      profile.age ?? null,
      profile.sex ?? null,
      // The lift to push (Maintenance 27, item 44): its lift, target and date are in the plan.
      profile.pushLift ?? null,
      // Reserve checks (item 43): the switch decides how the plan reads logged reserve.
      profile.reserveCheck ?? null,
      // The Physique Goal, as the emphasis it comes to: muscles picked for Custom while another
      // goal is chosen change nothing the plan is built from.
      MUSCLE_IDS.map((muscle) => physiqueEmphasis(profile)[muscle] ?? 0),
    ]);
  return relevant(previous) !== relevant(next) ? { type: 'profile' } : null;
}

/** "Incline Dumbbell Press · set 2 of 3 · 6-10 reps @ RIR 1". */
export function describePosition(workout: GeneratedWorkout, position: SetPosition): string {
  const name = requireExercise(position.exerciseId).name;
  const entry = allEntries(workout.blocks).find((candidate) => candidate.id === position.entryId);
  const count = entry ? entry.sets.filter((set) => set.kind === position.kind).length : 0;
  const [low, high] = position.set.targetReps;
  if (position.kind === 'warmup') return `${name} · warm-up set ${position.ordinal} of ${count}`;
  if (position.kind === 'drop') return `${name} · drop set: strip about 20% and go`;
  if (holdById(position.exerciseId)) {
    return `${name} · set ${position.ordinal} of ${count} · hold ${low} s`;
  }
  return `${name} · set ${position.ordinal} of ${count} · ${low}-${high} reps @ RIR ${position.set.targetRir}`;
}

function slugify(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

/**
 * A rest running when the workout is rebuilt names what comes next in the rebuilt workout: the
 * set it named may have moved, or gone with the place it needed.
 */
function restPointingAt(
  rest: WorkoutSession['rest'],
  workout: GeneratedWorkout,
  next: SetPosition | null,
): WorkoutSession['rest'] {
  if (!rest || !next) return rest;
  return { ...rest, nextLabel: `Next: ${describePosition(workout, next)}` };
}

/**
 * A hold survives a rebuild only while its set is still a hold in the rebuilt workout and still the
 * set in front of the lifter: a countdown the screen no longer shows must not keep ticking.
 */
function holdStillFits(
  hold: WorkoutSession['hold'],
  workout: GeneratedWorkout,
  next: SetPosition | null,
): WorkoutSession['hold'] {
  if (!hold) return hold;
  const entry = allEntries(workout.blocks).find((candidate) => candidate.id === hold.entryId);
  const fits =
    entry !== undefined &&
    isHold(getExercise(entry.exerciseId)) &&
    next?.entryId === hold.entryId &&
    next.setIndex === hold.setIndex;
  return fits ? hold : null;
}

/**
 * The plan an Undo puts back, with the drop's load each lift recorded as its top set was logged
 * since (`backOffAt`): a log is no change to take back (the twelfth review of round N: the plan put
 * back was from before the top set, and the finish worked the load out again from the weights left).
 */
function withBackOffAtKept(
  restored: GeneratedWorkout,
  current: GeneratedWorkout,
): GeneratedWorkout {
  const recorded = new Map(
    allEntries(current.blocks)
      .filter((entry) => entry.backOffAt !== undefined)
      .map((entry) => [entry.id, entry]),
  );
  if (recorded.size === 0) return restored;
  return {
    ...restored,
    blocks: restored.blocks.map((block) => ({
      ...block,
      entries: block.entries.map((entry) => {
        const now = recorded.get(entry.id);
        return now?.backOffAt !== undefined &&
          now.exerciseId === entry.exerciseId &&
          entry.backOffDrop !== undefined
          ? { ...entry, backOffAt: now.backOffAt }
          : entry;
      }),
    })),
  };
}

/** Whether two reserve-check estimates read the log alike (both none, or the same correction). */
function sameEstimate(a: ReserveEstimate | null, b: ReserveEstimate | null): boolean {
  if (a === null || b === null) return a === b;
  return JSON.stringify(a) === JSON.stringify(b);
}

/** A timer frozen by a pause, running again from now with what it had left. */
function rearmed<T extends { endsAt: string; pausedRemaining: number | null }>(
  timer: T | null,
  nowMs: number,
): T | null {
  if (!timer || timer.pausedRemaining === null) return timer;
  return {
    ...timer,
    pausedRemaining: null,
    endsAt: new Date(nowMs + timer.pausedRemaining * 1000).toISOString(),
  };
}

/**
 * The engine's lines a max's preview repeats (Maintenance 25): what the weights here, a plate
 * missing, a deload week, the work before the lift today or the max itself did to the target.
 */
function previewLine(line: string): boolean {
  return (
    line.startsWith('Held at the heaviest weight here') ||
    / here make [\d.]+, not [\d.]+ /.test(line) ||
    /^No .+ today: /.test(line) ||
    line.startsWith('The next weight here after ') ||
    line.startsWith('Deload week: ') ||
    line.startsWith('Before this today: ') ||
    line.startsWith('Your max of ')
  );
}

/** What saving a max would do to a lift today: the max sheet's preview (Maintenance 25). */
export interface MaxPreview {
  /** The estimated max the input gives, in the lifter's units. */
  e1rm: number;
  outcome: MaxOutcome;
  /** The lift's first working set after the save's rebuild. */
  target: { weight: number | null; reps: [number, number]; rir: number } | null;
  /** The engine's lines for what the place or the max did to that target. */
  lines: string[];
  /** The target is the one the plan has now: weight, reps and reserve all stay. */
  stays: boolean;
  /** With the outcome 'held': what held the target (Maintenance 25). */
  heldBy?: MaxHeldBy;
}

/** A rest made longer (or shorter) by some seconds, running or paused. */
function restLongerBy(rest: RestState, deltaSeconds: number): RestState {
  const seconds = Math.max(0, rest.seconds + deltaSeconds);
  return rest.pausedRemaining !== null
    ? { ...rest, seconds, pausedRemaining: Math.max(0, rest.pausedRemaining + deltaSeconds) }
    : {
        ...rest,
        seconds,
        endsAt: new Date(Date.parse(rest.endsAt) + deltaSeconds * 1000).toISOString(),
      };
}

/** What one sync is asked to do: pull too, ignore the retry delay, walk from the beginning. */
type SyncRequest = { pull: boolean; force?: boolean; full?: boolean };

/** The profile and places setup starts from, as read from disk. */
type SetupState = { profile: UserProfile | null; places: LocationProfile[] };

export class AppStore {
  private state: AppState;
  private readonly listeners = new Set<Listener>();
  private readonly openDb: () => Promise<Database>;
  private readonly storage: KeyValueStorage;
  private readonly now: () => string;
  /** Background work (automatic snapshots) that tests and diagnostics can wait for. */
  private pendingWork: Promise<void> = Promise.resolve();
  private swapsQueue: Promise<unknown> = Promise.resolve();
  /** Counts the kept-swap changes shown, so a reload that read the list before one keeps it. */
  private swapsVersion = 0;
  /**
   * Changes to the learned values' resets and to the declined offers made here (Maintenance 27,
   * item 47, and its review): a reload that read before one keeps it, as for the kept swaps.
   */
  private resetsVersion = 0;
  private declinesVersion = 0;
  private shownVersion = 0;
  private timeOffersVersion = 0;
  private switchesVersion = 0;
  private lifeMirrorVersion = 0;
  private scheduleMoveVersion = 0;
  private presetsVersion = 0;
  private resetsQueue: Promise<unknown> = Promise.resolve();
  private declinesQueue: Promise<unknown> = Promise.resolve();
  private shownQueue: Promise<unknown> = Promise.resolve();
  private timeOffersQueue: Promise<unknown> = Promise.resolve();
  private switchesQueue: Promise<unknown> = Promise.resolve();
  private lifeMirrorQueue: Promise<unknown> = Promise.resolve();
  private scheduleMoveQueue: Promise<unknown> = Promise.resolve();
  private presetsQueue: Promise<unknown> = Promise.resolve();
  /** "Longer would help" worked out for the inputs it read (`longerOfferFor`): kept while they hold. */
  private longerKept: { refs: readonly unknown[]; offer: LongerOffer | null } | null = null;
  /**
   * Bumped by every write of the lifter's own demonstrations: a read of the data begun before one
   * keeps the count it made (Maintenance 26, the re-check of item 50: a hydrate across a pick put
   * the count back to none, and the demonstration went unshown).
   */
  private mediaVersion = 0;
  /**
   * The lifter's own media is written one change at a time, each counting what the database holds
   * once it is written (Maintenance 26, the fourth pass of item 50: a removal and a pick at once,
   * or a read of the data between a count and its write, left the count off and hid a picture).
   */
  private mediaWrites: Promise<unknown> = Promise.resolve();
  /**
   * Counts the barcode changes shown, so a reload that read the barcodes before a save, a switch
   * or a removal keeps what that change showed (Maintenance 25).
   */
  private barcodesVersion = 0;
  /** Barcode changes and the second copy's upkeep, one at a time (see withBarcodeLock). */
  private barcodeQueue: Promise<unknown> = Promise.resolve();
  private readonly shrinkPicture:
    ((picture: MirrorPicture) => Promise<MirrorPicture | null>) | null;
  /** Asked once per open for this origin's storage to be kept. */
  private persistenceAsked = false;
  /** Set up anyway, chosen on the screen that waits for the cloud copy: it waits no more. */
  private restoreSkipped = false;
  /**
   * When the first walk of the cloud copy had ended as this screen last read the disk (null: not
   * yet). A sync that finds a later one reloads, whoever walked: another window, or an attempt
   * cut short (the tenth review's fifth re-check).
   */
  private walkShown: string | null = null;
  private readonly engine: typeof runRecalibration;
  private readonly minOverlayMs: number;
  private dbPromise: Promise<Database> | null = null;
  private calibrationQueue: Promise<unknown> = Promise.resolve();
  private readonly makeCloudClient: (token: string, url: string) => Promise<CloudClient>;
  private readonly isOnline: () => boolean;
  private cloudClient: { token: string; url: string; client: CloudClient } | null = null;
  /**
   * Bumped whenever the token is saved or removed. A sync that started before the change must
   * not write its result over it: a removal that raced an attempt in flight used to be flipped
   * back to "on" when the attempt finished.
   */
  private cloudEpoch = 0;
  private syncRun: Promise<SyncOutcome | null> = Promise.resolve(null);
  /** A sync waiting behind the one under way, not yet started: a later request joins it. */
  private queuedSync: { options: SyncRequest; run: Promise<SyncOutcome | null> } | null = null;
  /**
   * The place writes, one at a time: each reads the place as the write before it left it, so a
   * place's weights saved from one row and its other details from another never undo each other
   * (Maintenance 30).
   */
  private placeWrites: Promise<unknown> = Promise.resolve();
  private cloudTimer: number | null = null;
  private drainTimer: number | null = null;
  private onlineHandler: (() => void) | null = null;

  constructor(options: AppStoreOptions = {}) {
    this.openDb = options.openDb ?? (() => openDatabase());
    this.storage = options.storage ?? defaultStorage();
    this.now = options.now ?? (() => new Date().toISOString());
    this.engine = options.recalibrate ?? runRecalibration;
    this.minOverlayMs = options.minOverlayMs ?? DEFAULT_MIN_OVERLAY_MS;
    this.makeCloudClient = options.cloudClient ?? createLibsqlCloudClient;
    this.shrinkPicture = options.shrinkPicture ?? null;
    this.isOnline =
      options.isOnline ?? (() => typeof navigator === 'undefined' || navigator.onLine !== false);
    this.state = {
      status: 'loading',
      error: null,
      profile: null,
      locations: [],
      localSettings: readLocalSettings(this.storage),
      lastReceipt: null,
      workoutCount: 0,
      history: [],
      readHistory: [],
      readEstimate: null,
      savedWorkouts: [],
      session: null,
      finishRequested: false,
      sessionRecovery: null,
      barcodes: [],
      barcodeSheet: null,
      barcodeFullScreen: null,
      restoredBarcodes: [],
      barcodeCopies: {},
      restoring: false,
      calibration: IDLE_CALIBRATION,
      customExercises: [],
      customInstructions: [],
      customCounts: { exercises: 0, instructions: 0, media: 0 },
      customMediaRevision: 0,
      customMediaGone: {},
      coachRoutes: emptyRoutes(),
      coachDeclines: emptyDeclines(),
      coachShown: emptyShown(),
      timeOffers: emptyTimeOffers(),
      coachSwitches: defaultCoachSwitches(),
      lifeMirrorLink: defaultLifeMirrorLink(),
      scheduleMove: null,
      equipmentPresets: [],
      deloadWeek: null,
      strengthMaxes: emptyMaxes(),
      coachFocus: null,
      lastingSwaps: [],
      learnedResets: emptyResets(),
      cloud: CLOUD_OFF,
    };
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): AppState => this.state;

  private setState(patch: Partial<AppState>): void {
    const next = { ...this.state, ...patch };
    // The log the rules read follows the log and the profile (Maintenance 27, item 43), what the
    // lifter reset, and the coach's steps being tried.
    if (
      'history' in patch ||
      'profile' in patch ||
      'learnedResets' in patch ||
      'coachRoutes' in patch
    ) {
      next.readHistory = this.readHistoryOf(next);
      next.readEstimate = this.reserveReadOf(next);
    }
    this.state = next;
    for (const listener of this.listeners) listener();
  }

  /**
   * The reserve-check estimate the rules read logged reserve through, or none (Maintenance 27,
   * item 43): only with the lifter's yes, under a style that takes sets to failure, and once enough
   * readings make it usable.
   */
  private reserveReadOf(
    state: Pick<AppState, 'history' | 'profile' | 'learnedResets'>,
  ): ReserveEstimate | null {
    if (!state.profile) return null;
    const status = reserveCheckStatus({
      history: state.history,
      profile: state.profile,
      now: this.now(),
      // Reset (item 47): learning starts again from the checks after it.
      resetAt: state.learnedResets.reserve ?? null,
    });
    return status.on && status.estimate.usable ? status.estimate : null;
  }

  private lastRead: {
    base: readonly WorkoutHistoryRecord[];
    resets: LearnedResets;
    routes: CoachRoutes;
    experience: UserProfile['experience'];
    day: string;
    read: readonly WorkoutHistoryRecord[];
  } | null = null;

  private readHistoryOf(
    state: Pick<AppState, 'history' | 'profile' | 'learnedResets' | 'coachRoutes'>,
  ): WorkoutHistoryRecord[] {
    // The lifter's own changes from before their reset say nothing more, and a coach's step being
    // tried stays on its lift (docs/research/adaptive-learning.md).
    const base = withReadReserve(state.history, this.reserveReadOf(state));
    const resets = state.learnedResets;
    const routes = state.coachRoutes;
    const experience = state.profile?.experience ?? 'intermediate';
    // A step being tried ends in a long break, so the day counts too.
    const now = this.now();
    const day = localDayKey(now);
    const last = this.lastRead;
    // The same log read the same way is the same list, so nothing that reads it starts again.
    if (
      last?.base !== base ||
      last.resets !== resets ||
      last.routes !== routes ||
      last.experience !== experience ||
      last.day !== day
    ) {
      const own = withoutOwnBefore(base, resets.changes ?? null, resets.wantedBack);
      const read = withTrials(own, trialsOf(routes, own, coachingPolicy(experience), now));
      this.lastRead = { base, resets, routes, experience, day, read };
    }
    return this.lastRead?.read as WorkoutHistoryRecord[];
  }

  /** The set today's reserve check is on, if any (Maintenance 27, item 43). */
  reserveCheckSetFor(session: WorkoutSession | null = this.state.session): ReserveCheckSet | null {
    const profile = this.state.profile;
    if (!session || !profile || session.status === 'completed') return null;
    // A check logged today stays the day's one check: a set added after it is no second set to
    // failure (the review of item 43).
    const taken = session.completed.sets.find(
      (set) => set.reserveCheck !== undefined && !set.skipped,
    );
    if (taken) {
      return { entryId: taken.entryId, setIndex: taken.setIndex, exerciseId: taken.exerciseId };
    }
    const now = this.now();
    const resets = this.state.learnedResets;
    const status = reserveCheckStatus({
      history: this.state.history,
      profile,
      now,
      resetAt: resets.reserve ?? null,
    });
    return reserveCheckSet({
      blocks: session.workout.blocks,
      history: this.state.history,
      status,
      now,
      day: {
        deload: session.constraints.deload !== null,
        lowCheckIn: lowCheckIn(session.constraints.readiness, this.state.history, now),
        hardStart: session.constraints.badStart === true,
        offPlan: offPlanSpec(session.constraints, session.workout) !== null,
      },
      // A check where it would pair with a recent one for the lift's own curve (item 41): its
      // last working set's top reps plus reserve, about where a set to failure ends.
      pairs: (exerciseId, entry) => {
        const working = entry.sets.filter((set) => set.kind === 'working');
        const last = working[working.length - 1];
        return last
          ? wouldPair(
              this.state.history,
              exerciseId,
              last.targetReps[1] + last.targetRir,
              last.targetWeight,
              now,
              resets.curves ?? null,
            )
          : false;
      },
    });
  }

  getDatabase(): Promise<Database> {
    this.dbPromise ??= this.openDb().then((db) => {
      // Every local write to a synced store lands in the outbox; the push follows shortly.
      db.watchOutbox(() => this.scheduleDrain());
      return db;
    });
    return this.dbPromise;
  }

  private nowMs(): number {
    return Date.parse(this.now());
  }

  async hydrate(): Promise<void> {
    const swapsSeen = this.swapsVersion;
    const resetsSeen = this.resetsVersion;
    const declinesSeen = this.declinesVersion;
    const shownSeen = this.shownVersion;
    const timeOffersSeen = this.timeOffersVersion;
    const switchesSeen = this.switchesVersion;
    const lifeMirrorSeen = this.lifeMirrorVersion;
    const scheduleMoveSeen = this.scheduleMoveVersion;
    const presetsSeen = this.presetsVersion;
    const mediaSeen = this.mediaVersion;
    const barcodesSeen = this.barcodesVersion;
    try {
      const db = await this.getDatabase();
      // The walk this screen will show, read before the records it shows: a walk ending while
      // they are read then counts as not shown, and the next sync reloads (the sixth re-check).
      const shownBirth = await readDatabaseBirth(db).catch(() => ({ at: null, walkedAt: null }));
      const [
        profiles,
        locations,
        workouts,
        customExercises,
        customInstructions,
        customMedia,
        savedRaw,
        routesRaw,
        declinesRaw,
        deloadRaw,
        maxesRaw,
        focusRaw,
        swapsRaw,
        resetsRaw,
        deviceRaw,
        shownRaw,
        timeOffersRaw,
        switchesRaw,
        lifeMirrorRaw,
        scheduleMoveRaw,
        metaRecords,
      ] = await Promise.all([
        db.getAll<Identified>('profile'),
        db.getAll<Identified>('locations'),
        db.getAll<Identified>('workouts'),
        db.getAll<Identified>('customExercises'),
        db.getAll<Identified>('customInstructions'),
        db.count('customMedia'),
        db.getAll<Identified>('savedWorkouts'),
        db.get<Identified>('meta', COACH_ROUTES_ID),
        db.get<Identified>('meta', COACH_DECLINES_ID),
        db.get<Identified>('meta', DELOAD_WEEK_ID),
        db.get<Identified>('meta', STRENGTH_MAXES_ID),
        db.get<Identified>('meta', COACH_FOCUS_ID),
        db.get<Identified>('meta', LASTING_SWAPS_ID),
        db.get<Identified>('meta', LEARNED_RESETS_ID),
        db.getAll<Identified>('device'),
        db.get<Identified>('meta', COACH_SHOWN_ID),
        db.get<Identified>('meta', TIME_OFFERS_ID),
        db.get<Identified>('meta', COACH_SWITCHES_ID),
        db.get<Identified>('meta', LIFE_MIRROR_LINK_ID),
        db.get<Identified>('meta', SCHEDULE_MOVE_ID),
        // Guarded: a meta record that does not read (a value too large to read back) leaves the
        // presets as they were, never the app unopened (the review of the presets).
        db.getAll<Identified>('meta').catch(() => null),
      ]);
      // The lifter's own presets, each its own record; one that does not read is left out, and
      // never written over.
      const presetsRaw = metaRecords?.filter((record) => isPresetId(record.id)) ?? null;
      const deviceId = ensureDeviceId(this.storage);
      // Finds the token in either of its copies and heals the other. A copy that
      // could not be healed must not stop the app from opening.
      const resolved = await resolveToken(db, this.storage, this.now()).catch(() => null);
      // A database that lost the token may have lost more: the next sync walks everything. A
      // write that fails here (a full disk is when browsers clear storage) never stops the app.
      if (resolved?.recover) await restartPull(db).catch(() => undefined);
      // When this database was made, once: a cleared phone's own rows come back over what was
      // made since (Maintenance 25).
      const empty =
        profiles.length +
          locations.length +
          workouts.length +
          customExercises.length +
          customInstructions.length +
          savedRaw.length +
          (presetsRaw?.length ?? 1) ===
          0 &&
        [
          routesRaw,
          declinesRaw,
          deloadRaw,
          maxesRaw,
          focusRaw,
          swapsRaw,
          resetsRaw,
          shownRaw,
          timeOffersRaw,
          switchesRaw,
          lifeMirrorRaw,
          scheduleMoveRaw,
        ].every((record) => record === undefined);
      await noteDatabaseBirth(db, this.now(), empty).catch(() => null);
      // A barcode the database lost comes back from the phone's second copy.
      const barcodes = await this.reconcileBarcodes(db, parsePlaceBarcodes(deviceRaw));
      const [cloudUrl, cloudState, pending, birth] = await Promise.all([
        resolveCloudUrl(db, this.storage, this.now()),
        readCloudState(db),
        pendingCount(db),
        readDatabaseBirth(db).catch(() => ({ at: null, walkedAt: null })),
      ]);
      const parsedProfile = profiles[0] ? UserProfileSchema.safeParse(profiles[0]) : null;
      const validLocations = locations
        .map((location) => LocationProfileSchema.safeParse(location))
        .filter((result) => result.success)
        .map((result) => result.data);
      const validCustom = customExercises
        .map((record) => CustomExerciseSchema.safeParse(record))
        .filter((result) => result.success)
        .map((result) => result.data);
      const validInstructions = customInstructions
        .map((record) => CustomInstructionSchema.safeParse(record))
        .filter((result) => result.success)
        .map((result) => result.data);
      registerCustomExercises(validCustom.map(customToCatalogExercise));

      // The walk this screen shows from now on, set in the same step as the state.
      this.walkShown = shownBirth.walkedAt ?? null;
      this.setState({
        status: 'ready',
        error:
          parsedProfile && !parsedProfile.success
            ? 'The stored profile could not be read. Finish setup again to replace it.'
            : null,
        profile: parsedProfile?.success ? normalizeProfile(parsedProfile.data) : null,
        locations: sortLocations(validLocations),
        localSettings: readLocalSettings(this.storage),
        workoutCount: workouts.length,
        history: parseWorkoutRecords(workouts),
        // No await inside this literal: the settings read above must not go stale.
        savedWorkouts: parseSavedWorkouts(savedRaw),
        customExercises: validCustom,
        customInstructions: validInstructions,
        customCounts: {
          exercises: validCustom.length,
          instructions: validInstructions.length,
          media: this.mediaVersion === mediaSeen ? customMedia : this.state.customCounts.media,
        },
        customMediaRevision: this.state.customMediaRevision + 1,
        coachRoutes: parseCoachRoutes(routesRaw),
        // A decline or a reset made while this read was under way is newer than what it read.
        coachDeclines:
          this.declinesVersion === declinesSeen
            ? parseCoachDeclines(declinesRaw)
            : this.state.coachDeclines,
        coachShown:
          this.shownVersion === shownSeen ? parseCoachShown(shownRaw) : this.state.coachShown,
        // Maintenance 34: a record that does not read is none here, and is never written over.
        timeOffers:
          this.timeOffersVersion === timeOffersSeen
            ? (parseTimeOffers(timeOffersRaw) ?? emptyTimeOffers())
            : this.state.timeOffers,
        coachSwitches:
          this.switchesVersion === switchesSeen
            ? (parseCoachSwitches(switchesRaw) ?? defaultCoachSwitches())
            : this.state.coachSwitches,
        lifeMirrorLink:
          this.lifeMirrorVersion === lifeMirrorSeen
            ? (parseLifeMirrorLink(lifeMirrorRaw) ?? defaultLifeMirrorLink())
            : this.state.lifeMirrorLink,
        scheduleMove:
          this.scheduleMoveVersion === scheduleMoveSeen
            ? parseScheduleMove(scheduleMoveRaw)
            : this.state.scheduleMove,
        equipmentPresets:
          this.presetsVersion === presetsSeen && presetsRaw !== null
            ? presetsFrom(presetsRaw)
            : this.state.equipmentPresets,
        learnedResets:
          this.resetsVersion === resetsSeen ? parseResets(resetsRaw) : this.state.learnedResets,
        deloadWeek: parseDeloadWeek(deloadRaw, this.now()),
        strengthMaxes: parseStrengthMaxes(maxesRaw),
        coachFocus: parseCoachFocus(focusRaw, this.now()),
        // After the custom exercises register, so a custom swap reads back.
        // A kept-swap change made while this read was under way is newer than what it read.
        lastingSwaps:
          this.swapsVersion === swapsSeen
            ? parseLastingSwaps(swapsRaw, this.now())
            : this.state.lastingSwaps,
        // A barcode saved, switched or removed while this read was under way is newer than it.
        ...(this.barcodesVersion === barcodesSeen
          ? {
              barcodes: barcodes.all,
              // Read as this state is set: a smaller copy kept since the reconcile counts.
              barcodeCopies: this.copiesOf(barcodes.all),
              restoredBarcodes: [
                ...new Set([...this.state.restoredBarcodes, ...barcodes.restored]),
              ],
            }
          : {}),
        restoring:
          !this.restoreSkipped &&
          !parsedProfile?.success &&
          (resolved?.token ?? null) !== null &&
          birth.at !== null &&
          birth.walkedAt === null,
        cloud: {
          ...this.state.cloud,
          url: cloudUrl,
          configured: (resolved?.token ?? null) !== null,
          pending,
          lastSyncAt: cloudState.lastSyncAt,
          // With no token nothing syncs, and an error kept from before is not news (Maintenance
          // 25). A setup link's failure is kept apart, in `linkError`, and stays.
          lastError:
            (resolved?.token ?? null) === null
              ? null
              : this.isOnline()
                ? cloudState.lastError
                : CLOUD_OFFLINE,
          deviceId,
          notice: liveNotice(resolved?.notice ?? null, cloudState.lastSyncAt),
        },
      });
      this.ensureSession();
    } catch (error) {
      this.setState({
        status: 'error',
        error: error instanceof Error ? error.message : 'Local storage could not be opened.',
      });
    }
  }

  // ---------------------------------------------------------------- session

  private currentLocation(): LocationProfile | undefined {
    const { profile, locations } = this.state;
    return locations.find((location) => location.id === profile?.currentLocationId);
  }

  private baseKey(): string | null {
    const { profile, history } = this.state;
    if (!profile) return null;
    // The device's day (Maintenance 28, item 1).
    return computeBaseKey(localDayKey(this.now()), profile, this.currentLocation(), history.length);
  }

  private setSession(session: WorkoutSession): void {
    writeSession(session, this.storage);
    this.setState({ session });
  }

  private requireSession(): WorkoutSession {
    const session = this.state.session;
    if (!session) throw new Error('There is no workout session yet.');
    return session;
  }

  private isDoneFor(session: WorkoutSession) {
    const keys = doneKeys(session.completed);
    return (entryId: string, setIndex: number) => keys.has(`${entryId}:${setIndex}`);
  }

  /**
   * Reuses the persisted session when it was generated from today's inputs;
   * otherwise (first run, a new day, an edited profile, new history) generates
   * a fresh Default session silently. A started or completed workout is never
   * replaced underneath the user. `carry` is a preview just put aside to be built again, whose
   * choices for the day carry over as the one on the screen's would. `checkIn` is the session whose
   * check-in of today the new plan keeps (`withDayCheckIn`): by default the one it replaces.
   */
  private ensureSession(
    carry: WorkoutSession | null = null,
    checkIn: WorkoutSession | null | undefined = undefined,
  ): void {
    const key = this.baseKey();
    const { profile } = this.state;
    if (!key || !profile) {
      this.setState({ session: null });
      return;
    }
    let current = this.state.session;
    if (!current) {
      // A stored workout that cannot be read back is kept aside first, so the fresh session
      // generated below can never write over the only copy of logged work.
      const read = readSessionOrKeep(this.storage, this.now());
      current = read.session;
      if (read.kept) this.setState({ sessionRecovery: read.kept });
    }
    if (current && current.status !== 'preview') {
      if (this.state.session !== current) this.setState({ session: current });
      return;
    }
    if (current && current.baseKey === key) {
      if (this.state.session !== current) this.setState({ session: current });
      return;
    }
    const now = this.now();
    const deload = this.deloadToday(now);
    const focus = this.state.coachFocus?.muscle ?? null;
    // The split's order for the week ahead (Maintenance 38): the rotation's sessions in another
    // order where one is meaningfully better for recovery, kept with the plan for every rebuild and
    // every reading of the week.
    const order = this.orderFor(profile, now, 'default');
    // What the day offers (Maintenance 31): a catch-up on a day not ticked, a second workout on a
    // day trained. A deload week holds back everything that pushes for more, as the coach does.
    const catchUp = this.catchUpFor(profile, now, deload !== null, order);
    // The full session the lifter took today stays theirs through the day's later plans.
    const before = current ?? carry;
    const day = before ? dayChoicesOf(before.constraints) : null;
    // Made today: a workout begun yesterday and discarded today carries nothing of its day (the
    // second review of round M).
    const keepFull =
      catchUp !== null &&
      before !== null &&
      localDayKey(before.createdAt) === localDayKey(now) &&
      day?.fullSession === true &&
      day.catchUp?.kind === catchUp.kind;
    // The plans the lifter's hand emptied today stay so through the day's later plans, each for its
    // own offer and layout, as the full session taken does (the eighteenth to twentieth reviews of
    // round M: a workout from another device brought every lift back, the skips forgotten).
    const sameDay = before !== null && localDayKey(before.createdAt) === localDayKey(now);
    const marked = sameDay ? (day?.emptied ?? []) : [];
    // The lifts swapped away today stay away from every later plan the same day (the eighteenth
    // review of round M; the twenty-first: a workout from another device brought one back).
    const away = sameDay ? (day?.swappedAway ?? []) : [];
    // The week's need on a day of the plan (Maintenance 34): what today owes each muscle once the
    // sessions after it are counted at the lengths the lifter trains them. A day off the plan builds
    // its catch-up or second workout from the week already, and a deload week carries nothing.
    const owed = catchUp === null && deload === null ? this.weekNeed(profile, now, order) : null;
    // Built afresh each time, a plan the lifter emptied too: the generator lays each layout emptied
    // for this offer out empty and says where it was built (the twenty-second review of round M: the
    // old plan handed back kept the lines of the place it was emptied at).
    const workout = generateWorkout({
      profile,
      location: this.currentLocation(),
      history: this.state.readHistory,
      now,
      duration: 'default',
      constraints: {
        deload,
        focusMuscle: focus,
        swaps: this.activeSwaps(),
        catchUp: keepFull ? null : catchUp,
        // Each layout the lifter emptied for this offer stays empty (the nineteenth review).
        ...(keepFull ? {} : emptiedLayoutsFor({ catchUp, emptied: marked })),
        ...(away.length > 0 ? { awayIds: away } : {}),
        ...(owed ? { carry: owed } : {}),
        ...(order ? { splitOrder: order } : {}),
      },
      maxes: this.state.strengthMaxes,
      resets: this.state.learnedResets,
    });
    const session = createSession(key, workout, now);
    const made: WorkoutSession = {
      ...session,
      constraints: {
        ...session.constraints,
        deload,
        focus,
        ...(catchUp ? { catchUp } : {}),
        ...(keepFull ? { fullSession: true } : {}),
        // The plans emptied before, for the way back (the seventeenth review of round M) and for
        // every later plan the same day (the eighteenth to twentieth).
        ...(marked.length > 0 ? { emptied: marked.map((plan) => ({ ...plan })) } : {}),
        ...(away.length > 0 ? { swappedAway: [...away] } : {}),
        // Kept with the plan: every rebuild carries it (Maintenance 34).
        ...(owed ? { carry: { ...owed } } : {}),
        ...(order ? { splitOrder: order } : {}),
      },
    };
    // The day's check-in holds on it, as on every plan of the day.
    this.setSession(this.withDayCheckIn(made, checkIn === undefined ? before : checkIn));
  }

  /**
   * A plan made today with the day's check-in on it, as told on it, at the time it was told: a
   * check-in is the day's (`checkInDayOf`), its illness a gate (Maintenance 33, the owner's decision
   * 1; the fourth review: a saved workout loaded, a workout discarded, the completion closed, gave a
   * plan with none, Start back on a fever's rest day and a head cold's floor gone). `from` is the
   * session the check-in was told on; one told another day is none of today's. "Lighter" taken today
   * holds on it too, the plan made with its muscles under the ease, as a preview made again keeps it
   * (the fifth review of Maintenance 33: a workout landing from another device, a discard or a copy
   * loaded made the plan again without it).
   */
  private withDayCheckIn(session: WorkoutSession, from: WorkoutSession | null): WorkoutSession {
    const lighter =
      from &&
      (session.constraints.lighter?.length ?? 0) === 0 &&
      localDayKey(from.createdAt) === localDayKey(this.now())
        ? (from.constraints.lighter ?? [])
        : [];
    const base: WorkoutSession =
      lighter.length > 0
        ? { ...session, constraints: { ...session.constraints, lighter: [...lighter] } }
        : session;
    const carried = this.withCheckInKept(base, from);
    if (carried !== base || lighter.length === 0) return carried;
    const { profile } = this.state;
    if (!profile) return base;
    let result: RecalibrationResult;
    try {
      result = this.engine(
        this.calibrationRequest(
          { type: 'duration', choice: base.duration },
          base,
          profile,
          '"Lighter" kept',
        ),
      );
    } catch {
      return base;
    }
    if (!result.ok) return base;
    return {
      ...base,
      workout: result.workout,
      duration: result.duration,
      constraints: {
        ...result.constraints,
        ...(base.constraints.checkInAt ? { checkInAt: base.constraints.checkInAt } : {}),
      },
      defaultEstimatedMinutes:
        result.duration === 'default'
          ? result.workout.duration.estimatedMinutes
          : base.defaultEstimatedMinutes,
    };
  }

  /** The day's check-in carried onto a plan (`withDayCheckIn`); the same session where none is. */
  private withCheckInKept(session: WorkoutSession, from: WorkoutSession | null): WorkoutSession {
    const readiness = from?.constraints.readiness;
    const { profile } = this.state;
    if (!from || !readiness || !profile || session.constraints.readiness) return session;
    const told = checkInDayOf(from);
    if (localDayKey(told) !== localDayKey(this.now())) return session;
    const kept = {
      ...session.constraints,
      readiness: { ...readiness, jointDiscomfort: [...readiness.jointDiscomfort] },
      checkInAt: told,
    };
    let result: RecalibrationResult;
    try {
      result = this.engine(
        this.calibrationRequest(
          { type: 'readiness', readiness },
          session,
          profile,
          "Today's check-in kept",
        ),
      );
    } catch {
      return { ...session, constraints: kept };
    }
    // Where the plan cannot take it, the check-in is still the day's: its gate and its words hold.
    if (!result.ok) return { ...session, constraints: kept };
    const summary = session.lastSummary;
    return {
      ...session,
      workout: result.workout,
      duration: result.duration,
      constraints: { ...result.constraints, checkInAt: told },
      defaultEstimatedMinutes:
        result.duration === 'default'
          ? result.workout.duration.estimatedMinutes
          : session.defaultEstimatedMinutes,
      // What it changed is said with what the plan says of itself (the fifth review of Maintenance
      // 33: a copy loaded on a day checked in was changed under "Loaded" and "as saved" alone).
      ...(summary && result.changes.length > 0
        ? {
            lastSummary: {
              ...summary,
              details: [...summary.details, `Today's check-in kept: ${result.summary.headline}`],
              counts: result.summary.counts,
            },
            lastChanges: result.changes,
          }
        : {}),
    };
  }

  /** The deload week planned that covers `now`, as a plan's constraints hold it, or none. */
  private deloadToday(now: string): WorkoutSession['constraints']['deload'] {
    const week = this.state.deloadWeek;
    return week && inDeloadWindow(week, now)
      ? { startsAt: week.startsAt, endsAt: week.endsAt }
      : null;
  }

  /**
   * The sets today's plan owes each muscle for the week (Maintenance 34, the need carried forward:
   * `owedToday`), from the week as the app will build it, the days after today at the lengths the
   * lifter trains them, with the coach focus and the lasting swaps every plan reads. To the half set
   * a synergist counts for; none where today owes a muscle less than a set. Null when it owes none.
   */
  private weekNeed(
    profile: UserProfile,
    now: string,
    order: SplitOrder | null,
  ): Partial<Record<MuscleId, number>> | null {
    return owedToday(
      weekModel({
        profile,
        location: this.currentLocation(),
        history: this.state.readHistory,
        now,
        resets: this.state.learnedResets,
        focus: this.state.coachFocus,
        swaps: this.activeSwaps(),
        order,
      }),
    );
  }

  /**
   * What the weeks ahead are planned from for a profile as edited (`setsAhead`), as every plan of a
   * day is: its current place, the log, and what the lifter set besides.
   */
  planningFrom(profile: UserProfile): WeeksAheadInput {
    return {
      profile,
      location: this.state.locations.find((place) => place.id === profile.currentLocationId),
      history: this.state.readHistory,
      now: this.now(),
      resets: this.state.learnedResets,
      maxes: this.state.strengthMaxes,
      focus: this.state.coachFocus,
      swaps: this.activeSwaps(),
      deload: this.state.deloadWeek,
    };
  }

  /**
   * Today's workout as the week ahead goes on from it (`sessionsAhead`): as it stands, taken as
   * trained. None on a day off the plan, whose extra workout may well not be done, on one whose
   * workout is in the log, and on one the lifter rests with an illness.
   */
  todayPlanned(): DayPlanned | null {
    const { session, profile, readHistory, learnedResets } = this.state;
    const now = this.now();
    if (!session || !profile || this.fromEarlierDay(session)) return null;
    if (sessionOffsets(profile, readHistory, now, learnedResets)[0] !== 0) return null;
    if (session.status === 'preview' && illnessOf(session.constraints.readiness) === 'body') {
      return null;
    }
    return {
      workout: session.workout,
      order: session.constraints.splitOrder ?? null,
      length: session.duration,
    };
  }

  /**
   * The split's order for the week ahead (Maintenance 38, `splitOrder`): read from the plans the
   * store builds, with the coach focus and the lasting swaps, today at its own length (the review:
   * read at the Default, it stood at 15 minutes, where the rotation's week was better). A deload
   * keeps the rotation's order wherever it holds a day of the week, today's or a later one: its
   * sessions are lighter than the plans the order is read from (the review: planned from tomorrow,
   * it left today reordered).
   */
  private orderFor(
    profile: UserProfile,
    now: string,
    todayLength: DurationChoice,
  ): SplitOrder | null {
    if (deloadInWeek(this.state.deloadWeek, now)) return null;
    return splitOrder({
      profile,
      location: this.currentLocation(),
      history: this.state.readHistory,
      now,
      resets: this.state.learnedResets,
      focus: this.state.coachFocus,
      swaps: this.activeSwaps(),
      todayLength,
    });
  }

  /**
   * Whether today's plan not yet begun reads the split's order again with a deload week gone that
   * held a later day of the week ahead (Maintenance 38): it kept the rotation's order while the
   * deload stood.
   */
  private orderReturns(week: DeloadWeek): boolean {
    const { session, profile } = this.state;
    const now = this.now();
    if (!session || !profile || session.status !== 'preview' || this.fromEarlierDay(session)) {
      return false;
    }
    if (!deloadInWeek(week, now) || session.constraints.deload !== null) return false;
    return this.orderFor(profile, now, session.duration) !== null;
  }

  /**
   * The week read again for today's plan not yet begun at the length a rebuild builds it
   * (Maintenance 38, the review): the split's order there, and the week's need in it, as a fresh
   * plan of the day reads them (`ensureSession`). None for a plan begun, done, or of another day.
   */
  private weekAgainFor(session: WorkoutSession, profile: UserProfile): WeekAgain | undefined {
    if (session.status !== 'preview' || this.fromEarlierDay(session)) return undefined;
    const now = this.now();
    // Read again only where the order's days move, which a day off the plan or a deload week never
    // sees: neither has an order that today's length moves.
    return {
      order: (length) => this.orderFor(profile, now, length),
      need: (order) => this.weekNeed(profile, now, order),
    };
  }

  /**
   * What the day offers (Maintenance 31): a catch-up on a day not ticked, a second workout on a day
   * trained, built from the week model, with no muscles when nothing calls for one; null on a day
   * that offers neither. A deload week holds back the catch-up, as it does everything that pushes
   * for more, and keeps a second workout going easy on what was done (the review of round M).
   */
  private catchUpFor(
    profile: UserProfile,
    now: string,
    deload: boolean,
    order: SplitOrder | null,
  ): CatchUpSpec | null {
    const history = this.state.readHistory;
    const kind = catchUpKind(profile, history, now, this.state.learnedResets);
    if (!kind || (deload && kind === 'catch-up')) return null;
    // The week's sessions ahead as the store will build them: with the coach focus and the lasting
    // swaps every plan reads (the fresh review before shipping), in the split's order (Maintenance
    // 38).
    const week = weekModel({
      profile,
      location: this.currentLocation(),
      history,
      now,
      resets: this.state.learnedResets,
      focus: this.state.coachFocus,
      swaps: this.activeSwaps(),
      order,
    });
    // What is left of a muscle trained today is read from the day's first workout, one with a set
    // done past the warm-ups (the reviews of round M).
    const today = localDayKey(now);
    const first = [...history]
      .filter(
        (record) =>
          record.startedAt <= now && localDayKey(record.startedAt) === today && trainedIn(record),
      )
      .sort((a, b) => a.startedAt.localeCompare(b.startedAt))[0];
    return catchUpSpec(
      week,
      profile,
      kind,
      (muscle) => sessionDose(profile, muscle),
      (muscle) => firstSessionDose(profile, first, muscle),
    );
  }

  /**
   * Today's plan not yet started, with what the day offers read again (the review of round M). The
   * full session taken stays taken while the day offers the same kind.
   */
  private offerReadAgain(
    session: WorkoutSession,
    profile: UserProfile,
  ): WorkoutSession['constraints'] {
    const constraints = session.constraints;
    if (session.status !== 'preview' || this.fromEarlierDay(session)) return constraints;
    const now = this.now();
    // The split's order read again with it (Maintenance 38): one made for the schedule before a save
    // of the days would plan them in an order read for other days.
    const order = this.orderFor(profile, now, session.duration);
    const catchUp = this.catchUpFor(profile, now, constraints.deload !== null, order);
    // A saved workout loaded is read as itself: the offer read again is the day's, kept aside for
    // the plans after it (the twenty-third review of round M).
    const kept = constraints.dayChoices;
    if (kept) {
      const day = { ...kept };
      delete day.catchUp;
      delete day.fullSession;
      if (catchUp) day.catchUp = catchUp;
      const full = kept.fullSession === true && kept.catchUp?.kind === catchUp?.kind;
      if (catchUp && full) day.fullSession = true;
      return { ...constraints, dayChoices: day };
    }
    const next = { ...constraints };
    delete next.catchUp;
    delete next.fullSession;
    delete next.splitOrder;
    if (catchUp) next.catchUp = catchUp;
    if (order) next.splitOrder = order;
    if (catchUp && constraints.fullSession && constraints.catchUp?.kind === catchUp.kind) {
      next.fullSession = true;
    }
    return next;
  }

  /**
   * Today's plan not yet begun, with the week's need read again (Maintenance 34, `weekNeed`) for
   * the offer and the split's order just read: what today owes each muscle on the targets the
   * profile gives now. None on a day off the plan or in a deload week, as a fresh plan carries
   * none; a plan begun, or a copy loaded, keeps what it has.
   */
  private needReadAgain(
    session: WorkoutSession,
    profile: UserProfile,
    constraints: WorkoutSession['constraints'],
  ): WorkoutSession['constraints'] {
    if (session.status !== 'preview' || this.fromEarlierDay(session) || constraints.dayChoices) {
      // Undone under way, the goal chosen since still asked nothing of the need.
      const { carryAsked } = session.constraints;
      return carryAsked ? { ...constraints, carryAsked } : constraints;
    }
    const next = { ...constraints };
    delete next.carry;
    const onPlan = (next.catchUp ?? null) === null && (next.deload ?? null) === null;
    const owed = onPlan ? this.weekNeed(profile, this.now(), next.splitOrder ?? null) : null;
    if (owed) next.carry = owed;
    return next;
  }

  /** The day's offer read again for a save, and whether it changed (the third review of round M). */
  private offerOverrides(
    session: WorkoutSession,
    profile: UserProfile,
    trigger: RecalibrationTrigger['type'],
    physique = false,
  ): Pick<RecalibrationRequest, 'constraints' | 'offerChanged'> {
    const offer = this.offerReadAgain(session, profile);
    // A save that changes the Physique Goal moves the week's targets: the need today's plan carries
    // is read again with it, as a fresh plan of the day reads it, whatever else the save changes
    // and whatever it is named for (the review: saved with a technique, it was named for the
    // technique and kept the need from before). Kept as it was, the plan went on adding sets for
    // the physique's week before the save. Any other save keeps the need as it was, as it always
    // has (the second review: reading it again for every save changed plans with no physique).
    const constraints = physique ? this.needReadAgain(session, profile, offer) : offer;
    // A catch-up with no lift where today's plan was made, which was the split's own session
    // there: another place, or new equipment, may have one, and the plan is made again whole, as
    // a fresh one would be (the fifth review of round M: Today said nothing could be caught up at
    // a gym that could).
    const stored = session.constraints.catchUp;
    const unbuilt =
      (trigger === 'location' || trigger === 'equipment') &&
      !session.constraints.fullSession &&
      stored !== null &&
      stored !== undefined &&
      stored.muscles.length > 0 &&
      builtCatchUp(stored, session.workout).muscles.length === 0;
    return sameOffer(constraints, session.constraints) && !unbuilt
      ? { constraints }
      : { constraints, offerChanged: true };
  }

  /**
   * The full session on a day that offers a catch-up or a second workout, or the day's own session
   * again (Maintenance 31). No screen offers it since the owner's word of 2026-10-31 (the app
   * chooses the day's one workout); the engine's path stays for a session saved with the full
   * session taken, which keeps it for its day.
   */
  setFullSession(full: boolean): Promise<RecalibrationResult | null> {
    const kind = this.state.session?.constraints.catchUp?.kind;
    return this.recalibrate({ type: 'session-kind', full, ...(kind ? { kind } : {}) });
  }

  /** Puts the kept-workout notice away; the kept copy itself stays on the device. */
  dismissSessionRecovery(): void {
    if (this.state.sessionRecovery) this.setState({ sessionRecovery: null });
  }

  /** Re-checks the session against today's inputs; a new day starts a fresh session. */
  refreshSession(): void {
    if (this.state.status !== 'ready') return;
    // The log the rules read and the estimate it is read through go together: a new day can lapse
    // the estimate (item 43's restart), and the coach reads both (the third review of Maintenance
    // 33: the log was read again alone, its estimate kept).
    const readEstimate = this.reserveReadOf(this.state);
    const readHistory = this.readHistoryOf(this.state);
    if (
      readHistory !== this.state.readHistory ||
      !sameEstimate(readEstimate, this.state.readEstimate)
    ) {
      this.setState({ readHistory, readEstimate });
    }
    this.ensureSession();
  }

  /**
   * A plan previewed on an earlier day and still on the screen (Maintenance 24): nothing chosen
   * for that day is a choice for today.
   */
  private fromEarlierDay(session: WorkoutSession): boolean {
    return (
      session.status === 'preview' && !session.baseKey.startsWith(`${localDayKey(this.now())}|`)
    );
  }

  /** Puts today's plan in place of one from an earlier day; true when it did. */
  private leaveEarlierDay(): boolean {
    const session = this.state.session;
    if (!session || !this.fromEarlierDay(session)) return false;
    this.ensureSession();
    return true;
  }

  /** Keeps the session after a save that needs no recalibration (units, notes). */
  private syncSessionKey(): void {
    if (this.leaveEarlierDay()) return;
    const key = this.baseKey();
    const { session } = this.state;
    if (key && session && session.baseKey !== key) this.setSession({ ...session, baseKey: key });
  }

  /** One change's request to the engine, from the session as it stands (a preview's too). */
  private calibrationRequest(
    trigger: RecalibrationTrigger,
    session: WorkoutSession,
    profile: UserProfile,
    reason: string,
    overrides: Partial<RecalibrationRequest> = {},
  ): RecalibrationRequest {
    return {
      trigger,
      workout: session.workout,
      completed: {
        ...session.completed,
        elapsedSeconds: elapsedSeconds(session, this.nowMs()),
      },
      lockedEntryIds: [],
      currentEntryId: session.completed.currentEntryId,
      duration: trigger.type === 'duration' ? trigger.choice : session.duration,
      profile,
      location: this.currentLocation(),
      loading: session.loading,
      history: this.state.readHistory,
      constraints: session.constraints,
      maxes: this.state.strengthMaxes,
      swaps: this.activeSwaps(),
      resets: this.state.learnedResets,
      reason,
      timestamp: this.now(),
      weekAgain: this.weekAgainFor(session, profile),
      ...overrides,
    };
  }

  private triggerContext(trigger: RecalibrationTrigger, session: WorkoutSession): TriggerContext {
    const entryOf = (id: string) =>
      allEntries(session.workout.blocks).find((entry) => entry.id === id);
    switch (trigger.type) {
      case 'replace':
      case 'max':
        return { exerciseName: getExercise(trigger.exerciseId)?.name };
      case 'pin':
      case 'sets':
      case 'add-warmup':
      case 'rep-range':
      case 'reorder':
      case 'equipment-busy': {
        const entry = entryOf(trigger.entryId);
        return { exerciseName: entry ? requireExercise(entry.exerciseId).name : undefined };
      }
      default:
        return { locationName: this.currentLocation()?.name };
    }
  }

  /**
   * Runs one recalibration through the engine. Recalibrations are serialized
   * so two triggers can never race; the overlay shows at once and stays up for
   * at least `minOverlayMs` so the change is visible.
   */
  recalibrate(trigger: RecalibrationTrigger, reason?: string): Promise<RecalibrationResult | null> {
    const run = this.calibrationQueue.then(() => this.runCalibration(trigger, reason, false));
    this.calibrationQueue = run.catch(() => undefined);
    return run;
  }

  private async runCalibration(
    trigger: RecalibrationTrigger,
    reason: string | undefined,
    /** Worked out once already on a plan not yet started that was made again meanwhile. */
    again: boolean,
  ): Promise<RecalibrationResult | null> {
    // A plan left open from an earlier day gives way to today's first, so nothing chosen for that
    // day carries into today; a change to one of its exercises or pairings, or an exercise added to
    // it, then has nothing to change.
    if (
      this.leaveEarlierDay() &&
      ('entryId' in trigger || 'blockId' in trigger || trigger.type === 'add-exercise')
    ) {
      return null;
    }
    const session = this.state.session;
    // The log as the rules read it (item 43's checks), as every engine reads it.
    const { profile, readHistory: history } = this.state;
    if (!session || !profile || session.status === 'completed') return null;
    if (trigger.type === 'bad-start') {
      // Read again as it runs: one queued behind another change may no longer be wanted (the
      // re-check of item 42: two quick undos each queued one, and the second spoke of a check-in).
      // A reading the lifter took back, or one that could not be made, is not made again here
      // either (the third pass).
      const reading = this.readStartOf(session);
      if (!reading || reading.low === Boolean(session.constraints.badStart)) return null;
      const key = startKey(reading);
      if (session.startDeclined === key || session.startFailed === key) return null;
      trigger = { type: 'bad-start', low: reading.low, lifts: reading.lifts };
    }
    const described = describeTrigger(trigger, this.triggerContext(trigger, session));
    const startedAt = Date.now();
    this.setState({
      calibration: {
        status: 'running',
        title: described.title,
        label: described.label,
        evaluating: described.evaluating,
        error: null,
      },
    });
    // Let the overlay paint before the engine runs.
    await sleep(0);

    // The history read before the overlay's pause, as the session and profile are.
    const request = this.calibrationRequest(trigger, session, profile, reason ?? described.title, {
      history,
      // A saved schedule, experience or place can change what the day offers (the review of round
      // M): today's plan not yet started reads it again, as a fresh plan would, with a technique
      // saved in the same save too (the second review), and a new offer is built whole (the third),
      // as is one the place's new equipment may build (the fifth).
      ...(trigger.type === 'profile' ||
      trigger.type === 'location' ||
      trigger.type === 'technique' ||
      trigger.type === 'equipment'
        ? this.offerOverrides(
            session,
            profile,
            trigger.type,
            'physique' in trigger && trigger.physique === true,
          )
        : {}),
    });
    let result: RecalibrationResult;
    try {
      result = this.engine(request);
    } catch (error) {
      result = {
        ok: false,
        scope: described.scope,
        error: error instanceof Error ? error.message : 'Recalibration failed.',
        workout: session.workout,
        durationMs: 0,
      };
    }
    const remaining = this.minOverlayMs - (Date.now() - startedAt);
    if (remaining > 0) await sleep(remaining);

    const current = this.state.session;
    // A workout discarded or finished while this ran takes nothing of it: the plan in its place is
    // not the one it was worked out on (Maintenance 26, the fourth and fifth passes of item 42).
    if (
      !current ||
      (session.status !== 'preview' &&
        (current.createdAt !== session.createdAt ||
          current.status === 'preview' ||
          current.status === 'completed'))
    ) {
      this.setState({ calibration: IDLE_CALIBRATION });
      return null;
    }
    // A plan not yet started, made again meanwhile (a workout pulled in, a new day, a profile
    // saved), has the change worked out again on it: the plan made from the new inputs never goes
    // back to the old (the sixth pass). A change aimed at one of its exercises has nothing to work
    // on, its exercises being picked again.
    if (session.status === 'preview' && current.createdAt !== session.createdAt) {
      const aimed = 'entryId' in trigger || 'blockId' in trigger || trigger.type === 'add-exercise';
      if (!aimed && !again) {
        this.setState({ calibration: IDLE_CALIBRATION });
        return this.runCalibration(trigger, reason, true);
      }
      // Left, it says so: nothing changed, and why (the seventh pass: it was dropped silently).
      this.setState({
        calibration: {
          status: 'error',
          title: described.title,
          label: described.label,
          evaluating: [],
          error: "Today's plan was made again while this ran, so nothing changed: try it again.",
        },
      });
      return null;
    }
    const latest = current;
    const key = this.baseKey() ?? latest.baseKey;
    if (result.ok) {
      const position = currentPosition(result.workout, this.isDoneFor(latest));
      this.setSession({
        ...latest,
        baseKey: key,
        duration: result.duration,
        workout: result.workout,
        constraints: result.constraints,
        completed: {
          ...latest.completed,
          currentEntryId:
            latest.status === 'preview'
              ? latest.completed.currentEntryId
              : (position?.entryId ?? null),
        },
        defaultEstimatedMinutes:
          result.duration === 'default'
            ? result.workout.duration.estimatedMinutes
            : latest.defaultEstimatedMinutes,
        rest: restPointingAt(latest.rest, result.workout, position),
        hold: holdStillFits(latest.hold, result.workout, position),
        lastSummary: result.summary,
        lastChanges: result.changes,
        previous: {
          workout: latest.workout,
          constraints: latest.constraints,
          duration: latest.duration,
          // A save that moved the Physique Goal: its Undo reads the week's need again.
          ...('physique' in trigger && trigger.physique === true
            ? { physique: true as const }
            : {}),
        },
        log: [
          {
            at: this.now(),
            trigger: trigger.type,
            label: described.label,
            scope: result.scope,
            headline: result.summary.headline,
            durationMs: result.durationMs,
          },
          ...latest.log,
        ].slice(0, CALIBRATION_LOG_LIMIT),
      });
      this.setState({ calibration: IDLE_CALIBRATION });
    } else {
      // Rollback: the previous, still valid workout stays exactly as it was.
      if (latest.baseKey !== key) this.setSession({ ...latest, baseKey: key });
      this.setState({
        calibration: {
          status: 'error',
          title: described.title,
          label: described.label,
          evaluating: [],
          error: result.error,
        },
      });
    }
    return result;
  }

  /**
   * Puts the previous workout back, unless a set is logged since on an exercise it does not have. When the change being undone kept a swap for weeks, the kept
   * swaps go back to what they were too (saved with the session, so this holds after a reopen or
   * a change that failed). Resolves once that is saved; rejects, and puts it back, if it cannot be.
   */
  undoRecalibration(): Promise<void> {
    // A plan from an earlier day has nothing to take back today (Maintenance 24).
    if (this.leaveEarlierDay()) return Promise.resolve();
    const session = this.state.session;
    // A finished workout is saved as it was done: nothing to take back.
    if (!session?.previous || session.status === 'completed') return Promise.resolve();
    if (!undoAvailable(session)) {
      return Promise.reject(new Error('Sets logged since that change would be lost, so it stays.'));
    }
    const { swapsBefore, swapsAfter, step } = session.previous;
    const headline = 'Restored the previous workout.';
    // A hard start's change taken back is the lifter's choice: it does not come straight back on
    // the next set while the start reads the same (the review of item 42).
    const reading = session.log[0]?.trigger === 'bad-start' ? this.readStartOf(session) : null;
    const declined = reading ? startKey(reading) : session.startDeclined;
    const position = currentPosition(session.previous.workout, this.isDoneFor(session));
    const kept = withBackOffAtKept(session.previous.workout, session.workout);
    // Each lift's back-offs where its logs as they stand put them: an Undo takes back a change,
    // never a log made or taken back since (the thirteenth review of round N: the plan put back held
    // back-offs worked out for the top set's log before it, over the top set as lifted; the
    // fourteenth: a skip taken back since left its back-off at the load it had while skipped).
    const isDone = this.isDoneFor(session);
    const restored = allEntries(kept.blocks).reduce(
      (workout, entry) =>
        entry.backOffDrop !== undefined
          ? this.backOffsAsLogged({ ...session, workout }, entry, isDone)
          : workout,
      kept,
    );
    this.setSession({
      ...session,
      // Its lines about kept swaps say what is true now: a swap stopped since has none.
      workout: {
        ...restored,
        explanation: {
          ...restored.explanation,
          reasons: withSwapLines(
            restored.explanation.reasons,
            restored.blocks,
            this.activeSwaps(),
            this.favourites(),
          ),
        },
      },
      // The plan put back is the one from before the change, and an Undo takes back the plan, never
      // the save. After a save that moved the Physique Goal, the week's need is read on the profile
      // as it stands (the review: given back as it was read before the save, the next change planned
      // the physique's targets with the need from before); after any other, it goes back with the
      // plan, as it always has.
      constraints:
        session.previous.physique === true && this.state.profile
          ? this.needReadAgain(session, this.state.profile, session.previous.constraints)
          : session.previous.constraints,
      duration: session.previous.duration,
      completed: {
        ...session.completed,
        currentEntryId:
          session.status === 'preview'
            ? session.completed.currentEntryId
            : (position?.entryId ?? null),
      },
      defaultEstimatedMinutes:
        session.previous.duration === 'default'
          ? session.previous.workout.duration.estimatedMinutes
          : session.defaultEstimatedMinutes,
      rest: restPointingAt(session.rest, session.previous.workout, position),
      hold: holdStillFits(session.hold, session.previous.workout, position),
      previous: null,
      ...(declined !== undefined ? { startDeclined: declined } : {}),
      lastSummary: {
        headline,
        details: [],
        counts: {
          added: 0,
          removed: 0,
          replaced: 0,
          adjusted: 0,
          supersetsAdded: 0,
          supersetsRemoved: 0,
          setsTrimmed: 0,
        },
      },
      lastChanges: [],
      log: [
        {
          at: this.now(),
          trigger: 'undo',
          label: 'Undo',
          scope: 'local' as const,
          headline,
          durationMs: 0,
        },
        ...session.log,
      ].slice(0, CALIBRATION_LOG_LIMIT),
    });
    if (!step && swapsBefore === undefined) return Promise.resolve();
    // A coach's variation is both: its four weeks, and the step they are (`takeCoachSwap`).
    const saving = (async () => {
      if (swapsBefore !== undefined) {
        const change = await this.changeSwaps((current) =>
          undoSwaps(current, swapsBefore, swapsAfter ?? []),
        );
        if (!change.saved) {
          throw new Error(
            'The swap is undone, but its four weeks could not be taken back. Stop it on the Plan tab.',
          );
        }
      }
      if (step) await this.takeStepBack(step);
    })();
    this.pendingWork = this.pendingWork.then(() => saving.catch(() => undefined));
    return saving;
  }

  dismissSummary(): void {
    const session = this.state.session;
    if (!session || (session.lastSummary === null && session.lastChanges.length === 0)) return;
    this.setSession({ ...session, lastSummary: null, lastChanges: [] });
  }

  dismissCalibrationError(): void {
    this.setState({ calibration: IDLE_CALIBRATION });
  }

  /** Remembered for the current workout only; Settings owns the default length. */
  setDurationChoice(choice: DurationChoice): Promise<RecalibrationResult | null> {
    return this.recalibrate({ type: 'duration', choice });
  }

  /** End by exact time: a hard cap at the chosen length, counted from now. */
  setEndBy(on: boolean): Promise<RecalibrationResult | null> {
    this.leaveEarlierDay();
    const { session, profile } = this.state;
    if (!session || !profile) return Promise.resolve(null);
    // The plan's own length: a catch-up's is the next below the Default (the second review of M).
    const minutes = planLength(
      session.duration,
      profile.schedule.typicalDurationMinutes,
      session.workout.templateId,
    );
    const time = on ? new Date(this.nowMs() + minutes * 60_000).toISOString() : null;
    return this.recalibrate({ type: 'end-by', time });
  }

  // ---------------------------------------------------------------- active workout

  startWorkout(): void {
    this.leaveEarlierDay();
    const session = this.requireSession();
    if (session.status !== 'preview') return;
    // A fever or aches all over (Maintenance 33): a rest day, with nothing to start from any screen
    // (the fresh review: the Workout tab's Start went round the one Today hides).
    if (illnessOf(session.constraints.readiness) === 'body') return;
    const now = this.now();
    const position = currentPosition(session.workout, this.isDoneFor(session));
    this.setSession({
      ...session,
      status: 'active',
      activeSince: now,
      pausedAt: null,
      completed: {
        ...session.completed,
        startedAt: now,
        currentEntryId: position?.entryId ?? null,
        // The general warm-up the workout starts with: what its sets are timed against, whatever
        // a rebuild under way leaves of it (Maintenance 28, the review of item 4).
        warmupMinutes: session.workout.warmup.generalMinutes,
      },
    });
    // At a place with a barcode set to show, its popup comes up for the desk as the workout starts.
    const barcode = this.barcodeFor(this.state.profile?.currentLocationId);
    if (barcode?.autoShow) this.setState({ barcodeSheet: barcode.locationId });
  }

  pauseWorkout(): void {
    const session = this.requireSession();
    if (session.status !== 'active') return;
    const nowMs = this.nowMs();
    const rest: RestState | null = session.rest
      ? {
          ...session.rest,
          pausedRemaining: Math.max(0, (Date.parse(session.rest.endsAt) - nowMs) / 1000),
        }
      : null;
    // A hold still counting freezes with the workout, exactly as the rest does.
    const hold: HoldState | null =
      session.hold && heldSeconds(session.hold, nowMs) === null
        ? {
            ...session.hold,
            pausedRemaining: Math.max(0, (Date.parse(session.hold.endsAt) - nowMs) / 1000),
          }
        : session.hold;
    this.setSession({
      ...session,
      status: 'paused',
      pausedAt: this.now(),
      activeSince: null,
      completed: { ...session.completed, elapsedSeconds: elapsedSeconds(session, nowMs) },
      rest,
      hold,
    });
  }

  /** Resumes; after a long interruption the remaining workout is recalculated. */
  async resumeWorkout(): Promise<void> {
    const session = this.requireSession();
    if (session.status !== 'paused') return;
    const nowMs = this.nowMs();
    const away = session.pausedAt ? Math.max(0, (nowMs - Date.parse(session.pausedAt)) / 1000) : 0;
    const rest: RestState | null =
      session.rest && session.rest.pausedRemaining !== null
        ? {
            ...session.rest,
            pausedRemaining: null,
            endsAt: new Date(nowMs + session.rest.pausedRemaining * 1000).toISOString(),
          }
        : session.rest;
    const hold: HoldState | null =
      session.hold && session.hold.pausedRemaining !== null
        ? {
            ...session.hold,
            pausedRemaining: null,
            endsAt: new Date(nowMs + session.hold.pausedRemaining * 1000).toISOString(),
          }
        : session.hold;
    this.setSession({
      ...session,
      status: 'active',
      activeSince: this.now(),
      pausedAt: null,
      rest,
      hold,
    });
    if (away >= LONG_INTERRUPTION_SECONDS) {
      await this.recalibrate({ type: 'resume', awaySeconds: Math.round(away) });
    }
  }

  private positionOf(
    session: WorkoutSession,
    entryId: string,
    setIndex: number,
  ): SetPosition | null {
    return (
      workoutSequence(session.workout).find(
        (item) => item.entryId === entryId && item.setIndex === setIndex,
      ) ?? null
    );
  }

  /**
   * Logs or corrects one set. A new log advances the current set and starts
   * the programmed rest; a correction changes only that set. Reps far from
   * target on a working set recalibrate the exercise's remaining sets.
   */
  async logSet(entryId: string, setIndex: number, values: SetValues): Promise<void> {
    const session = this.requireSession();
    if (session.status === 'preview' || session.status === 'completed') {
      throw new Error('Start the workout before logging a set.');
    }
    const entry = allEntries(session.workout.blocks).find((candidate) => candidate.id === entryId);
    const set = entry?.sets.find((candidate) => candidate.index === setIndex);
    if (!entry || !set) throw new Error('That set is no longer in the workout.');
    const now = this.now();
    const nowMs = this.nowMs();
    const reps = Math.max(0, Math.round(values.reps));
    // Zero reps is not a set: it is a skip, and it never feeds the engines.
    const skipped = reps === 0;
    // A 0 on a lift done at bodyweight is the bodyweight, not a load.
    values = { ...values, weight: loggedLoad(getExercise(entry.exerciseId), values.weight) };
    const existingAt = session.completed.sets.findIndex(
      (candidate) => candidate.entryId === entryId && candidate.setIndex === setIndex,
    );
    const isEdit = existingAt >= 0;
    const earlier = isEdit ? (session.completed.sets[existingAt] as CompletedSet) : null;
    // Today's reserve check, read before this set is in (Maintenance 27, item 43).
    const checkSet = this.reserveCheckSetFor(session);
    // Whether its target was set by hand when it was logged, for the hard start (the review of
    // item 42). A correction keeps what the set said then; a skipped set filled in later is
    // logged now (the re-check).
    const byHand =
      earlier && !earlier.skipped
        ? earlier.byHand === true
        : Boolean(entry.manual?.weight || entry.manual?.reps);
    // The plan's reserve for the lift as it stands now: the hard start reads the set against it,
    // whatever the profile says later (the third pass of item 42). A correction keeps its own.
    const planRir =
      earlier && !earlier.skipped
        ? earlier.planRir
        : set.kind === 'working' && !skipped
          ? this.planRirFor(entry, set)
          : undefined;
    const logged: CompletedSet = {
      entryId,
      exerciseId: entry.exerciseId,
      setIndex,
      kind: set.kind,
      reps,
      weight: skipped ? null : values.weight,
      rir: skipped ? null : values.rir,
      // A skipped set filled in later is done now: the hard start orders the lifts by it (the
      // third pass of item 42: one skipped first took the place of a lift begun after it).
      completedAt: earlier && !earlier.skipped ? earlier.completedAt : now,
      skipped,
      ...(byHand ? { byHand: true } : {}),
      ...(planRir !== undefined ? { planRir } : {}),
      ...this.reserveCheckOf(entryId, setIndex, values, skipped, checkSet, earlier),
    };
    const sets = isEdit
      ? session.completed.sets.map((candidate, index) =>
          index === existingAt ? logged : candidate,
        )
      : [...session.completed.sets, logged];
    const completed = { ...session.completed, sets };
    const keys = doneKeys(completed);
    const isDone = (id: string, index: number) => keys.has(`${id}:${index}`);
    const next = currentPosition(session.workout, isDone);

    let rest = session.rest;
    if (!isEdit) {
      const position = this.positionOf(session, entryId, setIndex);
      const seconds = position ? this.restFor(session, position, next) : 0;
      rest =
        seconds > 0 && next
          ? {
              entryId,
              setIndex,
              seconds,
              startedAt: now,
              endsAt: new Date(nowMs + seconds * 1000).toISOString(),
              pausedRemaining: null,
              nextLabel: `Next: ${describePosition(session.workout, next)}`,
            }
          : null;
    }
    const resuming = session.status === 'paused';
    // A top set corrected to a skip takes its log's moves off its back-offs (the second review of
    // round N); a back-off corrected puts the ones after it where the logs now leave them (the
    // seventh: a slip fixed to what was lifted left its step on them). Read from the logs as
    // corrected.
    const backOffFixed =
      isEdit &&
      set.tier === 'back-off' &&
      entry.backOffDrop !== undefined &&
      (Boolean(earlier?.skipped) !== skipped ||
        earlier?.weight !== values.weight ||
        earlier?.reps !== reps ||
        earlier?.rir !== values.rir);
    // A back-off logged before one logged since (logged again after its log was taken back, or out
    // of turn) puts the ones after it where the logs now leave them, as a correction does: a later
    // one's step reads it (the fifteenth review of round N: its follow moved them by its own log
    // alone, and the next replay of any kind moved them again).
    const backOffBefore =
      !isEdit &&
      !skipped &&
      set.tier === 'back-off' &&
      entry.backOffDrop !== undefined &&
      entry.sets.some(
        (candidate) =>
          candidate.tier === 'back-off' &&
          candidate.index > setIndex &&
          isDone(entryId, candidate.index),
      );
    const replanned =
      (isEdit && skipped && !earlier?.skipped) || backOffFixed || backOffBefore
        ? this.backOffsAsPlanned({ ...session, completed }, logged, isDone)
        : session.workout;
    // The drop's load as the top set was lifted, with the weights the place had then: a correction
    // that keeps its weight keeps it (the twelfth review of round N: a typo in the reps fixed after a
    // plate was marked missing worked it out again from the weights left).
    const sameLoad =
      isEdit &&
      !skipped &&
      earlier !== null &&
      !earlier.skipped &&
      earlier.weight === values.weight &&
      entry.backOffAt !== undefined;
    const workout =
      set.tier === 'top' && set.kind === 'working' && !sameLoad
        ? this.withBackOffAt(replanned, entry, skipped ? null : (values.weight ?? topSetLoad(set)))
        : replanned;
    this.setSession({
      ...session,
      workout,
      status: 'active',
      activeSince: resuming ? now : session.activeSince,
      pausedAt: null,
      completed: { ...completed, currentEntryId: next?.entryId ?? null },
      // A log resumes a paused workout, so whatever the pause froze runs again from here.
      rest: resuming ? rearmed(rest, nowMs) : rest,
      // A new log takes the hold's seconds with it; a correction leaves a running hold alone.
      hold: isEdit ? (resuming ? rearmed(session.hold, nowMs) : session.hold) : null,
      // A skip carries no numbers, and a warm-up or drop set carries the wrong ones, so only
      // a working set becomes the next set's prefill.
      // A correction to a top set takes the lift's prefill away: the back-offs after it start
      // from their own targets, which it may move (the second review of round N).
      drafts:
        isEdit && set.tier === 'top'
          ? Object.fromEntries(Object.entries(session.drafts).filter(([id]) => id !== entryId))
          : skipped || set.kind !== 'working'
            ? session.drafts
            : { ...session.drafts, [entryId]: { weight: values.weight, reps, rir: values.rir } },
    });

    // A hold's seconds are not reps: nothing about them moves the load or the target mid-workout.
    const held = isHold(getExercise(entry.exerciseId));
    // The session just after this tap's own change, if it made one: a hard start it brings on
    // is told with it, and taken back with it (the review of item 42).
    let tapped: WorkoutSession | null = null;
    // The same set's own change failed: its error stays in view, and the start is read on the next
    // set (the third pass of item 42: the hard start's run cleared it).
    let failed = false;
    if (!isEdit && set.kind === 'working' && !skipped && !held && !backOffBefore) {
      const remaining = entry.sets.filter(
        (candidate) =>
          candidate.kind === 'working' &&
          candidate.index > setIndex &&
          !isDone(entryId, candidate.index),
      ).length;
      if (remaining > 0) {
        const plan = this.planAfter(session, entry, set, reps, values, remaining);
        // A top set lifted at another load than planned moves its back-offs with it, whatever
        // else it shows (Maintenance 32, item 11): the load it asks, not a stand-in's for the
        // weights here (`topSetLoad`, the thirteenth review of round N: lifted as shown, its
        // back-offs stayed at its own load as lifted).
        const movesBackOffs =
          set.tier === 'top' &&
          entry.backOffDrop !== undefined &&
          values.weight !== null &&
          values.weight !== topSetLoad(set);
        // A top set logged again after its log was taken back keeps the steps the back-offs
        // logged since gave, as a correction does (the eleventh review of round N), and gives
        // back those that read it, logged again as it was (the fifteenth: with no step of its own
        // and at the load it asks, it moved nothing).
        const backOffLogs =
          set.tier === 'top' ? this.backOffLogsOf({ ...session, completed }, entry, isDone) : [];
        if (plan.kind !== 'none' || movesBackOffs || backOffLogs.length > 0) {
          const performed = await this.recalibrate({
            type: 'performance',
            entryId,
            setIndex,
            actualReps: reps,
            actualWeight: values.weight,
            plan,
            ...(backOffLogs.length > 0 ? { backOffLogs } : {}),
          });
          if (performed?.ok) tapped = this.requireSession();
          else if (performed) failed = true;
        }
      }
    }
    // A top set corrected moves its back-offs as the set logged right would have, the step its
    // numbers give included (Maintenance 32, the first and second reviews of round N: a typo's
    // back-offs stayed after the correction, and a grind corrected in took no step).
    const backOffsLeft = entry.sets.filter(
      (candidate) => candidate.tier === 'back-off' && !isDone(entryId, candidate.index),
    ).length;
    if (
      isEdit &&
      !skipped &&
      !held &&
      set.tier === 'top' &&
      entry.backOffDrop !== undefined &&
      backOffsLeft > 0 &&
      values.weight !== null &&
      (earlier?.skipped ||
        earlier?.weight !== values.weight ||
        earlier?.reps !== reps ||
        earlier?.rir !== values.rir)
    ) {
      // The back-offs logged after it keep the steps their logs gave (the sixth review of round N),
      // read against the top set as corrected (the eighth: its old reps gave a back-off's step).
      const backOffLogs = this.backOffLogsOf({ ...session, completed }, entry, isDone);
      const performed = await this.recalibrate({
        type: 'performance',
        entryId,
        setIndex,
        actualReps: reps,
        actualWeight: values.weight,
        plan: this.planAfter(session, entry, set, reps, values, backOffsLeft),
        ...(backOffLogs.length > 0 ? { backOffLogs } : {}),
      });
      if (performed?.ok) tapped = this.requireSession();
      else if (performed) failed = true;
    }
    if (set.kind === 'working' && !skipped) this.settleDropSet(entryId);
    if (set.kind === 'working' && !failed) await this.settleStart(tapped);
  }

  /**
   * What a logged set keeps of a reserve check (Maintenance 27, item 43): the numbers, on the set
   * today's check is on (or one that was a check when first logged), never on a skip. A correction
   * that brings none keeps the numbers it had.
   */
  private reserveCheckOf(
    entryId: string,
    setIndex: number,
    values: SetValues,
    skipped: boolean,
    checkSet: ReserveCheckSet | null,
    earlier: CompletedSet | null,
  ): { reserveCheck?: ReserveCheckLog } {
    if (skipped) return {};
    const onCheck =
      earlier?.reserveCheck !== undefined ||
      (checkSet?.entryId === entryId && checkSet.setIndex === setIndex);
    if (!onCheck) return {};
    const typed = values.reserveCheck;
    if (!typed) return earlier?.reserveCheck ? { reserveCheck: earlier.reserveCheck } : {};
    const style = this.state.profile ? resolveStyle(this.state.profile) : undefined;
    return {
      reserveCheck: {
        total: Math.max(0, Math.min(200, Math.round(typed.total))),
        ...(typed.failedEarly ? { failedEarly: true } : {}),
        ...(typed.stopped ? { stopped: true } : {}),
        ...(style ? { style } : {}),
      },
    };
  }

  /**
   * The reserve the plan asks for an entry's lift and role today, before the day's settings: of a
   * top set, the top set's (Maintenance 32, item 11).
   */
  private planRirFor(entry: WorkoutEntry, set: SetPrescription): number | undefined {
    const exercise = getExercise(entry.exerciseId);
    const profile = this.state.profile;
    if (!exercise || !profile) return undefined;
    const rir = prescribeFor(exercise, entry.role, profile, this.state.readHistory).rir;
    return set.tier === 'top' ? topSetRir(rir) : rir;
  }

  /**
   * How the workout started (Maintenance 26, the owner's item 42, docs/research/bad-start.md): when
   * the first two lifts that can be judged both fell well short, the rest is rebuilt with a low
   * check-in's treatment; when an undo or a correction takes that back, without it. A change the
   * lifter took back stays taken back while the start reads the same, and one that could not be
   * made is not tried again for the same reading (the review of item 42). `tapped` is the session
   * just after the same tap's own change: told with this one, and taken back with it.
   */
  private async settleStart(tapped: WorkoutSession | null = null): Promise<void> {
    const session = this.state.session;
    if (!session || session.status === 'preview' || session.status === 'completed') return;
    const reading = this.readStartOf(session);
    if (!reading || reading.low === Boolean(session.constraints.badStart)) return;
    // A change the lifter took back, or one that could not be made, is not made again: the run
    // reads the start again as it begins and checks both (the fourth pass of item 42).
    const key = startKey(reading);
    const result = await this.recalibrate({
      type: 'bad-start',
      low: reading.low,
      lifts: reading.lifts,
    });
    // A run on a workout discarded meanwhile gives nothing back (`runCalibration`).
    const made = this.state.session;
    // A change that could not be made is kept with the session: not tried again on every later
    // set while the start reads the same, and a new session reads its own (the re-check of 42).
    if (result && !result.ok && made) {
      this.setSession({ ...made, startFailed: key });
      return;
    }
    if (!result?.ok || !tapped || !made?.lastSummary || !tapped.lastSummary) return;
    // Told with the set's own change only when nothing ran between them: Undo takes back both,
    // and never a third (the third pass).
    if (made.previous?.workout !== tapped.workout) return;
    this.setSession({
      ...made,
      lastSummary: {
        ...made.lastSummary,
        headline: `${made.lastSummary.headline} Also from this set: ${tapped.lastSummary.headline}`,
      },
      lastChanges: [...tapped.lastChanges, ...made.lastChanges],
      previous: tapped.previous,
    });
  }

  /** How a session's workout started (`readStart`), each lift read against the plan's reserve. */
  private readStartOf(session: WorkoutSession): StartReading | null {
    const profile = this.state.profile;
    if (!profile) return null;
    // The estimate kept beside the read log, the one every rule reads (the third review of
    // Maintenance 33).
    const estimate = this.state.readEstimate;
    // A check set's measured reserve, whatever the estimate; the error only where one is in force.
    const sets = session.completed.sets.map((done) => {
      const rir = readLoggedReserve(done, estimate);
      return rir === done.rir ? done : { ...done, rir };
    });
    // The log as the rules read it, as the coach and the Plan screen read it (the first review of
    // Maintenance 33).
    return readStart(session.workout.blocks, sets, {
      profile,
      history: this.state.readHistory,
      readiness: session.constraints.readiness,
      checkInAfterStart: session.constraints.checkInAfterStart === true,
      madeAt: checkInDayOf(session),
      resets: this.state.learnedResets,
    });
  }

  /**
   * Once the last working set of an exercise is logged, its drop set takes a
   * load from the weight actually lifted. Until then the drop set carries no
   * load of its own, so it can never come out heavier than the sets before it.
   */
  private settleDropSet(entryId: string): void {
    const session = this.requireSession();
    const entry = allEntries(session.workout.blocks).find((candidate) => candidate.id === entryId);
    if (!entry) return;
    const isDone = this.isDoneFor(session);
    const drop = pendingDropSet(entry, isDone);
    if (!drop) return;
    const workingLeft = entry.sets.some(
      (candidate) => candidate.kind === 'working' && !isDone(entry.id, candidate.index),
    );
    if (workingLeft) return;
    const lifted = session.completed.sets
      .filter((done) => done.entryId === entryId && done.kind === 'working' && !done.skipped)
      .sort((a, b) => a.setIndex - b.setIndex);
    const last = lifted[lifted.length - 1];
    if (!last || last.weight === null || last.weight <= 0) return;
    const exercise = getExercise(entry.exerciseId);
    const units = this.state.profile?.units ?? 'lb';
    const loading = exercise
      ? loadingFor(this.currentLocation()?.loading, session.loading, exercise, units)
      : null;
    const dropped = dropSetWeight(last.weight, loading?.step ?? 5);
    const weight = loading ? fitWeight(dropped, loading) : dropped;
    if (drop.targetWeight === weight) return;
    this.setSession({
      ...session,
      workout: {
        ...session.workout,
        blocks: withDropWeight(session.workout.blocks, entryId, weight),
      },
    });
  }

  /**
   * Skips what is left of an exercise. With nothing logged the engine removes
   * it and rebalances the session. With something logged the logged sets stay,
   * the rest are recorded as skipped so the record shows the exercise was cut
   * short, and nothing is removed, so no logged work is ever at risk.
   */
  async skipExercise(
    entryId: string,
  ): Promise<{ kind: 'removed' | 'trimmed' | 'unchanged'; skippedSets: number; name: string }> {
    const session = this.requireSession();
    const entry = allEntries(session.workout.blocks).find((candidate) => candidate.id === entryId);
    if (!entry) throw new Error('That exercise is no longer in the workout.');
    const name = requireExercise(entry.exerciseId).name;
    const logged = session.completed.sets.some((done) => done.entryId === entryId);
    if (!logged) {
      // Removed only when the change was made: one that failed, or was left, says why on its own
      // (the seventh pass of item 42).
      const result = await this.recalibrate({ type: 'skip', entryId });
      return { kind: result?.ok ? 'removed' : 'unchanged', skippedSets: 0, name };
    }
    const isDone = this.isDoneFor(session);
    const remaining = entry.sets.filter((set) => !isDone(entry.id, set.index));
    if (remaining.length === 0) {
      throw new Error(`Every set of ${name} is already logged. Edit a set from its row instead.`);
    }
    this.markSkipped(
      session,
      entryId,
      entry.exerciseId,
      remaining.map((set) => ({ index: set.index, kind: set.kind })),
    );
    return { kind: 'trimmed', skippedSets: remaining.length, name };
  }

  private markSkipped(
    session: WorkoutSession,
    entryId: string,
    exerciseId: string,
    targets: readonly { index: number; kind: CompletedSet['kind'] }[],
  ): void {
    if (targets.length === 0) return;
    const sets = [
      ...session.completed.sets,
      ...targets.map((set) => ({
        entryId,
        exerciseId,
        setIndex: set.index,
        kind: set.kind,
        reps: 0,
        weight: null,
        rir: null,
        completedAt: this.now(),
        skipped: true,
      })),
    ];
    const keys = new Set(sets.map((c) => `${c.entryId}:${c.setIndex}`));
    const next = currentPosition(session.workout, (id, index) => keys.has(`${id}:${index}`));
    this.setSession({
      ...session,
      completed: { ...session.completed, sets, currentEntryId: next?.entryId ?? null },
      rest: null,
      hold: null,
    });
  }

  /** A skipped set is done for planning and carries no work. */
  skipSet(entryId: string, setIndex: number): void {
    const session = this.requireSession();
    if (session.status === 'preview' || session.status === 'completed') return;
    const entry = allEntries(session.workout.blocks).find((candidate) => candidate.id === entryId);
    const set = entry?.sets.find((candidate) => candidate.index === setIndex);
    if (!entry || !set) return;
    if (session.completed.sets.some((c) => c.entryId === entryId && c.setIndex === setIndex))
      return;
    this.markSkipped(session, entryId, entry.exerciseId, [set]);
  }

  /** Skips every remaining ramp set of an exercise; ramp sets never count as work. */
  skipWarmup(entryId: string): void {
    const session = this.requireSession();
    const entry = allEntries(session.workout.blocks).find((candidate) => candidate.id === entryId);
    if (!entry || session.status === 'preview' || session.status === 'completed') return;
    const keys = doneKeys(session.completed);
    const pending = entry.sets.filter(
      (set) => set.kind === 'warmup' && !keys.has(`${entryId}:${set.index}`),
    );
    this.markSkipped(session, entryId, entry.exerciseId, pending);
  }

  /**
   * The workout with the day's floor laid again over the sets still to come (`floorLaidAgain`): a
   * log taken back here, outside the engine, brings its set back to do at the floor, and no drop set
   * on a day with none (the fifth review of Maintenance 33).
   */
  private underDayFloor(session: WorkoutSession, workout: GeneratedWorkout): GeneratedWorkout {
    const profile = this.state.profile;
    if (!profile) return workout;
    return floorLaidAgain(workout, {
      profile,
      location: this.currentLocation(),
      loading: session.loading,
      completed: session.completed,
      constraints: session.constraints,
    });
  }

  /** Removes the most recently logged set and cancels its rest. */
  undoLastSet(): void {
    const session = this.requireSession();
    const undone = session.completed.sets.at(-1);
    if (!undone) return;
    const sets = session.completed.sets.slice(0, -1);
    const keys = new Set(sets.map((c) => `${c.entryId}:${c.setIndex}`));
    const isDone = (id: string, index: number) => keys.has(`${id}:${index}`);
    const next = currentPosition(session.workout, isDone);
    // The back-offs replayed from the logs left standing (the eighth review of round N).
    const left = { ...session, completed: { ...session.completed, sets } };
    this.setSession({
      ...session,
      workout: this.underDayFloor(left, this.backOffsAsPlanned(left, undone, isDone)),
      completed: { ...session.completed, sets, currentEntryId: next?.entryId ?? null },
      ...withoutRestTaps(session, undone),
      rest: null,
      hold: null,
    });
    void this.settleStart();
  }

  /** Removes one logged set (from an inline correction). */
  deleteLoggedSet(entryId: string, setIndex: number): void {
    const session = this.requireSession();
    const sets = session.completed.sets.filter(
      (c) => !(c.entryId === entryId && c.setIndex === setIndex),
    );
    if (sets.length === session.completed.sets.length) return;
    const keys = new Set(sets.map((c) => `${c.entryId}:${c.setIndex}`));
    const isDone = (id: string, index: number) => keys.has(`${id}:${index}`);
    const next = currentPosition(session.workout, isDone);
    const hold = session.hold;
    // The back-offs replayed from the logs left standing (the eighth review of round N).
    const left = { ...session, completed: { ...session.completed, sets } };
    this.setSession({
      ...session,
      workout: this.underDayFloor(
        left,
        this.backOffsAsPlanned(left, { entryId, setIndex }, isDone),
      ),
      completed: { ...session.completed, sets, currentEntryId: next?.entryId ?? null },
      ...withoutRestTaps(session, { entryId, setIndex }),
      // A countdown stays only while its set is still the one in front of the lifter.
      hold: hold && next?.entryId === hold.entryId && next.setIndex === hold.setIndex ? hold : null,
    });
    void this.settleStart();
  }

  /**
   * What the sets still to come of a lift do after a set logged with these numbers: its reserve as
   * the rules read it, through the lifter's checked error where it covers the set (Maintenance 27,
   * item 43), against the lift's earlier sets today.
   */
  private planAfter(
    session: WorkoutSession,
    entry: WorkoutEntry,
    set: SetPrescription,
    reps: number,
    values: SetValues,
    remaining: number,
  ): AutoregulationPlan {
    const exercise = getExercise(entry.exerciseId);
    const estimate = this.reserveReadOf(this.state);
    // On top set plus back-offs a set logged with no weight is read as lifted at the load it asks, as
    // every replay of the back-offs reads it (`backOffLoadAfter`, `owedBackOffLoads`; the sixteenth
    // review of round N: read with none, a top set gave no step that a refit then gave, and a
    // back-off took the back-offs after it off the top set's reps).
    const asLifted = (prescribed: SetPrescription, weight: number | null) =>
      weight ??
      (prescribed.tier === 'top'
        ? topSetLoad(prescribed)
        : prescribed.tier === 'back-off'
          ? prescribed.targetWeight
          : null);
    const earlier = session.completed.sets
      .filter(
        (candidate) =>
          candidate.entryId === entry.id &&
          candidate.kind === 'working' &&
          !candidate.skipped &&
          candidate.setIndex < set.index,
      )
      .sort((a, b) => a.setIndex - b.setIndex)
      .map((candidate) => {
        const prescribed = entry.sets.find((each) => each.index === candidate.setIndex) ?? set;
        return outcomeFor(prescribed, {
          reps: candidate.reps,
          rir:
            measuredReserve(candidate) ??
            readReserve(exercise, candidate.reps, candidate.rir ?? null, estimate),
          weight: asLifted(prescribed, candidate.weight ?? null),
        });
      });
    const units = this.state.profile?.units ?? 'lb';
    return autoregulate({
      set: outcomeFor(set, {
        reps,
        rir:
          measuredReserve({ reps, reserveCheck: values.reserveCheck }) ??
          readReserve(exercise, reps, values.rir, estimate),
        weight: asLifted(set, values.weight),
      }),
      earlier,
      step: exercise
        ? loadingFor(this.currentLocation()?.loading, session.loading, exercise, units).step
        : 5,
      remaining,
      setNumber: earlier.length + 1,
      units,
    });
  }

  /**
   * The workout with a lift's back-offs back where the plan has them, when the log of its top set
   * is taken back (an undo, a delete, a correction to a skip): nothing of that log stays on them
   * (Maintenance 32, the second review of round N); or where its top set as it now stands puts them,
   * when a back-off's log is (the third review). See `backOffsAsLogged`.
   */
  private backOffsAsPlanned(
    session: WorkoutSession,
    taken: Pick<CompletedSet, 'entryId' | 'setIndex'> | undefined,
    isDone: (entryId: string, setIndex: number) => boolean,
  ): GeneratedWorkout {
    if (!taken) return session.workout;
    const entry = allEntries(session.workout.blocks).find(
      (candidate) => candidate.id === taken.entryId,
    );
    const set = entry?.sets.find((candidate) => candidate.index === taken.setIndex);
    if (!entry || (set?.tier !== 'top' && set?.tier !== 'back-off')) return session.workout;
    return this.backOffsAsLogged(session, entry, isDone);
  }

  /**
   * The workout with a lift's back-offs not logged where its logs as they stand put them, one rule
   * for a log taken back or corrected and for an Undo, which takes back a change and never a log
   * made since (the thirteenth review of round N: back-offs worked out for an older state of the
   * top set's log came back over it as lifted). From a weight the back-offs took by hand (the eighth
   * and ninth reviews: put back at the top set's load, or kept at a slip's step); off the top set as
   * lifted, the step its log gave them kept (the third review); off the load it asks while it is
   * still to come, or skipped, which is no top set lifted (`topSetLoad`). Each back-off still logged
   * moves the ones after it as its log did (the fourth and sixth reviews), capped as every replay of
   * them is (`backOffCap`, the tenth to twelfth reviews), at their own reps (`ownRepsOf`).
   */
  private backOffsAsLogged(
    session: WorkoutSession,
    entry: WorkoutEntry,
    isDone: (entryId: string, setIndex: number) => boolean,
  ): GeneratedWorkout {
    const exercise = getExercise(entry.exerciseId);
    const top = entry.sets.find((candidate) => candidate.tier === 'top');
    if (!exercise || !top || entry.backOffDrop === undefined) return session.workout;
    const units = this.state.profile?.units ?? 'lb';
    const loading = loadingFor(this.currentLocation()?.loading, session.loading, exercise, units);
    const load = { step: loading.step, floor: barWeightFor(exercise, units), loading };
    const topLog = this.topLogOf(session, entry, top);
    const options = {
      ...load,
      top: backOffCap(top, topLog),
      handReps: entry.manual?.reps === true,
    };
    const own = entry.manual?.backOffs;
    if (own !== undefined) {
      return this.withBackOffSets(
        session.workout,
        entry.id,
        backOffsReplayed(entry.sets, own, this.backOffLogOf(session, entry, isDone), {
          ...options,
          own,
        }),
      );
    }
    const lifted = topLog && !topLog.skipped ? topLog : undefined;
    const asks = topSetLoad(top);
    const weight = lifted
      ? backOffLoadAfter(
          top,
          { reps: lifted.reps, rir: lifted.rir, weight: lifted.weight },
          entry.backOffDrop,
          load,
          this.planAfter(
            session,
            entry,
            top,
            lifted.reps,
            { weight: lifted.weight, reps: lifted.reps, rir: lifted.rir },
            1,
          ),
        )
      : asks === null
        ? null
        : backOffLoad(asks, entry.backOffDrop, load);
    if (weight === null) return session.workout;
    return this.withBackOffSets(
      session.workout,
      entry.id,
      backOffsReplayed(entry.sets, weight, this.backOffLogOf(session, entry, isDone), options),
    );
  }

  /** A lift's back-offs still logged, each with the step its log gave the ones after it. */
  private backOffLogsOf(
    session: WorkoutSession,
    entry: WorkoutEntry,
    isDone: (entryId: string, setIndex: number) => boolean,
  ): { setIndex: number; weight: number | null; plan: AutoregulationPlan }[] {
    const logOf = this.backOffLogOf(session, entry, isDone);
    return entry.sets.flatMap((each) => {
      const log = each.tier === 'back-off' ? logOf(each) : null;
      return log ? [{ setIndex: each.index, ...log }] : [];
    });
  }

  /** The log of a lift's top set, a skip included; undefined while it is still to come. */
  private topLogOf(
    session: WorkoutSession,
    entry: WorkoutEntry,
    top: SetPrescription,
  ): CompletedSet | undefined {
    return session.completed.sets.find(
      (candidate) => candidate.entryId === entry.id && candidate.setIndex === top.index,
    );
  }

  /**
   * The load the drop gives a lift's back-offs off its top set as lifted (`backOffAt`), with the
   * weights the place has now; null for none (a top set skipped, or still to come).
   */
  private withBackOffAt(
    workout: GeneratedWorkout,
    entry: WorkoutEntry,
    lifted: number | null,
  ): GeneratedWorkout {
    if (entry.backOffDrop === undefined) return workout;
    const at = lifted === null ? null : this.backOffLoadOf(entry, lifted);
    return {
      ...workout,
      blocks: workout.blocks.map((block) => ({
        ...block,
        entries: block.entries.map((candidate) => {
          if (candidate.id !== entry.id) return candidate;
          const next = { ...candidate };
          if (at === null) delete next.backOffAt;
          else next.backOffAt = at;
          return next;
        }),
      })),
    };
  }

  /** The drop's load off a top set lifted at `top`, onto the weights the place has now. */
  private backOffLoadOf(entry: WorkoutEntry, top: number): number | null {
    const exercise = getExercise(entry.exerciseId);
    const units = this.state.profile?.units ?? 'lb';
    const session = this.state.session;
    if (!exercise || entry.backOffDrop === undefined || !session) return null;
    const loading = loadingFor(this.currentLocation()?.loading, session.loading, exercise, units);
    return backOffLoad(top, entry.backOffDrop, {
      step: loading.step,
      floor: barWeightFor(exercise, units),
      loading,
    });
  }

  /** A workout with one lift's sets as given. */
  private withBackOffSets(
    workout: GeneratedWorkout,
    entryId: string,
    sets: SetPrescription[],
  ): GeneratedWorkout {
    return {
      ...workout,
      blocks: workout.blocks.map((block) => ({
        ...block,
        entries: block.entries.map((candidate) =>
          candidate.id !== entryId ? candidate : { ...candidate, sets },
        ),
      })),
    };
  }

  /**
   * A lift's back-off still logged, as the replay reads it: the weight it was lifted at and the step
   * its log gave the ones after it (`backOffsReplayed`); null for one not logged.
   */
  private backOffLogOf(
    session: WorkoutSession,
    entry: WorkoutEntry,
    isDone: (entryId: string, setIndex: number) => boolean,
  ): (each: SetPrescription) => { weight: number | null; plan: AutoregulationPlan } | null {
    return (each) => {
      if (!isDone(entry.id, each.index)) return null;
      const log = session.completed.sets.find(
        (candidate) =>
          candidate.entryId === entry.id && candidate.setIndex === each.index && !candidate.skipped,
      );
      if (!log) return { weight: null, plan: { kind: 'none' as const, reason: '' } };
      const after = entry.sets.filter(
        (other) =>
          other.kind === 'working' && other.index > each.index && !isDone(entry.id, other.index),
      ).length;
      const values = { weight: log.weight, reps: log.reps, rir: log.rir };
      return {
        weight: log.weight,
        plan: this.planAfter(session, entry, each, log.reps, values, Math.max(1, after)),
      };
    };
  }

  /**
   * The rest a set logged starts: the plan's, and between a lift's own sets the lifter's own seconds
   * on it or off it, where they keep setting them (`ownRest`). Short of time, the plan's.
   */
  private restFor(session: WorkoutSession, at: SetPosition, next: SetPosition | null): number {
    const seconds = restAfter(session.workout, at);
    const block = session.workout.blocks.find((one) =>
      one.entries.some((entry) => entry.id === at.entryId),
    );
    const entry = block?.entries.find((one) => one.id === at.entryId);
    const worked = entry?.sets.find((set) => set.index === at.setIndex)?.kind === 'working';
    const { profile } = this.state;
    if (
      !entry ||
      block?.kind !== 'straight' ||
      !worked ||
      next?.entryId !== entry.id ||
      (profile && isShort(session, profile))
    ) {
      return seconds;
    }
    return ownRest(seconds, entry.exerciseId, entry.role, this.state.readHistory);
  }

  setDraft(entryId: string, draft: SetDraft): void {
    const session = this.requireSession();
    this.setSession({ ...session, drafts: { ...session.drafts, [entryId]: draft } });
  }

  adjustRest(deltaSeconds: number): void {
    const session = this.requireSession();
    const { rest } = session;
    if (!rest) return;
    const next = restLongerBy(rest, deltaSeconds);
    const key = restKey(rest.entryId, rest.setIndex);
    const tapped = (session.restTaps?.[key] ?? 0) + next.seconds - rest.seconds;
    this.setSession({
      ...session,
      rest: next,
      restTaps: { ...session.restTaps, [key]: tapped },
    });
  }

  /**
   * The coach's longer rest, tapped (Maintenance 25): the rest running gets the seconds, and the
   * offer is marked as taken for the set that fell short in the same change, so the button never
   * comes back for that set. Once the rest is over, the rest running is before another lift's set,
   * or a newer set of the lift is logged, nothing changes and the error says why. False when the
   * coach already lengthened this rest: a second tap adds nothing.
   */
  takeCoachRest(
    signal: Pick<CoachSignal, 'source' | 'exerciseId' | 'headline' | 'occasion'>,
    deltaSeconds: number,
  ): boolean {
    const session = this.requireSession();
    const rest = session.rest;
    if (
      !rest ||
      !restRunning(rest, this.now()) ||
      (signal.occasion !== undefined &&
        !restOfferStands(session.workout, session.completed, rest, signal.occasion))
    ) {
      throw new Error('That rest is over: the next set can start.');
    }
    const key = acceptKey(signal);
    // Taken already for this rest (a second tap before the card went): nothing more to add.
    if (
      session.coachAccepted.includes(key) ||
      restLengthened(session.workout, session.completed, rest, session.coachAccepted)
    ) {
      return false;
    }
    this.setSession({
      ...session,
      rest: restLongerBy(rest, deltaSeconds),
      coachAccepted: [...session.coachAccepted, key],
    });
    return true;
  }

  skipRest(): void {
    const session = this.requireSession();
    if (!session.rest) return;
    this.setSession({ ...session, rest: null });
  }

  /**
   * Starts a hold's countdown for a set of a held exercise. Holding means the rest is over, so a
   * running rest ends here; starting again replaces the countdown.
   */
  startHold(entryId: string, setIndex: number, seconds: number): void {
    const session = this.requireSession();
    if (session.status !== 'active') return;
    const entry = allEntries(session.workout.blocks).find((candidate) => candidate.id === entryId);
    if (!entry || !isHold(getExercise(entry.exerciseId))) return;
    if (!entry.sets.some((set) => set.index === setIndex)) return;
    const length = Math.max(1, Math.round(seconds));
    const nowMs = this.nowMs();
    this.setSession({
      ...session,
      rest: null,
      hold: {
        entryId,
        setIndex,
        seconds: length,
        startedAt: this.now(),
        endsAt: new Date(nowMs + length * 1000).toISOString(),
        pausedRemaining: null,
        held: null,
      },
    });
  }

  /** Stops a hold before its end: the seconds held so far become the set's seconds. */
  stopHold(): void {
    const session = this.requireSession();
    const hold = session.hold;
    if (!hold || hold.held !== null) return;
    const nowMs = this.nowMs();
    const left =
      hold.pausedRemaining !== null
        ? hold.pausedRemaining
        : Math.max(0, (Date.parse(hold.endsAt) - nowMs) / 1000);
    const held = Math.max(0, Math.min(hold.seconds, Math.floor(hold.seconds - left)));
    this.setSession({ ...session, hold: { ...hold, pausedRemaining: null, held } });
  }

  /** Per-exercise notes and cue memory, kept with the user's custom content and backed up. */
  async saveExerciseNotes(
    exerciseId: string,
    input: { notes: string; cues: string[] },
  ): Promise<void> {
    const existing = this.state.customInstructions.find((item) => item.exerciseId === exerciseId);
    const record = CustomInstructionSchema.parse({
      id: exerciseId,
      exerciseId,
      setup: existing?.setup ?? [],
      execution: existing?.execution ?? [],
      cues: input.cues.map((cue) => cue.trim()).filter((cue) => cue.length > 0),
      notes: input.notes.trim(),
      updatedAt: this.now(),
    });
    const db = await this.getDatabase();
    const receipt = await putVerified(db, 'customInstructions', record, { now: this.now });
    const customInstructions = [
      ...this.state.customInstructions.filter((item) => item.exerciseId !== exerciseId),
      record,
    ];
    this.setState({
      customInstructions,
      lastReceipt: receipt,
      customCounts: { ...this.state.customCounts, instructions: customInstructions.length },
    });
  }

  /** Saves the durable record (one entry per exercise) and shows the completion summary. */
  async finishWorkout(
    rating: SessionRating | null,
    options: { endedEarly?: boolean } = {},
  ): Promise<CompletionSummary> {
    const session = this.requireSession();
    if (session.status === 'preview') throw new Error('Start the workout before finishing it.');
    if (session.status === 'completed' && session.completion) return session.completion;
    const profile = this.state.profile;
    if (!profile) throw new Error('No profile.');
    const now = this.now();
    const elapsed = elapsedSeconds(session, this.nowMs());
    const record = buildWorkoutRecord(session, {
      now,
      elapsedSeconds: elapsed,
      rating,
      endedEarly: options.endedEarly ?? false,
      // As the top set was lifted (the eleventh review of round N); a session saved before it was
      // kept, at the weights the place has now.
      backOffAt: (entry, top) => entry.backOffAt ?? this.backOffLoadOf(entry, top),
      plannedFrom: { profile, history: this.state.readHistory },
    });
    record.prs = detectPersonalRecords(record, this.state.history, profile.units);
    const db = await this.getDatabase();
    const receipt = await putVerified(db, 'workouts', record, { now: this.now });
    const { history: before } = this.state;
    const read = this.readHistoryOf({ ...this.state, history: [...before, record] });
    const usualSwaps = await this.keepUsualSwaps(read, record);
    this.setState({
      history: parseWorkoutRecords([...before, record]),
      workoutCount: this.state.workoutCount + 1,
      lastReceipt: receipt,
    });
    await this.reconcileCoachRoutes(db, profile, now);
    // The next targets read the log as the rules will: this workout in it (the review of item 47), and
    // the coach's step it was the last session of over.
    const completion = buildCompletion(
      session,
      record,
      profile,
      before,
      this.state.learnedResets,
      this.state.readHistory,
      usualSwaps,
    );
    await this.reconcileCoachFocus(db, record);
    // "Longer would help" taken today: whether the lifter trained longer answers it (Maintenance
    // 34). A workout with nothing logged is no workout of the day, and answers nothing.
    if (this.state.timeOffers.pending && trainedIn(record)) {
      const chosenMinutes = choiceMinutes(
        session.duration,
        profile.schedule.typicalDurationMinutes,
      );
      await this.changeTimeOffers((current) =>
        resolvePending(current, {
          began: record.startedAt,
          trainedMinutes: (record.trainingSeconds ?? 0) / 60,
          chosenMinutes,
        }),
      ).catch(() => undefined);
    }
    this.setSession({
      ...session,
      status: 'completed',
      activeSince: null,
      pausedAt: null,
      rest: null,
      hold: null,
      rating,
      completion,
      completed: { ...session.completed, elapsedSeconds: elapsed },
    });
    this.pendingWork = this.snapshotBackup('workout').then(
      () => undefined,
      () => undefined,
    );
    return completion;
  }

  /**
   * Keeps the swaps this workout made a habit of (docs/research/adaptive-learning.md, Your own
   * changes), as one the lifter says to keep: the Plan tab shows each and stops it, and so does
   * swapping the plan's own lift back in. Gives those saved; one that could not be is found again
   * with its next swap by hand.
   */
  private async keepUsualSwaps(
    read: readonly WorkoutHistoryRecord[],
    record: WorkoutHistoryRecord,
  ): Promise<{ from: string; to: string; times: number }[]> {
    const usual = swapsToKeep(read, record, this.activeSwaps(), this.favourites());
    const ended = swapsToEnd(read, record, this.activeSwaps(), this.now());
    if (usual.length === 0 && ended.length === 0) return [];
    const { saved } = await this.changeSwaps((current) =>
      usual.reduce(
        (swaps, { from, to }) =>
          withSwap(swaps, from, to, this.now(), { weeks: RULES.ownSwapWeeks.value }),
        ended.reduce(withoutSwap, [...current]),
      ),
    );
    return saved ? usual : [];
  }

  /** Saves today's workout to reuse later; the saved copy is a plain snapshot. */
  async saveCurrentWorkout(name: string): Promise<SavedWorkout> {
    const session = this.requireSession();
    const trimmed = name.trim();
    if (!trimmed) throw new Error('Give the workout a name.');
    const own = offPlanSpec(session.constraints, session.workout);
    const saved: SavedWorkout = {
      id: `saved-${this.now().replace(/\D/g, '').slice(0, 14)}-${Math.random().toString(36).slice(2, 8)}`,
      name: trimmed.slice(0, 60),
      createdAt: this.now(),
      locationId: session.workout.locationId,
      duration: session.duration,
      // The plan under a hard start's ease, with no marks: the ease of today is no part of a plan
      // for another day (Maintenance 26, the sixth and seventh passes of item 42). Nor is the split's
      // order's line: the order is the week's from today (Maintenance 38, the review).
      workout: withoutOrderLinesIn(planUnderTheEase(this.planWithoutIllness(session))),
      // The catch-up or second workout it was laid out for, so a copy loaded is that plan again (the
      // twenty-third review of round M).
      ...(own ? { catchUp: own } : {}),
      // The day its plan was made, which no rebuild moves (the twenty-sixth review of round M).
      planDay: localDayKey(session.createdAt),
    };
    const db = await this.getDatabase();
    const receipt = await putVerified(db, 'savedWorkouts', saved, { now: this.now });
    this.setState({ savedWorkouts: [saved, ...this.state.savedWorkouts], lastReceipt: receipt });
    return saved;
  }

  /**
   * The plan as a copy keeps it: before the start, on a day an illness holds, the plan was made under
   * its floor, with no layer to give back (`heldToTheDay` lays one under way), so the copy is the plan
   * the day's check-in makes without the illness (the fifth review of Maintenance 33: a copy saved on
   * a head-cold preview kept the head cold for good). Where that cannot be made, the plan as it is.
   */
  private planWithoutIllness(session: WorkoutSession): GeneratedWorkout {
    const readiness = session.constraints.readiness;
    const { profile } = this.state;
    if (session.status !== 'preview' || !profile || illnessOf(readiness) === null || !readiness) {
      return session.workout;
    }
    const well = { ...readiness, jointDiscomfort: [...readiness.jointDiscomfort] };
    delete well.illness;
    try {
      const result = this.engine(
        this.calibrationRequest({ type: 'readiness', readiness: well }, session, profile, 'Saved'),
      );
      return result.ok ? result.workout : session.workout;
    } catch {
      return session.workout;
    }
  }

  async deleteSavedWorkout(id: string): Promise<void> {
    const db = await this.getDatabase();
    await deleteVerified(db, 'savedWorkouts', id);
    this.setState({ savedWorkouts: this.state.savedWorkouts.filter((item) => item.id !== id) });
  }

  /**
   * Starts a fresh preview session from a saved workout; everything after that recalibrates as usual.
   * A copy with nothing left to start today, the day's check-in laid on it, stands in for nothing:
   * today's plan stays as it was (the owner, 2026-10-31: the app chooses the day's one workout, and
   * no button gives it back from an empty copy, as "Full session" did). `'loaded'` when it stands in,
   * `'empty'` when today's plan stays, and null when nothing could be loaded.
   */
  loadSavedWorkout(id: string): 'loaded' | 'empty' | null {
    const saved = this.state.savedWorkouts.find((item) => item.id === id);
    // A plan left open from an earlier day gives way to today's first, so the copy stands in for
    // today's plan with today's choices (the twenty-fifth review of round M: loaded over Friday's
    // plan on Saturday, it kept none of Saturday's offer, its full session no tap away).
    if (saved) this.leaveEarlierDay();
    const session = this.state.session;
    if (!saved || !session || session.status !== 'preview') return null;
    const now = this.now();
    // Made fresh: an exercise stopped on the day it was saved does not come back stopped, and a
    // plan saved before Maintenance 25 says each fitting step once.
    // Its targets were read on the day it was saved: a hard start does not read them (the third
    // pass of item 42).
    // Timed at the lifter's pace as it reads now, not as it read when saved (Maintenance 28, the
    // review of item 4).
    const fresh = planAtPace(
      withDropsToday(
        asSaved(explanationOnce(withoutStops(saved.workout))),
        this.state.readHistory,
        (exercise) =>
          loadingFor(
            this.currentLocation()?.loading,
            session.loading,
            exercise,
            this.state.profile?.units ?? 'lb',
          ),
        this.state.profile?.units ?? 'lb',
      ),
      personalPace(this.state.readHistory, this.state.learnedResets.pace ?? null),
    );
    const physiqueOf = this.state.profile ? physiqueAsked(this.state.profile) : '';
    const workout = {
      ...fresh,
      id: `wk-${localDayKey(now)}-saved-${saved.id}`,
      generatedAt: now,
      // The Physique Goal of today leaves it as it is, whatever the one of its own day did.
      physiqueOf,
      physiqueToday: undefined,
      physiqueStill: physiqueOf ? stillPlain('saved') : undefined,
      recalibration: { version: 1, lastTrigger: null },
      // Its lines about kept swaps say what is true now, not when it was saved; a line of the split's
      // order it was saved with says nothing of the day it is loaded on (Maintenance 38, the review).
      explanation: {
        ...fresh.explanation,
        reasons: withSwapLines(
          withoutOrderLines(fresh.explanation.reasons),
          fresh.blocks,
          this.activeSwaps(),
          this.favourites(),
        ),
      },
    };
    const headline = `Loaded "${saved.name}".`;
    // The day's choices hold through it for every later plan the same day, kept aside: its offer,
    // the full session taken, the plans emptied, and the lifts swapped away, which the loaded plan
    // keeps to as well (the twenty-second review: loaded, begun and discarded, the next plan read
    // none of them).
    const day = dayChoicesOf(session.constraints);
    // Read as itself, on any day: the catch-up or second workout it was saved as, or none (the
    // twenty-third review of round M: given the day's offer, a saved pull day read as the split's
    // day standing in for it, and a saved catch-up was built as the split's day at a rebuild). A
    // second workout is the day trained's: the day its plan was made, while that day is still one
    // trained; on any other it says nothing of a day trained (`secondOnAnotherDay`; the
    // twenty-fifth review: saved the next morning from the plan left on the screen, it was taken
    // for that day's own; the twenty-sixth: rebuilt under way past midnight, its workout's own time
    // read the next day).
    const planDay = saved.planDay ?? localDayKey(saved.workout.generatedAt);
    const trainedDay = planDay === localDayKey(now) && day.catchUp?.kind === 'second';
    const copy =
      saved.catchUp?.kind === 'second' && !trainedDay
        ? secondOnAnotherDay(saved.catchUp, workout)
        : { spec: saved.catchUp ?? null, workout };
    const own = copy.spec;
    const made = createSession(this.baseKey() ?? session.baseKey, copy.workout, now);
    // The day's plans emptied for its own offer are its own, as they are the day's plan's: every
    // rebuild of it finds them, a layout another place lays out included (the twenty-fifth review of
    // round M: the copy taken home laid out whole the split's day the lifter had emptied there). Its
    // lifts back in the layout it is laid out on end that one's mark, as lifts back in a plan do (the
    // twentieth review); a copy with no lift brings none back, its mark kept (the twenty-fourth).
    const offer = own ? offerKey({ catchUp: own }) : null;
    const ofOffer = (plan: EmptiedPlan) => offer !== null && plan.offer === offer;
    const lifts = allEntries(copy.workout.blocks).length > 0;
    const ownMarks = day.emptied.filter(
      (plan) => ofOffer(plan) && !(lifts && plan.layout === copy.workout.templateId),
    );
    const marks = day.emptied.filter((plan) => !ofOffer(plan));
    const loaded: WorkoutSession = {
      ...made,
      constraints: {
        ...made.constraints,
        // The deload week that covers today holds through it, as through every rebuild
        // (Maintenance 23; the twenty-fourth review of round M: a copy loaded in one was planned as
        // in a week without it).
        deload: this.deloadToday(now),
        ...(own ? { catchUp: own } : {}),
        ...(ownMarks.length > 0 ? { emptied: ownMarks.map((plan) => ({ ...plan })) } : {}),
        ...(day.swappedAway.length ? { swappedAway: [...day.swappedAway] } : {}),
        dayChoices: {
          ...(day.catchUp ? { catchUp: day.catchUp } : {}),
          ...(day.fullSession ? { fullSession: true } : {}),
          ...(marks.length > 0 ? { emptied: marks } : {}),
        },
      },
      duration: saved.duration,
      lastSummary: {
        headline,
        details: [
          `Saved ${localDayKey(saved.createdAt)}. Change the length or any exercise and it recalibrates as usual.`,
        ],
        counts: {
          added: 0,
          removed: 0,
          replaced: 0,
          adjusted: 0,
          supersetsAdded: 0,
          supersetsRemoved: 0,
          setsTrimmed: 0,
        },
      },
      log: [
        {
          at: now,
          trigger: 'saved-workout',
          label: 'Saved workout',
          scope: 'full' as const,
          headline,
          durationMs: 0,
        },
      ],
    };
    // The day's check-in holds on it, as on every plan of the day (`withDayCheckIn`); one that leaves
    // it nothing to start leaves today's plan in place (the review of the catch-up decision: a
    // hamstring copy loaded after a sore lower back was told replaced the plan with nothing).
    const checked = this.withDayCheckIn(loaded, session);
    if (allEntries(checked.workout.blocks).length === 0) return 'empty';
    this.setSession(checked);
    return 'loaded';
  }

  /** Leaves the completion surface; the next session is generated from the new history. */
  dismissCompletion(): void {
    const session = this.state.session;
    if (!session || session.status !== 'completed') return;
    clearSession(this.storage);
    this.setState({ session: null });
    // A workout saved with nothing logged is no workout of the day: its day's choices hold for the
    // next plan, as a workout discarded holds them (the twenty-first review of round M: the plans
    // emptied and the full session taken were lost).
    const trained = session.completed.sets.some((set) => set.kind !== 'warmup' && !set.skipped);
    // The day's check-in holds for it whether or not the workout was one (`withDayCheckIn`).
    this.ensureSession(trained ? null : session, session);
  }

  /** Ends the workout without saving anything; a fresh preview is generated as usual. */
  discardWorkout(): void {
    const session = this.state.session;
    if (!session || session.status === 'preview' || session.status === 'completed') return;
    clearSession(this.storage);
    this.setState({ session: null });
    // The full session taken today holds through a workout begun and discarded (the review of M).
    this.ensureSession(session);
  }

  // ---------------------------------------------------------------- custom content

  async addCustomExercise(input: NewCustomExercise): Promise<CustomExercise> {
    const now = this.now();
    const id = `${CUSTOM_ID_PREFIX}${slugify(input.name) || 'exercise'}-${now.replace(/\D/g, '').slice(8, 14)}`;
    const record = CustomExerciseSchema.parse({
      id,
      custom: true,
      name: input.name.trim(),
      primaryMuscles: input.primaryMuscles,
      secondaryMuscles: input.secondaryMuscles ?? [],
      movementPattern: input.movementPattern,
      equipment: input.equipment.length > 0 ? input.equipment : [[]],
      load: input.load,
      notes: input.notes ?? '',
      createdAt: now,
      updatedAt: now,
    });
    const db = await this.getDatabase();
    const receipt = await putVerified(db, 'customExercises', record, { now: this.now });
    const customExercises = [...this.state.customExercises, record];
    registerCustomExercises(customExercises.map(customToCatalogExercise));
    this.setState({
      customExercises,
      lastReceipt: receipt,
      customCounts: { ...this.state.customCounts, exercises: customExercises.length },
    });
    return record;
  }

  /** One user-owned demonstration per exercise; stored inline and backed up. */
  async addCustomMedia(exerciseId: string, media: NewCustomMedia): Promise<CustomMedia> {
    const record = CustomMediaSchema.parse({
      id: exerciseId,
      exerciseId,
      kind: media.kind,
      mimeType: media.mimeType,
      sizeBytes: media.sizeBytes,
      dataUrl: media.dataUrl,
      source: 'user',
      createdAt: this.now(),
    });
    const run = this.mediaWrites.then(async () => {
      const db = await this.getDatabase();
      this.mediaVersion += 1;
      let written = false;
      try {
        const receipt = await putVerified(db, 'customMedia', record, { now: this.now });
        written = true;
        this.setState({ lastReceipt: receipt });
        return record;
      } catch (error) {
        // A put that landed before its check failed: read once more, and the picture picked found
        // there is saved (the eighth pass of item 50: an error was said over it, saved and shown).
        written = await db.get<Identified>('customMedia', exerciseId).then(
          (raw) => structurallyEqual(raw, record),
          () => false,
        );
        if (!written) throw error;
        return record;
      } finally {
        // A picture verified written is one at least, whatever the count can say (the sixth pass:
        // a count that failed after a first pick hid it).
        await this.mediaWritten(db, written ? 1 : 0);
      }
    });
    // The queue keeps no result: a picked file is not held in memory until the next write (the
    // fifth pass of item 50).
    this.mediaWrites = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  /**
   * Every media write ends here, written or not: the count is what the database holds, the second
   * mark is made (a hydrate that began after the first counted before the write: the third pass of
   * item 50), and every picture is read again, so a write that failed part-way never leaves the
   * screen showing what the database no longer has (the fifth pass).
   */
  private async mediaWritten(
    db: Database,
    atLeast = 0,
    /** The exercise whose picture this write removed. */
    removed: string | null = null,
  ): Promise<void> {
    const counted = await db.count('customMedia').catch(() => null);
    const media =
      counted ?? (atLeast > 0 ? Math.max(atLeast, this.state.customCounts.media) : null);
    this.mediaVersion += 1;
    const revision = this.state.customMediaRevision + 1;
    this.setState({
      ...(media !== null ? { customCounts: { ...this.state.customCounts, media } } : {}),
      customMediaRevision: revision,
      ...(removed !== null
        ? { customMediaGone: { ...this.state.customMediaGone, [removed]: revision } }
        : {}),
    });
  }

  async getCustomMedia(exerciseId: string): Promise<CustomMedia | null> {
    const db = await this.getDatabase();
    const raw = await db.get<Identified>('customMedia', exerciseId);
    if (!raw) return null;
    const parsed = CustomMediaSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  }

  /** Removes the user's demonstration for an exercise; the placeholder returns. */
  deleteCustomMedia(exerciseId: string): Promise<void> {
    const run = this.mediaWrites.then(async () => {
      const db = await this.getDatabase();
      // One already gone (another window, a removal that failed after it landed) is removed again,
      // harmlessly, and the screen is brought up to date (the fifth pass of item 50).
      this.mediaVersion += 1;
      let gone = false;
      try {
        await deleteVerified(db, 'customMedia', exerciseId);
        gone = true;
      } catch (error) {
        // A delete that landed before its check failed: read once more, and none found is removed
        // (the eighth pass of item 50: the store, not each screen, says what the write did).
        gone = await db.get<Identified>('customMedia', exerciseId).then(
          (raw) => raw === undefined,
          () => false,
        );
        if (!gone) throw error;
      } finally {
        await this.mediaWritten(db, 0, gone ? exerciseId : null);
      }
    });
    this.mediaWrites = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  // ---------------------------------------------------------------- durable data

  async saveProfile(profile: UserProfile, options: { back?: boolean } = {}): Promise<SaveReceipt> {
    const previous = this.state.profile;
    const next = alignLegacyStyle(
      normalizeProfile(UserProfileSchema.parse({ ...profile, updatedAt: this.now() })),
    );
    const db = await this.getDatabase();
    const receipt = await putVerified(db, 'profile', next, { now: this.now });
    this.setState({ profile: next, lastReceipt: receipt, error: null });
    // A change of the sessions a week or the days (Maintenance 36): the schedule watch's record,
    // whichever way the change came. One that cannot be written leaves the watch quiet: the
    // schedule is then no longer the one its last record made.
    if (previous && scheduleMoved(previous.schedule, next.schedule)) {
      await this.recordScheduleMove(previous.schedule, next.schedule, options.back === true).catch(
        () => undefined,
      );
    }
    if (!this.state.session) {
      this.ensureSession();
      return receipt;
    }
    const trigger = previous ? profileTrigger(previous, next) : null;
    if (trigger && this.state.session.status !== 'completed') {
      // A new place: a weight carried on the dial that it cannot make goes before the rebuild,
      // as with a change of weights (Maintenance 23).
      if (trigger.type === 'location') this.dropUnloadableDrafts();
      await this.recalibrate(trigger);
    } else this.syncSessionKey();
    return receipt;
  }

  /**
   * Records what a place can load for one exercise, or its dumbbells or plates,
   * and re-fits the session's loads to it. Nothing else in the session moves.
   */
  async saveLoading(locationId: string, key: string, spec: LoadingSpec | null): Promise<void> {
    await this.saveLoadings(locationId, { [key]: spec });
  }

  /**
   * Records several of a place's loading records in one save, as a machine's switch between its
   * pin stack and plates does for every exercise done on it (Maintenance 30), and re-fits the
   * session's loads to them. A null removes that record.
   */
  async saveLoadings(
    locationId: string,
    specs: Readonly<Record<string, LoadingSpec | null>>,
  ): Promise<void> {
    const parsed = Object.entries(specs).map(
      ([key, spec]) => [key, spec ? LoadingSpecSchema.parse(spec) : null] as const,
    );
    await this.writePlace(locationId, (location) => {
      if (!location) throw new Error('That place is no longer saved.');
      const loading = { ...location.loading };
      for (const [key, spec] of parsed) {
        if (spec) loading[key] = spec;
        else delete loading[key];
      }
      return { ...location, loading };
    });
    // As any place's save does when its equipment stays: the plan keeps its key.
    this.syncSessionKey();
    const session = this.state.session;
    if (
      session &&
      session.status !== 'completed' &&
      this.state.profile?.currentLocationId === locationId
    ) {
      // Before the rebuild, so the dial the rebuild brings up starts from the refitted target.
      this.dropUnloadableDrafts();
      await this.recalibrate({ type: 'loading' });
    }
  }

  /** Plates that are not around today; the session re-fits its loads and its plate lines. */
  async setMissingPlates(plates: readonly number[]): Promise<void> {
    const session = this.requireSession();
    const missingPlates = [...new Set(plates)].sort((a, b) => b - a);
    this.setSession({ ...session, loading: { ...session.loading, missingPlates } });
    if (session.status !== 'completed') {
      this.dropUnloadableDrafts();
      await this.recalibrate({ type: 'loading' });
    }
  }

  /**
   * The dial starts the next set from the weight the last one used. When the weights here
   * change and cannot make that weight any more, it starts from the refitted target instead.
   */
  private dropUnloadableDrafts(): void {
    const session = this.state.session;
    const units = this.state.profile?.units;
    if (!session || !units) return;
    const drafts = { ...session.drafts };
    let dropped = false;
    for (const [entryId, draft] of Object.entries(drafts)) {
      if (draft.weight === null) continue;
      const entry = allEntries(session.workout.blocks).find(
        (candidate) => candidate.id === entryId,
      );
      if (!entry) continue;
      const exercise = requireExercise(entry.exerciseId);
      const available = loadingFor(
        this.currentLocation()?.loading,
        session.loading,
        exercise,
        units,
      ).available;
      const weight = draft.weight;
      if (available === null || available.some((each) => Math.abs(each - weight) < 1e-6)) continue;
      delete drafts[entryId];
      dropped = true;
    }
    if (dropped) this.setSession({ ...session, drafts });
  }

  /**
   * Saves a place. With `keepLoading`, what it can load stays as stored when the write lands: the
   * caller edits its other details only (Settings' autosave, Maintenance 30).
   */
  async saveLocation(
    location: LocationProfile,
    options: { keepLoading?: boolean } = {},
  ): Promise<SaveReceipt> {
    const { receipt, previous, next } = await this.writePlace(location.id, (stored) =>
      options.keepLoading && stored ? { ...location, loading: stored.loading } : location,
    );
    const isCurrent = this.state.profile?.currentLocationId === next.id;
    if (
      isCurrent &&
      this.state.session &&
      this.state.session.status !== 'completed' &&
      previous &&
      !sameEquipment(previous.equipment, next.equipment)
    ) {
      await this.recalibrate({ type: 'equipment' });
    } else {
      this.syncSessionKey();
    }
    return receipt;
  }

  /**
   * Writes one place, after any write to a place under way: `change` gets the place as stored once
   * that write has landed (none for a new place) and returns what to save.
   */
  private writePlace(
    id: string,
    change: (stored: LocationProfile | undefined) => LocationProfile,
  ): Promise<{
    receipt: SaveReceipt;
    previous: LocationProfile | undefined;
    next: LocationProfile;
  }> {
    return this.afterPlaceWrites(async () => {
      const previous = this.state.locations.find((candidate) => candidate.id === id);
      const next = LocationProfileSchema.parse({ ...change(previous), updatedAt: this.now() });
      const db = await this.getDatabase();
      const receipt = await putVerified(db, 'locations', next, { now: this.now });
      const others = this.state.locations.filter((candidate) => candidate.id !== next.id);
      this.setState({ locations: sortLocations([...others, next]), lastReceipt: receipt });
      return { receipt, previous, next };
    });
  }

  /** Runs one place write or deletion after those before it; a failed one never holds up the next. */
  private afterPlaceWrites<T>(work: () => Promise<T>): Promise<T> {
    const run = this.placeWrites.then(work);
    this.placeWrites = run.catch(() => undefined);
    return run;
  }

  /** Home can never be deleted; deleting the current location falls back to Home. */
  async deleteLocation(id: string): Promise<void> {
    if (id === HOME_LOCATION_ID) {
      throw new Error('The Home location cannot be deleted.');
    }
    const db = await this.getDatabase();
    // Not while the first walk after a clearing is pending: the place may be the owner's own,
    // coming back, and its barcode, which the cloud copy never holds, would go for good (the
    // tenth review's fifth re-check).
    const birth = await readDatabaseBirth(db).catch(() => ({ at: null, walkedAt: null }));
    if (this.state.cloud.configured && birth.at !== null && birth.walkedAt === null) {
      throw new Error(
        'Your places are still coming back from the cloud copy: remove a place once that is done.',
      );
    }
    // Its barcode goes with it, from both copies, whether or not this window's list shows one
    // (another window may have saved it), and first: a barcode that cannot be removed keeps its
    // place, so Delete again is a real retry. Both under the barcode lock, so a save in another
    // window comes before (and goes with the place) or finds the place gone (the re-checks).
    // After any place write under way, and before any made later: a weights save read before the
    // place went can never write it back (the third re-check of Maintenance 30).
    await this.afterPlaceWrites(async () => {
      await this.withBarcodeLock(async () => {
        await this.removeBarcodeNow(db, id);
        await deleteVerified(db, 'locations', id);
      });
      const locations = this.state.locations.filter((location) => location.id !== id);
      this.setState({ locations });
    });
    if (this.state.barcodeSheet === id) this.setState({ barcodeSheet: null });
    if (this.state.profile?.currentLocationId === id) {
      await this.saveProfile({ ...this.state.profile, currentLocationId: HOME_LOCATION_ID });
    }
  }

  /**
   * Runs a barcode change, or the second copy's upkeep, alone: after the one before it in this
   * window and, where the browser has Web Locks, never beside one in another window of the app.
   * Each reads the database and the second copy inside, so none writes from a read another has
   * overtaken (the tenth review's re-check: a reload put a code-only copy over a picture saved
   * while it ran, and wrote a barcode removed meanwhile back into the second copy).
   */
  private withBarcodeLock<T>(work: () => Promise<T>): Promise<T> {
    const locks: LockManager | undefined =
      typeof navigator === 'undefined' ? undefined : navigator.locks;
    const run = async (): Promise<T> => {
      if (!locks) return work();
      let started = false;
      let result!: T;
      try {
        await locks.request(BARCODE_LOCK, async () => {
          started = true;
          result = await work();
        });
      } catch (error) {
        if (started) throw error;
        // No lock to be had here: this window's own queue still keeps its changes in order.
        return work();
      }
      return result;
    };
    const next = this.barcodeQueue.then(run, run);
    this.barcodeQueue = next.catch(() => undefined);
    return next;
  }

  /**
   * Brings back each barcode the database lost from the phone's second copy, then makes the
   * second copy hold every barcode the database holds, one entry at a time (Maintenance 25). A
   * barcode whose write back fails stays in the second copy and shows this open (the tenth review:
   * the rewrite used to drop it). It reads both copies under the barcode lock, never from the
   * opening's earlier read: a barcode saved since is in the database, not lost.
   */
  private async reconcileBarcodes(
    db: Database,
    read: PlaceBarcode[],
  ): Promise<{ all: PlaceBarcode[]; restored: string[] }> {
    return this.withBarcodeLock(() => this.reconcileBarcodesNow(db, read));
  }

  private async reconcileBarcodesNow(
    db: Database,
    read: PlaceBarcode[],
  ): Promise<{ all: PlaceBarcode[]; restored: string[] }> {
    try {
      const held = parsePlaceBarcodes(await db.getAll<Identified>('device'));
      const ids = new Set(held.map((barcode) => barcode.id));
      const lost = readBarcodeMirror(this.storage).filter((barcode) => !ids.has(barcode.id));
      const restored: PlaceBarcode[] = [];
      const unrestored: PlaceBarcode[] = [];
      for (const barcode of lost) {
        try {
          await putVerified(db, 'device', barcode, { now: this.now });
          restored.push(barcode);
        } catch {
          unrestored.push(barcode);
        }
      }
      // The database as it is now, the barcodes brought back included.
      const current = parsePlaceBarcodes(await db.getAll<Identified>('device'));
      for (const barcode of current) keepInMirror(this.storage, barcode);
      // A barcode whose write back failed keeps its entry, so the next open tries again.
      const currentIds = new Set(current.map((barcode) => barcode.id));
      for (const barcode of current) this.shrinkForMirror(barcode);
      return {
        all: [...current, ...unrestored.filter((barcode) => !currentIds.has(barcode.id))],
        restored: restored.map((barcode) => barcode.id).filter((id) => currentIds.has(id)),
      };
    } catch {
      // A second copy that cannot be read or healed never stops the app opening.
      return { all: read, restored: [] };
    }
  }

  /** A place's barcode as the database holds it now, read inside the barcode lock. */
  private async storedBarcode(db: Database, id: string): Promise<PlaceBarcode | undefined> {
    const raw = await db.get<Identified>('device', id);
    return raw ? parsePlaceBarcodes([raw])[0] : undefined;
  }

  /**
   * Shows a place's barcode as stored: replaced in the list, added, or taken out of it, with what
   * the second copy holds of it (the cloud card reads that).
   */
  private showBarcode(locationId: string, barcode: PlaceBarcode | undefined): void {
    const listed = this.state.barcodes.some((item) => item.locationId === locationId);
    if (!barcode && !listed) return;
    this.barcodesVersion += 1;
    const barcodes = barcode
      ? listed
        ? this.state.barcodes.map((item) => (item.locationId === locationId ? barcode : item))
        : [...this.state.barcodes, barcode]
      : this.state.barcodes.filter((item) => item.locationId !== locationId);
    const id = barcodeIdFor(locationId);
    const barcodeCopies = { ...this.state.barcodeCopies };
    if (barcode) barcodeCopies[id] = mirrorCopyOf(this.storage, barcode);
    else delete barcodeCopies[id];
    this.setState({ barcodes, barcodeCopies });
  }

  /** What the second copy holds of each barcode, read back now. */
  private copiesOf(barcodes: readonly PlaceBarcode[]): Record<string, MirrorCopy> {
    return Object.fromEntries(
      barcodes.map((barcode) => [barcode.id, mirrorCopyOf(this.storage, barcode)]),
    );
  }

  /** The picture the second copy keeps for this very version of a barcode, if any. */
  private mirroredImage(barcode: PlaceBarcode): MirrorPicture | undefined {
    const kept = readBarcodeMirror(this.storage).find((item) => item.id === barcode.id);
    return kept && kept.updatedAt === barcode.updatedAt ? kept.image : undefined;
  }

  /** Keeps one barcode's entry in the second copy, the others as they are, and says what stuck. */
  private keepBarcodeCopy(barcode: PlaceBarcode, smaller?: MirrorPicture): void {
    const copy = keepInMirror(this.storage, barcode, smaller);
    if (this.state.barcodeCopies[barcode.id] !== copy) {
      this.setState({ barcodeCopies: { ...this.state.barcodeCopies, [barcode.id]: copy } });
    }
  }

  /**
   * Makes a smaller copy of a big picture for the second copy, in the background, and keeps it
   * only for the barcode as the database still holds it (not the screen's list, which the app
   * opening may not have filled yet: the tenth review).
   */
  private shrinkForMirror(barcode: PlaceBarcode): void {
    const picture = barcode.image;
    if (!this.shrinkPicture || !picture || picture.dataUrl.length <= MIRROR_PICTURE_MAX) return;
    if (mirrorCopyOf(this.storage, barcode) === 'picture') return;
    const shrink = this.shrinkPicture;
    const work = (async () => {
      const copy = await shrink(picture).catch(() => null);
      if (!copy) return;
      const db = await this.getDatabase();
      await this.withBarcodeLock(async () => {
        const stored = await db.get<PlaceBarcode>('device', barcode.id).catch(() => undefined);
        if (!stored || stored.updatedAt !== barcode.updatedAt) return;
        this.keepBarcodeCopy(barcode, copy);
      });
    })();
    this.pendingWork = this.pendingWork.then(() => work);
  }

  private barcodeFor(locationId: string | undefined): PlaceBarcode | undefined {
    if (!locationId) return undefined;
    return this.state.barcodes.find((barcode) => barcode.locationId === locationId);
  }

  /** Saves a place's barcode on this device only; a new one shows at Start unless switched off. */
  async saveBarcode(locationId: string, picked: PickedBarcode): Promise<SaveReceipt> {
    if (!this.state.locations.some((location) => location.id === locationId)) {
      throw new Error('That place is no longer saved.');
    }
    const db = await this.getDatabase();
    const id = barcodeIdFor(locationId);
    let record: PlaceBarcode | null = null;
    const receipt = await this.withBarcodeLock(async () => {
      // The place as stored: another window may have deleted it, and a barcode saved for it
      // then could never be removed (the tenth review's second re-check).
      if (!(await db.get<Identified>('locations', locationId))) {
        throw new Error('That place is no longer saved.');
      }
      // The switch and the first time come from the barcode as stored, not this window's list,
      // which another window may have overtaken (the tenth review's re-check).
      const previous = await this.storedBarcode(db, id);
      const now = this.now();
      const made = PlaceBarcodeSchema.parse({
        id,
        locationId,
        image: picked.image,
        ...(picked.code ? { code: picked.code } : {}),
        autoShow: previous?.autoShow ?? true,
        addedAt: previous?.addedAt ?? now,
        updatedAt: now,
      });
      record = made;
      const saved = await putVerified(db, 'device', made, { now: this.now });
      this.barcodesVersion += 1;
      const barcodes = [
        ...this.state.barcodes.filter((item) => item.locationId !== locationId),
        made,
      ];
      this.setState({
        barcodes,
        restoredBarcodes: this.state.restoredBarcodes.filter((item) => item !== id),
        lastReceipt: saved,
      });
      // The second copy, at once with the code; a big picture's smaller copy follows.
      this.keepBarcodeCopy(made);
      return saved;
    });
    if (record) this.shrinkForMirror(record);
    return receipt;
  }

  async setBarcodeAutoShow(locationId: string, autoShow: boolean): Promise<void> {
    const db = await this.getDatabase();
    const id = barcodeIdFor(locationId);
    const record = await this.withBarcodeLock(async () => {
      // From the barcode as stored: this window's list may be out of date (another window saved a
      // new picture or removed it, or a Replace here ran first), and an old picture or a removed
      // barcode must never come back with the switch (the tenth review's re-check).
      const stored = await this.storedBarcode(db, id);
      if (!stored || stored.autoShow === autoShow) {
        this.showBarcode(locationId, stored);
        return null;
      }
      const next = { ...stored, autoShow, updatedAt: this.now() };
      // Same picture, new time: the second copy keeps the picture it had (a smaller copy too).
      const kept = this.mirroredImage(stored);
      await putVerified(db, 'device', next, { now: this.now });
      this.showBarcode(locationId, next);
      this.keepBarcodeCopy(next, kept);
      return next;
    });
    // A smaller copy still being made was for the version before the switch: make it again.
    if (record) this.shrinkForMirror(record);
  }

  async removeBarcode(locationId: string): Promise<void> {
    const db = await this.getDatabase();
    await this.withBarcodeLock(() => this.removeBarcodeNow(db, locationId));
  }

  /** Removes a place's barcode from both copies; the caller holds the barcode lock. */
  private async removeBarcodeNow(db: Database, locationId: string): Promise<void> {
    const id = barcodeIdFor(locationId);
    // The second copy goes first: one left behind would bring the barcode back at the next open.
    if (!dropFromMirror(this.storage, id)) {
      throw new Error("The barcode's second copy on this phone could not be removed. Try again.");
    }
    await deleteVerified(db, 'device', id);
    this.barcodesVersion += 1;
    const copies = { ...this.state.barcodeCopies };
    delete copies[id];
    this.setState({
      barcodeCopies: copies,
      restoredBarcodes: this.state.restoredBarcodes.filter((item) => item !== id),
      barcodes: this.state.barcodes.filter((item) => item.locationId !== locationId),
      barcodeFullScreen:
        this.state.barcodeFullScreen === locationId ? null : this.state.barcodeFullScreen,
    });
  }

  /** Opens a place's barcode popup; the current place when none is named. Home has none. */
  openBarcodeSheet(locationId?: string): void {
    const id = locationId ?? this.state.profile?.currentLocationId;
    if (!id || id === HOME_LOCATION_ID) return;
    if (this.state.locations.some((location) => location.id === id)) {
      this.setState({ barcodeSheet: id });
    }
  }

  closeBarcodeSheet(): void {
    if (this.state.barcodeSheet !== null || this.state.barcodeFullScreen !== null) {
      this.setState({ barcodeSheet: null, barcodeFullScreen: null });
    }
  }

  /** Puts a place's barcode full screen, on white for the scanner. */
  openBarcodeFullScreen(locationId: string): void {
    if (this.barcodeFor(locationId)) this.setState({ barcodeFullScreen: locationId });
  }

  closeBarcodeFullScreen(): void {
    if (this.state.barcodeFullScreen !== null) this.setState({ barcodeFullScreen: null });
  }

  async setCurrentLocation(id: string): Promise<SaveReceipt> {
    if (!this.state.profile) {
      throw new Error('No profile to update.');
    }
    if (!this.state.locations.some((location) => location.id === id)) {
      throw new Error(`Unknown location ${id}.`);
    }
    return this.saveProfile({ ...this.state.profile, currentLocationId: id });
  }

  /**
   * Saves locations first, then the profile, then marks onboarding complete. Says 'restored'
   * instead when a profile came back to the phone while setup was open: setup then writes nothing
   * and the screen shows what came back.
   */
  async completeOnboarding(
    rawProfile: UserProfile,
    locations: LocationProfile[],
    options: { base?: string | null } = {},
  ): Promise<'saved' | 'restored'> {
    // What setup began from: the setup screen says (null on a first run); a direct call takes
    // what this window shows now.
    const base =
      options.base !== undefined
        ? options.base
        : setupBase(this.state.profile, this.state.locations);
    // In turn with the syncs: a walk of the cloud copy never ends part-way through setup, so it
    // either ends first (and setup sees what came back) or starts after (and its rule replaces
    // what setup wrote) (the tenth review's fifth re-check).
    const run = this.syncRun.then(() => this.completeOnboardingNow(rawProfile, locations, base));
    this.syncRun = run.then(
      () => null,
      () => null,
    );
    // A sync asked for from now on runs after setup, never joining one queued before it.
    this.queuedSync = null;
    return run;
  }

  private async completeOnboardingNow(
    rawProfile: UserProfile,
    locations: LocationProfile[],
    base: string | null,
  ): Promise<'saved' | 'restored'> {
    const profile = normalizeProfile(rawProfile);
    const db = await this.getDatabase();
    // Everything setup writes is checked before its first write: an answer the profile cannot take
    // then fails with nothing written, and a Finish again goes through (the tenth review's
    // eleventh re-check: an age typo failed after the places were written).
    UserProfileSchema.parse(profile);
    const checked = locations.map((location) => LocationProfileSchema.parse(location));
    // Setup writes only over the very data it began from. The cloud copy (or another window) may
    // have changed the profile or the places while it was open, a walk ending before this turn
    // came included: then it writes nothing, its draft goes (Run setup again never resumes it),
    // and the screen shows what is there. A first run began from no profile at all (the tenth
    // review's fourth to sixth re-checks: a wizard open across the walk wrote over the copy).
    // What it began from is read and checked in turn with the place writes, as a deletion on
    // Settings is, and its own place writes follow in the same turn: a weights save under way
    // lands first and is never written over, nor writes a removed Gym back (the fourth and fifth
    // re-checks of Maintenance 30).
    const planned = await this.afterPlaceWrites(
      async (): Promise<{ begun: SetupState; leftOut: Identified[] } | null> => {
        const begun = await this.readSetupState(db);
        if (setupBase(begun.profile, begun.places) !== base) return null;
        const existing = await db.getAll<Identified>('locations');
        // After the browser cleared the database, until the first walk of the cloud copy is done, a
        // place here may be the owner's own coming back: setup leaves the places it does not list,
        // and their barcodes, alone. The walk's records win over setup's anyway; a barcode, never in
        // the cloud copy, would be lost for good (the tenth review's third re-check).
        const birth = await readDatabaseBirth(db).catch(() => ({ at: null, walkedAt: null }));
        const walkPending =
          this.state.cloud.configured && birth.at !== null && birth.walkedAt === null;
        // And it removes only what its own steps can remove: the Gym, when gym access is switched
        // off, and only a Gym the screen showed. A place setup never lists (one added on Plan that a
        // draft saved earlier never knew, or one the cloud copy brought back unseen) stays, with its
        // barcode (the fourth re-check).
        const shown = new Set(this.state.locations.map((location) => location.id));
        const leftOut = walkPending
          ? []
          : existing.filter(
              (stale) =>
                stale.id === GYM_LOCATION_ID &&
                shown.has(stale.id) &&
                !locations.some((location) => location.id === stale.id),
            );
        try {
          for (const stale of leftOut) {
            // Its barcode goes with it, from both copies and first, as when the place is deleted.
            await this.withBarcodeLock(async () => {
              if ((await db.get('device', barcodeIdFor(stale.id))) || this.barcodeFor(stale.id)) {
                await this.removeBarcodeNow(db, stale.id);
              }
              await deleteVerified(db, 'locations', stale.id);
            });
          }
          for (const location of checked) {
            await putVerified(db, 'locations', location, { now: this.now });
          }
          // Every place on disk now, setup's and the ones it left alone.
          const kept = (await db.getAll<Identified>('locations'))
            .map((record) => LocationProfileSchema.safeParse(record))
            .filter((result) => result.success)
            .map((result) => result.data);
          this.setState({ locations: sortLocations(kept) });
        } catch (error) {
          throw await this.setupCutOff(error, db, { begun, checked, leftOut, base });
        }
        return { begun, leftOut };
      },
    );
    if (!planned) {
      removeKey(ONBOARDING_DRAFT_KEY, this.storage);
      await this.hydrate();
      return 'restored';
    }
    try {
      await this.saveProfile(profile);
    } catch (error) {
      throw await this.setupCutOff(error, db, { ...planned, checked, base });
    }
    removeKey(ONBOARDING_DRAFT_KEY, this.storage);
    this.updateLocalSettings({ onboardingCompletedAt: this.now() });
    return 'saved';
  }

  /**
   * Setup cut off part-way (a full disk, say). What this run wrote stays. Setup starts again from
   * the disk as the cut-off left it when every place there is as setup began from it or as setup
   * meant to write it, and every place gone is one setup removed: a write that landed though its
   * check failed counts as setup's own, and a place another window wrote meanwhile still makes
   * Finish again refuse (the tenth review's eleventh to thirteenth re-checks). The screen shows
   * the places as the cut-off left them, so a reopened setup resumes (unless the profile's own
   * write landed: see Known limits); the profile it shows stays as it was, so Finish again
   * rebuilds the plan, and a first setup stays on screen (the fourteenth and fifteenth re-checks).
   */
  private async setupCutOff(
    error: unknown,
    db: Database,
    run: {
      begun: SetupState;
      checked: readonly LocationProfile[];
      leftOut: readonly Identified[];
      base: string | null;
    },
  ): Promise<SetupInterruptedError> {
    const { begun, checked, leftOut, base } = run;
    const removed = new Set(leftOut.map((stale) => stale.id));
    const left = await this.readSetupState(db)
      .then((now) => {
        this.setState({ locations: sortLocations(now.places) });
        const setupsOwn = (place: LocationProfile) =>
          begun.places.some((before) => structurallyEqual(before, place)) ||
          checked.some((meant) => structurallyEqual(meant, place));
        const ownOnly =
          now.places.every(setupsOwn) &&
          begun.places.every(
            (before) =>
              removed.has(before.id) || now.places.some((place) => place.id === before.id),
          );
        return ownOnly ? setupBase(now.profile, now.places) : base;
      })
      .catch(() => base);
    return new SetupInterruptedError(error, left);
  }

  /** The profile and places setup starts from, read from disk: the profile if it reads, and the places that do. */
  private async readSetupState(db: Database): Promise<SetupState> {
    const [storedProfile] = await db.getAll<Identified>('profile');
    const readProfile = storedProfile ? UserProfileSchema.safeParse(storedProfile) : null;
    const places = (await db.getAll<Identified>('locations'))
      .map((record) => LocationProfileSchema.safeParse(record))
      .filter((result) => result.success)
      .map((result) => result.data);
    return { profile: readProfile?.success ? normalizeProfile(readProfile.data) : null, places };
  }

  updateLocalSettings(patch: Partial<LocalSettings>): LocalSettings {
    const localSettings = updateLocalSettings(patch, this.storage);
    this.setState({ localSettings });
    return localSettings;
  }

  /** An exact snapshot of everything durable on this device, read straight from disk. */
  private async buildBackupFromDisk(app: BackupAppInfo, exportedAt: string): Promise<Backup> {
    const db = await this.getDatabase();
    const [
      profiles,
      locations,
      workouts,
      customExercises,
      customInstructions,
      customMedia,
      saved,
      meta,
    ] = await Promise.all([
      db.getAll<Identified>('profile'),
      db.getAll<Identified>('locations'),
      db.getAll<WorkoutRecord>('workouts'),
      db.getAll<CustomExercise>('customExercises'),
      db.getAll<CustomInstruction>('customInstructions'),
      db.getAll<CustomMedia>('customMedia'),
      db.getAll<Identified>('savedWorkouts'),
      db.getAll<Identified>('meta'),
    ]);
    const profile = profiles[0] ? UserProfileSchema.safeParse(profiles[0]) : null;
    return buildBackup(
      {
        profile: profile?.success ? profile.data : null,
        locations: locations
          .map((record) => LocationProfileSchema.safeParse(record))
          .filter((result) => result.success)
          .map((result) => result.data),
        localSettings: this.state.localSettings,
        workouts,
        customExercises,
        customInstructions,
        customMedia,
        savedWorkouts: saved as unknown as SavedWorkout[],
        meta: meta.filter((record) => record.id !== DIAGNOSTIC_PROBE_ID) as MetaRecord[],
      },
      app,
      exportedAt,
    );
  }

  async createBackup(app: BackupAppInfo): Promise<Backup> {
    const exportedAt = this.now();
    const backup = await this.buildBackupFromDisk(app, exportedAt);
    this.updateLocalSettings({ lastExportAt: exportedAt });
    return backup;
  }

  async createHistoryExport(app: BackupAppInfo): Promise<HistoryExport> {
    const db = await this.getDatabase();
    const workouts = await db.getAll<WorkoutRecord>('workouts');
    const exportedAt = this.now();
    this.updateLocalSettings({ lastExportAt: exportedAt });
    return buildHistoryExport({ workouts }, app, exportedAt);
  }

  createSettingsExport(app: BackupAppInfo): SettingsExport {
    const exportedAt = this.now();
    this.updateLocalSettings({ lastExportAt: exportedAt });
    return buildSettingsExport(
      {
        profile: this.state.profile,
        locations: this.state.locations,
        localSettings: this.state.localSettings,
      },
      app,
      exportedAt,
    );
  }

  /**
   * Verified restore with verified rollback, then a fresh hydrate from disk.
   * The data from before the import is kept as a local snapshot first, so an
   * import can always be undone from the Automatic backups card.
   */
  async applyBackup(
    backup: Backup,
    options: { snapshotFirst?: boolean } = {},
  ): Promise<RestoreCounts> {
    const db = await this.getDatabase();
    if (options.snapshotFirst ?? true) await this.snapshotBackup('pre-import');
    const counts = await restoreBackup(db, backup, { now: this.now });
    // The next sync walks the whole cloud copy again before it pushes, so anything there that this
    // backup lacks, or that changed after it was made, comes back to this phone (Maintenance 25).
    await restartPull(db).catch(() => undefined);
    this.updateLocalSettings({
      onboardingCompletedAt: backup.data.localSettings.onboardingCompletedAt,
      lastImportAt: this.now(),
    });
    await this.hydrate();
    return counts;
  }

  // ---------------------------------------------------------------- automatic local backups

  /** Resolves once background snapshot work has settled; never rejects. */
  async flushPendingWork(): Promise<void> {
    await this.pendingWork;
  }

  private async readSnapshots(db: Database): Promise<BackupSnapshot[]> {
    const raw = await db.getAll<Identified>('backups');
    return raw
      .filter((record): record is BackupSnapshot => {
        const candidate = record as Partial<BackupSnapshot>;
        return (
          typeof candidate.createdAt === 'string' &&
          typeof candidate.seq === 'number' &&
          BackupSchema.safeParse(candidate.backup).success
        );
      })
      .sort((a, b) => b.seq - a.seq);
  }

  /** Writes a verified snapshot of the current data and prunes to the newest SNAPSHOTS_KEPT. */
  async snapshotBackup(reason: SnapshotReason): Promise<BackupSnapshotSummary> {
    const db = await this.getDatabase();
    const existing = await this.readSnapshots(db);
    const createdAt = this.now();
    const seq = (existing[0]?.seq ?? 0) + 1;
    const backup = await this.buildBackupFromDisk(
      { version: this.state.localSettings.schemaVersion.toString() },
      createdAt,
    );
    const record: BackupSnapshot = {
      id: `snapshot-${seq}-${createdAt.replace(/[^0-9]/g, '')}`,
      createdAt,
      reason,
      seq,
      backup,
    };
    await putVerified(db, 'backups', record, { now: this.now });
    for (const stale of [record, ...existing].sort((a, b) => b.seq - a.seq).slice(SNAPSHOTS_KEPT)) {
      await deleteVerified(db, 'backups', stale.id);
    }
    return this.summarizeSnapshot(record);
  }

  private summarizeSnapshot(record: BackupSnapshot): BackupSnapshotSummary {
    return {
      id: record.id,
      createdAt: record.createdAt,
      reason: record.reason,
      seq: record.seq,
      summary: summarizeBackup(record.backup),
    };
  }

  /** Newest first. */
  async listSnapshots(): Promise<BackupSnapshotSummary[]> {
    const db = await this.getDatabase();
    return (await this.readSnapshots(db)).map((record) => this.summarizeSnapshot(record));
  }

  async getBackupSnapshot(id: string): Promise<Backup | null> {
    const db = await this.getDatabase();
    const record = await db.get<BackupSnapshot>('backups', id);
    if (!record) return null;
    const parsed = BackupSchema.safeParse(record.backup);
    return parsed.success ? parsed.data : null;
  }

  /** Restores a snapshot the same way an imported file is restored; the current data is snapshotted first. */
  async restoreSnapshot(id: string): Promise<RestoreCounts> {
    const backup = await this.getBackupSnapshot(id);
    if (!backup) throw new Error('That backup is no longer on this device.');
    return this.applyBackup(backup);
  }

  // ---------------------------------------------------------------- legacy import

  /** Catalog lookup by id or by name, tolerant of case, punctuation, and spacing. */
  resolveExerciseName(nameOrId: string): string | null {
    if (getExercise(nameOrId)) return nameOrId;
    const wanted = normalizeName(nameOrId);
    if (!wanted) return null;
    const match = allExercises().find((exercise) => normalizeName(exercise.name) === wanted);
    return match?.id ?? null;
  }

  async listLegacyImports(): Promise<LegacyImportReceipt[]> {
    const db = await this.getDatabase();
    const raw = await db.getAll<Identified>('meta');
    return raw
      .filter((record): record is LegacyImportReceipt => {
        const candidate = record as Partial<LegacyImportReceipt>;
        return candidate.kind === 'legacy-import' && Array.isArray(candidate.recordIds);
      })
      .sort((a, b) => b.importedAt.localeCompare(a.importedAt));
  }

  /**
   * Adds legacy workout records with verified writes after snapshotting the
   * current data. Any failure removes what was written before rethrowing; a
   * receipt in `meta` lets the whole import be undone later.
   */
  async importLegacy(records: WorkoutRecord[], fileName: string): Promise<LegacyImportReceipt> {
    if (records.length === 0) throw new Error('Nothing to import.');
    const validated = records.map((record) => WorkoutRecordSchema.parse(record));
    const snapshot = await this.snapshotBackup('legacy-import');
    const db = await this.getDatabase();
    const written: string[] = [];
    try {
      for (const record of validated) {
        await putVerified(db, 'workouts', record, { now: this.now });
        written.push(record.id);
      }
      const receipt: LegacyImportReceipt = {
        id: `legacy-import-${snapshot.seq}-${this.now().replace(/[^0-9]/g, '')}`,
        kind: 'legacy-import',
        importedAt: this.now(),
        recordIds: written,
        snapshotId: snapshot.id,
        fileName,
      };
      await putVerified(db, 'meta', receipt, { now: this.now });
      await this.hydrate();
      return receipt;
    } catch (error) {
      for (const id of written) {
        try {
          await deleteVerified(db, 'workouts', id);
        } catch {
          // The snapshot taken above still holds the pre-import data.
        }
      }
      await this.hydrate();
      throw error;
    }
  }

  /** Removes exactly the records one legacy import added, then the receipt. */
  async undoLegacyImport(receiptId: string): Promise<number> {
    const db = await this.getDatabase();
    const receipt = (await db.get<LegacyImportReceipt>('meta', receiptId)) ?? null;
    if (!receipt || receipt.kind !== 'legacy-import')
      throw new Error('That import is no longer on this device.');
    let removed = 0;
    for (const id of receipt.recordIds) {
      if ((await db.get<Identified>('workouts', id)) !== undefined) {
        await deleteVerified(db, 'workouts', id);
        removed += 1;
      }
    }
    await deleteVerified(db, 'meta', receiptId);
    await this.hydrate();
    return removed;
  }

  // ---------------------------------------------------------------- coach routes

  /** Plans the recommended deload week; today's preview regenerates if the week already covers it. */
  async planDeloadWeek(recommendation: DeloadRecommendation): Promise<DeloadWeek> {
    if (!recommendation.window) throw new Error('No deload week is recommended right now.');
    const week: DeloadWeek = {
      id: DELOAD_WEEK_ID,
      startsAt: recommendation.window.startsAt,
      endsAt: recommendation.window.endsAt,
      plannedAt: this.now(),
      reasons: recommendation.reasons,
    };
    const db = await this.getDatabase();
    await putVerified(db, 'meta', week, { now: this.now });
    this.setState({ deloadWeek: week });
    // Today's plan changes only when the week covers today (Maintenance 24), or holds a later day of
    // the week ahead where today's plan is in the split's order, which a deload week keeps to the
    // rotation's (Maintenance 38, the review).
    if (
      inDeloadWindow(week, this.now()) ||
      (deloadInWeek(week, this.now()) && this.state.session?.constraints.splitOrder !== undefined)
    ) {
      await this.regeneratePreview();
    }
    return week;
  }

  async cancelDeloadWeek(): Promise<void> {
    const week = this.state.deloadWeek;
    const db = await this.getDatabase();
    if ((await db.get<Identified>('meta', DELOAD_WEEK_ID)) !== undefined) {
      await deleteVerified(db, 'meta', DELOAD_WEEK_ID);
    }
    this.setState({ deloadWeek: null });
    // Today's plan changes only when the week covered today (Maintenance 24), or held a later day of
    // the week ahead where today's plan would now read the split's order (Maintenance 38).
    if (week && (inDeloadWindow(week, this.now()) || this.orderReturns(week))) {
      await this.regeneratePreview();
    }
  }

  /**
   * A previewed (not started) session is rebuilt from today's inputs, in turn with every other
   * change. Today's choices hold through it (Maintenance 24): the length, a check-in, the plates
   * missing today, and what was set aside for today (skips, sore joints, a lift moved later for
   * busy equipment, an end time still ahead) are applied to the new plan by the engine, as every
   * rebuild applies them.
   */
  private regeneratePreview(putBack: string | null = null): Promise<void> {
    const run = this.calibrationQueue.then(() => this.rebuildPreview(putBack));
    this.calibrationQueue = run.catch(() => undefined);
    return run;
  }

  /**
   * A catch-up or second workout the lifter emptied whole stays empty through a preview built again
   * for an offer of the same kind (the fresh review before shipping): the week is read as the store
   * builds it, so a coach focus set, a lasting swap stopped or a value reset can move which muscles
   * are behind, and the offer the lifter had emptied came back for the muscles left, the sixteenth
   * review of round M's case again. The emptied mark is carried to the new offer. A save of the
   * profile or the place reads the offer on its own path (`offerReadAgain`), where a new offer is
   * built whole as before.
   */
  private emptiedThroughRebuild(session: WorkoutSession): WorkoutSession {
    const profile = this.state.profile;
    const was = session.constraints.catchUp ?? null;
    const oldOffer = offerKey(session.constraints);
    const marks = session.constraints.emptied ?? [];
    const layout = session.workout.templateId;
    const emptiedWhole =
      profile !== null &&
      was !== null &&
      oldOffer !== '' &&
      allEntries(session.workout.blocks).length === 0 &&
      marks.some((plan) => plan.offer === oldOffer && plan.layout === layout);
    if (!emptiedWhole || layout === null) return session;
    const now = this.now();
    const deload = this.deloadToday(now) !== null;
    // In the order the fresh plan reads it in (`ensureSession`), not the one before: a focus set or
    // a swap stopped can move it, and with it the offer (the review of Maintenance 38).
    const offer = this.catchUpFor(profile, now, deload, this.orderFor(profile, now, 'default'));
    if (!offer || offer.kind !== was.kind) return session;
    const newOffer = offerKey({ catchUp: offer });
    if (newOffer === '' || newOffer === oldOffer || marks.some((plan) => plan.offer === newOffer)) {
      return session;
    }
    return {
      ...session,
      constraints: {
        ...session.constraints,
        emptied: [...marks.map((plan) => ({ ...plan })), { offer: newOffer, layout }],
      },
    };
  }

  /** `putBack`: a lift the lifter puts back today, off the day's list of lifts swapped away. */
  private rebuildPreview(putBack: string | null = null): void {
    const current = this.state.session;
    if (!current) return;
    // A lift the lifter puts back is off the day's list, the plan made again or not: a workout
    // under way or finished hands the list to every later plan the same day (the twenty-second
    // review of round M: stopped while the workout ran, a kept swap's lift stayed away after it).
    const listed = current.constraints.swappedAway ?? [];
    const kept = listed.filter((id) => id !== putBack);
    const constraints = { ...current.constraints };
    if (kept.length > 0) constraints.swappedAway = kept;
    else delete constraints.swappedAway;
    // ... and off the list an Undo puts back, which takes back a change, not a lift put back since
    // (the twenty-third review of round M).
    const earlier = current.previous;
    let previous = earlier;
    if (earlier && putBack !== null && earlier.constraints.swappedAway?.includes(putBack)) {
      const left = earlier.constraints.swappedAway.filter((id) => id !== putBack);
      const restored = { ...earlier.constraints };
      if (left.length > 0) restored.swappedAway = left;
      else delete restored.swappedAway;
      previous = { ...earlier, constraints: restored };
    }
    const listedSession: WorkoutSession =
      kept.length === listed.length && previous === current.previous
        ? current
        : { ...current, constraints, previous };
    if (current.status !== 'preview') {
      if (listedSession !== current) this.setSession(listedSession);
      return;
    }
    const session = this.emptiedThroughRebuild(listedSession);
    clearSession(this.storage);
    this.setState({ session: null });
    // The day's choices, the check-in among them, are applied to it below.
    this.ensureSession(session, null);
    const fresh = this.state.session;
    const { profile, readHistory: history } = this.state;
    if (!fresh || !profile || this.fromEarlierDay(session)) return;
    // An end time already past is no longer a choice for today.
    const endBy =
      session.constraints.endBy !== null &&
      Date.parse(session.constraints.endBy) > Date.parse(this.now())
        ? session.constraints.endBy
        : null;
    // What the day offers is the fresh plan's to say (Maintenance 31): a deload week planned now
    // offers no catch-up, whatever the plan before it did.
    const today = { ...session.constraints, endBy };
    delete today.catchUp;
    delete today.fullSession;
    if (fresh.constraints.catchUp !== undefined) today.catchUp = fresh.constraints.catchUp;
    if (fresh.constraints.fullSession) today.fullSession = true;
    // So is the week's need: the fresh plan's, read from the week as it stands now (Maintenance 34).
    delete today.carry;
    if (fresh.constraints.carry) today.carry = { ...fresh.constraints.carry };
    // And the split's order (Maintenance 38): the fresh plan's, read from the week as it stands now,
    // or none, as in a deload week planned now.
    delete today.splitOrder;
    if (fresh.constraints.splitOrder) today.splitOrder = fresh.constraints.splitOrder;
    // A catch-up or second workout the lifter's changes emptied stays so when the preview is built
    // again for the same offer (the sixteenth review of round M: a coach focus set brought a new
    // catch-up of other lifts for the same muscles): made again as every later plan the same day is,
    // it is laid out empty (`ensureSession`, the nineteenth to twenty-second reviews).
    // The slots the lifter closed were the old plan's: a plan made again lays them out again (the
    // eighteenth review of round M).
    delete today.closedSlots;
    // Made again, the plan is the day's own, a saved workout loaded too: the day's choices are its
    // own again (the twenty-third review of round M).
    delete today.dayChoices;
    delete today.emptied;
    if (fresh.constraints.emptied?.length) {
      today.emptied = fresh.constraints.emptied.map((plan) => ({ ...plan }));
    }
    // The lifts swapped away today need no rebuild here: the plan is made again as every later plan
    // the same day is, without them, but for one the lifter puts back (above; the twentieth to
    // twenty-second reviews of round M).
    const chosen =
      // "Lighter" taken today stays taken (the second review of Maintenance 33).
      (today.lighter?.length ?? 0) > 0 ||
      session.duration !== fresh.duration ||
      today.readiness !== null ||
      today.intensity !== 0 ||
      today.endBy !== null ||
      today.avoidExerciseIds.length > 0 ||
      today.postponed.length > 0 ||
      today.painJoints.length > 0 ||
      session.loading.missingPlates.length > 0;
    if (!chosen) return;
    let result: RecalibrationResult;
    try {
      result = this.engine({
        trigger: { type: 'duration', choice: session.duration },
        workout: fresh.workout,
        completed: fresh.completed,
        lockedEntryIds: [],
        currentEntryId: null,
        duration: session.duration,
        profile,
        location: this.currentLocation(),
        loading: session.loading,
        history,
        constraints: { ...today, deload: fresh.constraints.deload, focus: fresh.constraints.focus },
        maxes: this.state.strengthMaxes,
        swaps: this.activeSwaps(),
        resets: this.state.learnedResets,
        reason: "Today's choices kept",
        timestamp: this.now(),
        // At the length kept, the split's order and the week's need read again (Maintenance 38).
        weekAgain: this.weekAgainFor(fresh, profile),
      });
    } catch (error) {
      result = {
        ok: false,
        scope: 'full',
        error: error instanceof Error ? error.message : 'The plan could not be built again.',
        workout: fresh.workout,
        durationMs: 0,
      };
    }
    if (!result.ok) {
      // As with any change that fails, the previous plan stays as it was, and says so. The change
      // itself is saved: its focus and deload week go with the plan, so the next rebuild has them.
      const setting = { deload: fresh.constraints.deload, focus: fresh.constraints.focus };
      this.setSession({
        ...session,
        constraints: { ...session.constraints, ...setting },
        previous: session.previous
          ? {
              ...session.previous,
              constraints: { ...session.previous.constraints, ...setting },
            }
          : session.previous,
      });
      this.setState({
        calibration: {
          status: 'error',
          title: "Today's plan",
          label: "Keeping today's choices",
          evaluating: [],
          error: `${result.error} The setting itself is saved.`,
        },
      });
      return;
    }
    this.setSession({
      ...fresh,
      duration: result.duration,
      workout: result.workout,
      constraints: result.constraints,
      loading: session.loading,
      defaultEstimatedMinutes:
        result.duration === 'default'
          ? result.workout.duration.estimatedMinutes
          : fresh.defaultEstimatedMinutes,
    });
  }

  // ---------------------------------------------------------------- cloud copy

  /**
   * Pull on open and every fifteen minutes, and again when the device comes back
   * online. Does nothing without a token. Returns true when it started the schedule.
   */
  startCloud(): boolean {
    if (this.cloudTimer !== null || typeof window === 'undefined') return false;
    if (!this.state.cloud.configured) return false;
    this.cloudTimer = window.setInterval(() => {
      void this.syncNow({ pull: true });
    }, PULL_INTERVAL_MS);
    this.onlineHandler = () => {
      void this.syncNow({ pull: true, force: true });
    };
    window.addEventListener('online', this.onlineHandler);
    void this.syncNow({ pull: true });
    return true;
  }

  stopCloud(): void {
    if (typeof window === 'undefined') return;
    if (this.cloudTimer !== null) window.clearInterval(this.cloudTimer);
    if (this.drainTimer !== null) window.clearTimeout(this.drainTimer);
    if (this.onlineHandler) window.removeEventListener('online', this.onlineHandler);
    this.cloudTimer = null;
    this.drainTimer = null;
    this.onlineHandler = null;
  }

  /** Saves the pasted token against the current database; the first pull restores everything. */
  async setCloudToken(raw: string): Promise<void> {
    await this.setCloudCredentials({ token: raw });
  }

  /**
   * Saves the database address and token this device syncs with. Before it
   * commits to a database it has not used, it checks the tables exist and that
   * the database is not already carrying somebody else's history; the second
   * needs `acceptExisting` to go ahead. Changing the address re-seeds: the next
   * sync pulls from the new database first, then pushes everything local.
   */
  async setCloudCredentials(input: {
    token: string;
    url?: string;
    acceptExisting?: boolean;
    /** Where the token came from, for the token log; Settings unless said otherwise. */
    via?: string;
  }): Promise<void> {
    const token = input.token.trim();
    if (token.length === 0) throw new Error('Paste the token first.');
    this.cloudEpoch += 1;
    const db = await this.getDatabase();
    const current = await resolveCloudUrl(db, this.storage, this.now());
    const url = (input.url ?? current).trim();
    if (!looksLikeLibsqlUrl(url)) {
      throw new Error('That database address does not look right. It starts with libsql://');
    }
    const changed = url !== current;
    // Only adopting a different database needs checking. A token for the one
    // this device already uses saves as before, and the sync reports any trouble.
    if (changed) {
      if (!this.isOnline()) {
        throw new Error('Connect to the internet to set up a different database.');
      }
      const client = await this.makeCloudClient(token, url);
      let inspection;
      try {
        inspection = await inspectCloud(client);
      } catch (error) {
        try {
          client.close();
        } catch {
          // a closed client is closed
        }
        const message = error instanceof Error ? error.message : 'Could not reach that database.';
        throw new Error(`Could not reach that database: ${message}`, { cause: error });
      }
      if (inspection.missingTables.length > 0) {
        throw new Error(
          `That database has no ${inspection.missingTables.join(' or ')} table yet, so it is not set up for this app.`,
        );
      }
      const deviceId = ensureDeviceId(this.storage);
      const mine = inspection.deviceIds.length === 0 || inspection.deviceIds.includes(deviceId);
      this.cloudClient = { token, url, client };
      if (inspection.rows > 0 && !mine && !input.acceptExisting) {
        throw new CloudOccupiedError(inspection.rows, inspection.deviceIds.length);
      }
      await saveCloudUrl(db, url, this.now());
      await resetCloudState(db);
      await seedOutbox(db);
    }
    await saveToken(db, this.storage, token, this.now(), input.via ?? 'Pasted in Settings.');
    // A token entered again for the database this device already uses means
    // something was lost here, or an old token is being pasted on a new device.
    // Either way the next sync walks the whole history back before it pushes.
    if (!changed) await restartPull(db);
    this.setState({
      cloud: {
        ...this.state.cloud,
        url,
        configured: true,
        lastError: null,
        linkError: null,
        notice: null,
      },
    });
    if (!this.startCloud()) await this.syncNow({ pull: true, force: true });
  }

  /**
   * Setup without waiting for the cloud copy (the tenth review): offline, or with a copy that
   * cannot be reached. What is set up then is replaced by the cloud copy's records once it is.
   */
  skipRestoring(): void {
    this.restoreSkipped = true;
    if (this.state.restoring) this.setState({ restoring: false });
  }

  /** Says on the Cloud copy card why a setup link was not used (Maintenance 25). */
  noteSetupLinkFailure(message: string): void {
    this.setState({ cloud: { ...this.state.cloud, linkError: message } });
  }

  /** Removes the token; the cloud copy is off and nothing leaves the device. The outbox is kept. */
  async clearCloudToken(): Promise<void> {
    this.cloudEpoch += 1;
    const db = await this.getDatabase();
    await clearToken(db, this.storage, this.now());
    await clearSyncError(db);
    this.stopCloud();
    this.dropCloudClient();
    this.setState({
      cloud: {
        ...this.state.cloud,
        configured: false,
        syncing: false,
        lastError: null,
        linkError: null,
        notice: null,
      },
    });
  }

  /**
   * One sync now: push the outbox, then pull when asked. Concurrent calls queue
   * behind each other; without a token it returns null and touches no network.
   * With `full` the pull walks the whole history again, so anything this device
   * has lost comes back; the card's "Sync now" asks for that.
   */
  syncNow(options: SyncRequest = { pull: true }): Promise<SyncOutcome | null> {
    // A request made while another sync waits its turn joins that one, adding what it asks for:
    // taps on Try again, or a run of saves, never stack up syncs for setup to wait through one by
    // one (the tenth review's seventh re-check).
    const waiting = this.queuedSync;
    if (waiting) {
      waiting.options = {
        pull: waiting.options.pull || options.pull,
        force: waiting.options.force === true || options.force === true,
        full: waiting.options.full === true || options.full === true,
      };
      return waiting.run;
    }
    const entry: { options: SyncRequest; run: Promise<SyncOutcome | null> } = {
      options: { ...options },
      run: Promise.resolve(null),
    };
    const run = this.syncRun.then(() => {
      if (this.queuedSync === entry) this.queuedSync = null;
      return this.runSync(entry.options);
    });
    entry.run = run;
    this.queuedSync = entry;
    this.syncRun = run.catch(() => null);
    this.pendingWork = this.pendingWork.then(() => this.syncRun.then(() => undefined));
    return run;
  }

  private async runSync(options: SyncRequest): Promise<SyncOutcome | null> {
    const epoch = this.cloudEpoch;
    const db = await this.getDatabase();
    const resolved = await resolveToken(db, this.storage, this.now());
    if (epoch !== this.cloudEpoch) return null;
    if (resolved.token === null) {
      // Not quietly off: the card says the token went missing, and when.
      if (this.state.cloud.configured || !sameNotice(resolved.notice, this.state.cloud.notice)) {
        this.setState({
          cloud: { ...this.state.cloud, configured: false, notice: resolved.notice },
        });
      }
      return null;
    }
    if (resolved.recover) await restartPull(db);
    const token = resolved.token;
    const url = await resolveCloudUrl(db, this.storage, this.now());
    let client: CloudClient;
    try {
      // The driver comes over the network when the browser has evicted it: a network that never
      // answers fails this sync too, so setup waiting its turn never waits forever (the tenth
      // review's seventh re-check).
      client = await withinBound(this.cloudClientFor(token, url));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Sync failed.';
      // Offline, a driver the browser no longer keeps cannot come: that is "offline", not its
      // error, on the card and in what Sync now says (the eighth and ninth re-checks).
      const offline = !this.isOnline();
      if (epoch === this.cloudEpoch) {
        const lastError = offline ? CLOUD_OFFLINE : message;
        this.setState({ cloud: { ...this.state.cloud, syncing: false, lastError } });
      }
      return offline
        ? { ran: false, reason: 'offline', pushed: 0, applied: 0, removed: 0, kept: 0, error: null }
        : { ran: true, pushed: 0, applied: 0, removed: 0, kept: 0, error: message };
    }
    this.setState({ cloud: { ...this.state.cloud, syncing: true } });
    let outcome: SyncOutcome;
    try {
      outcome = await syncOnce(
        db,
        client,
        {
          now: this.now,
          deviceId: ensureDeviceId(this.storage),
          deviceLabel: deviceLabel(),
          isOnline: this.isOnline,
        },
        options,
      );
    } catch (error) {
      outcome = {
        ran: true,
        pushed: 0,
        applied: 0,
        removed: 0,
        kept: 0,
        error: error instanceof Error ? error.message : 'Sync failed.',
      };
    }
    const cloudState = await readCloudState(db);
    const pending = await pendingCount(db);
    // What the walk brought back is on disk whatever else happened; the state reloads from it
    // when records arrived, or when the first walk ended after this screen last read the disk
    // (in an attempt cut short, before a restart, or in another window): the screen must never
    // show setup over a phone whose data is back (the tenth review's fifth re-check).
    const walked = (await readDatabaseBirth(db).catch(() => null))?.walkedAt ?? null;
    const reload =
      outcome.applied + outcome.removed > 0 || (walked !== null && walked !== this.walkShown);
    // The token was saved or removed while this attempt was in flight: its result is stale.
    if (epoch !== this.cloudEpoch) {
      if (reload) await this.hydrate();
      return outcome;
    }
    this.setState({
      cloud: {
        ...this.state.cloud,
        configured: true,
        syncing: false,
        pending,
        notice: liveNotice(resolved.notice, cloudState.lastSyncAt),
        lastSyncAt: cloudState.lastSyncAt,
        lastError: outcome.ran
          ? outcome.error
          : outcome.reason === 'offline'
            ? CLOUD_OFFLINE
            : cloudState.lastError,
      },
    });
    // Records that arrived from the cloud are on disk; the state reloads from it. The reload also
    // ends the wait for the first walk, in the same step as it shows what came back: ending the
    // wait first showed setup for a moment, and a tap there wrote over the cloud copy (the tenth
    // review's fourth re-check).
    if (reload) await this.hydrate();
    return outcome;
  }

  private async cloudClientFor(token: string, url: string): Promise<CloudClient> {
    if (this.cloudClient && this.cloudClient.token === token && this.cloudClient.url === url) {
      return this.cloudClient.client;
    }
    this.dropCloudClient();
    const client = await this.makeCloudClient(token, url);
    this.cloudClient = { token, url, client };
    return client;
  }

  private dropCloudClient(): void {
    if (this.cloudClient) {
      try {
        this.cloudClient.client.close();
      } catch {
        // a closed client is closed
      }
      this.cloudClient = null;
    }
  }

  /** After a local write: refresh the pending count and, with a token, push shortly. */
  private scheduleDrain(): void {
    void this.refreshPending();
    if (!this.state.cloud.configured || typeof window === 'undefined') return;
    if (this.drainTimer !== null) window.clearTimeout(this.drainTimer);
    this.drainTimer = window.setTimeout(() => {
      this.drainTimer = null;
      void this.syncNow({ pull: false });
    }, DRAIN_DELAY_MS);
  }

  private async refreshPending(): Promise<void> {
    try {
      const pending = await pendingCount(await this.getDatabase());
      if (pending !== this.state.cloud.pending) {
        this.setState({ cloud: { ...this.state.cloud, pending } });
      }
    } catch {
      // the count is a status line, never a reason to fail a save
    }
  }

  // ---------------------------------------------------------------- entered maxes

  /**
   * What saving a max would do to a lift today (Maintenance 25): the save's own rebuild, run on
   * the session as it stands without saving anything, so the max sheet shows the target the plan
   * will have. Null with no session to show it on, or an input that makes no max.
   */
  previewStrengthMax(exerciseId: string, entryId: string, input: MaxInput): MaxPreview | null {
    const { session, profile } = this.state;
    if (!session || !profile || session.status === 'completed') return null;
    let maxes: StrengthMaxes;
    try {
      maxes = recordMax(this.state.strengthMaxes, exerciseId, input, profile.units, this.now());
    } catch {
      return null;
    }
    const entered = maxes.maxes[exerciseId];
    if (!entered) return null;
    const result = this.engine(
      this.calibrationRequest({ type: 'max', exerciseId }, session, profile, 'Max preview', {
        maxes,
      }),
    );
    if (!result.ok || !result.max) return null;
    const entry = allEntries(result.workout.blocks).find(
      (candidate) => candidate.id === entryId && !isStopped(candidate),
    );
    const set = entry?.sets.find((candidate) => candidate.kind === 'working');
    // The engine's own words for the target, as the lift's card shows them after the save: only
    // where this save's rebuild set it. A lift under way, logged or set by hand keeps lines from
    // before, about a max the lifter is now changing.
    const setNow =
      result.max === 'first' ||
      result.max === 'moved' ||
      result.max === 'held' ||
      result.max === 'eased' ||
      result.max === 'kept';
    const evidence = setNow ? (entry?.progression?.evidence ?? []) : [];
    const now = allEntries(session.workout.blocks)
      .find((candidate) => candidate.id === entryId)
      ?.sets.find((candidate) => candidate.kind === 'working');
    const target = set
      ? { weight: set.targetWeight, reps: set.targetReps, rir: set.targetRir }
      : null;
    return {
      e1rm: enteredE1rm(entered),
      outcome: result.max,
      ...(result.maxHeldBy ? { heldBy: result.maxHeldBy } : {}),
      target,
      lines: evidence.filter(previewLine),
      stays:
        target !== null &&
        now !== undefined &&
        now.targetWeight === target.weight &&
        now.targetReps[0] === target.reps[0] &&
        now.targetReps[1] === target.reps[1] &&
        now.targetRir === target.rir,
    };
  }

  /** Saves a max the lifter entered; unlogged sets of that lift in today's session start from it. */
  async recordStrengthMax(exerciseId: string, input: MaxInput): Promise<void> {
    const profile = this.state.profile;
    if (!profile) throw new Error('Finish setup before entering a max.');
    const next = recordMax(this.state.strengthMaxes, exerciseId, input, profile.units, this.now());
    const db = await this.getDatabase();
    await putVerified(db, 'meta', next, { now: this.now });
    this.setState({ strengthMaxes: next });
    const session = this.state.session;
    if (
      session &&
      session.status !== 'completed' &&
      allEntries(session.workout.blocks).some((entry) => entry.exerciseId === exerciseId)
    ) {
      await this.recalibrate({ type: 'max', exerciseId });
    }
  }

  /** "Not now" hides the max link for a week; "Don't ask for this lift" hides it for good. */
  async snoozeMaxPrompt(exerciseId: string, forGood: boolean): Promise<void> {
    const next = snoozeMaxPrompt(this.state.strengthMaxes, exerciseId, this.now(), forGood);
    const db = await this.getDatabase();
    await putVerified(db, 'meta', next, { now: this.now });
    this.setState({ strengthMaxes: next });
  }

  // ---------------------------------------------------------------- coach focus

  /** The coverage card's tap when today has no room: the next session leads with the muscle. */
  /** Sets the programming style (Auto included); the plan is rebuilt under it like any profile change. */
  async setProgramStyle(style: ProgramStyle): Promise<void> {
    const profile = this.state.profile;
    if (!profile) throw new Error('Finish setup first.');
    await this.saveProfile({ ...profile, programStyle: style });
  }

  /**
   * Moves the schedule to the week the lifter trains (Maintenance 27, item 46): the sessions a week
   * and the days, set now, so the real week is read afresh from here; the plan is rebuilt under it,
   * the split following the new number, like any profile change. With `back`, the schedule
   * watch's way back (Maintenance 36): the change it makes is never watched.
   */
  async moveSchedule(
    weeklyFrequency: number,
    availableDays: readonly Weekday[],
    options: { back?: boolean } = {},
  ): Promise<void> {
    const profile = this.state.profile;
    if (!profile) throw new Error('Finish setup first.');
    await this.saveProfile(
      {
        ...profile,
        schedule: {
          ...profile.schedule,
          weeklyFrequency,
          availableDays: [...availableDays],
          since: this.now(),
        },
      },
      options,
    );
  }

  /**
   * Ends the lift to push (Maintenance 27, item 44): its extra session goes and the plan is rebuilt
   * without it, like any profile change.
   */
  async endPush(): Promise<void> {
    const profile = this.state.profile;
    if (!profile?.pushLift) return;
    const next = { ...profile };
    delete next.pushLift;
    await this.saveProfile(next);
  }

  /**
   * Resets one thing the app learned (Maintenance 27, item 47): it reads only what is logged from
   * now on. Nothing logged is deleted. The plan is built again, its targets read afresh.
   */
  async resetLearned(kind: LearnedKind): Promise<void> {
    await this.changeResets((resets) => withReset(resets, kind, this.now()));
    // The swaps kept for the lifter were learned from the same changes; those they chose to keep stay.
    if (kind === 'changes') {
      await this.changeSwaps((current) => current.filter((swap) => swap.learned !== true));
    }
    await this.regeneratePreview();
  }

  private async changeResets(change: (resets: LearnedResets) => LearnedResets): Promise<void> {
    // One change at a time, each from the record as saved and as shown: a reset a sync brought,
    // or one made a moment before, is kept (the review of item 47).
    const run = this.resetsQueue.then(async () => {
      const db = await this.getDatabase();
      const saved = parseResets(await db.get<Identified>('meta', LEARNED_RESETS_ID));
      const next = change(mergeResets(saved, this.state.learnedResets));
      try {
        await putVerified(db, 'meta', next, { now: this.now });
      } catch (error) {
        // What is saved is shown, whatever the save left: memory and disk never part.
        const stored = await db.get<Identified>('meta', LEARNED_RESETS_ID).catch(() => null);
        if (stored !== null) {
          this.resetsVersion += 1;
          this.setState({ learnedResets: parseResets(stored) });
        }
        throw error;
      }
      this.resetsVersion += 1;
      this.setState({ learnedResets: next });
    });
    this.resetsQueue = run.catch(() => undefined);
    await run;
  }

  /**
   * A new coaching card on screen (Maintenance 33, the owner's decision 5): remembered when first
   * seen, so the card limits (one a day, three a week) count it. One change at a time, from the
   * record as saved and as shown.
   */
  async noteCoachShown(signal: Pick<CoachSignal, 'source' | 'exerciseId'>): Promise<void> {
    if (!isNudge(signal) || this.state.coachShown.shown[declineKey(signal)] !== undefined) return;
    const run = this.shownQueue.then(async () => {
      const db = await this.getDatabase();
      const saved = parseCoachShown(await db.get<Identified>('meta', COACH_SHOWN_ID));
      const current = mergeShown(saved, this.state.coachShown);
      const next = recordShown(current, signal, this.now());
      if (next === current && current === this.state.coachShown) return;
      await putVerified(db, 'meta', next, { now: this.now });
      this.shownVersion += 1;
      this.setState({ coachShown: next });
    });
    this.shownQueue = run.catch(() => undefined);
    await run;
  }

  /**
   * "Longer would help" for today's plan not yet started (Maintenance 34, the approved proposal part
   * 2): the next length up where it closes at least half of what the week is short for a muscle the
   * goals weight up, today's split working it, outside its recovery window, fatigue not high. Only
   * on a day of the plan (no catch-up, second workout, deload week or illness), within the cooldowns
   * and the pattern the answers show, and while the lifter keeps it on. The next length is worked
   * out by the rebuild its tap runs, so the words say what the tap gives. Kept while its inputs hold.
   */
  longerOfferFor(): LongerOffer | null {
    const { session, profile } = this.state;
    if (!session || !profile || session.status !== 'preview' || this.fromEarlierDay(session)) {
      return null;
    }
    const now = this.now();
    // The place the offer reads is today's own: an edit of another left it worked out again at a
    // later hour, on a plan the edit never changed (the review of the cross-place report).
    const refs = [
      session,
      profile,
      this.state.readHistory,
      this.state.timeOffers,
      this.state.coachSwitches,
      this.currentLocation(),
      this.state.learnedResets,
      localDayKey(now),
    ];
    if (this.longerKept && this.longerKept.refs.every((ref, at) => ref === refs[at])) {
      return this.longerKept.offer;
    }
    const offer = this.workOutLonger(session, profile, now);
    this.longerKept = { refs, offer };
    return offer;
  }

  private workOutLonger(
    session: WorkoutSession,
    profile: UserProfile,
    now: string,
  ): LongerOffer | null {
    const constraints = session.constraints;
    if (!this.state.coachSwitches.longer) return null;
    if (constraints.catchUp || constraints.deload || illnessOf(constraints.readiness) !== null) {
      return null;
    }
    const history = this.state.readHistory;
    if (interpretFatigue(history, now).level === 'high') return null;
    if (!mayShowLonger(this.state.timeOffers, now)) return null;
    // Taken today, it waits for the workout's end: no length beyond it is offered on top (the review
    // of Maintenance 34: a second take would put the first one's answer aside).
    const pending = this.state.timeOffers.pending;
    if (pending && localDayKey(pending.at) === localDayKey(now)) return null;
    const next = nextLonger(session.duration, profile.schedule.typicalDurationMinutes);
    if (!next) return null;
    // Today's plan at the next length, by the rebuild its tap runs; none where that fails, and none
    // where the split's order read at that length is another (Maintenance 38, the review): the week
    // the offer reads is not the one the tap would give.
    const days = (order: SplitOrder | undefined) =>
      (order?.days ?? []).map((day) => `${day.day}:${day.templateId}`).join();
    const trial = ((): WorkoutSession['workout'] | null => {
      try {
        const result = this.engine(
          this.calibrationRequest({ type: 'duration', choice: next }, session, profile, 'Longer'),
        );
        if (!result.ok) return null;
        return days(result.constraints.splitOrder) === days(constraints.splitOrder)
          ? result.workout
          : null;
      } catch {
        return null;
      }
    })();
    const week = weekModel({
      profile,
      location: this.currentLocation(),
      history,
      now,
      resets: this.state.learnedResets,
      focus: this.state.coachFocus,
      swaps: this.activeSwaps(),
      todayLength: session.duration,
      order: constraints.splitOrder ?? null,
    });
    const windows = recoveryWindows(
      history,
      dayRecovery({
        readiness: constraints.readiness,
        madeAt: checkInDayOf(session),
        history,
        now,
        resets: this.state.learnedResets,
      }),
    );
    return longerOffer({
      profile,
      week,
      now,
      plan: session.workout,
      next,
      trial,
      recovering: (muscle) => {
        const window = windows.get(muscle);
        return window !== undefined && hoursSince(window, now) < window.hours;
      },
      skipped: skippedThisWeek(this.state.timeOffers, now),
    });
  }

  /** The suggestion on screen (Maintenance 34): the day's one showing, which the cooldowns count. */
  async noteLongerShown(): Promise<void> {
    const now = this.now();
    if (this.state.timeOffers.shown.some((at) => localDayKey(at) === localDayKey(now))) return;
    await this.changeTimeOffers((current) => withShown(current, now));
  }

  /**
   * "Use 45 min" (Maintenance 34): the length taken, as the length control takes it; its answer
   * waits for the workout's end, which says whether the time was there (`resolvePending`).
   */
  async takeLonger(offer: LongerOffer): Promise<RecalibrationResult | null> {
    const { session, profile } = this.state;
    if (!session || !profile || session.status !== 'preview') return null;
    const now = this.now();
    const pending = {
      at: now,
      week: offer.week,
      muscles: [...offer.muscles],
      from: choiceMinutes(session.duration, profile.schedule.typicalDurationMinutes),
      to: offer.minutes,
      choice: offer.choice,
    };
    await this.changeTimeOffers((current) => ({ ...current, pending }));
    return this.setDurationChoice(offer.choice);
  }

  /** "Not now" (Maintenance 34): the shorter session chosen for this occasion; its muscles wait for next week. */
  async declineLonger(offer: LongerOffer): Promise<void> {
    const { session, profile } = this.state;
    if (!session || !profile) return;
    const now = this.now();
    await this.changeTimeOffers((current) =>
      withAnswer(current, {
        at: now,
        week: offer.week,
        muscles: [...offer.muscles],
        from: choiceMinutes(session.duration, profile.schedule.typicalDurationMinutes),
        to: offer.minutes,
        answer: 'not-now',
      }),
    );
  }

  /** Turns a kind of coaching on or off (Maintenance 34): the "too soon" card, the suggestion, the honest card. */
  async setCoachSwitch(kind: CoachSwitch, on: boolean): Promise<void> {
    const run = this.switchesQueue.then(async () => {
      const db = await this.getDatabase();
      const raw = await db.get<Identified>('meta', COACH_SWITCHES_ID);
      const saved = raw === undefined ? defaultCoachSwitches() : parseCoachSwitches(raw);
      // A record that does not read is never written over.
      if (saved === null) throw new Error('The coaching switches could not be read.');
      const next: CoachSwitches = { ...saved, [kind]: on };
      await putVerified(db, 'meta', next, { now: this.now });
      this.switchesVersion += 1;
      this.setState({ coachSwitches: next });
    });
    this.switchesQueue = run.catch(() => undefined);
    await run;
  }

  /**
   * Keeps one of the lifter's own equipment presets (the owner, 2026-10-31): a new one, or one
   * renamed or with other equipment. A template only: no place changes when a preset does, and
   * none ever held a link to one. A name the built-ins or another preset have is refused, and a
   * preset kept that does not read is never written over.
   */
  async saveEquipmentPreset(input: {
    id?: string;
    name: string;
    equipment: readonly string[];
  }): Promise<EquipmentPreset> {
    const run = this.presetsQueue.then(async () => {
      const db = await this.getDatabase();
      const now = this.now();
      let saved: EquipmentPreset | null = null;
      if (input.id !== undefined) {
        const raw = await db.get<Identified>('meta', input.id);
        saved = raw === undefined ? null : parseEquipmentPreset(raw);
        // Gone, deleted here or on another device while it was open: kept as a new one, so what
        // was typed is never lost (the review of the presets). One that does not read stays.
        if (raw !== undefined && saved === null) {
          throw new Error('That preset could not be read; it is left as it is.');
        }
      }
      const problem = presetNameProblem(input.name, this.state.equipmentPresets, input.id ?? null);
      if (problem) throw new Error(problem);
      const next = EquipmentPresetSchema.parse({
        ...(saved ?? {}),
        id:
          saved?.id ??
          `${PRESET_ID_PREFIX}${now.replace(/\D/g, '').slice(0, 14)}-${Math.random().toString(36).slice(2, 8)}`,
        name: input.name.trim(),
        // The catalog's in its order, and anything a newer copy's catalog has that this one does not
        // kept as it was (the review of the presets: a rename here dropped it).
        equipment: [
          ...normalizeEquipment(input.equipment),
          ...(saved?.equipment ?? []).filter((id) => !ALL_EQUIPMENT_IDS.includes(id)),
        ],
        createdAt: saved?.createdAt ?? now,
        updatedAt: now,
      });
      await putVerified(db, 'meta', next, { now: this.now });
      this.presetsVersion += 1;
      this.setState({ equipmentPresets: await this.presetsOnDisk(db, next) });
      return next;
    });
    this.presetsQueue = run.catch(() => undefined);
    return run;
  }

  /**
   * The presets as stored now, after a write: a pull that came while the app read the store is
   * in them, which the list from before the write lacked (the review of the presets). A store that
   * does not read leaves the list as it was, with `kept` written.
   */
  private async presetsOnDisk(db: Database, kept?: EquipmentPreset): Promise<EquipmentPreset[]> {
    const records = await db.getAll<Identified>('meta').catch(() => null);
    if (records !== null) return presetsFrom(records.filter((record) => isPresetId(record.id)));
    const others = this.state.equipmentPresets.filter((preset) => preset.id !== kept?.id);
    return sortPresets(kept ? [...others, kept] : others);
  }

  /** Deletes one of the lifter's own presets; the places filled from it stay as they are. */
  async deleteEquipmentPreset(id: string): Promise<void> {
    const run = this.presetsQueue.then(async () => {
      if (!isPresetId(id)) throw new Error('Home and Full gym are built in and stay.');
      const db = await this.getDatabase();
      await deleteVerified(db, 'meta', id);
      this.presetsVersion += 1;
      this.setState({ equipmentPresets: await this.presetsOnDisk(db) });
    });
    this.presetsQueue = run.catch(() => undefined);
    await run;
  }

  /**
   * Keeps the schedule watch's record of a change (Maintenance 36, `nextScheduleMove`), one change
   * at a time, from the record as saved.
   */
  private async recordScheduleMove(
    before: ScheduleDays,
    after: WatchedSchedule,
    back: boolean,
  ): Promise<void> {
    const run = this.scheduleMoveQueue.then(async () => {
      const db = await this.getDatabase();
      const raw = await db.get<Identified>('meta', SCHEDULE_MOVE_ID);
      const saved = raw === undefined ? null : parseScheduleMove(raw);
      // A record that does not read is never written over.
      if (raw !== undefined && saved === null) return;
      const next = nextScheduleMove(saved, before, after, this.now(), back);
      await putVerified(db, 'meta', next, { now: this.now });
      this.scheduleMoveVersion += 1;
      this.setState({ scheduleMove: next });
    });
    this.scheduleMoveQueue = run.catch(() => undefined);
    await run;
  }

  /** Turns the reading of Life Mirror's check-in on or off (item 48): the lifter's own switch. */
  async setLifeMirrorLink(on: boolean): Promise<void> {
    const run = this.lifeMirrorQueue.then(async () => {
      const db = await this.getDatabase();
      const raw = await db.get<Identified>('meta', LIFE_MIRROR_LINK_ID);
      const saved = raw === undefined ? defaultLifeMirrorLink() : parseLifeMirrorLink(raw);
      // A record that does not read is never written over.
      if (saved === null) throw new Error('The Life Mirror switch could not be read.');
      const next: LifeMirrorLink = { ...saved, on };
      await putVerified(db, 'meta', next, { now: this.now });
      this.lifeMirrorVersion += 1;
      this.setState({ lifeMirrorLink: next });
    });
    this.lifeMirrorQueue = run.catch(() => undefined);
    await run;
  }

  /**
   * Today's Life Mirror check-in for the check-in sheet (item 48), read when the sheet opens: only
   * with the lifter's switch on, a token, and the cloud copy at Life Mirror's own database, since
   * Life Mirror's address is fixed and another database holds none of its rows. Null otherwise, and
   * on anything missing or unreadable: the sheet asks as it always does, without a word. Before
   * 04:00 Life Mirror's evening is still the day before's, so there is nothing of today yet.
   */
  async lifeMirrorPrefill(): Promise<LifeMirrorPrefill | null> {
    if (!this.state.lifeMirrorLink.on) return null;
    const now = this.now();
    if (new Date(now).getHours() < 4) return null;
    try {
      const db = await this.getDatabase();
      const resolved = await resolveToken(db, this.storage, now);
      // A copy of the token healed here may have lost more: the next sync walks everything, as
      // when the app opens (the review of item 48).
      if (resolved.recover) await restartPull(db).catch(() => undefined);
      const url = await resolveCloudUrl(db, this.storage, now);
      if (!resolved.token || url !== DEFAULT_CLOUD_URL) return null;
      const client = await withinBound(this.cloudClientFor(resolved.token, url));
      return lifeMirrorPrefill(await withinBound(readLifeMirrorDay(client, localDayKey(now))));
    } catch {
      return null;
    }
  }

  /** Changes the suggestion's answers one change at a time, from the record as saved and as shown. */
  private changeTimeOffers(change: (current: TimeOffers) => TimeOffers): Promise<void> {
    const run = this.timeOffersQueue.then(async () => {
      const db = await this.getDatabase();
      const raw = await db.get<Identified>('meta', TIME_OFFERS_ID);
      const saved = raw === undefined ? emptyTimeOffers() : parseTimeOffers(raw);
      // A record that does not read is never written over.
      if (saved === null) throw new Error('What the suggestion learned could not be read.');
      const next = change(mergeTimeOffers(saved, this.state.timeOffers));
      await putVerified(db, 'meta', next, { now: this.now });
      this.timeOffersVersion += 1;
      this.setState({ timeOffers: next });
    });
    this.timeOffersQueue = run.catch(() => undefined);
    return run;
  }

  /** Forgets every offer the lifter declined (item 47): each may come again. */
  async clearDeclines(): Promise<void> {
    await this.changeDeclines(() => emptyDeclines());
  }

  /** Changes the declined offers one change at a time, each from the list the one before left. */
  private changeDeclines(change: (current: CoachDeclines) => CoachDeclines): Promise<void> {
    const run = this.declinesQueue.then(async () => {
      const db = await this.getDatabase();
      // From the record as saved and as shown: a decline a sync brought is kept (the re-check).
      const saved = parseCoachDeclines(await db.get<Identified>('meta', COACH_DECLINES_ID));
      const next = change(mergeDeclines(saved, this.state.coachDeclines));
      try {
        await putVerified(db, 'meta', next, { now: this.now });
      } catch (error) {
        // What is saved is shown, whatever the save left: memory and disk never part.
        const stored = await db.get<Identified>('meta', COACH_DECLINES_ID).catch(() => null);
        if (stored !== null) {
          this.declinesVersion += 1;
          this.setState({ coachDeclines: parseCoachDeclines(stored) });
        }
        throw error;
      }
      this.declinesVersion += 1;
      this.setState({ coachDeclines: next });
    });
    this.declinesQueue = run.catch(() => undefined);
    return run;
  }

  async setCoachFocus(muscle: MuscleId): Promise<void> {
    const focus = createFocus(muscle, this.now());
    const db = await this.getDatabase();
    await putVerified(db, 'meta', focus, { now: this.now });
    this.setState({ coachFocus: focus });
    await this.regeneratePreview();
  }

  /**
   * Swaps an exercise in today's workout. With `keep`, the exercise swapped in is used for the next
   * few weeks wherever the plan would pick the one it replaces (Maintenance 22): the plan's own
   * pick, which is the exercise this entry was first swapped from if it was swapped today. Keeping
   * the plan's own pick ends a kept swap of it. Undo on the swap puts the kept swaps back too.
   */
  async swapExercise(
    entryId: string,
    exerciseId: string,
    keep = false,
  ): Promise<RecalibrationResult | null> {
    const session = this.state.session;
    const entry = session
      ? allEntries(session.workout.blocks).find((candidate) => candidate.id === entryId)
      : undefined;
    const from = entry && session ? planOwnExercise(session.workout.blocks, entry) : undefined;
    const result = await this.recalibrate({ type: 'replace', entryId, exerciseId });
    if (!result?.ok || !keep || !from) return result;
    // The swap stands while today's workout has the exercise swapped in; Undo takes it away.
    const stands = () =>
      allEntries(this.state.session?.workout.blocks ?? []).some(
        (candidate) => candidate.exerciseId === exerciseId,
      );
    const snapshot = this.state.session?.previous ?? null;
    const change = await this.changeSwaps((current) => {
      // Undone before its turn: there is nothing to keep.
      if (!stands()) return current;
      // Keeping the plan's own pick ends a kept swap of it, a swap back that covers it too (the eighth
      // re-check of Maintenance 30).
      return from === exerciseId
        ? withoutSwap(current, from).filter(
            (swap) => !swapBackCovers(swap, from, this.favourites()),
          )
        : withSwap(current, from, exerciseId, this.now());
    });
    if (!change.saved) {
      if (!stands()) return result;
      throw new Error('The swap is made, but keeping it for four weeks could not be saved.');
    }
    const now = this.state.session;
    if (now && snapshot && now.previous === snapshot) {
      // Undo of this swap takes the kept part back too.
      this.setSession({
        ...now,
        previous: { ...snapshot, swapsBefore: change.before, swapsAfter: change.after },
      });
    } else if (!stands()) {
      // Undone while it was being saved: the kept part goes too.
      await this.changeSwaps((current) => undoSwaps(current, change.before, change.after));
    }
    return result;
  }

  /**
   * A coach card's four-week swap (Maintenance 27, items 45 and 49): the swap made and kept, and
   * only then its route step recorded. A swap not made, or not kept, records nothing (the re-check
   * of item 49); one that fails says why, here or on the overlay.
   */
  async takeCoachSwap(action: Extract<CoachAction, { kind: 'lasting-swap' }>): Promise<void> {
    const session = this.state.session;
    const entry = session
      ? allEntries(session.workout.blocks).find((candidate) => candidate.id === action.entryId)
      : undefined;
    const from = entry && session ? planOwnExercise(session.workout.blocks, entry) : undefined;
    const result = await this.swapExercise(action.entryId, action.exerciseId, true);
    const isKept = () =>
      this.activeSwaps().some((swap) => swap.from === from && swap.to === action.exerciseId);
    const { route } = action;
    if (result?.ok !== true || !isKept()) return;
    const routes = this.state.coachRoutes;
    const previous = this.state.session?.previous ?? null;
    await this.noteCoachAction(action);
    if (!route || this.state.coachRoutes === routes) return;
    // Undo takes the step back with the swap, so the coach may offer it again.
    const step = routeStepTaken(routes, this.state.coachRoutes, route.exerciseId, route.step);
    if (!step) return;
    const now = this.state.session;
    if (now && previous && now.previous === previous) {
      this.setSession({ ...now, previous: { ...previous, step } });
    } else if (!isKept()) {
      // Undone while it was being saved.
      await this.takeStepBack(step);
    }
  }

  /**
   * Ends a lasting swap. A plan not started yet is built again without it, as the coach focus and
   * the deload week do; a workout under way keeps what it has.
   */
  async stopLastingSwap(from: string): Promise<void> {
    const change = await this.changeSwaps((current) => withoutSwap(current, from));
    if (!change.saved) throw new Error('The swap could not be stopped.');
    // Turned away often before now, it is wanted back. Where that cannot be saved, the swap is still
    // stopped, and the plan offers the lift again once it is trained.
    await this.changeResets((resets) => withWantedBack(resets, from, this.now())).catch(
      () => undefined,
    );
    // The lift the swap stood in for comes back where the plan has it, as a swap back puts it back:
    // off the day's list of lifts swapped away (the twentieth review of round M).
    await this.regeneratePreview(from);
  }

  /**
   * Shows a new kept-swap list, and makes today's lines about kept swaps true of it: a workout
   * under way keeps its exercises, but a line about a swap stopped or put back follows the list.
   */
  private showSwaps(swaps: LastingSwap[]): void {
    this.swapsVersion += 1;
    this.setState({ lastingSwaps: swaps });
    const session = this.state.session;
    if (!session) return;
    const { explanation } = session.workout;
    const reasons = withSwapLines(
      explanation.reasons,
      session.workout.blocks,
      this.activeSwaps(),
      this.favourites(),
    );
    if (reasons.join('\n') === explanation.reasons.join('\n')) return;
    this.setSession({
      ...session,
      workout: { ...session.workout, explanation: { ...explanation, reasons } },
    });
  }

  /** The lasting swaps still running. */
  /** The lifter's favourites: a kept swap back never covers one (the eighth re-check of M30). */
  private favourites(): ReadonlySet<string> {
    return this.state.profile ? preferredIdsOf(this.state.profile) : new Set();
  }

  private activeSwaps(): LastingSwap[] {
    const now = this.now();
    return this.state.lastingSwaps.filter((swap) => !swapIsPast(swap, now));
  }

  /**
   * Changes the kept swaps one change at a time (Maintenance 22). Each change is worked out from
   * the list as the change before it left it, saved, and only then shown. When a save fails, the
   * list shown is read back from what is saved, so the Plan tab and the saved list agree.
   * `saved`: the change is in the saved list.
   */
  private changeSwaps(
    change: (current: LastingSwap[]) => LastingSwap[],
  ): Promise<{ before: LastingSwap[]; after: LastingSwap[]; saved: boolean }> {
    const run = this.swapsQueue.then(async () => {
      const before = this.activeSwaps();
      const after = change(before);
      if (sameSwaps(before, after)) return { before, after, saved: true };
      try {
        await this.writeSwaps(after);
        this.showSwaps(after);
        return { before, after, saved: true };
      } catch {
        const stored = await this.readSwaps().catch(() => null);
        this.showSwaps(stored ?? before);
        return { before, after, saved: stored !== null && sameSwaps(stored, after) };
      }
    });
    this.swapsQueue = run.catch(() => undefined);
    return run;
  }

  /** The kept swaps as saved. */
  private async readSwaps(): Promise<LastingSwap[]> {
    const db = await this.getDatabase();
    return parseLastingSwaps(await db.get<Identified>('meta', LASTING_SWAPS_ID), this.now());
  }

  private async writeSwaps(swaps: readonly LastingSwap[]): Promise<void> {
    const db = await this.getDatabase();
    if (swaps.length > 0) {
      await putVerified(db, 'meta', lastingSwapsRecord(swaps), { now: this.now });
    } else if ((await db.get<Identified>('meta', LASTING_SWAPS_ID)) !== undefined) {
      await deleteVerified(db, 'meta', LASTING_SWAPS_ID);
    }
  }

  async clearCoachFocus(): Promise<void> {
    const db = await this.getDatabase();
    if ((await db.get<Identified>('meta', COACH_FOCUS_ID)) !== undefined) {
      await deleteVerified(db, 'meta', COACH_FOCUS_ID);
    }
    this.setState({ coachFocus: null });
    await this.regeneratePreview();
  }

  /** A saved session that trained the focus muscle clears the focus. */
  private async reconcileCoachFocus(
    db: Database,
    record: Parameters<typeof focusSatisfiedBy>[1],
  ): Promise<void> {
    const focus = this.state.coachFocus;
    if (!focus || !focusSatisfiedBy(focus, record)) return;
    if ((await db.get<Identified>('meta', COACH_FOCUS_ID)) !== undefined) {
      await deleteVerified(db, 'meta', COACH_FOCUS_ID);
    }
    this.setState({ coachFocus: null });
  }

  /**
   * Not now. Most offers stay away for a while; the note about a workout left open is about
   * this workout only, so it stays away for this session and says so again for the next one.
   */
  async dismissCoachSignal(
    signal: Pick<CoachSignal, 'source' | 'exerciseId'> &
      Partial<Pick<CoachSignal, 'domain' | 'concern' | 'action' | 'untilNew' | 'goalsTime'>>,
  ): Promise<void> {
    // Some cards are set aside for this workout only: the one naming a workout left open, a
    // safety card, which is never declined for days, and a card with nothing to tap, which is a
    // note rather than an offer.
    // The honest goals-versus-time card keeps its reading: it comes back only when that changes
    // materially, never because time passed (Maintenance 34).
    if (signal.source === GOALS_TIME_SOURCE && signal.goalsTime) {
      const kept = { at: this.now(), ...signal.goalsTime, muscles: [...signal.goalsTime.muscles] };
      await this.changeTimeOffers((current) => ({ ...current, goalsTime: kept }));
      return;
    }
    const key =
      signal.source === UNFINISHED_SOURCE
        ? UNFINISHED_SOURCE
        : setAsideForWorkout(signal)
          ? setAsideKey(signal)
          : null;
    if (key === null) {
      await this.declineCoachSignal(signal);
      return;
    }
    const session = this.state.session;
    if (session && !session.coachAccepted.includes(key)) {
      this.setSession({ ...session, coachAccepted: [...session.coachAccepted, key] });
    }
  }

  /** Remembers a declined offer so the coach stops repeating it for a while. */
  async declineCoachSignal(signal: Pick<CoachSignal, 'source' | 'exerciseId'>): Promise<void> {
    await this.changeDeclines((current) => recordDecline(current, signal, this.now()));
  }

  /** Asks the workout screen to open its end-of-workout sheet the next time it shows. */
  requestFinish(): void {
    this.setState({ finishRequested: true });
  }

  clearFinishRequest(): void {
    if (this.state.finishRequested) this.setState({ finishRequested: false });
  }

  /** Remembers an offer the lifter took, so the coach does not make it twice in one session. */
  acceptCoachSignal(
    signal: Pick<CoachSignal, 'source' | 'exerciseId' | 'headline'> &
      Partial<Pick<CoachSignal, 'occasion'>>,
  ): void {
    const session = this.state.session;
    if (!session) return;
    const key = acceptKey(signal);
    if (session.coachAccepted.includes(key)) return;
    this.setSession({ ...session, coachAccepted: [...session.coachAccepted, key] });
  }

  /**
   * A coach card's change, tapped (Maintenance 24). A route step is in place while the change runs,
   * so its card never offers the step again once the overlay goes, and it is saved once the change
   * has landed, onto the routes as they are then (a sync may have reloaded them); a change that
   * fails, or has nothing left to change, takes back that step alone. Any other offer is marked as
   * taken once its change has landed. A step that cannot be saved stays for now, and the error
   * says the coach may offer it again.
   */
  async takeCoachChange(
    action: Extract<CoachAction, { kind: 'recalibrate' }>,
    signal: Pick<CoachSignal, 'source' | 'exerciseId' | 'headline'>,
  ): Promise<RecalibrationResult | null> {
    const route = action.route;
    const before = this.state.coachRoutes;
    const stepped = route ? this.routeStepped(route) : before;
    const stepping = stepped !== before;
    if (stepping) this.setState({ coachRoutes: stepped });
    const takeBack = () => {
      if (route && stepping)
        this.setState({
          coachRoutes: withRouteOf(this.state.coachRoutes, before, route.exerciseId),
        });
    };
    // A card's sets and range are the day's, however often it is tapped: no setting of the lifter's own.
    const { trigger } = action;
    const forToday = trigger.type === 'sets' || trigger.type === 'rep-range';
    let result: RecalibrationResult | null;
    try {
      result = await this.recalibrate(forToday ? { ...trigger, card: true } : trigger);
    } catch (error) {
      takeBack();
      throw error;
    }
    if (!result?.ok) {
      takeBack();
      return result;
    }
    if (!route) {
      this.acceptCoachSignal(signal);
      return result;
    }
    const landed = this.routeStepped(route);
    // Put in place and saved by an earlier tap of the same step.
    if (!stepping && landed === this.state.coachRoutes) return result;
    if (landed !== this.state.coachRoutes) this.setState({ coachRoutes: landed });
    const step = routeStepTaken(before, landed, route.exerciseId, route.step);
    const { session } = this.state;
    if (session?.previous && step) {
      this.setSession({ ...session, previous: { ...session.previous, step } });
    }
    try {
      await this.saveRoutes(landed);
    } catch {
      throw new Error(
        'The change is made, but this step could not be saved: the coach may offer it again.',
      );
    }
    return result;
  }

  /**
   * Takes a coach's step back with the change it made (`undoRecalibration`): undone alone, the
   * change came back with the lift's next session, which the step has a set more or its range in.
   */
  private async takeStepBack(step: RouteStepTaken): Promise<void> {
    const next = withoutRouteStep(this.state.coachRoutes, step);
    if (next === this.state.coachRoutes) return;
    this.setState({ coachRoutes: next });
    try {
      await this.saveRoutes(next);
    } catch {
      throw new Error(
        "The change is undone, but that could not be saved: the lift's next session may have it.",
      );
    }
  }

  /**
   * A coach tap: a route step that opens a sheet (a variation, a different exercise) is recorded
   * as the sheet opens. A change is recorded only once it has landed (`takeCoachChange`).
   */
  async noteCoachAction(action: CoachAction): Promise<void> {
    if (!action.route || action.kind === 'recalibrate') return;
    const next = this.routeStepped(action.route);
    if (next === this.state.coachRoutes) return;
    await this.saveRoutes(next);
    this.setState({ coachRoutes: next });
  }

  private routeStepped(route: NonNullable<CoachAction['route']>): CoachRoutes {
    return applyRouteStep(
      this.state.coachRoutes,
      route.exerciseId,
      route.step,
      route.baselineE1rm,
      this.now(),
      { volumeFirst: route.volumeFirst, reps: route.reps },
    );
  }

  private async saveRoutes(routes: CoachRoutes): Promise<void> {
    const db = await this.getDatabase();
    await putVerified(db, 'meta', routes, { now: this.now });
  }

  /** After a saved workout: open routes for new stalls, advance applied steps, close moved lifts. */
  private async reconcileCoachRoutes(
    db: Database,
    profile: UserProfile,
    now: string,
  ): Promise<void> {
    const policy = coachingPolicy(profile.experience);
    const stalls = detectStalls(this.state.readHistory, profile, policy);
    const { routes, events } = reconcileRoutes(
      this.state.coachRoutes,
      stalls,
      this.state.readHistory,
      policy,
      now,
      (exerciseId) => shortOfSets(exerciseId, profile, this.state.readHistory, now),
    );
    if (events.length === 0) return;
    await putVerified(db, 'meta', routes, { now: this.now });
    this.setState({ coachRoutes: routes });
  }

  // ---------------------------------------------------------------- storage diagnostics

  async storageDiagnostic(): Promise<StorageDiagnostic> {
    const db = await this.getDatabase();
    const counts = {} as Record<StoreName, number>;
    for (const store of STORE_NAMES) counts[store] = await db.count(store);
    const manager =
      typeof navigator !== 'undefined' && 'storage' in navigator ? navigator.storage : undefined;
    let usageBytes: number | null = null;
    let quotaBytes: number | null = null;
    let persisted: boolean | null = null;
    try {
      if (manager && typeof manager.estimate === 'function') {
        const estimate = await manager.estimate();
        usageBytes = estimate.usage ?? null;
        quotaBytes = estimate.quota ?? null;
      }
      if (manager && typeof manager.persisted === 'function') persisted = await manager.persisted();
    } catch {
      // Estimates are advisory; the counts above are the facts that matter.
    }
    const localKeys = [
      LOCAL_SETTINGS_KEY,
      ONBOARDING_DRAFT_KEY,
      SESSION_KEY,
      SESSION_RECOVERY_KEY,
      TOKEN_MIRROR_KEY,
      TOKEN_MARK_KEY,
      TOKEN_LOG_KEY,
      URL_MIRROR_KEY,
      BARCODE_MIRROR_KEY,
    ].map((key) => ({
      key,
      present: this.storage.getItem(key) !== null,
    }));
    const tokenLog = await readTokenLog(db, this.storage);
    return { usageBytes, quotaBytes, persisted, counts, localKeys, tokenLog };
  }

  /**
   * Asks once per open for this origin's storage to be kept (Maintenance 25). Chrome clears a
   * best-effort origin's database first when the phone runs low on space, and it cleared this
   * one; an installed app asking is usually granted without a prompt. Already kept: nothing asked.
   */
  async ensurePersistence(): Promise<boolean | null> {
    if (this.persistenceAsked) return null;
    this.persistenceAsked = true;
    const manager =
      typeof navigator !== 'undefined' && 'storage' in navigator ? navigator.storage : undefined;
    if (!manager || typeof manager.persisted !== 'function') return null;
    try {
      if (await manager.persisted()) return true;
      return typeof manager.persist === 'function' ? await manager.persist() : false;
    } catch {
      return null;
    }
  }

  /** Asks the browser to protect this origin's data from eviction; null when unsupported. */
  async requestPersistence(): Promise<boolean | null> {
    const manager =
      typeof navigator !== 'undefined' && 'storage' in navigator ? navigator.storage : undefined;
    if (!manager || typeof manager.persist !== 'function') return null;
    try {
      return await manager.persist();
    } catch {
      return null;
    }
  }

  /** Writes, reads back, verifies, and removes one probe record; nothing else is touched. */
  async runSaveCheck(): Promise<SaveCheckResult> {
    const checkedAt = this.now();
    const started = Date.now();
    try {
      const db = await this.getDatabase();
      const receipt = await putVerified(
        db,
        'meta',
        { id: DIAGNOSTIC_PROBE_ID, checkedAt, nonce: Math.random().toString(36).slice(2) },
        { now: this.now },
      );
      await deleteVerified(db, 'meta', DIAGNOSTIC_PROBE_ID);
      return { ok: true, ms: Date.now() - started, bytes: receipt.bytes, checkedAt };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Save check failed',
        checkedAt,
      };
    }
  }

  /**
   * Removes temporary data only: a leftover diagnostic probe, an onboarding draft
   * once setup is complete, and snapshots beyond the kept count. Workout history,
   * profile, places, notes, custom content, saved workouts, media, and an active
   * session are never touched; `dryRun` reports without removing.
   */
  async cleanupTemporaryData(options: { dryRun?: boolean } = {}): Promise<CleanupResult> {
    const db = await this.getDatabase();
    const removed: string[] = [];
    const dry = options.dryRun ?? false;
    if ((await db.get<Identified>('meta', DIAGNOSTIC_PROBE_ID)) !== undefined) {
      if (!dry) await deleteVerified(db, 'meta', DIAGNOSTIC_PROBE_ID);
      removed.push('Diagnostic probe record');
    }
    if (
      this.state.localSettings.onboardingCompletedAt &&
      this.storage.getItem(ONBOARDING_DRAFT_KEY) !== null
    ) {
      if (!dry) removeKey(ONBOARDING_DRAFT_KEY, this.storage);
      removed.push('Finished onboarding draft');
    }
    const snapshots = await this.readSnapshots(db);
    for (const stale of snapshots.slice(SNAPSHOTS_KEPT)) {
      if (!dry) await deleteVerified(db, 'backups', stale.id);
      removed.push(`Old automatic backup from ${stale.createdAt}`);
    }
    const kept = [
      `Workout history (${await db.count('workouts')})`,
      `Profile (${await db.count('profile')})`,
      `Places (${await db.count('locations')})`,
      `Notes and cues (${await db.count('customInstructions')})`,
      `Custom exercises (${await db.count('customExercises')})`,
      `Your demonstrations (${await db.count('customMedia')})`,
      `Saved workouts (${await db.count('savedWorkouts')})`,
      `Automatic backups (${Math.min(snapshots.length, SNAPSHOTS_KEPT)})`,
      ...(this.storage.getItem(SESSION_KEY) !== null ? ['Active or previewed session'] : []),
      ...(readKeptSessions(this.storage).length > 0
        ? [`Workouts kept for recovery (${readKeptSessions(this.storage).length})`]
        : []),
    ];
    return { removed, kept };
  }
}
