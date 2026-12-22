import { describe, expect, it } from 'vitest';
import { MUSCLE_IDS, muscleGroupOf, type MuscleId } from '../../catalog/muscles/muscles';
import {
  PHYSIQUE_GOALS,
  PRIMARY_GOALS,
  SECONDARY_GOALS,
  UserProfileSchema,
  createDefaultProfile,
  normalizeGoals,
  parseProfile,
  type PhysiqueGoal,
  type UserProfile,
} from '../../core/validation/profile';
import { session } from '../../test/clockDays';
import { RULES } from '../rules/ruleTable';
import {
  CUSTOM_FULL,
  CUSTOM_MOST,
  CUSTOM_MUSCLES,
  PHYSIQUE_PRESETS,
  customPicks,
  customShare,
  physiqueEmphasis,
  physiqueGoalOf,
  physiqueMuscles,
  withPhysique,
} from './physique';
import {
  computeExposure,
  computeMusclePriorities,
  computeWeeklyVolume,
  goalWeights,
  unsharedPriorities,
  weeklyTargets,
} from './weeklyVolume';

/**
 * The Physique Goal's layer (docs/research/physique-goal.md), at the one place every engine reads a
 * muscle's priority from: `goalWeights` and `weeklyTargets`.
 */

const NOW = '2026-09-07T12:00:00.000Z';
const base = (overrides: Partial<UserProfile> = {}): UserProfile => ({
  ...createDefaultProfile(NOW, 'gym'),
  goals: { primary: 'build-muscle', secondary: 'none' },
  ...overrides,
});
const physique = (goal: PhysiqueGoal, emphasis?: MuscleId[]): UserProfile['physique'] => ({
  goal,
  ...(emphasis ? { emphasis } : {}),
});
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
/**
 * Every pair of goals a stored profile holds: the secondary goal is never the primary one again
 * (`normalizeGoals` reads that as no secondary goal).
 */
const GOAL_PAIRS = PRIMARY_GOALS.flatMap((primary) =>
  SECONDARY_GOALS.filter((secondary) => secondary !== primary).map((secondary) =>
    normalizeGoals({ primary, secondary }),
  ),
);
const LOWER: MuscleId[] = ['quads', 'hamstrings', 'glutes', 'calves'];
const CORE: MuscleId[] = ['abs', 'obliques'];

describe('the V-taper', () => {
  const emphasis = PHYSIQUE_PRESETS['v-taper'];

  it('emphasises the lats and the side delts most, the upper chest less, the arms least', () => {
    expect(emphasis.lats).toBe(RULES.physiqueMain.value);
    expect(emphasis['side-delts']).toBe(RULES.physiqueMain.value);
    expect(emphasis['upper-chest']).toBe(RULES.physiqueModest.value);
    expect(emphasis.biceps).toBe(RULES.physiqueLight.value);
    expect(emphasis.triceps).toBe(RULES.physiqueLight.value);
    // Meaningfully for the lats and side delts, modestly for the upper chest, a little for the arms.
    expect(emphasis.lats!).toBeGreaterThan(emphasis['upper-chest']!);
    expect(emphasis['upper-chest']!).toBeGreaterThan(emphasis.biceps!);
    expect(emphasis.biceps!).toBeGreaterThan(0);
    expect(Object.keys(emphasis).sort()).toEqual(
      ['biceps', 'lats', 'side-delts', 'triceps', 'upper-chest'].sort(),
    );
  });

  it('asks the week for three more sets of lats and side delts, two of upper chest, one of each arm', () => {
    const balanced = weeklyTargets(base());
    const taper = weeklyTargets(base({ physique: physique('v-taper') }));
    expect(balanced.lats).toBe(10);
    expect(taper.lats).toBe(13);
    expect(taper['side-delts']).toBe(13);
    expect(taper['upper-chest']).toBe(12);
    expect(taper.biceps).toBe(11);
    expect(taper.triceps).toBe(11);
    // Every other muscle is asked for exactly what Balanced asks.
    for (const muscle of MUSCLE_IDS) {
      if (emphasis[muscle] !== undefined) continue;
      expect(taper[muscle], muscle).toBe(balanced[muscle]);
    }
  });

  it('leaves the abs and the obliques exactly as the goals weight them', () => {
    for (const goals of GOAL_PAIRS) {
      const without = goalWeights(base({ goals }));
      const taper = goalWeights(base({ goals, physique: physique('v-taper') }));
      for (const muscle of CORE) {
        expect(taper[muscle], `${goals.primary}/${goals.secondary} ${muscle}`).toBe(
          without[muscle],
        );
      }
      // No size priority for the obliques: under the line every reader of a priority muscle draws.
      expect(taper.obliques).toBeLessThan(1);
    }
    expect(weeklyTargets(base({ physique: physique('v-taper') })).abs).toBe(5);
    expect(weeklyTargets(base({ physique: physique('v-taper') })).obliques).toBe(5);
  });

  it('weights no lower-body muscle down, nor any other muscle', () => {
    for (const goals of GOAL_PAIRS) {
      const without = goalWeights(base({ goals }));
      const taper = goalWeights(base({ goals, physique: physique('v-taper') }));
      for (const muscle of MUSCLE_IDS) {
        expect(
          taper[muscle],
          `${goals.primary}/${goals.secondary} ${muscle}`,
        ).toBeGreaterThanOrEqual(without[muscle]);
      }
      for (const muscle of LOWER) expect(taper[muscle]).toBe(without[muscle]);
    }
  });
});

describe('Balanced muscular, and a profile with no physique', () => {
  it('weights and targets every muscle exactly as the goals alone do', () => {
    for (const goals of GOAL_PAIRS) {
      const none = base({ goals });
      const balanced = base({ goals, physique: physique('balanced') });
      // Muscles picked for Custom earlier change nothing while Balanced is chosen.
      const kept = base({ goals, physique: physique('balanced', ['lats', 'obliques']) });
      expect(goalWeights(balanced)).toEqual(goalWeights(none));
      expect(weeklyTargets(balanced)).toEqual(weeklyTargets(none));
      expect(goalWeights(kept)).toEqual(goalWeights(none));
    }
  });

  it('keeps the weights the goals had before the layer', () => {
    // Pinned from the rule as it stood: a primary goal adds 0.6, a secondary 0.3, and the small
    // muscles take three quarters of at most 1.2.
    const arms = goalWeights(base({ goals: { primary: 'bigger-arms', secondary: 'none' } }));
    expect(arms.biceps).toBeCloseTo(1.6, 10);
    expect(arms.forearms).toBeCloseTo(0.9, 10);
    expect(arms.lats).toBe(1);
    expect(arms.abs).toBe(0.75);
    const chest = goalWeights(
      base({ goals: { primary: 'bigger-chest', secondary: 'overall-size' } }),
    );
    expect(chest.chest).toBeCloseTo(1.75, 10);
    expect(weeklyTargets(base()).calves).toBe(5);
    expect(weeklyTargets(base()).traps).toBe(8);
  });

  it('reads as Balanced', () => {
    expect(physiqueGoalOf(base())).toBe('balanced');
    expect(physiqueEmphasis(base())).toEqual({});
    expect(physiqueMuscles(base())).toEqual([]);
  });
});

describe('the other physiques', () => {
  it('Bigger upper body names only muscles above the waist, the front delts and the core aside', () => {
    const emphasis = PHYSIQUE_PRESETS['upper-body'];
    const named = Object.keys(emphasis) as MuscleId[];
    expect(named.sort()).toEqual(
      [
        'biceps',
        'chest',
        'lats',
        'rear-delts',
        'side-delts',
        'triceps',
        'upper-back',
        'upper-chest',
      ].sort(),
    );
    for (const muscle of named) {
      expect(['chest', 'shoulders', 'back', 'arms']).toContain(muscleGroupOf(muscle));
    }
    const balanced = weeklyTargets(base());
    const upper = weeklyTargets(base({ physique: physique('upper-body') }));
    expect(upper.chest).toBe(12);
    expect(upper.lats).toBe(12);
    expect(upper['upper-back']).toBe(12);
    expect(upper['side-delts']).toBe(12);
    expect(upper['upper-chest']).toBe(11);
    expect(upper['rear-delts']).toBe(11);
    expect(upper.biceps).toBe(11);
    expect(upper.triceps).toBe(11);
    for (const muscle of [...LOWER, ...CORE, 'front-delts', 'lower-back', 'traps'] as MuscleId[]) {
      expect(upper[muscle], muscle).toBe(balanced[muscle]);
    }
  });

  it('Bigger lower body names the legs alone, the calves a lesser share', () => {
    const emphasis = PHYSIQUE_PRESETS['lower-body'];
    expect((Object.keys(emphasis) as MuscleId[]).sort()).toEqual([...LOWER].sort());
    expect(emphasis.calves!).toBeLessThan(emphasis.quads!);
    const balanced = weeklyTargets(base());
    const lower = weeklyTargets(base({ physique: physique('lower-body') }));
    expect(lower.quads).toBe(13);
    expect(lower.hamstrings).toBe(13);
    expect(lower.glutes).toBe(13);
    // A small muscle keeps its discount and takes its share on top: six sets of calves for five.
    expect(balanced.calves).toBe(5);
    expect(lower.calves).toBe(6);
    for (const muscle of MUSCLE_IDS) {
      if (LOWER.includes(muscle)) continue;
      expect(lower[muscle], muscle).toBe(balanced[muscle]);
    }
  });

  it('has an emphasis for every physique the profile can hold', () => {
    for (const goal of PHYSIQUE_GOALS) {
      const emphasis = physiqueEmphasis(base({ physique: physique(goal, ['lats']) }));
      for (const share of Object.values(emphasis)) {
        expect(share).toBeGreaterThan(0);
        expect(share).toBeLessThanOrEqual(RULES.physiqueMain.value);
      }
    }
  });
});

describe('Custom emphasis', () => {
  const custom = (picks: MuscleId[]) => base({ physique: physique('custom', picks) });

  it('gives up to four muscles the most', () => {
    const picks: MuscleId[] = ['chest', 'lats', 'glutes', 'calves'];
    const emphasis = physiqueEmphasis(custom(picks));
    expect(Object.keys(emphasis).sort()).toEqual([...picks].sort());
    for (const muscle of picks) expect(emphasis[muscle]).toBe(RULES.physiqueMain.value);
    expect(customShare(1)).toBe(RULES.physiqueMain.value);
    expect(customShare(4)).toBe(RULES.physiqueMain.value);
    const targets = weeklyTargets(custom(picks));
    expect(targets.chest).toBe(13);
    expect(targets.lats).toBe(13);
    expect(targets.glutes).toBe(13);
    expect(targets.calves).toBe(6);
  });

  it('reads how many take the most, and how many it takes, from the budget', () => {
    // Four at the most, six at the lesser share: each the whole budget and no more.
    expect(CUSTOM_FULL).toBe(4);
    expect(CUSTOM_MOST).toBe(6);
    expect(CUSTOM_FULL * RULES.physiqueMain.value).toBeCloseTo(RULES.physiqueBudget.value, 10);
    expect(CUSTOM_MOST * RULES.physiqueModest.value).toBeCloseTo(RULES.physiqueBudget.value, 10);
    expect((CUSTOM_FULL + 1) * RULES.physiqueMain.value).toBeGreaterThan(
      RULES.physiqueBudget.value,
    );
    expect(customShare(CUSTOM_FULL)).toBe(RULES.physiqueMain.value);
    expect(customShare(CUSTOM_FULL + 1)).toBe(RULES.physiqueModest.value);
  });

  it('shares it among five or six, each taking less', () => {
    const picks: MuscleId[] = ['chest', 'side-delts', 'lats', 'biceps', 'triceps', 'quads'];
    const emphasis = physiqueEmphasis(custom(picks));
    for (const muscle of picks) expect(emphasis[muscle]).toBe(RULES.physiqueModest.value);
    expect(customShare(5)).toBe(RULES.physiqueModest.value);
    expect(customShare(6)).toBe(RULES.physiqueModest.value);
    expect(weeklyTargets(custom(picks)).lats).toBe(12);
    expect(weeklyTargets(custom(picks.slice(0, 5))).lats).toBe(12);
  });

  it('takes six muscles at most, the first in the catalog’s order', () => {
    const picks: MuscleId[] = [
      'obliques',
      'abs',
      'calves',
      'glutes',
      'quads',
      'triceps',
      'biceps',
      'chest',
    ];
    expect(CUSTOM_MOST).toBe(6);
    expect(customPicks(picks)).toEqual(['chest', 'biceps', 'triceps', 'quads', 'glutes', 'calves']);
    const emphasis = physiqueEmphasis(custom(picks));
    expect(Object.keys(emphasis)).toHaveLength(6);
    expect(emphasis.abs).toBeUndefined();
    expect(emphasis.obliques).toBeUndefined();
    // The same list in another order reads the same.
    expect(customPicks([...picks].reverse())).toEqual(customPicks(picks));
  });

  it('never takes the lower back, and takes a muscle once', () => {
    expect(CUSTOM_MUSCLES).not.toContain('lower-back');
    expect(CUSTOM_MUSCLES).toHaveLength(MUSCLE_IDS.length - 1);
    expect(customPicks(['lower-back', 'lats', 'lats'])).toEqual(['lats']);
    const lowerBack = custom(['lower-back']);
    expect(goalWeights(lowerBack)).toEqual(goalWeights(base()));
  });

  it('with nothing picked plans as Balanced does', () => {
    expect(goalWeights(custom([]))).toEqual(goalWeights(base()));
    expect(goalWeights(base({ physique: physique('custom') }))).toEqual(goalWeights(base()));
  });

  it('makes the obliques a priority only when the lifter picks them', () => {
    for (const goal of ['balanced', 'v-taper', 'upper-body', 'lower-body'] as const) {
      const weights = goalWeights(base({ physique: physique(goal) }));
      expect(weights.obliques, goal).toBe(0.75);
    }
    const picked = custom(['obliques']);
    expect(goalWeights(picked).obliques).toBe(1.05);
    expect(weeklyTargets(picked).obliques).toBe(6);
    // Picked beside five others it takes the lesser share.
    const shared = custom(['obliques', 'abs', 'calves', 'lats', 'chest', 'quads']);
    expect(goalWeights(shared).obliques).toBe(0.95);
    expect(weeklyTargets(shared).obliques).toBe(6);
  });

  it('adds a small muscle’s share to the weight its discount leaves', () => {
    // The small-muscle rule stands (three quarters of at most 1.2), and the share goes on top: the
    // traps take three more weekly sets, as a large muscle does, not the five a full weight gave.
    expect(weeklyTargets(base()).traps).toBe(8);
    expect(goalWeights(custom(['traps'])).traps).toBe(1.05);
    expect(weeklyTargets(custom(['traps'])).traps).toBe(11);
    expect(weeklyTargets(custom(['traps', 'abs', 'calves', 'lats', 'chest'])).traps).toBe(10);
    expect(weeklyTargets(custom(['abs'])).abs).toBe(6);
    // Bigger arms gives the forearms 1.6 before the small-muscle rule, which keeps 0.9 of it.
    const arms = base({ goals: { primary: 'bigger-arms', secondary: 'none' } });
    const picked = { ...arms, physique: physique('custom', ['forearms']) };
    expect(goalWeights(arms).forearms).toBeCloseTo(0.9, 10);
    expect(goalWeights(picked).forearms).toBe(1.2);
    expect(weeklyTargets(arms).forearms).toBe(5);
    expect(weeklyTargets(picked).forearms).toBe(7);
  });
});

describe('the limits on the layer', () => {
  const everyPhysique: UserProfile['physique'][] = [
    physique('v-taper'),
    physique('upper-body'),
    physique('lower-body'),
    physique('custom', ['chest', 'upper-chest', 'biceps', 'triceps']),
    physique('custom', ['chest', 'upper-chest', 'lats', 'upper-back', 'quads', 'glutes']),
    physique('custom', [...CUSTOM_MUSCLES]),
  ];

  /** What a physique adds to each muscle's weekly sets over the goals alone, and in all. */
  const added = (goals: UserProfile['goals'], chosen: UserProfile['physique']) => {
    const without = weeklyTargets(base({ goals }));
    const withIt = weeklyTargets(base({ goals, physique: chosen }));
    const rise = MUSCLE_IDS.map((muscle) => withIt[muscle] - without[muscle]);
    return { most: Math.max(...rise), all: sum(rise) };
  };
  /** Every Custom emphasis of one to four muscles: each takes the most the layer gives. */
  function* picksOfUpToFour(): Generator<MuscleId[]> {
    const walk = function* (from: number, picked: MuscleId[]): Generator<MuscleId[]> {
      if (picked.length > 0) yield picked;
      if (picked.length === CUSTOM_FULL) return;
      for (let at = from; at < CUSTOM_MUSCLES.length; at += 1) {
        yield* walk(at + 1, [...picked, CUSTOM_MUSCLES[at]!]);
      }
    };
    yield* walk(0, []);
  }

  it('adds no more than three weekly sets to any one muscle, a small one too', () => {
    // The review: a small muscle named shed its discount first, and the traps went from 8 weekly
    // sets to 13, five more.
    for (const goals of GOAL_PAIRS) {
      const weights = goalWeights(base({ goals }));
      for (const muscle of CUSTOM_MUSCLES) {
        const { most } = added(goals, physique('custom', [muscle]));
        const label = `${goals.primary}/${goals.secondary} ${muscle}`;
        expect(most, label).toBeLessThanOrEqual(3);
        // At least a set, unless the goals already take the muscle to the cap.
        if (weights[muscle] + RULES.physiqueMain.value <= RULES.physiqueCap.value) {
          expect(most, label).toBeGreaterThanOrEqual(1);
        }
      }
      for (const chosen of everyPhysique) {
        expect(added(goals, chosen).most).toBeLessThanOrEqual(3);
      }
    }
    expect(added({ primary: 'build-muscle', secondary: 'none' }, physique('v-taper'))).toEqual({
      most: 3,
      all: 10,
    });
    expect(added({ primary: 'build-muscle', secondary: 'none' }, physique('upper-body')).all).toBe(
      12,
    );
  });

  it('adds no more than twelve weekly sets across a physique, whatever is picked', () => {
    // The review: fifteen with Bigger arms second (the chest 3, the upper chest 3, the traps 5 and
    // the forearms 4).
    let most = 0;
    for (const goals of GOAL_PAIRS) {
      for (const picks of picksOfUpToFour()) {
        most = Math.max(most, added(goals, physique('custom', picks)).all);
      }
      for (const chosen of everyPhysique) most = Math.max(most, added(goals, chosen).all);
    }
    expect(most).toBe(Math.round(RULES.physiqueBudget.value * 10));
  });

  it('adds the lesser share’s two sets where a second goal leaves a weight on the half set', () => {
    // The review: 1.15 and 0.2 is 1.3499999999999999 in floating point, 13.499999999999998 sets,
    // which rounds down to 13: two sets added came out as one.
    const size = { primary: 'build-muscle', secondary: 'overall-size' } as const;
    expect(goalWeights(base({ goals: size })).chest).toBe(1.15);
    expect(weeklyTargets(base({ goals: size })).chest).toBe(12);
    expect(goalWeights(base({ goals: size, physique: physique('upper-body') })).chest).toBe(1.35);
    for (const muscle of ['chest', 'lats', 'upper-back'] as const) {
      expect(added(size, physique('upper-body')).most).toBe(2);
      expect(
        weeklyTargets(base({ goals: size, physique: physique('upper-body') }))[muscle] -
          weeklyTargets(base({ goals: size }))[muscle],
        muscle,
      ).toBe(2);
    }
    const strength = { primary: 'build-muscle', secondary: 'strength' } as const;
    const six: MuscleId[] = ['chest', 'side-delts', 'lats', 'biceps', 'triceps', 'quads'];
    for (const muscle of ['chest', 'quads', 'side-delts'] as const) {
      expect(
        weeklyTargets(base({ goals: strength, physique: physique('custom', six) }))[muscle] -
          weeklyTargets(base({ goals: strength }))[muscle],
        muscle,
      ).toBe(2);
    }
  });

  it('asks no more in all than its budget, whatever is picked', () => {
    for (const goal of ['v-taper', 'upper-body', 'lower-body'] as const) {
      expect(sum(Object.values(PHYSIQUE_PRESETS[goal])), goal).toBeLessThanOrEqual(
        RULES.physiqueBudget.value + 1e-9,
      );
    }
    for (let count = 0; count <= CUSTOM_MUSCLES.length; count += 1) {
      const emphasis = physiqueEmphasis(
        base({ physique: physique('custom', CUSTOM_MUSCLES.slice(0, count)) }),
      );
      expect(sum(Object.values(emphasis)), `${count} picked`).toBeLessThanOrEqual(
        RULES.physiqueBudget.value + 1e-9,
      );
    }
  });

  it('takes no muscle past the cap, 18 weekly sets, whatever the goals already give it', () => {
    let reached = false;
    for (const goals of GOAL_PAIRS) {
      for (const chosen of everyPhysique) {
        const profile = base({ goals, physique: chosen });
        const weights = goalWeights(profile);
        const targets = weeklyTargets(profile);
        for (const muscle of MUSCLE_IDS) {
          expect(
            weights[muscle],
            `${goals.primary}/${goals.secondary} ${muscle}`,
          ).toBeLessThanOrEqual(RULES.physiqueCap.value + 1e-9);
          expect(targets[muscle]).toBeLessThanOrEqual(18);
          if (Math.abs(weights[muscle] - RULES.physiqueCap.value) < 1e-9) reached = true;
        }
      }
    }
    // The cap is met where the goals stack: Bigger chest with more overall size, and the upper body.
    expect(reached).toBe(true);
    const stacked = base({
      goals: { primary: 'bigger-chest', secondary: 'overall-size' },
      physique: physique('upper-body'),
    });
    expect(goalWeights(stacked).chest).toBeCloseTo(1.8, 10);
    expect(weeklyTargets(stacked).chest).toBe(18);
  });

  it('never weights a muscle below what the goals give it, and leaves the rest untouched', () => {
    for (const goals of GOAL_PAIRS) {
      const without = goalWeights(base({ goals }));
      for (const chosen of everyPhysique) {
        const profile = base({ goals, physique: chosen });
        const weights = goalWeights(profile);
        const emphasis = physiqueEmphasis(profile);
        for (const muscle of MUSCLE_IDS) {
          if ((emphasis[muscle] ?? 0) > 0) {
            expect(weights[muscle]).toBeGreaterThan(without[muscle]);
          } else {
            expect(weights[muscle]).toBe(without[muscle]);
          }
        }
      }
    }
  });

  it('adds a share only up to the cap, and nothing where a weight is already past it', () => {
    const weights = Object.fromEntries(MUSCLE_IDS.map((muscle) => [muscle, 1])) as Record<
      MuscleId,
      number
    >;
    expect(withPhysique({ ...weights, lats: 1.7 }, { lats: 0.3 }).lats).toBe(
      RULES.physiqueCap.value,
    );
    expect(withPhysique({ ...weights, lats: 1.9 }, { lats: 0.3 }).lats).toBe(1.9);
    expect(withPhysique(weights, { lats: 0.3 }).chest).toBe(1);
    expect(withPhysique(weights, {})).toEqual(weights);
  });
});

describe('the goals still matter under a physique', () => {
  it('keeps what the primary and the secondary goal give, the physique on top', () => {
    const goals = { primary: 'bigger-arms', secondary: 'bigger-chest' } as const;
    const without = goalWeights(base({ goals }));
    const taper = goalWeights(base({ goals, physique: physique('v-taper') }));
    // Bigger arms: 1.6 from the goal, 0.1 from the physique.
    expect(without.biceps).toBeCloseTo(1.6, 10);
    expect(taper.biceps).toBeCloseTo(1.7, 10);
    // Bigger chest as the secondary goal: 1.3 on the chest, untouched; 1.3 and 0.2 on the upper chest.
    expect(taper.chest).toBeCloseTo(1.3, 10);
    expect(taper['upper-chest']).toBeCloseTo(1.5, 10);
    // The goal's own muscles still lead the muscles the physique alone lifts.
    expect(taper.biceps).toBeGreaterThan(taper.lats);
    expect(taper.lats).toBeCloseTo(1.3, 10);
  });

  it('moves the weights when the goals change, with the same physique', () => {
    const strength = goalWeights(
      base({ goals: { primary: 'strength', secondary: 'none' }, physique: physique('v-taper') }),
    );
    const size = goalWeights(
      base({
        goals: { primary: 'overall-size', secondary: 'none' },
        physique: physique('v-taper'),
      }),
    );
    // Strength gives the lats 0.3; so does More overall size; the hamstrings only the second.
    expect(strength.lats).toBeCloseTo(1.6, 10);
    expect(strength.hamstrings).toBe(1);
    expect(size.hamstrings).toBeCloseTo(1.3, 10);
    expect(strength.quads).toBeCloseTo(1.3, 10);
  });
});

describe('the week’s ranking', () => {
  const priorities = (profile: UserProfile) =>
    computeMusclePriorities(profile, computeWeeklyVolume([], NOW), computeExposure([], NOW));
  const reasonOf = (profile: UserProfile, muscle: MuscleId) =>
    priorities(profile).find((priority) => priority.muscle === muscle)!.reason;

  it('ranks the V-taper’s muscles first, and says the physique is why', () => {
    const ranked = priorities(base({ physique: physique('v-taper') }));
    expect(ranked.slice(0, 5).map((priority) => priority.muscle)).toEqual([
      'lats',
      'side-delts',
      'upper-chest',
      'biceps',
      'triceps',
    ]);
    expect(reasonOf(base({ physique: physique('v-taper') }), 'lats')).toContain(
      'physique priority',
    );
    expect(reasonOf(base({ physique: physique('v-taper') }), 'chest')).not.toContain('priority');
    expect(reasonOf(base(), 'lats')).not.toContain('priority');
  });

  it('says the goal is why where the goals alone make the muscle a priority', () => {
    const arms = base({
      goals: { primary: 'bigger-arms', secondary: 'none' },
      physique: physique('v-taper'),
    });
    expect(reasonOf(arms, 'biceps')).toContain('goal priority');
    expect(reasonOf(arms, 'biceps')).not.toContain('physique priority');
    expect(reasonOf(arms, 'side-delts')).toContain('physique priority');
  });

  it('carries the physique’s weekly target with each muscle', () => {
    const ranked = priorities(base({ physique: physique('v-taper') }));
    expect(ranked.find((priority) => priority.muscle === 'lats')!.weeklyTarget).toBe(13);
    expect(ranked.find((priority) => priority.muscle === 'quads')!.weeklyTarget).toBe(10);
  });

  /** The lateral raise works the side delts alone: `sets` of it, this many days before now. */
  const raised = (sets: number, daysAgo: number) => [
    session(new Date(Date.parse(NOW) - daysAgo * 86_400_000).toISOString(), [
      ['lateral-raise', sets],
    ]),
  ];
  const read = (profile: UserProfile, history: ReturnType<typeof raised>, muscle: MuscleId) =>
    computeMusclePriorities(
      profile,
      computeWeeklyVolume(history, NOW),
      computeExposure(history, NOW),
    ).find((priority) => priority.muscle === muscle)!;
  const taper = base({ physique: physique('v-taper') });
  const unshared = (profile: UserProfile, history: ReturnType<typeof raised>, muscle: MuscleId) =>
    unsharedPriorities(
      profile,
      computeWeeklyVolume(history, NOW),
      computeExposure(history, NOW),
    ).find((priority) => priority.muscle === muscle)!;

  it('ranks a physique muscle up while its week is short and it has had its days', () => {
    // Six of the thirteen sets, three days ago: the share, and the deficit read on the thirteen.
    const short = raised(6, 3);
    expect(read(base(), short, 'side-delts').weight).toBe(1.4);
    expect(read(taper, short, 'side-delts').weight).toBe(1.84);
    // One set short of its week, it still asks.
    expect(read(base(), raised(12, 3), 'side-delts').weight).toBe(1);
    expect(read(taper, raised(12, 3), 'side-delts').weight).toBe(1.38);
    // A muscle the physique does not name ranks the same either way.
    expect(read(taper, short, 'quads').weight).toBe(read(base(), short, 'quads').weight);
  });

  it('ranks it as the goals alone do once its week is in', () => {
    // The review: left to rank every day, Bigger lower body trained 30 sets of quads a week.
    for (const sets of [13, 14, 20]) {
      const whole = raised(sets, 3);
      expect(read(taper, whole, 'side-delts').weight, `${sets} sets`).toBe(
        read(base(), whole, 'side-delts').weight,
      );
    }
  });

  it('ranks it as the goals alone do while it is inside the days the rank reads as recovering', () => {
    // The review: the lower session came back 48 hours on, the legs inside their windows.
    for (const daysAgo of [0.5, 1, 2]) {
      const since = raised(6, daysAgo);
      expect(read(taper, since, 'side-delts').weight, `${daysAgo} days`).toBe(
        read(base(), since, 'side-delts').weight,
      );
    }
    // From the third day on the calendar it asks again.
    expect(read(taper, raised(6, 3), 'side-delts').weight).toBeGreaterThan(
      read(base(), raised(6, 3), 'side-delts').weight,
    );
  });

  it('reads a muscle without its share for a session the physique does not bring forward', () => {
    // Ranked as the goals rank it, its week still read against the physique's thirteen sets.
    const short = raised(6, 3);
    expect(unshared(taper, short, 'side-delts').weight).toBe(1.54);
    expect(read(taper, short, 'side-delts').weight).toBe(1.84);
    expect(read(base(), short, 'side-delts').weight).toBe(1.4);
    // Inside its days, or with its week in, as the goals alone read it, as the shared reading is.
    for (const history of [raised(6, 1), raised(13, 3)]) {
      expect(unshared(taper, history, 'side-delts').weight).toBe(
        read(base(), history, 'side-delts').weight,
      );
    }
    // A muscle the physique does not name, and every muscle with no physique: one reading.
    expect(unshared(taper, short, 'quads')).toEqual(read(taper, short, 'quads'));
    const none = (profile: UserProfile) =>
      unsharedPriorities(profile, computeWeeklyVolume(short, NOW), computeExposure(short, NOW));
    expect(none(base())).toEqual(
      computeMusclePriorities(base(), computeWeeklyVolume(short, NOW), computeExposure(short, NOW)),
    );
    expect(unshared(taper, short, 'side-delts').weeklyTarget).toBe(13);
  });

  it('keeps the week’s target and the reason on a muscle it does not rank up today', () => {
    const since = read(taper, raised(6, 1), 'side-delts');
    expect(since.weeklyTarget).toBe(13);
    expect(since.reason).toContain('physique priority');
    expect(read(base(), raised(6, 1), 'side-delts').weeklyTarget).toBe(10);
  });
});

describe('the stored profile', () => {
  const stored = (extra: Record<string, unknown>) => ({ ...base(), ...extra });

  it('reads a profile from before the Physique Goal, as Balanced', () => {
    const profile = parseProfile(base());
    expect(profile.physique).toBeUndefined();
    expect(physiqueGoalOf(profile)).toBe('balanced');
  });

  it('keeps a physique and its picked muscles', () => {
    const profile = parseProfile(
      stored({ physique: { goal: 'custom', emphasis: ['lats', 'calves'] } }),
    );
    expect(profile.physique).toEqual({ goal: 'custom', emphasis: ['lats', 'calves'] });
    expect(parseProfile(stored({ physique: { goal: 'v-taper' } })).physique).toEqual({
      goal: 'v-taper',
    });
  });

  it('drops a physique it cannot read, never the profile', () => {
    for (const value of [{ goal: 'x-frame' }, { goal: 7 }, 'v-taper', 12, null, {}]) {
      const profile = UserProfileSchema.safeParse(stored({ physique: value }));
      expect(profile.success, JSON.stringify(value)).toBe(true);
      if (profile.success) {
        expect(profile.data.physique).toBeUndefined();
        expect(profile.data.goals.primary).toBe('build-muscle');
        expect(physiqueGoalOf(profile.data)).toBe('balanced');
      }
    }
  });

  it('drops a list of muscles it cannot read alone, and keeps the physique', () => {
    for (const emphasis of [['lats', 'wings'], 'lats', [1, 2], Array(40).fill('lats')]) {
      const profile = parseProfile(stored({ physique: { goal: 'v-taper', emphasis } }));
      expect(profile.physique?.goal).toBe('v-taper');
      expect(profile.physique?.emphasis).toBeUndefined();
    }
    // Custom with its list dropped has nothing picked: Balanced's plan.
    const custom = parseProfile(stored({ physique: { goal: 'custom', emphasis: ['wings'] } }));
    expect(goalWeights(custom)).toEqual(goalWeights(base()));
  });

  it('keeps what a newer copy wrote beside it', () => {
    const profile = parseProfile(
      stored({ physique: { goal: 'v-taper', strength: 'firm' }, somethingNewer: 3 }),
    ) as UserProfile & { somethingNewer?: number };
    expect(profile.physique).toEqual({ goal: 'v-taper', strength: 'firm' });
    expect(profile.somethingNewer).toBe(3);
  });

  it('shares the engine’s lists: every physique and every muscle parses', () => {
    for (const goal of PHYSIQUE_GOALS) {
      expect(
        parseProfile(stored({ physique: { goal, emphasis: [...MUSCLE_IDS] } })).physique,
      ).toEqual({ goal, emphasis: [...MUSCLE_IDS] });
    }
    expect(Object.keys(PHYSIQUE_PRESETS).sort()).toEqual(
      PHYSIQUE_GOALS.filter((goal) => goal !== 'custom').sort(),
    );
  });
});
