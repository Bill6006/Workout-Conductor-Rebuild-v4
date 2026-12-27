import { describe, expect, it } from 'vitest';
import { generateWorkout } from '../../engine/workoutGenerator/generate';
import { RECORD_NOW } from '../../test/records';
import { createMemoryStorage } from '../storage/localSettings';
import { createDefaultLocations } from '../validation/location';
import { createDefaultProfile } from '../validation/profile';
import { SESSION_KEY, createSession, readSession, writeSession } from './session';

/**
 * What the Physique Goal a workout was begun for asked of the week, kept once another is chosen under
 * way (docs/research/physique-clarity.md): it reads back after a reload, and one that cannot be read is
 * dropped alone, never the session. Synthetic data only.
 */
const [, gym] = createDefaultLocations({ gymAccess: true }, RECORD_NOW);
const ASKED = { lats: 3, 'side-delts': 3, biceps: 1 };

function stored(constraints: Record<string, unknown>) {
  const workout = generateWorkout({
    profile: { ...createDefaultProfile(RECORD_NOW), bodyweight: 185 },
    location: gym!,
    history: [],
    now: RECORD_NOW,
    duration: 'default',
  });
  const storage = createMemoryStorage();
  writeSession(createSession('key', workout, RECORD_NOW), storage);
  const raw = JSON.parse(storage.getItem(SESSION_KEY)!) as { constraints: object };
  raw.constraints = { ...raw.constraints, ...constraints };
  storage.setItem(SESSION_KEY, JSON.stringify(raw));
  return readSession(storage);
}

describe('what the goal before asked of the week, in the stored session', () => {
  it('reads back as it was saved', () => {
    const read = stored({ carry: { lats: 5 }, carryAsked: ASKED });
    expect(read?.constraints).toMatchObject({ carry: { lats: 5 }, carryAsked: ASKED });
  });

  it('is dropped alone when it cannot be read, the need and the rest kept', () => {
    for (const broken of [{ elbows: 3 }, { lats: -1 }, { lats: 'three' }, 7]) {
      const read = stored({ carry: { lats: 5 }, carryAsked: broken });
      expect(read?.constraints.carry).toEqual({ lats: 5 });
      expect(read?.constraints.carryAsked).toBeUndefined();
    }
  });

  it('is none in a session from before it was kept', () => {
    expect(stored({ carry: { lats: 5 } })?.constraints).not.toHaveProperty('carryAsked');
  });
});
