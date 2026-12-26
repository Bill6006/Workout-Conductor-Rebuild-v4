import type { CatalogExercise } from '../../catalog/exercises/exerciseSchema';
import type { MuscleId } from '../../catalog/muscles/muscles';
import { restCategory } from '../progression/roles';
import { RULES } from '../rules/ruleTable';
import {
  allEntries,
  fewerGiven,
  givenOn,
  isStopped,
  markGiven,
  type WorkoutBlock,
  type WorkoutEntry,
} from '../workout/types';
import { setsIn, shareOf } from './physiqueSpare';

/**
 * A set more on a lift the day's plan has: into the minutes the session has spare, or moved from an
 * isolation lift every muscle of which keeps its week without it. The one rule for every set the week
 * does not ask for: the Physique Goal's (`giveToPhysique`), a coach's step's and those the lifter keeps
 * adding (`giveAsked`). So none of them costs a muscle its week, and what the app adds by itself never
 * runs the session past its length.
 */
export interface GiveContext {
  blocks: readonly WorkoutBlock[];
  exerciseOf: (id: string) => CatalogExercise;
  /** A lift no set is taken from: the main lift, the lift to push, a lift kept, pinned or begun. */
  untouchable: (entry: WorkoutEntry) => boolean;
  /** Whether a muscle has its week all the same with these sets left to it today (`spares`). */
  spares: (muscle: MuscleId, today: number) => boolean;
  isDone: (entryId: string, setIndex: number) => boolean;
  /** What the plan values a lift at: the lowest gives first, as the time fit trims. */
  value: (entry: WorkoutEntry) => number;
  /** Whether the session fits its length as it stands. */
  fits: () => boolean;
  /** A lift's sets changed: its block's rounds follow. */
  sync: (entry: WorkoutEntry) => void;
}

const undone = (context: GiveContext, entry: WorkoutEntry) =>
  entry.sets.filter((set) => set.kind === 'working' && !context.isDone(entry.id, set.index));

/**
 * Whether a lift can give another a set, the plan with that set in it. A muscle it works directly
 * loses a set, one it works secondarily half a set (the review: the curl gave a set the forearms were
 * short of). One set from any lift, never leaving it under two.
 */
function gives(context: GiveContext, entry: WorkoutEntry, lift: WorkoutEntry): boolean {
  const { blocks, exerciseOf, spares } = context;
  const exercise = exerciseOf(entry.exerciseId);
  const today = setsIn(blocks, exerciseOf);
  return (
    entry !== lift &&
    restCategory(entry.role) === 'isolation' &&
    !context.untouchable(entry) &&
    !isStopped(entry) &&
    entry.gave === undefined &&
    !entry.dropSet &&
    !blocks.some((block) => block.kind === 'circuit' && block.entries.includes(entry)) &&
    undone(context, entry).length > 2 &&
    [...exercise.primaryMuscles, ...exercise.secondaryMuscles].every((muscle) =>
      spares(muscle, today(muscle) - shareOf(exercise, muscle)),
    )
  );
}

/**
 * Puts a set more on a lift, like its last, and says where it came from: a lift that could give one,
 * where any may (`moves`), or none where the length had room for it. Null, the plan as it was, where
 * neither has.
 */
export function giveSet(
  context: GiveContext,
  lift: WorkoutEntry,
  moves: boolean,
): { from: WorkoutEntry | null } | null {
  const last = [...lift.sets].reverse().find((set) => set.kind === 'working');
  if (!last) return null;
  const before = lift.sets;
  lift.sets = [...before, { ...last, index: Math.max(...before.map((set) => set.index)) + 1 }];
  context.sync(lift);
  // A set the length has room for needs no giver (the review: a set was moved in a session with the
  // minute for it, the need's own pass having stopped at a longer set that did not fit).
  if (context.fits()) return { from: null };
  const giver = moves
    ? allEntries(context.blocks)
        .filter((entry) => gives(context, entry, lift))
        .sort((a, b) => context.value(a) - context.value(b))[0]
    : undefined;
  const gone = giver && undone(context, giver).pop();
  if (giver && gone) {
    const { sets } = giver;
    giver.sets = sets.filter((set) => set !== gone);
    context.sync(giver);
    if (context.fits()) {
      // One of the week's goes where the set went, with the muscles it is for.
      if (giver.carried) fewerGiven(giver, 1);
      return { from: giver };
    }
    // The set costs more minutes than the one given up frees: both go back.
    giver.sets = sets;
    context.sync(giver);
  }
  lift.sets = before;
  context.sync(lift);
  return null;
}

/**
 * Whether one session may give the muscle a lift leads with another set, the lift's own asked for. The
 * week's need holds every prime mover to the same count, as another lift can take a set of its. Here the
 * lift is the point: the presses and the pushdown of a push day bring the triceps past it by themselves,
 * and the bench press took no set more on any such day.
 */
export const takesAsked = (
  exercise: CatalogExercise,
  today: (muscle: MuscleId) => number,
): boolean =>
  exercise.primaryMuscles
    .slice(0, 1)
    .every((muscle) => today(muscle) + 1 <= RULES.carryMuscleSets.value);

/** The session's minutes as it stands, its length, and how far over it a set asked for may run it. */
export interface GiveTime {
  minutes: () => number;
  length: number;
  over: number;
}

/**
 * Puts a set asked for apart from the week's need on a lift (docs/research/adaptive-learning.md): one of
 * a coach's step being tried, or one its lifter keeps adding. Into the session's length or from a lift
 * that can spare one; else a few minutes over it, where the day lets it. It counts among the sets the
 * lift was given (`carried`), marked with what it is for (`givenOn`), so every rule that holds the
 * week's sets back holds it too; one moved keeps its link to the lift that gave it, as the physique's
 * do. True where the day took it.
 */
export function giveAsked(
  context: Omit<GiveContext, 'fits'>,
  lift: WorkoutEntry,
  why: 'own' | 'coach',
  { minutes, length, over }: GiveTime,
): boolean {
  const lasting = (most: number): GiveContext => ({ ...context, fits: () => minutes() <= most });
  const given =
    giveSet(lasting(length), lift, true) ??
    (over > 0 ? giveSet(lasting(length + over), lift, false) : null);
  if (!given) return false;
  const holds = givenOn(lift);
  markGiven(lift, { ...holds, [why]: holds[why] + 1 });
  const [muscle] = context.exerciseOf(lift.exerciseId).primaryMuscles;
  if (given.from && muscle) {
    lift.carriedFrom = [...(lift.carriedFrom ?? []), given.from.id];
    given.from.gave = { to: lift.id, for: muscle, by: why };
  }
  return true;
}
