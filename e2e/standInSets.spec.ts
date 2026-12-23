import { expect, test, type Page } from '@playwright/test';
import { leadWithTheWeeks, logger, storedLifts, type StoredEntry } from './hardStart';
import { ensureProfile, expectNoHorizontalOverflow, skipWarmupIfShown } from './helpers';

/**
 * A lift that hurts partway (docs/reports/stand-in-sets.md) in a real browser: what comes in for it
 * has the sets it had left, and keeps to them when the day is planned again. Synthetic data only.
 */

/** Five in the afternoon of the coming Tuesday on this device: a training day of the defaults. */
function comingTuesday(): Date {
  const date = new Date();
  date.setHours(17, 0, 0, 0);
  date.setDate(date.getDate() + ((2 - date.getDay() + 7) % 7 || 7));
  return date;
}

const working = (entry: StoredEntry | undefined) =>
  (entry?.sets ?? []).filter((set) => set.kind === 'working').length;
const settled = (page: Page) =>
  expect(page.getByTestId('calibration-overlay')).toBeHidden({ timeout: 8_000 });

test('a lift that hurts partway leaves the sets it had left, however the day is planned again', async ({
  page,
}, testInfo) => {
  await page.clock.install({ time: comingTuesday() });
  await page.clock.resume();
  await ensureProfile(page);
  // Ninety minutes leave room: some lifts hold a set or two more for what the week is short of.
  await page.goto('./#/settings/schedule');
  await page
    .getByRole('radiogroup', { name: 'Typical workout length' })
    .getByRole('radio', { name: /^90/ })
    .click();
  await expect(page.getByTestId('settings-save-status')).toHaveText(
    'Saved and verified on this device',
  );
  await settled(page);
  await page.goto('./#/today');
  await expect(page.getByTestId('start-workout')).toBeVisible();
  const lift = await leadWithTheWeeks(page);
  const planned = working(lift);
  expect(planned).toBeGreaterThan(3);

  await page.getByTestId('start-workout').click();
  await expect(page.getByTestId('workout-stats')).toBeVisible();
  await skipWarmupIfShown(page);
  // One set of it; its partner in the pair comes next, with no rest between.
  await logger(page).getByTestId('log-set').click();
  await expect(page.getByTestId('undo-set').first()).toBeVisible();

  await page.goto('./#/today');
  const row = (id: string) =>
    page.locator(`[data-testid="workout-entry"][data-exercise-id="${id}"]`);
  await row(lift.exerciseId).click();
  await page.getByRole('combobox', { name: 'Which joint hurts?' }).selectOption('shoulder');
  await page.getByRole('button', { name: 'Hurts, protect it' }).click();
  const summary = page.getByTestId('recalibration-summary');
  await expect(summary).toContainText(/Protecting your shoulder: /);
  await settled(page);
  /** What came in for it: its exercise and its working sets. */
  const standIn = async () => {
    const entry = (await storedLifts(page)).find(
      (one) => one.slot === lift.slot && one.exerciseId !== lift.exerciseId,
    );
    return { id: entry?.exerciseId ?? '', sets: working(entry) };
  };
  const cameIn = await standIn();
  expect(cameIn.sets).toBe(planned - 1);
  await expect(row(lift.exerciseId).getByTestId('entry-meta')).toContainText(
    `Stopped: 1 of ${planned} sets done`,
  );
  await expect(row(cameIn.id).getByTestId('entry-meta')).toContainText(`${planned - 1} × `);

  // Another length plans the rest of the day again: never more, though a shorter one may have fewer.
  await page.getByTestId('duration-select').selectOption('45');
  await settled(page);
  expect((await standIn()).sets).toBeLessThan(planned);
  await page.getByTestId('duration-select').selectOption('default');
  await settled(page);
  const last = await standIn();
  expect(last.sets).toBe(planned - 1);
  await expect(row(last.id).getByTestId('entry-meta')).toContainText(`${planned - 1} × `);
  await expectNoHorizontalOverflow(page);
  await row(last.id).screenshot({ path: testInfo.outputPath('stand-in.png') });
});
