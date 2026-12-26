import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createDefaultLocations } from '../../core/validation/location';
import { createDefaultProfile } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { learnedRecovery } from '../../engine/recovery/recovery';
import { LearnedValues } from './LearnedValues';
import { Providers, createTestStore } from '../../test/testStore';

/**
 * The third adversarial review of Maintenance 33: the learned page's "Your recovery" read the log as
 * logged, while every window the app uses reads it as the rules read it, through the lifter's reserve
 * checks.
 *
 * A hybrid lifter who opted in to reserve checks: four weekly cable curl sessions end in a check, 10
 * reps judged 2 in reserve, 14 in all, so every covered reserve is read 2 higher. Then 18 more, three
 * sets of 10 at 40 lb logged at 2 in reserve, a day or two and a half apart. As logged the curls are
 * hard work, nine of them back early; as the rules read them they are light work, which sets no window
 * and teaches nothing. The page shows what the windows in use learned.
 *
 * Synthetic data only.
 */

const NOW = '2026-09-30T12:00:00.000Z';
const HOUR = 3_600_000;

function curls(at: number, id: string, check: boolean): WorkoutRecord {
  const when = new Date(at).toISOString();
  const set = {
    kind: 'working' as const,
    reps: 10,
    weight: 40,
    rir: 2,
    completed: true,
    targetReps: [10, 15] as [number, number],
    targetRir: 2,
    targetWeight: 40,
    loggedAt: when,
  };
  return {
    id,
    startedAt: when,
    completedAt: when,
    locationId: 'gym',
    templateId: 'pull-arms',
    endedEarly: false,
    rating: null,
    skippedExerciseIds: [],
    painJoints: [],
    readiness: null,
    prs: [],
    entries: [
      {
        exerciseId: 'cable-curl',
        plannedSets: 3,
        sets: [
          { ...set, setIndex: 0 },
          { ...set, setIndex: 1 },
          check
            ? { ...set, setIndex: 2, reserveCheck: { total: 14, style: 'hybrid' } }
            : { ...set, setIndex: 2 },
        ],
      },
    ],
  };
}

function history(): WorkoutRecord[] {
  const records: WorkoutRecord[] = [];
  let at = Date.parse(NOW) - 60 * 24 * HOUR;
  for (let week = 0; week < 4; week += 1) {
    records.push(curls(at, `check-${week}`, true));
    at += 7 * 24 * HOUR;
  }
  for (let session = 0; session < 18; session += 1) {
    at += (session % 2 === 0 ? 24 : 60) * HOUR;
    records.push(curls(at, `curls-${session}`, false));
  }
  return records;
}

describe('the learned page’s recovery', () => {
  it('shows what the windows in use learned', async () => {
    const { store } = createTestStore({ now: () => NOW });
    await store.hydrate();
    await store.completeOnboarding(
      { ...createDefaultProfile(NOW), programStyle: 'hybrid', reserveCheck: true },
      createDefaultLocations({ gymAccess: true }, NOW),
    );
    const db = await store.getDatabase();
    for (const record of history()) await db.put('workouts', record);
    await store.hydrate();

    const { history: logged, readHistory, learnedResets } = store.getSnapshot();
    // The windows every screen reads learned nothing: the curls are light work there.
    expect(learnedRecovery(logged, learnedResets).early).toBeGreaterThanOrEqual(8);
    expect(learnedRecovery(readHistory, learnedResets)).toMatchObject({ enough: false, early: 0 });

    render(
      <Providers store={store}>
        <LearnedValues />
      </Providers>,
    );
    const recovery = screen.getByTestId('learned-recovery');
    expect(recovery.textContent ?? '').toContain('Nothing learned yet');
    expect(recovery.textContent ?? '').not.toContain('done again inside');
  });
});
