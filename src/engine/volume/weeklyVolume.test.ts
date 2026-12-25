import { describe, expect, it } from 'vitest';
import { createDefaultProfile } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import {
  computeExposure,
  computeMusclePriorities,
  computeWeeklyVolume,
  goalWeights,
  latestWeeks,
  usualWeek,
  volumeOf,
  weeklyTargets,
} from './weeklyVolume';

const NOW = '2026-09-10T12:00:00.000Z';

function record(
  id: string,
  daysAgo: number,
  exerciseId: string,
  sets: number,
  templateId = 'push-arms',
): WorkoutRecord {
  const when = new Date(new Date(NOW).getTime() - daysAgo * 86_400_000).toISOString();
  return {
    id,
    startedAt: when,
    completedAt: when,
    locationId: 'gym',
    templateId,
    endedEarly: false,
    rating: null,
    skippedExerciseIds: [],
    painJoints: [],
    readiness: null,
    prs: [],
    entries: [
      {
        exerciseId,
        sets: [
          { kind: 'warmup', reps: 8, weight: 95, rir: 5, completed: true },
          ...Array.from({ length: sets }, () => ({
            kind: 'working' as const,
            reps: 8,
            weight: 135,
            rir: 1,
            completed: true,
          })),
        ],
      },
    ],
  };
}

describe('weekly volume and exposure', () => {
  it('counts direct and indirect working sets in the last seven days only', () => {
    const history = [
      record('a', 2, 'barbell-bench-press', 3),
      record('b', 9, 'barbell-bench-press', 5),
    ];
    const volume = computeWeeklyVolume(history, NOW);
    expect(volume.chest.direct).toBe(3);
    expect(volume.triceps.direct).toBe(3);
    expect(volume['front-delts'].indirect).toBe(1.5);
    expect(volume.lats.direct).toBe(0);
  });

  it('tracks days since each muscle and exercise, and recent templates', () => {
    const history = [
      record('a', 2, 'barbell-bench-press', 3),
      record('b', 9, 'lat-pulldown', 3, 'pull-arms'),
      record('c', 20, 'back-squat', 3, 'lower'),
    ];
    const exposure = computeExposure(history, NOW);
    expect(exposure.daysSinceMuscle.chest).toBeCloseTo(2, 5);
    expect(exposure.daysSinceMuscle.lats).toBeCloseTo(9, 5);
    expect(exposure.daysSinceMuscle.quads).toBeCloseTo(20, 5);
    expect(exposure.daysAgoExercise['lat-pulldown']).toBe(9);
    expect(exposure.recentTemplates).toEqual(['push-arms', 'pull-arms']);
    expect(exposure.sessionsLast14Days).toBe(2);
  });

  it('weights and targets follow the goals', () => {
    const profile = createDefaultProfile(NOW);
    const weights = goalWeights(profile);
    expect(weights.biceps).toBeGreaterThan(weights.chest);
    expect(weights.calves).toBeLessThan(weights.chest);
    const targets = weeklyTargets(profile);
    expect(targets.biceps).toBeGreaterThan(targets.chest);
    expect(targets.chest).toBe(10);
    expect(targets.abs).toBeLessThan(targets.chest);

    // More overall size leads with the biggest muscles: legs, back, and chest.
    const size = {
      ...profile,
      goals: { primary: 'overall-size' as const, secondary: 'none' as const },
    };
    const sizeTargets = weeklyTargets(size);
    expect(sizeTargets.chest).toBe(13);
    expect(sizeTargets.quads).toBe(13);
    expect(sizeTargets.biceps).toBe(10);
    // Build muscle and the retired Balanced choice are the same even plan.
    const balanced = {
      ...profile,
      goals: { primary: 'balanced' as const, secondary: 'none' as const },
    };
    const even = {
      ...profile,
      goals: { primary: 'build-muscle' as const, secondary: 'none' as const },
    };
    expect(weeklyTargets(balanced)).toEqual(weeklyTargets(even));
  });

  it('prioritises fresh, under-trained, goal muscles', () => {
    const profile = createDefaultProfile(NOW);
    const history = [record('a', 1, 'barbell-bench-press', 4)];
    const priorities = computeMusclePriorities(
      profile,
      computeWeeklyVolume(history, NOW),
      computeExposure(history, NOW),
    );
    const by = (muscle: string) => priorities.find((priority) => priority.muscle === muscle)!;
    expect(by('chest').weight).toBeLessThan(by('lats').weight);
    expect(by('biceps').weight).toBeGreaterThan(by('lats').weight);
    expect(by('chest').reason).toContain('trained yesterday');
    expect(by('chest').weeklySetsDone).toBe(4);
    expect(priorities[0]!.weight).toBeGreaterThanOrEqual(priorities[1]!.weight);
  });

  it('says the day a muscle was trained by the calendar, at any hour', () => {
    const profile = createDefaultProfile(NOW);
    const at = (daysAgo: number, hour: number) => {
      const date = new Date(NOW);
      date.setDate(date.getDate() - daysAgo);
      date.setHours(hour, 30, 0, 0);
      return date.toISOString();
    };
    const reason = (daysAgo: number, hour: number, now: string) => {
      const when = at(daysAgo, hour);
      const history = [
        { ...record('a', 0, 'barbell-bench-press', 4), startedAt: when, completedAt: when },
      ];
      return computeMusclePriorities(
        profile,
        computeWeeklyVolume(history, now),
        computeExposure(history, now),
      ).find((one) => one.muscle === 'chest')!.reason;
    };
    // Two in the morning and eleven at night: from three hours to almost two days on.
    for (const trained of [2, 21]) {
      expect(reason(0, trained, at(0, 23)), `at ${trained}, today`).toContain('trained today');
      for (const now of [0, 12, 23]) {
        const where = `at ${trained}, now ${now}`;
        expect(reason(1, trained, at(0, now)), where).toContain('trained yesterday');
        expect(reason(2, trained, at(0, now)), where).not.toContain('trained');
        expect(reason(4, trained, at(0, now)), where).toContain('4 days since trained');
      }
    }
  });
});

describe('a muscle’s usual week (docs/research/physique-delivery.md)', () => {
  const curls = (daysAgo: number, sets: number) =>
    record(`w-${daysAgo}`, daysAgo, 'ez-bar-curl', sets);
  const biceps = (history: WorkoutRecord[], today = 0) =>
    usualWeek(latestWeeks(history, NOW), 'biceps', today);

  it('is the mean of the last three weeks, today’s sets in the latest', () => {
    const history = [curls(2, 12), curls(9, 6), curls(16, 9)];
    expect(biceps(history)).toBe(9);
    expect(biceps(history, 3)).toBe(10);
    // A fourth week back is no longer read.
    expect(biceps([...history, curls(23, 60)])).toBe(9);
  });

  it('leaves out a week with no workout, but never the last seven days', () => {
    // Back after a week away: the weeks that held one are the ones that say what is usual.
    expect(biceps([curls(2, 12), curls(16, 6)])).toBe(9);
    // Nothing in the last seven days is a week with nothing, not one to pass over.
    expect(biceps([curls(9, 12), curls(16, 12)])).toBe(8);
    expect(biceps([])).toBe(0);
  });

  it('counts a set for a muscle that assists at half, as the week does', () => {
    const history = [record('w-row', 2, 'barbell-row', 4)];
    expect(biceps(history)).toBe(2);
    expect(volumeOf(history).biceps).toEqual({ direct: 0, indirect: 2 });
    expect(volumeOf(history)).toEqual(computeWeeklyVolume(history, NOW));
  });
});
