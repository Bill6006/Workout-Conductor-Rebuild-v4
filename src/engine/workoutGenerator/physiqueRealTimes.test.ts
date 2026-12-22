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
import { weeklyTargets } from '../volume/weeklyVolume';

/**
 * What the Physique Goal gives a lifter whose training times vary (docs/research/physique-goal.md,
 * Measured): the default four days, Build muscle, 60 minutes, each physique beside Balanced at the
 * same times. While the app read the last seven days to the hour, these weeks were not those of a
 * lifter who trains at one same minute; read by its days, a week is the same at both
 * (docs/research/week-reading-and-leg-weeks.md). Synthetic data only.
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
  // clock change: CI, in UTC, read other numbers. These cross none.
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

  it('the V-taper brings an upper day every week, for the muscles it names, and leaves the legs their own week', () => {
    const plain = runsOf('Balanced');
    const shaped = runsOf('V-taper');
    expect([upperWeeks(plain), upperWeeks(shaped)]).toEqual([0, 48]);
    for (const [muscle, more] of [
      ['side-delts', 3],
      ['lats', 3],
      ['upper-chest', 1.5],
    ] as const) {
      expect(meanSets(shaped, muscle), muscle).toBeGreaterThanOrEqual(
        meanSets(plain, muscle) + more,
      );
    }
    // Balanced gives the legs a third more than their goals ask. Beside an upper day they keep the
    // week asked, the hamstrings and the calves half a set under it.
    const asked = weeklyTargets(balanced);
    for (const muscle of [...LEGS, 'calves', 'abs'] as const) {
      expect(meanSets(shaped, muscle), muscle).toBeGreaterThanOrEqual(asked[muscle] - 0.5);
    }
  });

  it('no physique trains the legs too soon or past 20 sets in a week, nor the arms too soon in over one session in four', () => {
    const arms: MuscleId[] = ['biceps', 'triceps'];
    for (const [label, runs] of Object.entries(real)) {
      const soon = runs.flat().flatMap((day) => day.tooSoon);
      expect(
        soon.filter((muscle) => !arms.includes(muscle)),
        label,
      ).toEqual([]);
      // Of 192 sessions.
      expect(tooSoonIn(runs), label).toBeLessThanOrEqual(48);
      for (const muscle of LEGS) {
        const most = Math.max(...runs.flatMap((run) => weeklySets(run, muscle)));
        expect(most, `${label}: ${muscle}`).toBeLessThanOrEqual(20);
      }
    }
  });
});
