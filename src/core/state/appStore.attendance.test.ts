import { describe, expect, it } from 'vitest';
import { standsIn } from '../../engine/planning/attendance';
import { createDefaultLocations } from '../validation/location';
import { createDefaultProfile } from '../validation/profile';
import type { WorkoutRecord } from '../validation/workoutRecord';
import { record } from '../../test/records';
import { createTestStore } from '../../test/testStore';

/**
 * The weeks really trained, through the app itself (docs/research/adaptive-learning.md, Attendance):
 * a day not ticked that the lifter trains every week gets a session of the plan, and forgetting the
 * weeks makes it a catch-up again. Every workout here is made up.
 */

/** Wednesday the 2nd of September 2026, the default schedule's day off. */
const WEDNESDAY = new Date(2026, 8, 2, 17).toISOString();
const daysBefore = (days: number) => new Date(2026, 8, 2 - days, 17).toISOString();
const benchOn = (days: number): WorkoutRecord => ({
  ...record(
    0,
    'barbell-bench-press',
    [
      [8, 135, 2],
      [8, 135, 2],
      [8, 135, 2],
    ],
    [6, 10],
    2,
  ),
  id: `w-${days}`,
  startedAt: daysBefore(days),
  completedAt: daysBefore(days),
});

async function openOnWednesday() {
  let now = daysBefore(60);
  const { store } = createTestStore({ now: () => now });
  await store.hydrate();
  await store.completeOnboarding(
    createDefaultProfile(now),
    createDefaultLocations({ gymAccess: true }, now),
  );
  now = WEDNESDAY;
  const db = await store.getDatabase();
  // Five weeks of Monday, Wednesday and Thursday, on a schedule of four days: Mon, Tue, Thu, Fri.
  for (let week = 1; week <= 5; week += 1) {
    for (const days of [1, 0, -1]) await db.put('workouts', benchOn(week * 7 + days + 1));
  }
  // This week, Monday alone.
  await db.put('workouts', benchOn(2));
  await store.hydrate();
  store.refreshSession();
  return store;
}

describe('a day not ticked that the lifter trains every week', () => {
  it('gets the session the split has next, not a catch-up; the weeks forgotten, a catch-up', async () => {
    const store = await openOnWednesday();
    const read = () => {
      const { profile, readHistory, learnedResets, session } = store.getSnapshot();
      return {
        own: standsIn(profile!, readHistory, WEDNESDAY, learnedResets),
        catchUp: session!.constraints.catchUp?.kind,
      };
    };
    expect(read().own).toBe(true);
    expect(read().catchUp).toBeUndefined();
    await store.resetLearned('attendance');
    expect(read().own).toBe(false);
    expect(read().catchUp).toBe('catch-up');
  });
});
