import { useEffect, useReducer } from 'react';
import { localDayKey } from '../../core/time/localDate';
import type { UserProfile } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { useAppState, useAppStore } from '../../core/state/useAppStore';
import {
  readsDeload,
  setsAhead,
  weekReadAt,
  type WeeklySets,
  type WeeksAheadInput,
} from '../../engine/planning/weeksAhead';
import type { UsualWeek } from '../../engine/planning/attendance';
import { physiqueMuscles, withoutPhysique } from '../../engine/volume/physique';

/**
 * What the lifter's own plan gives each muscle a week, with the Physique Goal and without it
 * (docs/research/physique-delivery.md), for the setting to show beside its targets. Planning three
 * weeks twice takes a phone some seconds, so it is worked out a reading at a time while the screen is
 * idle, and kept until the log, the day or what the plan reads changes.
 */
export interface PlannedSets {
  /** The plan with the physique; null until it is worked out. */
  withIt: WeeklySets | null;
  /** The plan for the goals alone. */
  without: WeeklySets | null;
  /** Neither is being worked out any more: what is null then has no plan to read. */
  done: boolean;
  /** A deload week the lifter planned is among the weeks read. */
  deload: boolean;
  /** The sessions a week they are read at, of those planned; null with nothing to read. */
  usual: UsualWeek | null;
}

/** Past the autosave of an edit, so a choice just made is planned once. */
const START_MS = 600;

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
const readFrom = (log: Log) => ({
  log,
  copies: new WeakSet<Log>([log]),
  sets: new Map<string, WeeklySets | null>(),
});
let last = readFrom([]);
/**
 * What has been worked out from a log. The store hands out a new copy of it after some saves, and
 * with reserve checks on after every edit of the profile: one with nothing changed in it is the same
 * log, and one that changed starts again.
 */
function keptFrom(log: Log): Map<string, WeeklySets | null> {
  if (!last.copies.has(log)) {
    if (same(log, last.log)) last.copies.add(log);
    else last = readFrom(log);
  }
  return last.sets;
}
/** What a reading of the log is made with besides it, the day it is for and not the minute. */
const keyOf = (input: WeeksAheadInput): string =>
  JSON.stringify({
    ...input,
    history: null,
    now: localDayKey(input.now),
    profile: { ...input.profile, updatedAt: null },
  });
const keptFor = (input: WeeksAheadInput) => keptFrom(input.history).get(keyOf(input));

/** Runs the steps one at a time while the page is idle, until the last or until it is stopped. */
function whileIdle<T>(steps: Generator<undefined, T, undefined>, done: (value: T | null) => void) {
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

export function usePlannedSets(profile: UserProfile, reading: boolean): PlannedSets {
  const store = useAppStore();
  const { readHistory } = useAppState();
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const wanted = reading && physiqueMuscles(profile).length > 0;
  const inputs = wanted
    ? [store.planningFrom(profile), store.planningFrom(withoutPhysique(profile))]
    : [];
  // What is read, by what is in it: a draft is a new copy at every render, and the store hands out new
  // ones after a save. The same again stops nothing under way.
  const log = keptFrom(readHistory);
  const read = inputs.map(keyOf).join();
  useEffect(() => {
    let stop = () => {};
    const queue = inputs.filter((input) => keptFor(input) === undefined);
    const next = () => {
      const input = queue.shift();
      if (!input) return;
      stop = whileIdle(setsAhead(input), (sets) => {
        keptFrom(input.history).set(keyOf(input), sets);
        redraw();
        next();
      });
    };
    const timer = window.setTimeout(next, START_MS);
    return () => {
      window.clearTimeout(timer);
      stop();
    };
    // `inputs` is what `log` and `read` say.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [log, read]);
  const [first] = inputs;
  if (!first) return { withIt: null, without: null, done: true, deload: false, usual: null };
  const [withIt, without] = inputs.map(keptFor);
  return {
    withIt: withIt ?? null,
    without: without ?? null,
    done: withIt !== undefined && without !== undefined,
    deload: inputs.some((input) => readsDeload(input)),
    usual: weekReadAt(first),
  };
}
