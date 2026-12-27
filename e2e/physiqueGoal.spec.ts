import { expect, test, type Page } from '@playwright/test';
import { comingTuesday, ensureProfile, expectNoHorizontalOverflow } from './helpers';

/**
 * The Physique goal (docs/research/physique-goal.md, physique-delivery.md, physique-clarity.md): chosen
 * in Settings beside the goals, it says what it asks of the week in sets, what the lifter's own plan
 * gives of that and what it never overrides, it is saved like every row of Your training, and the week
 * and today's plan follow it. Today says what it is for, what it changed or why nothing, and where it is
 * expected to be next.
 */

async function settle(page: Page): Promise<void> {
  await expect(page.getByTestId('calibration-overlay')).toBeHidden({ timeout: 8_000 });
}

const goals = (page: Page) => page.getByRole('radiogroup', { name: 'Physique goal' });
/** The target of a muscle's row, the last cell of it. */
const target = (page: Page, muscle: string) =>
  page
    .getByTestId('physique-targets')
    .getByRole('row', { name: new RegExp(`^${muscle}`) })
    .getByRole('cell')
    .last();
/** The goal's rows for the day and for the week ahead, wherever they are. */
const TODAY = /^Today(No (change|sets added): .+|\+\d.+|.+ in place of .+)\.$/;
const NEXT =
  /^Next(Likely (Mon|Tue|Wed|Thu|Fri|Sat|Sun)(, .+)?: .+|No change likely in the next 7 days(: .+)?)\.$/;
const saved = (page: Page) =>
  expect(page.getByTestId('settings-save-status')).toHaveText('Saved and verified on this device');

test.describe('the Physique goal', () => {
  test('is chosen in Settings, says what it asks and what stays in charge, and the plan follows it', async ({
    page,
  }) => {
    await ensureProfile(page);
    await page.goto('./#/settings/physique');
    await expect(goals(page).getByRole('radio')).toHaveCount(5);
    await expect(goals(page).getByRole('radio', { name: /^Balanced muscular/ })).toBeChecked();
    await expect(page.getByTestId('row-physique')).toContainText('Balanced muscular');
    await expect(page.getByTestId('physique-targets')).toHaveText(
      'No muscle is asked for more: the week goes where your goals put it.',
    );

    await goals(page)
      .getByRole('radio', { name: /^V-taper/ })
      .click();
    await saved(page);
    await settle(page);
    await expect(page.getByTestId('row-physique')).toContainText('V-taper / athletic');
    const targets = page.getByTestId('physique-targets');
    // A row for each muscle, under the heads: what the week gives without it, what this plan gives,
    // and the target.
    await expect(targets.getByRole('row')).toHaveCount(6);
    await expect(target(page, 'Lats')).toHaveText('13');
    await expect(target(page, 'Side delts')).toHaveText('13');
    await expect(target(page, 'Upper chest')).toHaveText('12');
    // The plan's own sets come in once the weeks ahead are planned, and are said to be the plan's.
    for (const muscle of ['Lats', 'Side delts', 'Upper chest']) {
      const cells = targets.getByRole('row', { name: new RegExp(`^${muscle}`) }).getByRole('cell');
      // The plan's own come first, then those without it.
      await expect(cells.nth(1)).toHaveText(/^\d+(\.5)?$/, { timeout: 30_000 });
      await expect(cells.nth(0)).toHaveText(/^\d+(\.5)?$/, { timeout: 30_000 });
      const [without, plan] = [await cells.nth(0).innerText(), await cells.nth(1).innerText()];
      expect(Number(plan), muscle).toBeGreaterThanOrEqual(Number(without));
    }
    await expect(page.getByTestId('physique-plan-read')).toContainText(
      'Your plan is the average of the next three weeks if you train every planned session at its full length.',
    );
    // The V-taper asks no more of the abs or the obliques.
    await expect(targets).not.toContainText('Obliques');
    await expect(targets).not.toContainText('Abs');
    await expect(page.getByTestId('physique-keeps')).toContainText(
      'It never overrides how you recover or progress.',
    );
    const research = page.getByTestId('physique-research');
    await expect(research).not.toHaveAttribute('open', '');
    await research.getByText('The research').click();
    await expect(research).toContainText('no study gives a ratio to train toward');
    await expect(research).toContainText('That is judgement from anatomy, not a trial.');
    await expectNoHorizontalOverflow(page);

    // Under the numbers, today and the week ahead: the muscles are its choices, right above.
    await expect(page.getByTestId('physique-today')).toHaveText(TODAY);
    await expect(page.getByTestId('physique-next')).toHaveText(NEXT, { timeout: 30_000 });
    await expect(page.getByTestId('physique-goal')).toHaveCount(0);

    // The week reads the physique's muscles as priority muscles, at the sets it asks.
    await page.goto('./#/plan');
    const week = page.getByTestId('weekly-targets');
    await expect(week).toContainText('Priority this week');
    await expect(week).toContainText('Side delts');
    await expect(week).toContainText('of 13 sets');
    await expect(page.getByTestId('plan-physique-targets')).toContainText(
      'V-taper raises the weekly targets of side delts, lats, upper chest and 2 more.',
    );
    await expectNoHorizontalOverflow(page);

    // Today says what it is for apart from what it changed of the day.
    await page.goto('./#/today');
    await expect(page.getByTestId('physique-goal')).toHaveText(
      'GoalV-taper: side delts, lats and 3 more',
    );
    await expect(page.getByTestId('physique-today')).toHaveText(TODAY);
    await expect(page.getByTestId('physique-next')).toHaveText(NEXT, { timeout: 30_000 });
    await expectNoHorizontalOverflow(page);

    // It is saved: a reload reads the same thing back.
    await page.reload();
    await page.goto('./#/settings/physique');
    await expect(goals(page).getByRole('radio', { name: /^V-taper/ })).toBeChecked();
    await expect(page.getByTestId('row-physique')).toContainText('V-taper / athletic');
  });

  test('says at each switch what the goal does to today, and labels no muscle it did nothing for', async ({
    page,
  }) => {
    // A day of the plan, whichever day the suite runs.
    await page.clock.install({ time: comingTuesday() });
    await ensureProfile(page);
    // Each lift with its sets and reps: the tags beside a name say what changed since the last goal.
    const lifts = () => page.getByTestId('entry-meta').allInnerTexts();
    const names = () =>
      page
        .getByTestId('workout-entry')
        .evaluateAll((rows) => rows.map((row) => row.getAttribute('data-exercise-id')));
    const plan = async () => JSON.stringify([await names(), await lifts()]);
    const own = await plan();
    for (const goal of ['V-taper', 'Bigger upper body', 'Bigger lower body']) {
      await page.goto('./#/settings/physique');
      await goals(page)
        .getByRole('radio', { name: new RegExp(`^${goal}`) })
        .click();
      await saved(page);
      await settle(page);

      await page.goto('./#/today');
      await expect(page.getByTestId('physique-goal')).toContainText(`${goal}: `);
      const today = page.getByTestId('physique-today');
      await expect(today).toHaveText(TODAY);
      const line = await today.innerText();
      const still = line.includes('No change: ');
      const gave = !still && !line.includes('No sets added: ');
      // The lifts, sets and reps are the goals' own where it says so, and only there.
      expect((await plan()) === own, goal).toBe(still);
      // The change since the goal before says so too: a day that goes back is no change of this one's.
      await expect(page.getByTestId('recalibration-summary')).toContainText(
        still
          ? /Physique goal saved\. (No change today: |Today is back to your goals’ own plan: )/
          : /Physique goal saved\. Today’s workout(: | stays the same: )/,
      );
      const chips = page.getByLabel('Muscle priorities');
      await expect(chips).toBeVisible();
      if (!gave) await expect(chips).not.toContainText(/\d/);
      await page.getByText('Why this workout').click();
      await expect(page.getByText(/physique priority/)).toHaveCount(gave ? 1 : 0);
      await expect(page.getByTestId('physique-next')).toHaveText(NEXT, { timeout: 30_000 });
      await expectNoHorizontalOverflow(page);
    }
  });

  test('Custom emphasis takes up to six muscles, never the lower back, and says each one’s sets', async ({
    page,
  }) => {
    await ensureProfile(page);
    await page.goto('./#/settings/physique');
    await goals(page)
      .getByRole('radio', { name: /^Custom emphasis/ })
      .click();
    const muscles = page.getByRole('group', { name: 'Muscles to emphasise' });
    await expect(muscles.getByRole('button')).toHaveCount(17);
    await expect(muscles.getByRole('button', { name: 'Lower back', exact: true })).toHaveCount(0);
    await expect(page.getByTestId('row-physique')).toContainText('Custom: no muscles picked yet');

    for (const name of ['Chest', 'Lats', 'Quads', 'Glutes', 'Calves', 'Obliques']) {
      await muscles.getByRole('button', { name, exact: true }).click();
    }
    await expect(page.getByTestId('physique-picked')).toHaveText(
      '6 picked, the most it takes. Take one off to add another.',
    );
    // A seventh is not taken, and the chips it will not take say so.
    await expect(muscles.getByRole('button', { name: 'Abs', exact: true })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    // A chip marked unavailable keeps its focus, so a tap or Enter still reaches it: forced, as the
    // browser waits for a control marked unavailable to become available (the second review).
    await muscles.getByRole('button', { name: 'Abs', exact: true }).click({ force: true });
    await expect(muscles.getByRole('button', { name: 'Abs', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    const targets = page.getByTestId('physique-targets');
    await expect(targets.getByRole('row')).toHaveCount(7);
    await expect(target(page, 'Lats')).toHaveText('12');
    // The obliques are a priority only because the lifter picked them.
    await expect(target(page, 'Obliques')).toHaveText('6');
    await expect(page.getByTestId('row-physique')).toContainText(
      'Custom: chest, lats, quads and 3 more',
    );
    await saved(page);
    await settle(page);
    await expectNoHorizontalOverflow(page);

    // Back on Balanced the muscles ask nothing, and they are still there on the way back.
    await goals(page)
      .getByRole('radio', { name: /^Balanced muscular/ })
      .click();
    await expect(page.getByTestId('physique-targets')).toHaveText(
      'No muscle is asked for more: the week goes where your goals put it.',
    );
    await goals(page)
      .getByRole('radio', { name: /^Custom emphasis/ })
      .click();
    await expect(muscles.getByRole('button', { name: 'Obliques', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });
});
