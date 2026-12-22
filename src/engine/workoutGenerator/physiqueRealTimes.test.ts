import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { MuscleId } from '../../catalog/muscles/muscles';
import type { UserProfile } from '../../core/validation/profile';
import {
  GYM,
  aroundFive,
  averageSets,
  lifter,
  onDays,
  plannedWeeks,
  templatesOf,
  weeklySets,
  withPhysiqueGoal,
  type PlannedDay,
} from '../../test/physiqueWeeks';

/**
 * What the Physique Goal gives a lifter whose training times vary (docs/research/physique-goal.md,
 * Measured): the default four days, Build muscle, 60 minutes, each physique beside Balanced at the
 * same times. The app reads the last seven days to the hour, so a week trained at one same minute
 * every day says more for the V-taper than a real one gives. Synthetic data only.
 */

const balanced = onDays(lifter(), ['mon', 'tue', 'thu', 'fri']);
const LEGS: MuscleId[] = ['quads', 'hamstrings', 'glutes'];
/** The same six weeks at eight sets of training times that vary. */
const atRealTimes = (profile: UserProfile) =>
  [1, 2, 3, 4, 5, 6, 7, 8].map((seed) =>
    plannedWeeks(profile, 9, [], 0, GYM, aroundFive(seed)).days.slice(
      -6 * profile.schedule.weeklyFrequency,
    ),
  );
type Runs = readonly (readonly PlannedDay[])[];
const meanSets = (runs: Runs, muscle: MuscleId) =>
  runs.reduce((sum, run) => sum + averageSets(run, muscle), 0) / runs.length;
const upperWeeks = (runs: Runs) =>
  runs.flatMap((run) => templatesOf(run)).filter((week) => week.includes('upper')).length;
const tooSoonIn = (runs: Runs) => runs.flat().filter((day) => day.tooSoon.length > 0).length;

describe('the default four days at training times that vary', () => {
  // The doc's first table was read at nine every morning, over weeks that crossed New York's
  // clock change: CI, in UTC, read other numbers. At times that vary the V-taper's lats gain under
  // a set a week, not three and a half.
  const real: Record<string, Runs> = {};
  beforeAll(() => {
    real['Balanced'] = atRealTimes(balanced);
    real['V-taper'] = atRealTimes(withPhysiqueGoal(balanced, 'v-taper'));
    real['Bigger upper body'] = atRealTimes(withPhysiqueGoal(balanced, 'upper-body'));
    real['Bigger lower body'] = atRealTimes(withPhysiqueGoal(balanced, 'lower-body'));
  }, 180_000);
  const runsOf = (label: string) => real[label]!;

  const DOC = readFileSync(
    path.join(process.cwd(), 'docs', 'research', 'physique-goal.md'),
    'utf8',
  );
  const table = DOC.slice(DOC.indexOf('**Four days a week (the default schedule)'));
  const COLUMNS: MuscleId[] = [
    'lats',
    'side-delts',
    'upper-chest',
    'chest',
    'upper-back',
    'quads',
    'hamstrings',
    'glutes',
    'calves',
    'abs',
  ];
  const rowOf = (label: string) => {
    const line = table.split('\n').find((row) => row.startsWith(`| ${label} `))!;
    return line
      .split('|')
      .map((cell) => cell.trim())
      .slice(2, 3 + COLUMNS.length);
  };

  it('gives what the research doc’s table says', () => {
    for (const [label, runs] of Object.entries(real)) {
      expect(rowOf(label), label).toEqual([
        `${upperWeeks(runs)} of 48`,
        ...COLUMNS.map((muscle) => meanSets(runs, muscle).toFixed(1)),
      ]);
    }
  });

  it('the V-taper gives the side delts clearly more, and the legs and the abs lose nothing', () => {
    const plain = runsOf('Balanced');
    const shaped = runsOf('V-taper');
    expect(meanSets(shaped, 'side-delts')).toBeGreaterThanOrEqual(
      meanSets(plain, 'side-delts') + 2,
    );
    for (const muscle of ['lats', 'upper-chest'] as const) {
      expect(meanSets(shaped, muscle), muscle).toBeGreaterThan(meanSets(plain, muscle));
    }
    for (const muscle of [...LEGS, 'calves', 'abs'] as const) {
      expect(meanSets(shaped, muscle), muscle).toBeGreaterThanOrEqual(meanSets(plain, muscle));
    }
    expect(upperWeeks(shaped)).toBeGreaterThan(1.5 * upperWeeks(plain));
  });

  it('no physique trains a muscle too soon more often, or a leg muscle past 20 sets in a week', () => {
    for (const [label, runs] of Object.entries(real)) {
      // Of 192 sessions: within two of Balanced's.
      expect(tooSoonIn(runs), label).toBeLessThanOrEqual(tooSoonIn(runsOf('Balanced')) + 2);
      for (const muscle of LEGS) {
        const most = Math.max(...runs.flatMap((run) => weeklySets(run, muscle)));
        expect(most, `${label}: ${muscle}`).toBeLessThanOrEqual(20);
      }
    }
  });
});
