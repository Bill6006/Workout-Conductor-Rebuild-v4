import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { ensureProfile, sheetGivenBack, skipWarmupIfShown, TABS, tickToday } from './helpers';

/**
 * Real screenshots of the working application, used as phase evidence.
 * Output folder comes from SCREENSHOT_DIR (see scripts/screenshots.mjs).
 *
 * The five tabs are captured on every device project; onboarding steps, sheets,
 * and the full-page Today capture come from the primary Android project only,
 * which keeps the committed evidence set small.
 */

const screenshotDir = process.env.SCREENSHOT_DIR ?? path.join('test-results', 'screenshots');
const PRIMARY_PROJECT = 'android-412';

async function settleToasts(page: Page) {
  // Only the toast region; the recalibration summary is a status too and may stay.
  await expect(page.locator('[role="status"][aria-live="polite"] > *')).toHaveCount(0, {
    timeout: 8_000,
  });
}

async function capture(page: Page, testInfo: TestInfo, name: string, fullPage = false) {
  mkdirSync(screenshotDir, { recursive: true });
  await page.waitForLoadState('networkidle');
  await settleToasts(page);
  if (fullPage) {
    // Fixed elements would repeat mid-page in a full-page capture.
    await page.addStyleTag({ content: 'nav[aria-label="Primary"] { display: none !important; }' });
  }
  await page.screenshot({
    path: path.join(screenshotDir, `${testInfo.project.name}-${name}.png`),
    fullPage,
  });
}

test.describe('screenshots @screenshots', () => {
  test('onboarding steps', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== PRIMARY_PROJECT, 'primary project only');
    await page.goto('./');
    await expect(
      page.getByRole('heading', { level: 1, name: 'What are you training for?' }),
    ).toBeVisible();
    await capture(page, testInfo, 'onboarding-1-goals');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'How often, and how long?' }),
    ).toBeVisible();
    await capture(page, testInfo, 'onboarding-2-schedule');
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Where do you train?' }),
    ).toBeVisible();
    await capture(page, testInfo, 'onboarding-3-places');
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Anything to work around?' }),
    ).toBeVisible();
    await capture(page, testInfo, 'onboarding-5-limitations');
  });

  test('main tabs', async ({ page }, testInfo) => {
    await ensureProfile(page);
    for (const tab of TABS) {
      await page.goto(`./#/${tab.id}`);
      await expect(page.getByRole('heading', { level: 1, name: tab.label })).toBeVisible();
      await capture(page, testInfo, tab.id);
    }
    if (testInfo.project.name === PRIMARY_PROJECT) {
      await page.goto('./#/today');
      await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
      await capture(page, testInfo, 'today-full', true);
      await page.getByTestId('duration-select').selectOption('15');
      await expect(page.getByTestId('workout-estimate')).toContainText('Fitted to 15 min');
      await capture(page, testInfo, 'today-15-min');
      await page.getByTestId('duration-select').selectOption('default');
      await expect(page.getByTestId('workout-estimate')).toHaveCount(0);

      // Phase 4: the calibration overlay (held open by ?slowCalibration=1), the change summary,
      // the session-only actions, and the recalibration log.
      await page.goto('./?slowCalibration=1#/today');
      await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
      await page.getByTestId('duration-select').selectOption('30');
      const overlay = page.getByTestId('calibration-overlay');
      await expect(overlay).toBeVisible();
      // Let the evaluation list finish its short fade-in; the overlay is held for 2.5 s here.
      await page.waitForTimeout(700);
      await page.screenshot({
        path: path.join(screenshotDir, `${testInfo.project.name}-calibration-overlay.png`),
      });
      await expect(overlay).toBeHidden({ timeout: 10_000 });
      await expect(page.getByTestId('recalibration-summary')).toBeVisible();
      await capture(page, testInfo, 'today-recalibrated');

      await page.getByTestId('coach-card').scrollIntoViewIfNeeded();
      await capture(page, testInfo, 'today-coach-card');
      await page.getByTestId('location-open').click();
      await expect(page.getByRole('dialog', { name: 'Where are you training?' })).toBeVisible();
      // Let the sheet's fade-in finish so the capture is crisp.
      await page.waitForTimeout(500);
      await capture(page, testInfo, 'today-location-sheet');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
      await page.getByTestId('readiness-open').click();
      await expect(page.getByRole('dialog', { name: 'Quick check-in' })).toBeVisible();
      await capture(page, testInfo, 'today-readiness-check-in');
      await page.keyboard.press('Escape');
      await page.getByTestId('workout-entry').nth(1).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page
        .getByRole('dialog')
        .getByRole('heading', { name: 'This session only' })
        .scrollIntoViewIfNeeded();
      await capture(page, testInfo, 'today-session-actions');
      await page.getByRole('button', { name: 'Equipment busy' }).click();
      await expect(page.getByTestId('recalibration-summary')).toContainText('busy');
      await page.goto('./#/workout');
      await expect(page.getByTestId('calibration-log')).toBeVisible();
      await capture(page, testInfo, 'workout-recalibration-log');

      // Phase 7: Plan with the week, targets, recovery, and a saved workout; Progress with
      // explained scores and history.
      await page.goto('./#/plan');
      await expect(page.getByTestId('week-plan')).toBeVisible();
      await page.getByTestId('saved-workout-name').fill('Push day A');
      await page.getByTestId('save-workout-button').click();
      await expect(page.getByTestId('saved-workout-row')).toHaveCount(1);
      await capture(page, testInfo, 'plan-week-and-saved', true);
      await page.goto('./#/progress');
      await expect(page.getByTestId('consistency-hero')).toBeVisible();
      await page.getByTestId('score-panel').first().locator('summary').click();
      await capture(page, testInfo, 'progress-scores', true);
    }
  });

  test('sheets', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== PRIMARY_PROJECT, 'primary project only');
    await ensureProfile(page);
    await page.goto('./#/plan');
    await page.getByRole('button', { name: 'Add a place' }).click();
    await expect(page.getByRole('dialog', { name: 'Add a place' })).toBeVisible();
    await capture(page, testInfo, 'plan-add-place');
    await page.keyboard.press('Escape');
    await sheetGivenBack(page);

    // Each Settings row these sheets start from, opened as the lifter opens it (Maintenance 25).
    await page.goto('./#/settings/units');
    await page.locator('#age').scrollIntoViewIfNeeded();
    await capture(page, testInfo, 'settings-units-and-body');
    await page.getByTestId('row-cloud').click();
    await page.getByTestId('cloud-token').scrollIntoViewIfNeeded();
    await capture(page, testInfo, 'settings-cloud-copy');
    await page.getByTestId('row-backup').click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export Full Backup JSON' }).click();
    const download = await downloadPromise;
    const filePath = await download.path();
    await page.getByTestId('import-file-input').setInputFiles(filePath ?? '');
    await expect(page.getByRole('dialog', { name: 'Restore this backup?' })).toBeVisible();
    await capture(page, testInfo, 'settings-import-preview');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.getByTestId('row-automatic-backups').click();
    await page.getByTestId('snapshot-now').click();
    await expect(page.getByTestId('snapshot-list')).toBeVisible();
    await page.getByTestId('snapshot-list').scrollIntoViewIfNeeded();
    await capture(page, testInfo, 'settings-data-safety');
    await page.getByTestId('row-older-exports').click();
    await page.getByTestId('legacy-file-input').setInputFiles({
      name: 'old-history.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          history: [
            {
              date: '2026-05-01T18:00:00Z',
              name: 'Push A',
              exercises: [
                { name: 'Barbell Bench Press', sets: [{ weight: 135, reps: 5, rir: 2 }] },
                { name: 'Unknown Thing', sets: [{ weight: 1, reps: 1 }] },
              ],
            },
          ],
        }),
      ),
    });
    await expect(page.getByRole('dialog', { name: 'Import these workouts?' })).toBeVisible();
    await capture(page, testInfo, 'settings-legacy-preview');
    await page.keyboard.press('Escape');
  });
  test('coach stall route', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== PRIMARY_PROJECT, 'primary project only');
    await ensureProfile(page);
    // A set more for a stalled lift waits for a day of the plan: today is one here, whatever day it is.
    await tickToday(page);
    await page.reload();
    await page.goto('./#/settings/older-exports');
    await page.getByTestId('legacy-file-input').setInputFiles({
      name: 'old-history.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          // The last eight days ago: seven, and it is still in the week, so today is no push day.
          history: [29, 22, 15, 8].map((daysAgo) => ({
            date: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
            unit: 'lb',
            exercises: [
              {
                name: 'Barbell Bench Press',
                sets: [
                  { weight: 185, reps: 5, rir: 2 },
                  { weight: 185, reps: 5, rir: 2 },
                  { weight: 185, reps: 5, rir: 2 },
                ],
              },
            ],
          })),
        }),
      ),
    });
    await expect(page.getByRole('dialog', { name: 'Import these workouts?' })).toBeVisible();
    await page.getByTestId('legacy-confirm').click();
    await expect(
      page.locator('[role="status"]').filter({ hasText: 'Imported and verified 4 workouts' }),
    ).toBeVisible();
    // A fresh backup, so the coach's save reminder does not outrank the stall.
    await page.getByTestId('row-backup').click();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export Full Backup JSON' }).click();
    await download;
    await page.goto('./#/today');
    await expect(page.getByTestId('coach-card')).toHaveAttribute('data-domain', 'plateau');
    await page.getByTestId('coach-card').scrollIntoViewIfNeeded();
    await capture(page, testInfo, 'today-coach-stall-route');
    await page.getByTestId('coach-action').click();
    await expect(page.getByTestId('calibration-overlay')).toBeHidden({ timeout: 8_000 });
    await expect(page.getByTestId('recalibration-summary')).toBeVisible();
    await capture(page, testInfo, 'today-coach-stall-applied');
  });

  test('active workout', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== PRIMARY_PROJECT, 'primary project only');
    // Set after set to the pair: Knurl takes no press for a moment after each one (knurl-look.md).
    test.setTimeout(90_000);
    await ensureProfile(page);
    await page.getByTestId('start-workout').click();
    await expect(page.getByTestId('workout-stats')).toBeVisible();
    await capture(page, testInfo, 'workout-active-start');
    await page.getByTestId('exercise-card').first().getByTestId('tempo-line').click();
    await expect(page.getByTestId('tempo-detail')).toBeVisible();
    await page.getByTestId('tempo-detail').scrollIntoViewIfNeeded();
    await capture(page, testInfo, 'workout-tempo-detail');
    await page.getByTestId('exercise-card').first().getByTestId('tempo-line').click();
    await expect(page.getByTestId('tempo-detail')).toHaveCount(0);
    await page.getByTestId('exercise-card').first().getByTestId('know-max').click();
    const maxSheet = page.getByRole('dialog', { name: /Your max for/ });
    await expect(maxSheet).toBeVisible();
    await maxSheet.getByTestId('max-weight').fill('185');
    await maxSheet.getByTestId('max-reps').fill('5');
    await expect(maxSheet.getByTestId('max-preview')).toContainText('First target');
    await capture(page, testInfo, 'workout-know-max-sheet');
    await maxSheet.getByTestId('max-save').click();
    await expect(page.getByTestId('calibration-overlay')).toBeHidden({ timeout: 8_000 });
    await expect(page.getByTestId('recalibration-summary')).toContainText('from your max');
    await capture(page, testInfo, 'workout-first-target-from-max');
    // How to: the clip large, then the steps (Maintenance 25, item 7).
    await page.getByTestId('exercise-card').first().getByTestId('card-thumb').click();
    const howTo = page.getByRole('dialog', { name: /^How to: / });
    await expect(howTo.getByTestId('how-to-text')).toBeVisible();
    await expect(howTo.locator('video[data-testid="exercise-demo"]')).toBeVisible();
    await capture(page, testInfo, 'workout-how-to-sheet');
    await page.keyboard.press('Escape');
    await expect(howTo).toBeHidden();
    // Your own GIF is picked in Options.
    await page.getByTestId('exercise-card').first().getByTestId('options-tab').click();
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Your GIF' })).toBeVisible();
    await page
      .getByRole('dialog')
      .getByTestId('demo-file-input')
      .setInputFiles({
        name: 'bench.gif',
        mimeType: 'image/gif',
        buffer: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'),
      });
    await expect(page.getByRole('dialog').getByTestId('custom-media')).toBeVisible();
    await capture(page, testInfo, 'workout-own-gif');
    await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click();
    await expect(page.getByRole('dialog').getByTestId('exercise-demo')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await skipWarmupIfShown(page);
    await page.getByTestId('logger-weight').click();
    await page.getByRole('spinbutton', { name: 'Weight' }).fill('185');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('logger-weight')).toContainText('185');
    await capture(page, testInfo, 'workout-set-logger');
    await page.getByTestId('log-set').click();
    await expect(page.getByTestId('rest-timer')).toBeVisible();
    await capture(page, testInfo, 'workout-rest-timer');
    await page.getByTestId('plates-tab').click();
    await expect(page.getByTestId('plate-math')).toBeVisible();
    await capture(page, testInfo, 'workout-plate-math');
    await page.getByTestId('skip-rest').click();
    for (let guard = 0; guard < 40; guard += 1) {
      if (await page.getByTestId('superset-group').isVisible()) break;
      const skipWarmup = page.getByTestId('skip-warmup');
      if (await skipWarmup.isVisible()) {
        await skipWarmup.click();
        continue;
      }
      await page.getByTestId('log-set').click();
      const skipRest = page.getByTestId('skip-rest');
      if (await skipRest.isVisible()) await skipRest.click();
    }
    await expect(page.getByTestId('superset-group')).toBeVisible();
    await page.getByTestId('log-set').click();
    await capture(page, testInfo, 'workout-superset');
    await page.getByTestId('end-early').click();
    await expect(page.getByRole('dialog', { name: 'End the workout early?' })).toBeVisible();
    await capture(page, testInfo, 'workout-rating');
    await page.getByRole('radio', { name: 'About right' }).click();
    await page.getByTestId('save-workout').click();
    await expect(page.getByTestId('completion-summary')).toBeVisible();
    await capture(page, testInfo, 'workout-completion');
    // Phase 7: Progress with populated scores and the history row after the saved workout.
    await page.getByTestId('completion-done').click();
    await page.goto('./#/progress');
    await expect(page.getByTestId('history-row')).toHaveCount(1);
    await page.getByTestId('score-panel').first().locator('summary').click();
    await capture(page, testInfo, 'progress-after-workout', true);
    await page.getByTestId('history-row').first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await capture(page, testInfo, 'progress-history-detail');
  });

  test('library and exercise detail', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== PRIMARY_PROJECT, 'primary project only');
    await ensureProfile(page);
    await page.goto('./#/library');
    await expect(page.getByRole('heading', { level: 1, name: 'Exercise library' })).toBeVisible();
    await capture(page, testInfo, 'library');
    await page.getByRole('searchbox', { name: 'Search exercises' }).fill('incline dumbbell press');
    await page.getByTestId('library-row').first().click();
    await expect(page.getByRole('dialog', { name: 'Incline Dumbbell Press' })).toBeVisible();
    await capture(page, testInfo, 'exercise-detail');
    await page.keyboard.press('Escape');
    await sheetGivenBack(page);

    await page.goto('./#/today');
    await page.getByTestId('workout-entry').first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page
      .getByRole('dialog')
      .getByRole('heading', { name: /Alternatives/ })
      .scrollIntoViewIfNeeded();
    await capture(page, testInfo, 'today-alternatives');
  });
});
