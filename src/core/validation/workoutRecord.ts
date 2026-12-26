import { FromLifeMirrorSchema } from './lifeMirrorLink';
import { z } from 'zod';
import { JOINTS } from '../../catalog/exercises/exerciseSchema';
import { MUSCLE_IDS } from '../../catalog/muscles/muscles';
import { ILLNESSES } from '../../engine/readiness/checkIn';
import { MAX_BACK_OFF_DROP, SET_TIERS } from '../../engine/workout/types';
import { SplitOrderSchema } from './splitOrder';

/**
 * What the Physique Goal changed of a day's plan (`PhysiqueShift`), as a plan and a workout keep it. A
 * day is read back from its numbers, so none is past what a plan could hold: a wild one is dropped.
 */
export const PhysiqueShiftSchema = z.looseObject({
  lifts: z.record(
    z.string(),
    z.looseObject({
      sets: z.number().int().min(-20).max(20),
      reps: z.number().int().min(0).max(100).optional(),
      rir: z.number().min(0).max(10).optional(),
    }),
  ),
  minutes: z.number().min(-240).max(240).optional(),
});

/**
 * A completed (or partially completed) workout as stored in IndexedDB `workouts`.
 * Every exercise of a superset is its own durable entry; the block id and kind
 * only describe how they were performed together. Warm-up sets carry their kind
 * so they never count toward working-set totals. Loose objects keep unknown
 * fields from newer versions; defaults keep Phase 3 records readable.
 */

/** A reserve check's own numbers, kept beside a working set (Maintenance 27, item 43). */
export const ReserveCheckLogSchema = z.looseObject({
  total: z.number().int().min(0).max(200),
  failedEarly: z.boolean().optional().catch(undefined),
  stopped: z.boolean().optional().catch(undefined),
  style: z.string().optional().catch(undefined),
});

/** A pain report made on an exercise during the workout (Maintenance 27, item 45). */
export const PainReportLogSchema = z.looseObject({
  exerciseId: z.string().min(1),
  joint: z.enum(JOINTS),
});

export const LoggedSetSchema = z.looseObject({
  kind: z.enum(['warmup', 'working', 'drop']),
  reps: z.number().int().min(0).max(200),
  weight: z.number().min(0).nullable().default(null),
  rir: z.number().min(0).max(10).nullable().default(null),
  completed: z.boolean().default(true),
  /** The planned set this logs, when known. */
  setIndex: z.number().int().min(0).optional(),
  targetReps: z.tuple([z.number().int().min(0), z.number().int().min(0)]).optional(),
  targetWeight: z.number().min(0).nullable().optional(),
  targetRir: z.number().min(0).max(10).optional(),
  loggedAt: z.iso.datetime().optional(),
  /**
   * The load and range the plan asked when the weights at the place made less (Maintenance 23):
   * the set is read back as the one it stood in for. An unreadable one is dropped, never the set.
   */
  asked: z
    .object({
      weight: z.number().min(0),
      reps: z.tuple([z.number().int().min(0), z.number().int().min(0)]),
    })
    .optional()
    .catch(undefined),
  /**
   * A reserve check (Maintenance 27, item 43): the set went on past the lifter's usual stop to a
   * rep that stalled. The set's own reps and reserve stay as at the stop; this keeps the reps in
   * all, whether it stalled before the stop or was stopped for pain or form, and the plan's style.
   * An unreadable one is dropped, never the set.
   */
  reserveCheck: ReserveCheckLogSchema.optional().catch(undefined),
  /**
   * The top set or a back-off of a lift on top set plus back-offs (Maintenance 32, item 11): the
   * progression reads the top set alone. An unreadable one is dropped, never the set.
   */
  tier: z.enum(SET_TIERS).optional().catch(undefined),
});

const RepRangeSchema = z.tuple([
  z.number().int().min(1).max(600),
  z.number().int().min(1).max(600),
]);

/**
 * What the lifter's own changes ask of a lift against the plan's rule (`ownMark`,
 * docs/research/adaptive-learning.md): working sets more or fewer (0, no more than the rule's), a rep
 * range in place of the rule's (`of`), and seconds more or less on its rest timer. Each part this copy
 * cannot read is dropped alone.
 */
export const OwnMarkSchema = z.looseObject({
  sets: z.number().int().min(-8).max(8).optional().catch(undefined),
  reps: RepRangeSchema.optional().catch(undefined),
  of: RepRangeSchema.optional().catch(undefined),
  rest: z.number().int().min(-600).max(600).optional().catch(undefined),
});

export const LoggedExerciseSchema = z.looseObject({
  exerciseId: z.string().min(1),
  sets: z.array(LoggedSetSchema),
  entryId: z.string().optional(),
  blockId: z.string().optional(),
  blockKind: z.enum(['straight', 'superset', 'circuit']).optional(),
  role: z.string().optional(),
  plannedSets: z.number().int().min(0).optional(),
  /** Catalog id this exercise replaced during the session, if any. */
  replacedFrom: z.string().optional(),
  /**
   * The lift to push as the plan had it (Maintenance 27, item 44): in its own place, or the week's
   * extra exposure, which the next week's counts read. An unreadable mark is dropped.
   */
  push: z.enum(['natural', 'extra']).optional().catch(undefined),
  /**
   * The back-offs' drop from the top set's load the plan had (Maintenance 32, item 11), which the
   * next session's drop starts from. An unreadable one is dropped, never the exercise.
   */
  backOffDrop: z.number().min(0).max(MAX_BACK_OFF_DROP).optional().catch(undefined),
  /**
   * The load the drop gave the back-offs off the top set as lifted, at the place (the ninth review
   * of round N): the drop's correction reads only back-offs lifted at it. An unreadable one is
   * dropped, never the exercise.
   */
  backOffAt: z.number().min(0).optional().catch(undefined),
  /**
   * Straight at the back-offs' load after a session on the structure (the fourth review of round
   * N): the lift's next top set reads past it, as past its back-offs. An unreadable mark is
   * dropped, never the exercise.
   */
  atBackOffs: z.literal(true).optional().catch(undefined),
  /** The lifter's own changes to it (`OwnMarkSchema`). An unreadable one is dropped, never the exercise. */
  own: OwnMarkSchema.optional().catch(undefined),
  /**
   * A coach's step for a stalled lift was in this session's plan and trained: the set more done, or its
   * sets at the step's range (`stepTried`). Those sessions judge it (`strategy/plateau.ts`).
   */
  tried: z.literal(true).optional().catch(undefined),
});

export const SessionRatingSchema = z.looseObject({
  effort: z.enum(['too-easy', 'right', 'too-hard']),
  pain: z.boolean().default(false),
  /** Where it hurt, when the lifter said (Maintenance 20); a joint this copy does not know is dropped, never the rating. */
  joint: z.enum(JOINTS).optional().catch(undefined),
  energyAfter: z.number().int().min(1).max(5),
  note: z.string().max(500).default(''),
});

export const PersonalRecordSchema = z.looseObject({
  exerciseId: z.string().min(1),
  kind: z.enum(['weight', 'reps-at-weight', 'volume', 'top-of-range']),
  value: z.number(),
  previous: z.number().nullable().default(null),
  detail: z.string(),
});

const TurnedAwaySchema = z.looseObject({
  exerciseId: z.string().min(1),
  why: z.string().min(1),
  /** What was trained in its place, where anything was. */
  for: z.string().min(1).optional().catch(undefined),
});

export const WorkoutRecordSchema = z.looseObject({
  id: z.string().min(1),
  startedAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable().default(null),
  locationId: z.string().nullable().default(null),
  templateId: z.string().nullable().default(null),
  title: z.string().optional(),
  entries: z.array(LoggedExerciseSchema),
  durationChoice: z
    .union([z.literal(15), z.literal(30), z.literal(45), z.literal('default')])
    .optional(),
  plannedMinutes: z.number().min(0).optional(),
  /** How long the workout's clock ran, pauses left out: a workout left open runs on. */
  elapsedSeconds: z.number().min(0).optional(),
  /**
   * The minutes it was trained (Maintenance 28, item 3): from the sets' own log times, waits of
   * more than ten minutes left out. A workout from before has none; it is measured the same way.
   */
  trainingSeconds: z.number().min(0).optional().catch(undefined),
  /**
   * The plan's own estimate, at its own pace, of the sets done (Maintenance 28, item 4): what the
   * training time is read against to learn the lifter's pace.
   */
  estimatedSeconds: z.number().min(0).optional().catch(undefined),
  endedEarly: z.boolean().default(false),
  rating: SessionRatingSchema.nullable().default(null),
  skippedExerciseIds: z.array(z.string()).default([]),
  /** Joints reported painful during the session. */
  painJoints: z.array(z.string()).default([]),
  /**
   * Each of those reports with the exercise it was made on (Maintenance 27, item 45): what a pain
   * pattern over weeks reads. A report this copy cannot read is dropped, never the rest.
   */
  painReports: z
    .array(PainReportLogSchema.nullable().catch(null))
    .transform((reports) => reports.filter((report) => report !== null))
    .optional()
    .catch(undefined),
  readiness: z
    .looseObject({
      energy: z.number(),
      soreness: z.number(),
      sleep: z.number(),
      motivation: z.number(),
      jointDiscomfort: z.array(z.string()),
      timePressure: z.boolean(),
      // Maintenance 33: a record saved before has none; one this copy cannot read is none.
      illness: z.enum(ILLNESSES).optional().catch(undefined),
      // Item 48: Life Mirror's own, and where each value came from; a check-in saved before has none,
      // and one this copy cannot read is none.
      stress: z.number().int().min(1).max(5).optional().catch(undefined),
      mood: z.number().int().min(1).max(5).optional().catch(undefined),
      fromLifeMirror: FromLifeMirrorSchema,
    })
    .nullable()
    .default(null),
  /**
   * When its check-in was told (Maintenance 33, the fifth review): a check-in holds for every plan
   * of its day and is saved with each workout of it, read as the one check-in told wherever check-ins
   * are counted (`oncePerCheckIn`). A record saved before has none: its check-in is its own.
   */
  checkInAt: z.iso.datetime().optional().catch(undefined),
  /**
   * The muscles its plan's time fit cut from the plan's own sets (Maintenance 34): the next plans
   * spare them. A record saved before has none, as one this copy cannot read.
   */
  fitCut: z.array(z.enum(MUSCLE_IDS)).optional().catch(undefined),
  /**
   * What the Physique Goal changed of its plan (`shiftBetween`): the sessions after it are chosen as
   * if it had not. Absent where it changed nothing, as in one saved before.
   */
  physiqueShift: PhysiqueShiftSchema.optional().catch(undefined),
  /**
   * The split's order it was trained in (Maintenance 38), where its day was one of the order's and its
   * session the one the order gave the day: the order holds for its week (`heldOrder`). A record saved
   * before has none, as one this copy cannot read.
   */
  splitOrder: SplitOrderSchema.optional().catch(undefined),
  /**
   * The lifts of its plan the lifter turned away, none of them trained: swapped by hand (`swap`) for
   * the one named, skipped with others still to come (`skip`), or left out for comfort (`comfort`).
   * What the app reads as a habit once it is one (`planning/turnedAway.ts`). `why` is a plain string,
   * so a copy of the app from before a new one still reads the record; one that fails to read is
   * dropped alone. Absent where nothing was, as in a record saved before.
   */
  turnedAway: z
    .array(TurnedAwaySchema.nullable().catch(null))
    .transform((lifts) => lifts.filter((lift) => lift !== null))
    .optional()
    .catch(undefined),
  /** Personal records set by this session, detected when it was saved. */
  prs: z.array(PersonalRecordSchema).default([]),
});

export type WorkoutRecord = z.infer<typeof WorkoutRecordSchema>;
export type LoggedSet = z.infer<typeof LoggedSetSchema>;
export type LoggedExercise = z.infer<typeof LoggedExerciseSchema>;
export type SessionRating = z.infer<typeof SessionRatingSchema>;

/** Parses whatever is in the store, dropping records the schema cannot read. */
export function parseWorkoutRecords(raw: readonly unknown[]): WorkoutRecord[] {
  return raw
    .map((record) => WorkoutRecordSchema.safeParse(record))
    .filter((result) => result.success)
    .map((result) => result.data)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}
