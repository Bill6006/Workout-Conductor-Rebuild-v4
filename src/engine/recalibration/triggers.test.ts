import { describe, expect, it } from 'vitest';
import { createDefaultLocations } from '../../core/validation/location';
import { createDefaultProfile } from '../../core/validation/profile';
import { generateWorkout } from '../workoutGenerator/generate';
import { allEntries } from '../workout/types';
import { composeSummary, countChanges, describeCounts, diffWorkouts } from './diff';
import { TRIGGER_REGISTRY, describeTrigger, triggerTitle } from './triggers';
import type { TriggerType } from './types';

const NOW = '2026-09-03T14:00:00.000Z';
const [, gym] = createDefaultLocations({ gymAccess: true }, NOW);
const profile = createDefaultProfile(NOW);

describe('trigger registry', () => {
  it('covers every trigger with a label, a scope, and what the engine evaluates', () => {
    const types = Object.keys(TRIGGER_REGISTRY) as TriggerType[];
    // 'bad-start' joined in Maintenance 26 (item 42), 'session-kind' in Maintenance 31 (item 12),
    // 'lighter' in Maintenance 33 (the "too soon" card's one tap).
    expect(types).toHaveLength(31);
    for (const type of types) {
      const definition = TRIGGER_REGISTRY[type];
      expect(definition.label.length).toBeGreaterThan(0);
      expect(['local', 'partial', 'full']).toContain(definition.scope);
      expect(definition.evaluating.length).toBeGreaterThan(0);
    }
  });

  it('describes triggers in plain words for the overlay', () => {
    expect(triggerTitle({ type: 'duration', choice: 15 })).toBe(
      'Fitting the session to 15 minutes',
    );
    expect(triggerTitle({ type: 'duration', choice: 'default' })).toBe(
      'Rebuilding your workout at Default time',
    );
    expect(triggerTitle({ type: 'location' }, { locationName: 'Gym' })).toBe('Rebuilding for Gym');
    expect(triggerTitle({ type: 'pain', entryId: 'e1', joint: 'lower-back' })).toBe(
      'Protecting your lower back',
    );
    expect(
      triggerTitle({ type: 'equipment-busy', entryId: 'e1' }, { exerciseName: 'Cable Fly' }),
    ).toBe('Moving Cable Fly later');
    const described = describeTrigger({ type: 'technique', technique: 'supersets' });
    expect(described).toMatchObject({
      title: 'Re-pairing exercises',
      label: 'Techniques',
      scope: 'full',
    });
    expect(described.evaluating).toContain('Ranking superset opportunities');
    expect(triggerTitle({ type: 'bad-start', low: true, lifts: ['barbell-row'] })).toBe(
      'Easing the rest after a hard start',
    );
    expect(triggerTitle({ type: 'bad-start', low: false, lifts: [] })).toBe(
      'Your start no longer falls short',
    );
    expect(describeTrigger({ type: 'bad-start', low: true, lifts: [] }).scope).toBe('partial');
    // Taken back, the start is no hard start: the overlay and the log say so (the third pass).
    expect(describeTrigger({ type: 'bad-start', low: true, lifts: [] }).label).toBe('A hard start');
    expect(describeTrigger({ type: 'bad-start', low: false, lifts: [] }).label).toBe(
      'No longer a hard start',
    );
  });
});

describe('change summary', () => {
  it('counts removed, added, replaced rows, supersets, and trimmed sets', () => {
    const full = generateWorkout({
      profile,
      location: gym,
      history: [],
      now: NOW,
      duration: 'default',
    });
    const short = generateWorkout({ profile, location: gym, history: [], now: NOW, duration: 15 });
    const changes = diffWorkouts(full, short);
    const counts = countChanges(full, short, changes);
    expect(counts.removed).toBeGreaterThanOrEqual(2);
    expect(counts.added).toBe(0);
    expect(counts.replaced).toBe(0);
    const summary = composeSummary({
      prefix: 'Recalibrated to 15 min',
      previous: full,
      next: short,
      changes,
    });
    expect(summary.headline).toMatch(/^Recalibrated to 15 min: \d+ exercises removed/);
    expect(summary.details.some((line) => line.startsWith('Left out '))).toBe(true);
    expect(describeCounts({ ...counts, added: 1, supersetsAdded: 1 })).toContain(
      '1 superset added',
    );
  });

  it('says a set moved, and one added, for a change that moves sets alone', () => {
    const plan = generateWorkout({
      profile,
      location: gym,
      history: [],
      now: NOW,
      duration: 'default',
    });
    /** The headline with working sets taken from the plan's last lift, and others put on its first. */
    const said = (fewer: number, more: number, movesSets?: boolean) => {
      const next = structuredClone(plan);
      const entries = allEntries(next.blocks);
      const [taker, giver] = [entries[0]!, entries.at(-1)!];
      const working = giver.sets.filter((set) => set.kind === 'working');
      const gone = new Set(working.slice(working.length - fewer));
      giver.sets = giver.sets.filter((set) => !gone.has(set));
      const last = taker.sets.filter((set) => set.kind === 'working').at(-1)!;
      for (let set = 0; set < more; set += 1) taker.sets.push({ ...last });
      return composeSummary({
        prefix: 'Physique goal saved. Today’s workout',
        previous: plan,
        next,
        changes: diffWorkouts(plan, next),
        ...(movesSets ? { movesSets } : {}),
      }).headline;
    };
    expect(said(1, 1, true)).toBe('Physique goal saved. Today’s workout: 1 set moved.');
    expect(said(2, 1, true)).toBe(
      'Physique goal saved. Today’s workout: 1 set moved, 1 set trimmed.',
    );
    expect(said(1, 3, true)).toBe(
      'Physique goal saved. Today’s workout: 1 set moved, 2 sets added.',
    );
    expect(said(0, 2, true)).toBe('Physique goal saved. Today’s workout: 2 sets added.');
    expect(said(2, 0, true)).toBe('Physique goal saved. Today’s workout: 2 sets trimmed.');
    // A lift in for another has a count of its own.
    const swapped = structuredClone(plan);
    const [first] = allEntries(swapped.blocks);
    first!.exerciseId = 'machine-chest-press';
    first!.sets.push({ ...first!.sets.at(-1)! });
    expect(
      composeSummary({
        prefix: 'Physique goal saved. Today’s workout',
        previous: plan,
        next: swapped,
        changes: diffWorkouts(plan, swapped),
        movesSets: true,
      }).headline,
    ).toBe('Physique goal saved. Today’s workout: 1 exercise replaced.');
    // Every other change says what it did before.
    expect(said(1, 1)).toBe('Physique goal saved. Today’s workout: 1 set trimmed.');
    expect(said(0, 2)).toBe('Physique goal saved. Today’s workout: 1 exercise adjusted.');
  });

  it('reports no changes when nothing differs', () => {
    const workout = generateWorkout({
      profile,
      location: gym,
      history: [],
      now: NOW,
      duration: 'default',
    });
    const summary = composeSummary({
      prefix: 'Rebuilt for Gym',
      previous: workout,
      next: workout,
      changes: diffWorkouts(workout, workout),
    });
    expect(summary.headline).toBe('Rebuilt for Gym: no changes needed.');
    expect(summary.details).toEqual([]);
  });
});
