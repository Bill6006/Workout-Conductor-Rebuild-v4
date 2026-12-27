import { act, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MuscleId } from '../../catalog/muscles/muscles';
import { addLocalDays } from '../../core/time/localDate';
import { createDefaultLocations } from '../../core/validation/location';
import {
  createDefaultProfile,
  type UserProfile,
  type Weekday,
} from '../../core/validation/profile';
import type { WeeksAheadInput } from '../../engine/planning/weeksAhead';
import { allEntries, type GeneratedWorkout } from '../../engine/workout/types';
import { Providers, TEST_NOW, createTestStore } from '../../test/testStore';
import { PhysiqueDay } from './PhysiqueDay';
import { physiqueByDay, physiqueNextLine, physiqueTargetsLine } from './physiqueText';
import { usePhysiqueAhead, type PhysiqueWeek } from './usePhysiqueAhead';

/**
 * Where the Physique Goal is expected to change the week ahead (docs/research/physique-clarity.md), as
 * Today, Plan and the setting read it: worked out while the page is idle and kept. What the sessions
 * themselves are is read in weeksAhead.test.ts.
 */

/** A session of these lifts, and what the goal gave of them or why it gave nothing. */
const session = (
  templateId: string,
  shift: Record<string, number> | null,
  why = 'legs',
): GeneratedWorkout =>
  ({
    templateId,
    title: templateId === 'pull' ? 'Pull' : 'Lower body',
    blocks: [
      {
        id: 'b',
        kind: 'straight',
        entries: Object.entries(shift ?? {})
          .filter(([, sets]) => sets < 0)
          .map(([exerciseId, sets]) => ({
            id: exerciseId,
            exerciseId,
            sets: Array.from({ length: -sets }, () => ({ kind: 'working' })),
          })),
      },
    ],
    ...(shift
      ? {
          physiqueShift: {
            lifts: Object.fromEntries(Object.entries(shift).map(([id, sets]) => [id, { sets }])),
          },
        }
      : { physiqueStill: { why } }),
  }) as unknown as GeneratedWorkout;
const RAISES = { 'lateral-raise': -3, 'cable-triceps-pushdown': 3 };

const run = vi.hoisted(() => ({
  asked: 0,
  fails: false,
  sessions: [] as { days: number; workout: unknown }[],
}));
vi.mock('../../engine/planning/weeksAhead', async (original) => ({
  ...(await original<typeof import('../../engine/planning/weeksAhead')>()),
  sessionsAhead: function* ({ now }: WeeksAheadInput) {
    run.asked += 1;
    yield;
    if (run.fails) throw new Error('no plan');
    return run.sessions.map(({ days, workout }) => ({ at: addLocalDays(now, days), workout }));
  },
}));
/** Plan's own list: a pull day tomorrow, and a lower body the day after. */
vi.mock('../../engine/planning/weeklyPlan', async (original) => ({
  ...(await original<typeof import('../../engine/planning/weeklyPlan')>()),
  planWeek: (_profile: unknown, _location: unknown, _history: unknown, now: string) => [
    { date: now, templateId: 'upper', today: true },
    { date: addLocalDays(now, 1), templateId: 'pull', today: false },
    { date: addLocalDays(now, 2), templateId: 'lower', today: false },
  ],
}));

let bodyweight = 150;
async function lifter(
  physique: UserProfile['physique'] = { goal: 'v-taper' },
  availableDays: Weekday[] = ['mon', 'tue', 'thu', 'fri'],
) {
  const profile = createDefaultProfile(TEST_NOW);
  const { store } = createTestStore({ now: () => TEST_NOW, minOverlayMs: 0 });
  await store.hydrate();
  await store.completeOnboarding(
    {
      ...profile,
      schedule: { ...profile.schedule, availableDays },
      bodyweight: (bodyweight += 1),
      physique,
    },
    createDefaultLocations({ gymAccess: true }, TEST_NOW),
  );
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Providers store={store}>{children}</Providers>
  );
  return {
    store,
    hook: (reading = true) => renderHook(() => usePhysiqueAhead(reading), { wrapper }),
  };
}
const later = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

describe('where the goal is expected to change the week ahead', () => {
  beforeEach(() => {
    run.asked = 0;
    run.fails = false;
    run.sessions = [
      { days: 1, workout: session('pull', RAISES) },
      { days: 2, workout: session('lower', null) },
    ];
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => vi.useRealTimers());

  it('is worked out once the screen stands a moment, and kept for the next one that asks', async () => {
    const { store, hook } = await lifter();
    const { result, unmount } = hook();
    expect(result.current).toMatchObject({ ahead: null, done: false });
    expect(result.current.today).toBe(store.getSnapshot().session!.workout);
    await later(2_000);
    expect(result.current.done).toBe(true);
    expect(result.current.ahead).toEqual({
      still: null,
      sessions: [
        {
          at: addLocalDays(TEST_NOW, 1),
          title: 'Pull',
          change: '+3 sets for side delts, −3 for triceps',
        },
      ],
    });
    unmount();
    // Plan opened after Today has it at once.
    expect(hook().result.current.ahead?.sessions).toHaveLength(1);
    await later(2_000);
    expect(run.asked).toBe(1);
  });

  it('is worked out again once today’s workout changes: the days after it follow from it', async () => {
    // A Wednesday of the plan.
    const { store, hook } = await lifter(undefined, ['mon', 'wed', 'thu', 'fri']);
    const { result } = hook();
    await later(2_000);
    expect(run.asked).toBe(1);
    const [lift] = allEntries(store.getSnapshot().session!.workout.blocks);
    const fewer = store.recalibrate({ type: 'sets', entryId: lift!.id, workingDelta: -1 });
    await later(2_000);
    await fewer;
    await later(2_000);
    expect(run.asked).toBe(2);
    expect(result.current.ahead?.sessions).toHaveLength(1);
  });

  it('has nothing to say of today on a day of rest', async () => {
    const { store, hook } = await lifter();
    expect(hook().result.current.today).toBe(store.getSnapshot().session!.workout);
    const well = { energy: 3, soreness: 1, sleep: 3, motivation: 3 };
    const rested = store.recalibrate({
      type: 'readiness',
      readiness: { ...well, jointDiscomfort: [], timePressure: false, illness: 'body' },
    });
    await later(1000);
    await rested;
    expect(hook().result.current.today).toBeNull();
  });

  it('names no session Plan lists as another, only its day', async () => {
    run.sessions = [{ days: 2, workout: session('pull', RAISES) }];
    const { hook } = await lifter();
    const { result } = hook();
    await later(2_000);
    expect(result.current.ahead?.sessions[0]).toMatchObject({ title: null });
    expect(physiqueNextLine(result.current)).toMatch(/^Likely [A-Z][a-z]{2}: \+3 sets/);
  });

  it('says why the week holds none', async () => {
    run.sessions = [
      { days: 1, workout: session('pull', null, 'needed') },
      { days: 2, workout: session('lower', null) },
    ];
    const { hook } = await lifter();
    const { result } = hook();
    await later(2_000);
    expect(physiqueNextLine(result.current)).toBe(
      'No change likely in the next 7 days: your other muscles need their own sets.',
    );
  });

  it('works out nothing with no goal to build toward, nor for a screen with no use for it', async () => {
    const { hook } = await lifter({ goal: 'balanced' });
    expect(hook().result.current).toEqual({ today: null, ahead: null, done: true });
    const other = await lifter();
    expect(other.hook(false).result.current).toEqual({ today: null, ahead: null, done: true });
    await later(5_000);
    expect(run.asked).toBe(0);
  });

  it('is left out where it cannot be worked out, and the screen stands', async () => {
    run.fails = true;
    const { hook } = await lifter();
    const { result } = hook();
    await later(2_000);
    expect(result.current).toMatchObject({ ahead: null, done: true });
    expect(physiqueNextLine(result.current)).toBeNull();
  });
});

const goal = (muscles?: MuscleId[]): UserProfile => ({
  ...createDefaultProfile(TEST_NOW),
  physique: muscles ? { goal: 'custom', emphasis: muscles } : { goal: 'v-taper' },
});
const THURSDAY = '2026-12-24T17:00:00';
const FRIDAY = '2026-12-25T17:00:00';
const change = { at: THURSDAY, title: 'Pull', change: '+3 sets for side delts' };

describe('the goal on a day, a row for each', () => {
  const rows = (week: PhysiqueWeek, profile = goal(), aim = true) => {
    const { container, unmount } = render(<PhysiqueDay profile={profile} week={week} aim={aim} />);
    const text = [...container.querySelectorAll('dl > div')].map((row) =>
      [...row.children].map((cell) => cell.textContent),
    );
    unmount();
    return text;
  };
  const today = session('lower', null);

  it('says what it is for, what it changed today and what it is likely to change next', () => {
    expect(rows({ today, ahead: { sessions: [change], still: null }, done: true })).toEqual([
      ['Goal', 'V-taper: side delts, lats and 3 more'],
      ['Today', 'No change: leg and core sets stay.'],
      ['Next', 'Likely Thu, Pull: +3 sets for side delts.'],
    ]);
  });

  it('leaves out what there is none of: the aim beside its choices, a rest day, a goal of none', () => {
    const ahead = { sessions: [], still: null };
    expect(rows({ today: null, ahead, done: true }, goal(['lats', 'calves']), false)).toEqual([
      ['Next', 'No change likely in the next 7 days.'],
    ]);
    expect(rows({ today, ahead: null, done: true }).map(([name]) => name)).toEqual([
      'Goal',
      'Today',
    ]);
    expect(rows({ today, ahead, done: true }, createDefaultProfile(TEST_NOW))).toEqual([]);
    expect(rows({ today, ahead, done: true }, goal([]))).toEqual([]);
  });

  it('holds the row for what comes next while it is worked out', () => {
    render(<PhysiqueDay profile={goal()} week={{ today, ahead: null, done: false }} />);
    expect(screen.getByTestId('physique-next')).toHaveTextContent('Working out the week ahead…');
    expect(screen.getByTestId('physique-next')).toHaveAttribute('data-working');
  });

  it('names the first session it is likely to change, of several', () => {
    const sessions = [change, { ...change, at: FRIDAY, change: '+1 set for lats' }];
    expect(physiqueNextLine({ ahead: { sessions, still: null }, done: true })).toBe(
      'Likely Thu, Pull: +3 sets for side delts.',
    );
  });
});

describe('the goal on Plan', () => {
  const week = [
    { date: '2026-12-22T17:00:00', templateId: 'pull', today: true },
    { date: THURSDAY, templateId: 'pull', today: false },
    { date: FRIDAY, templateId: 'lower', today: false },
  ];

  it('marks today as its workout has it, and a session to come as likely', () => {
    const today = session('pull', RAISES);
    const marked = physiqueByDay(goal(), week, {
      today,
      ahead: { sessions: [change, { ...change, at: FRIDAY, title: null }], still: null },
      done: true,
    });
    expect([...marked]).toEqual([
      [week[0]!.date, 'V-taper: +3 sets for side delts, −3 for triceps'],
      // Friday's is not the session Plan lists, so nothing is said of that one.
      [THURSDAY, 'V-taper, likely: +3 sets for side delts'],
    ]);
    // Nor of today's where Plan lists another.
    const other = [{ ...week[0]!, templateId: 'upper' }];
    expect(physiqueByDay(goal(), other, { today, ahead: null, done: true }).size).toBe(0);
  });

  it('says what the goal asks of the week apart from what it changes', () => {
    const raises = 'V-taper raises the weekly targets of side delts, lats, upper chest and 2 more.';
    expect(physiqueTargetsLine(goal(), false)).toBe(raises);
    expect(physiqueTargetsLine(goal(), true)).toBe(
      `${raises} What it changes is under each session above.`,
    );
    expect(physiqueTargetsLine(goal(['lats', 'calves']), false)).toBe(
      'Custom raises the weekly targets of lats and calves.',
    );
  });
});
