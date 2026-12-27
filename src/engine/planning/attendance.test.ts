import { describe, expect, it } from 'vitest';
import { MUSCLE_IDS } from '../../catalog/muscles/muscles';
import { WEEKDAYS, type UserProfile, type Weekday } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { startOfLocalDay } from '../../core/time/localDate';
import { at, gym, profileOf, session } from '../../test/clockDays';
import {
  clockAt,
  endOf,
  GYM,
  lifter,
  needToday,
  onDays,
  withPhysiqueGoal,
} from '../../test/physiqueWeeks';
import { interpretFatigue } from '../recovery/fatigue';
import { allEntries, CATCH_UP_TEMPLATE_IDS } from '../workout/types';
import { generateWorkout } from '../workoutGenerator/generate';
import {
  ATTENDANCE,
  attendedWeeks,
  daysPlanned,
  daysToCome,
  ownDays,
  ownDaysText,
  sessionsAWeek,
  sessionsLikely,
  standsIn,
  unlistedDays,
  usualDays,
  usualWeek,
} from './attendance';
import { catchUpKind } from './catchUp';
import { recommendDeload } from './deload';
import { daysToNextSession, sessionDaysAhead } from './pushLift';
import { splitOrder } from './splitOrder';
import { liftedAsPlanned, plannedWorkouts, planWeek } from './weeklyPlan';
import { plannedRecord, weekModel } from './weekModel';
import { setsAhead } from './weeksAhead';

/**
 * How often the lifter trains the sessions a week plans (docs/research/adaptive-learning.md,
 * "Attendance"): read from their own whole weeks, weighed in what the week still holds, and a day not
 * ticked but trained most weeks as one of theirs. Synthetic logs.
 */

/** A day of the week `ago` weeks before that of Monday the 7th of September 2026, at an hour. */
const dayOf = (ago: number, weekday: Weekday, hour = 18) =>
  at(7 - 7 * ago + WEEKDAYS.indexOf(weekday), hour);
/** A workout on each of a week's days. */
const weekOf = (ago: number, days: readonly Weekday[]): WorkoutRecord[] =>
  days.map((day) => session(dayOf(ago, day), [['barbell-bench-press', 3]]));
/** The same days trained in each of these weeks, the oldest first. */
const weeksOf = (agos: readonly number[], days: readonly Weekday[]) =>
  [...agos].sort((a, b) => b - a).flatMap((ago) => weekOf(ago, days));

const TICKED: Weekday[] = ['mon', 'tue', 'thu', 'fri'];
const withDays = (days: Weekday[], frequency = days.length, since?: string): UserProfile => {
  const profile = profileOf();
  return {
    ...profile,
    schedule: {
      ...profile.schedule,
      availableDays: days,
      weeklyFrequency: frequency,
      ...(since ? { since } : {}),
    },
  };
};
const four = withDays(TICKED);
/** Monday morning. */
const MONDAY = at(7, 9);

describe('the weeks read', () => {
  it('are the latest eight whole ones with training, the lifter’s first left out', () => {
    const history = [
      ...weeksOf([1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], TICKED),
      ...weekOf(0, ['mon']),
    ];
    const weeks = attendedWeeks(history, four, dayOf(0, 'tue'));
    // The third week back had no training: it says nothing of a week trained.
    expect(weeks.map((week) => week.ago)).toEqual([1, 4, 5, 6, 7, 8, 9, 10]);
    expect(weeks[0]!.days).toEqual([0, 1, 3, 4]);
    // The week of the first workout began wherever it did.
    expect(attendedWeeks(weeksOf([1, 2, 3], TICKED), four, MONDAY).map((week) => week.ago)).toEqual(
      [1, 2],
    );
  });

  it('leave out the week a lifter comes back in, begun wherever they did', () => {
    // Back on a Thursday after two weeks away, four sessions a week before and since.
    const history = [
      ...weeksOf([3, 4, 5, 6, 9, 10, 11, 12], TICKED),
      ...weekOf(2, TICKED),
      ...weekOf(1, TICKED),
    ].filter((record) => record.startedAt < dayOf(6, 'mon') || record.startedAt > dayOf(6, 'wed'));
    const weeks = attendedWeeks(history, four, MONDAY);
    expect(weeks.map((week) => week.ago)).toEqual([1, 2, 3, 4, 5, 9, 10, 11]);
    // Two days of it trained are no two sessions missed.
    expect(sessionsLikely(weeks, 4)).toEqual([1, 1, 1, 1]);
  });

  it('begin after the schedule was last set, or this was forgotten', () => {
    const history = weeksOf([1, 2, 3, 4, 5, 6], TICKED);
    const since = withDays(TICKED, 4, dayOf(3, 'wed'));
    expect(attendedWeeks(history, since, MONDAY).map((week) => week.ago)).toEqual([1, 2]);
    const forgotten = { attendance: dayOf(2, 'wed') };
    expect(attendedWeeks(history, since, MONDAY, forgotten).map((week) => week.ago)).toEqual([1]);
    expect(attendedWeeks(history, four, MONDAY, { attendance: MONDAY })).toEqual([]);
  });

  it('count a day with a working set done, two workouts on it once', () => {
    const planned = session(dayOf(1, 'thu'), [['barbell-bench-press', 3]]);
    const skipped = {
      ...planned,
      entries: planned.entries.map((entry) => ({
        ...entry,
        sets: entry.sets.map((set) => ({ ...set, completed: false })),
      })),
    };
    const twice = session(dayOf(1, 'mon', 7), [['back-squat', 3]]);
    const history = [...weekOf(2, TICKED), twice, ...weekOf(1, ['mon', 'tue']), skipped];
    expect(attendedWeeks(history, four, MONDAY)[0]!.days).toEqual([0, 1]);
  });
});

describe('how likely the sessions to come are', () => {
  const read = (agos: number[], days: Weekday[]) =>
    attendedWeeks([...weekOf(Math.max(...agos) + 1, TICKED), ...weeksOf(agos, days)], four, MONDAY);

  it('all of them, until two weeks say otherwise', () => {
    expect(ATTENDANCE.LEAST).toBe(2);
    expect(sessionsLikely(read([1], ['mon']), 4)).toEqual([1, 1, 1, 1]);
    expect(sessionsLikely(read([1, 2], ['mon']), 4)[3]).toBeLessThan(0.5);
    expect(sessionsLikely([], 3)).toEqual([1, 1, 1]);
  });

  it('a last session never made counts for little, the schedule’s own week still in it', () => {
    // Eight weeks of three made, of four: only the week the schedule counts as holds a fourth.
    const weeks = read([1, 2, 3, 4, 5, 6, 7, 8], ['mon', 'tue', 'thu']);
    const all = weeks.reduce((sum, week) => sum + 0.5 ** ((week.ago - 1) / 4), 1);
    const likely = sessionsLikely(weeks, 4);
    expect(likely.slice(0, 3)).toEqual([1, 1, 1]);
    expect(likely[3]).toBeCloseTo(1 / all, 10);
    expect(likely[3]).toBeLessThan(0.2);
  });

  it('newer weeks count more: a habit just begun outweighs an old one', () => {
    const lately = [...weekOf(20, TICKED), ...weeksOf([5, 6, 7, 8], TICKED)];
    const begun = [...lately, ...weeksOf([1, 2, 3, 4], ['mon', 'tue', 'thu'])];
    const left = [
      ...weekOf(20, TICKED),
      ...weeksOf([5, 6, 7, 8], ['mon', 'tue', 'thu']),
      ...weeksOf([1, 2, 3, 4], TICKED),
    ];
    const last = (history: WorkoutRecord[]) =>
      sessionsLikely(attendedWeeks(history, four, MONDAY), 4)[3]!;
    expect(last(begun)).toBeLessThan(0.5);
    expect(last(left)).toBeGreaterThan(0.65);
  });

  it('a session made a day late is a session still to come, whichever day it falls on', () => {
    // Friday's always made on Saturday: from Friday on, one is still to come.
    const weeks = read([1, 2, 3, 4], ['mon', 'tue', 'thu', 'sat']);
    expect(sessionsLikely(weeks, 1, WEEKDAYS.indexOf('fri'))).toEqual([1]);
    expect(sessionsLikely(weeks, 2, WEEKDAYS.indexOf('thu'))[1]).toBeLessThan(0.3);
  });

  it('a whole week comes to them, to the half', () => {
    expect(usualWeek(read([1, 2, 3, 4], TICKED), 4)).toEqual({ made: 4, of: 4 });
    expect(usualWeek(read([1, 2, 3, 4, 5, 6, 7, 8], ['mon', 'tue', 'thu']), 4)).toEqual({
      made: 3,
      of: 4,
    });
    expect(usualWeek([], 4)).toEqual({ made: 4, of: 4 });
    // As many as the week plans: days ticked past the sessions meant are a choice of days.
    expect(sessionsAWeek(withDays(TICKED, 3))).toBe(3);
    expect(sessionsAWeek(withDays(['mon', 'thu'], 4))).toBe(2);
  });
});

describe('the days a whole week is read on', () => {
  const read = (days: readonly Weekday[], profile = four) => {
    const usual = usualDays(profile, weeksOf([1, 2, 3, 4, 5, 6], days), MONDAY);
    return { ...usual, besides: [...usual.besides] };
  };

  it('are the ones planned while the log says so, and each trained most often first', () => {
    expect(read(TICKED)).toEqual({ made: 4, of: 4, days: TICKED, besides: [] });
    // Monday never made: the last of the four, so the three the week holds are the others.
    const { made, of, days } = read(['tue', 'thu', 'fri']);
    expect({ made, of, days }).toEqual({ made: 3, of: 4, days: ['tue', 'thu', 'fri', 'mon'] });
    // Nothing to read yet: the plan's own.
    expect(usualDays(four, [], MONDAY)).toMatchObject({ made: 4, of: 4, days: TICKED });
  });

  it('hold a day trained besides, and one that stands in for a day of the plan', () => {
    const besides = read([...TICKED, 'sat']);
    expect(besides).toMatchObject({ made: 5, of: 4, besides: ['sat'] });
    expect([...besides.days].sort()).toEqual([...TICKED, 'sat'].sort());
    // Saturday in Friday's place is one of the four, and Friday none of them.
    const instead = read(['mon', 'tue', 'thu', 'sat']);
    expect(instead).toMatchObject({ made: 4, of: 4, besides: [] });
    expect([...instead.days].sort()).toEqual(['mon', 'sat', 'thu', 'tue']);
  });

  it('put a day of the plan before one besides trained as often', () => {
    const saturday = withDays(['mon', 'tue', 'thu', 'sat']);
    const { days, besides } = read(['mon', 'tue', 'wed', 'thu', 'sat'], saturday);
    expect({ days, besides }).toEqual({
      days: ['mon', 'tue', 'thu', 'sat', 'wed'],
      besides: ['wed'],
    });
  });

  it('take the schedule for a week with no session besides, however often one was trained', () => {
    const weeks = attendedWeeks(weeksOf([1, 2, 3, 4, 5, 6], [...TICKED, 'sat']), four, MONDAY);
    const likely = sessionsLikely(weeks, 5, null, 4);
    expect(likely.slice(0, 4)).toEqual([1, 1, 1, 1]);
    expect(likely[4]).toBeGreaterThan(0.5);
    expect(likely[4]).toBeLessThan(1);
  });

  it('count a day besides as often as it is trained, and the schedule as a week without it', () => {
    const weeks = [1, 2, 3, 4, 5, 6];
    const some = weeks.flatMap((ago) => weekOf(ago, ago % 2 === 0 ? [...TICKED, 'sat'] : TICKED));
    const { made } = usualDays(four, some, MONDAY);
    expect(made).toBeGreaterThanOrEqual(4);
    expect(made).toBeLessThan(5);
  });
});

describe('the week’s need', () => {
  it('counts on a session the lifter seldom makes for no more than they make it', () => {
    const now = dayOf(0, 'thu', 9);
    const kept = [...weeksOf([1, 2, 3, 4, 5], TICKED), ...weekOf(0, ['mon', 'tue'])];
    const missed = [
      ...weekOf(5, TICKED),
      ...weeksOf([1, 2, 3, 4], ['mon', 'tue', 'thu']),
      ...weekOf(0, ['mon', 'tue']),
    ];
    const model = (history: WorkoutRecord[], attended?: ReturnType<typeof attendedWeeks>) =>
      weekModel({
        profile: four,
        location: gym,
        history,
        now,
        ...(attended ? { attended } : {}),
      });
    // Friday's session is all that is left after today's.
    const planned = (history: WorkoutRecord[], attended?: ReturnType<typeof attendedWeeks>) => {
      const { muscles } = model(history, attended);
      return MUSCLE_IDS.reduce(
        (sum, muscle) => sum + muscles[muscle].planned - muscles[muscle].plannedToday,
        0,
      );
    };
    const whole = planned(missed, []);
    const friday = sessionsLikely(attendedWeeks(missed, four, now), 1, WEEKDAYS.indexOf('thu'))[0]!;
    expect(friday).toBeLessThan(0.3);
    expect(whole).toBeGreaterThan(10);
    expect(planned(missed)).toBeCloseTo(whole * friday, 10);
    // A lifter who makes them all is planned as before.
    expect(planned(kept)).toBeCloseTo(planned(kept, []), 10);
  });
});

describe('a day not ticked that the lifter trains all the same', () => {
  const SATURDAYS: Weekday[] = ['mon', 'tue', 'thu', 'sat'];
  const saturday = dayOf(0, 'sat', 9);
  const own = (history: WorkoutRecord[], profile = four, now = saturday) =>
    standsIn(profile, history, now);
  const regular = [...weekOf(5, TICKED), ...weeksOf([1, 2, 3, 4], SATURDAYS)];
  const thisWeek = (days: Weekday[]) => [...regular, ...weekOf(0, days)];

  it('is one of theirs from three of their latest four weeks', () => {
    // Six weeks on end, these of them with a Saturday in Friday's place.
    const days = (agos: number[]) => {
      const history = [1, 2, 3, 4, 5, 6].flatMap((ago) =>
        weekOf(ago, agos.includes(ago) ? SATURDAYS : TICKED),
      );
      return unlistedDays(attendedWeeks(history, four, MONDAY), four);
    };
    expect(days([1, 3, 4])).toEqual(['sat']);
    expect(days([1, 4])).toEqual([]);
    // The four latest, not any four.
    expect(days([3, 4, 5])).toEqual([]);
    // Back after a break, the weeks before it are no habit of now: eight weeks back at the most.
    const before = (last: number) =>
      attendedWeeks(
        [...weekOf(last + 1, TICKED), ...weeksOf([last - 2, last - 1, last], SATURDAYS)],
        four,
        MONDAY,
      );
    expect(unlistedDays(before(8), four)).toEqual(['sat']);
    expect(unlistedDays(before(9), four)).toEqual([]);
  });

  it('gets a session of the week while one is open, and a catch-up once the week is whole', () => {
    expect(own(thisWeek(['mon', 'tue', 'thu']))).toBe(true);
    expect(catchUpKind(four, thisWeek(['mon', 'tue', 'thu']), saturday)).toBeNull();
    expect(own(thisWeek(TICKED))).toBe(false);
    expect(catchUpKind(four, thisWeek(TICKED), saturday)).toBe('catch-up');
    // Any other day off is still a catch-up.
    expect(catchUpKind(four, thisWeek(['mon', 'tue']), dayOf(0, 'wed', 9))).toBe('catch-up');
  });

  it('counts the sessions still to come at how often they are made', () => {
    // Wednesday trained most weeks in Tuesday's place, and Friday's session made or not.
    const wednesday = dayOf(0, 'wed', 9);
    const moved = (days: Weekday[]) => [
      ...weekOf(5, TICKED),
      ...weeksOf([1, 2, 3, 4], days),
      ...weekOf(0, ['mon']),
    ];
    // Monday done, Thursday and Friday to come: three of four, and today's is the fourth.
    expect(own(moved(['mon', 'wed', 'thu', 'fri']), four, wednesday)).toBe(true);
    // Monday and Tuesday done, Thursday and Friday sure to come: the week is whole without today.
    const extra = [
      ...weekOf(5, TICKED),
      ...weeksOf([1, 2, 3, 4], ['mon', 'tue', 'wed', 'thu', 'fri']),
      ...weekOf(0, ['mon', 'tue']),
    ];
    expect(own(extra, four, wednesday)).toBe(false);
    // Friday never made: one is open after all.
    const seldom = [
      ...weekOf(5, TICKED),
      ...weeksOf([1, 2, 3, 4], ['mon', 'tue', 'wed']),
      ...weekOf(0, ['mon', 'tue']),
    ];
    expect(own(seldom, four, wednesday)).toBe(true);
    // Thursday or Friday made, never both: two days to come, and one session.
    const either = [
      ...weekOf(5, TICKED),
      ...weeksOf([2, 4], ['mon', 'tue', 'wed', 'thu']),
      ...weeksOf([1, 3], ['mon', 'tue', 'wed', 'fri']),
      ...weekOf(0, ['mon', 'tue']),
    ];
    expect(daysPlanned(four, either, wednesday)).toEqual(TICKED);
    expect(own(either, four, wednesday)).toBe(true);
    // Saturday theirs too, in Monday's place, and Monday trained as well: one session is open for the
    // two of them, and the first to come has it.
    expect(own(moved(['wed', 'thu', 'fri', 'sat']), four, wednesday)).toBe(true);
  });

  describe('has a session of the week once, not beside the day it stands in for', () => {
    /** Friday's session made on Saturday most weeks, and this week's days so far. */
    const toCome = (days: Weekday[], today: Weekday, hour = 9) =>
      daysToCome(four, thisWeek(days), dayOf(0, today, hour));

    it('is still to come while one is open for it', () => {
      expect(toCome([], 'mon')).toEqual(['tue', 'thu', 'sat']);
      expect(toCome(['mon', 'tue'], 'thu')).toEqual(['sat']);
      // Friday's session is today's, or made: four are the week's, and Saturday has none.
      expect(toCome(['mon', 'tue', 'thu'], 'fri')).toEqual([]);
      expect(toCome(['mon', 'tue', 'thu', 'fri'], 'fri', 20)).toEqual([]);
      expect(own(thisWeek(['mon', 'tue', 'thu', 'fri']))).toBe(false);
      // Two missed before it: Friday's and Saturday's both.
      expect(toCome(['mon'], 'fri')).toEqual(['sat']);
      expect(own(thisWeek(['mon', 'fri']))).toBe(true);
      // A session made on a day off: the week is whole with Thursday's, as Saturday reads it too.
      expect(toCome(['mon', 'tue', 'wed'], 'thu')).toEqual([]);
      expect(own(thisWeek(['mon', 'tue', 'wed', 'thu']))).toBe(false);
      // The app's own catch-up there is none of the week's, as a ticked Friday would have its session.
      for (const templateId of Object.values(CATCH_UP_TEMPLATE_IDS)) {
        const extra = weekOf(0, ['wed']).map((record) => ({ ...record, templateId }));
        const withExtra = (days: Weekday[]) => [...regular, ...weekOf(0, days), ...extra];
        const thursday = dayOf(0, 'thu', 9);
        expect(daysToCome(four, withExtra(['mon', 'tue']), thursday)).toEqual(['sat']);
        expect(own(withExtra(['mon', 'tue', 'thu']))).toBe(true);
      }
    });

    it('goes to the first of two of them, and to the other where the first was missed', () => {
      const late = (days: Weekday[], today: Weekday) => {
        const history = [
          ...weekOf(5, TICKED),
          ...weeksOf([1, 2, 3, 4], ['wed', 'thu', 'fri', 'sat']),
          ...weekOf(0, days),
        ];
        const now = dayOf(0, today, 9);
        return { today: own(history, four, now), later: daysToCome(four, history, now) };
      };
      expect(late(['mon'], 'wed')).toEqual({ today: true, later: ['thu', 'fri'] });
      expect(late(['mon'], 'thu').later).toEqual(['fri', 'sat']);
      expect(late(['mon', 'thu', 'fri'], 'sat').today).toBe(true);
      expect(late(['mon', 'wed', 'thu', 'fri'], 'sat').today).toBe(false);
      expect(late([], 'wed')).toEqual({ today: true, later: ['thu', 'fri', 'sat'] });
    });

    it('in what the week still holds, and on the days Plan shows', () => {
      const friday = dayOf(0, 'fri', 9);
      const history = thisWeek(['mon', 'tue', 'thu']);
      const week = weekModel({ profile: four, location: gym, history, now: friday });
      expect(week.sessionsAhead).toBe(1);
      const shown = (log: WorkoutRecord[], now: string) =>
        plannedWorkouts(four, gym, log, now).map(({ weekday }) => weekday);
      expect(shown(history, friday)).toEqual(['fri', 'mon', 'tue', 'thu']);
      // Tuesday made this week, Wednesday stands in for it in the next as before.
      const wednesdays = [
        ...weekOf(5, TICKED),
        ...weeksOf([1, 2, 3, 4], ['mon', 'wed', 'thu', 'fri']),
        ...weekOf(0, ['mon', 'tue']),
      ];
      expect(shown(wednesdays, dayOf(0, 'wed', 9))).toEqual(['thu', 'fri', 'mon']);
      expect(shown(wednesdays, dayOf(0, 'thu', 9))).toEqual(['thu', 'fri', 'mon', 'wed']);
    });
  });

  it('is not read of a ticked day, or once it is forgotten', () => {
    expect(own(thisWeek(['mon', 'tue', 'thu']), four, dayOf(0, 'fri', 9))).toBe(false);
    const forgotten = { attendance: dayOf(1, 'mon') };
    const open = thisWeek(['mon', 'tue', 'thu']);
    expect(standsIn(four, open, saturday, forgotten)).toBe(false);
    expect(catchUpKind(four, open, saturday, forgotten)).toBe('catch-up');
  });

  it('takes the place of the ticked day they no longer train, the nearest one', () => {
    const moved = (days: Weekday[], ticked: Weekday[] = TICKED) => {
      const profile = withDays(ticked);
      const history = [...weekOf(5, ticked), ...weeksOf([1, 2, 3, 4], days)];
      const own = ownDays(attendedWeeks(history, profile, MONDAY), profile);
      return { own, days: daysPlanned(profile, history, MONDAY), said: ownDaysText(own) };
    };
    expect(moved(SATURDAYS)).toEqual({
      own: [{ day: 'sat', instead: 'fri' }],
      days: ['mon', 'tue', 'thu', 'sat'],
      said: 'Planned on Sat in place of Fri, as you train most weeks.',
    });
    // Two days gone, and one other: the nearest of the two, the other stays, less likely.
    expect(moved(['mon', 'tue', 'sat']).days).toEqual(['mon', 'tue', 'thu', 'sat']);
    // As near to either side: the earlier, a session made a day late.
    expect(moved(['mon', 'thu'], ['mon', 'wed', 'fri']).days).toEqual(['mon', 'thu', 'fri']);
    // Two of them, each its own.
    expect(moved(['tue', 'sat'], ['mon', 'thu'])).toMatchObject({
      days: ['tue', 'sat'],
      said: 'Planned on Tue and Sat in place of Mon and Thu, as you train most weeks.',
    });
    // Both nearest to the same one: it goes to the first, the other gets the next nearest.
    expect(moved(['tue', 'wed'], ['mon', 'fri']).days).toEqual(['tue', 'wed']);
    // Every ticked day trained too: a day more, not another one.
    expect(moved([...TICKED, 'sat'])).toEqual({
      own: [{ day: 'sat', instead: null }],
      days: TICKED,
      said: null,
    });
    // A ticked day missed one week in two is still theirs.
    const half = [
      ...weekOf(5, TICKED),
      ...weeksOf([1, 3], SATURDAYS),
      ...weeksOf([2, 4], [...TICKED, 'sat']),
    ];
    expect(daysPlanned(four, half, MONDAY)).toEqual(TICKED);
    // Nor is any day another's before they are read, or once they are forgotten.
    expect(daysPlanned(four, [], MONDAY)).toEqual(TICKED);
    expect(daysPlanned(four, regular, MONDAY, { attendance: dayOf(1, 'mon') })).toEqual(TICKED);
  });

  describe('is planned as a ticked one', () => {
    const WEDNESDAYS: Weekday[] = ['mon', 'wed', 'thu', 'fri'];
    const asTicked = withDays(WEDNESDAYS);
    const history = [...weekOf(5, TICKED), ...weeksOf([1, 2, 3, 4], WEDNESDAYS)];
    const wednesday = dayOf(0, 'wed', 9);

    it('in the week ahead, from Monday on, where the other was', () => {
      const days = (profile: UserProfile) =>
        plannedWorkouts(profile, gym, history, MONDAY).map((day) => ({
          weekday: day.weekday,
          lifts: allEntries(day.workout.blocks).map((entry) => entry.exerciseId),
        }));
      expect(days(four).map((day) => day.weekday)).toEqual(WEDNESDAYS);
      expect(days(four)).toEqual(days(asTicked));
    });

    it('on the day itself, and the days after keep what it showed', () => {
      const monday = plannedWorkouts(four, gym, history, MONDAY)[0]!;
      const before = [...history, liftedAsPlanned(MONDAY, monday.workout)];
      const shown = planWeek(four, gym, before, wednesday);
      expect(shown[0]).toMatchObject({ weekday: 'wed', today: true });
      expect(shown.map((day) => day.weekday)).toEqual(['wed', 'thu', 'fri', 'mon']);
      const today = plannedWorkouts(four, gym, before, wednesday)[0]!;
      const after = planWeek(
        four,
        gym,
        [...before, liftedAsPlanned(wednesday, today.workout)],
        dayOf(0, 'wed', 20),
      );
      // Read without it, Thursday showed Wednesday's session a second time.
      expect(after.slice(0, 3).map(({ weekday, title }) => [weekday, title])).toEqual(
        shown.slice(1).map(({ weekday, title }) => [weekday, title]),
      );
    });

    it('in what the week still holds, and in the weeks after it', () => {
      const thisMonday = [...history, ...weekOf(0, ['mon'])];
      const week = (profile: UserProfile) =>
        weekModel({ profile, location: gym, history: thisMonday, now: wednesday });
      expect(week(four).sessionsAhead).toBe(3);
      expect(week(four).muscles).toEqual(week(asTicked).muscles);
      // Saturday in Tuesday's place, read on the Wednesday between: three to come, not two.
      const late = [
        ...weekOf(5, TICKED),
        ...weeksOf([1, 2, 3, 4], ['mon', 'thu', 'fri', 'sat']),
        ...weekOf(0, ['mon']),
      ];
      expect(
        weekModel({ profile: four, location: gym, history: late, now: wednesday }).sessionsAhead,
      ).toBe(3);
      const ahead = (profile: UserProfile) => {
        const steps = setsAhead({ profile, location: gym, history, now: MONDAY }, 1);
        let step = steps.next();
        while (!step.done) step = steps.next();
        return step.value;
      };
      expect(ahead(four)).toEqual(ahead(asTicked));
    });

    it('for the lift to push, and where a deload starts', () => {
      expect(sessionDaysAhead(four, history, MONDAY, null)).toEqual([2, 3, 4]);
      expect(daysToNextSession(four, history, MONDAY, null)).toBe(2);
      // From Friday on, next week's days, as they come most weeks.
      const friday = dayOf(0, 'fri', 9);
      const late = [...history, ...weekOf(0, ['mon', 'wed', 'thu'])];
      expect(sessionDaysAhead(four, late, friday, null)).toEqual([3, 5, 6]);
      const tired = { ...interpretFatigue([], MONDAY), score: 5, hardRatings: 2 };
      const starts = (attendance?: string) =>
        recommendDeload(history, tired, four, MONDAY, attendance ? { attendance } : null).window
          ?.startsAt;
      expect(starts()).toBe(startOfLocalDay(wednesday));
      // Forgotten, the next is the day ticked.
      const forgotten = { attendance: MONDAY };
      expect(sessionDaysAhead(four, history, MONDAY, forgotten)).toEqual([1, 3, 4]);
      expect(daysToNextSession(four, history, MONDAY, forgotten)).toBe(1);
      expect(starts(MONDAY)).toBe(startOfLocalDay(dayOf(0, 'tue')));
    });

    it('in what a physique’s sets today must leave rested', () => {
      const ticked: Weekday[] = ['mon', 'wed', 'fri'];
      const trained: Weekday[] = ['mon', 'tue', 'fri'];
      const profile = withPhysiqueGoal(onDays(lifter(), ticked), 'custom', [
        'rear-delts',
        'calves',
      ]);
      let log: WorkoutRecord[] = [];
      const planOf = (who: UserProfile, now: string, attendance?: string) =>
        generateWorkout({
          profile: who,
          location: GYM,
          history: log,
          now,
          duration: 'default',
          resets: attendance ? { id: 'learned-resets', attendance } : null,
          constraints: { carry: needToday(who, log, now) },
        });
      const day = (week: number, weekday: Weekday) =>
        clockAt(7 + 7 * week + WEEKDAYS.indexOf(weekday), 17);
      for (const week of [0, 1, 2, 3, 4]) {
        for (const weekday of week === 0 ? ticked : trained) {
          const now = day(week, weekday);
          const workout = planOf(profile, now);
          log = [...log, { ...plannedRecord(now, workout), completedAt: endOf(now, workout) }];
        }
      }
      const lifts = (who: UserProfile, attendance?: string) =>
        allEntries(planOf(who, day(5, 'mon'), attendance).blocks).map((entry) => [
          entry.exerciseId,
          entry.sets.filter((set) => set.kind === 'working').length,
        ]);
      // Read on Wednesday, a set for the rear delts was left out that Tuesday has room for.
      const own = lifts(profile);
      expect(own).toEqual(lifts(onDays(profile, trained)));
      expect(lifts(profile, day(5, 'mon'))).not.toEqual(own);
    });

    it('with the split’s order read again where the week’s has no session for it', () => {
      // A day more of theirs, Thursday's session or Friday's never made: today has one after all.
      const weeks = [
        ...weekOf(5, TICKED),
        ...weeksOf([2, 4], ['mon', 'tue', 'wed', 'thu']),
        ...weeksOf([1, 3], ['mon', 'tue', 'wed', 'fri']),
      ];
      const { workout } = plannedWorkouts(four, gym, weeksOf([5], TICKED), MONDAY)[0]!;
      const order = {
        days: TICKED.map((day) => ({
          day: dayOf(0, day).slice(0, 10),
          templateId: workout.templateId!,
          was: workout.templateId!,
        })),
        spared: [],
        fewer: [],
        schedule: 'mon,tue,thu,fri/4',
      };
      const [monday, tuesday] = [MONDAY, dayOf(0, 'tue', 9)].map((day) => ({
        ...liftedAsPlanned(day, workout),
        splitOrder: order,
      }));
      const held = (now: string) =>
        splitOrder({
          profile: four,
          location: gym,
          history: [...weeks, monday!, ...(now > tuesday!.startedAt ? [tuesday!] : [])],
          now,
        });
      expect(held(dayOf(0, 'tue', 8))).toEqual(order);
      expect(held(wednesday)).not.toEqual(order);
    });
  });

  it('leaves a second workout on it as it is', () => {
    const trained = [
      ...thisWeek(['mon', 'tue', 'thu']),
      session(dayOf(0, 'sat', 7), [['back-squat', 3]]),
    ];
    expect(catchUpKind(four, trained, dayOf(0, 'sat', 18))).toBe('second');
  });
});
