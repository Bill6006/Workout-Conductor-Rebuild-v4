import { describe, expect, it, vi } from 'vitest';
import { MUSCLE_IDS, type MuscleId } from '../../catalog/muscles/muscles';
import { addLocalDays, localDayKey } from '../../core/time/localDate';
import type { UserProfile, Weekday } from '../../core/validation/profile';
import {
  GYM,
  averageSets,
  lifter,
  onDays,
  plannedWeeks,
  withPhysiqueGoal,
} from '../../test/physiqueWeeks';
import { allEntries, type DurationChoice, type GeneratedWorkout } from '../workout/types';
import { attendedWeeks } from './attendance';
import { sessionOffsets } from './weeklyPlan';
import {
  WEEKS_READ,
  sessionsAhead,
  setsAhead,
  weekReadAt,
  type WeeksAheadInput,
  type WeeklySets,
} from './weeksAhead';

vi.mock('./attendance', async (original) => {
  const real = await original<typeof import('./attendance')>();
  return { ...real, attendedWeeks: vi.fn(real.attendedWeeks) };
});

/**
 * What the lifter's own plan gives each muscle a week (docs/research/physique-delivery.md): the next
 * weeks planned and trained as the app plans them, read for the Physique goal's card. Synthetic data.
 */

const taper = withPhysiqueGoal(lifter(), 'v-taper');
const from = (profile: UserProfile, history: WeeksAheadInput['history'], now: string) => ({
  profile,
  location: GYM,
  history,
  now,
});

/** The reading run to its end, with how often it stopped on the way. */
function read(input: WeeksAheadInput, weeks?: number) {
  const steps = setsAhead(input, weeks);
  let stops = 0;
  for (;;) {
    const step = steps.next();
    if (step.done) return { sets: step.value, stops };
    stops += 1;
  }
}
/** It stops three times for each session it plans: after the order, the need, and the one before. */
const sessionsIn = (input: WeeksAheadInput, weeks?: number) => read(input, weeks).stops / 3;

/** What a week is read at: so many sessions of the four, on these days, each at its full length. */
const usual = (made: number, days: Weekday[]) => ({
  made,
  of: 4,
  days: days.map((day) => ({ day, minutes: 60 })),
});

/** Weeks of a lifter who makes only some of their days, Monday 0, and the Monday after them. */
function weeksMade(
  count: number,
  makes: (day: number, week: number) => boolean,
  lengthOf?: (day: number) => DurationChoice,
) {
  const made = plannedWeeks(taper, count, [], 0, GYM, undefined, makes, lengthOf);
  const [first] = made.days;
  return { ...made, next: addLocalDays(first!.now, 7 * count) };
}

describe('the sets a week the lifter’s own plan gives', () => {
  it('are the next three whole weeks’ average, each day planned and trained as the app plans it', () => {
    expect(WEEKS_READ).toBe(3);
    const weeks = plannedWeeks(taper, 7);
    const monday = weeks.days.find((day) => day.week === 3)!;
    const { sets } = read(from(taper, monday.before, monday.now));
    // The week under way is trained and not read: next Monday's is the first.
    const ahead = weeks.days.filter((day) => day.week >= 4);
    const same = Object.fromEntries(
      MUSCLE_IDS.map((muscle) => [muscle, averageSets(ahead, muscle)]),
    ) as WeeklySets;
    for (const muscle of MUSCLE_IDS) expect(sets![muscle], muscle).toBeCloseTo(same[muscle], 10);
    expect(sets!['side-delts']).toBeGreaterThan(5);
  });

  it('keep the split’s sessions in the order the app moves them to', () => {
    // On five days it moves one: in the rotation's own order the upper chest read three sets more.
    const five = onDays(taper, ['mon', 'tue', 'wed', 'fri', 'sat']);
    const { days } = plannedWeeks(five, 3);
    const monday = days.find((day) => day.week === 1)!;
    const { sets } = read(from(five, monday.before, monday.now), 1);
    const ahead = days.filter((day) => day.week === 2);
    expect(sets!['upper-chest']).toBeCloseTo(averageSets(ahead, 'upper-chest'), 10);
    expect(sets!['front-delts']).toBeCloseTo(averageSets(ahead, 'front-delts'), 10);
  });

  it('count a set as the week does: one directly, a half for a muscle that assists', () => {
    const { sets } = read(from(taper, [], plannedWeeks(taper, 1).days[0]!.now), 1);
    const halves = MUSCLE_IDS.filter((muscle: MuscleId) => sets![muscle] % 1 === 0.5);
    expect(halves.length).toBeGreaterThan(0);
    expect(MUSCLE_IDS.every((muscle) => (sets![muscle] * 2) % 1 === 0)).toBe(true);
  });

  it('are none for a lifter with no day ticked', () => {
    const { sets, stops } = read(from(onDays(taper, []), [], plannedWeeks(taper, 1).days[0]!.now));
    expect(sets).toBeNull();
    expect(stops).toBe(0);
  });

  it('train each week’s days once: today’s own workout done is not planned again', () => {
    const { days, history } = plannedWeeks(taper, 1);
    const [monday, tuesday] = days;
    // Four days a week: this week's four and three weeks of four.
    expect(sessionsIn(from(taper, [], monday!.now))).toBe(16);
    const trained = read(from(taper, tuesday!.before, monday!.now));
    expect(trained.stops / 3).toBe(15);
    // The days left are the later ones, as they are the morning after.
    expect(trained).toEqual(read(from(taper, tuesday!.before, tuesday!.now)));
    // On the week's last day, all of it trained, the three weeks alone are left.
    expect(sessionsIn(from(taper, history, days[days.length - 1]!.now))).toBe(12);
  });

  it('hold the sessions the lifter’s weeks usually do, the split going on from the last one made', () => {
    // Monday, Tuesday and Thursday trained and Friday never, for nine weeks: three a week.
    const seldom = weeksMade(9, (day) => day !== 4);
    const { sets, stops } = read(from(taper, seldom.history, seldom.next));
    expect(weekReadAt(from(taper, seldom.history, seldom.next))).toEqual(
      usual(3, ['mon', 'tue', 'thu']),
    );
    // This week's three and three weeks of three; and as those nine weeks went on giving.
    expect(stops / 3).toBe(12);
    const made = weeksMade(13, (day) => day !== 4);
    const ahead = made.days.filter((day) => day.week >= 10);
    for (const muscle of MUSCLE_IDS)
      expect(sets![muscle], muscle).toBeCloseTo(averageSets(ahead, muscle), 10);
    // Every session of it, for a lifter who makes them all.
    const kept = weeksMade(4, () => true);
    expect(weekReadAt(from(taper, kept.history, kept.next))).toEqual(
      usual(4, ['mon', 'tue', 'thu', 'fri']),
    );
    expect(sessionsIn(from(taper, kept.history, kept.next))).toBe(16);
  });

  it('read how often the lifter trains from their log alone, never from the weeks they plan', () => {
    const seldom = weeksMade(4, (day) => day !== 4);
    vi.mocked(attendedWeeks).mockClear();
    read(from(taper, seldom.history, seldom.next));
    const logs = vi.mocked(attendedWeeks).mock.calls.map(([history]) => history.length);
    expect(new Set(logs)).toEqual(new Set([seldom.history.length]));
  });

  it('hold three sessions and four by turns for a lifter who makes a half more than three', () => {
    // The last session made every other week.
    const by = weeksMade(9, (day, week) => day !== 4 || week % 2 === 0);
    expect(weekReadAt(from(taper, by.history, by.next))).toEqual(
      usual(3.5, ['mon', 'tue', 'thu', 'fri']),
    );
    // This week's four, then four, three and four.
    expect(sessionsIn(from(taper, by.history, by.next))).toBe(15);
  });

  it('read each day at the length the lifter trains it, not at the one planned', () => {
    // Fridays cut to 45 minutes, for nine weeks: read at the full hour, the card said more than they gave.
    const cut = (day: number): DurationChoice => (day === 4 ? 45 : 'default');
    const nine = weeksMade(9, () => true, cut);
    const input = from(taper, nine.history, nine.next);
    expect(weekReadAt(input)).toEqual({
      ...usual(4, ['mon', 'tue', 'thu']),
      days: [...usual(4, ['mon', 'tue', 'thu']).days, { day: 'fri', minutes: 45 }],
    });
    const { sets } = read(input);
    const ahead = weeksMade(13, () => true, cut).days.filter((day) => day.week >= 10);
    for (const muscle of MUSCLE_IDS)
      expect(sets![muscle], muscle).toBeCloseTo(averageSets(ahead, muscle), 10);
  });

  it('leave out the days the lifter misses, and not the last ones of the week', () => {
    // Monday never made: the week is Tuesday, Thursday and Friday, each as it is trained.
    const never = weeksMade(9, (day) => day !== 0);
    const input = from(taper, never.history, never.next);
    expect(weekReadAt(input)).toEqual(usual(3, ['tue', 'thu', 'fri']));
    const { sets } = read(input);
    const ahead = weeksMade(13, (day) => day !== 0).days.filter((day) => day.week >= 10);
    for (const muscle of MUSCLE_IDS)
      expect(sets![muscle], muscle).toBeCloseTo(averageSets(ahead, muscle), 10);
  });

  /** Eight weeks of the four days, and of Saturdays too: the Tuesday's lifts again, as an extra workout. */
  const besides = () => {
    const { history, days, next } = weeksMade(8, () => true);
    const saturdays = days
      .filter(({ day }) => day === 1)
      .map(({ now, week }) => {
        const record = history.find(({ startedAt }) => startedAt === now)!;
        const at = addLocalDays(now, 4);
        const minutes = Date.parse(record.completedAt!) - Date.parse(now);
        return {
          ...record,
          id: `saturday-${week}`,
          templateId: 'catch-up',
          startedAt: at,
          completedAt: new Date(Date.parse(at) + minutes).toISOString(),
        };
      });
    const all = [...history, ...saturdays].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    return { history, all, next };
  };
  const total = (sets: WeeklySets | null) => MUSCLE_IDS.reduce((sum, m) => sum + sets![m], 0);

  it('hold a day trained most weeks besides', () => {
    const { history, all, next } = besides();
    const input = from(taper, all, next);
    expect(weekReadAt(input)).toEqual({
      ...usual(5, []),
      days: [...usual(4, ['mon', 'tue', 'thu', 'fri']).days, { day: 'sat', minutes: null }],
    });
    // Five a week, with more sets than the four planned give.
    const { sets, stops } = read(input);
    expect(stops / 3).toBe(20);
    expect(total(sets)).toBeGreaterThan(total(read(from(taper, history, next)).sets));
  });

  it('give a day besides the catch-up it has, not one session more of the split', () => {
    const { all, next } = besides();
    const five = onDays(taper, ['mon', 'tue', 'thu', 'fri', 'sat']);
    const [own, ticked] = [taper, five].map((profile) => read(from(profile, all, next)));
    expect(own!.stops).toBe(ticked!.stops);
    expect(total(own!.sets)).toBeLessThan(total(ticked!.sets));
  });

  it('train no more sessions a week than the lifter means to, however many days are ticked', () => {
    const FIVE: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri'];
    const five = onDays(taper, FIVE);
    const three = { ...five, schedule: { ...five.schedule, weeklyFrequency: 3 } } as UserProfile;
    const { now } = plannedWeeks(taper, 1).days[0]!;
    expect(sessionsIn(from(five, [], now), 1)).toBe(10);
    expect(sessionsIn(from(three, [], now), 1)).toBe(6);
  });
});

describe('the days of the week ahead', () => {
  it('begin with today, until something is trained on it', () => {
    const { days, history } = plannedWeeks(taper, 1);
    const [monday, tuesday] = days;
    const from = (now: string, log = history) => sessionOffsets(taper, log, now);
    expect(from(monday!.now, [])).toEqual([0, 1, 3, 4]);
    expect(from(monday!.now, tuesday!.before)).toEqual([1, 3, 4]);
    // Three a week of the five ticked: the one trained is none of the three to come.
    const five = onDays(taper, ['mon', 'tue', 'wed', 'thu', 'fri']);
    const three = { ...five, schedule: { ...five.schedule, weeklyFrequency: 3 } } as UserProfile;
    expect(sessionOffsets(three, tuesday!.before, monday!.now)).toEqual([1, 2, 3]);
  });
});

/** Each lift of a day with its working sets, and what the physique changed of it, or why nothing. */
const planOf = (workout: GeneratedWorkout) => ({
  lifts: allEntries(workout.blocks).map(
    ({ exerciseId, sets }) =>
      `${exerciseId} ${sets.filter((set) => set.kind === 'working').length} x ${sets[0]?.targetReps.join('-')}`,
  ),
  shift: workout.physiqueShift ?? null,
  still: workout.physiqueStill ?? null,
});

describe('the sessions of the week ahead', () => {
  const ahead = (...input: Parameters<typeof sessionsAhead>) => {
    const steps = sessionsAhead(...input);
    for (let stops = 0; ; stops += 1) {
      const step = steps.next();
      if (step.done) return { sessions: step.value, stops };
    }
  };
  const PHYSIQUES: UserProfile[] = [
    taper,
    withPhysiqueGoal(lifter(), 'upper-body'),
    withPhysiqueGoal(lifter(), 'lower-body'),
    { ...lifter(), physique: { goal: 'custom', emphasis: ['rear-delts', 'calves'] } },
  ];

  it.each(PHYSIQUES.map((profile) => [profile.physique!.goal, profile] as const))(
    'are the ones the app plans when their days come, with what the %s goal changes of each',
    (_goal, profile) => {
      const { days } = plannedWeeks(profile, 5);
      const monday = days.findIndex((day) => day.week === 4);
      const { before, now, workout, constraints } = days[monday]!;
      const came = days.slice(monday + 1);
      const today = { workout, order: constraints.splitOrder ?? null, length: 'default' as const };
      const { sessions, stops } = ahead(from(profile, before, now), today);
      expect(sessions.map(({ at }) => localDayKey(at))).toEqual(
        came.map((day) => localDayKey(day.now)),
      );
      expect(sessions.map((session) => planOf(session.workout))).toEqual(
        came.map((day) => planOf(day.workout)),
      );
      // Each says what the goal changed of it or why it changed nothing, and never both.
      for (const { workout: one } of sessions)
        expect(Boolean(one.physiqueShift) !== Boolean(one.physiqueStill)).toBe(true);
      // Between the readings of each day the screen that asks goes on.
      expect(stops).toBe(3 * sessions.length);
    },
  );

  it('go on from today’s workout as it stands, and are Plan’s days', () => {
    const { days } = plannedWeeks(taper, 5);
    const { before, now, workout } = days.find((day) => day.week === 4)!;
    const input = from(taper, before, now);
    const today = { workout, order: null, length: 'default' as const };
    const { sessions } = ahead(input, today);
    expect(sessions.map(({ at }) => localDayKey(at))).toEqual(
      sessionOffsets(taper, before, now)
        .filter((offset) => offset > 0)
        .map((offset) => localDayKey(addLocalDays(now, offset))),
    );
    // A day off the plan has none to take as trained: the sessions after it are planned from the log.
    const [first] = ahead(input).sessions;
    expect(planOf(first!.workout)).not.toEqual(planOf(sessions[0]!.workout));
  });
});
