import { describe, expect, it } from 'vitest';
import { syntheticRecord } from '../../engine/planning/weeklyPlan';
import { plannedRecord } from '../../engine/planning/weekModel';
import type { PhysiqueShift } from '../../engine/workout/types';
import { generateWorkout } from '../../engine/workoutGenerator/generate';
import { RECORD_NOW } from '../../test/records';
import { createDefaultLocations } from '../validation/location';
import { createDefaultProfile } from '../validation/profile';
import { createSession } from './session';
import { buildWorkoutRecord } from './workoutRecordBuilder';

/**
 * What the Physique Goal changed of a plan goes with every workout made of it: the one the lifter
 * trains, and the ones the app plans ahead as if trained. The session after it is chosen as if the
 * physique had not (`asTheGoalsHadIt`). Synthetic data only.
 */
const [, gym] = createDefaultLocations({ gymAccess: true }, RECORD_NOW);
const planned = generateWorkout({
  profile: createDefaultProfile(RECORD_NOW),
  location: gym,
  history: [],
  now: RECORD_NOW,
  duration: 'default',
});
const shift: PhysiqueShift = { lifts: { 'lateral-raise': { sets: -2 } }, minutes: 1 };
const shaped = { ...planned, physiqueShift: shift };

const MADE = {
  'a workout trained and saved': (workout: typeof planned) =>
    buildWorkoutRecord(createSession('key', workout, RECORD_NOW), {
      now: RECORD_NOW,
      elapsedSeconds: 1800,
      rating: null,
      endedEarly: false,
    }),
  'a day of the week still to come': (workout: typeof planned) =>
    plannedRecord(RECORD_NOW, workout),
  'a day of the plan ahead': (workout: typeof planned) => syntheticRecord(RECORD_NOW, workout),
};

describe('what the physique changed of a plan', () => {
  for (const [name, make] of Object.entries(MADE)) {
    it(`goes with ${name}`, () => {
      expect(make(shaped).physiqueShift).toEqual(shift);
      expect('physiqueShift' in make(planned)).toBe(false);
    });
  }
});
