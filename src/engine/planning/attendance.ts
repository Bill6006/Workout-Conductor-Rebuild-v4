import { WEEKDAYS, type UserProfile, type Weekday } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import {
  addLocalDays,
  localDaysBetween,
  localWeekKey,
  localWeekday,
} from '../../core/time/localDate';
import type { LearnedResets } from '../learned/resets';
import { RULES } from '../rules/ruleTable';
import { trainedIn } from '../volume/lastDays';
import { CATCH_UP_TEMPLATE_IDS } from '../workout/types';
import { dayList, SCHEDULE_FIT } from './scheduleFit';

/**
 * How often the lifter trains the sessions a week still has (docs/research/adaptive-learning.md,
 * "Attendance"). Every plan of the week counted each ticked day still to come as trained: a lifter who
 * seldom makes the last of them had its muscles short of their week, and no day before it knew. Read
 * from their own weeks: in how many of the latest did a first, a second, a third session still come
 * after this weekday. So a session made a day late counts, a last day always missed does not, and
 * days missed here and there weigh on the week's last session, the one that falls away whichever day
 * was missed.
 *
 * It weighs what the week is expected to hold (`weekModel`) and what the weeks ahead come to
 * (`setsAhead`), and gives the days they are planned on: a day not ticked that the lifter trains most
 * weeks stands where the ticked one they no longer train did (`daysPlanned`). No session missed is
 * owed: no trial has tested making one up, and a target is a week's, never a debt carried into the
 * next.
 */
export const ATTENDANCE = {
  /** Complete weeks with training, the latest first. */
  WEEKS: RULES.attendWeeks.value,
  /** The fewest of them before the schedule is read as anything but kept. */
  LEAST: RULES.attendLeast.value,
  /** Weeks after which a week counts half. */
  HALVES: RULES.attendHalves.value,
  /** The schedule's own say: as many weeks of every session made. */
  KEPT: RULES.attendKept.value,
} as const;

/** A complete week the lifter trained in: how many weeks ago, and its weekdays, Monday 0. */
export interface AttendedWeek {
  ago: number;
  days: readonly number[];
}

const noonOf = (day: string): string => new Date(`${day}T12:00:00`).toISOString();

/**
 * The complete weeks read, the latest first: those with a workout trained in them (a week off says
 * nothing of a week trained), after the one the schedule was last set in, or this was reset in. The
 * lifter's first, and the first after a week off or a break, are left out: each began wherever they did.
 */
export function attendedWeeks(
  history: readonly WorkoutRecord[],
  profile: Pick<UserProfile, 'schedule'>,
  now: string,
  resets: Pick<LearnedResets, 'attendance'> | null = null,
): AttendedWeek[] {
  const thisWeek = localWeekKey(now);
  const since = [profile.schedule.since, resets?.attendance]
    .filter((at) => typeof at === 'string')
    .map(localWeekKey);
  const weeks = new Map<string, Set<number>>();
  for (const record of history) {
    if (!trainedIn(record)) continue;
    const week = localWeekKey(record.startedAt);
    weeks.set(
      week,
      (weeks.get(week) ?? new Set<number>()).add(WEEKDAYS.indexOf(localWeekday(record.startedAt))),
    );
  }
  const goesOn = (week: string) => weeks.has(localWeekKey(addLocalDays(noonOf(week), -7)));
  return [...weeks]
    .filter(([week]) => week < thisWeek && goesOn(week) && since.every((from) => week > from))
    .map(([week, days]) => ({
      ago: Math.round(localDaysBetween(noonOf(week), noonOf(thisWeek)) / 7),
      days: [...days].sort(),
    }))
    .sort((a, b) => a.ago - b.ago)
    .slice(0, ATTENDANCE.WEEKS);
}

/** How much a week counts: half as much every so many weeks back. */
const weightOf = (week: AttendedWeek): number => 0.5 ** ((week.ago - 1) / ATTENDANCE.HALVES);

/**
 * How likely each of the next `count` sessions of a week is to be trained, the first of them first:
 * the share of the weeks read with at least that many sessions after the weekday `after` (Monday 0;
 * none, for a whole week). Newer weeks count more, and the schedule itself counts as a week of every
 * session it has (`scheduled`), so one missed moves little; with too few weeks to read, every session
 * counts whole.
 */
export function sessionsLikely(
  weeks: readonly AttendedWeek[],
  count: number,
  after: number | null = null,
  scheduled = count,
): number[] {
  const read = weeks.map((week) => ({
    weight: weightOf(week),
    made: week.days.filter((day) => after === null || day > after).length,
  }));
  const all = read.reduce((sum, week) => sum + week.weight, ATTENDANCE.KEPT);
  return Array.from({ length: count }, (_, index) => {
    if (weeks.length < ATTENDANCE.LEAST) return 1;
    const missed = read.reduce(
      (sum, week) => sum + (week.made > index ? 0 : week.weight),
      index < scheduled ? 0 : ATTENDANCE.KEPT,
    );
    return 1 - missed / all;
  });
}

/**
 * The sessions a whole week usually holds, to the half, and those it plans: fewer of them for a lifter
 * who misses some, more for one who trains a day besides (`ownDays`).
 */
export interface UsualWeek {
  made: number;
  of: number;
}

/**
 * What a whole week of `count` sessions usually comes to, all of them while the weeks say so, with
 * `more` days trained most weeks beside them: as often as the weeks hold that many.
 */
export function usualWeek(weeks: readonly AttendedWeek[], count: number, more = 0): UsualWeek {
  const likely = sessionsLikely(weeks, count + more, null, count).reduce(
    (sum, chance) => sum + chance,
    0,
  );
  return { made: Math.round(likely * 2) / 2, of: count };
}

/** The sessions a week plans: one for each day ticked, up to the number set. */
export const sessionsAWeek = ({
  schedule: { availableDays, weeklyFrequency },
}: Pick<UserProfile, 'schedule'>): number => Math.min(weeklyFrequency, availableDays.length);

/** The weeks a lifter's days are read from: their latest four, no further back than eight. */
const latestOf = (weeks: readonly AttendedWeek[]): AttendedWeek[] =>
  weeks.filter((week) => week.ago <= SCHEDULE_FIT.LOOK_BACK_WEEKS).slice(0, SCHEDULE_FIT.WEEKS);

/**
 * The weekdays not ticked that the lifter trains all the same, in three of their latest four weeks and
 * no further back than eight, as the card that offers to tick them reads it (`scheduleFit`).
 */
export function unlistedDays(
  weeks: readonly AttendedWeek[],
  profile: Pick<UserProfile, 'schedule'>,
): Weekday[] {
  const latest = latestOf(weeks);
  return WEEKDAYS.filter(
    (weekday, index) =>
      !profile.schedule.availableDays.includes(weekday) &&
      latest.filter((week) => week.days.includes(index)).length >= SCHEDULE_FIT.REGULAR_IN,
  );
}

/** A day trained most weeks without being ticked, and the ticked one it has taken the place of. */
export interface OwnDay {
  day: Weekday;
  instead: Weekday | null;
}

/**
 * Each day of the lifter's own (`unlistedDays`) with the ticked day it has taken the place of: the
 * nearest of those missed in as many of the same weeks, the earlier of two as near. None where they
 * train every ticked day most weeks: a day more, not another one.
 */
export function ownDays(
  weeks: readonly AttendedWeek[],
  profile: Pick<UserProfile, 'schedule'>,
): OwnDay[] {
  const latest = latestOf(weeks);
  const at = (day: Weekday) => WEEKDAYS.indexOf(day);
  const seldom = WEEKDAYS.filter(
    (weekday, index) =>
      profile.schedule.availableDays.includes(weekday) &&
      latest.filter((week) => !week.days.includes(index)).length >= SCHEDULE_FIT.REGULAR_IN,
  );
  return unlistedDays(weeks, profile).map((day) => {
    const [instead = null] = [...seldom].sort(
      (a, b) => Math.abs(at(a) - at(day)) - Math.abs(at(b) - at(day)),
    );
    if (instead) seldom.splice(seldom.indexOf(instead), 1);
    return { day, instead };
  });
}

/** What Plan and the learned page say of the days that moved so, or null where none has. */
export function ownDaysText(own: readonly OwnDay[]): string | null {
  const gone = own.flatMap(({ instead }) => (instead ? [instead] : []));
  if (gone.length === 0) return null;
  const days = own.filter(({ instead }) => instead !== null).map(({ day }) => day);
  return `Planned on ${dayList(days)} in place of ${dayList(gone)}, as you train most weeks.`;
}

/**
 * The days the weeks ahead are planned on: the ones ticked, a day of the lifter's own in the place of
 * the one it has taken over (`ownDays`). As many as are ticked. Planned on the ticked ones, a week
 * counted a session on a day it never came, and a second one like it stood on the day after.
 */
export function daysPlanned(
  profile: Pick<UserProfile, 'schedule'>,
  history: readonly WorkoutRecord[],
  now: string,
  resets: Pick<LearnedResets, 'attendance'> | null = null,
): Weekday[] {
  const own = ownDays(attendedWeeks(history, profile, now, resets), profile);
  return profile.schedule.availableDays.map(
    (ticked) => own.find(({ instead }) => instead === ticked)?.day ?? ticked,
  );
}

/** The days a whole week of the lifter's usually holds (`usualDays`), and how many of them. */
export interface UsualDays extends UsualWeek {
  /** The days planned and those trained besides, the one trained most often first. */
  days: readonly Weekday[];
  /** Those of them trained beside the plan's own: a catch-up's days. */
  besides: ReadonlySet<Weekday>;
}

/**
 * The days a week ahead is read on, for what it comes to (docs/research/physique-clarity.md): the
 * ones planned (`daysPlanned`) with those trained most weeks besides (`ownDays`), the days trained
 * most often first and the earlier of two trained as often. Where a week holds fewer sessions than
 * days, the first of them are its: a lifter who always misses Monday trains the later ones, each at
 * its own length. The schedule counts as a week of its own days, as it does for the sessions
 * (`sessionsLikely`).
 */
export function usualDays(
  profile: Pick<UserProfile, 'schedule'>,
  history: readonly WorkoutRecord[],
  now: string,
  resets: Pick<LearnedResets, 'attendance'> | null = null,
): UsualDays {
  const weeks = attendedWeeks(history, profile, now, resets);
  const planned = daysPlanned(profile, history, now, resets);
  const besides = ownDays(weeks, profile).flatMap(({ day, instead }) =>
    instead === null ? [day] : [],
  );
  const trained = (weekday: Weekday): number =>
    weeks.reduce(
      (sum, week) => sum + (week.days.includes(WEEKDAYS.indexOf(weekday)) ? weightOf(week) : 0),
      planned.includes(weekday) ? ATTENDANCE.KEPT : 0,
    );
  return {
    ...usualWeek(weeks, sessionsAWeek(profile), besides.length),
    days: WEEKDAYS.filter((day) => planned.includes(day) || besides.includes(day)).sort(
      (a, b) => trained(b) - trained(a),
    ),
    besides: new Set(besides),
  };
}

const EXTRAS: ReadonlySet<string | null> = new Set(Object.values(CATCH_UP_TEMPLATE_IDS));

/**
 * The weekdays this week has a session on so far. A catch-up or a second workout is none: the split's
 * own is still to come, on the day that stands in as on the ticked one.
 */
function trainedThisWeek(history: readonly WorkoutRecord[], now: string): Set<Weekday> {
  const week = localWeekKey(now);
  return new Set(
    history
      .filter(
        (record) =>
          record.startedAt <= now &&
          localWeekKey(record.startedAt) === week &&
          !EXTRAS.has(record.templateId) &&
          trainedIn(record),
      )
      .map((record) => localWeekday(record.startedAt)),
  );
}

/**
 * The days planned (`daysPlanned`) that this week has after today: the ticked ones, and those of the
 * lifter's own in the place of another, each in the week's order.
 */
function laterDays(
  profile: Pick<UserProfile, 'schedule'>,
  history: readonly WorkoutRecord[],
  now: string,
  resets: Pick<LearnedResets, 'attendance'> | null,
): { ticked: Weekday[]; own: Weekday[] } {
  const usual = daysPlanned(profile, history, now, resets);
  const after = WEEKDAYS.indexOf(localWeekday(now));
  const later = WEEKDAYS.filter((day, index) => index > after && usual.includes(day));
  const isTicked = (day: Weekday) => profile.schedule.availableDays.includes(day);
  return { ticked: later.filter(isTicked), own: later.filter((day) => !isTicked(day)) };
}

/**
 * Whether a day not ticked is one of the lifter's own (`unlistedDays`) with a session of the week
 * still open: those trained, and those of the ticked days still to come at how often they are made,
 * come to at least half a session under the week's. It gets the session the split has next, as a
 * ticked day does, where any other day off gets a catch-up (docs/research/adaptive-learning.md). Of
 * two such days with one session open, the first to come has it.
 */
export function standsIn(
  profile: Pick<UserProfile, 'schedule'>,
  history: readonly WorkoutRecord[],
  now: string,
  resets: Pick<LearnedResets, 'attendance'> | null = null,
): boolean {
  const weeks = attendedWeeks(history, profile, now, resets);
  const today = localWeekday(now);
  if (!unlistedDays(weeks, profile).includes(today)) return false;
  const trained = trainedThisWeek(history, now).size;
  const planned = sessionsAWeek(profile);
  const { ticked } = laterDays(profile, history, now, resets);
  const toCome = sessionsLikely(
    weeks,
    Math.max(0, Math.min(ticked.length, planned - trained)),
    WEEKDAYS.indexOf(today),
  ).reduce((sum, chance) => sum + chance, 0);
  return trained + toCome <= planned - 0.5;
}

/**
 * The days after today that this week has a session for: the ticked ones the lifter still trains, and
 * of the days that stand in for the others as many as the week has left, once those trained, today's
 * and the ticked ones to come are counted (`standsIn`, read ahead). Each counted whatever the week had
 * trained, one with a session on a day and on the day that stands in for it looked ahead to one more
 * than it has, and every day before the last was asked for too little.
 */
export function daysToCome(
  profile: Pick<UserProfile, 'schedule'>,
  history: readonly WorkoutRecord[],
  now: string,
  resets: Pick<LearnedResets, 'attendance'> | null = null,
): Weekday[] {
  const today = localWeekday(now);
  const held = trainedThisWeek(history, now);
  if (profile.schedule.availableDays.includes(today) || standsIn(profile, history, now, resets)) {
    held.add(today);
  }
  const { ticked, own } = laterDays(profile, history, now, resets);
  const open = sessionsAWeek(profile) - held.size - ticked.length;
  return [...ticked, ...own.slice(0, Math.max(0, open))];
}

/**
 * Whether there is a session `ahead` days after today: on this week's days to come (`daysToCome`), and
 * on the days the weeks after are planned on (`daysPlanned`). Whatever asks for the next one reads it
 * here: asked of the ticked days, what a session must not crowd was looked for on a day the lifter
 * no longer trains.
 */
export function sessionsOn(
  profile: Pick<UserProfile, 'schedule'>,
  history: readonly WorkoutRecord[],
  now: string,
  resets: Pick<LearnedResets, 'attendance'> | null = null,
): (ahead: number) => boolean {
  const thisWeek = new Set(daysToCome(profile, history, now, resets));
  const later = new Set(daysPlanned(profile, history, now, resets));
  return (ahead) => {
    const date = addLocalDays(now, ahead);
    const days = localWeekKey(date) === localWeekKey(now) ? thisWeek : later;
    return days.has(localWeekday(date));
  };
}
