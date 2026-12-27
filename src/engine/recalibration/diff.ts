import { requireExercise } from '../../catalog/exercises/catalog';
import { allEntries, isStopped, type GeneratedWorkout, type WorkoutEntry } from '../workout/types';
import { holdById, targetText } from '../workout/setText';
import type { ChangeCounts, ChangeSummary, EntryChange } from './types';

/**
 * Change detection between the previous and the recalibrated workout, and the
 * compact summary built from it ("Recalibrated to 30 min: 2 exercises removed,
 * 1 superset added."). Entries are matched by id, so a swap in the same slot
 * reads as "replaced" rather than "removed + added".
 */

function workingCount(entry: WorkoutEntry): number {
  return entry.sets.filter((set) => set.kind === 'working').length;
}

function nameOf(entry: WorkoutEntry): string {
  return requireExercise(entry.exerciseId).name;
}

function adjustmentDetail(previous: WorkoutEntry, next: WorkoutEntry): string | null {
  const changes: string[] = [];
  const setsBefore = workingCount(previous);
  const setsAfter = workingCount(next);
  if (setsAfter < setsBefore)
    changes.push(`${setsBefore - setsAfter} set${setsBefore - setsAfter === 1 ? '' : 's'} fewer`);
  if (setsAfter > setsBefore)
    changes.push(`${setsAfter - setsBefore} set${setsAfter - setsBefore === 1 ? '' : 's'} more`);
  if (next.restSeconds < previous.restSeconds) changes.push('shorter rests');
  if (next.restSeconds > previous.restSeconds) changes.push('longer rests');
  if (next.dropSet && !previous.dropSet) changes.push('drop set added');
  if (!next.dropSet && previous.dropSet) changes.push('drop set removed');
  const firstBefore = previous.sets.find((set) => set.kind === 'working');
  const firstAfter = next.sets.find((set) => set.kind === 'working');
  if (
    firstBefore &&
    firstAfter &&
    (firstBefore.targetReps[0] !== firstAfter.targetReps[0] ||
      firstBefore.targetReps[1] !== firstAfter.targetReps[1])
  ) {
    changes.push(`new target ${targetText(firstAfter.targetReps, holdById(next.exerciseId))}`);
  }
  // A hold asks no reps in reserve, so a change to it is not news.
  if (
    firstBefore &&
    firstAfter &&
    firstBefore.targetRir !== firstAfter.targetRir &&
    !holdById(next.exerciseId)
  )
    changes.push(`RIR ${firstAfter.targetRir}`);
  // On top set plus back-offs, the top set's load (Maintenance 32, item 11): the back-offs follow it.
  const topAfter = next.sets.find((set) => set.tier === 'top');
  // A lift coming back onto it reads against its straight sets (the second review of round N).
  const lastBefore = topAfter
    ? (previous.sets.find((set) => set.tier === 'top') ??
      [...previous.sets].reverse().find((set) => set.kind === 'working'))
    : [...previous.sets].reverse().find((set) => set.kind === 'working');
  const lastAfter = topAfter ?? [...next.sets].reverse().find((set) => set.kind === 'working');
  if (lastBefore && lastAfter && lastBefore.targetWeight !== lastAfter.targetWeight)
    changes.push(
      lastAfter.targetWeight === null
        ? 'target weight cleared'
        : `${topAfter ? 'top set' : 'target'} ${lastAfter.targetWeight}`,
    );
  // ... and the back-offs' when it alone moves (the first review of round N), or when they come
  // back with it (the second).
  const backOffBefore = [...previous.sets].reverse().find((set) => set.tier === 'back-off');
  const backOffAfter = [...next.sets].reverse().find((set) => set.tier === 'back-off');
  if (
    topAfter &&
    backOffAfter &&
    backOffAfter.targetWeight !== null &&
    (backOffBefore === undefined ||
      (backOffBefore.targetWeight !== backOffAfter.targetWeight &&
        lastBefore?.targetWeight === lastAfter?.targetWeight))
  ) {
    changes.push(`back-offs ${backOffAfter.targetWeight}`);
  }
  if (next.pinned !== previous.pinned) changes.push(next.pinned ? 'pinned' : 'unpinned');
  return changes.length > 0 ? changes.join(', ') : null;
}

export function diffWorkouts(previous: GeneratedWorkout, next: GeneratedWorkout): EntryChange[] {
  const before = new Map(allEntries(previous.blocks).map((entry) => [entry.id, entry]));
  const after = new Map(allEntries(next.blocks).map((entry) => [entry.id, entry]));
  const changes: EntryChange[] = [];
  // Entries that stopped at their logged sets in this change, and the stand-ins that took over
  // their sets: together they read as one swap (Maintenance 22).
  const stoppedNow = [...after.values()].filter((entry) => {
    const old = before.get(entry.id);
    return isStopped(entry) && old !== undefined && !isStopped(old);
  });
  const stoppedFor = new Map<string, WorkoutEntry>();
  for (const [id, entry] of after) {
    if (before.has(id)) continue;
    const stopped = stoppedNow.find(
      (candidate) =>
        candidate.exerciseId !== entry.exerciseId &&
        (candidate.exerciseId === entry.replacedFrom ||
          (entry.slot !== undefined && candidate.slot === entry.slot)),
    );
    if (stopped) stoppedFor.set(id, stopped);
  }
  const handedOver = new Set([...stoppedFor.values()].map((stopped) => stopped.id));
  // An entry stopped before and not now picked up again, taking over from the stand-in that
  // stopped or went in this change: that too reads as one swap.
  const tookOverFrom = new Map<string, WorkoutEntry>();
  for (const [id, entry] of after) {
    const old = before.get(id);
    if (!old || !isStopped(old) || isStopped(entry)) continue;
    const standIn = [...before.values()].find((candidate) => {
      if (candidate.id === id || candidate.exerciseId === entry.exerciseId) return false;
      if (isStopped(candidate)) return false;
      const now = after.get(candidate.id);
      if (now !== undefined && !isStopped(now)) return false;
      return (
        candidate.replacedFrom === entry.exerciseId ||
        (entry.slot !== undefined && candidate.slot === entry.slot)
      );
    });
    if (standIn) tookOverFrom.set(id, standIn);
  }
  const gaveWay = new Set([...tookOverFrom.values()].map((standIn) => standIn.id));

  for (const [id, entry] of after) {
    const old = before.get(id);
    if (!old) {
      const stopped = stoppedFor.get(id);
      if (stopped) {
        changes.push({
          entryId: id,
          kind: 'replaced',
          exerciseId: entry.exerciseId,
          previousExerciseId: stopped.exerciseId,
          detail: `Replaced ${nameOf(stopped)} with ${nameOf(entry)} for the sets still to come.`,
        });
        continue;
      }
      changes.push({
        entryId: id,
        kind: 'added',
        exerciseId: entry.exerciseId,
        detail: `Added ${nameOf(entry)}.`,
      });
      continue;
    }
    if (old.exerciseId !== entry.exerciseId) {
      changes.push({
        entryId: id,
        kind: 'replaced',
        exerciseId: entry.exerciseId,
        previousExerciseId: old.exerciseId,
        detail: `Replaced ${nameOf(old)} with ${nameOf(entry)}.`,
      });
      continue;
    }
    const from = tookOverFrom.get(id);
    if (from) {
      changes.push({
        entryId: id,
        kind: 'replaced',
        exerciseId: entry.exerciseId,
        previousExerciseId: from.exerciseId,
        detail: `Replaced ${nameOf(from)} with ${nameOf(entry)} for the sets still to come.`,
      });
      continue;
    }
    // A stopped entry's trimmed sets are the swap's other half, told by its stand-in.
    if (handedOver.has(id) || gaveWay.has(id)) continue;
    const detail = adjustmentDetail(old, entry);
    if (detail) {
      changes.push({
        entryId: id,
        kind: 'adjusted',
        exerciseId: entry.exerciseId,
        detail: `${nameOf(entry)}: ${detail}.`,
      });
    }
  }

  for (const [id, entry] of before) {
    if (!after.has(id) && !gaveWay.has(id)) {
      changes.push({
        entryId: id,
        kind: 'removed',
        exerciseId: entry.exerciseId,
        detail: `Left out ${nameOf(entry)}.`,
      });
    }
  }

  return changes;
}

export function countChanges(
  previous: GeneratedWorkout,
  next: GeneratedWorkout,
  changes: readonly EntryChange[],
): ChangeCounts {
  const paired = (workout: GeneratedWorkout) =>
    workout.blocks.filter((block) => block.kind !== 'straight').length;
  const pairedBefore = paired(previous);
  const pairedAfter = paired(next);
  const before = new Map(allEntries(previous.blocks).map((entry) => [entry.id, entry]));
  // Sets a stopped entry handed to its stand-in moved rather than went.
  const handedFrom = new Set(
    changes
      .filter((change) => change.kind === 'replaced' && change.previousExerciseId !== undefined)
      .map((change) => change.previousExerciseId),
  );
  let setsTrimmed = 0;
  for (const entry of allEntries(next.blocks)) {
    const old = before.get(entry.id);
    if (!old || old.exerciseId !== entry.exerciseId) continue;
    if (handedFrom.has(entry.exerciseId) && isStopped(entry) && !isStopped(old)) continue;
    setsTrimmed += Math.max(0, workingCount(old) - workingCount(entry));
  }
  const count = (kind: EntryChange['kind']) =>
    changes.filter((change) => change.kind === kind).length;
  return {
    added: count('added'),
    removed: count('removed'),
    replaced: count('replaced'),
    adjusted: count('adjusted'),
    supersetsAdded: Math.max(0, pairedAfter - pairedBefore),
    supersetsRemoved: Math.max(0, pairedBefore - pairedAfter),
    setsTrimmed,
  };
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/** The sets the lifts that stay have over what they had, as `setsTrimmed` counts those they lost. */
function setsAdded(previous: GeneratedWorkout, next: GeneratedWorkout): number {
  const before = new Map(allEntries(previous.blocks).map((entry) => [entry.id, entry]));
  return allEntries(next.blocks).reduce((sum, entry) => {
    const old = before.get(entry.id);
    if (!old || old.exerciseId !== entry.exerciseId) return sum;
    return sum + Math.max(0, workingCount(entry) - workingCount(old));
  }, 0);
}

/**
 * Ordered phrases such as "2 exercises removed, 1 superset added". The sets added are said where they
 * are given, for a change that moves sets: one off a lift and on another is a set moved.
 */
export function describeCounts(counts: ChangeCounts, added = 0): string[] {
  const parts: string[] = [];
  if (counts.removed) parts.push(`${plural(counts.removed, 'exercise')} removed`);
  if (counts.added) parts.push(`${plural(counts.added, 'exercise')} added`);
  if (counts.replaced) parts.push(`${plural(counts.replaced, 'exercise')} replaced`);
  if (counts.supersetsAdded) parts.push(`${plural(counts.supersetsAdded, 'superset')} added`);
  if (counts.supersetsRemoved) parts.push(`${plural(counts.supersetsRemoved, 'superset')} removed`);
  const moved = Math.min(counts.setsTrimmed, added);
  if (moved) parts.push(`${plural(moved, 'set')} moved`);
  if (counts.setsTrimmed > moved)
    parts.push(`${plural(counts.setsTrimmed - moved, 'set')} trimmed`);
  if (added > moved) parts.push(`${plural(added - moved, 'set')} added`);
  const otherAdjusted = counts.adjusted - (counts.setsTrimmed > 0 ? 0 : 0);
  if (otherAdjusted && !counts.setsTrimmed && !added)
    parts.push(`${plural(otherAdjusted, 'exercise')} adjusted`);
  return parts;
}

export interface SummaryInput {
  /** Leads a count-based headline, for example "Recalibrated to 30 min". */
  prefix?: string;
  /** A complete headline that replaces the count-based one. */
  headline?: string;
  /** The headline when nothing changed, in place of "no changes needed" after the prefix. */
  unchanged?: string;
  /** The change moves sets between lifts, as a Physique Goal's does: the headline says those added too. */
  movesSets?: boolean;
  previous: GeneratedWorkout;
  next: GeneratedWorkout;
  changes: readonly EntryChange[];
  notes?: readonly string[];
}

export function composeSummary(input: SummaryInput): ChangeSummary {
  const counts = countChanges(input.previous, input.next, input.changes);
  const notes = input.notes ?? [];
  // A note that gives a change's reason says the change too (Maintenance 25): "Left out X: nothing
  // safe fits right now." in place of "Left out X.", and a line said twice is said once.
  const said = input.changes
    .map((change) => change.detail)
    .filter((detail) => !notes.some((note) => note.startsWith(`${detail.replace(/\.$/, '')}:`)));
  const details = [...new Set([...said, ...notes])];
  if (input.headline) return { headline: input.headline, details, counts };
  const prefix = input.prefix ?? 'Recalibrated';
  const parts = describeCounts(counts, input.movesSets ? setsAdded(input.previous, input.next) : 0);
  return {
    headline:
      parts.length > 0
        ? `${prefix}: ${parts.join(', ')}.`
        : (input.unchanged ?? `${prefix}: no changes needed.`),
    details,
    counts,
  };
}
