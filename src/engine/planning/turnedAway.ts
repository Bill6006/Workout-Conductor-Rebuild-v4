import { localDaysBetween } from '../../core/time/localDate';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { trained } from '../progression/ownSettings';
import { RULES } from '../rules/ruleTable';
import { isPlanned } from '../workout/planned';
import type { LastingSwap } from './lastingSwaps';

/**
 * The lifts of a plan its lifter turned away (docs/research/adaptive-learning.md, Your own changes):
 * swapped by hand for another, skipped with others still to come, or left out for comfort. Done
 * once, that is the day's. Done time after time it is a preference: a swap for the same lift is kept
 * as the lifter would keep it (`swapsToKeep`), and a lift left out in most of its last sessions gives
 * way to another for a while (`leftOutOften`). A lift trained again ends either at once.
 */

/** What one saved workout says of a lift turned away (`WorkoutRecord.turnedAway`). */
export type TurnedAway = NonNullable<WorkoutRecord['turnedAway']>[number];

/** One of a lift's turns in the plan, the newest first: trained, or turned away. */
interface Turn {
  at: string;
  away?: TurnedAway;
}

const turnsRead = new WeakMap<readonly WorkoutRecord[], Map<string, Turn[]>>();

/** A lift's turns in the workouts saved, the newest first. */
function turnsOf(exerciseId: string, history: readonly WorkoutRecord[]): readonly Turn[] {
  let known = turnsRead.get(history);
  if (!known) {
    known = readTurns(history);
    turnsRead.set(history, known);
  }
  return known.get(exerciseId) ?? [];
}

/** The turns of every lift ever turned away; no other lift has any to read. */
function readTurns(history: readonly WorkoutRecord[]): Map<string, Turn[]> {
  const turns = new Map<string, Turn[]>();
  const saved = history.filter((record) => !isPlanned(record));
  for (const record of saved) {
    for (const { exerciseId } of record.turnedAway ?? []) turns.set(exerciseId, []);
  }
  if (turns.size === 0) return turns;
  for (const { startedAt: at, entries, turnedAway = [] } of saved) {
    // One that hurt after a set of it was turned away all the same.
    const away = new Map(turnedAway.map((one) => [one.exerciseId, one]));
    const done = new Set(entries.filter(trained).map(({ exerciseId }) => exerciseId));
    for (const id of new Set([...done, ...away.keys()])) {
      const one = away.get(id);
      const turned = one && (one.why === 'comfort' || !done.has(id));
      turns.get(id)?.push(turned ? { at, away: one } : { at });
    }
  }
  for (const list of turns.values()) list.sort((a, b) => b.at.localeCompare(a.at));
  return turns;
}

/**
 * The lift that keeps coming in for this one by hand: the same in each of its last turns, three or
 * more of them over a fortnight or more. Null while the lifter still changes it, or trains it.
 */
export function swappedInFor(
  exerciseId: string,
  history: readonly WorkoutRecord[],
): { to: string; times: number } | null {
  const turns = turnsOf(exerciseId, history);
  const to = turns[0]?.away?.why === 'swap' ? turns[0].away.for : undefined;
  if (to === undefined) return null;
  const other = turns.findIndex(({ away }) => away?.why !== 'swap' || away.for !== to);
  const run = other < 0 ? turns : turns.slice(0, other);
  const first = run.at(-1);
  if (!first || run.length < RULES.ownLeast.value) return null;
  if (localDaysBetween(first.at, run[0]?.at ?? first.at) < RULES.ownDays.value) return null;
  return { to, times: run.length };
}

/**
 * The swaps the newest workout made a habit of, to be kept as the lifter's own are: none for a lift
 * a kept swap already stands for, and none for a favourite, which the lifter chose to have.
 */
export function swapsToKeep(
  history: readonly WorkoutRecord[],
  record: Pick<WorkoutRecord, 'turnedAway'>,
  swaps: readonly LastingSwap[],
  favourites: ReadonlySet<string>,
): { from: string; to: string; times: number }[] {
  return (record.turnedAway ?? []).flatMap(({ exerciseId, why }) => {
    if (why !== 'swap' || favourites.has(exerciseId)) return [];
    if (swaps.some((swap) => swap.from === exerciseId)) return [];
    const kept = swappedInFor(exerciseId, history);
    return kept ? [{ from: exerciseId, ...kept }] : [];
  });
}

/**
 * The lifts whose kept swap this workout ends: one the app kept for its lifter, who swapped the plan's
 * own lift back in by hand, or who leaves out the lift it brings in (`leftOutOften`). Never a swap they
 * said to keep, which the Plan tab ends.
 */
export function swapsToEnd(
  history: readonly WorkoutRecord[],
  record: Pick<WorkoutRecord, 'turnedAway'>,
  swaps: readonly LastingSwap[],
  now: string,
): string[] {
  const back = (record.turnedAway ?? []).filter(({ why }) => why === 'swap');
  return swaps
    .filter(
      (swap) =>
        swap.learned &&
        (back.some((one) => one.exerciseId === swap.to && one.for === swap.from) ||
          leftOutOften(swap.to, history, now) !== null),
    )
    .map(({ from }) => from);
}

/** How often, of its last turns, a lift was left out: what the plan's pick reads. */
export interface LeftOut {
  /** Left out for comfort often enough to say so. */
  comfort: boolean;
  times: number;
  of: number;
}

/**
 * A lift the lifter leaves out more often than not: its newest turn and at least two of the three
 * before it, the first a fortnight or more before the newest, since a busy week is no habit; or for
 * comfort in two of its last four, whenever they were. It holds for eight weeks from the newest, then
 * the plan may offer the lift again; left out once more, it holds again.
 */
export function leftOutOften(
  exerciseId: string,
  history: readonly WorkoutRecord[],
  now: string,
): LeftOut | null {
  const all = turnsOf(exerciseId, history);
  const turns = all.slice(0, RULES.ownOf.value);
  const newest = turns[0];
  if (!newest?.away) return null;
  if (localDaysBetween(newest.at, now) > RULES.leftOutWeeks.value * 7) return null;
  const away = turns.filter((turn) => turn.away !== undefined).length;
  const hurt = turns.filter((turn) => turn.away?.why === 'comfort').length;
  const comfort = hurt >= RULES.leftOutComfort.value;
  const long = all.some(
    (turn) => turn.away && localDaysBetween(turn.at, newest.at) >= RULES.ownDays.value,
  );
  if (!comfort && (away < RULES.ownLeast.value || !long)) return null;
  return { comfort, times: comfort ? hurt : away, of: turns.length };
}

/** Every lift ever turned away in the log, for the page of what the app has learned. */
export function everTurnedAway(history: readonly WorkoutRecord[]): string[] {
  turnsOf('', history);
  return [...(turnsRead.get(history) ?? new Map<string, Turn[]>()).keys()];
}
