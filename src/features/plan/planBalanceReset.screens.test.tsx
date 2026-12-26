import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { createDefaultLocations } from '../../core/validation/location';
import { createDefaultProfile } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { learnedRecovery, recoveryWindows } from '../../engine/recovery/recovery';
import { Providers, TEST_NOW, createTestStore } from '../../test/testStore';

vi.mock('../library/useCustomMedia', () => ({ useCustomMedia: () => null }));
vi.mock('../../core/time/clock', async (original) => ({
  ...(await original<typeof import('../../core/time/clock')>()),
  useNow: () => Date.parse(PLAN_NOW),
  useMomentReached: () => false,
}));

/**
 * The first adversarial review of Maintenance 33: the Plan screen's recovery balance ignored the
 * lifter's reset of what the app learned of their recovery.
 *
 * A synthetic log of bench press sessions a rep short of failure (a 36 h window for the chest) whose
 * sessions back early held as well as the rested ones, so the lifter's windows are learned an eighth
 * shorter (32 h); the last session 20 h before now. The lifter taps "Forget your recovery" on the
 * learned page (`resetLearned('recovery')`), then opens Plan: its balance reads the windows as the
 * coach, the completion and the schedule card do, without what was forgotten. It said "Chest (12 h
 * left)" of the forgotten window where the coach's own read 16 h.
 *
 * Synthetic data only.
 */

const PLAN_NOW = '2026-09-02T12:01:00.000Z';
const HOUR = 3_600_000;

/** A bench press session `hoursAgo` before the Plan screen's clock: three sets of 5 at 1 in reserve. */
function bench(hoursAgo: number, weight: number): WorkoutRecord {
  const when = new Date(Date.parse(PLAN_NOW) - hoursAgo * HOUR).toISOString();
  return {
    id: `bench-${hoursAgo}`,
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
        exerciseId: 'barbell-bench-press',
        plannedSets: 3,
        sets: [0, 1, 2].map((setIndex) => ({
          kind: 'working' as const,
          reps: 5,
          weight,
          rir: 1,
          completed: true,
          setIndex,
          targetReps: [4, 6] as [number, number],
          targetRir: 1,
        })),
      },
    ],
  };
}

/**
 * Four rested sessions 72 h apart, then two dozen rounds of a rested session and one a day after it,
 * every first set at 200 lb: the sessions back early hold as well as rested ones, so every window is
 * an eighth shorter. The last (early) session ends 20 h before the Plan screen's clock.
 */
function learnedShorter(): WorkoutRecord[] {
  const plan: number[] = [];
  let t = 0;
  for (let i = 0; i < 4; i += 1) {
    plan.push(t);
    t += 72;
  }
  for (let i = 0; i < 24; i += 1) {
    plan.push(t, t + 24);
    t += 24 + 72;
  }
  const last = t - 72;
  return plan.map((at) => bench(last - at + 20, 200));
}

/** A log on the Plan screen: hydrated, what the app learned of `forget` forgotten, and Plan open. */
async function openPlan(history: WorkoutRecord[], forget?: 'attendance') {
  const { store } = createTestStore();
  await store.hydrate();
  await store.completeOnboarding(
    { ...createDefaultProfile(TEST_NOW), bodyweight: 185 },
    createDefaultLocations({ gymAccess: true }, TEST_NOW),
  );
  const db = await store.getDatabase();
  for (const record of history) await db.put('workouts', record);
  await store.hydrate();
  if (forget) await store.resetLearned(forget);
  act(() => {
    window.location.hash = '#/plan';
  });
  return render(
    <Providers store={store}>
      <App />
    </Providers>,
  );
}

describe('the deload the Plan screen suggests', () => {
  it('starts on the day the lifter trains next, and on the ticked one once that is forgotten', async () => {
    // Mon, Tue, Thu, Fri ticked, Wednesday trained in Thursday's place: today, and next is Friday.
    const days = (ago: number, weekdays: number[]) =>
      weekdays.map((day) => bench(168 * ago + 24 * (2 - day), 200));
    const tired = days(0, [0, 1]).map((record) => ({
      ...record,
      rating: { effort: 'too-hard' as const, pain: false, energyAfter: 2, note: '' },
      entries: record.entries.map((entry) => ({
        ...entry,
        sets: entry.sets.map((set) => ({ ...set, rir: 0 })),
      })),
    }));
    const history = [
      ...days(5, [0, 1, 3, 4]),
      ...[4, 3, 2, 1].flatMap((ago) => days(ago, [0, 1, 2, 4])),
      ...tired,
    ];
    const { unmount } = await openPlan(history);
    expect((await screen.findByText(/A deload week is suggested/)).parentElement).toHaveTextContent(
      'from Fri, Sep 4 to Thu, Sep 10',
    );
    unmount();
    await openPlan(history, 'attendance');
    expect((await screen.findByText(/A deload week is suggested/)).parentElement).toHaveTextContent(
      'from Thu, Sep 3 to Wed, Sep 9',
    );
  });
});

describe('the Plan screen after "Forget your recovery"', () => {
  it('reads the windows as the coach does, without what was forgotten', async () => {
    const history = learnedShorter();
    // As built: 4 h shorter from the whole log, and nothing after a reset.
    expect(learnedRecovery(history).factor).toBe(0.875);
    expect(recoveryWindows(history).get('chest')?.hours).toBe(32);
    expect(recoveryWindows(history, { resets: { recovery: TEST_NOW } }).get('chest')?.hours).toBe(
      36,
    );

    const { store } = createTestStore();
    await store.hydrate();
    await store.completeOnboarding(
      { ...createDefaultProfile(TEST_NOW), bodyweight: 185 },
      createDefaultLocations({ gymAccess: true }, TEST_NOW),
    );
    const db = await store.getDatabase();
    for (const record of history) await db.put('workouts', record);
    await store.hydrate();
    await store.resetLearned('recovery');
    const state = store.getSnapshot();
    expect(state.learnedResets.recovery).toBe(TEST_NOW);
    // The coach's windows (`tooSoonSignals` passes the resets): 36 h, 16 h of them left.
    const coach = recoveryWindows(state.readHistory, {
      now: PLAN_NOW,
      resets: state.learnedResets,
    }).get('chest')!;
    expect(coach.hours).toBe(36);

    act(() => {
      window.location.hash = '#/plan';
    });
    render(
      <Providers store={store}>
        <App />
      </Providers>,
    );
    const balance = await screen.findByTestId('recovery-balance');
    expect(balance.textContent).toContain('Chest (16 h left)');
    expect(balance.textContent).not.toContain('Chest (12 h left)');
  });
});
