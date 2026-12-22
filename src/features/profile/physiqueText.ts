import { muscleName, type MuscleId } from '../../catalog/muscles/muscles';
import type { PhysiqueGoal, UserProfile } from '../../core/validation/profile';
import { CUSTOM_MUSCLES, physiqueGoalOf, physiqueMuscles } from '../../engine/volume/physique';
import { weeklyTargets } from '../../engine/volume/weeklyVolume';
import type { LabelledOption } from './labels';

/**
 * The words of the Physique Goal setting (docs/research/physique-goal.md): its choices, what each
 * asks of the week in sets, what it never changes, and what the research does and does not say.
 */

export const PHYSIQUE_OPTIONS: readonly LabelledOption<PhysiqueGoal>[] = [
  {
    value: 'balanced',
    label: 'Balanced muscular',
    description: 'Every muscle as your goals weight it',
  },
  {
    value: 'v-taper',
    label: 'V-taper / athletic',
    description: 'Lats and side delts most, upper chest and arms a little',
  },
  {
    value: 'upper-body',
    label: 'Bigger upper body',
    description: 'Chest, back, shoulders and arms',
  },
  {
    value: 'lower-body',
    label: 'Bigger lower body',
    description: 'Quads, hamstrings, glutes and calves',
  },
  {
    value: 'custom',
    label: 'Custom emphasis',
    description: 'Up to six muscles you pick',
  },
];

/** The muscles Custom emphasis offers, by name. */
export const CUSTOM_MUSCLE_OPTIONS: readonly LabelledOption<MuscleId>[] = CUSTOM_MUSCLES.map(
  (muscle) => ({ value: muscle, label: muscleName(muscle) }),
);

/** "a", "a and b", "a, b and c". */
function listed(items: readonly string[]): string {
  return items.length <= 1
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** The most muscles the Settings row names before it counts the rest: its line is two lines at most. */
const SUMMARY_NAMES = 3;

/**
 * The Settings row's line: the physique chosen, and for Custom the muscles picked, the first three
 * by name and the rest counted, so the line fits the row at a phone's width.
 */
export function physiqueSummary(profile: Pick<UserProfile, 'physique'>): string {
  const goal = physiqueGoalOf(profile);
  const label = PHYSIQUE_OPTIONS.find((option) => option.value === goal)?.label ?? goal;
  if (goal !== 'custom') return label;
  const picked = physiqueMuscles(profile).map((muscle) => muscleName(muscle).toLowerCase());
  if (picked.length === 0) return 'Custom: no muscles picked yet';
  if (picked.length <= SUMMARY_NAMES) return `Custom: ${listed(picked)}`;
  const more = picked.length - SUMMARY_NAMES;
  return `Custom: ${picked.slice(0, SUMMARY_NAMES).join(', ')} and ${more} more`;
}

export interface PhysiqueTarget {
  muscle: MuscleId;
  name: string;
  /** The muscle's weekly sets asked with the physique on. */
  sets: number;
  /** The same on the goals alone. */
  without: number;
}

/**
 * What the physique asks of the week, muscle by muscle: each muscle it emphasises with its weekly
 * target, and the target the goals alone give, read from the rule the plan reads.
 */
export function physiqueTargets(profile: UserProfile): PhysiqueTarget[] {
  const withIt = weeklyTargets(profile);
  const withoutIt = weeklyTargets({ ...profile, physique: undefined });
  return physiqueMuscles(profile).map((muscle) => ({
    muscle,
    name: muscleName(muscle),
    sets: withIt[muscle],
    without: withoutIt[muscle],
  }));
}

/** One muscle's line: its weekly sets with the physique, and without. */
export function physiqueTargetLine(target: PhysiqueTarget): string {
  return target.sets > target.without
    ? `${target.name}: ${target.sets} sets a week, ${target.without} without it.`
    : `${target.name}: ${target.sets} sets a week, already the most a muscle is asked for.`;
}

/** What the setting changes and what it never changes: the app's own rules stay in charge. */
export const PHYSIQUE_CHANGES =
  "It moves where the week's sets go: which muscles are asked for more, which session a day brings while they are short, which lifts keep their sets when a session is short, and what a catch-up or a longer session is offered for.";

export const PHYSIQUE_KEEPS =
  'It never overrides how you recover or progress. Recovery windows, your check-in, and pain and joint limits still decide whether a muscle trains today, and every lift moves up by the same rules as before.';

/** What the research says and what stays judgement, folded away until asked for. */
export const PHYSIQUE_RESEARCH: readonly string[] = [
  'In the studies read, people rating pictures of men preferred a broad chest and shoulders over a narrower waist (Swami and Tovée, 2005; Dixson et al., 2003; Pazhoohi et al., 2023). The preference varies between cultures, no study gives a ratio to train toward, and frame and body fat shape the waist more than any lift.',
  'More weekly sets grow a muscle more, each added set a little less (Pelland et al., 2026). How many more a chosen muscle should get is not settled: a fifth more than a lifter was used to grew more in one trial (Scarpelli et al., 2022), and larger rises did not in two (Barsuhn et al., 2025; Moreno et al., 2025). So the emphasis is small: it asks three more sets a week at most, and never past 18.',
  'The V-taper leaves the abs and obliques at their usual sets: muscle added at the sides of the waist would only widen it. That is judgement from anatomy, not a trial. Custom emphasis lets you pick them.',
];
