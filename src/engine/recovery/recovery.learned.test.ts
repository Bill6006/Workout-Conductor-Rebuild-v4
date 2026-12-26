import { describe, expect, it } from 'vitest';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { lifter, onDays } from '../../test/physiqueWeeks';
import { RECORD_NOW, record, type SetSpec } from '../../test/records';
import { BODY, drawn, simulate } from '../../test/simulatedLifter';
import {
  LEARNING,
  RECOVERY,
  againstRested,
  dayRecovery,
  learnedRecovery,
  readFirstSet,
  recoveryFactor,
  recoveryWindows,
  setMax,
} from './recovery';

/**
 * Maintenance 33 (docs/research/recovery-time-course.md): what the lifter's own sessions teach of
 * their recovery (since docs/research/adaptive-learning.md one number for the lifter, read over every
 * muscle together), within bounds; the rested sessions a first set is read against, each set read
 * against what it asked; a set logged with no reserve read at its target's; and the whole-body layer
 * of a run of hard days with energy low. Synthetic data only.
 */

const HOUR = 3_600_000;
const sets = (count: number, reps: number, rir: number | null, weight = 200): SetSpec[] =>
  Array.from({ length: count }, () => [reps, weight, rir] as SetSpec);

/** A session `hoursAgo` before RECORD_NOW. */
function session(
  hoursAgo: number,
  exerciseId: string,
  spec: SetSpec[],
  extra: Partial<WorkoutRecord> = {},
): WorkoutRecord {
  const done = record(hoursAgo / 24, exerciseId, spec, [4, 6], 1, extra);
  return { ...done, id: `s-${exerciseId}-${hoursAgo}` };
}

/** A session's sets with the load each asked (`record` saves none). */
const asking = (done: WorkoutRecord, weight: number, reps?: [number, number], rir?: number) => ({
  ...done,
  entries: done.entries.map((entry) => ({
    ...entry,
    sets: entry.sets.map((set) => ({
      ...set,
      targetWeight: weight,
      ...(reps ? { targetReps: reps } : {}),
      ...(rir !== undefined ? { targetRir: rir } : {}),
    })),
  })),
});

/**
 * Bench press sessions a rep short of failure (a 36 h window for the chest): four rested ones to
 * start, then `rounds` of a rested session and one a day after it, two thirds of the window gone, the
 * first set of the early ones at `early` lb against 200 rested.
 */
function series(
  early: number,
  extra: (rested: boolean) => Partial<WorkoutRecord> = () => ({}),
  rounds = 12,
) {
  const plan: { at: number; rested: boolean }[] = [];
  let t = 0;
  for (let i = 0; i < 4; i += 1) {
    plan.push({ at: t, rested: true });
    t += 72;
  }
  for (let i = 0; i < rounds; i += 1) {
    plan.push({ at: t, rested: true });
    plan.push({ at: t + 24, rested: false });
    t += 24 + 72;
  }
  const end = t - 72;
  return plan.map(({ at, rested }) =>
    session(
      end - at + 48,
      'barbell-bench-press',
      sets(3, 5, 1, rested ? 200 : early),
      extra(rested),
    ),
  );
}

describe('a set read as a max', () => {
  it('load × (1 + (reps + reserve) / 30), only where reps and reserve read well', () => {
    expect(setMax({ reps: 5, weight: 200, rir: 1 })).toBe(240);
    expect(setMax({ reps: 13, weight: 100, rir: 1 })).toBeNull();
    expect(setMax({ reps: 5, weight: 200, rir: 4 })).toBeNull();
    expect(setMax({ reps: 5, weight: null, rir: 1 })).toBeNull();
    expect(setMax({ reps: 5, weight: 200, rir: null })).toBeNull();
  });
});

describe('a first set against the rested sessions', () => {
  const at200 = readFirstSet({ reps: 5, weight: 200, rir: 1 })!;

  it('the median against the last rested first sets, never one back inside its window', () => {
    const history = series(150);
    const last = history.at(-1)!;
    // Before the last early session: rested sessions at 240 each; the early ones at 180 are not read.
    expect(againstRested(at200, 'barbell-bench-press', history, last.startedAt)).toBe(1);
    const at150 = readFirstSet({ reps: 5, weight: 150, rir: 1 })!;
    expect(againstRested(at150, 'barbell-bench-press', history, last.startedAt)).toBe(0.75);
    // After it, three of the last five sessions are early ones at 180: still the rested ones.
    expect(againstRested(at200, 'barbell-bench-press', history, RECORD_NOW)).toBe(1);
  });

  it('none from fewer than three rested sessions', () => {
    const history = [
      session(200, 'barbell-bench-press', sets(3, 5, 1)),
      session(100, 'barbell-bench-press', sets(3, 5, 1)),
    ];
    expect(againstRested(at200, 'barbell-bench-press', history, RECORD_NOW)).toBeNull();
  });

  // The first review of Maintenance 33: a deload's first set lifted as asked read 11% under.
  const rested = [300, 200, 100].map((hoursAgo) =>
    asking(session(hoursAgo, 'barbell-bench-press', sets(3, 5, 1)), 200),
  );
  const asked = (reps: number, weight: number, rir: number, target: number, targetRir: number) =>
    readFirstSet({
      reps,
      weight,
      rir,
      targetWeight: target,
      targetReps: [4, 6],
      targetRir,
    })!;

  it('at the same ask, as lifted: fewer reps are a fall', () => {
    expect(againstRested(asked(5, 200, 1, 200, 1), 'barbell-bench-press', rested, RECORD_NOW)).toBe(
      1,
    );
    // 200 x (1 + 4 / 30) against 240.
    expect(
      againstRested(asked(3, 200, 1, 200, 1), 'barbell-bench-press', rested, RECORD_NOW),
    ).toBeCloseTo(226.67 / 240, 3);
  });

  it('at an ask the plan made lighter, lifted as asked anywhere in its range: no fall', () => {
    // A deload's 180 for 4-6 at 2 in reserve: 4 reps, or 6.
    for (const reps of [4, 6]) {
      expect(
        againstRested(asked(reps, 180, 2, 180, 2), 'barbell-bench-press', rested, RECORD_NOW),
      ).toBe(1);
    }
  });

  it('short of an ask the plan made lighter: the shortfall', () => {
    // Two reps at 180, 2 in reserve, on 4-6 asked: 180 x (1 + 4 / 30) against 180 x (1 + 6 / 30).
    expect(
      againstRested(asked(2, 180, 2, 180, 2), 'barbell-bench-press', rested, RECORD_NOW),
    ).toBeCloseTo(204 / 216, 3);
    // A rep less in reserve than asked: a rep short.
    expect(
      againstRested(asked(4, 180, 1, 180, 2), 'barbell-bench-press', rested, RECORD_NOW),
    ).toBeCloseTo(210 / 216, 3);
  });

  it('a set with no load asked is read only against such', () => {
    expect(againstRested(at200, 'barbell-bench-press', rested, RECORD_NOW)).toBeNull();
  });
});

describe("the lifter's own recovery", () => {
  const usual = () => ({});

  it('lifts a day after as good as rested ones, two dozen times: shorter windows', () => {
    const history = series(200, usual, 24);
    expect(learnedRecovery(history)).toEqual({
      factor: 0.875,
      enough: true,
      early: 24,
      rested: 27,
    });
    const window = recoveryWindows(history).get('chest')!;
    expect(window.prior).toBe(36);
    // 36 h and an eighth less, to the hour.
    expect(window.hours).toBe(32);
    expect(window.reasons.join(' ')).toContain('your own sessions: 4 h less');
  });

  it('lifts a day after 7.5% under rested ones: longer windows, sooner believed', () => {
    const history = series(185);
    expect(learnedRecovery(history).factor).toBe(1.25);
    expect(recoveryWindows(history).get('chest')?.hours).toBe(45);
    expect(recoveryWindows(history).get('chest')?.reasons.join(' ')).toContain(
      'your own sessions: 9 h more',
    );
    // The more of them, the more they are believed.
    expect(learnedRecovery(series(185, usual, 8)).factor).toBe(1.125);
    expect(learnedRecovery(series(185, usual, 40)).factor).toBeGreaterThan(1.25);
  });

  it('about as far under as the estimate expects two thirds of the way: as estimated', () => {
    const history = series(195, usual, 40);
    expect(learnedRecovery(history).factor).toBe(1);
    expect(recoveryWindows(history).get('chest')?.hours).toBe(36);
    expect(recoveryWindows(history).get('chest')?.reasons.join(' ')).not.toContain(
      'your own sessions',
    );
  });

  it('moves the windows of every muscle, trained early or not', () => {
    const history = [...series(150), session(20, 'barbell-row', sets(3, 6, 2, 135))];
    expect(learnedRecovery(history).factor).toBeGreaterThan(1);
    const lats = recoveryWindows(history).get('lats')!;
    // The row is new to this lifter: a day more on its 36 h.
    expect(lats.prior).toBe(60);
    expect(lats.hours).toBe(Math.round(60 * learnedRecovery(history).factor));
  });

  it('eight lifts back early at least, over all lifts together', () => {
    expect(learnedRecovery(series(150, usual, LEARNING.LEAST - 1))).toMatchObject({
      factor: 1,
      early: LEARNING.LEAST - 1,
    });
    expect(learnedRecovery(series(150, usual, LEARNING.LEAST)).factor).toBeGreaterThan(1);
    // Four of the bench press and four of the curl: neither alone, both together.
    const curls = series(30, usual, 4).map((done) => ({
      ...done,
      id: `curl-${done.id}`,
      entries: done.entries.map((entry) => ({
        ...entry,
        exerciseId: 'cable-curl',
        sets: entry.sets.map((set) => ({ ...set, weight: (set.weight as number) / 5 })),
      })),
    }));
    expect(learnedRecovery(curls)).toMatchObject({ factor: 1, early: 4 });
    const both = learnedRecovery([...series(150, usual, 4), ...curls]);
    expect(both.early).toBe(8);
    expect(both.factor).toBeGreaterThan(1);
  });

  it('on three days at least: one bad day of eight lifts moves no window', () => {
    const LIFTS = [
      'barbell-bench-press',
      'barbell-row',
      'back-squat',
      'leg-curl',
      'lateral-raise',
      'ez-bar-curl',
      'cable-triceps-pushdown',
      'leg-press-calf-raise',
    ];
    const day = (daysAgo: number, reps: number, lifts: readonly string[]): WorkoutRecord => {
      const parts = lifts.map((id) =>
        record(daysAgo, id, Array<SetSpec>(3).fill([reps, 100, 1]), [8, 10], 1),
      );
      return { ...parts[0]!, id: `d${daysAgo}`, entries: parts.flatMap((part) => part.entries) };
    };
    // The same rested session a week, and on `early` days the same again a day later, two reps under.
    const log = (early: readonly number[], lifts: readonly string[]) => [
      ...[50, 43, 36, 29, 22, 15, 8].map((daysAgo) => day(daysAgo, 10, lifts)),
      ...early.map((daysAgo) => day(daysAgo, 8, lifts)),
    ];
    expect(learnedRecovery(log([7], LIFTS))).toMatchObject({ factor: 1, enough: false, early: 8 });
    expect(learnedRecovery(log([14, 7], LIFTS))).toMatchObject({ factor: 1, enough: false });
    const three = learnedRecovery(log([21, 14, 7], LIFTS.slice(0, 3)));
    expect(three).toMatchObject({ enough: true, early: 9 });
    expect(three.factor).toBeGreaterThan(1);
  });

  it('a lift that works two muscles directly is read once', () => {
    // The bench press works the chest and the triceps directly.
    expect(learnedRecovery(series(200, usual, 9)).early).toBe(9);
  });

  it('reads a set only against rested ones that asked the same of it', () => {
    // Each early session asked 185 (a deload, a lift later in the session) and lifted so: met, and
    // nothing said of the day.
    const lighter = series(185).map((done) =>
      asking(done, done.entries[0]!.sets[0]!.weight as number),
    );
    expect(learnedRecovery(lighter)).toMatchObject({ factor: 1, early: 0 });
    // The same ask, 200, lifted at 185: under it.
    const short = series(185).map((done) => asking(done, 200));
    expect(learnedRecovery(short)).toMatchObject({ factor: 1.25, early: 12 });
  });

  it('a lifter who gains reads as rested as one who does not', () => {
    // Every set 3% over the sessions before it, early or rested: their level, not their recovery.
    const readings = (level: number) =>
      Array.from({ length: 20 }, () => [
        { run: 0.6, share: 0.95 * level },
        { run: 2, share: level },
      ]).flat();
    expect(recoveryFactor(readings(1.03))).toBe(recoveryFactor(readings(1)));
    expect(recoveryFactor(readings(1))).toBeGreaterThan(1);
  });

  it('a set far off counts no further than one 15% under', () => {
    const factor = (share: number) =>
      recoveryFactor([
        { run: 0.5, share },
        ...Array.from({ length: 12 }, () => ({ run: 0.5, share: 0.96 })),
      ]);
    // Half the load, a slip of the finger.
    expect(factor(0.5)).toBe(factor(1 - LEARNING.FURTHEST));
    // Among eight early lifts nearly as good as rested, it moves nothing.
    const among = (share: number) =>
      recoveryFactor([
        { run: 0.5, share },
        ...Array.from({ length: 8 }, () => ({ run: 0.5, share: 0.97 })),
        ...Array.from({ length: 8 }, () => ({ run: 1.5, share: 1 })),
      ]);
    expect(among(1)).toBe(1);
    expect(among(0.5)).toBe(1);
  });

  it('only lifts done hard are read: an easy one back early says nothing', () => {
    // Every session at the same ask, the early ones left with six reps to spare.
    const easy = series(200).map((one, index) =>
      index >= 4 && index % 2 === 1
        ? {
            ...one,
            entries: one.entries.map((entry) => ({
              ...entry,
              sets: entry.sets.map((set) => ({ ...set, rir: 6 })),
            })),
          }
        : one,
    );
    expect(learnedRecovery(series(200)).early).toBe(12);
    expect(learnedRecovery(easy).early).toBe(0);
  });

  it('days ill or after a short night are left out', () => {
    const history = series(150, (rested) =>
      rested
        ? {}
        : {
            readiness: {
              energy: 3,
              soreness: 2,
              sleep: 2,
              motivation: 3,
              jointDiscomfort: [],
              timePressure: false,
            },
          },
    );
    expect(learnedRecovery(history)).toMatchObject({ factor: 1, early: 0 });
    expect(recoveryWindows(history).get('chest')?.hours).toBe(36);
  });

  it('a reset reads only what was logged after it', () => {
    const history = series(150);
    expect(learnedRecovery(history, { recovery: RECORD_NOW })).toEqual({
      factor: 1,
      enough: false,
      early: 0,
      rested: 0,
    });
    expect(recoveryWindows(history, { resets: { recovery: RECORD_NOW } }).get('chest')?.hours).toBe(
      36,
    );
    // Reset six rounds in: the six after it, still read against rested sets from before it.
    const middle = new Date(Date.parse(RECORD_NOW) - (48 + 6 * 96) * HOUR).toISOString();
    expect(learnedRecovery(history, { recovery: middle }).early).toBe(7);
  });

  it('reads the last half year, back from the newest lift read', () => {
    const recent = series(200, usual, 10);
    const yearsAgo = series(150).map((done) => {
      const when = new Date(
        Date.parse(done.startedAt) - (LEARNING.WEEKS + 9) * 7 * 24 * HOUR,
      ).toISOString();
      return { ...done, id: `old-${done.id}`, startedAt: when, completedAt: when };
    });
    expect(learnedRecovery(yearsAgo).factor).toBeGreaterThan(1);
    expect(learnedRecovery([...yearsAgo, ...recent])).toMatchObject({ factor: 1, early: 10 });
  });

  it('is read once for a log and a reset, and again for a log that changed', () => {
    // The coach reads the windows each minute: what the sessions taught is kept with the log.
    const history = series(150);
    const learned = learnedRecovery(history);
    expect(learnedRecovery(history)).toBe(learned);
    expect(learnedRecovery(history, { recovery: RECORD_NOW })).not.toBe(learned);
    const longer = [...history, session(1, 'barbell-row', sets(3, 8, 2))];
    expect(learnedRecovery(longer)).not.toBe(learned);
    expect(learnedRecovery(longer)).toEqual(learned);
    const at180 = readFirstSet({ reps: 5, weight: 180, rir: 1 })!;
    expect(againstRested(at180, 'barbell-bench-press', longer, RECORD_NOW)).toBe(
      againstRested(at180, 'barbell-bench-press', history, RECORD_NOW),
    );
  });

  it('a session whose time does not read teaches nothing', () => {
    const history = series(200, usual, 24);
    const broken = { ...history.at(-1)!, id: 'broken', startedAt: 'yesterday' };
    expect(learnedRecovery([...history, broken]).factor).toBe(0.875);
  });

  it('within bounds: a quarter shorter, half again longer, four days, half a day', () => {
    const at = (factor: number, prior: number) => {
      const spec = {
        72: { lift: 'back-squat', of: sets(3, 5, 0) },
        24: { lift: 'barbell-bench-press', of: sets(3, 5, 3) },
      }[prior]!;
      const [name, muscle] = prior === 72 ? [spec.lift, 'quads'] : [spec.lift, 'chest'];
      const window = recoveryWindows([session(10, name, spec.of)], {
        learned: { factor, enough: true, early: 9, rested: 9 },
      }).get(muscle as 'quads')!;
      expect(window.prior).toBe(prior);
      return window.hours;
    };
    expect(at(1.5, 72)).toBe(96);
    expect(at(1.25, 72)).toBe(90);
    expect(at(0.75, 72)).toBe(54);
    expect(at(0.75, 24)).toBe(18);
    // However the readings fall, the factor itself keeps to them.
    const all = (share: number) =>
      recoveryFactor(
        Array.from({ length: 200 }, () => [
          { run: 0.3, share },
          { run: 2, share: 1 },
        ]).flat(),
      );
    expect(all(1.1)).toBe(LEARNING.LEAST_SHARE);
    expect(all(0.8)).toBe(LEARNING.MOST_SHARE);
  });

  it('weighs every factor and level as the rule says, worked out the long way', () => {
    // The same answer from a grid of levels as from the closed form the app uses.
    const { DIP, RETURN, SPREAD, NOISE, LEVEL, STEPS, LEAST_SHARE, MOST_SHARE } = LEARNING;
    const next = drawn(7);
    for (let run = 0; run < 25; run += 1) {
      const slow = 0.6 + next();
      const readings = Array.from({ length: 10 + run * 4 }, () => {
        const at = next() * 2.4;
        const back = 1 - DIP * Math.exp((-RETURN * at) / slow);
        return { run: at, share: back * (0.95 + 0.1 * next()) };
      });
      let all = 0;
      let sum = 0;
      for (let factor = 0.5; factor < 1.6001; factor += 0.025) {
        for (let level = 0.8; level < 1.2; level += 0.002) {
          const off = readings.reduce((total, { run: at, share }) => {
            const back = 1 - DIP * Math.exp((-RETURN * at) / factor);
            return total + ((share - level * back) / NOISE) ** 2;
          }, 0);
          const weight = Math.exp(
            -0.5 * (off + ((level - 1) / LEVEL) ** 2 + (Math.log(factor) / SPREAD) ** 2) +
              // Keeps the sums in range; the same for every factor and level.
              readings.length / 6,
          );
          all += weight;
          sum += weight * Math.log(factor);
        }
      }
      const long = Math.round(Math.exp(sum / all) * STEPS) / STEPS;
      expect(recoveryFactor(readings), `run ${run}`).toBe(
        Math.min(MOST_SHARE, Math.max(LEAST_SHARE, long)),
      );
    }
  });

  it("tells a slow lifter from a quick one on the app's own plans", () => {
    // Half a year on five days, three lifters of each: their true recovery is known.
    const profile = onDays(lifter({ goals: { primary: 'build-muscle', secondary: 'strength' } }), [
      'mon',
      'tue',
      'wed',
      'thu',
      'fri',
    ]);
    const learned = (recovery: number) =>
      [1, 2, 3]
        .map(
          (seed) =>
            learnedRecovery(
              simulate({ profile, weeks: 26, seed, body: { ...BODY, recovery } }).history,
            ).factor,
        )
        .reduce((sum, factor) => sum + factor / 3, 0);
    expect(learned(0.7)).toBeLessThan(0.95);
    expect(learned(1.5)).toBeGreaterThan(1.05);
  }, 60_000);
});

describe('a set logged with no reserve', () => {
  it('is read at the reserve its target asked', () => {
    const history = [session(24, 'barbell-bench-press', sets(3, 5, null))];
    // The target asked 1 in reserve: a day and a half for the chest.
    expect(recoveryWindows(history).get('chest')?.hours).toBe(36);
  });
});

describe('the whole-body layer', () => {
  const day = (hoursAgo: number) => session(hoursAgo, 'barbell-row', sets(3, 6, 2, 135));

  it('three hard days running, energy low today: half a day more on every window', () => {
    const history = [day(72), day(48), day(24)];
    const windows = recoveryWindows(history, { lowEnergy: true, now: RECORD_NOW });
    expect(windows.get('lats')?.hours).toBe(36 + RECOVERY.SHORT_NIGHT_HOURS);
    expect(windows.get('lats')?.reasons.join(' ')).toContain('3 hard days running');
  });

  it("today's energy read off the check-in, as every reader of the day reads it", () => {
    const history = [day(72), day(48), day(24)];
    const exhausted = {
      energy: 1,
      soreness: 2,
      sleep: 3,
      motivation: 3,
      jointDiscomfort: [],
      timePressure: false,
    };
    const today = (readiness: typeof exhausted) =>
      recoveryWindows(history, dayRecovery({ readiness, history, now: RECORD_NOW, resets: null }));
    expect(today(exhausted).get('lats')?.hours).toBe(36 + RECOVERY.SHORT_NIGHT_HOURS);
    expect(today({ ...exhausted, energy: 3 }).get('lats')?.hours).toBe(36);
  });

  it('energy not low, or two days only: none', () => {
    const history = [day(72), day(48), day(24)];
    expect(recoveryWindows(history, { now: RECORD_NOW }).get('lats')?.hours).toBe(36);
    expect(
      recoveryWindows([day(48), day(24)], { lowEnergy: true, now: RECORD_NOW }).get('lats')?.hours,
    ).toBe(36);
  });

  it('light days are no hard days', () => {
    const light = (hoursAgo: number) => session(hoursAgo, 'barbell-row', sets(3, 6, 4, 95));
    const history = [light(72), light(48), day(24)];
    expect(recoveryWindows(history, { lowEnergy: true, now: RECORD_NOW }).get('lats')?.hours).toBe(
      36,
    );
  });

  it('a short night and a run of hard days: half a day once', () => {
    const history = [day(72), day(48), day(24)];
    const hours = recoveryWindows(history, {
      readiness: { sleep: 1 },
      lowEnergy: true,
      now: RECORD_NOW,
    }).get('lats')?.hours;
    expect(hours).toBe(36 + RECOVERY.SHORT_NIGHT_HOURS);
  });

  it('the record of hours since and a new history are read again', () => {
    const history = [day(24)];
    const before = recoveryWindows(history).get('lats')!;
    history.push(session(12, 'barbell-row', sets(3, 6, 0, 155)));
    const after = recoveryWindows(history).get('lats')!;
    expect(Date.parse(after.at) - Date.parse(before.at)).toBe(12 * HOUR);
    expect(after.hours).toBe(48);
  });
});
