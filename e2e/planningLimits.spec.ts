import { expect, test, type Page } from '@playwright/test';
import { judgeableStart, logSet, storedLifts } from './hardStart';
import { ensureProfile } from './helpers';

/**
 * The planning limits (docs/reports/planning-limits.md) in a real browser: after a hard start the
 * sets a short week adds stay held back, whatever is changed next, and come back with the plan; and
 * Progress reads last week's sets alone. Synthetic data only.
 */

const DAY = 86_400_000;

/** Five in the afternoon of the coming Tuesday on this device: a training day of the defaults. */
function comingTuesday(): Date {
  const date = new Date();
  date.setHours(17, 0, 0, 0);
  date.setDate(date.getDate() + ((2 - date.getDay() + 7) % 7 || 7));
  return date;
}

const working = (sets: Record<string, unknown>[]) =>
  sets.filter((set) => set.kind === 'working').length;
/** Each lift's working sets, and those of them the week's need gave. */
const counts = async (page: Page) =>
  Object.fromEntries(
    (await storedLifts(page)).map((entry) => [
      entry.exerciseId,
      { sets: working(entry.sets), week: entry.carried ?? 0 },
    ]),
  );
const settled = (page: Page) =>
  expect(page.getByTestId('calibration-overlay')).toBeHidden({ timeout: 8_000 });

test.describe('the sets a short week adds, after a hard start', () => {
  test('stay held back through a change, and come back with the plan', async ({ page }) => {
    await page.clock.install({ time: comingTuesday() });
    await page.clock.resume();
    await ensureProfile(page);
    await page.goto('./#/settings/schedule');
    await page
      .getByRole('radiogroup', { name: 'Typical workout length' })
      .getByRole('radio', { name: /^90/ })
      .click();
    await expect(page.getByTestId('settings-save-status')).toHaveText(
      'Saved and verified on this device',
    );
    await settled(page);
    // Ninety minutes leave room: some lifts hold a set or two more for the week.
    const held = async () =>
      Object.entries(await counts(page)).filter(([, count]) => count.week > 0);
    await expect.poll(async () => (await held()).length).toBeGreaterThan(0);
    await page.goto('./#/today');
    await expect(page.getByTestId('start-workout')).toBeVisible();

    const begun = await judgeableStart(page);
    const plan = await counts(page);
    const extra = (await held()).filter(([id]) => !begun.includes(id));
    expect(extra.length).toBeGreaterThan(0);
    await page.getByTestId('start-workout').click();
    await expect(page.getByTestId('workout-stats')).toBeVisible();
    await logSet(page, true);
    await logSet(page, false);
    await logSet(page, false);
    await logSet(page, true);
    const summary = page.getByTestId('recalibration-summary');
    await expect(summary).toContainText(/^Eased for a hard start/);

    // Each holds a set fewer of its own, and none of the week's.
    const eased = await counts(page);
    for (const [id, count] of extra) {
      expect(eased[id], id).toEqual({ sets: count.sets - count.week - 1, week: 0 });
    }

    // A change after it: they came back, one of them as the lift's own.
    await page.getByRole('button', { name: 'Options' }).first().click();
    await page.getByRole('button', { name: 'Pin', exact: true }).click();
    await expect(summary).toContainText(/^Pinned /);
    expect(await counts(page)).toEqual(eased);

    // The set undone, the start is no hard one: the plan is back whole, theirs among it.
    await page.getByTestId('undo-set').click();
    await expect(summary).toContainText(/^Back to plan/);
    expect(await counts(page)).toEqual(plan);
  });
});

test.describe('last week on Progress', () => {
  test('is last week’s sets alone', async ({ page }) => {
    const now = comingTuesday();
    await page.clock.install({ time: now });
    await page.clock.resume();
    await ensureProfile(page);
    // Three sets of Romanian deadlifts yesterday, and on two days of the week before.
    const records = [1, 8, 11].map((days) => {
      const at = new Date(now.getTime() - days * DAY).toISOString();
      return {
        id: `limits-${days}`,
        startedAt: at,
        completedAt: at,
        locationId: 'gym',
        templateId: 'lower',
        endedEarly: false,
        rating: null,
        skippedExerciseIds: [],
        painJoints: [],
        readiness: null,
        prs: [],
        entries: [
          {
            exerciseId: 'romanian-deadlift',
            sets: [10, 10, 10].map((reps) => ({
              kind: 'working',
              reps,
              weight: 135,
              rir: 2,
              completed: true,
              targetReps: [8, 12],
              targetRir: 2,
            })),
          },
        ],
      };
    });
    await page.evaluate(async (list) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('workout-conductor-v4');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(['workouts'], 'readwrite');
        for (const item of list) tx.objectStore('workouts').put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    }, records);
    await page.reload();
    await page.goto('./#/progress');
    const panel = page
      .getByTestId('score-panel')
      .filter({ hasText: 'Completed working sets in the last 7 days per muscle' });
    await panel.locator('summary').click();
    await expect(panel.getByText(/^Hamstrings: /)).toHaveText(
      /^Hamstrings: 3 direct \+ 0 indirect of .+; last week 6$/,
    );
  });
});
