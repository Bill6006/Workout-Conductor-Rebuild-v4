import { getExercise, requireExercise } from '../../catalog/exercises/catalog';
import { jointWord } from '../../catalog/exercises/joints';
import {
  isHold,
  JOINTS,
  type CatalogExercise,
  type Joint,
  type TrainingRole,
} from '../../catalog/exercises/exerciseSchema';
import type { UserProfile } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { PAIN_PATTERN_SOURCE, TOO_SOON_SOURCE, type CoachDeclines } from '../coach/coachConductor';
import { weightStep } from '../plateMath/plateMath';
import { PERSONAL_CURVE, curveReadings, liftCurve } from '../progression/personalCurve';
import { overrideBias, OVERRIDE_MAJORITY, OVERRIDE_WINDOW } from '../progression/overrides';
import { RESERVE_CHECK, reserveCheckStatus, reserveReadings } from '../progression/reserveCheck';
import {
  ATTENDANCE,
  attendedWeeks,
  sessionsAWeek,
  ownDays,
  ownDaysText,
  usualWeek,
} from '../planning/attendance';
import { dayName } from '../planning/scheduleFit';
import { swapIsPast, type LastingSwap } from '../planning/lastingSwaps';
import { resolveStyle } from '../planning/styleAdvice';
import { everTurnedAway, leftOutOften } from '../planning/turnedAway';
import { allOwnSettings, withoutOwnBefore, type OwnSettings } from '../progression/ownSettings';
import { ownRange } from '../progression/roles';
import { RULES } from '../rules/ruleTable';
import { painPatterns } from '../recovery/painPattern';
import { LEARNING, learnedRecovery } from '../recovery/recovery';
import { isMuscleId, muscleName } from '../../catalog/muscles/muscles';
import { PACE, TRAINING_TIME, paceReadings, personalPace } from '../duration/trainingTime';
import type { LearnedKind, LearnedResets } from './resets';

/**
 * What the app has learned about the lifter (Maintenance 27, the owner's item 47): one page with
 * each learned value, what it is read from and the research behind it, and a reset. A reset never
 * deletes a logged set; the learner reads only what is logged after it.
 */

/** The page's sections, each a learned value. */
export interface LearnedSection {
  key: LearnedKind | 'declines';
  title: string;
  /** Where it stands, in one line. */
  status: string;
  /** What it has learned, one line each (a lift, a joint, an offer). */
  items: string[];
  /** What it is read from, and the research. */
  evidence: string;
  /** When the lifter last reset it. */
  resetAt: string | null;
  /** The reset's label, or null where there is nothing to reset. */
  reset: string | null;
}

const DAY_MS = 86_400_000;

const isJoint = (value: string): value is Joint => (JOINTS as readonly string[]).includes(value);

const shortDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

/** The lifts in the log, newest first. */
function liftsIn(history: readonly WorkoutRecord[]): string[] {
  const seen = new Set<string>();
  const newestFirst = [...history].sort((a, b) =>
    (b.completedAt ?? b.startedAt).localeCompare(a.completedAt ?? a.startedAt),
  );
  for (const record of newestFirst) for (const entry of record.entries) seen.add(entry.exerciseId);
  return [...seen].filter((id) => getExercise(id) !== undefined);
}

/** The last check was taken under another style than the plan runs now. */
function styleChanged(input: LearnedInput): boolean {
  const last = reserveReadings(input.history).at(-1);
  return last?.style != null && last.style !== resolveStyle(input.profile);
}

function reserveSection(input: LearnedInput): LearnedSection {
  const resetAt = input.resets.reserve ?? null;
  const status = reserveCheckStatus({
    history: input.history,
    profile: input.profile,
    now: input.now,
    resetAt,
  });
  const { estimate } = status;
  const items: string[] = [];
  const checks = plural(estimate.readings, 'check');
  let line: string;
  if (estimate.usable) {
    const off = Math.abs(estimate.bias);
    const rounded = Math.round(off * 10) / 10;
    const way = estimate.bias >= 0 ? 'more' : 'fewer';
    line =
      estimate.correction === 0
        ? `You judge it about right: within half a rep, from ${checks}.`
        : `You have about ${rounded} ${rounded === 1 ? 'rep' : 'reps'} ${way} left than you judge, from ${checks}.`;
    // The rules read it only while the checks are on (the review of item 47).
    if (status.on && estimate.correction !== 0 && estimate.band) {
      items.push(
        `On machine and cable isolation sets of ${estimate.band[0]} to ${estimate.band[1]} reps in all, the reserve you log is read as ${Math.abs(estimate.correction)} ${estimate.correction > 0 ? 'more' : 'fewer'}.`,
      );
    }
  } else if (!status.on && estimate.readings > 0) {
    // Off, the checks learn nothing more: say what there is, and that it is not read (the re-check).
    line = `Reserve checks are off: nothing is read through your ${checks}.`;
  } else if (estimate.readings >= RESERVE_CHECK.USABLE_READINGS) {
    line = `Not settled: your ${checks} scatter by more than ${RESERVE_CHECK.MAX_SCATTER} reps, so nothing is read through them yet.`;
  } else if (estimate.readings > 0) {
    line = `Still learning: ${checks} of the ${RESERVE_CHECK.USABLE_READINGS} it needs.`;
  } else if (!status.on) {
    line = 'Nothing learned: reserve checks are off.';
  } else if (status.lastAt && resetAt && Date.parse(status.lastAt) < Date.parse(resetAt)) {
    line = `Nothing learned since you reset it on ${shortDay(resetAt)}.`;
  } else if (status.lastAt && styleChanged(input)) {
    line = 'Nothing learned since your style changed: the checks start again under this one.';
  } else if (status.lastAt) {
    line = 'Nothing learned yet: no recent check measured your judgement.';
  } else {
    line = 'Nothing learned yet: no reserve check taken.';
  }
  if (!status.on && estimate.usable)
    items.push('Reserve checks are off, so it is not used and nothing new is learned.');
  if (status.lastAt) items.push(`Last check: ${shortDay(status.lastAt)}.`);
  return {
    key: 'reserve',
    title: 'How well you judge reps in reserve',
    status: line,
    items,
    evidence:
      'From your reserve checks: the last set of a machine or cable isolation lift taken on past your usual stop, the reps you judged left against the reps you then did. Lifters judge about one rep low on average (Halperin et al. 2022); yours is drawn toward that until your checks agree. Settings, Programming, turns the checks on or off.',
    resetAt,
    reset: 'Start learning again',
  };
}

function curveSection(input: LearnedInput): LearnedSection {
  const resetAt = input.resets.curves ?? null;
  const items: string[] = [];
  let active = 0;
  for (const exerciseId of liftsIn(input.history)) {
    const readings = curveReadings(input.history, exerciseId, input.now, resetAt);
    if (readings.length === 0) continue;
    const curve = liftCurve(input.history, exerciseId, input.now, resetAt);
    const name = requireExercise(exerciseId).name;
    if (curve.active) {
      active += 1;
      const way =
        curve.k < PERSONAL_CURVE.POPULATION_K
          ? 'your reps fall off with weight faster than most people’s'
          : 'your reps hold up with weight better than most people’s';
      items.push(
        `${name}: ${way}, from ${plural(curve.readings, 'set')} to failure; it sets a return after a break and the first target of a new rep range.`,
      );
    } else {
      items.push(
        `${name}: not sure enough yet, from ${plural(readings.length, 'set')} to failure; more checks at two rep ranges far apart settle it.`,
      );
    }
  }
  return {
    key: 'curves',
    title: 'Each lift’s own reps-to-weight curve',
    status:
      items.length === 0
        ? 'Nothing learned yet: it reads your reserve checks’ sets to failure.'
        : active > 0
          ? `In use on ${plural(active, 'lift')}.`
          : 'Learning: not in use on any lift yet.',
    items,
    evidence: `From your reserve checks’ sets to failure on a lift, in the last ${PERSONAL_CURVE.WINDOW_DAYS / 7} weeks, at two rep ranges: the reps you got at each weight. It is drawn toward the curve most people follow (Epley) and used only once your checks pin it down; a simulation of 2,000 lifters set that line.`,
    resetAt,
    reset: 'Forget the curves',
  };
}

function habitSection(input: LearnedInput): LearnedSection {
  const resetAt = input.resets.habit ?? null;
  const items: string[] = [];
  for (const exerciseId of liftsIn(input.history)) {
    const exercise = requireExercise(exerciseId);
    const bias = overrideBias(
      input.history,
      exerciseId,
      weightStep(exercise, input.profile.units),
      resetAt,
    );
    if (bias.steps === 0) continue;
    items.push(
      bias.steps > 0
        ? `${exercise.name}: above the suggested weight in ${bias.above} of your last ${bias.compared} sessions, so its target steps up to meet you.`
        : `${exercise.name}: below the suggested weight in ${bias.below} of your last ${bias.compared} sessions, so its target steps down to meet you.`,
    );
  }
  return {
    key: 'habit',
    title: 'Lifting above or below the suggested weight',
    status:
      items.length === 0
        ? 'Nothing learned: you lift about what is suggested.'
        : `Learned on ${plural(items.length, 'lift')}.`,
    items,
    evidence: `From the first working set of each lift’s last ${OVERRIDE_WINDOW} sessions: in ${OVERRIDE_MAJORITY} of them half a step or more off the suggested weight, the target moves a step your way instead of asking again.`,
    resetAt,
    reset: 'Forget the habit',
  };
}

function painSection(input: LearnedInput): LearnedSection {
  const resetAt = input.resets.pain ?? null;
  const items = painPatterns({ history: input.history, now: input.now, since: resetAt }).map(
    (pattern) => {
      const exercise = requireExercise(pattern.exerciseId).name;
      const other = requireExercise(pattern.alternativeId).name;
      const joint = jointWord(pattern.joint);
      return `${joint.charAt(0).toUpperCase()}${joint.slice(1)} pain with ${exercise} in ${pattern.reportDates.length} of ${plural(pattern.sessions, 'session')}, not with ${other} in ${pattern.cleanDates.length}.`;
    },
  );
  return {
    key: 'pain',
    title: 'Pain patterns',
    status:
      items.length === 0
        ? 'None: no joint keeps hurting with one exercise.'
        : `${plural(items.length, 'pattern')} in what you logged, not a diagnosis.`,
    items,
    evidence:
      'From the pain you noted on an exercise, or after a workout where one exercise loaded that joint, over the last six weeks: at least two sessions a week or more apart, in at least half the sessions with it, the latest included, and none with its alternative in two. Check-in soreness never counts for an exercise.',
    resetAt,
    reset: 'Forget the patterns',
  };
}

/** A declined offer's name, from where it came. */
export function declineName(key: string): string {
  // A key is the offer's source, then the lift it was about (or `*`); a source may hold `|` itself.
  const cut = key.lastIndexOf('|');
  const source = cut < 0 ? key : key.slice(0, cut);
  const exerciseId = cut < 0 ? '*' : key.slice(cut + 1);
  const lift = exerciseId !== '*' ? getExercise(exerciseId)?.name : undefined;
  const on = lift ? ` on ${lift}` : '';
  if (source.startsWith('pain pattern|')) {
    const joint = source.split('|')[2];
    const known = joint !== undefined && isJoint(joint);
    return `A pain pattern${known ? ` at the ${jointWord(joint)}` : ''}${on}`;
  }
  if (source.startsWith(`${TOO_SOON_SOURCE}|`)) {
    // "The chest may not have recovered", by what it offered (the first review of Maintenance 33).
    const muscle = source.split('|')[1] ?? '';
    return isMuscleId(muscle)
      ? `Lighter for the ${muscleName(muscle).toLowerCase()}`
      : 'Lighter for a muscle that may not have recovered';
  }
  if (source.startsWith('push: stop')) return `Ending the lift to push${on}`;
  if (source.startsWith('push: review')) return `The twelve-week review of the lift to push${on}`;
  if (source.startsWith('strategy: ')) return `A suggestion about your plan${on}`;
  // Every offer by what it offered, never by the coach's own name for it (the review of item 47).
  const names: Record<string, string> = {
    'extra set': 'An extra set',
    'weekly coverage': 'Sets for a muscle behind its week',
    capped: 'At the heaviest weight here',
    'schedule move': 'Moving the schedule',
    'style: undulating': 'Rotating the rep ranges',
    'style: goals': 'A style that fits your goals',
    'variety: flat': 'A change for an accessory gone flat',
    'stall: route': 'The next step for a stalled lift',
    'stall: undershooting': 'Sets ending too easy on a stalled lift',
    'fewer reps': 'Fewer reps than last time',
    progression: 'A lighter reset for a lift',
    'drop-set opportunity': 'An optional drop set',
    'in-session reps': 'A longer rest between sets',
    fatigue: 'A lighter day for fatigue',
    'backup age': 'Backing up your history',
    'unfinished workout': 'Closing a workout left open',
    'rating pain': 'Pain after your last workout',
    'session pain': 'Protecting a joint today',
    'profile limitations': 'Watching a joint on a lift',
  };
  return `${names[source] ?? 'An offer'}${on}`;
}

function declineSection(input: LearnedInput): LearnedSection {
  // A pain pattern put away stays away until a new report, which names a new pattern: one whose
  // pattern has moved on, or gone, keeps nothing away and is not listed (the review of item 47).
  const live = new Set(
    painPatterns({ history: input.history, now: input.now, since: input.resets.pain ?? null }).map(
      (pattern) =>
        `${PAIN_PATTERN_SOURCE}|${pattern.exerciseId}|${pattern.joint}|${pattern.reportDates.at(-1)}`,
    ),
  );
  const isPain = (key: string) => key.startsWith(`${PAIN_PATTERN_SOURCE}|`);
  // A "too soon" card's Not now keeps that muscle's card away for the rest of its week (the owner's
  // decision 5): back with the next week, and listed only until then (the first review of
  // Maintenance 33: listed for good, back a week after the tap). Null for any other key.
  const nextWeek = (key: string): number | null => {
    if (!key.startsWith(`${TOO_SOON_SOURCE}|`)) return null;
    const [year, month, day] = (key.split('|')[2] ?? '').split('-').map(Number);
    if (!year || !month || !day) return null;
    return new Date(year, month - 1, day + 7).getTime();
  };
  const now = Date.parse(input.now);
  const entries = Object.entries(input.declines.declines)
    .filter(([key]) => !isPain(key) || live.has(key.slice(0, key.lastIndexOf('|'))))
    .filter(([key]) => (nextWeek(key) ?? Infinity) > now)
    .sort((a, b) => b[1].lastAt.localeCompare(a[1].lastAt));
  const items = entries.map(([key, decline]) => {
    const back = Date.parse(decline.lastAt) + 7 * DAY_MS;
    const week = nextWeek(key);
    const when = isPain(key)
      ? `declined ${shortDay(decline.lastAt)}: back with a new report`
      : week !== null
        ? `declined ${shortDay(decline.lastAt)}: back from ${shortDay(new Date(week).toISOString())}, with the new week`
        : decline.count >= 2
          ? 'declined twice: it stays away'
          : Date.parse(input.now) < back
            ? `declined ${shortDay(decline.lastAt)}: back from ${shortDay(new Date(back).toISOString())}`
            : `declined ${shortDay(decline.lastAt)}`;
    return `${declineName(key)}: ${when}.`;
  });
  return {
    key: 'declines',
    title: 'Offers you declined',
    status: items.length === 0 ? 'None.' : `${plural(items.length, 'offer')}.`,
    items,
    evidence:
      'Not now on an offer keeps it away for a week; twice, until you clear it here. A pain pattern’s stays away until a new report; a muscle that may not have recovered, until the week ends; a safety card’s, for that workout only.',
    resetAt: null,
    reset: items.length === 0 ? null : 'Clear them',
  };
}

export interface LearnedInput {
  history: readonly WorkoutRecord[];
  /**
   * The log as the rules read it, its logged reserve through the reserve checks (item 43); absent,
   * the log itself. What the windows in use learned is read from it (the third review of
   * Maintenance 33: the page read the raw log).
   */
  readHistory?: readonly WorkoutRecord[];
  profile: UserProfile;
  now: string;
  resets: LearnedResets;
  declines: CoachDeclines;
  /** The kept swaps: those the lifter keeps making are learned (`swapsToKeep`). */
  swaps?: readonly LastingSwap[];
}

/**
 * The lifter's own pace (Maintenance 28, the owner's item 4): how long their workouts take against
 * the plan's own estimate, and what plans are fitted to.
 */
function paceSection(input: LearnedInput): LearnedSection {
  const resetAt = input.resets.pace ?? null;
  const pace = personalPace(input.history, resetAt);
  const workouts = (count: number) => `${count} ${count === 1 ? 'workout' : 'workouts'}`;
  const items: string[] = [];
  let status: string;
  if (pace.usable && pace.ratio !== null) {
    const share = Math.round(Math.abs(pace.ratio - 1) * 100);
    // The workouts it read, which need not be the latest: one too short or too far off is not
    // read (the review of item 4).
    const from = `from the last ${workouts(pace.readings)} it could read`;
    status =
      share < 2
        ? `Your workouts take about the plan's own estimate, ${from}.`
        : `Your workouts take about ${share}% ${pace.ratio > 1 ? 'longer' : 'less time'} than the plan's own estimate, ${from}.`;
    if (Math.round(Math.abs(pace.factor - 1) * 100) >= 2) {
      items.push(
        `Plans are fitted to it: a 45-minute plan holds about ${Math.round(45 / pace.factor)} minutes of the plan's own estimate.`,
      );
    }
    if (pace.factor !== pace.ratio) {
      items.push(
        `Plans move no further than ${Math.round((PACE.FACTOR_HIGH - 1) * 100)}% longer or ${Math.round((1 - PACE.FACTOR_LOW) * 100)}% shorter.`,
      );
    }
  } else if (pace.readings > 0) {
    status = `Still learning: ${workouts(pace.readings)} of the ${PACE.ACT_FROM} it needs.`;
  } else if (resetAt && paceReadings(input.history).length > 0) {
    status = `Nothing learned since you reset it on ${shortDay(resetAt)}.`;
  } else if (
    input.history.some(
      (record) =>
        record.estimatedSeconds !== undefined &&
        (resetAt === null || Date.parse(record.startedAt) >= Date.parse(resetAt)),
    )
  ) {
    // Workouts finished since this version, none of them one it could read (the review of item 4).
    status = `Still learning: none yet of the ${PACE.ACT_FROM} workouts it needs.`;
  } else {
    status = 'Nothing learned yet: it reads each finished workout from this version on.';
  }
  return {
    key: 'pace',
    title: 'Your pace',
    status,
    items,
    evidence: `From each finished workout: its training time, read from the log times of the sets you did (a wait counts up to ${TRAINING_TIME.GAP_MINUTES} minutes for each set logged after it, and a skip takes none), against the plan's own estimate of those sets. The middle of your latest ${PACE.READINGS} counts, from ${PACE.ACT_FROM}; a workout the plan puts under ${PACE.MIN_ESTIMATE_MINUTES} minutes, or one more than twice or under half its estimate, does not. It changes how much fits in a length; the rests, weights and reps stay as the length sets them.`,
    resetAt,
    reset: 'Forget your pace',
  };
}

/**
 * How often the lifter trains the sessions their week plans, and the days they train without having
 * ticked them (docs/research/adaptive-learning.md).
 */
function attendanceSection(input: LearnedInput): LearnedSection {
  const resetAt = input.resets.attendance ?? null;
  const { profile } = input;
  const weeks = attendedWeeks(input.history, profile, input.now, input.resets);
  const usual = usualWeek(weeks, sessionsAWeek(profile));
  const items: string[] = [];
  let status: string;
  if (weeks.length >= ATTENDANCE.LEAST) {
    status =
      usual.made < usual.of
        ? `You usually make about ${usual.made} of your ${usual.of} sessions a week.`
        : usual.of === 1
          ? 'You usually make your one session a week.'
          : `You usually make all ${usual.of} of your sessions a week.`;
    items.push(`From your last ${weeks.length} whole weeks with training.`);
  } else {
    // What it starts again from, the later of the two.
    const since = [resetAt, profile.schedule.since ?? null]
      .filter((at) => at !== null)
      .sort()
      .at(-1);
    status =
      weeks.length > 0
        ? `Still learning: ${plural(weeks.length, 'whole week')} of the ${ATTENDANCE.LEAST} it needs.`
        : since === undefined
          ? 'Nothing learned yet: it reads your whole weeks, from the second you train.'
          : since === resetAt
            ? `Nothing learned since you reset it on ${shortDay(since)}.`
            : `Nothing learned since you set your schedule on ${shortDay(since)}.`;
  }
  const own = ownDays(weeks, profile);
  const moved = ownDaysText(own);
  if (moved) items.push(moved);
  const more = own.filter(({ instead }) => instead === null).map(({ day }) => `${dayName(day)}s`);
  if (more.length > 0) {
    items.push(
      `You also train most ${listed(more)}, not on your schedule: a full session, when the week has one left to do.`,
    );
  }
  return {
    key: 'attendance',
    title: 'The weeks you really train',
    status,
    items,
    evidence: `From your last ${ATTENDANCE.WEEKS} whole weeks with a workout since you set your schedule, the newer ones counting more. When the app works out what today should cover, a session you often miss counts for less, so its muscles are not left to a day that may not come. A missed session is never owed: nothing is stacked on the next week to make one up.`,
    resetAt,
    reset: 'Forget your weeks',
  };
}

/**
 * The changes the lifter keeps making by hand (docs/research/adaptive-learning.md, Your own changes):
 * the settings their lifts start from, the swaps kept for them, and the lifts that give way.
 */
function changesSection(input: LearnedInput): LearnedSection {
  const resetAt = input.resets.changes ?? null;
  const history = withoutOwnBefore(input.history, resetAt, input.resets.wantedBack);
  const nameOf = (id: string) => getExercise(id)?.name;
  const settings = [...allOwnSettings(history)].flatMap(([id, own]) => {
    const exercise = getExercise(id);
    const words = exercise ? settingWords(own, rangeInUse(exercise, input.profile, history)) : [];
    return exercise && words.length > 0 ? [`${exercise.name}: ${listed(words)}.`] : [];
  });
  const swaps = (input.swaps ?? []).flatMap((swap) => {
    const [from, to] = [nameOf(swap.from), nameOf(swap.to)];
    return swap.learned && from && to && !swapIsPast(swap, input.now)
      ? [`${to} in place of ${from}, until ${shortDay(swap.until)}.`]
      : [];
  });
  const left = everTurnedAway(history).flatMap((id) => {
    const read = leftOutOften(id, history, input.now);
    const name = nameOf(id);
    // One a kept swap stands in for, or brings in, comes or goes by that swap.
    const swapped = input.swaps?.some(
      (swap) => (swap.from === id || swap.to === id) && !swapIsPast(swap, input.now),
    );
    return read && name && !swapped
      ? [
          `${name}: ${read.comfort ? 'uncomfortable' : 'left out'} ${read.times} of its last ${plural(read.of, 'time')}, so another lift comes first where one fits.`,
        ]
      : [];
  });
  const items = [...settings, ...swaps, ...left];
  return {
    key: 'changes',
    title: 'Changes you keep making',
    status:
      items.length > 0
        ? `The plan now makes ${plural(items.length, 'change')} you kept making by hand.`
        : resetAt
          ? `Nothing learned since you reset it on ${shortDay(resetAt)}.`
          : 'Nothing learned yet: a change made once or twice stays that day’s.',
    items,
    evidence: `From what you change by hand on an ordinary day, over two weeks or more: a lift’s sets, reps or rest in at least ${RULES.ownLeast.value} of its last ${RULES.ownOf.value} sessions, the newest among them; the same swap ${RULES.ownLeast.value} times in a row; a lift left out ${RULES.ownLeast.value} of its last ${RULES.ownOf.value} times. One left out twice for comfort needs no two weeks. Shorter, easier and harder days, deload weeks, days ill or in pain and saved workouts say nothing. It is what you choose, not a finding of what works best for you. Change a lift back once and its plan is its own again.`,
    resetAt,
    reset: 'Forget your changes',
  };
}

/**
 * The range of the lifter's own a lift is planned at, in the words its measure takes, or null where the
 * plan has its own: as a main lift, or since a change of style. Its roles are those of the sessions a
 * setting is read from.
 */
function rangeInUse(
  exercise: CatalogExercise,
  profile: UserProfile,
  history: readonly WorkoutRecord[],
): string | null {
  const roles = [...history]
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))
    .flatMap((record) => record.entries.filter((logged) => logged.exerciseId === exercise.id))
    .slice(0, RULES.ownOf.value)
    .map((logged) => (logged.role ?? exercise.defaultRole) as TrainingRole);
  for (const role of new Set(roles)) {
    const range = ownRange(exercise, role, profile, history);
    if (range) return `${range[0]}–${range[1]} ${isHold(exercise) ? 's' : 'reps'}`;
  }
  return null;
}

/** A lift's own settings, each in a few words: `range` as `rangeInUse` has it. */
function settingWords(own: OwnSettings, range: string | null): string[] {
  const sets = Math.abs(own.sets ?? 0);
  return [
    ...(own.sets === undefined
      ? []
      : own.sets === 0
        ? ['no sets added for the week']
        : own.sets > 0
          ? [`${plural(sets, 'set')} more than the plan’s, where the day has room`]
          : [`${plural(sets, 'set')} fewer than the plan’s`]),
    ...(range ? [range] : []),
    // As far as the timer goes, and as planned in a pair or short on time (`ownRest`).
    ...(own.rest !== undefined
      ? [`up to ${Math.abs(own.rest)} s ${own.rest > 0 ? 'more' : 'less'} rest between sets`]
      : []),
  ];
}

/** "a", "a and b", "a, b and c". */
const listed = (names: readonly string[]) =>
  names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** The window the page says a learned factor by: the hours after work near failure, upper body. */
const SAID_HOURS = 48;

/**
 * The lifter's own recovery (docs/research/recovery-time-course.md, "Learning R"): how much sooner or
 * later than the estimate their lifts are back to strength, read over every muscle together.
 */
function recoverySection(input: LearnedInput): LearnedSection {
  const resetAt = input.resets.recovery ?? null;
  const { factor, early, rested, enough } = learnedRecovery(
    input.readHistory ?? input.history,
    resetAt ? { recovery: resetAt } : null,
  );
  const read = `From ${early} ${early === 1 ? 'lift' : 'lifts'} done again inside the window before, and ${rested} after it.`;
  const status = enough
    ? factor === 1
      ? 'Your lifts are back to strength about when the estimate says.'
      : `Your lifts are back to strength ${factor < 1 ? 'sooner' : 'later'} than the estimate: ${SAID_HOURS} h is ${Math.round(SAID_HOURS * factor)} h for you.`
    : early >= LEARNING.LEAST
      ? `Still learning: it has the lifts done again early it needs, and waits for them on ${LEARNING.LEAST_DAYS} days.`
      : early + rested > 0
        ? `Still learning: ${early} of the ${LEARNING.LEAST} lifts done again early it needs.`
        : resetAt
          ? `Nothing learned since you reset it on ${shortDay(resetAt)}.`
          : 'Nothing learned yet: it reads each session with hard work from this version on.';
  return {
    key: 'recovery',
    title: 'Your recovery',
    status,
    items: early + rested > 0 ? [read] : [],
    evidence: `From the lifts of the last ${LEARNING.WEEKS} weeks whose muscles had worked hard before: each one's first working set against the same lift rested, at the same load, reps and reserve asked, by how much of the window had run; days ill or after a short night are left out. All muscles are read together, since one muscle's own recovery hardly repeats from time to time (Jones et al. 2006). It says when your lifts perform again, not how your muscles repair. No window goes under ${LEARNING.LEAST_HOURS} h or past ${LEARNING.MOST_HOURS} h, nor more than a quarter shorter or half again longer than the estimate, and none ever blocks a session.`,
    resetAt,
    reset: 'Forget your recovery',
  };
}

/**
 * The page's sections in its order, each with the name Settings' row gives it: the row's summary is
 * read from this list, so it names every section the page shows (the owner, 2026-11-02: it had left
 * out Your pace and Your recovery). The row shows all of it, on a third line where the font or a
 * narrow phone needs one (the e2e zoom spec).
 */
const SECTIONS: readonly { name: string; section: (input: LearnedInput) => LearnedSection }[] = [
  { name: 'pace', section: paceSection },
  { name: 'recovery', section: recoverySection },
  { name: 'weeks', section: attendanceSection },
  { name: 'habit', section: habitSection },
  { name: 'changes', section: changesSection },
  { name: 'lift curves', section: curveSection },
  { name: 'reserve', section: reserveSection },
  { name: 'pain', section: painSection },
  { name: 'offers', section: declineSection },
];

export function learnedSections(input: LearnedInput): LearnedSection[] {
  return SECTIONS.map(({ section }) => section(input));
}

/** Settings' row on the page: each section by name, in the page's order. */
export function learnedSummary(): string {
  const list = listed(SECTIONS.map(({ name }) => name));
  return `${list.charAt(0).toUpperCase()}${list.slice(1)}`;
}
