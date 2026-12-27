import { MUSCLE_IDS, type MuscleId } from '../../catalog/muscles/muscles';
import type { PhysiqueGoal, UserProfile } from '../../core/validation/profile';
import { RULES } from '../rules/ruleTable';

/**
 * The Physique Goal (docs/research/physique-goal.md): what proportions the lifter is building
 * toward, as an emphasis per muscle laid over the goals' weights at the one place every engine reads
 * them (`goalWeights`). It is a signal, not an engine: the plan, the time fit, the week's need, the
 * catch-up, the split's order and the coach read the weights they always read, so recovery,
 * readiness, pain, safety and progression decide exactly as before.
 *
 * What the evidence gives is the direction: people prefer a broad chest and shoulders over a
 * narrower waist (Swami and Tovée 2005, PMID 18089203; Dixson et al. 2003, PMID 12597270; Pazhoohi
 * et al. 2023, PMID 36074312), and more weekly sets grow a muscle more, with less from each added
 * set (Pelland et al. 2026, PMID 41343037). No study gives a ratio to train toward, nor how many
 * more sets a chosen muscle should get: every size here is product judgement, kept small, and each
 * is in the rules table with its basis.
 */

/** A muscle's emphasis, as a share of its base weekly sets added to its weight; absent means none. */
export type PhysiqueEmphasis = Readonly<Partial<Record<MuscleId, number>>>;

const MAIN = RULES.physiqueMain.value;
const MODEST = RULES.physiqueModest.value;
const LIGHT = RULES.physiqueLight.value;

/**
 * Each physique's muscles (product judgement on anatomy; the report says which part is which).
 *
 * - **V-taper / athletic:** the lats, which give the back its width under the arms, and the side
 *   delts, the outermost muscle of the shoulder, take the most; the upper chest a lesser share; the
 *   arms the least. The abs and obliques are left as the goals weight them: the waist is frame and
 *   body fat, which no lift narrows, and muscle added at its sides would only widen it.
 * - **Bigger upper body:** the chest, the back, the shoulders and the arms, with the rear delts so
 *   the shoulder is not built from the front alone. The front delts take none: pressing already
 *   gives them more than their week asks.
 * - **Bigger lower body:** the quads, hamstrings and glutes, and the calves a lesser share.
 */
export const PHYSIQUE_PRESETS: Readonly<Record<Exclude<PhysiqueGoal, 'custom'>, PhysiqueEmphasis>> =
  {
    balanced: {},
    'v-taper': {
      lats: MAIN,
      'side-delts': MAIN,
      'upper-chest': MODEST,
      biceps: LIGHT,
      triceps: LIGHT,
    },
    'upper-body': {
      chest: MODEST,
      'upper-chest': LIGHT,
      'side-delts': MODEST,
      'rear-delts': LIGHT,
      lats: MODEST,
      'upper-back': MODEST,
      biceps: LIGHT,
      triceps: LIGHT,
    },
    'lower-body': {
      quads: MAIN,
      hamstrings: MAIN,
      glutes: MAIN,
      calves: MODEST,
    },
  };

/**
 * The muscles Custom emphasis offers: every one but the lower back. Its only direct lift is the
 * deadlift, a heavy lift that loads the spine, and a higher weekly target would only ask for more
 * of it; its sets stay as the goals and the recovery rules set them (judgement, for safety).
 */
export const CUSTOM_MUSCLES: readonly MuscleId[] = MUSCLE_IDS.filter(
  (muscle) => muscle !== 'lower-back',
);

/** How many muscles the budget covers when each takes this share whole. */
const budgetCovers = (share: number) => Math.floor(RULES.physiqueBudget.value / share + 1e-9);

/** Up to this many picked muscles each take the most: together, the whole budget. */
export const CUSTOM_FULL = budgetCovers(MAIN);

/** The most muscles Custom emphasis takes, each at the lesser share: again the whole budget. */
export const CUSTOM_MOST = budgetCovers(MODEST);

/**
 * The muscles a stored Custom choice comes to: each once, in the catalog's order, never one Custom
 * does not offer, and no more than it takes (the first of them, so a longer list written elsewhere
 * reads the same on every copy).
 */
export function customPicks(emphasis: readonly MuscleId[] | undefined): MuscleId[] {
  const picked = new Set(emphasis ?? []);
  return CUSTOM_MUSCLES.filter((muscle) => picked.has(muscle)).slice(0, CUSTOM_MOST);
}

/** What each of this many picked muscles takes: the most while they fit the budget, less beyond. */
export function customShare(count: number): number {
  return count <= CUSTOM_FULL ? MAIN : MODEST;
}

/** The profile as the lifter's goals alone have it, with no physique on top. */
export const withoutPhysique = (profile: UserProfile): UserProfile => ({
  ...profile,
  physique: undefined,
});

/** The physique the profile holds: Balanced where it holds none. */
export function physiqueGoalOf(profile: Pick<UserProfile, 'physique'>): PhysiqueGoal {
  return profile.physique?.goal ?? 'balanced';
}

/**
 * The emphasis the profile's Physique Goal comes to, muscle by muscle: none for Balanced and for a
 * profile with no Physique Goal, so both plan exactly as the goals alone do.
 */
export function physiqueEmphasis(profile: Pick<UserProfile, 'physique'>): PhysiqueEmphasis {
  const goal = physiqueGoalOf(profile);
  if (goal !== 'custom') return PHYSIQUE_PRESETS[goal];
  const picks = customPicks(profile.physique?.emphasis);
  const share = customShare(picks.length);
  return Object.fromEntries(picks.map((muscle) => [muscle, share]));
}

/** An emphasis as text, to tell whether two choices ask the same: "lats 0.3, side-delts 0.3". */
export const emphasisKey = (emphasis: PhysiqueEmphasis): string =>
  MUSCLE_IDS.flatMap((muscle) => {
    const share = emphasis[muscle] ?? 0;
    return share > 0 ? [`${muscle} ${share}`] : [];
  }).join(', ');

/** The muscles the Physique Goal emphasises, the most emphasised first, then in the catalog's order. */
export function physiqueMuscles(profile: Pick<UserProfile, 'physique'>): MuscleId[] {
  const emphasis = physiqueEmphasis(profile);
  return MUSCLE_IDS.filter((muscle) => (emphasis[muscle] ?? 0) > 0).sort(
    (a, b) => (emphasis[b] ?? 0) - (emphasis[a] ?? 0),
  );
}

/**
 * A weight to the thousandth. The goals' weights are tenths and twentieths, and a float makes
 * 1.3499999999999999 of 1.15 and 0.2: ten times that rounds to 13 weekly sets where 1.35 gives 14,
 * so a share of two sets added one (the review).
 */
const toThousandth = (weight: number) => Math.round(weight * 1000) / 1000;

/**
 * The goals' weights with the physique's emphasis added: a muscle it names takes its share on top
 * of what the goals give it, never past the cap, and never less than the goals alone give. A muscle
 * it does not name is left exactly as it was.
 */
export function withPhysique(
  weights: Readonly<Record<MuscleId, number>>,
  emphasis: PhysiqueEmphasis,
): Record<MuscleId, number> {
  const next = { ...weights };
  for (const muscle of MUSCLE_IDS) {
    const share = emphasis[muscle] ?? 0;
    if (share <= 0) continue;
    next[muscle] = Math.max(
      weights[muscle],
      Math.min(toThousandth(weights[muscle] + share), RULES.physiqueCap.value),
    );
  }
  return next;
}
