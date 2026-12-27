import { describe, expect, it } from 'vitest';
import { lifter, plannedWeeks, withPhysiqueGoal } from '../../test/physiqueWeeks';
import { GeneratedWorkoutSchema } from './workoutSchema';

/**
 * What a stored plan keeps of the Physique Goal (docs/research/physique-clarity.md): the goal it was
 * made for, why it changed nothing, and the goals' own ranking. Each is left out rather than refused.
 */

const [day] = plannedWeeks(withPhysiqueGoal(lifter(), 'v-taper'), 1).days;
const stored = JSON.parse(JSON.stringify(day!.workout)) as Record<string, unknown>;
const read = (extra: Record<string, unknown>) =>
  GeneratedWorkoutSchema.parse({ ...stored, ...extra });

describe('a stored plan with a Physique Goal', () => {
  it('reads back as it was written', () => {
    expect(stored).toMatchObject({
      physiqueOf: expect.any(String),
      ownPriorities: expect.any(Array),
    });
    expect(read({})).toEqual(stored);
    const physiqueToday = {
      lifts: { 'lateral-raise': { sets: -3 }, 'cable-triceps-pushdown': { sets: 3, reps: 10 } },
      minutes: 1,
    };
    expect(read({ physiqueToday })).toEqual({ ...stored, physiqueToday });
  });

  it('reads one from before they were kept', () => {
    const older = { ...stored };
    const kept = ['physiqueOf', 'physiqueStill', 'physiqueToday', 'ownPriorities'] as const;
    for (const field of kept) delete older[field];
    const plan = GeneratedWorkoutSchema.parse(older);
    expect(kept.map((field) => plan[field])).toEqual(kept.map(() => undefined));
  });

  it('keeps a reason a newer copy of the app wrote, and drops what it cannot read', () => {
    expect(read({ physiqueStill: { why: 'a-newer-reason' } }).physiqueStill).toEqual({
      why: 'a-newer-reason',
    });
    expect(
      read({ physiqueStill: { why: 'needed', muscles: ['chest', 'a-newer-muscle'] } })
        .physiqueStill,
    ).toEqual({ why: 'needed', muscles: undefined });
    const plan = read({
      physiqueOf: 3,
      physiqueStill: 'needed',
      physiqueToday: { lifts: 'three' },
      ownPriorities: [{ muscle: 'a-newer-muscle' }],
    });
    expect([plan.physiqueOf, plan.physiqueStill, plan.physiqueToday, plan.ownPriorities]).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    // The workout itself stands.
    expect(plan.blocks).toEqual(stored.blocks);
  });
});
