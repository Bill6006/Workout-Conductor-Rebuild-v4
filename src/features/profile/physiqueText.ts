import { muscleName, type MuscleId } from '../../catalog/muscles/muscles';
import {
  TYPICAL_DURATIONS,
  type PhysiqueGoal,
  type UserProfile,
} from '../../core/validation/profile';
import { CUSTOM_MUSCLES, physiqueGoalOf, physiqueMuscles } from '../../engine/volume/physique';
import type { UsualWeek } from '../../engine/planning/attendance';
import type { WeeklySets } from '../../engine/planning/weeksAhead';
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

/** One muscle as the setting shows it: what the plan gives it a week, and what it works toward. */
export interface PhysiqueRow {
  muscle: MuscleId;
  name: string;
  /** The plan's weekly sets for the goals alone, to the nearest set; null until worked out. */
  without: number | null;
  /** The same with the physique. */
  plan: number | null;
  target: number;
}

/**
 * Each muscle the physique names with what the lifter's own plan gives it (`usePlannedSets`), beside
 * the weekly target, read from the rule the plan reads.
 */
export function physiqueRows(
  profile: UserProfile,
  planned: { withIt: WeeklySets | null; without: WeeklySets | null },
): PhysiqueRow[] {
  const sets = (from: WeeklySets | null, muscle: MuscleId) =>
    from ? Math.round(from[muscle]) : null;
  const targets = weeklyTargets(profile);
  return physiqueMuscles(profile).map((muscle) => ({
    muscle,
    name: muscleName(muscle),
    without: sets(planned.without, muscle),
    plan: sets(planned.withIt, muscle),
    target: targets[muscle],
  }));
}

/** What the numbers of the plan are read from, once they are there: every session, or those made. */
export function physiquePlanRead(usual: UsualWeek | null): string {
  const read =
    usual && usual.made < usual.of
      ? `at the sessions you usually make, about ${usual.made} of ${usual.of} a week`
      : 'if you train every planned session';
  return `Your plan is the average of the next three weeks ${read}. A lift counts half for a muscle that only assists.`;
}

/** Said after it where a deload week is one of the three. */
export const PHYSIQUE_PLAN_DELOAD =
  'Your deload week is one of them, so the numbers are a little lower than usual.';

/** Why a muscle of the physique's own may have fewer sets with it: the arms often do, past theirs. */
export const PHYSIQUE_PLAN_GIVES =
  'Muscles already past their target give their spare sets to the ones still short.';

/** Why a plan gives a muscle less than its target. */
export const PHYSIQUE_PLAN_SHORT =
  'Where it is short of the target, your time, your recovery and your other muscles’ own weeks leave no room for more yet.';

/** Why a plan gives the physique's muscles no more than the goals alone do. */
export const PHYSIQUE_PLAN_SAME =
  'Your plan has no spare sets to give these muscles right now: every other muscle needs its own.';

/**
 * What would make room for more, said after either: more sessions up to six a week, and longer ones up
 * to the longest there is. At six a week the targets are about met from 45 minutes on
 * (docs/research/physique-delivery.md), so there it is said of shorter sessions alone.
 */
export function physiqueRoomLine({
  weeklyFrequency,
  typicalDurationMinutes,
}: Pick<UserProfile['schedule'], 'weeklyFrequency' | 'typicalDurationMinutes'>): string | null {
  const sessions = weeklyFrequency < 6;
  const longer = typicalDurationMinutes < (sessions ? Math.max(...TYPICAL_DURATIONS) : 45);
  if (!sessions && !longer) return null;
  const what = !longer ? 'More' : sessions ? 'More or longer' : 'Longer';
  return `${what} sessions make room for more.`;
}

/** Which of them a plan calls for, as its rows read; null where it calls for none. */
export function physiquePlanLine(
  rows: readonly PhysiqueRow[],
  schedule: UserProfile['schedule'],
): string | null {
  if (!rows.every((row) => row.plan !== null && row.without !== null)) return null;
  const plan = (row: PhysiqueRow) => row.plan ?? 0;
  const without = (row: PhysiqueRow) => row.without ?? 0;
  const gives = rows.some((row) => plan(row) < without(row)) ? PHYSIQUE_PLAN_GIVES : null;
  const short = rows.some((row) => plan(row) < row.target);
  const more = rows.some((row) => plan(row) > without(row));
  const why = short ? (more ? PHYSIQUE_PLAN_SHORT : PHYSIQUE_PLAN_SAME) : null;
  const lines = [gives, why, short ? physiqueRoomLine(schedule) : null].filter(Boolean);
  return lines.length > 0 ? lines.join(' ') : null;
}

/** Said while the plan's numbers are worked out, and where they cannot be. */
export const PHYSIQUE_PLAN_WORKING = 'Working out what your own plan gives each muscle…';
export const PHYSIQUE_PLAN_NONE = 'What your own plan gives could not be worked out just now.';

/** What the setting changes: where spare sets go, and nothing the lifter's goals decide. */
export const PHYSIQUE_CHANGES =
  'It moves spare sets to the muscles it names that are short of their target. Your goals still choose each day’s session, and the main lifts and the length stay.';

/** What it never changes: every other muscle keeps its week, and the app's own rules stay in charge. */
export const PHYSIQUE_KEEPS =
  'It takes sets only from muscles that keep their own weekly target without them, and none from your legs or your core. Muscles your goals name keep the higher target your goals set. It never overrides how you recover or progress. Recovery windows, your check-in, and pain and joint limits still decide whether a muscle trains today, and every lift moves up by the same rules as before.';

/** What the research says and what stays judgement, folded away until asked for. */
export const PHYSIQUE_RESEARCH: readonly string[] = [
  'In the studies read, people rating pictures of men preferred a broad chest and shoulders over a narrower waist (Swami and Tovée, 2005; Dixson et al., 2003; Pazhoohi et al., 2023). The preference varies between cultures, no study gives a ratio to train toward, and frame and body fat shape the waist more than any lift.',
  'More weekly sets grow a muscle more, each added set a little less (Pelland et al., 2026). How many more a chosen muscle should get is not settled: a fifth more than a lifter was used to grew more in one trial (Scarpelli et al., 2022), and larger rises did not in two (Barsuhn et al., 2025; Moreno et al., 2025). So the emphasis is small: it asks three more sets a week at most, and never past 18.',
  'Sets move only from a muscle that has plenty. Each extra weekly set adds less than the one before it (Pelland et al., 2026), and in one review more than 20 a week did no better than 12 to 20 for the quads and the biceps, though it did for the triceps (Baz-Valle et al., 2022). So a muscle gives sets only while it keeps its own weekly target, and it keeps a lift of its own.',
  'The V-taper leaves the abs and obliques at their usual sets: muscle added at the sides of the waist would only widen it. That is judgement from anatomy, not a trial. Custom emphasis lets you pick them.',
];
