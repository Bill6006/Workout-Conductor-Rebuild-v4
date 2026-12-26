import { expect, test, type Page } from '@playwright/test';
import { ensureProfile, expectNoHorizontalOverflow, skipWarmupIfShown, tickToday } from './helpers';

/**
 * Phase 6 flows: the one gold Adaptive Coach card, the readiness check-in that
 * recalibrates the session, next-target evidence on the active workout, and
 * coach feedback on the completion surface.
 */

/**
 * The same time of day, `days` calendar days back on the device, as the app reads a session's day.
 * Not `days` × 24 hours: across a clock change that lands an hour off, and in the last hour of a
 * Sunday the session fell on the Monday, in the next session's week (the live run of 2026-11-22).
 */
function calendarDaysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString();
}

/**
 * The last eight days ago: the week the plan reads takes in this weekday of last week until today's
 * workout is trained, and with the chest in it today is another muscle's day.
 */
const STALLED_BENCH = Buffer.from(
  JSON.stringify({
    history: [29, 22, 15, 8].map((daysAgo) => ({
      date: calendarDaysAgo(daysAgo),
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
);

/** Four bench sessions at the same load and effort, imported as older history. */
async function importStalledBench(page: Page): Promise<void> {
  // A set more for a stalled lift waits for a day of the plan (docs/research/adaptive-learning.md,
  // Stalled lifts), and these tests are of one, whatever day they run.
  await tickToday(page);
  await page.reload();
  await page.goto('./#/settings/older-exports');
  await page.getByTestId('legacy-file-input').setInputFiles({
    name: 'old-history.json',
    mimeType: 'application/json',
    buffer: STALLED_BENCH,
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
  await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
}

test.describe('adaptive coach', () => {
  test('shows one gold coach card with concise evidence and no unrequested changes', async ({
    page,
  }) => {
    await ensureProfile(page);
    const card = page.getByTestId('coach-card');
    await expect(card).toBeVisible();
    await expect(card).toHaveCount(1);
    await expect(card.getByTestId('coach-headline')).toBeVisible();
    // Beginners get the explained card; intermediate and advanced lifters get one quiet line.
    if ((await card.getAttribute('data-tone')) === 'brief') {
      await expect(card.getByRole('list', { name: 'Why' })).toHaveCount(0);
    } else {
      await expect(card.getByRole('list', { name: 'Why' }).getByRole('listitem')).toHaveCount(1);
    }
    await expect(card).toContainText(/Nothing is applied without your tap|No signal outranks/);
    expect(await card.getByTestId('coach-action').count()).toBeLessThanOrEqual(1);
    await expectNoHorizontalOverflow(page);
  });

  test('a low check-in keeps the plan and judges the first sets a step easier', async ({
    page,
  }) => {
    await ensureProfile(page);
    await page.getByTestId('readiness-open').click();
    const sheet = page.getByRole('dialog', { name: 'Quick check-in' });
    await expect(sheet).toBeVisible();
    await sheet
      .getByRole('radiogroup', { name: 'Energy' })
      .getByRole('radio', { name: 'Drained' })
      .click();
    await sheet
      .getByRole('radiogroup', { name: 'Sleep' })
      .getByRole('radio', { name: 'Poor' })
      .click();
    await sheet
      .getByRole('radiogroup', { name: 'Soreness' })
      .getByRole('radio', { name: 'Wrecked' })
      .click();
    await sheet.getByTestId('readiness-apply').click();

    await expect(page.getByTestId('calibration-overlay')).toBeHidden({ timeout: 8_000 });
    // Maintenance 33 (the owner's decision 1): a check-in lowers what the app expects of the day's
    // first sets, never the plan, and soreness alone never counts.
    await expect(page.getByTestId('recalibration-summary')).toContainText(
      /The plan stays; today's first sets are judged a step easier\./,
    );
    await expect(page.getByTestId('readiness-summary')).toContainText('Energy 1/5');
    await expect(page.locator('[data-testid="coach-card"][data-domain="recovery"]')).toHaveCount(0);
  });

  test('a fever or aches all over make it a rest day', async ({ page }) => {
    await ensureProfile(page);
    await page.getByTestId('readiness-open').click();
    const sheet = page.getByRole('dialog', { name: 'Quick check-in' });
    await expect(sheet).toBeVisible();
    await sheet
      .getByRole('radiogroup', { name: 'Unwell' })
      .getByRole('radio', { name: 'Fever or aches' })
      .click();
    await sheet.getByTestId('readiness-apply').click();
    await expect(page.getByTestId('calibration-overlay')).toBeHidden({ timeout: 8_000 });
    await expect(page.getByTestId('recalibration-summary')).toContainText(
      'Fever or aches all over: rest today, and train again once they have gone.',
    );
    await expect(page.getByTestId('start-workout')).toHaveCount(0);
  });

  test('every card carries a load target and its evidence during the workout', async ({ page }) => {
    await ensureProfile(page);
    await page.getByTestId('start-workout').click();
    await expect(page.getByTestId('workout-stats')).toBeVisible();
    // The target's reasons are in Options (Maintenance 25, item 7).
    await page.getByTestId('options-tab').first().click();
    const evidence = page.getByRole('dialog').getByTestId('progression-evidence');
    await expect(evidence).toContainText('First time logged');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await skipWarmupIfShown(page);
    await page.getByTestId('logger-weight').click();
    await page.getByRole('spinbutton', { name: 'Weight' }).fill('185');
    await page.keyboard.press('Enter');
    await page.getByTestId('log-set').click();
    await page.getByTestId('skip-rest').click();
    await page.getByTestId('end-early').click();
    await page.getByTestId('save-workout').click();
    const summary = page.getByTestId('completion-summary');
    await expect(summary).toBeVisible();
    await expect(
      page.getByText(
        /^1 progressed, 0 on target, 0 short\.|^0 progressed, 1 on target, 0 short\.|^0 progressed, 0 on target, 1 short\./,
      ),
    ).toBeVisible();
    await page.getByTestId('completion-done').click();
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
    await expect(page.getByTestId('coach-card')).toBeVisible();
  });

  test('a stalled lift shows its route and one tap applies the first step to today', async ({
    page,
  }) => {
    await ensureProfile(page);
    await importStalledBench(page);
    const card = page.getByTestId('coach-card');
    await expect(card).toHaveAttribute('data-domain', 'plateau');
    // Imported sets carry no target effort, so the headline states the stall alone.
    await expect(card.getByTestId('coach-headline')).toHaveText(
      'Barbell Bench Press has stalled for 4 exposures',
    );
    // A bench press once a week is short of the chest's sets, so a set more comes first
    // (docs/research/adaptive-learning.md, Stalled lifts).
    await expect(card).toContainText(/Route: 1 add a set \(now\)/);
    const action = card.getByTestId('coach-action');
    await expect(action).toHaveText(/^Add a working set for 2 sessions$/);
    const bench = page.locator(
      '[data-testid="workout-entry"][data-exercise-id="barbell-bench-press"]',
    );
    await expect(bench).toContainText(/1 × 185 × 4-6 @ RIR 1, then 3 × \d+/);
    await action.click();
    await expect(page.getByTestId('calibration-overlay')).toBeHidden({ timeout: 8_000 });
    await expect(page.getByTestId('recalibration-summary')).toBeVisible();
    await expect(bench).toContainText(/1 × 185 × 4-6 @ RIR 1, then 4 × \d+/);
    // The step is recorded: it reads as applied and is not offered again.
    await expect(card).toContainText(/Route: 1 add a set \(applied\)/);
    await expect(card.getByTestId('coach-action')).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
    // A card with nothing to tap still has Not now (Maintenance 21): it is set aside for this
    // workout, and stays away when the app is opened again.
    await card.getByTestId('coach-dismiss').click();
    await expect(card).not.toContainText(/Route: 1 add a set \(applied\)/);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
    await expect(page.getByTestId('coach-card')).not.toContainText(/\(applied\)/);
  });

  test('Not now puts a declined offer away and the card goes quiet', async ({ page }) => {
    await ensureProfile(page);
    await importStalledBench(page);
    const card = page.getByTestId('coach-card');
    await expect(card).toHaveAttribute('data-domain', 'plateau');
    await card.getByTestId('coach-dismiss').click();
    // Four weekly sessions on the default four days also bring the card to move the schedule
    // (Maintenance 27, item 46), saying the real count: put it away too.
    await expect(card.getByTestId('coach-headline')).toHaveText('You train 1 day a week, not 4');
    await card.getByTestId('coach-dismiss').click();
    await expect(card).toHaveAttribute('data-domain', 'clear');
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeVisible();
    await expect(page.getByTestId('coach-card')).toHaveAttribute('data-domain', 'clear');
  });

  test('Why this workout says which muscles the accessories lead with', async ({ page }) => {
    await ensureProfile(page);
    await importStalledBench(page);
    await page.getByText('Why this workout').click();
    await expect(page.locator('details', { hasText: 'Why this workout' })).toContainText(
      /behind this week: the accessories lead with|days to recover/,
    );
  });
});
