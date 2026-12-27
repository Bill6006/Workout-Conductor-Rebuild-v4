import { useEffect, useReducer } from 'react';
import type { UserProfile } from '../../core/validation/profile';
import { useAppState, useAppStore } from '../../core/state/useAppStore';
import {
  readsDeload,
  setsAhead,
  weekReadAt,
  type UsualTraining,
  type WeeklySets,
  type WeeksAheadInput,
} from '../../engine/planning/weeksAhead';
import { physiqueMuscles, withoutPhysique } from '../../engine/volume/physique';
import { START_MS, keptByLog, planKey, whileIdle } from './workedOut';

/**
 * What the lifter's own plan gives each muscle a week, with the Physique Goal and without it
 * (docs/research/physique-delivery.md), for the setting to show beside its targets. Planning three
 * weeks twice takes a phone some seconds, so it is worked out while the screen is idle, and kept
 * (`whileIdle`, `keptByLog`).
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
  /** The sessions a week they are read at, their days and their lengths; null with nothing to read. */
  usual: UsualTraining | null;
}

const keptFrom = keptByLog<WeeklySets | null>();
const keptFor = (input: WeeksAheadInput) => keptFrom(input.history).get(planKey(input));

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
  const read = inputs.map(planKey).join();
  useEffect(() => {
    let stop = () => {};
    const queue = inputs.filter((input) => keptFor(input) === undefined);
    const next = () => {
      const input = queue.shift();
      if (!input) return;
      stop = whileIdle(setsAhead(input), (sets) => {
        keptFrom(input.history).set(planKey(input), sets);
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
