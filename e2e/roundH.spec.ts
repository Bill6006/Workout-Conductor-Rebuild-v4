import { expect, test, type Page } from '@playwright/test';
import { judgeableStart, logSet, logger, skipRest } from './hardStart';
import { ensureProfile, skipWarmupIfShown } from './helpers';

/**
 * Maintenance 26, round H, in a real browser: a typed number that looks like a slip is asked about
 * once before it is logged (item 40), and a bad start to a workout carries over to the lifts still
 * to come, and comes back off after an undo (item 42). Synthetic data only.
 */

async function startWorkout(page: Page): Promise<void> {
  await ensureProfile(page);
  await page.getByTestId('start-workout').click();
  await expect(page.getByTestId('workout-stats')).toBeVisible();
}

test.describe('numbers that look like slips (item 40)', () => {
  test('a weight past what almost anyone loads is asked about once, changed or kept', async ({
    page,
  }) => {
    await startWorkout(page);
    await skipWarmupIfShown(page);
    const done = page.locator('[data-testid="set-row"][data-state="done"]');
    const before = await done.count();
    const card = logger(page);
    await card.getByTestId('logger-weight').click();
    await card.getByRole('spinbutton', { name: 'Weight' }).fill('1850');
    await card.getByTestId('log-set').click();
    const question = card.getByTestId('slip-question');
    await expect(question).toContainText('1850 lb is more than 1000 lb');
    // Nothing was logged: no set row more is done (the review: a hidden rest proved nothing).
    await expect(done).toHaveCount(before);

    // Change it: back to the weight, ready to type.
    await card.getByTestId('slip-change').click();
    const weight = card.getByRole('spinbutton', { name: 'Weight' });
    await expect(weight).toBeFocused();
    await weight.fill('95');
    await card.getByTestId('log-set').click();
    await expect(page.getByTestId('rest-timer')).toBeVisible();
    await skipRest(page);

    // Kept: the next set at 1850 logs as it is, once asked.
    await logger(page).getByTestId('logger-weight').click();
    await logger(page).getByRole('spinbutton', { name: 'Weight' }).fill('1850');
    await logger(page).getByTestId('log-set').click();
    await expect(logger(page).getByTestId('slip-keep')).toHaveText(/^Log 1850 lb × \d+$/);
    await logger(page).getByTestId('slip-keep').click();
    await expect(page.getByTestId('rest-timer')).toBeVisible();
    await expect(
      page.locator('[data-testid="set-row"][data-state="done"] [data-testid="logged-value"]'),
    ).toContainText([/1850 lb/]);
  });
});

test.describe('a bad start carries over (item 42)', () => {
  test('two lifts three reps short ease the rest, and an undo brings the plan back', async ({
    page,
  }) => {
    await ensureProfile(page);
    await judgeableStart(page);
    await page.getByTestId('start-workout').click();
    await expect(page.getByTestId('workout-stats')).toBeVisible();

    // The first lift: its first set three reps short, then two as prefilled.
    await logSet(page, true);
    await logSet(page, false);
    await logSet(page, false);
    await expect(page.getByTestId('recalibration-summary')).not.toContainText('hard start');

    // The second lift's first set falls short too: the rest is eased, and the line says why.
    await logSet(page, true);
    const summary = page.getByTestId('recalibration-summary');
    await expect(summary).toContainText(/^Eased for a hard start \(.+ and .+ fell well short; /);
    await expect(summary).toContainText('fewer sets');

    // Undone, the start no longer falls short: the planned work comes back.
    await page.getByTestId('undo-set').click();
    await expect(summary).toContainText(/^Back to plan/);
  });
});
