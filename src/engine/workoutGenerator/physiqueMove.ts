import type { CatalogExercise } from '../../catalog/exercises/exerciseSchema';
import { MUSCLE_IDS, muscleName, type MuscleId } from '../../catalog/muscles/muscles';
import { RULES } from '../rules/ruleTable';
import type { PhysiqueEmphasis } from '../volume/physique';
import { allEntries, isStopped, type WorkoutBlock, type WorkoutEntry } from '../workout/types';
import { setsIn } from './physiqueSpare';
import { giveSet, type GiveContext } from './setGiven';

/**
 * A set moved for the Physique Goal (docs/research/physique-goal.md).
 *
 * The week's need (Maintenance 34) goes only into the minutes a session has spare, so in a session
 * that fills its length a muscle the lifter chose to build took nothing more: at three and at five
 * sessions a week, where the rotation gives no choice of session, the physique moved no set at
 * all. So for a muscle the physique emphasises, still owed a set by the week and free to take one
 * by the need's own rule (outside its recovery window, on a day open to it), a set goes to its
 * lift: into the room the length has where there is some, and otherwise from an isolation lift
 * every muscle of which keeps its week with the set gone. More sets bring less the more a muscle
 * already has (Pelland et al. 2026, PMID 41343037), so the set does more where the week is short.
 *
 * The set given is a set "the week's need gave" (`carried`) on the lift that takes it, so every
 * rule that holds those back holds it too. The two lifts keep the link (`carriedFrom`, `gave`):
 * when the set is later held back, or the lift that took it goes, the lift that gave takes it back
 * (`settleGiven`), and the plan's line is read from the link, so it is never left standing.
 */

type SetDone = (entryId: string, setIndex: number) => boolean;

export interface MoveContext extends GiveContext {
  /** What today owes each muscle for the week (the week's need: `carry`). */
  carry: Readonly<Partial<Record<MuscleId, number>>>;
  emphasis: PhysiqueEmphasis;
  /** Whether a lift may take a set the week's need gives for a muscle: the need's own rule. */
  takes: (block: WorkoutBlock, entry: WorkoutEntry, muscle: MuscleId) => boolean;
}

/**
 * Gives the physique's muscles the sets the week still owes them, where the need's own pass left
 * them out. Two sets moved a session at most (`RULES.physiqueMoves`), one from any lift, never
 * leaving a lift under two sets, and only where the session still fits its length; a set that fits
 * without a giver is not moved but added, as the need adds it.
 */
export function giveToPhysique(context: MoveContext): void {
  const { blocks, carry, emphasis, exerciseOf } = context;
  const setsToday = (muscle: MuscleId) => setsIn(blocks, exerciseOf)(muscle);
  const owed = (muscle: MuscleId) => (carry[muscle] ?? 0) - setsToday(muscle);
  // The physique's muscles the week still owes, the most emphasised first.
  const wanted = (Object.keys(carry) as MuscleId[])
    .filter((muscle) => (emphasis[muscle] ?? 0) > 0)
    .sort(
      (a, b) =>
        (emphasis[b] ?? 0) - (emphasis[a] ?? 0) ||
        owed(b) - owed(a) ||
        MUSCLE_IDS.indexOf(a) - MUSCLE_IDS.indexOf(b),
    );
  if (wanted.length === 0) return;

  const taker = (muscle: MuscleId) =>
    blocks
      .flatMap((block) => block.entries.filter((entry) => context.takes(block, entry, muscle)))
      .sort(
        (a, b) =>
          Number(a.role === 'primary-strength') - Number(b.role === 'primary-strength') ||
          (a.carried ?? 0) - (b.carried ?? 0),
      )[0];
  let moved = 0;
  // A muscle whose set does not fit gives way to the next; the passes end with one that gave none.
  let again = true;
  while (again) {
    again = false;
    for (const muscle of wanted) {
      if (owed(muscle) < 1) continue;
      const lift = taker(muscle);
      const given = lift && giveSet(context, lift, moved < RULES.physiqueMoves.value);
      if (!lift || !given) continue;
      lift.carried = (lift.carried ?? 0) + 1;
      lift.carriedFor = [...new Set([...(lift.carriedFor ?? []), muscle])];
      if (given.from) {
        lift.carriedFrom = [...(lift.carriedFrom ?? []), given.from.id];
        given.from.gave = { to: lift.id, for: muscle };
        moved += 1;
      }
      again = true;
    }
  }
}

/**
 * Makes the sets moved true of the plan as a change leaves it. A lift that holds a set from a lift
 * no longer short of it (rebuilt whole, swapped, gone) keeps the set as one the week's need gave. A
 * lift whose set went to a lift that no longer holds it (the set held back, the lift skipped,
 * swapped or planned again) takes its set back, unless it was begun or stopped since, or its sets
 * were set by hand: a lift under way keeps the sets it has, and a count the lifter set is theirs.
 * A lift that keeps a day's ease for good takes it back through the ease: where the ease held it at
 * its floor (`floorOf`), the ease takes it again, and it stays off.
 * True where a lift's sets changed.
 */
export function settleGiven(
  entries: readonly WorkoutEntry[],
  isDone: SetDone,
  sync: (entry: WorkoutEntry) => void = () => undefined,
  /** The fewest working sets the day's settings leave a lift (`setFloor`). */
  floorOf?: (entry: WorkoutEntry) => number,
): boolean {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  for (const entry of entries) {
    if (!entry.carriedFrom) continue;
    const held = entry.carriedFrom
      .filter((id) => byId.get(id)?.gave?.to === entry.id)
      .slice(0, entry.carried ?? 0);
    if (held.length > 0) entry.carriedFrom = held;
    else delete entry.carriedFrom;
  }
  let changed = false;
  for (const entry of entries) {
    if (!entry.gave) continue;
    if (byId.get(entry.gave.to)?.carriedFrom?.includes(entry.id)) continue;
    delete entry.gave;
    const last = [...entry.sets].reverse().find((set) => set.kind === 'working');
    const begun = entry.sets.some((set) => isDone(entry.id, set.index));
    if (!last || begun || isStopped(entry) || entry.manual?.sets) continue;
    // The review's re-check: a rebuild settled the link before recalibration could, and a curl a
    // kept "Lighter" held at its floor of two had its set back: three, where with no set moved the
    // ease left two.
    const kept = keptEase(entry);
    if (
      kept &&
      floorOf &&
      kept.sets.filter((set) => set.kind === 'working').length <= floorOf(entry)
    ) {
      continue;
    }
    const at = entry.sets.indexOf(last) + 1;
    const back = { ...last, index: Math.max(...entry.sets.map((set) => set.index)) + 1 };
    entry.sets = [...entry.sets.slice(0, at), back, ...entry.sets.slice(at)];
    sync(entry);
    changed = true;
  }
  return changed;
}

/** The record of an ease a lift keeps for good, with the sets it was planned with; none otherwise. */
function keptEase(entry: WorkoutEntry) {
  const was = entry.eased;
  if (!was?.kept || !was.sets) return undefined;
  if (was.exerciseId !== undefined && was.exerciseId !== entry.exerciseId) return undefined;
  return { ...was, sets: was.sets };
}

/** What every line for the Physique Goal's sets says between what changed and why it could. */
const COVERED_LINE = {
  asks: ': your physique goal asks the week for more ',
  end: ' covered.',
} as const;

/**
 * A line of "Why this workout" for work the Physique Goal was given: what changed, the muscle it is
 * for, and the ones the week could spare it from.
 */
export function coveredLine(change: string, spared: readonly MuscleId[], wanted: MuscleId): string {
  const names = spared.map((muscle) => muscleName(muscle).toLowerCase());
  const covered =
    names.length <= 1
      ? (names[0] ?? '')
      : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${change}${COVERED_LINE.asks}${muscleName(wanted).toLowerCase()}, and it already has the ${covered}${COVERED_LINE.end}`;
}

/**
 * What "Why this workout" says of a set moved: the lift that gave it, the lift that took it, and
 * why the week could spare it.
 */
export function physiqueMoveLine(
  from: string,
  to: string,
  spared: readonly MuscleId[],
  wanted: MuscleId,
): string {
  return coveredLine(`A set moved from ${from} to ${to}`, spared, wanted);
}

const ASKED_END = '; no muscle goes short for it.';

/** ... and of one moved for a coach's step, or where the lifter keeps adding one (`giveAsked`). */
export function askedMoveLine(from: string, to: string, by: 'own' | 'coach'): string {
  const why = by === 'own' ? ', where you keep adding one' : ' for the coach’s step there';
  return `A set moved from ${from} to ${to}${why}${ASKED_END}`;
}

/** Whether a fitting step is a line for a set moved, or a lift's place given (`placeLines`). */
export function isPhysiqueMoveLine(line: string): boolean {
  return (
    (line.includes(COVERED_LINE.asks) && line.endsWith(COVERED_LINE.end)) ||
    line.endsWith(ASKED_END)
  );
}

/** The lines for the sets moved, read from the plan as it stands: none for a set no longer held. */
export function physiqueMoveLines(
  blocks: readonly WorkoutBlock[],
  exerciseOf: (id: string) => CatalogExercise,
): string[] {
  const entries = allEntries(blocks);
  return entries.flatMap((entry) => {
    const taker = entry.gave ? entries.find((one) => one.id === entry.gave?.to) : undefined;
    if (!entry.gave || !taker?.carriedFrom?.includes(entry.id)) return [];
    const giver = exerciseOf(entry.exerciseId);
    const { name } = exerciseOf(taker.exerciseId);
    return [
      entry.gave.by
        ? askedMoveLine(giver.name, name, entry.gave.by)
        : physiqueMoveLine(giver.name, name, giver.primaryMuscles, entry.gave.for),
    ];
  });
}
