import { getExercise } from '../../catalog/exercises/catalog';
import type { CatalogExercise } from '../../catalog/exercises/exerciseSchema';
import { MUSCLE_IDS, muscleName, muscleVerb, type MuscleId } from '../../catalog/muscles/muscles';
import { emphasisKey, type PhysiqueEmphasis } from '../volume/physique';
import { liftOf } from '../volume/physiqueShift';
import { shareOf } from '../workoutGenerator/physiqueSpare';
import type { StillWhy } from '../workoutGenerator/physiqueStill';
import {
  allEntries,
  type GeneratedWorkout,
  type MusclePriority,
  type PhysiqueShift,
  type PhysiqueStill,
} from './types';

/**
 * What the Physique Goal did to a day, in words (docs/research/physique-clarity.md): what it is for and
 * what it changed are two things. A lifter who switched physiques saw the labels move on a leg day it
 * had left exactly as it was. So a day's labels are the lifter's own goals', but for the muscles it
 * gave sets, and the day says what it changed, or why it changed nothing.
 */

/** A muscle, and the sets of the lifts that work it directly it has more or fewer of. */
export interface MuscleSets {
  muscle: MuscleId;
  sets: number;
}

/** What a day holds for the Physique Goal beside the plan the goals alone give it. */
export interface PhysiqueChange {
  /** The muscles it names with more sets, the most first. */
  more: MuscleSets[];
  /** The muscles with fewer, the most first. */
  fewer: MuscleSets[];
  /** The lifts in the day for it, and those they stand in for, by name. */
  lifts: { in: string[]; out: string[] };
}

type Changed = Pick<
  GeneratedWorkout,
  'blocks' | 'physiqueOf' | 'physiqueShift' | 'physiqueStill' | 'physiqueToday'
>;

/**
 * Whether a day was planned for another Physique Goal than this one: put back by an Undo after it was
 * chosen, or done before. What that one changed is none of this one's. A plan that does not say, from
 * before it was kept, is taken for this one's.
 */
const plannedForAnother = ({ physiqueOf }: Changed, emphasis: PhysiqueEmphasis): boolean =>
  physiqueOf !== undefined && physiqueOf !== emphasisKey(emphasis);

const asks = (emphasis: PhysiqueEmphasis, muscle: MuscleId) => (emphasis[muscle] ?? 0) > 0;

/** The lifts of a day by what the Physique Goal changed of them, as the day has them now. */
function liftsChanged(
  blocks: GeneratedWorkout['blocks'],
  { lifts }: PhysiqueShift,
): { exercise: CatalogExercise; sets: number }[] {
  // A shift holds what the goals alone would have over the plan: a lift the physique took from has more.
  const took = Object.entries(lifts).flatMap(([id, { sets }]) =>
    sets > 0 ? [{ id, sets: -sets }] : [],
  );
  const left = new Map(Object.entries(lifts).map(([id, { sets }]) => [id, Math.max(0, -sets)]));
  // One it gave sets has them while it is in: swapped, the lift that came in for it does, and left
  // out by the lifter, none.
  const gave = allEntries(blocks).flatMap((entry) => {
    const lift = liftOf(entry, lifts);
    const has = entry.sets.filter((set) => set.kind === 'working').length;
    const sets = Math.min(has, left.get(lift) ?? 0);
    left.set(lift, (left.get(lift) ?? 0) - sets);
    return sets > 0 ? [{ id: entry.exerciseId, sets }] : [];
  });
  // A lift this copy of the app does not know, a custom one from another, has nothing to say.
  return [...gave, ...took].flatMap(({ id, sets }) => {
    const exercise = getExercise(id);
    return exercise ? [{ exercise, sets }] : [];
  });
}

/** What a day differs in from the one the goals alone give it, by muscle and by lift. */
function changeIn(
  blocks: GeneratedWorkout['blocks'],
  shift: PhysiqueShift,
  emphasis: PhysiqueEmphasis,
): PhysiqueChange {
  const lifts = liftsChanged(blocks, shift);
  const sets = new Map<MuscleId, number>();
  for (const lift of lifts) {
    for (const muscle of lift.exercise.primaryMuscles) {
      sets.set(muscle, (sets.get(muscle) ?? 0) + lift.sets);
    }
  }
  const by = (sign: 1 | -1) =>
    MUSCLE_IDS.map((muscle) => ({ muscle, sets: sign * (sets.get(muscle) ?? 0) }))
      .filter((one) => one.sets > 0)
      .sort((a, b) => b.sets - a.sets);
  const names = (sign: 1 | -1) =>
    lifts.filter((lift) => lift.sets * sign > 0).map(({ exercise }) => exercise.name);
  return {
    more: by(1).filter(({ muscle }) => asks(emphasis, muscle)),
    fewer: by(-1),
    lifts: { in: names(1), out: names(-1) },
  };
}

/**
 * Whether what a day differs in is anything for the muscles the physique names: more sets, or a lift in
 * place of another that works more of them, one that assists at half. A day after ones it had changed can
 * differ in a hammer curl for the forearms, which is none of a V-taper's.
 */
export function bringsMore(
  { blocks }: Pick<GeneratedWorkout, 'blocks'>,
  shift: PhysiqueShift | undefined,
  emphasis: PhysiqueEmphasis,
): boolean {
  if (!shift) return false;
  const { more, lifts } = changeIn(blocks, shift, emphasis);
  if (more.length > 0) return true;
  if (lifts.in.length === 0 || lifts.out.length === 0) return false;
  const work = (exercise: CatalogExercise) =>
    MUSCLE_IDS.reduce(
      (sum, muscle) => sum + (emphasis[muscle] ?? 0) * shareOf(exercise, muscle),
      0,
    );
  const gain = liftsChanged(blocks, shift).reduce(
    (sum, { exercise, sets }) => sum + sets * work(exercise),
    0,
  );
  return gain > 1e-9;
}

/**
 * What the Physique Goal changed of a day; null where it changed nothing, or has nothing more for its
 * muscles (`physiqueStill`). A plan from before the two were told apart is read by what the days after it
 * read (`physiqueShift`).
 */
export function physiqueChange(
  workout: Changed,
  emphasis: PhysiqueEmphasis,
): PhysiqueChange | null {
  if (workout.physiqueStill || plannedForAnother(workout, emphasis)) return null;
  const { physiqueOf, physiqueShift, physiqueToday } = workout;
  const shift = physiqueOf === undefined ? physiqueShift : physiqueToday;
  if (!shift) return null;
  const change = changeIn(workout.blocks, shift, emphasis);
  const { more, fewer, lifts } = change;
  return more.length > 0 || fewer.length > 0 || lifts.in.length > 0 ? change : null;
}

/** The sets the Physique Goal gave each muscle it names today, where it gave any. */
export const setsGivenToday = (
  workout: Changed,
  emphasis: PhysiqueEmphasis,
): ReadonlyMap<MuscleId, number> =>
  new Map(physiqueChange(workout, emphasis)?.more.map(({ muscle, sets }) => [muscle, sets]));

/**
 * The ranking a day's labels read: the lifter's goals' own, with what the physique asks only of the
 * muscles it gave sets today. A plan with no such ranking has no physique, or is from before it was
 * kept, and reads the week's.
 */
export function labelsToday(
  workout: Changed & Pick<GeneratedWorkout, 'musclePriorities' | 'ownPriorities'>,
  emphasis: PhysiqueEmphasis,
): MusclePriority[] {
  const { musclePriorities, ownPriorities } = workout;
  if (!ownPriorities || ownPriorities.length === 0) return musclePriorities;
  const given = setsGivenToday(workout, emphasis);
  const asked = new Map(musclePriorities.map((priority) => [priority.muscle, priority]));
  return ownPriorities
    .map((own) => (given.has(own.muscle) ? (asked.get(own.muscle) ?? own) : own))
    .sort((a, b) => b.weight - a.weight || a.muscle.localeCompare(b.muscle));
}

/** Names in a sentence: "side delts", "side delts and lats", "side delts, lats and biceps". */
export const listed = (names: readonly string[]): string =>
  names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

const nameOf = (muscle: MuscleId): string => muscleName(muscle).toLowerCase();

/** The most muscles a line names before it says "others": it is two rows of a phone at most. */
const MOST_NAMED = 3;
const named = (muscles: readonly MuscleId[], other = 'its muscles'): string =>
  muscles.length === 0
    ? other
    : listed([
        ...muscles.slice(0, MOST_NAMED).map(nameOf),
        ...(muscles.length > MOST_NAMED ? ['others'] : []),
      ]);

/** "are" for several muscles or a plural name, "is" for one: "lats are", "chest is". */
const verb = (muscles: readonly MuscleId[], singular: string, plural: string): string =>
  muscles.length === 1 ? muscleVerb(muscles[0] as MuscleId, singular, plural) : plural;

const MINUS = '\u2212';

/**
 * What the Physique Goal changed of a day in one line: "+3 sets for side delts, −3 for triceps". Where no
 * muscle has more sets, a lift it picked over another says so by name; and with neither, the lifter has
 * left out what it added, and what went for that is still gone.
 */
export function changeLine({ more, fewer, lifts }: PhysiqueChange): string {
  if (more.length === 0 && lifts.in.length > 0 && lifts.out.length > 0) {
    return `${listed(lifts.in)} in place of ${listed(lifts.out)}`;
  }
  const line = [
    ...more.map((one) => ({ ...one, sign: '+' })),
    ...fewer.map((one) => ({ ...one, sign: MINUS })),
  ]
    .map(({ sign, sets, muscle }, index) => {
      const unit = index > 0 ? '' : sets === 1 ? ' set' : ' sets';
      return `${sign}${sets}${unit} for ${nameOf(muscle)}`;
    })
    .join(', ');
  return more.length > 0 ? line : `${line}: ${LEFT_OUT}`;
}
/** Where the lifter's own changes took away all it had added. */
const LEFT_OUT = 'you left out what it added';

/** Each reason of `STILL`, as a day says it after "No change" or "No sets added". */
const STILL_LINES: Readonly<Record<StillWhy, (muscles: readonly MuscleId[]) => string>> = {
  besides: () => 'an extra workout fills what your week still lacks.',
  outside: () => 'it leaves a workout outside your plan as it is.',
  saved: () => 'a saved workout stays as you saved it.',
  easy: () => 'it adds nothing while the day is kept easy.',
  covered: () => 'its muscles are on course for the week.',
  resting: (muscles) => `${named(muscles)} ${verb(muscles, 'is', 'are')} still recovering.`,
  main: () => 'today is all main lifts, and those stay.',
  legs: () => 'leg and core sets stay.',
  needed: (muscles) =>
    `${named(muscles, 'other muscles')} still ${verb(muscles, 'needs', 'need')} these sets this week.`,
  theirs: () => 'the smaller lifts already work its muscles.',
  same: () => 'your own goals ask the same today.',
  yours: () => 'the lifts it could trade are your own picks.',
  begun: () => 'this workout is already under way.',
  few: (muscles) =>
    `${named(muscles)} ${verb(muscles, 'is', 'are')} only a little short this week.`,
  full: (muscles) => `${named(muscles)} ${verb(muscles, 'has', 'have')} a full session already.`,
  lift: (muscles) => `no other lift for ${named(muscles)} fits today.`,
  time: (muscles) => `more for ${named(muscles)} does not fit the time.`,
  short: () => 'another muscle would miss its own sets.',
  soon: (muscles) => `more for ${named(muscles)} today would cut into recovery.`,
};

/**
 * Why the Physique Goal changed nothing of a day: "leg and core sets stay." None where this copy of
 * the app does not know the reason, or the plan has none: one from before it was kept, or one the
 * lifter's own change left without what the physique had in it.
 */
export function stillReason(still: PhysiqueStill | undefined): string | null {
  const lines: Record<string, ((muscles: readonly MuscleId[]) => string) | undefined> = STILL_LINES;
  const line = still && Object.hasOwn(lines, still.why) ? lines[still.why] : undefined;
  return line ? line(still?.muscles ?? []) : null;
}

/**
 * A day the Physique Goal added nothing to, in one line: "No change" where it is the one the goals alone
 * give, "No sets added" where it differs in what is none of its muscles', and the reason if it has one.
 */
export function stillLine({ physiqueOf, physiqueStill, physiqueToday }: Changed): string {
  const what = physiqueStill && physiqueToday ? 'No sets added' : 'No change';
  const taken = physiqueOf !== undefined && !physiqueStill && !physiqueToday;
  const reason = taken ? `${LEFT_OUT}.` : stillReason(physiqueStill);
  return reason ? `${what}: ${reason}` : `${what}.`;
}

/** The reasons of `STILL` a session to come can have, as a week with no change ahead says them. */
const WEEK_LINES: Partial<Readonly<Record<StillWhy, string>>> = {
  easy: 'a deload week adds no sets.',
  covered: 'its muscles are on course without one.',
  resting: 'its muscles need the recovery.',
  soon: 'its muscles need the recovery.',
  needed: 'your other muscles need their own sets.',
  short: 'your other muscles need their own sets.',
  theirs: 'your sessions already work its muscles.',
  same: 'your own goals ask for the same.',
  full: 'its muscles have full sessions already.',
  few: 'its muscles are only a little short.',
  time: 'your sessions have no time left for more.',
  lift: 'no other lift for its muscles fits.',
  yours: 'the lifts it could trade are your own picks.',
  legs: 'leg work and main lifts stay.',
  main: 'leg work and main lifts stay.',
};
/** Those of a day of legs or of main lifts alone: they say nothing of a week with any other. */
const OF_A_DAY: ReadonlySet<string> = new Set<StillWhy>(['legs', 'main']);

/**
 * Why the Physique Goal is expected to change none of the sessions ahead: the reason most of them have,
 * the soonest of two as common. Null where there is no session, or none with a reason a week has.
 */
export function weekStillReason(stills: readonly (PhysiqueStill | undefined)[]): string | null {
  const lines: Record<string, string | undefined> = WEEK_LINES;
  const given = stills.flatMap((still) =>
    still && Object.hasOwn(lines, still.why) ? [still.why] : [],
  );
  const others = given.filter((why) => !OF_A_DAY.has(why));
  const found = (others.length > 0 ? others : given).flatMap((why) => lines[why] ?? []);
  const times = (line: string) => found.filter((one) => one === line).length;
  return found.reduce<string | null>(
    (most, line) => (most === null || times(line) > times(most) ? line : most),
    null,
  );
}

/** A day in one line: what the Physique Goal changed of it, or why it changed nothing. */
export function physiqueDayLine(workout: Changed, emphasis: PhysiqueEmphasis): string {
  if (plannedForAnother(workout, emphasis)) {
    return 'No change: it was planned before you chose this goal.';
  }
  const change = physiqueChange(workout, emphasis);
  return change ? `${changeLine(change)}.` : stillLine(workout);
}
