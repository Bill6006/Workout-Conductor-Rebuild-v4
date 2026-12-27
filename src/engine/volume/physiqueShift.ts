import type { LoggedExercise, WorkoutRecord } from '../../core/validation/workoutRecord';
import {
  allEntries,
  fewerGiven,
  type GeneratedWorkout,
  type LiftShift,
  type PhysiqueShift,
  type PlaceGiven,
  type WorkoutEntry,
} from '../workout/types';

/**
 * What the Physique Goal changed of a day's plan, kept with the plan and the workout trained on it
 * (docs/research/physique-delivery.md). Which session comes next is the goals' choice, and it reads
 * the last days' work: a lateral raise brought into a pull day read as the push day's work half done,
 * put the push day off, and moved every session after it. So the choice reads each of those days as
 * the goals alone would have had it (`asTheGoalsHadIt`), and the physique never moves the rotation.
 */

/** A lift's working sets in a plan, and what the plan asks of them: the reps, and the least reserve. */
type LiftSets = Required<LiftShift>;

const liftsOf = (workout: Pick<GeneratedWorkout, 'blocks'>): Map<string, LiftSets> => {
  const lifts = new Map<string, LiftSets>();
  for (const entry of allEntries(workout.blocks)) {
    for (const set of entry.sets) {
      if (set.kind !== 'working') continue;
      const lift = lifts.get(entry.exerciseId);
      lifts.set(entry.exerciseId, {
        sets: (lift?.sets ?? 0) + 1,
        reps: lift?.reps ?? set.targetReps[0],
        rir: Math.min(lift?.rir ?? set.targetRir, set.targetRir),
      });
    }
  }
  return lifts;
};

/** Each lift's working sets in a day. */
export const liftSets = (blocks: GeneratedWorkout['blocks']): Record<string, number> =>
  Object.fromEntries([...liftsOf({ blocks })].map(([id, { sets }]) => [id, sets]));

/** What the plan the goals alone give a day holds beside the plan as it is; undefined where nothing. */
export function shiftBetween(
  goals: Pick<GeneratedWorkout, 'blocks' | 'duration'>,
  plan: Pick<GeneratedWorkout, 'blocks' | 'duration'>,
): PhysiqueShift | undefined {
  const own = liftsOf(goals);
  const is = liftsOf(plan);
  const lifts: PhysiqueShift['lifts'] = {};
  for (const id of new Set([...own.keys(), ...is.keys()])) {
    const goalsLift = own.get(id);
    const sets = (goalsLift?.sets ?? 0) - (is.get(id)?.sets ?? 0);
    if (sets > 0) lifts[id] = { ...goalsLift, sets };
    else if (sets < 0) lifts[id] = { sets };
  }
  const minutes = goals.duration.estimatedMinutes - plan.duration.estimatedMinutes;
  if (Object.keys(lifts).length === 0) return undefined;
  return { lifts, ...(minutes === 0 ? {} : { minutes }) };
}

/** Whether two plans of a day with the same sets of each lift run them the same: in order, pairs and drops. */
function sameLayout(one: GeneratedWorkout, other: GeneratedWorkout): boolean {
  const layout = ({ blocks }: GeneratedWorkout) =>
    JSON.stringify(
      blocks.map(({ kind, entries }) => [
        kind,
        entries.map(({ exerciseId, dropSet }) => [exerciseId, dropSet]),
      ]),
    );
  return layout(one) === layout(other);
}

/**
 * What the lifter is told a day differs in from the one their goals alone give it: a day of the same sets
 * in another order, or paired another way, holds no set more or less, and is not that day.
 */
export const toldBetween = (goals: GeneratedWorkout, plan: GeneratedWorkout) =>
  shiftBetween(goals, plan) ?? (sameLayout(goals, plan) ? undefined : { lifts: {} });

/** The shift with so many sets of a lift's part of it gone: back where they were, or taken off again. */
function lessOf(shift: PhysiqueShift, id: string, sets: number): PhysiqueShift | undefined {
  const lift = shift.lifts[id];
  if (!lift || sets <= 0) return shift;
  const now = lift.sets > 0 ? Math.max(0, lift.sets - sets) : Math.min(0, lift.sets + sets);
  const lifts = { ...shift.lifts, [id]: { ...lift, sets: now } };
  if (now === 0) delete lifts[id];
  return Object.keys(lifts).length > 0 ? { ...shift, lifts } : undefined;
}

/**
 * A plan with its shift as a step after its building leaves it: a set the physique gave that the day
 * now holds back is no part of it, nor is one it took that is home. Read with it, a curl whose set came
 * back as the raise was skipped had four sets where the goals gave it three.
 */
export function shiftSettled(before: GeneratedWorkout, after: GeneratedWorkout): GeneratedWorkout {
  if (after === before || !after.physiqueShift) return after;
  const had = liftsOf(before);
  const has = liftsOf(after);
  let shift: PhysiqueShift | undefined = after.physiqueShift;
  for (const [id, lift] of Object.entries(after.physiqueShift.lifts)) {
    const more = (has.get(id)?.sets ?? 0) - (had.get(id)?.sets ?? 0);
    if (shift) shift = lessOf(shift, id, lift.sets > 0 ? more : -more);
  }
  const next = { ...after };
  if (shift) next.physiqueShift = shift;
  else delete next.physiqueShift;
  return next;
}

/**
 * A plan with its shift as a change made in place leaves it, for the lifts it left out. One that gave the
 * physique a set and is now gone by the lifter's hand gives none back. Kept, a hammer curl skipped at two
 * of its three sets read as a lift the physique had put out, one set of it done, and the next sessions
 * moved. One the physique gave its sets stays in it: they were not done, nor was what they stood for.
 */
type Shifted = Pick<GeneratedWorkout, 'blocks' | 'physiqueShift'>;
export function shiftLeftOut<Day extends Shifted>(before: Shifted, after: Day): Day {
  const shift = after.physiqueShift;
  // Built again, the day has its own shift.
  if (!shift || shift !== before.physiqueShift) return after;
  const had = new Set(allEntries(before.blocks).map((entry) => liftOf(entry, shift.lifts)));
  const has = new Set(allEntries(after.blocks).map((entry) => liftOf(entry, shift.lifts)));
  const lifts = Object.fromEntries(
    Object.entries(shift.lifts).filter(([id, { sets }]) => sets < 0 || !had.has(id) || has.has(id)),
  );
  if (Object.keys(lifts).length === Object.keys(shift.lifts).length) return after;
  const next = { ...after };
  if (Object.keys(lifts).length > 0) next.physiqueShift = { ...shift, lifts };
  else delete next.physiqueShift;
  return next;
}

/**
 * What the lifter is told the physique changed (`physiqueToday`), as a change they made in place leaves
 * it: a set it gave that they took off is none of its, nor is one it took that they put back, or one of a
 * lift they left out. The days after read the workout as it is trained instead (`asTheGoalsHadIt`).
 */
type Told = Pick<GeneratedWorkout, 'blocks' | 'physiqueToday'>;
export function toldSettled<Day extends Told>(before: Told, after: Day): Day {
  const told = after.physiqueToday;
  // Built again, the day has its own.
  if (!told || told !== before.physiqueToday) return after;
  const setsIn = (day: Told) => {
    const sets = new Map<string, number>();
    for (const entry of allEntries(day.blocks)) {
      const lift = liftOf(entry, told.lifts);
      const working = entry.sets.filter((set) => set.kind === 'working').length;
      sets.set(lift, (sets.get(lift) ?? 0) + working);
    }
    return (lift: string) => sets.get(lift) ?? 0;
  };
  const [had, has] = [setsIn(before), setsIn(after)];
  const lifts = Object.fromEntries(
    Object.entries(told.lifts).flatMap(([id, lift]) => {
      const more = has(id) - had(id);
      const gone = more < 0 && has(id) === 0;
      const left =
        lift.sets < 0
          ? Math.min(0, lift.sets - Math.min(0, more))
          : gone
            ? 0
            : Math.max(0, lift.sets - Math.max(0, more));
      return left === 0 ? [] : [[id, { ...lift, sets: left }]];
    }),
  );
  if (JSON.stringify(lifts) === JSON.stringify(told.lifts)) return after;
  const next = { ...after };
  if (Object.keys(lifts).length > 0) next.physiqueToday = { ...told, lifts };
  else delete next.physiqueToday;
  return next;
}

/** The lift of the plan an entry is for: the one the lifter swapped it for on the day, where one is. */
export const liftOf = (
  entry: Pick<WorkoutEntry, 'exerciseId' | 'replacedFrom'>,
  lifts: PhysiqueShift['lifts'],
): string =>
  entry.replacedFrom !== undefined && lifts[entry.replacedFrom] !== undefined
    ? entry.replacedFrom
    : entry.exerciseId;

/**
 * The lifts a plan built again keeps, as the goals alone would have had them: the sets the physique
 * gave one taken off it, done or not, the last of the lift first, and those it took put back. One that
 * was the physique's alone is none of theirs, and its slot is theirs to fill. What a lift has past its
 * own sets is the week's need's, and marked so: unmarked, a raise pinned held it through a shorter day,
 * and the incline press lost one for it. A count the lifter set by hand is theirs under any goal, but
 * where they are told what the physique changed (`told`): a fly it had brought in, a set taken off it by
 * hand, still stood where the curl would.
 */
export function keptByTheGoals<T extends { entry: WorkoutEntry }>(
  keep: readonly T[],
  shift: PhysiqueShift | undefined,
  places: readonly PlaceGiven[] = [],
  told = false,
): T[] {
  if (!shift) return [...keep];
  const left = new Map(Object.entries(shift.lifts).map(([id, { sets }]) => [id, sets]));
  const placed = new Map<number, number>();
  const cameIn = new Set<number>();
  for (const { slot, to, sets } of places) {
    if (to === undefined) cameIn.add(slot);
    else placed.set(to, (placed.get(to) ?? 0) + sets);
  }
  const out: T[] = [];
  // From the end: what came in for the rest of a lift's sets has the last of them.
  for (const one of [...keep].reverse()) {
    const byHand = one.entry.manual?.sets === true;
    // One that came in for a place goes whole, the set a harder day gave it too: with one set left it
    // kept the pushdown out of its own place.
    if ((told || !byHand) && cameIn.has(one.entry.slot ?? -1)) continue;
    const id = liftOf(one.entry, shift.lifts);
    const owed = byHand ? 0 : (left.get(id) ?? 0);
    const entry: WorkoutEntry = { ...one.entry, sets: [...one.entry.sets] };
    delete entry.gave;
    delete entry.carriedFrom;
    const working = entry.sets.filter((set) => set.kind === 'working');
    const last = working.at(-1);
    const given = byHand ? 0 : Math.min(working.length, placed.get(entry.slot ?? -1) ?? 0);
    if (given > 0) placed.set(entry.slot ?? -1, (placed.get(entry.slot ?? -1) ?? 0) - given);
    const its = working.length - (entry.carried ?? 0) - given + (byHand || !one.entry.gave ? 0 : 1);
    if (owed > 0 && last) {
      const next = Math.max(...entry.sets.map((set) => set.index)) + 1;
      entry.sets.push(...Array.from({ length: owed }, (_, at) => ({ ...last, index: next + at })));
      left.set(id, 0);
    } else if (owed < 0) {
      const gone = new Set(working.slice(Math.max(0, working.length + owed)));
      left.set(id, owed + gone.size);
      if (gone.size === working.length) continue;
      entry.sets = entry.sets.filter((set) => !gone.has(set));
    }
    const carried = entry.sets.filter((set) => set.kind === 'working').length - its;
    const was = entry.carried ?? 0;
    if (carried > was) entry.carried = carried;
    else fewerGiven(entry, was - Math.max(0, carried));
    out.unshift({ ...one, entry });
  }
  return out;
}

/** Sets put back, each as the goals' plan asked it: recovery reads how hard they were. */
const putBack = ({ reps, rir }: LiftShift, sets: number): LoggedExercise['sets'] =>
  Array.from({ length: sets }, () => ({
    kind: 'working' as const,
    reps: reps ?? 1,
    weight: null,
    rir: rir ?? null,
    completed: true,
  }));

/** A lift's work done in a workout, its warm-up apart. */
const doneIn = (entry: LoggedExercise): number =>
  entry.sets.filter((set) => set.completed && set.kind !== 'warmup').length;

/** The sets a lift was planned at in a workout, those done where the record names none. */
const plannedIn = (entry: LoggedExercise): number => entry.plannedSets ?? doneIn(entry);

/** One lift of the shift as a workout has it: its own entry, and what came in for the rest of it. */
interface Part {
  lift: LiftShift;
  entries: LoggedExercise[];
  done: number;
  planned: number;
}

/** How many of the sets the physique gave a lift were done: they are the last of those planned. */
const givenDone = ({ lift, done, planned }: Part): number =>
  Math.min(-lift.sets, Math.max(0, done - Math.max(0, planned + lift.sets)));

/**
 * A workout as the goals alone would have had it: the sets the physique gave a lift taken off it, those
 * it took put back, and its end moved by the minutes between the two (a week's order hung on one, read
 * from when each muscle was last worked). What the lifter changed on the day stays as they trained it,
 * and what they left out is left out here too: a lift not done to its last set gets none back, and a
 * lift the physique put out comes back in the share of its own sets that were done. Ended before the
 * lateral raise, a day read as if the pushdown it had taken the place of were trained. Read so once: a
 * day read again is as it was. The workout itself where the physique changed nothing.
 */
export function asTheGoalsHadIt(record: WorkoutRecord): WorkoutRecord {
  if (!record.physiqueShift) return record;
  const { physiqueShift, ...own } = record;
  const { lifts, minutes = 0 } = physiqueShift;
  // Each lift's own part of it, one the lifter swapped on the day as the lift it stands for: the
  // pushdown put back in the place it had given is the lift that took it, or it counts twice. Swapped
  // part done, it is one lift with what came in for the rest: read apart, a raise swapped after a set
  // left the other raise's sets as the goals' own.
  const parts = new Map<string, Part>();
  for (const entry of record.entries) {
    const id = liftOf(entry, lifts);
    const lift = lifts[id];
    if (!lift) continue;
    const part = parts.get(id) ?? { lift, entries: [], done: 0, planned: 0 };
    part.entries.push(entry);
    part.done += doneIn(entry);
    part.planned += plannedIn(entry);
    parts.set(id, part);
  }
  const given = Object.values(lifts).reduce((sum, { sets }) => sum + Math.max(0, -sets), 0);
  const done = [...parts.values()].reduce(
    (sum, part) => sum + (part.lift.sets < 0 ? givenDone(part) : 0),
    0,
  );
  const as = new Map<LoggedExercise, LoggedExercise | null>();
  for (const part of parts.values()) {
    const { lift, entries } = part;
    if (lift.sets > 0) {
      const last = entries[entries.length - 1] as LoggedExercise;
      if (part.done >= part.planned) {
        as.set(last, { ...last, sets: [...last.sets, ...putBack(lift, lift.sets)] });
      }
      continue;
    }
    let extra = givenDone(part);
    for (const entry of [...entries].reverse()) {
      const sets = [...entry.sets]
        .reverse()
        .filter((set) => !(set.completed && set.kind !== 'warmup' && extra > 0 && extra--))
        .reverse();
      // A lift with none of its own work left was the physique's alone: the goals never had it.
      as.set(entry, sets.some((set) => set.kind !== 'warmup') ? { ...entry, sets } : null);
    }
  }
  const entries = record.entries.flatMap((entry) => {
    const read = as.get(entry);
    return read === null ? [] : [read ?? entry];
  });
  const back = Object.entries(lifts).flatMap(([exerciseId, lift]) => {
    if (parts.has(exerciseId)) return [];
    const sets = Math.round(Math.max(0, lift.sets) * (given === 0 ? 1 : done / given));
    return sets > 0 ? [{ exerciseId, sets: putBack(lift, sets) }] : [];
  });
  const completedAt =
    record.completedAt === null || minutes === 0
      ? record.completedAt
      : new Date(Date.parse(record.completedAt) + minutes * 60_000).toISOString();
  return { ...own, completedAt, entries: [...entries, ...back] };
}
