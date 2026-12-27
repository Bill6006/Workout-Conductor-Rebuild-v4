import type { CatalogExercise, TrainingRole } from '../../catalog/exercises/exerciseSchema';
import type { MovementPatternId } from '../../catalog/movementPatterns/movementPatterns';
import type { MuscleId } from '../../catalog/muscles/muscles';

/**
 * The generated workout data model. One block per list row: a straight block
 * holds one exercise, a superset block holds exactly two moves, a circuit
 * block holds three or more. Every set carries its own kind so warm-up and
 * drop sets are never confused with working sets.
 */

export type DurationChoice = 15 | 30 | 45 | 'default';

export type SetKind = 'warmup' | 'working' | 'drop';

/**
 * A lift on top set plus back-offs (Maintenance 32, item 11): its first working set is the top set,
 * the rest are back-offs. Both stay working sets, so every count of working sets reads them alike.
 */
export const SET_TIERS = ['top', 'back-off'] as const;
export type SetTier = (typeof SET_TIERS)[number];

/** The widest drop from the top set's load a back-off ever takes (item 11: the trials' range). */
export const MAX_BACK_OFF_DROP = 0.2;

/**
 * The template ids a catch-up and a second workout are planned as (Maintenance 31). Neither takes a
 * place in the split's rotation: the day's own sessions keep their order.
 */
export const CATCH_UP_TEMPLATE_IDS = { 'catch-up': 'catch-up', second: 'second-workout' } as const;

/**
 * A day of the split's order across the lifter's days (Maintenance 38, the owner's decision of
 * 2026-10-31: "Keep my available training days fixed and reorder the split only when another order
 * is meaningfully better for recovery, performance, frequency, and my goals"): the local day, the
 * template the order gives it, and the template the split's own rotation gave it.
 */
export type SplitOrderDay = {
  day: string;
  templateId: string;
  was: string;
};

/**
 * The split's order for the week ahead, and what it spares: the muscles it keeps out of their
 * windows the whole week (`spared`), and those it brings back inside them on fewer days (`fewer`).
 * A plain type, so a workout record keeps one as it is (`WorkoutRecord.splitOrder`).
 */
export type SplitOrder = {
  days: SplitOrderDay[];
  spared: MuscleId[];
  fewer: MuscleId[];
  /** The days ticked and the sessions a week it was read for (`scheduleOf`): none, none held. */
  schedule?: string;
};

/**
 * A plan the lifter's own hand emptied today (the twentieth review of round M): the day's offer it
 * was for (`offerKey`) and the layout it was laid out on (its template).
 */
export interface EmptiedPlan {
  offer: string;
  layout: string;
}

/**
 * Every way the progression engine arrives at a target, as one list. The
 * stored-session reader validates against this same list, so the two can never
 * drift apart again: when they did, a workout in progress whose targets came
 * from 'return' or 'estimate' could not be read back after the app reopened,
 * and was replaced by a fresh one (Maintenance 17).
 */
export const PROGRESSION_MODES = [
  'start',
  'double',
  'weight',
  'reps',
  'sets',
  'maintain',
  'deload',
  'regress',
  // Back after three weeks or more: a percentage of the estimated max.
  'return',
  // A new variation, or a rep range the lift has not been run at lately: a share of an estimated max.
  'estimate',
] as const;

export type ProgressionMode = (typeof PROGRESSION_MODES)[number];

/** Why an entry's loads and reps are what they are, from the progression engine. */
export interface EntryProgression {
  mode: ProgressionMode;
  evidence: string[];
  sessions: number;
  viaFamily: boolean;
  confidence: 'low' | 'medium' | 'high';
  /** 1 when an extra set is worth offering; never applied automatically. */
  setsAdvice: 0 | 1;
  /** Set when the load is held at the heaviest weight the place has and the reps pushed instead. */
  capped?: { at: number };
  /** Set when the weights here could not make the load asked for: what they make, and the line by the target. */
  rack?: RackNote;
  /** A lift done at bodyweight fell short of its floor this many sessions running (Maintenance 21). */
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
   * Read from a session at another rep range (Maintenance 26, the fourth pass of item 42): a hard
   * start does not read it.
   */
  otherRange?: boolean;
  /**
   * Read on the day a saved workout was saved, and loaded today (Maintenance 26, the third pass of
   * item 42): not today's target, so a hard start does not read it.
   */
  saved?: boolean;
  /**
   * The weight the target moved from, the last one lifted (Maintenance 23): a refit applies the
   * step rule from it, as the plan did.
   */
  from?: number;
  /**
   * Steps the target moved for the work before it today or the lifter's own habit, down when
   * negative (Maintenance 24): the coach reads a step down as a lighter day the plan chose.
   */
  nudged?: number;
}

/** Sessions in a row a lift done at bodyweight ended under the bottom of its range, and that floor. */
export interface ShortRun {
  sessions: number;
  floor: number;
}

/** Weights that changed a target: the load asked for, the one loaded, the reps added, and why. */
export interface RackNote {
  asked: number;
  loaded: number;
  /** Reps added to each end of the range to keep the effort. */
  extra: number;
  /** The line by the target, for example "No 2.5s today: 95 instead of 100, two extra reps." */
  line: string;
}

/** Values the user set by hand this session; the engines never override them. */
export interface ManualEdits {
  weight?: boolean;
  /**
   * The weight the back-offs took by hand once their top set was done (Maintenance 32, the ninth
   * review of round N): every replay of them starts from it, the top set's log, corrected or taken
   * back, moving them no more. Absent where the weight set by hand is the top set's.
   */
  backOffs?: number;
  reps?: boolean;
  sets?: boolean;
  rest?: boolean;
  /**
   * What the lift showed before the first change by hand of each kind: the working sets, those of
   * them it was given, and the range the lifter changed, for what the saved workout says of their
   * own settings (`ownMark`).
   */
  from?: { sets?: number; given?: GivenSets; reps?: [number, number] };
}

/** The sets a lift was given over its own (`carried`), by what they are for. */
export interface GivenSets {
  /** Those its lifter keeps adding. */
  own: number;
  /** The one of a coach's step being tried. */
  coach: number;
  /** Those the week is short of. */
  week: number;
}

/** What a lift's `carried` sets are for: those marked as asked for apart from the week, and the week's. */
export function givenOn(entry: Pick<WorkoutEntry, 'carried' | 'asks'>): GivenSets {
  const all = entry.carried ?? 0;
  const coach = entry.asks?.coach ? Math.min(1, all) : 0;
  const own = Math.min(entry.asks?.own ?? 0, all - coach);
  return { own, coach, week: all - coach - own };
}

/** Marks the sets a lift was given over its own. */
export function markGiven(
  entry: Pick<WorkoutEntry, 'carried' | 'carriedFor' | 'asks'>,
  { own, coach, week }: GivenSets,
): void {
  const all = own + coach + week;
  if (all > 0) entry.carried = all;
  else delete entry.carried;
  if (week === 0) delete entry.carriedFor;
  if (own + coach === 0) delete entry.asks;
  else entry.asks = { ...(own > 0 ? { own } : {}), ...(coach > 0 ? { coach: true } : {}) };
}

/**
 * Marks a lift as holding so many fewer of the sets it was given, as they went in the other way round:
 * first those its lifter keeps adding, which the line under the lift says a set taken off ends, then a
 * coach's step's, and the week's last.
 */
export function fewerGiven(
  entry: Pick<WorkoutEntry, 'carried' | 'carriedFor' | 'asks'>,
  gone: number,
): void {
  const given = givenOn(entry);
  let left = gone;
  for (const why of ['own', 'coach', 'week'] as const) {
    const off = Math.min(left, given[why]);
    given[why] -= off;
    left -= off;
  }
  markGiven(entry, given);
}

export interface SetPrescription {
  index: number;
  kind: SetKind;
  targetReps: [number, number];
  targetRir: number;
  /** Load targets arrive with the progression engine (Phase 6). */
  targetWeight: number | null;
  restSeconds: number;
  /**
   * The weights at the place made less than the plan asked, so this set is lighter with more
   * reps: the load and range it stands in for (Maintenance 23). Absent on any other set.
   */
  asked?: { weight: number; reps: [number, number] };
  /** The top set or a back-off of a lift on top set plus back-offs (item 11); absent otherwise. */
  tier?: SetTier;
}

export interface WorkoutEntry {
  id: string;
  exerciseId: string;
  role: TrainingRole;
  sets: SetPrescription[];
  restSeconds: number;
  warmupSets: number;
  dropSet: boolean;
  /** Muscle priority this entry was chosen for. */
  chosenFor: MuscleId[];
  locked: boolean;
  pinned: boolean;
  /** Template slot this entry fills; kept entries return to the same slot when the rest is rebuilt. */
  slot?: number;
  /** Catalog id this entry replaced, when the user or the engine swapped it this session. */
  replacedFrom?: string;
  /**
   * The plan's own pick this entry stands in for, when a kept swap put it here: the swap's
   * exercise, or the next best when that one could not join (Maintenance 22). It stays when the
   * lifter swaps the entry today, which `replacedFrom` then says.
   */
  standsFor?: string;
  /**
   * The lift to push (Maintenance 27, item 44): `natural` in a place the plan has for it, `extra`
   * as the week's extra exposure the push adds. It leads, and the time fit never leaves it out.
   */
  push?: PushMark;
  /**
   * A lift on top set plus back-offs (Maintenance 32, item 11): the back-offs' drop from the top
   * set's load, as a fraction. Absent on a lift on straight sets.
   */
  backOffDrop?: number;
  /**
   * The load the drop gave the back-offs off the top set as lifted, with the weights the place had
   * as it was lifted (the eleventh review of round N: worked out at the finish, a plate marked
   * missing after moved it), set as the top set is logged. The saved session keeps it while the top
   * set stands lifted, for the drop's correction to read only back-offs lifted at it.
   */
  backOffAt?: number;
  /**
   * The sets the day's floor holds (an illness, Maintenance 33), as they were before it held them:
   * the plan under the floor, given back where the floor goes (the third review of Maintenance 33).
   */
  floored?: SetPrescription[];
  /**
   * A lift on straight sets at the back-offs' load, after a session on the structure (the fourth
   * review of round N): its top set reads past such a day, as past its back-offs.
   */
  atBackOffs?: true;
  /**
   * How many of this lift's sets the week's need gave it, beyond the plan's own (Maintenance 34, the
   * need carried forward): sets like its others, so any still to do may stand for them, the last
   * first. Absent on a lift with none.
   */
  carried?: number;
  /** The muscles those sets are for (Maintenance 34): their lines name them. */
  carriedFor?: MuscleId[];
  /**
   * Of those sets, the ones asked for apart from the week's need (docs/research/adaptive-learning.md):
   * how many its lifter keeps adding, and whether one is a coach's step being tried. Read by
   * `givenOn`. Absent on a lift with none.
   */
  asks?: { own?: number; coach?: true };
  /**
   * The lifts that gave this one a set for the Physique Goal (docs/research/physique-goal.md), by
   * their ids: one for each set moved to it, each among its `carried` sets. Absent with none.
   */
  carriedFrom?: string[];
  /**
   * The set this lift gave another for the Physique Goal: the lift that took it, and the muscle it
   * was for. It takes the set back once that lift no longer holds it (`settleGiven`). `by`, where it
   * was for a coach's step on that lift or for the sets its lifter keeps adding there (`asks`).
   */
  gave?: { to: string; for: MuscleId; by?: 'own' | 'coach' };
  progression?: EntryProgression;
  manual?: ManualEdits;
  /**
   * Stopped at its logged sets, because a place could not equip it or it was swapped out once
   * started: the working sets it still owed then, which a stand-in carries through every later
   * rebuild.
   */
  stopped?: StoppedWork;
  /**
   * A hard start's ease on this lift (Maintenance 26, item 42): the lift as the plan had it, its
   * sets and reasons before the ease, given back exactly when the ease comes off (the sixth pass).
   * `kept` once a change is made while the lift is under way (the eighth pass), or on what comes
   * in for such a lift swapped in place (the fourteenth): it keeps the ease for good, never given
   * back in the workout, its sets kept for a saved copy, which gives the plan back; on a lift begun
   * before the ease, with no sets, it is never eased.
   */
  eased?: {
    exerciseId?: string;
    sets?: SetPrescription[];
    progression?: EntryProgression;
    /**
     * The lift's own settings with those sets (the ninth pass): given back with them, so a copy
     * saved after changes on a lift under way is the lift as it was, not its sets under settings
     * made since.
     */
    settings?: EasedSettings;
    /**
     * The sets of those the week's need gave the lift, and the muscles they are for (`carried`): a
     * hard start holds them back over the plan, never out of it, so they come back with the lift,
     * still the week's for the day to hold back.
     */
    carried?: number;
    carriedFor?: MuscleId[];
    asks?: WorkoutEntry['asks'];
    kept?: boolean;
    /**
     * Laid by the lighter option on a lift under way (Maintenance 33, the fifth review): a copy gives
     * what stands in for such a lift, once it stops, the sets the ease took from it, as the plan
     * has them; a hard start's ease keeps what it left (item 42's known limit).
     */
    lighter?: true;
  };
}

export interface EasedSettings {
  restSeconds: number;
  warmupSets: number;
  dropSet: boolean;
  manual?: ManualEdits;
  /** The rest between rounds of a block of its own. */
  blockRest?: number;
}

export interface StoppedWork {
  owed: number;
  /**
   * Why it stopped: `place`, the place could not equip it (it picks up again where it fits);
   * `swap`, it was swapped out once started (it stays stopped unless swapped back); `skip`, the
   * exercise carrying its sets was skipped, or on a day off the plan nothing could carry them (the
   * sixteenth review of round M), so it owes nothing more. An entry with no reason written stopped
   * at a place.
   */
  why?: 'place' | 'swap' | 'skip';
  /**
   * The plan an ease kept on the lift (its `eased` record) when it stopped (the third review of
   * Maintenance 33): a swap back gives it back as the lift's record, so a saved copy has the plan
   * back; a lift picked up again drops it with the rest of what stopped it.
   */
  record?: NonNullable<WorkoutEntry['eased']>;
  /**
   * The sets moved to it for the Physique Goal still to come as it stopped: they went home with the
   * stop, no part of `owed`. What stands in for it may be given as many again, so it never has more
   * sets than the lift had left. Absent with none.
   */
  moved?: number;
}

/** The lift to push in a plan (Maintenance 27, item 44): in its own place, or the extra exposure. */
export type PushMark = 'natural' | 'extra';

export type BlockKind = 'straight' | 'superset' | 'circuit';

export interface WorkoutBlock {
  id: string;
  kind: BlockKind;
  /** One readable canonical list row, for example "A1 Cable Fly + A2 Lateral Raise". */
  label: string;
  entries: WorkoutEntry[];
  rounds: number;
  restBetweenRoundsSeconds: number;
}

export interface MusclePriority {
  muscle: MuscleId;
  weight: number;
  reason: string;
  weeklySetsDone: number;
  weeklyTarget: number;
  daysSinceTrained: number | null;
}

export interface WarmupPlan {
  generalMinutes: number;
  rampEntryIds: string[];
  note: string;
}

export interface TimeBreakdown {
  warmupMinutes: number;
  workMinutes: number;
  restMinutes: number;
  transitionMinutes: number;
  /**
   * The minutes the lifter's own pace adds to the plan's own parts, or takes away when below zero
   * (Maintenance 28, the review of item 4). Absent at the plan's own pace.
   */
  paceMinutes?: number;
  totalMinutes: number;
}

export interface WorkoutExplanation {
  summary: string;
  reasons: string[];
  fittingSteps: string[];
  time: TimeBreakdown;
}

/** A slot of a catch-up's or a second workout's layout (Maintenance 31). */
export interface CatchUpSlot {
  pattern: MovementPatternId;
  role: TrainingRole;
  muscles: MuscleId[];
  /** The catch-up's sets for the slot: never more than the role's own. */
  sets?: number;
  /** The catch-up's fewest reps in reserve for the slot. */
  minRir?: number;
  /**
   * A slot added for a muscle a slot's lift misses: the slot it comes right after in the plan's
   * order (the ninth review of round M). It keeps its own number, after the layout's.
   */
  after?: number;
}

export interface GeneratedWorkout {
  id: string;
  templateId: string;
  title: string;
  goal: string;
  generatedAt: string;
  locationId: string | null;
  duration: {
    choice: DurationChoice;
    targetMinutes: number;
    defaultMinutes: number;
    estimatedMinutes: number;
    overByMinutes: number;
    /**
     * The lifter's own pace the plan was fitted to (Maintenance 28, item 4): what its minutes are
     * multiplied by, read again by every later estimate of it. Absent is the plan's own pace.
     */
    pace?: number;
  };
  musclePriorities: MusclePriority[];
  blocks: WorkoutBlock[];
  warmup: WarmupPlan;
  explanation: WorkoutExplanation;
  confidence: 'high' | 'medium' | 'low';
  compromises: string[];
  recalibration: { version: number; lastTrigger: string | null };
  /**
   * A catch-up's or a second workout's slots as laid out (the seventh review of round M): a rebuild
   * around what the plan keeps fills these, so each lift kept stays in its own slot; one built
   * whole lays them out again from what the place has.
   */
  catchUpSlots?: CatchUpSlot[];
  /**
   * The muscles the time fit cut from the plan's own sets (Maintenance 34): the next plans spare
   * them. Absent when the fit cut none.
   */
  fitCut?: MuscleId[];
  /**
   * The places the day gave the Physique Goal (docs/research/physique-delivery.md): a rebuild around
   * what the plan keeps lays the day out with them again. Absent where it gave none.
   */
  places?: PlaceGiven[];
  /**
   * What the Physique Goal changed of the day's plan (`shiftBetween`): the sessions after it are
   * chosen as if it had not. Absent where it changed nothing.
   */
  physiqueShift?: PhysiqueShift;
  /**
   * What the lifter is told it changed (`physiqueChange`): the day beside the one their goals alone give
   * the log as it was trained, which is the day a switch to Balanced gives. `physiqueShift` is beside the
   * one they would have given had there never been a physique, and once it had changed an earlier day of
   * the week the two differ. No lifts where the day differs in another way; absent where it is the same.
   */
  physiqueToday?: PhysiqueShift;
  /**
   * The Physique Goal the day was planned for, as what it asks (`emphasisKey`), empty for none: a plan put
   * back after another was chosen holds nothing of the new one's. Absent from before it was kept.
   */
  physiqueOf?: string;
  /**
   * Why the Physique Goal has nothing more for its muscles in the day, as the plan's own checks found it
   * (`whyStill`). Absent where it has, and where there is no physique to build toward.
   */
  physiqueStill?: PhysiqueStill;
  /**
   * The muscles as the lifter's goals alone rank them, on a day with a Physique Goal: what the day's
   * labels read, but for the muscles the physique gave sets (`labelsToday`). `musclePriorities` is the
   * week's ranking, with what the physique asks of it.
   */
  ownPriorities?: MusclePriority[];
}

/** Why the Physique Goal added nothing to a day's plan: a reason of `STILL`, and the muscles it is of. */
export type PhysiqueStill = {
  why: string;
  muscles?: MuscleId[];
};

/**
 * What the Physique Goal changed of a day's plan, beside the plan the goals alone give the day. Types
 * and not interfaces, so the stored record's loose shape takes them.
 */
export type PhysiqueShift = {
  lifts: Record<string, LiftShift>;
  /** The minutes the goals' plan was expected to take over this one, below 0 where fewer. */
  minutes?: number;
};

/** One lift's part of it. */
export type LiftShift = {
  /** Working sets: positive where the goals alone would have given the lift more. */
  sets: number;
  /** What the goals' plan asked of one of its sets, where they would have: its reps... */
  reps?: number;
  /** ...and its reserve, which recovery reads. */
  rir?: number;
};

/** A lift's place in the day's layout given to a muscle the Physique Goal names (`givePlaces`). */
export interface PlaceGiven {
  /** The slot whose lift gave its place. */
  slot: number;
  /** The lift that was there. */
  from: string;
  /** The muscle it was given to. */
  for: MuscleId;
  /** The slot of the day's own lift that takes its sets; none where a lift comes in its place. */
  to?: number;
  /** The sets given: what a lift coming in is planned at, or what the day's own lift takes. */
  sets: number;
}

export interface ResolvedEntry {
  entry: WorkoutEntry;
  exercise: CatalogExercise;
}

export function allEntries(blocks: readonly WorkoutBlock[]): WorkoutEntry[] {
  return blocks.flatMap((block) => block.entries);
}

export function workingSets(entry: WorkoutEntry): SetPrescription[] {
  return entry.sets.filter((set) => set.kind !== 'warmup');
}

/**
 * The rounds an entry makes in its block: its working sets, a drop set no round of its own
 * (Maintenance 26, the seventh pass of item 42: some paths counted it, and a lift with a drop set
 * showed a set more).
 */
export function roundsOf(entry: WorkoutEntry): number {
  return entry.sets.filter((set) => set.kind === 'working').length;
}

/** The rounds a paired block runs: its longest member's working sets (Maintenance 24). */
export function roundsRun(block: WorkoutBlock): number {
  return Math.max(
    0,
    ...block.entries.map((entry) => entry.sets.filter((set) => set.kind === 'working').length),
  );
}

/**
 * An entry ended at its logged sets: its place could not equip it, or it was swapped out once
 * started. One ended by a copy of the app that wrote no count (Maintenance 19 to 21) is known
 * by having no working set left: every other entry keeps at least one.
 */
/**
 * The lift to push's mark on an entry (Maintenance 27, item 44), while the entry holds the exercise
 * the plan gave it: swapped for another today, the mark is not the other's; swapped back, it is
 * the lift's again.
 */
export function pushMarkOf(
  entry: Pick<WorkoutEntry, 'push' | 'replacedFrom'>,
): PushMark | undefined {
  return entry.replacedFrom === undefined ? entry.push : undefined;
}

/**
 * An entry whose sets to come are built afresh (a swap, a swap back, a lift picked up again): the
 * reps or the weight set by hand were for the sets it had, and no longer apply (Maintenance 23; the
 * eleventh review of round N: picked up again, a weight its back-offs took kept them unfitted).
 */
export function withoutHandTargets(entry: WorkoutEntry): void {
  if (!entry.manual?.reps && !entry.manual?.weight && !entry.manual?.from) return;
  const manual = { ...entry.manual };
  delete manual.reps;
  delete manual.weight;
  delete manual.backOffs;
  // Changed from what another lift showed, or its sets begun: it says nothing of this one's.
  delete manual.from;
  entry.manual = manual;
}

export function isStopped(entry: WorkoutEntry): boolean {
  return entry.stopped !== undefined || !entry.sets.some((set) => set.kind === 'working');
}

/**
 * The exercise the plan itself picked for this entry's place, before any swap: followed back
 * through the exercise it replaced today or stands in for by a kept swap, and the stopped ones
 * of its slot they took over from.
 */
export function planOwnExercise(blocks: readonly WorkoutBlock[], entry: WorkoutEntry): string {
  const entries = allEntries(blocks);
  const seen = new Set([entry.exerciseId]);
  let own = entry.standsFor ?? entry.replacedFrom ?? entry.exerciseId;
  while (!seen.has(own)) {
    seen.add(own);
    const earlier = entries.find(
      (candidate) =>
        candidate.exerciseId === own &&
        isStopped(candidate) &&
        (entry.slot === undefined || candidate.slot === undefined || candidate.slot === entry.slot),
    );
    const before = earlier?.standsFor ?? earlier?.replacedFrom;
    if (before === undefined) break;
    own = before;
  }
  return own;
}

/**
 * How many of a slot's `sets` are the week's (Maintenance 34) where a lift of it stopped part done:
 * those over the slot's own count, never more than the week gave its lift: a set asked for on it
 * (`asks`) is neither. A lift that stops keeps its marks, and what comes in for it carries on the
 * same sets, as its own or marked again, so no lift's marks count them alone. The slot's lift is the
 * one given the most of them, of two given as many the one that had the most to do: each after it
 * took on what the one before left. Never read by the list, where a pairing can put it later, nor by
 * the sets alone, which the lifter may have added to. A set moved for the Physique Goal went home
 * with the stop, so it counts only as far as what came in is marked again (`again`, its marks): else
 * one the lifter added there would read as the week's.
 */
export function weeksSetsOver(
  stopped: readonly WorkoutEntry[],
  sets: number,
  again: number,
): number {
  const weeks = (entry: WorkoutEntry) => givenOn(entry).week;
  const marked = (first: WorkoutEntry) =>
    Math.max(again, ...stopped.map((entry) => (entry === first ? 0 : weeks(entry))));
  const given = (entry: WorkoutEntry) =>
    weeks(entry) + Math.min(entry.stopped?.moved ?? 0, marked(entry));
  const had = (entry: WorkoutEntry) => roundsOf(entry) + (entry.stopped?.owed ?? 0);
  const [first] = [...stopped].sort((a, b) => given(b) - given(a) || had(b) - had(a));
  if (!first) return 0;
  const own = had(first) - (first.carried ?? 0);
  return Math.max(0, Math.min(given(first), sets - own));
}

/**
 * What came in for a stopped lift, on a copy that leaves the stopped one out: the week's sets among
 * its own (`weeksSetsOver`), marked as on a lift that came in before a set was done. On the day the
 * marks stay with the lift that stopped.
 */
function withWeeksSetsOf(before: readonly WorkoutEntry[], entry: WorkoutEntry): WorkoutEntry {
  const given = givenOn(entry);
  const week = weeksSetsOver(before, roundsOf(entry), given.week);
  if (week <= given.week) return entry;
  const carriedFor = [...new Set([entry, ...before].flatMap((one) => one.carriedFor ?? []))];
  const marked = { ...entry, ...(carriedFor.length > 0 ? { carriedFor } : {}) };
  markGiven(marked, { ...given, week });
  return marked;
}

/**
 * A saved workout made fresh to do again (Maintenance 22): each exercise stopped on the day it
 * was saved leaves, and the exercise that took over its sets in a row of its own does them all
 * again, as the plan had them, those the week's need gave marked among them.
 */
export function withoutStops(workout: GeneratedWorkout): GeneratedWorkout {
  if (!allEntries(workout.blocks).some(isStopped)) return workout;
  const working = (entry: WorkoutEntry) => entry.sets.filter((set) => set.kind === 'working');
  const marked = (entry: WorkoutEntry) =>
    withWeeksSetsOf(stoppedBefore(workout.blocks, entry), entry);
  const blocks = workout.blocks.flatMap((block): WorkoutBlock[] => {
    const live = block.entries.filter((entry) => !isStopped(entry));
    if (live.length === 0) return [];
    if (block.kind !== 'straight' || live.length !== 1) {
      return [{ ...block, entries: live.map(marked) }];
    }
    const entry = live[0] as WorkoutEntry;
    const carried = stoppedBefore(workout.blocks, entry).reduce(
      (sum, stopped) => sum + working(stopped).length,
      0,
    );
    const last = working(entry).at(-1);
    if (carried === 0 || !last) return [{ ...block, entries: [marked(entry)] }];
    let index = Math.max(...entry.sets.map((set) => set.index)) + 1;
    const extra = Array.from({ length: carried }, () => ({ ...last, index: index++ }));
    const at = entry.sets.indexOf(last) + 1;
    const sets = [...entry.sets.slice(0, at), ...extra, ...entry.sets.slice(at)];
    const rounds = working(entry).length + carried;
    return [{ ...block, entries: [marked({ ...entry, sets })], rounds }];
  });
  return { ...workout, blocks };
}

/**
 * A lift that took a hard start's ease and had a change made while it was under way, or came in for
 * one swapped in place: it keeps the ease for good, and what it has, through new weights, a
 * check-in or a max, its sets undone or not (Maintenance 26, the ninth to fifteenth passes of item
 * 42). A mark with no sets, on a lift under way before the ease
 * or beside one, is no ease kept: such a lift takes those as any lift does.
 */
export function keepsTheEase(entry: WorkoutEntry): boolean {
  return entry.eased?.kept === true && entry.eased.sets !== undefined;
}

/**
 * A workout as it shows, with no hard start's marks on it (Maintenance 26, the sixth pass of item
 * 42): a saved copy is a plain snapshot, and the ease of the day it was saved is no part of it.
 */
export function withoutEase(workout: GeneratedWorkout): GeneratedWorkout {
  if (!allEntries(workout.blocks).some((entry) => entry.eased)) return workout;
  return {
    ...workout,
    blocks: workout.blocks.map((block) => ({
      ...block,
      entries: block.entries.map((entry) => {
        if (!entry.eased) return entry;
        const plain = { ...entry };
        delete plain.eased;
        return plain;
      }),
    })),
  };
}

/**
 * A saved workout's targets, marked as read on the day it was saved (Maintenance 26, the third
 * pass of item 42): a hard start does not read them as today's.
 */
export function asSaved(workout: GeneratedWorkout): GeneratedWorkout {
  const plain = withoutEase(workout);
  return {
    ...plain,
    blocks: plain.blocks.map((block) => ({
      ...block,
      entries: block.entries.map((entry) =>
        entry.progression
          ? { ...entry, progression: { ...entry.progression, saved: true } }
          : entry,
      ),
    })),
  };
}

/**
 * The stopped entries a stand-in took over from (Maintenance 22): one in its own slot, or, for
 * an entry with no slot, the exercise it replaced. The swap sheet offers them back, and swapping
 * to one picks it up again. Never one of another slot, whose work would move onto it.
 */
export function stoppedBefore(
  blocks: readonly WorkoutBlock[],
  entry: WorkoutEntry,
): WorkoutEntry[] {
  return allEntries(blocks).filter(
    (candidate) =>
      candidate !== entry &&
      candidate.exerciseId !== entry.exerciseId &&
      isStopped(candidate) &&
      (entry.slot !== undefined && candidate.slot !== undefined
        ? candidate.slot === entry.slot
        : candidate.exerciseId === entry.replacedFrom),
  );
}
