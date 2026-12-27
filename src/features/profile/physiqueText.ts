import { muscleName, type MuscleId } from '../../catalog/muscles/muscles';
import {
  TYPICAL_DURATIONS,
  type PhysiqueGoal,
  type UserProfile,
} from '../../core/validation/profile';
import { localDayKey } from '../../core/time/localDate';
import type { PlannedSession } from '../../engine/planning/weeklyPlan';
import {
  CUSTOM_MUSCLES,
  physiqueEmphasis,
  physiqueGoalOf,
  physiqueMuscles,
} from '../../engine/volume/physique';
import type { UsualTraining, WeeklySets } from '../../engine/planning/weeksAhead';
import { weeklyTargets } from '../../engine/volume/weeklyVolume';
import { changeLine, listed, physiqueChange } from '../../engine/workout/physiqueDay';
import type { LabelledOption } from './labels';
import type { PhysiqueWeek } from './usePhysiqueAhead';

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

/** The most muscles a line names before it counts the rest: the Settings row is two lines at most. */
const SUMMARY_NAMES = 3;

/** The physique's muscles, the first few by name and the rest counted, to fit a phone's width. */
function musclesNamed(profile: Pick<UserProfile, 'physique'>, most = SUMMARY_NAMES): string {
  const names = physiqueMuscles(profile).map((muscle) => muscleName(muscle).toLowerCase());
  if (names.length <= most) return listed(names);
  return `${names.slice(0, most).join(', ')} and ${names.length - most} more`;
}

/** The Settings row's line: the physique chosen, and for Custom the muscles picked. */
export function physiqueSummary(profile: Pick<UserProfile, 'physique'>): string {
  const goal = physiqueGoalOf(profile);
  if (goal !== 'custom') {
    return PHYSIQUE_OPTIONS.find((option) => option.value === goal)?.label ?? goal;
  }
  return `Custom: ${musclesNamed(profile) || 'no muscles picked yet'}`;
}

/** The physique by the name the screens call it. */
const PHYSIQUE_NAMES: Readonly<Record<PhysiqueGoal, string>> = {
  balanced: 'Balanced',
  'v-taper': 'V-taper',
  'upper-body': 'Bigger upper body',
  'lower-body': 'Bigger lower body',
  custom: 'Custom',
};
export const physiqueName = (profile: Pick<UserProfile, 'physique'>): string =>
  PHYSIQUE_NAMES[physiqueGoalOf(profile)];

/** What the physique is for, in one row of a phone: "V-taper: side delts, lats and 3 more". */
export const physiqueAim = (profile: Pick<UserProfile, 'physique'>): string =>
  `${physiqueName(profile)}: ${musclesNamed(profile, 2)}`;

/** The day a session of the week ahead falls on: "Mon". */
const dayOf = (at: string): string =>
  new Date(at).toLocaleDateString('en-US', { weekday: 'short' });

/**
 * What the physique is expected to change next, or why nothing in the week ahead. Null where the week
 * could not be worked out.
 */
export function physiqueNextLine({
  ahead,
  done,
}: Pick<PhysiqueWeek, 'ahead' | 'done'>): string | null {
  if (!done) return 'Working out the week ahead…';
  if (!ahead) return null;
  const [next] = ahead.sessions;
  if (!next) {
    const none = 'No change likely in the next 7 days';
    return ahead.still ? `${none}: ${ahead.still}` : `${none}.`;
  }
  return `Likely ${dayOf(next.at)}${next.title ? `, ${next.title}` : ''}: ${next.change}.`;
}

/**
 * What the physique changes of each session Plan lists, by its day: "V-taper: +2 sets for lats" today,
 * as its workout has it, and "V-taper, likely: +2 sets for lats" on one to come. None for a session it
 * leaves alone, nor for one Plan lists as another than the app expects to build that day.
 */
export function physiqueByDay(
  profile: Pick<UserProfile, 'physique'>,
  week: readonly Pick<PlannedSession, 'date' | 'templateId' | 'today'>[],
  { today, ahead }: PhysiqueWeek,
): ReadonlyMap<string, string> {
  const name = physiqueName(profile);
  const change = today ? physiqueChange(today, physiqueEmphasis(profile)) : null;
  return new Map(
    week.flatMap((session): [string, string][] => {
      if (session.today) {
        const its = change !== null && today?.templateId === session.templateId;
        return its ? [[session.date, `${name}: ${changeLine(change)}`]] : [];
      }
      const its = ahead?.sessions.find(({ at }) => localDayKey(at) === localDayKey(session.date));
      return its?.title ? [[session.date, `${name}, likely: ${its.change}`]] : [];
    }),
  );
}

/**
 * Plan's words on the physique, under the muscles the week puts first: its targets are what it asks of
 * the week, and the sessions marked are what it changes.
 */
export function physiqueTargetsLine(
  profile: Pick<UserProfile, 'physique'>,
  marked: boolean,
): string {
  const raises = `${physiqueName(profile)} raises the weekly targets of ${musclesNamed(profile)}.`;
  return marked ? `${raises} What it changes is under each session above.` : raises;
}

/** One muscle as the setting shows it: what the plan gives it a week, and what it works toward. */
export interface PhysiqueRow {
  muscle: MuscleId;
  name: string;
  /** The plan's weekly sets for the goals alone, to the half set; null until worked out. */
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
  // To the whole set, one the goal gives a muscle two of every three weeks read as none.
  const sets = (from: WeeklySets | null, muscle: MuscleId) =>
    from ? Math.round(from[muscle] * 2) / 2 : null;
  const targets = weeklyTargets(profile);
  return physiqueMuscles(profile).map((muscle) => ({
    muscle,
    name: muscleName(muscle),
    without: sets(planned.without, muscle),
    plan: sets(planned.withIt, muscle),
    target: targets[muscle],
  }));
}

/** The days the numbers are read on, those of one length together: "Mon at 60 min, Wed and Fri at 45 min". */
function lengthsLine(days: UsualTraining['days']): string {
  const name = (day: string) => `${day.charAt(0).toUpperCase()}${day.slice(1)}`;
  const lengths = [...new Set(days.map(({ minutes }) => minutes))];
  if (lengths.length === 1 && lengths[0] !== null) return `${lengths[0]} min each`;
  return lengths
    .map((minutes) => {
      const its = listed(days.filter((day) => day.minutes === minutes).map(({ day }) => name(day)));
      return minutes === null ? `${its} an extra workout` : `${its} at ${minutes} min`;
    })
    .join(', ');
}

/**
 * What the numbers of the plan are read from, once they are there: every session at its full length, or
 * the sessions the lifter usually trains, at the lengths they usually train them.
 */
export function physiquePlanRead(
  usual: UsualTraining | null,
  { typicalDurationMinutes }: Pick<UserProfile['schedule'], 'typicalDurationMinutes'>,
): string {
  const whole =
    !usual ||
    (usual.made === usual.of &&
      usual.days.every(({ minutes }) => minutes === typicalDurationMinutes));
  const sessions = !usual
    ? ''
    : usual.made < usual.of
      ? `about ${usual.made} of ${usual.of} sessions a week`
      : usual.made > usual.of
        ? `about ${usual.made} sessions a week, ${usual.of} of them planned`
        : `all ${usual.of} sessions a week`;
  const read = whole
    ? 'if you train every planned session at its full length'
    : `as you usually train: ${sessions}, ${lengthsLine(usual.days)}`;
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
 * What would make room for more, said after either, from the sessions a week and the lengths the numbers
 * are read at: more sessions up to six a week, and longer ones up to the longest there is. At six a week
 * the targets are about met from 45 minutes on (docs/research/physique-delivery.md), so there it is said
 * of shorter sessions alone.
 */
export function physiqueRoomLine({ made, days }: UsualTraining): string | null {
  const sessions = made < 6;
  const most = sessions ? Math.max(...TYPICAL_DURATIONS) : 45;
  const longer = days.some(({ minutes }) => minutes !== null && minutes < most);
  if (!sessions && !longer) return null;
  const what = !longer ? 'More' : sessions ? 'More or longer' : 'Longer';
  return `${what} sessions make room for more.`;
}

/** Which of them a plan calls for, as its rows read; null where it calls for none. */
export function physiquePlanLine(
  rows: readonly PhysiqueRow[],
  usual: UsualTraining | null,
): string | null {
  if (!rows.every((row) => row.plan !== null && row.without !== null)) return null;
  const plan = (row: PhysiqueRow) => row.plan ?? 0;
  const without = (row: PhysiqueRow) => row.without ?? 0;
  const gives = rows.some((row) => plan(row) < without(row) && without(row) > row.target)
    ? PHYSIQUE_PLAN_GIVES
    : null;
  const short = rows.some((row) => plan(row) < row.target);
  const more = rows.some((row) => plan(row) > without(row));
  const why = short ? (more ? PHYSIQUE_PLAN_SHORT : PHYSIQUE_PLAN_SAME) : null;
  const lines = [gives, why, short && usual ? physiqueRoomLine(usual) : null].filter(Boolean);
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
