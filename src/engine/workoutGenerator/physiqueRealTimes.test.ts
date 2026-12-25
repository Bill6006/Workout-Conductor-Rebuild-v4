import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { MUSCLE_IDS, type MuscleId } from '../../catalog/muscles/muscles';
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
 * What the Physique Goal gives a lifter whose training times vary (docs/research/physique-delivery.md,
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
const tooSoonIn = (runs: Runs) => runs.flat().filter((day) => day.tooSoon.length > 0).length;

describe('the default four days at training times that vary', () => {
  // The first table was read at nine every morning, over weeks that crossed New York's clock change:
  // CI, in UTC, read other numbers. These cross none.
  const PROFILES: Record<string, UserProfile> = {
    Balanced: balanced,
    'V-taper': withPhysiqueGoal(balanced, 'v-taper'),
    'Bigger upper body': withPhysiqueGoal(balanced, 'upper-body'),
    'Bigger lower body': withPhysiqueGoal(balanced, 'lower-body'),
    'Rear delts and calves': withPhysiqueGoal(balanced, 'custom', ['rear-delts', 'calves']),
  };
  const real: Record<string, Runs> = {};
  beforeAll(() => {
    for (const [label, profile] of Object.entries(PROFILES)) real[label] = atRealTimes(profile);
  }, 240_000);
  const runsOf = (label: string) => real[label]!;

  const DOC = readFileSync(
    path.join(process.cwd(), 'docs', 'research', 'physique-delivery.md'),
    'utf8',
  );
  const table = DOC.slice(DOC.indexOf('**Four days a week, at times that vary.**'));
  const COLUMNS: MuscleId[] = [
    'side-delts',
    'lats',
    'upper-chest',
    'chest',
    'upper-back',
    'rear-delts',
    'biceps',
    'triceps',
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
      .slice(2, 2 + COLUMNS.length);
  };

  it('gives what the research doc’s table says', () => {
    for (const [label, runs] of Object.entries(real)) {
      expect(rowOf(label), label).toEqual(
        COLUMNS.map((muscle) => meanSets(runs, muscle).toFixed(1)),
      );
    }
  });

  it('has the sessions the goals have, whatever the physique, at every set of times', () => {
    const plain = runsOf('Balanced').map(templatesOf);
    for (const [label, runs] of Object.entries(real)) {
      expect(runs.map(templatesOf), label).toEqual(plain);
    }
  });

  it('the V-taper brings the muscles it names more, and leaves the legs what the goals give them', () => {
    const plain = runsOf('Balanced');
    const shaped = runsOf('V-taper');
    for (const muscle of ['side-delts', 'lats', 'upper-chest'] as const) {
      expect(meanSets(shaped, muscle), muscle).toBeGreaterThanOrEqual(meanSets(plain, muscle) + 1);
    }
    for (const muscle of [...LEGS, 'calves', 'abs'] as const) {
      expect(meanSets(shaped, muscle), muscle).toBeGreaterThanOrEqual(meanSets(plain, muscle));
    }
  });

  it('no physique leaves a muscle under its own week, or trains one too soon more often', () => {
    const plain = runsOf('Balanced');
    for (const [label, runs] of Object.entries(real)) {
      for (const muscle of MUSCLE_IDS) {
        // A quarter of a set reads the same: two sets over the eight runs' six weeks.
        const own = Math.min(meanSets(plain, muscle), weeklyTargets(balanced)[muscle]);
        expect(meanSets(runs, muscle), `${label}: ${muscle}`).toBeGreaterThanOrEqual(own - 0.25);
      }
      expect(tooSoonIn(runs), label).toBeLessThanOrEqual(tooSoonIn(plain));
      for (const muscle of LEGS) {
        const most = Math.max(...runs.flatMap((run) => weeklySets(run, muscle)));
        expect(most, `${label}: ${muscle}`).toBeLessThanOrEqual(20);
      }
    }
  });
});
