import { requireExercise } from '../../catalog/exercises/catalog';
import { estimateSeconds } from '../../engine/duration/duration';
import { restCategory } from '../../engine/progression/roles';
import type { GeneratedWorkout, WorkoutBlock } from '../../engine/workout/types';

/**
 * The session as a loaded bar, Knurl's picture of the day (docs/reports/knurl-look.md): a plate for
 * each part, as wide as the time it takes and as tall as its place in the session. Read only: it
 * draws the plan's own estimate and decides nothing.
 */

/** The part that leads or is under way, one done (or, before the start, any other), one to come. */
export type PlateState = 'now' | 'steel' | 'todo';

export interface BarPlate {
  id: string;
  /** Its place in the session, from 1. */
  number: number;
  /** Its width, in hundredths of the bar. */
  share: number;
  /** Its height against the tallest plate: 1 for the lift that leads. */
  height: number;
  /** The moves done together: a pair is two plates of one width. */
  moves: number;
  state: PlateState;
}

export interface SessionBarPlan {
  /** The general warm-up, bare bar before the first plate, in hundredths of the bar. */
  warmup: number;
  plates: BarPlate[];
}

/** The lift that leads is the tallest, a pair or a light move the lowest, the rest between. */
function heightOf(block: WorkoutBlock, index: number): number {
  const role = block.kind === 'straight' ? block.entries[0]?.role : undefined;
  if (!role || restCategory(role) === 'isolation') return 0.6;
  return index === 0 || role === 'primary-strength' ? 1 : 0.8;
}

export function sessionBar(
  workout: Pick<GeneratedWorkout, 'blocks'> & {
    warmup: Pick<GeneratedWorkout['warmup'], 'generalMinutes'>;
  },
  /** The part under way and the parts done; none before the workout is started. */
  underWay: { currentId: string | null; isDone: (block: WorkoutBlock) => boolean } | null = null,
): SessionBarPlan {
  const seconds = workout.blocks.map((block) => {
    const { work, rest, setup } = estimateSeconds([block], requireExercise);
    return work + rest + setup;
  });
  const warmupSeconds = workout.warmup.generalMinutes * 60;
  const all = warmupSeconds + seconds.reduce((sum, part) => sum + part, 0);
  const share = (part: number) => (all > 0 ? (part / all) * 100 : 0);
  return {
    warmup: share(warmupSeconds),
    plates: workout.blocks.map((block, index) => ({
      id: block.id,
      number: index + 1,
      share: share(seconds[index] ?? 0),
      height: heightOf(block, index),
      moves: Math.max(1, block.entries.length),
      state: underWay
        ? underWay.isDone(block)
          ? 'steel'
          : block.id === underWay.currentId
            ? 'now'
            : 'todo'
        : index === 0
          ? 'now'
          : 'steel',
    })),
  };
}

/** The minutes written under the bar: every ten, every five on a short day, and the last one. */
export function minuteMarks(total: number): { step: number; marks: number[] } {
  const step = total <= 35 ? 5 : total <= 100 ? 10 : 20;
  const marks: number[] = [];
  // The last mark says "59 min", so the one before it keeps clear of it.
  for (let at = 0; at < total * 0.83 && at < total - step * 0.95; at += step) marks.push(at);
  return { step, marks: [...marks, total] };
}
