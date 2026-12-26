import { describe, expect, it } from 'vitest';
import { withoutHandTargets, type WorkoutEntry } from './types';

/**
 * What a lift showed before its lifter changed it (`ManualEdits.from`, docs/research/adaptive-learning.md)
 * goes with the lift: one that comes in for it was never shown so, and says nothing by it.
 */
describe('a lift that takes over another', () => {
  const changed = (manual: WorkoutEntry['manual']): WorkoutEntry =>
    ({ id: 'a', exerciseId: 'lateral-raise', manual }) as WorkoutEntry;

  it('keeps the count set by hand, and not what the lift before it showed', () => {
    const entry = changed({ sets: true, from: { sets: 3 } });
    withoutHandTargets(entry);
    expect(entry.manual).toEqual({ sets: true });
  });

  it('is left alone where nothing was changed', () => {
    const manual = { sets: true };
    const entry = changed(manual);
    withoutHandTargets(entry);
    expect(entry.manual).toBe(manual);
  });
});
