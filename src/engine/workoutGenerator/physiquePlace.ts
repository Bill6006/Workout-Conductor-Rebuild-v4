import { getExercise } from '../../catalog/exercises/catalog';
import type { CatalogExercise } from '../../catalog/exercises/exerciseSchema';
import { MUSCLE_IDS, type MuscleId } from '../../catalog/muscles/muscles';
import { restCategory } from '../progression/roles';
import { RULES } from '../rules/ruleTable';
import type { PhysiqueEmphasis } from '../volume/physique';
import { usualWeek } from '../volume/weeklyVolume';
import {
  allEntries,
  isStopped,
  type GeneratedWorkout,
  type PlaceGiven,
  type WorkoutBlock,
  type WorkoutEntry,
} from '../workout/types';
import { coveredLine, isPhysiqueMoveLine, physiqueMoveLines } from './physiqueMove';
import {
  setsIn,
  shareOf,
  shortBeside,
  spares,
  takesOnlySpare,
  type SpareReading,
} from './physiqueSpare';

/**
 * A lift's place given to the Physique Goal (docs/research/physique-delivery.md).
 *
 * The split gives the arms a lift in every upper session, on top of what the presses and pulls give
 * them, so a week holds 14 to 23 sets for the biceps and the triceps against targets of 10 to 14,
 * while a muscle the lifter chose to build sits at half its target: most days have no lift for it,
 * or one at its own sets (`giveToPhysique` moves single sets, and only onto a lift the day has). So
 * a whole isolation lift the week can spare gives its place: a lift for the muscle comes in there,
 * or, where the day has one already, that lift takes up to two more sets and the place stays empty.
 *
 * It is no redistribution by feel. Growth rises with weekly sets on a curve that flattens (the best
 * fit is a square root, an indirect set at half: Pelland et al. 2026, PMID 41343037), so a set is
 * worth more to a muscle short of its week than to one past it. The places are tried in the order
 * that curve puts them against the lifter's own targets, and one is given only where every one of
 * these holds of the plan built with it (`refusalOf`):
 *
 * - the muscle it is for gains at least half the sets the lift that gave had, of those the week still
 *   asks for;
 * - every muscle that loses can spare it (`spares`): it keeps its own weekly target, the goals' raise
 *   in it, and it is no leg, nor the core, nor the coach focus;
 * - the muscles of the lift that gave keep an isolation lift of their own in the week;
 * - every other lift stays, with its own sets, in no more minutes;
 * - nothing new is worked too soon, today or in the days after it.
 */

export interface PlaceContext extends SpareReading {
  /** The day's plan with no place given. */
  plan: GeneratedWorkout;
  /** The day as the goals alone plan it, around the same lifts kept as they would have had them. */
  goals: Pick<GeneratedWorkout, 'blocks'>;
  /** The day's plan with these places given, in no more minutes than `within` where it is named. */
  build: (places: readonly PlaceGiven[], within?: number) => GeneratedWorkout;
  exerciseOf: (id: string) => CatalogExercise;
  emphasis: PhysiqueEmphasis;
  /** Whether an isolation lift worked the muscle directly in the last seven days. */
  isolatedLately: (muscle: MuscleId) => boolean;
  /** Whether the catalog has an isolation lift for the muscle. */
  isolates: (muscle: MuscleId) => boolean;
  /** Muscles inside their recovery windows, or gone lighter: they take nothing. */
  held: (muscle: MuscleId) => boolean;
  /**
   * A day the week asks nothing more of (`CarryGate`): made easier, a deload, an illness, high
   * fatigue. It gives no place of its own, and keeps those the plan had.
   */
  closed: boolean;
  /** Lifts of the lifter's own choice (a favourite, a kept swap's): they keep their place. */
  chosen: (entry: WorkoutEntry) => boolean;
  /** Lifts at a set count of the lifter's own (`ownSettings`): they give no place. */
  ownCount: (entry: WorkoutEntry) => boolean;
  /** ... those they keep at the rule's sets or under: they take none of one either. */
  keptFew: (entry: WorkoutEntry) => boolean;
  /** Lifts that stay through this rebuild as they are: begun, pinned, or swapped in by the lifter. */
  kept: (entry: WorkoutEntry) => boolean;
  /** The workout is begun: the day has the places it was laid out with, and no other. */
  begun: boolean;
  /** What the plan works too soon, today and in the days after it were it trained as planned. */
  tooSoon: (plan: GeneratedWorkout) => ReadonlySet<string>;
  /** Told of each place built and not given, and what stopped it (`whyStill`): it decides nothing. */
  refused?: (why: Refusal, place: PlaceGiven) => void;
}

/**
 * What stops a place that was built, in the order it is asked: no lift for the muscle comes in or takes
 * the sets; it costs more minutes than the day has; another muscle goes short, or without a lift of its
 * own; the muscle would have more than one session gives; something is worked too soon.
 */
export const REFUSALS = ['lift', 'time', 'short', 'full', 'soon'] as const;
export type Refusal = (typeof REFUSALS)[number];

const EPSILON = 1e-9;
const working = (entry: WorkoutEntry) => entry.sets.filter((set) => set.kind === 'working').length;
/** A lift's sets apart from any the week's need or a move gave it. */
export const own = (entry: WorkoutEntry) => working(entry) - (entry.carried ?? 0);

/**
 * What a muscle's week comes to on the dose-response curve, against the lifter's target for it: the
 * square root of its sets, weighed so that the best week of any size gives every muscle the same
 * share of its target.
 */
const growthOf = (target: number, sets: number) => Math.sqrt(Math.max(0, target * sets));

const plannedLift = (plan: GeneratedWorkout, slot: number) =>
  allEntries(plan.blocks).find((entry) => entry.slot === slot && !isStopped(entry));

/** Whether a lift may give its place at all: an isolation lift of the plan's own picking. */
export const mayGive = (context: PlaceContext, entry: WorkoutEntry): boolean =>
  entry.slot !== undefined &&
  restCategory(entry.role) === 'isolation' &&
  !context.exerciseOf(entry.exerciseId).compound &&
  !entry.locked &&
  !entry.pinned &&
  !entry.manual &&
  entry.push === undefined &&
  !context.chosen(entry) &&
  !context.ownCount(entry);

/**
 * The least a muscle gains for a lift of these sets given up: three sets of one muscle for one of
 * another is no use of them, even where the week can spare them.
 */
const leastFor = (sets: number): number => sets * RULES.physiquePlaceShare.value;

/** The sets a muscle the physique names is still owed with a plan; 0 for any that takes none. */
export const owedWith = (context: PlaceContext, muscle: MuscleId, today: number): number =>
  (context.emphasis[muscle] ?? 0) > 0 && !context.held(muscle)
    ? Math.max(0, (context.carry[muscle] ?? 0) - today)
    : 0;

/** The places the day's plan may give, the most growth first by the curve. */
function options(
  context: PlaceContext,
  plan: GeneratedWorkout,
  places: readonly PlaceGiven[],
): PlaceGiven[] {
  const { carry, exerciseOf, targets } = context;
  const today = setsIn(plan.blocks, exerciseOf);
  const live = allEntries(plan.blocks).filter((entry) => !isStopped(entry));
  // What a set adds is read on the lifter's level, not on the week it happens to fall in: a split's
  // weeks differ, one with two push days and the next with one.
  const usual = (muscle: MuscleId) => usualWeek(context.weeks, muscle, today(muscle));
  const change = (muscle: MuscleId, sets: number) =>
    growthOf(targets[muscle], usual(muscle) + sets) - growthOf(targets[muscle], usual(muscle));
  const keeps = spares(context);
  // Of a muscle's isolation lifts in a session one gives, the last: the first is the day's own work
  // for it.
  const given = new Set(places.flatMap((place) => exerciseOf(place.from).primaryMuscles));
  const givers = live.filter((entry, at) => {
    const exercise = exerciseOf(entry.exerciseId);
    const shares = (one: WorkoutEntry) =>
      !exerciseOf(one.exerciseId).compound &&
      exerciseOf(one.exerciseId).primaryMuscles.some((m) => exercise.primaryMuscles.includes(m));
    if (exercise.primaryMuscles.some((muscle) => given.has(muscle))) return false;
    if (live.slice(at + 1).some(shares)) return false;
    const muscles = [...exercise.primaryMuscles, ...exercise.secondaryMuscles];
    return (
      mayGive(context, entry) &&
      // A lift another place is on is none either: its muscle was owed a set without it.
      muscles.every((muscle) =>
        keeps(muscle, today(muscle) - own(entry) * shareOf(exercise, muscle)),
      )
    );
  });
  const wanted = (Object.keys(carry) as MuscleId[]).filter(
    (muscle) => owedWith(context, muscle, today(muscle)) >= 1,
  );
  const found: { place: PlaceGiven; gain: number }[] = [];
  for (const giver of givers) {
    const exercise = exerciseOf(giver.exerciseId);
    const sets = working(giver);
    const lost = [...exercise.primaryMuscles, ...exercise.secondaryMuscles].reduce(
      (sum, muscle) => sum - change(muscle, -sets * shareOf(exercise, muscle)),
      0,
    );
    const from = { slot: giver.slot as number, from: giver.exerciseId };
    for (const muscle of wanted) {
      const owed = owedWith(context, muscle, today(muscle));
      // The day's own lift for the muscle takes the sets: the least of the main lift first.
      const trains = live.filter(
        (entry) => entry !== giver && exerciseOf(entry.exerciseId).primaryMuscles.includes(muscle),
      );
      const into = trains
        .filter(
          (entry) =>
            entry.slot !== undefined &&
            entry.push === undefined &&
            !entry.dropSet &&
            !entry.manual &&
            !entry.pinned &&
            !entry.locked &&
            !context.keptFew(entry) &&
            !exerciseOf(entry.exerciseId).primaryMuscles.some(context.held),
        )
        .sort(
          (a, b) =>
            Number(a.role === 'primary-strength') - Number(b.role === 'primary-strength') ||
            Number(exerciseOf(a.exerciseId).compound) - Number(exerciseOf(b.exerciseId).compound) ||
            working(a) - working(b),
        )[0];
      let room = 0;
      if (into) {
        // No more than two over its own, those the week's need already put on it among them.
        const already = places
          .filter((place) => place.to === into.slot)
          .reduce((sum, place) => sum + place.sets, 0);
        const carried = into.carried ?? 0;
        const most = Math.min(
          RULES.carryLiftSets.value - already,
          RULES.physiqueLiftSets.value - own(into),
          sets,
        );
        room = most - carried;
        for (let more = most; Math.min(more - carried, owed) >= leastFor(sets); more -= 1) {
          found.push({
            place: { ...from, for: muscle, to: into.slot as number, sets: more },
            gain: change(muscle, Math.min(more - carried, owed)) - lost,
          });
        }
      }
      // A lift comes in at the sets the one it follows had, so the session keeps its minutes: the
      // day's first for the muscle, or a second isolation lift where its own has no room for two.
      const comes =
        trains.length === 0 || (room < RULES.physiquePlaceSets.value && context.isolates(muscle));
      if (comes && owed >= RULES.physiquePlaceSets.value) {
        const most = Math.min(sets, Math.ceil(owed));
        const least = Math.max(RULES.physiquePlaceSets.value, leastFor(sets));
        for (let its = most; its >= least; its -= 1) {
          found.push({
            place: { ...from, for: muscle, sets: its },
            gain: change(muscle, its) - lost,
          });
        }
      }
    }
  }
  return found.sort((a, b) => b.gain - a.gain).map((option) => option.place);
}

/** Whether a plan holds a place as given: the lift it is for is in, or takes its sets. */
const holds = (plan: GeneratedWorkout, place: PlaceGiven) =>
  plan.places?.some((one) => one.slot === place.slot && one.for === place.for) ?? false;

/** Whether a plan takes no more minutes than the one before it, or than the length the lifter chose. */
const inTime = (before: GeneratedWorkout, after: GeneratedWorkout): boolean =>
  after.duration.estimatedMinutes <=
  Math.max(before.duration.estimatedMinutes, before.duration.targetMinutes);

/**
 * What stops the plan built with a place given: null where it is the day's plan with that change alone,
 * and better. One the plan had before is asked again: made easier, with a set off every lift, a day left
 * the triceps at nine and a half sets of ten with the pushdown's place still given.
 */
function refusalOf(
  context: PlaceContext,
  before: GeneratedWorkout,
  after: GeneratedWorkout,
  place: PlaceGiven,
): Refusal | null {
  const { exerciseOf } = context;
  const giver = plannedLift(before, place.slot);
  if (!giver) return 'lift';
  // Every other lift stays, and every one but an isolation lift with its own sets.
  const lifts = new Map(allEntries(after.blocks).map((entry) => [entry.exerciseId, entry]));
  for (const entry of allEntries(before.blocks)) {
    if (entry === giver) continue;
    const now = lifts.get(entry.exerciseId);
    if (!now) return 'time';
    if (restCategory(entry.role) !== 'isolation' && working(now) < own(entry)) return 'time';
  }
  // In no more minutes, at the lifter's length, and with nothing new to warn of.
  if (!inTime(before, after)) return 'time';
  if (after.compromises.some((line) => !before.compromises.includes(line))) return 'time';
  const was = setsIn(before.blocks, exerciseOf);
  const is = setsIn(after.blocks, exerciseOf);
  const gave = exerciseOf(giver.exerciseId);
  if (!takesOnlySpare(context, before, after, exerciseOf)) return 'short';
  // The muscles it worked directly keep an isolation lift of their own in the week: arms grow from
  // presses and pulls, and more from their own lifts too (31268995, 32149887).
  const isolated = (muscle: MuscleId) =>
    context.isolatedLately(muscle) ||
    allEntries(after.blocks).some((entry) => {
      const exercise = exerciseOf(entry.exerciseId);
      return !exercise.compound && exercise.primaryMuscles.includes(muscle);
    });
  if (!gave.primaryMuscles.every(isolated)) return 'short';
  // Enough of them for what is given up (`leastFor`): fewer where the day had no time for the rest.
  if (is(place.for) - was(place.for) < Math.max(1, leastFor(working(giver))) - EPSILON) {
    return 'time';
  }
  return pastTheSession(before, after, exerciseOf) === 0 ? null : 'full';
}

/**
 * The direct sets a plan has past what one session may give a muscle (`carryMuscleSets`), or past what
 * the day before the change gave it where that is more.
 */
export function pastTheSession(
  before: Pick<GeneratedWorkout, 'blocks'>,
  after: Pick<GeneratedWorkout, 'blocks'>,
  exerciseOf: (id: string) => CatalogExercise,
): number {
  const direct = (plan: Pick<GeneratedWorkout, 'blocks'>, muscle: MuscleId) =>
    allEntries(plan.blocks).reduce(
      (sum, entry) =>
        exerciseOf(entry.exerciseId).primaryMuscles.includes(muscle) ? sum + working(entry) : sum,
      0,
    );
  return MUSCLE_IDS.reduce((sum, muscle) => {
    const sets = direct(after, muscle);
    return sets <= RULES.carryMuscleSets.value
      ? sum
      : sum + Math.max(0, sets - Math.max(RULES.carryMuscleSets.value, direct(before, muscle)));
  }, 0);
}

/**
 * A place the plan had, for a lift that is in already: begun, or one the lifter keeps. It has nothing
 * to gain here, and stays as far as no muscle goes short for it, with as many of its sets as that
 * leaves; or it goes back to the lift that gave it. Kept with all its sets through a shorter day, a
 * raise had them while the hamstrings, the lats and the biceps lost theirs for the time (the second
 * review). Short is read against the goals' own plan of the day: the plan without the place may have
 * given its minutes to another lift, a shrug's fourth set, which no muscle is owed. A lift that came in
 * has two sets at least here too: at 45 minutes one was left with a single set. On a harder day, with a
 * set more on every lift, a pulldown in front kept its four and the lats had twelve direct sets.
 */
function keptPlace(
  context: PlaceContext,
  plan: GeneratedWorkout,
  places: readonly PlaceGiven[],
  asked: PlaceGiven,
  within: number,
): { plan: GeneratedWorkout; place: PlaceGiven } | undefined {
  const least = asked.to === undefined ? RULES.physiquePlaceSets.value : 1;
  // What the day goes short of without it as well is none of its doing: an incline press had two sets
  // fewer than the goals' own for the days before, and a raise went home for them.
  const short = (one: GeneratedWorkout) =>
    shortBeside(context, context.goals, one, context.exerciseOf);
  const already = short(plan);
  for (let { sets } = asked; sets >= least; sets -= 1) {
    const place = { ...asked, sets };
    const next = context.build([...places, place], within);
    if (
      holds(next, place) &&
      inTime(plan, next) &&
      pastTheSession(context.goals, next, context.exerciseOf) === 0 &&
      [...short(next)].every(([muscle, sets]) => sets <= (already.get(muscle) ?? 0) + EPSILON)
    ) {
      return { plan: next, place };
    }
  }
  return undefined;
}

/**
 * The day's plan with the places it gives the Physique Goal, two at most (`RULES.physiquePlaces`):
 * those `asked` first, a plan's own from before it was built again, where the muscle is still owed
 * them; then, on a day open to them, the ones that bring the most, each built and read before it is
 * given. The plan as it was where none stands.
 */
export function givePlaces(
  context: PlaceContext,
  asked: readonly PlaceGiven[] = [],
): GeneratedWorkout {
  let { plan } = context;
  let places: PlaceGiven[] = [];
  // The minutes the day takes without them, or the length the lifter chose.
  const within = Math.max(plan.duration.estimatedMinutes, plan.duration.targetMinutes);
  const give = (candidates: readonly PlaceGiven[]): boolean => {
    let soon: ReadonlySet<string> | undefined;
    let tries = 0;
    // A muscle no lift can come in for is not asked again.
    const closed = new Set<MuscleId>();
    for (const place of candidates) {
      const comes = place.to === undefined;
      if (comes && closed.has(place.for)) continue;
      if (tries >= RULES.physiquePlaceTries.value) break;
      tries += 1;
      const next = context.build([...places, place], within);
      if (!holds(next, place)) {
        if (comes) closed.add(place.for);
        context.refused?.('lift', place);
        continue;
      }
      const why = refusalOf(context, plan, next, place);
      if (why) {
        context.refused?.(why, place);
        continue;
      }
      soon ??= context.tooSoon(plan);
      if ([...context.tooSoon(next)].some((item) => !soon?.has(item))) {
        context.refused?.('soon', place);
        continue;
      }
      plan = next;
      places = [...places, place];
      return true;
    }
    return false;
  };
  for (const place of asked.slice(0, RULES.physiquePlaces.value)) {
    // Asked for its gain as a new one is, a raise pinned with the fly's sets on it put a skull crusher
    // out at the length the day already had.
    const lift = plannedLift(plan, place.to ?? place.slot);
    if (context.begun || (lift && context.kept(lift))) {
      const stays = keptPlace(context, plan, places, place, within);
      if (stays) {
        plan = stays.plan;
        places = [...places, stays.place];
      }
      continue;
    }
    const giver = plannedLift(plan, place.slot);
    const owed = owedWith(context, place.for, setsIn(plan.blocks, context.exerciseOf)(place.for));
    if (giver?.exerciseId === place.from && mayGive(context, giver) && owed >= 1) {
      give([place]);
    }
  }
  while (!context.closed && !context.begun && places.length < RULES.physiquePlaces.value) {
    if (!give(options(context, plan, places))) break;
  }
  return plan;
}

/** The sets places gave the lift in a slot, over its own. */
export const setsPlacedOn = (
  places: readonly PlaceGiven[] | undefined,
  slot: number | undefined,
): number =>
  (places ?? []).reduce(
    (sum, place) => sum + (place.to !== undefined && place.to === slot ? place.sets : 0),
    0,
  );

/**
 * Whether this copy of the app knows the lift that gave a place. A stored plan may name one it does not,
 * a custom lift from another copy: the place is then no place of the plan's, and its lift stays.
 */
const knownLift = ({ from }: PlaceGiven): boolean => getExercise(from) !== undefined;

/**
 * The places of a plan, one a lift came in for with the sets that lift has, but for those another place
 * gave it. On a harder day a pinned pulldown went from two to four, its place still said two, and the
 * lats had thirteen direct sets.
 */
export function placesAsTheyStand(
  places: readonly PlaceGiven[],
  entries: readonly WorkoutEntry[],
): PlaceGiven[] {
  return places.filter(knownLift).map((place) => {
    const its = entries.filter(({ slot }) => place.to === undefined && slot === place.slot);
    const has = its.reduce((sum, entry) => sum + working(entry), 0);
    const sets = has - setsPlacedOn(places, place.slot);
    return sets > 0 ? { ...place, sets: Math.min(sets, RULES.physiqueLiftSets.value) } : place;
  });
}

/** The places with so many sets fewer on the lift in a slot, the last given first. */
export function fewerPlacedOn(
  places: readonly PlaceGiven[] | undefined,
  slot: number | undefined,
  fewer: number,
): PlaceGiven[] | undefined {
  if (!places) return undefined;
  let left = fewer;
  const next = [...places].reverse().map((place) => {
    const off = place.to !== undefined && place.to === slot ? Math.min(left, place.sets) : 0;
    left -= off;
    return off > 0 ? { ...place, sets: place.sets - off } : place;
  });
  return next.reverse();
}

/** What "Why this workout" says of each place given, read from the plan as it stands. */
export function placeLines(
  places: readonly PlaceGiven[] | undefined,
  blocks: readonly WorkoutBlock[],
  exerciseOf: (id: string) => CatalogExercise,
): string[] {
  const live = allEntries(blocks).filter((entry) => !isStopped(entry));
  return (places ?? []).filter(knownLift).flatMap((place) => {
    const gave = exerciseOf(place.from);
    const took = live.find(
      (entry) =>
        entry.slot === (place.to ?? place.slot) &&
        exerciseOf(entry.exerciseId).primaryMuscles.includes(place.for),
    );
    // The lift that gave its place back in the plan by the lifter's hand leaves nothing to say.
    if (!took || live.some((entry) => entry.exerciseId === place.from)) return [];
    const name = exerciseOf(took.exerciseId).name;
    const change =
      place.to === undefined
        ? `${name} in place of ${gave.name}`
        : `${place.sets === 1 ? 'A set' : `${place.sets} sets`} more of ${name} in place of ${gave.name}`;
    return [coveredLine(change, gave.primaryMuscles, place.for)];
  });
}

/**
 * A plan's fitting steps with the lines for the Physique Goal's sets and places as the plan now
 * holds them.
 */
export function withPhysiqueLines(
  steps: readonly string[],
  plan: Pick<GeneratedWorkout, 'blocks' | 'places'>,
  exerciseOf: (id: string) => CatalogExercise,
): string[] {
  return [
    ...steps.filter((step) => !isPhysiqueMoveLine(step)),
    ...physiqueMoveLines(plan.blocks, exerciseOf),
    ...placeLines(plan.places, plan.blocks, exerciseOf),
  ];
}
