import { localDayKey } from '../../core/time/localDate';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import type { WeeksAheadInput } from '../../engine/planning/weeksAhead';

/**
 * Plans worked out ahead for a screen to show: what a week comes to with the Physique Goal
 * (`usePlannedSets`), and what it changes of the sessions to come (`usePhysiqueAhead`). A phone takes
 * a second or more over them, so each is worked out a reading at a time while the page is idle, and
 * kept until the log, the day or what the plan reads changes.
 */

/** Past the autosave of an edit, so a choice just made is planned once. */
export const START_MS = 600;

/** Whether two values hold the same: read as it goes, since a year's log is long to write out. */
const same = (a: unknown, b: unknown): boolean => {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  const [one, other] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const keys = Object.keys(one);
  return (
    keys.length === Object.keys(other).length && keys.every((key) => same(one[key], other[key]))
  );
};

type Log = readonly WorkoutRecord[];

/**
 * What has been worked out from a log, by what else it was read with. The store hands out a new copy
 * of the log after some saves, and with reserve checks on after every edit of the profile: one with
 * nothing changed in it is the same log, and one that changed starts again.
 */
export function keptByLog<T>(): (log: Log) => Map<string, T> {
  const readFrom = (log: Log) => ({
    log,
    copies: new WeakSet<Log>([log]),
    kept: new Map<string, T>(),
  });
  let last = readFrom([]);
  return (log) => {
    if (!last.copies.has(log)) {
      if (same(log, last.log)) last.copies.add(log);
      else last = readFrom(log);
    }
    return last.kept;
  };
}

/** What a plan is made with besides the log, the day it is for and not the minute. */
export const planKey = (input: WeeksAheadInput): string =>
  JSON.stringify({
    ...input,
    history: null,
    now: localDayKey(input.now),
    profile: { ...input.profile, updatedAt: null },
  });

/**
 * Runs the steps one at a time while the page is idle, until the last or until it is stopped. Null
 * where one of them fails.
 */
export function whileIdle<T>(
  steps: Generator<undefined, T, undefined>,
  done: (value: T | null) => void,
): () => void {
  let stopped = false;
  const later = (work: () => void) => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(work, { timeout: 1000 });
    } else window.setTimeout(work, 0);
  };
  const next = () => {
    if (stopped) return;
    let step: IteratorResult<undefined, T>;
    try {
      step = steps.next();
    } catch {
      done(null);
      return;
    }
    if (step.done) done(step.value);
    else later(next);
  };
  later(next);
  return () => {
    stopped = true;
  };
}
