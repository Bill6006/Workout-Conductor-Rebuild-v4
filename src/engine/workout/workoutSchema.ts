import { z } from 'zod';
import { TRAINING_ROLES } from '../../catalog/exercises/exerciseSchema';
import { MOVEMENT_PATTERN_IDS } from '../../catalog/movementPatterns/movementPatterns';
import { MUSCLE_IDS } from '../../catalog/muscles/muscles';
import { PhysiqueShiftSchema } from '../../core/validation/workoutRecord';
import { MAX_BACK_OFF_DROP, PROGRESSION_MODES, SET_TIERS, type GeneratedWorkout } from './types';

/**
 * Zod schemas for the generated workout, used only where a workout crosses a
 * storage boundary (the persisted session). Loose objects keep fields a newer
 * build may add; the closed sets (roles, muscles, kinds) stay strict so a
 * corrupt value can never reach the screen.
 */

export const SetPrescriptionSchema = z.looseObject({
  index: z.number().int().min(0),
  kind: z.enum(['warmup', 'working', 'drop']),
  targetReps: z.tuple([z.number().int().min(0), z.number().int().min(0)]),
  targetRir: z.number().min(0).max(10),
  targetWeight: z.number().min(0).nullable(),
  restSeconds: z.number().min(0),
  // What a set the weights at the place pushed stands in for (Maintenance 23); advisory, so an
  // unreadable one is dropped, never the workout.
  asked: z
    .object({
      weight: z.number().min(0),
      reps: z.tuple([z.number().int().min(0), z.number().int().min(0)]),
    })
    .optional()
    .catch(undefined),
  // Maintenance 32, item 11: the top set or a back-off; optional, and dropped rather than refused.
  tier: z.enum(SET_TIERS).optional().catch(undefined),
});

// Why a target is what it is: advisory. A note this copy of the app cannot read (one written
// by a newer copy, say) is dropped rather than costing the whole workout.
const EntryProgressionSchema = z.looseObject({
  mode: z.enum(PROGRESSION_MODES),
  evidence: z.array(z.string()),
  sessions: z.number().int().min(0),
  viaFamily: z.boolean(),
  confidence: z.enum(['low', 'medium', 'high']),
  setsAdvice: z.union([z.literal(0), z.literal(1)]),
  capped: z.looseObject({ at: z.number() }).optional(),
  rack: z
    .looseObject({
      asked: z.number(),
      loaded: z.number(),
      extra: z.number().int().min(0),
      line: z.string(),
    })
    .optional()
    .catch(undefined),
  // The weight the target moved from (Maintenance 23), for the step rule in a refit.
  from: z.number().optional().catch(undefined),
  // Steps the session or the lifter's habit moved the target (Maintenance 24), for the coach.
  nudged: z.number().int().optional().catch(undefined),
  // A lift done at bodyweight that fell short of its floor (Maintenance 21).
  short: z
    .looseObject({
      sessions: z.number().int().min(0),
      floor: z.number().int().min(0),
    })
    .optional()
    .catch(undefined),
  // Maintenance 26, the re-check of item 42: the session read missed its floor on its first
  // set, and a target an entered max raised. A hard start reads neither.
  missed: z.boolean().optional().catch(undefined),
  fromMax: z.boolean().optional().catch(undefined),
  // The third pass: a saved workout's targets, from the day it was saved.
  saved: z.boolean().optional().catch(undefined),
  // The fourth pass: a target read from another rep range.
  otherRange: z.boolean().optional().catch(undefined),
});

// The sets the week's need gave a lift, and the muscles they are for (Maintenance 34): optional, and
// dropped rather than refused, the sets then the lift's own.
const CarriedSchema = z.number().int().min(1).optional().catch(undefined);
const CarriedForSchema = z.array(z.enum(MUSCLE_IDS)).optional().catch(undefined);
/** What some of them are for, where not the week (`givenOn`): unreadable, they are the week's. */
const AsksSchema = z
  .looseObject({
    own: z.number().int().min(1).optional().catch(undefined),
    coach: z.literal(true).optional().catch(undefined),
  })
  .optional()
  .catch(undefined);
const GivenSetSchema = z.number().int().min(0);

/** What a lift showed before its lifter changed it (`ManualEdits.from`): dropped alone when unreadable. */
const ShownBeforeSchema = z
  .looseObject({
    sets: z.number().int().min(0).max(20).optional().catch(undefined),
    given: z
      .looseObject({ own: GivenSetSchema, coach: GivenSetSchema, week: GivenSetSchema })
      .optional()
      .catch(undefined),
    reps: z
      .tuple([z.number().int().min(0), z.number().int().min(0)])
      .optional()
      .catch(undefined),
  })
  .optional()
  .catch(undefined);

// The lift as the plan had it under an ease (a hard start's, Maintenance 26, the sixth pass of
// item 42; the lighter option's, Maintenance 33): dropped when unreadable.
const EasedRecordSchema = z.looseObject({
  // The exercise it was for: a mark left on another one is no record of it (the seventh pass).
  exerciseId: z.string().optional().catch(undefined),
  sets: z.array(SetPrescriptionSchema).optional().catch(undefined),
  progression: EntryProgressionSchema.optional().catch(undefined),
  // The lift's own settings with those sets (the ninth pass): dropped when unreadable, the
  // sets then given back alone.
  settings: z
    .looseObject({
      restSeconds: z.number().min(0),
      warmupSets: z.number().int().min(0),
      dropSet: z.boolean(),
      manual: z
        .looseObject({
          weight: z.boolean().optional(),
          backOffs: z.number().min(0).optional().catch(undefined),
          reps: z.boolean().optional(),
          sets: z.boolean().optional(),
          rest: z.boolean().optional(),
          from: ShownBeforeSchema,
        })
        .optional(),
      blockRest: z.number().min(0).optional(),
    })
    .optional()
    .catch(undefined),
  // The week's sets among them, as on the lift.
  carried: CarriedSchema,
  carriedFor: CarriedForSchema,
  asks: AsksSchema,
  // Under way: kept for good (the eighth pass).
  kept: z.boolean().optional().catch(undefined),
  // The lighter option's (Maintenance 33, the fifth review): a record before has none.
  lighter: z.literal(true).optional().catch(undefined),
});

export const WorkoutEntrySchema = z.looseObject({
  id: z.string().min(1),
  exerciseId: z.string().min(1),
  role: z.enum(TRAINING_ROLES),
  sets: z.array(SetPrescriptionSchema),
  restSeconds: z.number().min(0),
  warmupSets: z.number().int().min(0),
  dropSet: z.boolean(),
  chosenFor: z.array(z.enum(MUSCLE_IDS)),
  locked: z.boolean(),
  pinned: z.boolean(),
  slot: z.number().int().min(0).optional(),
  replacedFrom: z.string().optional(),
  standsFor: z.string().optional().catch(undefined),
  // The lift to push (Maintenance 27, item 44): in its own place in the plan, or the week's extra
  // exposure. An unreadable mark is dropped, never the entry.
  push: z.enum(['natural', 'extra']).optional().catch(undefined),
  // Maintenance 32, item 11: the back-offs' drop; optional, and dropped rather than refused.
  backOffDrop: z.number().min(0).max(MAX_BACK_OFF_DROP).optional().catch(undefined),
  // The load the drop gave the back-offs off the top set as lifted (the eleventh review of round
  // N); optional, and dropped rather than refused (the twelfth: one this copy could not read went
  // into the saved workout, and its feedback passed over every back-off).
  backOffAt: z.number().min(0).optional().catch(undefined),
  // Straight at the back-offs' load after a session on the structure (the fourth review of round
  // N); optional, and dropped rather than refused.
  atBackOffs: z.literal(true).optional().catch(undefined),
  // The sets the week's need gave the lift (Maintenance 34).
  carried: CarriedSchema,
  carriedFor: CarriedForSchema,
  // Those of them its lifter or a coach's step asks for (docs/research/adaptive-learning.md).
  asks: AsksSchema,
  // A set moved for the Physique Goal: on the lift that took it, the lifts that gave; on the lift
  // that gave, where it went. Optional, each dropped alone rather than refused: the next change
  // then settles the two lifts (`settleGiven`), the set staying where it is or going back.
  carriedFrom: z.array(z.string().min(1)).optional().catch(undefined),
  gave: z
    .looseObject({
      to: z.string().min(1),
      for: z.enum(MUSCLE_IDS),
      by: z.enum(['own', 'coach']).optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
  progression: EntryProgressionSchema.optional().catch(undefined),
  manual: z
    .looseObject({
      weight: z.boolean().optional(),
      // The ninth review of round N: dropped alone when unreadable, the back-offs then following
      // the top set.
      backOffs: z.number().min(0).optional().catch(undefined),
      reps: z.boolean().optional(),
      sets: z.boolean().optional(),
      rest: z.boolean().optional(),
      from: ShownBeforeSchema,
    })
    .optional(),
  // Stopped at its logged sets where the place could not equip it, and the working sets it
  // still owed. An unreadable note is dropped rather than costing the whole workout.
  stopped: z
    .looseObject({
      owed: z.number().int().min(0),
      why: z.enum(['place', 'swap', 'skip']).optional().catch(undefined),
      // The plan an ease kept on the lift when it stopped (the third review of Maintenance 33):
      // optional, and dropped alone when unreadable.
      record: EasedRecordSchema.optional().catch(undefined),
      // The sets moved for the Physique Goal that went home with the stop: optional, dropped alone.
      moved: z.number().int().min(1).optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
  // The lift as the plan had it under a hard start's ease (Maintenance 26, the sixth pass of
  // item 42): dropped when unreadable, the lift then kept as it shows.
  eased: EasedRecordSchema.optional().catch(undefined),
  // The sets the day's floor holds as they were (the third review of Maintenance 33): optional, and
  // dropped alone when unreadable, the lift then kept as it shows.
  floored: z.array(SetPrescriptionSchema).optional().catch(undefined),
});

export const WorkoutBlockSchema = z.looseObject({
  id: z.string().min(1),
  kind: z.enum(['straight', 'superset', 'circuit']),
  label: z.string(),
  entries: z.array(WorkoutEntrySchema).min(1),
  rounds: z.number().int().min(0),
  restBetweenRoundsSeconds: z.number().min(0),
});

const DurationChoiceSchema = z.union([
  z.literal(15),
  z.literal(30),
  z.literal(45),
  z.literal('default'),
]);

const MusclePrioritySchema = z.looseObject({
  muscle: z.enum(MUSCLE_IDS),
  weight: z.number(),
  reason: z.string(),
  weeklySetsDone: z.number(),
  weeklyTarget: z.number(),
  daysSinceTrained: z.number().nullable(),
});

export const GeneratedWorkoutSchema = z.looseObject({
  id: z.string().min(1),
  templateId: z.string().min(1),
  title: z.string().min(1),
  goal: z.string(),
  generatedAt: z.iso.datetime(),
  locationId: z.string().nullable(),
  duration: z.looseObject({
    choice: DurationChoiceSchema,
    targetMinutes: z.number(),
    defaultMinutes: z.number(),
    estimatedMinutes: z.number(),
    overByMinutes: z.number(),
    pace: z.number().positive().optional().catch(undefined),
  }),
  musclePriorities: z.array(MusclePrioritySchema),
  blocks: z.array(WorkoutBlockSchema),
  warmup: z.looseObject({
    generalMinutes: z.number(),
    rampEntryIds: z.array(z.string()),
    note: z.string(),
  }),
  explanation: z.looseObject({
    summary: z.string(),
    reasons: z.array(z.string()),
    fittingSteps: z.array(z.string()),
    time: z.looseObject({
      warmupMinutes: z.number(),
      workMinutes: z.number(),
      restMinutes: z.number(),
      transitionMinutes: z.number(),
      // Maintenance 28, the review of item 4: optional, and dropped rather than refused.
      paceMinutes: z.number().optional().catch(undefined),
      totalMinutes: z.number(),
    }),
  }),
  confidence: z.enum(['high', 'medium', 'low']),
  compromises: z.array(z.string()),
  recalibration: z.looseObject({
    version: z.number().int().min(1),
    lastTrigger: z.string().nullable(),
  }),
  // Maintenance 31, the seventh review of round M: optional, and dropped rather than refused; a
  // plan without it lays its catch-up out again at its next rebuild.
  catchUpSlots: z
    .array(
      z.looseObject({
        pattern: z.enum(MOVEMENT_PATTERN_IDS),
        role: z.enum(TRAINING_ROLES),
        muscles: z.array(z.enum(MUSCLE_IDS)),
        sets: z.number().int().min(1).optional(),
        minRir: z.number().min(0).max(5).optional(),
        // The ninth review: dropped alone when unreadable, the slot then ordered by its number.
        after: z.number().int().min(0).optional().catch(undefined),
      }),
    )
    .optional()
    .catch(undefined),
  // What the time fit cut (Maintenance 34): optional, and dropped rather than refused.
  fitCut: z.array(z.enum(MUSCLE_IDS)).optional().catch(undefined),
  // The places given to the Physique Goal: optional, and dropped rather than refused; a plan without
  // them is laid out again as the split has it.
  places: z
    .array(
      z.looseObject({
        slot: z.number().int().min(0),
        from: z.string(),
        for: z.enum(MUSCLE_IDS),
        to: z.number().int().min(0).optional(),
        sets: z.number().int().min(1).max(5),
      }),
    )
    .optional()
    .catch(undefined),
  // What the Physique Goal changed of the plan: optional, and dropped rather than refused.
  physiqueShift: PhysiqueShiftSchema.optional().catch(undefined),
  // What the lifter is told it changed, the goal the plan was made for, why it added nothing, and the
  // muscles as the goals alone rank them: words and labels, each optional and dropped rather than
  // refused. The reason is any text, so one a newer copy of the app writes is read, and told plainly.
  physiqueToday: PhysiqueShiftSchema.optional().catch(undefined),
  physiqueOf: z.string().optional().catch(undefined),
  physiqueStill: z
    .looseObject({
      why: z.string(),
      muscles: z.array(z.enum(MUSCLE_IDS)).optional().catch(undefined),
    })
    .optional()
    .catch(undefined),
  ownPriorities: z.array(MusclePrioritySchema).optional().catch(undefined),
});

/** The parsed shape is structurally the engine's GeneratedWorkout. */
export function parseGeneratedWorkout(value: unknown): GeneratedWorkout | null {
  const result = GeneratedWorkoutSchema.safeParse(value);
  return result.success ? (result.data as GeneratedWorkout) : null;
}
