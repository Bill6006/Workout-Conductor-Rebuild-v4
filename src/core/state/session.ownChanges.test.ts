import { describe, expect, it } from 'vitest';
import { generateWorkout } from '../../engine/workoutGenerator/generate';
import { RECORD_NOW } from '../../test/records';
import { createMemoryStorage } from '../storage/localSettings';
import { createDefaultLocations } from '../validation/location';
import { createDefaultProfile } from '../validation/profile';
import { SESSION_KEY, createSession, readSession, writeSession } from './session';

/**
 * What the lifter changed by hand, kept with the workout until it is saved
 * (docs/research/adaptive-learning.md, Your own changes): the phone may put the app away mid-workout,
 * and the workout still says it at the end. Synthetic data only.
 */
const [, gym] = createDefaultLocations({ gymAccess: true }, RECORD_NOW);

function open() {
  const workout = generateWorkout({
    profile: { ...createDefaultProfile(RECORD_NOW), bodyweight: 185 },
    location: gym!,
    history: [],
    now: RECORD_NOW,
    duration: 'default',
  });
  return createSession('key', workout, RECORD_NOW);
}
const kept = (stored: unknown) => {
  const storage = createMemoryStorage();
  storage.setItem(SESSION_KEY, JSON.stringify(stored));
  return readSession(storage);
};

describe('a session put away and opened again', () => {
  it('keeps the rests changed by hand and the lifts left out', () => {
    const session = open();
    const restTaps = { 'e-1:0': 30, 'e-1:1': -15 };
    const leftOut = [
      { exerciseId: 'lateral-raise', why: 'skip' as const },
      { exerciseId: 'cable-fly', why: 'comfort' as const },
    ];
    const storage = createMemoryStorage();
    writeSession(
      { ...session, restTaps, constraints: { ...session.constraints, leftOut } },
      storage,
    );
    expect(readSession(storage)?.restTaps).toEqual(restTaps);
    expect(readSession(storage)?.constraints.leftOut).toEqual(leftOut);
  });

  it('drops one that does not read, alone, and has none where none was saved', () => {
    const session = open();
    const broken = {
      ...session,
      restTaps: { 'e-1:0': 'long' },
      constraints: { ...session.constraints, leftOut: [{ why: 'skip' }] },
    };
    expect(kept(broken)?.workout).toEqual(kept(session)?.workout);
    expect(kept(broken)?.restTaps).toBeUndefined();
    expect(kept(broken)?.constraints.leftOut).toBeUndefined();
    expect(kept(session)?.restTaps).toBeUndefined();
    expect(kept(session)?.constraints.leftOut).toBeUndefined();
  });
});
