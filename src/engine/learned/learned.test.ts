import { describe, expect, it } from 'vitest';
import type { Joint } from '../../catalog/exercises/exerciseSchema';
import { createDefaultProfile } from '../../core/validation/profile';
import type { LoggedExercise, WorkoutRecord } from '../../core/validation/workoutRecord';
import { RECORD_NOW } from '../../test/records';
import { emptyDeclines, recordDecline } from '../coach/coachConductor';
import { overrideBias } from '../progression/overrides';
import { recommendNextTarget } from '../progression/progression';
import { withoutOwnBefore } from '../progression/ownSettings';
import { prescribe } from '../progression/roles';
import { requireExercise } from '../../catalog/exercises/catalog';
import { declineName, learnedSections, learnedSummary } from './learned';
import { withSwap, type LastingSwap } from '../planning/lastingSwaps';
import {
  LEARNED_RESETS_ID,
  emptyResets,
  mergeResets,
  parseResets,
  withReset,
  withWantedBack,
} from './resets';

/**
 * Maintenance 27, the owner's item 47: what the app has learned, each value with what it is read
 * from and a reset; a reset makes each learner read only what is logged after it.
 */

const DAY = 86_400_000;
const profile = createDefaultProfile(RECORD_NOW);
const at = (days: number) => new Date(Date.parse(RECORD_NOW) - days * DAY).toISOString();
const BENCH = 'barbell-bench-press';

/** A bench session `days` ago whose first set was `weight` against a target of 185. */
function bench(days: number, weight: number, extra: Partial<WorkoutRecord> = {}): WorkoutRecord {
  return {
    id: `w-${days}`,
    startedAt: at(days),
    completedAt: at(days),
    locationId: 'gym',
    templateId: 'push-arms',
    endedEarly: false,
    rating: null,
    skippedExerciseIds: [],
    painJoints: [],
    readiness: null,
    prs: [],
    entries: [
      {
        exerciseId: BENCH,
        sets: [
          {
            kind: 'working' as const,
            reps: 5,
            weight,
            rir: 2,
            completed: true,
            targetReps: [4, 6] as [number, number],
            targetWeight: 185,
            targetRir: 2,
          },
        ],
      },
    ],
    ...extra,
  };
}

const shortDay = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/** A reserve check on a cable curl `days` ago: `stop` reps at `judged`, `total` in all. */
function check(days: number, stop: number, judged: number, total: number): WorkoutRecord {
  return {
    ...bench(days, 185),
    id: `w-check-${days}`,
    entries: [
      {
        exerciseId: 'cable-curl',
        sets: [
          {
            kind: 'working' as const,
            reps: stop,
            weight: 40,
            rir: judged,
            completed: true,
            loggedAt: at(days),
            reserveCheck: { total, style: 'hybrid' },
          },
        ],
      },
    ],
  };
}

/** A session `days` ago of one exercise, with a pain report on it at `joint`. */
function painDay(days: number, done: string, joint?: Joint): WorkoutRecord {
  return {
    ...bench(days, 185),
    entries: [
      {
        exerciseId: done,
        sets: [{ kind: 'working' as const, reps: 8, weight: 100, rir: 2, completed: true }],
      },
    ],
    ...(joint ? { painJoints: [joint], painReports: [{ exerciseId: done, joint }] } : {}),
  };
}

const painHistory = () => [
  painDay(21, BENCH, 'shoulder'),
  painDay(17, 'dumbbell-bench-press'),
  painDay(14, BENCH, 'shoulder'),
  painDay(10, 'dumbbell-bench-press'),
  painDay(7, BENCH, 'shoulder'),
];

/** Four sessions above the suggested weight: the habit steps the target up. */
const above = [bench(12, 195), bench(9, 195), bench(5, 195), bench(2, 195)];

describe('the resets', () => {
  it('read back, a time that does not read dropped', () => {
    expect(
      parseResets({ id: LEARNED_RESETS_ID, habit: RECORD_NOW, curves: 'soon', pain: 5 }),
    ).toEqual({
      id: LEARNED_RESETS_ID,
      habit: RECORD_NOW,
    });
    expect(parseResets(null)).toEqual(emptyResets());
    expect(withReset(emptyResets(), 'reserve', RECORD_NOW)).toEqual({
      id: LEARNED_RESETS_ID,
      reserve: RECORD_NOW,
    });
  });

  it('keep a field this copy does not know, and merge two records by the later reset', () => {
    // A field a newer copy writes (pace was one until Maintenance 28 made it this copy's own).
    const newer = parseResets({ id: LEARNED_RESETS_ID, habit: RECORD_NOW, tempo: at(3) });
    expect((newer as Record<string, unknown>).tempo).toBe(at(3));
    expect(withReset(newer, 'curves', RECORD_NOW)).toEqual({
      id: LEARNED_RESETS_ID,
      habit: RECORD_NOW,
      tempo: at(3),
      curves: RECORD_NOW,
    });
    expect(
      mergeResets(
        { id: LEARNED_RESETS_ID, habit: at(5), pain: at(2) },
        { id: LEARNED_RESETS_ID, habit: at(1) },
      ),
    ).toEqual({ id: LEARNED_RESETS_ID, habit: at(1), pain: at(2) });
    expect(
      mergeResets({ id: LEARNED_RESETS_ID, habit: at(1) }, { id: LEARNED_RESETS_ID, habit: at(5) })
        .habit,
    ).toBe(at(1));
    // A field this copy never writes is the saved one's: the one shown may be older.
    const fromNewer = (tempo: string) =>
      ({ id: LEARNED_RESETS_ID, tempo }) as unknown as Parameters<typeof mergeResets>[0];
    expect((mergeResets(fromNewer(at(5)), fromNewer(at(1))) as Record<string, unknown>).tempo).toBe(
      at(5),
    );
  });
});

describe('the habit after a reset', () => {
  it('reads only sessions after it', () => {
    expect(overrideBias(above, BENCH, 5).steps).toBe(1);
    expect(overrideBias(above, BENCH, 5, at(6)).steps).toBe(0);
  });

  it("moves the lift's target only before it", () => {
    const exercise = requireExercise(BENCH);
    const input = {
      exercise,
      role: 'primary-strength' as const,
      prescription: prescribe(exercise, 'primary-strength', profile),
      history: above,
      profile,
      now: RECORD_NOW,
    };
    const habit = (target: ReturnType<typeof recommendNextTarget>) =>
      target.evidence.some((line) => line.endsWith('the target steps up to meet you.'));
    expect(habit(recommendNextTarget(input))).toBe(true);
    expect(habit(recommendNextTarget({ ...input, resets: { habit: at(1) } }))).toBe(false);
  });
});

describe('a lift wanted back', () => {
  const wanted = (times: Record<string, unknown>) =>
    parseResets({ id: LEARNED_RESETS_ID, wantedBack: times }).wantedBack;

  it('keeps when each was, and drops what does not read', () => {
    expect(withWantedBack(emptyResets(), BENCH, at(1)).wantedBack).toEqual({ [BENCH]: at(1) });
    const two = withWantedBack(withWantedBack(emptyResets(), BENCH, at(5)), 'chin-up', at(1));
    expect(two.wantedBack).toEqual({ [BENCH]: at(5), 'chin-up': at(1) });
    expect(withWantedBack(two, BENCH, at(0)).wantedBack?.[BENCH]).toBe(at(0));
    expect(wanted({ [BENCH]: at(1), 'chin-up': 'soon', 'cable-fly': 5 })).toEqual({
      [BENCH]: at(1),
    });
    expect(parseResets({ id: LEARNED_RESETS_ID, wantedBack: 'all' })).toEqual(emptyResets());
    expect(parseResets({ id: LEARNED_RESETS_ID, wantedBack: null })).toEqual(emptyResets());
  });

  it('is the later of two records’ times, lift by lift', () => {
    const of = (times: Record<string, string>) => ({ ...emptyResets(), wantedBack: times });
    const merged = mergeResets(
      of({ [BENCH]: at(5), 'chin-up': at(1) }),
      of({ [BENCH]: at(2), 'cable-fly': at(3) }),
    );
    expect(merged.wantedBack).toEqual({
      [BENCH]: at(2),
      'chin-up': at(1),
      'cable-fly': at(3),
    });
    expect(mergeResets(emptyResets(), of({ [BENCH]: at(2) })).wantedBack).toEqual({
      [BENCH]: at(2),
    });
    expect(mergeResets(of({ [BENCH]: at(2) }), emptyResets()).wantedBack).toEqual({
      [BENCH]: at(2),
    });
  });

  it('was turned away by none of its workouts up to then, and by those after', () => {
    const away = (days: number): WorkoutRecord => ({
      ...bench(days, 185),
      turnedAway: [
        { exerciseId: 'chin-up', why: 'skip' },
        { exerciseId: 'cable-fly', why: 'skip' },
      ],
    });
    const log = [away(20), away(10), away(2)];
    const read = withoutOwnBefore(log, null, { 'chin-up': at(5) });
    expect(read.map((one) => one.turnedAway?.map(({ exerciseId }) => exerciseId))).toEqual([
      ['cable-fly'],
      ['cable-fly'],
      ['chin-up', 'cable-fly'],
    ]);
    // With nothing to take out, the log is the same list, so nothing that read it reads it again.
    expect(withoutOwnBefore(log, null, { 'chin-up': at(30) })).toBe(log);
    expect(withoutOwnBefore(log, null)).toBe(log);
  });
});

describe('the page', () => {
  const sections = (history: WorkoutRecord[], resets = emptyResets(), declines = emptyDeclines()) =>
    learnedSections({ history, profile, now: RECORD_NOW, resets, declines });
  const section = (list: ReturnType<typeof sections>, key: string) =>
    list.find((one) => one.key === key)!;

  it('lists every learned value in the agreed order, pace first, nothing learned yet', () => {
    const list = sections([]);
    expect(list.map((one) => one.key)).toEqual([
      'pace',
      'recovery',
      'attendance',
      'habit',
      'changes',
      'curves',
      'reserve',
      'pain',
      'declines',
    ]);
    // The pace learns from Maintenance 28 on (item 4), with its own reset.
    expect(section(list, 'pace').status).toBe(
      'Nothing learned yet: it reads each finished workout from this version on.',
    );
    for (const one of list.filter((item) => item.key !== 'declines')) {
      expect(one.reset).not.toBeNull();
      expect(one.evidence.length).toBeGreaterThan(40);
    }
  });

  it("gives Settings' row every section by name, in the page's order (the owner, 2026-11-02)", () => {
    // Your pace and Your recovery were left out; the names fit the row's two lines at 360 px.
    expect(learnedSummary()).toBe(
      'Pace, recovery, weeks, habit, changes, lift curves, reserve, pain and offers',
    );
    expect(learnedSummary().split(/, | and /)).toHaveLength(sections([]).length);
  });

  it('lists the changes the plan makes for the lifter, and none from before their reset', () => {
    const fly = (days: number, own: NonNullable<LoggedExercise['own']>): WorkoutRecord => {
      const base = bench(days, 185);
      return { ...base, entries: base.entries.map((entry) => ({ ...entry, own })) };
    };
    const days = [30, 20, 10];
    const own = { sets: 1, reps: [6, 9], of: [4, 6], rest: -30 } as const;
    const marked = days.map((day) => fly(day, { ...own, reps: [6, 9], of: [4, 6] }));
    const away = (day: number, why: string) => ({
      ...bench(day + 1, 185),
      id: `away-${day}`,
      entries: [],
      turnedAway: [{ exerciseId: why === 'skip' ? 'chin-up' : 'cable-fly', why }],
    });
    const history = [
      ...marked,
      ...days.map((day) => away(day, 'skip')),
      ...days.slice(1).map((day) => away(day, 'comfort')),
    ];
    const swaps = withSwap(
      withSwap([], 'lateral-raise', 'cable-lateral-raise', RECORD_NOW, { weeks: 12 }),
      'ez-bar-curl',
      'dumbbell-curl',
      RECORD_NOW,
    );
    const page = (resets = emptyResets(), kept: LastingSwap[] = swaps) =>
      section(
        learnedSections({
          history,
          profile,
          now: RECORD_NOW,
          resets,
          declines: emptyDeclines(),
          swaps: kept,
        }),
        'changes',
      );
    expect(page().items).toEqual([
      // As a main lift it keeps its goal's range, whatever its lifter set.
      'Barbell Bench Press: 1 set more than the plan’s, where the day has room and up to 30 s less rest between sets.',
      `Cable Lateral Raise in place of Lateral Raise, until ${shortDay(swaps[0]!.until)}.`,
      'Chin-Up: left out 3 of its last 3 times, so another lift comes first where one fits.',
      'Cable Fly: uncomfortable 2 of its last 2 times, so another lift comes first where one fits.',
    ]);
    expect(page().status).toBe('The plan now makes 4 changes you kept making by hand.');
    expect(page().reset).toBe('Forget your changes');
    // One a kept swap stands for is the swap's; one stopped on the Plan tab since is wanted back.
    const chin = withSwap([], 'chin-up', 'lat-pulldown', RECORD_NOW);
    expect(page(emptyResets(), chin).items.join()).not.toContain('Chin-Up');
    const back = withWantedBack(emptyResets(), 'chin-up', at(5));
    expect(page(back, []).items.join()).not.toContain('Chin-Up');
    expect(page(back, []).items).toHaveLength(2);
    const reset = page(withReset(emptyResets(), 'changes', at(5)), []);
    expect(reset.items).toEqual([]);
    expect(reset.status).toBe(`Nothing learned since you reset it on ${shortDay(at(5))}.`);
    const none = section(sections([bench(3, 185)]), 'changes');
    expect(none.status).toBe('Nothing learned yet: a change made once or twice stays that day’s.');
    // What the lifter chooses, never what works best for them.
    expect(none.evidence).toContain('not a finding of what works best for you');
  });

  it('says a lift kept at the plan’s own count, and one with fewer', () => {
    const at0 = (own: NonNullable<LoggedExercise['own']>) =>
      [30, 20, 10].map((day) => {
        const base = bench(day, 185);
        return { ...base, entries: base.entries.map((entry) => ({ ...entry, own })) };
      });
    expect(section(sections(at0({ sets: 0 })), 'changes').items).toEqual([
      'Barbell Bench Press: no sets added for the week.',
    ]);
    expect(section(sections(at0({ sets: -2, rest: 45 })), 'changes').items).toEqual([
      'Barbell Bench Press: 2 sets fewer than the plan’s and up to 45 s more rest between sets.',
    ]);
  });

  it('says a range while the plan has it, a hold’s in seconds', () => {
    const page = (exerciseId: string, to: [number, number], as = profile, role = 'isolation') => {
      const exercise = requireExercise(exerciseId);
      const [low, high] = prescribe(exercise, 'isolation', profile).reps;
      const history = [30, 20, 10].map((day) => {
        const base = bench(day, 185);
        const own = { reps: to, of: [low, high] as [number, number] };
        return {
          ...base,
          entries: base.entries.map((entry) => ({ ...entry, exerciseId, role, own })),
        };
      });
      const { items, status } = section(
        learnedSections({
          history,
          profile: as,
          now: RECORD_NOW,
          resets: emptyResets(),
          declines: emptyDeclines(),
        }),
        'changes',
      );
      return { items, status };
    };
    expect(page('cable-fly', [6, 9]).items).toEqual(['Cable Fly: 6–9 reps.']);
    expect(page('plank', [70, 90]).items).toEqual(['Plank: 70–90 s.']);
    // The light weights' range stands in its place, or a main lift's goal's.
    const none = {
      items: [],
      status: 'Nothing learned yet: a change made once or twice stays that day’s.',
    };
    expect(page('cable-fly', [6, 9], { ...profile, programStyle: 'high-rep' })).toEqual(none);
    expect(page('cable-fly', [6, 9], profile, 'primary-strength')).toEqual(none);
  });

  it("says how the lifter's own sessions moved their recovery, and nothing after its reset", () => {
    // Bench sessions a rep short of failure, four rested 72 h apart, then two dozen rounds of a
    // rested one and one a day after it at the same first set: every window an eighth shorter.
    const hours: number[] = [0, 72, 144, 216];
    for (let round = 0; round < 24; round += 1) hours.push(288 + round * 96, 312 + round * 96);
    const last = hours[hours.length - 1] as number;
    const history = hours.map((hour, index): WorkoutRecord => {
      const when = new Date(Date.parse(RECORD_NOW) - (last - hour + 48) * 3_600_000).toISOString();
      return {
        id: `r-${index}`,
        startedAt: when,
        completedAt: when,
        locationId: 'gym',
        templateId: 'push-arms',
        endedEarly: false,
        rating: null,
        skippedExerciseIds: [],
        painJoints: [],
        readiness: null,
        prs: [],
        entries: [
          {
            exerciseId: BENCH,
            sets: [0, 1, 2].map(() => ({
              kind: 'working' as const,
              reps: 5,
              weight: 200,
              rir: 1,
              completed: true,
            })),
          },
        ],
      };
    });
    const recovery = section(sections(history), 'recovery');
    expect(recovery.status).toBe(
      'Your lifts are back to strength sooner than the estimate: 48 h is 42 h for you.',
    );
    expect(recovery.items).toEqual([
      'From 24 lifts done again inside the window before, and 27 after it.',
    ]);
    // It says when the lifts perform again, never how the muscles repair.
    expect(recovery.evidence).toContain('not how your muscles repair');
    expect(recovery.reset).toBe('Forget your recovery');
    // Fewer than eight lifts back early: still learning, and how far it has got.
    const few = section(sections(history.slice(0, 8)), 'recovery');
    expect(few.status).toBe('Still learning: 2 of the 8 lifts done again early it needs.');
    const reset = section(
      sections(history, withReset(emptyResets(), 'recovery', RECORD_NOW)),
      'recovery',
    );
    expect(reset.items).toEqual([]);
    expect(reset.status).toBe(`Nothing learned since you reset it on ${shortDay(RECORD_NOW)}.`);
    expect(section(sections([]), 'recovery').status).toBe(
      'Nothing learned yet: it reads each session with hard work from this version on.',
    );
  });

  it('says how many of the week’s sessions the lifter makes, and the days off it they train', () => {
    // RECORD_NOW is a Thursday; the profile ticks Monday, Tuesday, Thursday and Friday.
    const weeksOf = (count: number, days: readonly number[]) =>
      Array.from({ length: count }, (_, week) =>
        days.map((day) => bench(7 * (week + 1) + day, 185)),
      )
        .flat()
        .map((record, index) => ({ ...record, id: `w-${index}` }));
    const told = (history: WorkoutRecord[], resets = emptyResets(), since?: string) => {
      const schedule = { ...profile.schedule, ...(since ? { since } : {}) };
      const list = learnedSections({
        history,
        profile: { ...profile, schedule },
        now: RECORD_NOW,
        resets,
        declines: emptyDeclines(),
      });
      return section(list, 'attendance');
    };
    // Days before a Thursday: Monday 3, Tuesday 2, Wednesday 1; Friday and Saturday after it.
    const all = told(weeksOf(6, [3, 2, 0, -1]));
    expect(all.status).toBe('You usually make all 4 of your sessions a week.');
    expect(all.items).toEqual(['From your last 5 whole weeks with training.']);
    const once = { ...profile, schedule: { ...profile.schedule, weeklyFrequency: 1 } };
    const [one] = learnedSections({
      history: weeksOf(6, [3]),
      profile: once,
      now: RECORD_NOW,
      resets: emptyResets(),
      declines: emptyDeclines(),
    }).filter(({ key }) => key === 'attendance');
    expect(one!.status).toBe('You usually make your one session a week.');
    const three = told(weeksOf(9, [3, 2, 0]));
    expect(three.status).toBe('You usually make about 3 of your 4 sessions a week.');
    // A Saturday in place of the Friday, most weeks: the plan is on it.
    const moved = told(weeksOf(6, [3, 2, 0, -2]));
    expect(moved.status).toBe('You usually make all 4 of your sessions a week.');
    expect(moved.items).toEqual([
      'From your last 5 whole weeks with training.',
      'Planned on Sat in place of Fri, as you train most weeks.',
    ]);
    expect(told(weeksOf(6, [3, 2, 1, -2])).items[1]).toBe(
      'Planned on Wed and Sat in place of Thu and Fri, as you train most weeks.',
    );
    // Beside every day ticked: none gives way to it.
    const more = told(weeksOf(6, [3, 2, 0, -1, -2]));
    expect(more.items[1]).toBe(
      'You also train most Saturdays, not on your schedule: a full session, when the week has one left to do.',
    );
    expect(told(weeksOf(6, [3, 2, 1, 0, -1, -2])).items[1]).toMatch(
      /^You also train most Wednesdays and Saturdays, not on your schedule/,
    );
    expect(told([]).status).toBe(
      'Nothing learned yet: it reads your whole weeks, from the second you train.',
    );
    expect(told(weeksOf(2, [3, 2])).status).toBe('Still learning: 1 whole week of the 2 it needs.');
    // Forgotten, or the schedule set anew: whichever came last is said.
    const reset = withReset(emptyResets(), 'attendance', at(4));
    expect(told(weeksOf(6, [3, 2]), reset).status).toBe(
      `Nothing learned since you reset it on ${shortDay(at(4))}.`,
    );
    expect(told(weeksOf(6, [3, 2]), reset, at(1)).status).toBe(
      `Nothing learned since you set your schedule on ${shortDay(at(1))}.`,
    );
    expect(told(weeksOf(6, [3, 2]), reset, at(5)).status).toBe(
      `Nothing learned since you reset it on ${shortDay(at(4))}.`,
    );
  });

  it('names a lift with a habit, and none after its reset', () => {
    const habit = section(sections(above), 'habit');
    expect(habit.status).toBe('Learned on 1 lift.');
    expect(habit.items).toEqual([
      'Barbell Bench Press: above the suggested weight in 4 of your last 4 sessions, so its target steps up to meet you.',
    ]);
    const reset = section(sections(above, withReset(emptyResets(), 'habit', at(1))), 'habit');
    expect(reset.items).toEqual([]);
    expect(reset.resetAt).toBe(at(1));
  });

  it('names a pain pattern, observational, and none after its reset', () => {
    const report = (days: number, done: string, joint?: Joint): WorkoutRecord => ({
      ...bench(days, 185),
      entries: [
        {
          exerciseId: done,
          sets: [{ kind: 'working' as const, reps: 8, weight: 100, rir: 2, completed: true }],
        },
      ],
      ...(joint ? { painJoints: [joint], painReports: [{ exerciseId: done, joint }] } : {}),
    });
    const history = [
      report(21, BENCH, 'shoulder'),
      report(17, 'dumbbell-bench-press'),
      report(14, BENCH, 'shoulder'),
      report(10, 'dumbbell-bench-press'),
      report(7, BENCH, 'shoulder'),
    ];
    const pain = section(sections(history), 'pain');
    expect(pain.status).toBe('1 pattern in what you logged, not a diagnosis.');
    expect(pain.items).toEqual([
      'Shoulder pain with Barbell Bench Press in 3 of 3 sessions, not with Dumbbell Bench Press in 2.',
    ]);
    expect(
      section(sections(history, withReset(emptyResets(), 'pain', at(15))), 'pain').items,
    ).toEqual([]);
  });

  it('lists declined offers by name, and how long each stays away', () => {
    let declines = recordDecline(
      emptyDeclines(),
      { source: 'extra set', exerciseId: BENCH },
      at(2),
    );
    declines = recordDecline(declines, { source: 'schedule move' }, at(30));
    declines = recordDecline(declines, { source: 'schedule move' }, at(20));
    const list = section(sections([], emptyResets(), declines), 'declines');
    expect(list.items).toEqual([
      expect.stringMatching(
        /^An extra set on Barbell Bench Press: declined [A-Z][a-z]{2} \d+: back from [A-Z][a-z]{2} \d+\.$/,
      ),
      'Moving the schedule: declined twice: it stays away.',
    ]);
    expect(list.reset).toBe('Clear them');
  });

  it('says what the reserve is read as only while the checks are on', () => {
    const four = [5, 12, 19, 26].map((days) => check(days, 12, 1, 15));
    const on = { ...profile, reserveCheck: true };
    const reserve = (history: WorkoutRecord[], who = on, resets = emptyResets()) =>
      learnedSections({
        history,
        profile: who,
        now: RECORD_NOW,
        resets,
        declines: emptyDeclines(),
      }).find((one) => one.key === 'reserve')!;
    expect(reserve(four).items).toContainEqual(
      expect.stringMatching(/, the reserve you log is read as 2 more\.$/),
    );
    const off = reserve(four, { ...profile, reserveCheck: false });
    expect(off.items.some((item) => item.includes('is read as'))).toBe(false);
    expect(off.items).toContain(
      'Reserve checks are off, so it is not used and nothing new is learned.',
    );
    // Off with two checks: what there is, and that nothing is read, never "still learning".
    const fewOff = reserve(four.slice(0, 2), { ...profile, reserveCheck: false });
    expect(fewOff.status).toBe('Reserve checks are off: nothing is read through your 2 checks.');
    expect(fewOff.items.some((item) => item.startsWith('Reserve checks are off'))).toBe(false);
    // Why nothing is read: too few checks, checks that scatter, or a reset since the last one.
    expect(reserve(four.slice(0, 2)).status).toBe('Still learning: 2 checks of the 4 it needs.');
    const scattered = [
      check(5, 12, 1, 12),
      check(12, 12, 1, 18),
      check(19, 12, 1, 12),
      check(26, 12, 1, 18),
    ];
    expect(reserve(scattered).status).toBe(
      'Not settled: your 4 checks scatter by more than 2 reps, so nothing is read through them yet.',
    );
    expect(reserve(four, on, withReset(emptyResets(), 'reserve', at(1))).status).toBe(
      `Nothing learned since you reset it on ${shortDay(at(1))}.`,
    );
  });

  it('says the learning started again when the style changed', () => {
    const four = [5, 12, 19, 26].map((days) => check(days, 12, 1, 15));
    const changed = { ...profile, reserveCheck: true, programStyle: 'strength-focus' as const };
    const reserve = learnedSections({
      history: four,
      profile: changed,
      now: RECORD_NOW,
      resets: emptyResets(),
      declines: emptyDeclines(),
    }).find((one) => one.key === 'reserve')!;
    expect(reserve.status).toBe(
      'Nothing learned since your style changed: the checks start again under this one.',
    );
  });

  it('names every offer by what it offered, never by the source the coach gave it', () => {
    const sources = [
      'extra set',
      'weekly coverage',
      'capped',
      'schedule move',
      'style: undulating',
      'style: goals',
      'variety: flat',
      'stall: route',
      'stall: undershooting',
      'fewer reps',
      'progression',
      'drop-set opportunity',
      'in-session reps',
      'fatigue',
      'backup age',
      'unfinished workout',
      'rating pain',
      'session pain',
      'profile limitations',
      'strategy: fit',
      'an offer from a newer copy',
    ];
    const names = sources.map((source) => declineName(`${source}|${BENCH}`));
    for (const [index, name] of names.entries()) {
      const source = sources[index]!;
      const raw = `${source.charAt(0).toUpperCase()}${source.slice(1)} on Barbell Bench Press`;
      expect(name, source).not.toContain(':');
      expect(name, source).not.toBe(raw);
      expect(name, source).toMatch(/^[A-Z].* on Barbell Bench Press$/);
    }
    // Each known offer has its own name; one from a newer copy is "An offer".
    expect(new Set(names.slice(0, -1)).size).toBe(sources.length - 1);
    expect(names.at(-1)).toBe('An offer on Barbell Bench Press');
  });

  it('lists a pain pattern put away until a new report, and not once a new one came', () => {
    const declines = recordDecline(
      emptyDeclines(),
      { source: `pain pattern|${BENCH}|shoulder|${at(7)}`, exerciseId: BENCH },
      at(6),
    );
    expect(section(sections(painHistory(), emptyResets(), declines), 'declines').items).toEqual([
      expect.stringMatching(
        /^A pain pattern at the shoulder on Barbell Bench Press: declined [A-Z][a-z]{2} \d+: back with a new report\.$/,
      ),
    ]);
    // A new report makes a new pattern: the old Not now keeps nothing away.
    const newer = [...painHistory(), painDay(2, BENCH, 'shoulder')];
    expect(section(sections(newer, emptyResets(), declines), 'declines').items).toEqual([]);
  });

  it('reads an offer whose source holds a bar', () => {
    expect(declineName(`pain pattern|${BENCH}|shoulder|${RECORD_NOW}|${BENCH}`)).toBe(
      'A pain pattern at the shoulder on Barbell Bench Press',
    );
    expect(declineName(`push: review|${RECORD_NOW}|1|${BENCH}`)).toBe(
      'The twelve-week review of the lift to push on Barbell Bench Press',
    );
    expect(declineName('weekly coverage|*')).toBe('Sets for a muscle behind its week');
  });
});
