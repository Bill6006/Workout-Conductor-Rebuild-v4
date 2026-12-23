import { expect, test, type Locator, type Page } from '@playwright/test';
import { ensureProfile, expectNoHorizontalOverflow, skipWarmupIfShown } from './helpers';

/**
 * The Knurl look (docs/reports/knurl-look.md): the look and its accent picked in Settings and kept,
 * a workout under way the same workout in either look, a swipe that starts on a control scrolling
 * the page and changing nothing, and every word readable on the steel in every accent.
 */

const SESSION_KEY = 'wc.v1.session';
const ACCENTS = ['Orange', 'Red', 'Gold', 'Lime', 'Blue'] as const;

const worn = (page: Page) =>
  page.evaluate(() => {
    const { look, accent } = document.documentElement.dataset;
    return accent ? `${look} ${accent}` : look;
  });

async function pick(page: Page, group: 'Look' | 'Accent color', name: string): Promise<void> {
  await page.goto('./#/settings');
  await page
    .getByRole('radiogroup', { name: group })
    .getByRole('radio', { name: new RegExp(`^${name}`) })
    .click();
}

/** What a part of the page says, however its look breaks the line or writes its letters. */
const said = async (part: Locator) =>
  (await part.innerText()).replace(/\s+/g, ' ').trim().toLowerCase();

/** What the set in front of you asks for. */
async function inFront(page: Page): Promise<string[]> {
  await page.goto('./#/workout');
  const logger = page.locator('[data-testid="set-logger"][data-mode="log"]');
  await expect(logger).toBeVisible();
  return [
    await said(logger.getByTestId('target-line')),
    await said(logger.getByTestId('logger-weight')),
    await said(logger.getByTestId('logger-reps')),
    await said(logger.getByTestId('logger-rir')),
  ];
}

/** The workout under way as the app has it stored. */
const storedSession = async (page: Page) =>
  JSON.parse(
    (await page.evaluate((key) => window.localStorage.getItem(key), SESSION_KEY)) ?? '{}',
  ) as { completed: { sets: unknown[] } };

/** A finger down at one point, moved in steps to another, and lifted. */
async function swipe(
  page: Page,
  from: { x: number; y: number },
  by: { x: number; y: number },
): Promise<void> {
  const touch = await page.context().newCDPSession(page);
  const at = (part: number) => [{ x: from.x + by.x * part, y: from.y + by.y * part }];
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
  for (let step = 1; step <= 12; step += 1) {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(step / 12) });
  }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await touch.detach();
}

type Parts = Record<string, Locator>;

/** How much of a part is in sight: on the screen, over the tabs and under nothing else. */
const inSight = (part: Locator) =>
  part.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const rows = Math.max(1, Math.floor(box.height));
    let seen = 0;
    for (let row = 0; row < rows; row += 1) {
      const front = [0.1, 0.5, 0.9].every((across) => {
        const there = document.elementFromPoint(box.left + box.width * across, box.top + row + 0.5);
        return there !== null && (element.contains(there) || there.contains(element));
      });
      if (front) seen += 1;
    }
    return seen / rows;
  });

/** What stood at the bottom has changed: for a moment the page takes no press. */
const settled = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => 'settling' in document.documentElement.dataset))
    .toBe(false);

/** A workout under way in Knurl, its first working set in front. */
async function begin(page: Page): Promise<void> {
  await ensureProfile(page);
  await pick(page, 'Look', 'Knurl');
  await page.goto('./#/today');
  await page.getByTestId('start-workout').click();
  await expect(page.getByTestId('workout-stats')).toBeVisible();
  await skipWarmupIfShown(page);
  await settled(page);
}

test.describe('the Knurl look', () => {
  test('the look and the accent are picked in Settings, at once and for good', async ({ page }) => {
    await ensureProfile(page);
    await pick(page, 'Look', 'Knurl');
    expect(await worn(page)).toBe('knurl orange');
    for (const accent of ACCENTS) {
      await pick(page, 'Accent color', accent);
      expect(await worn(page)).toBe(`knurl ${accent.toLowerCase()}`);
    }
    await pick(page, 'Accent color', 'Lime');
    await page.reload();
    await expect(page.getByRole('radio', { name: 'Lime' })).toHaveAttribute('aria-checked', 'true');
    expect(await worn(page)).toBe('knurl lime');

    await pick(page, 'Look', 'Classic');
    expect(await worn(page)).toBe('classic');
    await expect(page.getByTestId('accent-row')).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('radio', { name: /^Classic/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(await worn(page)).toBe('classic');

    // The accent picked before is there on the way back.
    await pick(page, 'Look', 'Knurl');
    expect(await worn(page)).toBe('knurl lime');
    await expectNoHorizontalOverflow(page);
  });

  test('a workout under way is the same workout in either look', async ({ page }) => {
    await ensureProfile(page);
    await pick(page, 'Look', 'Knurl');
    await page.goto('./#/today');
    await page.getByTestId('start-workout').click();
    await expect(page.getByTestId('workout-stats')).toBeVisible();
    await skipWarmupIfShown(page);
    const logger = page.locator('[data-testid="set-logger"][data-mode="log"]');
    await logger.getByRole('button', { name: /^Increase weight/ }).click();
    await logger.getByTestId('log-set').click();
    await expect(page.getByTestId('undo-set').first()).toBeVisible();

    const asked = await inFront(page);
    const stored = await storedSession(page);
    expect(stored.completed.sets).toHaveLength(1);
    for (const look of ['Classic', 'Knurl']) {
      await pick(page, 'Look', look);
      expect(await inFront(page), look).toEqual(asked);
      expect(await storedSession(page), look).toEqual(stored);
    }
    // And in Classic the next set is logged as ever.
    await pick(page, 'Look', 'Classic');
    await page.goto('./#/workout');
    await logger.getByTestId('log-set').click();
    await expect.poll(async () => (await storedSession(page)).completed.sets.length).toBe(2);
  });

  test('a swipe that starts on a wheel or on the length scrolls the page, and changes nothing', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'desktop', 'there is no finger on a desktop');
    await ensureProfile(page);
    await pick(page, 'Look', 'Knurl');
    await page.goto('./#/today');
    const length = page.getByTestId('duration-select');
    const surface = page.getByTestId('length-slider');
    await expect(surface).toBeVisible();
    const before = await length.inputValue();
    const box = (await surface.boundingBox())!;
    // Down on the first stop, then up the screen, as a thumb scrolls.
    await swipe(page, { x: box.x + box.width / 8, y: box.y + 30 }, { x: 6, y: -160 });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(60);
    await expect(page.getByTestId('calibration-overlay')).toBeHidden();
    expect(await length.inputValue()).toBe(before);

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByTestId('start-workout').click();
    await expect(page.getByTestId('workout-stats')).toBeVisible();
    await skipWarmupIfShown(page);
    const weight = page.getByTestId('logger-weight');
    const shown = await said(weight);
    const wheel = (await weight.boundingBox())!;
    const from = await page.evaluate(() => window.scrollY);
    await swipe(
      page,
      { x: wheel.x + wheel.width / 2, y: wheel.y + wheel.height / 2 },
      { x: 0, y: -180 },
    );
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(from + 60);
    expect(await said(weight)).toBe(shown);
  });

  test('the length is picked by a tap on its stop, or by dragging the puck', async ({
    page,
  }, testInfo) => {
    await ensureProfile(page);
    await pick(page, 'Look', 'Knurl');
    await page.goto('./#/today');
    const length = page.getByTestId('duration-select');
    const surface = page.getByTestId('length-slider');
    await expect(surface).toBeVisible();
    await expect(length).toHaveValue('default');
    const settled = async () => {
      await expect(page.getByTestId('calibration-overlay')).toBeHidden({ timeout: 8_000 });
    };
    /** Each length's stop, where it is now: the line over the bar may be longer than before. */
    const stops = async () => {
      const box = (await surface.boundingBox())!;
      return [0, 1, 2, 3].map((index) => ({
        x: box.x + (box.width * (index + 0.5)) / 4,
        y: box.y + 30,
      }));
    };

    const tap = (await stops())[1]!;
    if (testInfo.project.name === 'desktop') await page.mouse.click(tap.x, tap.y);
    else await page.touchscreen.tap(tap.x, tap.y);
    await expect(length).toHaveValue('30');
    await settled();
    // What changed comes under the slider, which stays in reach for another try.
    const summary = page.getByTestId('recalibration-summary');
    await expect(summary).toContainText('Recalibrated to 30 min');
    await expect(surface).toBeInViewport({ ratio: 1 });
    const [, from, to] = await stops();
    expect((await summary.boundingBox())!.y).toBeGreaterThan(from!.y);

    if (testInfo.project.name === 'desktop') {
      await page.mouse.move(from!.x, from!.y);
      await page.mouse.down();
      await page.mouse.move(to!.x, to!.y, { steps: 6 });
      await page.mouse.up();
    } else {
      await swipe(page, from!, { x: to!.x - from!.x, y: 4 });
    }
    await expect(length).toHaveValue('45');
    await settled();
    // The same dropdown lies under it, for a keyboard and a screen reader.
    await length.selectOption('default');
    await expect(surface.locator('[data-on]')).toContainText('Default');
    await settled();
  });

  test('what is docked leaves the page where it is, and hides nothing that takes the focus', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'desktop', 'there is no finger on a desktop');
    await begin(page);
    const card = page.getByTestId('exercise-card').first();
    await expect(card.getByTestId('set-logger')).toBeVisible();
    // By place, as a finger does it: a click by name may scroll to the control first.
    const scrolled = () => page.evaluate(() => Math.round(window.scrollY));
    const tap = async (control: Locator) => {
      const box = (await control.boundingBox())!;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    };
    const dock = page.locator('[data-docked="true"]');
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(dock).toHaveCSS('position', 'sticky');
    const before = await scrolled();
    await tap(card.getByTestId('logger-weight'));
    await expect(card.getByRole('spinbutton', { name: 'Weight' })).toBeFocused();
    expect(await scrolled(), 'typing a weight').toBe(before);
    await page.keyboard.press('Enter');
    await tap(card.getByRole('button', { name: /^Increase weight/ }));
    expect(await scrolled(), 'one step up').toBe(before);
    // A weight that looks like a slip is asked about where the button was.
    const typed = card.getByRole('spinbutton', { name: 'Weight' });
    await tap(card.getByTestId('logger-weight'));
    await typed.fill('1100');
    await tap(card.getByTestId('log-set'));
    // ... and the page moves only as far as its words need.
    await expect.poll(() => inSight(card.getByTestId('slip-question'))).toBeGreaterThan(0.95);
    expect(await scrolled(), 'a question').toBeLessThan(before + 120);
    await card.getByTestId('logger-weight').click();
    await typed.fill('45');
    await page.keyboard.press('Enter');
    await page.evaluate(() => window.scrollTo(0, 0));
    await tap(card.getByTestId('log-set'));
    await expect(page.getByTestId('rest-timer')).toBeVisible();
    expect(await scrolled(), 'logging').toBe(before);
    await page.getByTestId('skip-rest').click();

    // What is behind it comes out from under it once it takes the focus.
    const logged = card.getByTestId('logged-value').first();
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.locator('[data-docked="true"]')).toHaveCount(1);
    await logged.focus();
    await expect
      .poll(async () => {
        const [row, panel] = [(await logged.boundingBox())!, (await dock.boundingBox())!];
        return row.y + row.height <= panel.y + 1;
      })
      .toBe(true);
  });

  test('Start and Log are in reach, and cover neither the tabs nor the exercise', async ({
    page,
  }) => {
    await ensureProfile(page);
    await pick(page, 'Look', 'Knurl');
    await page.goto('./#/today');
    const nav = page.getByRole('navigation', { name: 'Primary' });
    const start = page.getByTestId('start-workout');
    const bottomOf = async (what: typeof nav) => {
      const box = (await what.boundingBox())!;
      return box.y + box.height;
    };
    await expect(start).toBeInViewport({ ratio: 1 });
    expect(await bottomOf(start)).toBeLessThanOrEqual((await nav.boundingBox())!.y + 1);
    await start.click();
    await expect(page.getByTestId('workout-stats')).toBeVisible();
    await skipWarmupIfShown(page);
    const log = page.getByTestId('log-set').first();
    await expect(log).toBeInViewport({ ratio: 1 });
    expect(await bottomOf(log)).toBeLessThanOrEqual((await nav.boundingBox())!.y + 1);
    const name = page.getByTestId('exercise-card').first().getByRole('heading').first();
    await expect(name).toBeInViewport({ ratio: 1 });
    expect(await bottomOf(name)).toBeLessThanOrEqual((await log.boundingBox())!.y);
  });
});

/**
 * What Knurl keeps in reach of the thumb at the bottom of a workout, and what the page does under it
 * (docs/reports/knurl-look.md, the review).
 */
test.describe('the bottom of a workout in Knurl', () => {
  test.skip(({ isMobile }) => !isMobile, 'there is no thumb on a desktop');
  const tops = (page: Page) => page.evaluate(() => window.scrollTo(0, 0));

  test('a finger that taps twice does what one tap does', async ({ page }) => {
    await begin(page);
    /** Two presses on one place, by the page's own clock: whatever is there takes each. */
    const twice = async (part: Locator, gap: number) => {
      await settled(page);
      await part.evaluate(async (element, gap) => {
        if (!element.closest('[data-form="in-dock"]')) element.scrollIntoView({ block: 'center' });
        const { left, top, width, height } = element.getBoundingClientRect();
        const press = () =>
          (
            document.elementFromPoint(left + width / 2, top + height / 2) as HTMLElement | null
          )?.click();
        press();
        await new Promise((done) => setTimeout(done, gap));
        press();
      }, gap);
      await page.waitForTimeout(500);
    };
    const count = async () => (await storedSession(page)).completed.sets.length;
    const rest = page.getByTestId('rest-timer');
    const logger = page.locator('[data-testid="set-logger"][data-mode="log"]').first();
    // In the numbers' dock the rest is a line over the tools: as it goes, Log or Save comes down to
    // where the finger is.
    const less = rest.getByRole('button', { name: '−15 s' });
    await logger.getByTestId('log-set').click();
    await page
      .getByRole('button', { name: /^Edit / })
      .last()
      .click();
    const editor = page.locator('[data-testid="set-logger"][data-mode="edit"]');
    await editor.getByRole('button', { name: /^Increase reps/ }).click();
    const before = JSON.stringify((await storedSession(page)).completed.sets);
    await page.evaluate(() => window.scrollTo(0, 400));
    await twice(page.getByTestId('skip-rest'), 180);
    await expect(rest).toHaveCount(0);
    await expect(editor, 'Skip: the correction is still open').toBeVisible();
    await editor.getByRole('button', { name: 'Cancel' }).click();
    expect(JSON.stringify((await storedSession(page)).completed.sets)).toBe(before);
    const made = await count();
    await logger.getByTestId('log-set').click();
    await settled(page);
    while ((await rest.getAttribute('data-done')) === 'false') await less.click();
    // The line has no −15 s left to hold the focus: Continue does.
    await expect(page.getByTestId('skip-rest')).toBeFocused();
    await page.evaluate(() => window.scrollTo(0, 400));
    await twice(page.getByTestId('skip-rest'), 180);
    await expect(rest).toHaveCount(0);
    expect(await count(), 'Continue').toBe(made + 1);
    await expect(page.getByRole('tabpanel')).toHaveCount(0);

    for (const gap of [60, 180, 400]) {
      const before = await count();
      await twice(logger.getByTestId('log-set'), gap);
      expect(await count(), `Log, ${gap} ms apart`).toBe(before + 1);
      await expect(rest, `the rest, ${gap} ms after`).toBeVisible();
      const asked = await said(logger);
      await twice(page.getByTestId('skip-rest'), gap);
      expect(await count(), `Skip, ${gap} ms apart`).toBe(before + 1);
      await expect(rest).toHaveCount(0);
      expect(await said(logger), 'the numbers stay').toBe(asked);
      await expect(page.getByRole('tabpanel')).toHaveCount(0);
    }
  });

  test('the rest is on the screen wherever the page is, and Log counts as the keyboard goes', async ({
    page,
  }) => {
    await begin(page);
    const rest = page.getByTestId('rest-timer');
    const logger = page.locator('[data-testid="set-logger"][data-mode="log"]').first();
    const { width, height } = page.viewportSize()!;
    await logger.getByTestId('logger-weight').click();
    await page.setViewportSize({ width, height: 420 });
    await page.getByRole('spinbutton', { name: 'Weight' }).fill('115');
    await page.keyboard.press('Enter');
    await page.setViewportSize({ width, height });
    const at = (await logger.getByTestId('log-set').boundingBox())!;
    await page.touchscreen.tap(at.x + at.width / 2, at.y + at.height / 2);
    await expect(rest).toHaveAttribute('data-form', 'large');
    expect((await storedSession(page)).completed.sets).toHaveLength(1);

    await page.getByText('Whole workout', { exact: true }).click();
    const tabs = (await page.locator('nav').boundingBox())!;
    /** How far the rest's lower edge is from the tabs. */
    const gap = async () => {
      const { y, height } = (await rest.boundingBox())!;
      return Math.abs(tabs.y - y - height);
    };
    for (const [where, form] of [
      [0, 'large'],
      [9999, 'line'],
      [0, 'large'],
    ] as const) {
      await page.evaluate((y) => window.scrollTo(0, y), where);
      await expect(rest, `at ${where}`).toHaveAttribute('data-form', form);
      expect(await gap(), `at ${where}`).toBeLessThan(5);
    }
    await page.evaluate(() => window.scrollTo(0, 9999));
    await expect(rest).toHaveAttribute('data-form', 'line');
    const less = rest.getByRole('button', { name: '−15 s' });
    while ((await rest.getAttribute('data-done')) === 'false') await less.click();
    await expect(rest, 'over, and still there').toHaveAttribute('data-form', 'line');
    expect(await gap()).toBeLessThan(5);
  });

  test('nothing in use is under something else, on any of three phones', async ({ page }) => {
    test.setTimeout(60_000);
    await page.clock.install();
    await page.clock.resume();
    await begin(page);
    const logger = (mode: 'log' | 'edit') =>
      page.locator(`[data-testid="set-logger"][data-mode="${mode}"]`).first();
    const rest = page.getByTestId('rest-timer');
    const phones = [
      { width: 412, height: 839 },
      { width: 412, height: 780 },
      { width: 360, height: 740 },
    ];
    /** At the top of the page, or after a short swipe where the page is longer than the phone. */
    const onEachPhone = async (atOnce: Parts, bySwipe: Parts = {}) => {
      for (const phone of phones) {
        const seen = async (parts: Parts) => {
          for (const [name, part] of Object.entries(parts)) {
            await expect
              .poll(() => inSight(part), `${name} at ${phone.width} by ${phone.height}`)
              .toBeGreaterThan(0.8);
          }
        };
        await page.setViewportSize(phone);
        await tops(page);
        await seen(atOnce);
        await page.evaluate(() => window.scrollTo(0, 100));
        await seen(bySwipe);
      }
    };
    const skip = rest.getByRole('button', { name: 'Skip' });
    const name = page.getByTestId('exercise-card').first().getByRole('heading').first();
    await onEachPhone({ name, reps: logger('log').getByTestId('logger-reps') });

    await logger('log').getByTestId('log-set').click();
    await expect(rest).toHaveAttribute('data-form', 'large');
    await onEachPhone({ name, rest, skip });

    // A set corrected while the rest runs: its numbers have the bottom, the rest a line of theirs.
    await page.getByTestId('logged-value').first().click();
    const weight = logger('edit').getByTestId('logger-weight');
    await onEachPhone({ weight, save: logger('edit').getByTestId('log-set') }, { skip });
    // ... and the number typed is over the keyboard, which leaves half the screen.
    await settled(page);
    await weight.click();
    const typed = logger('edit').getByRole('spinbutton', { name: 'Weight' });
    await expect(typed).toBeFocused();
    await page.setViewportSize({ width: 412, height: 420 });
    await typed.scrollIntoViewIfNeeded();
    await expect.poll(() => inSight(typed), 'the number typed').toBe(1);
    await page.setViewportSize(phones[0]!);
    await logger('edit').getByRole('button', { name: 'Cancel' }).click();

    // Notes, with the rest running: the same.
    await page.getByTestId('notes-tab').click();
    await expect(rest).toHaveAttribute('data-form', 'line');
    const note = page.getByRole('tabpanel').getByRole('textbox').first();
    await settled(page);
    await note.click();
    await page.setViewportSize({ width: 412, height: 420 });
    await note.scrollIntoViewIfNeeded();
    await expect.poll(() => inSight(note), 'the note typed').toBeGreaterThan(0.95);
    await page.setViewportSize(phones[0]!);
    await page.getByTestId('notes-tab').click();

    // The rest is over: the numbers again, with its line over the tools.
    await page.clock.fastForward(10 * 60_000);
    await expect(rest).toHaveAttribute('data-form', 'in-dock');
    await onEachPhone(
      {
        name,
        reps: logger('log').getByTestId('logger-reps'),
        log: logger('log').getByTestId('log-set'),
      },
      { rest, tools: page.getByTestId('options-tab') },
    );

    // On its side there is room for the page only: the rest is one line, and nothing else stays.
    await page.setViewportSize({ width: 839, height: 412 });
    await expect(rest).toHaveAttribute('data-form', 'line');
    const docked = page.locator('[data-docked="true"]');
    await expect(docked).toHaveCount(1);
    expect((await docked.boundingBox())!.height).toBeLessThan(80);
  });

  test('what a tap opens comes into view, and so does what takes the focus', async ({ page }) => {
    await begin(page);
    const fully = (part: Locator, what: string) =>
      expect.poll(() => inSight(part), what).toBeGreaterThan(0.95);
    for (const tab of ['notes-tab', 'plates-tab']) {
      await tops(page);
      await settled(page);
      await page.getByTestId(tab).click();
      await fully(page.getByRole('tabpanel'), tab);
      await page.getByTestId(tab).click();
    }

    // During a rest, the keyboard's way through the page stops at nothing the rest covers.
    await page.getByTestId('log-set').first().click();
    await expect(page.getByTestId('rest-timer')).toBeVisible();
    await tops(page);
    const hidden: string[] = [];
    let stops = 0;
    for (; stops < 60; stops += 1) {
      await page.keyboard.press('Tab');
      const at = await page.evaluate(() => {
        const element = document.activeElement;
        if (!element || element === document.body) return null;
        // The length's dropdown lies under its slider, which shows the focus.
        const shown =
          element.parentElement?.querySelector('[data-testid="length-slider"]') ?? element;
        const box = shown.getBoundingClientRect();
        const there = document.elementFromPoint(
          box.left + box.width / 2,
          Math.min(box.bottom - 2, box.top + box.height * 0.8),
        );
        return {
          name: element.getAttribute('aria-label') ?? element.textContent ?? element.tagName,
          seen: there !== null && (there.contains(shown) || shown.contains(there)),
        };
      });
      if (!at) break;
      if (!at.seen) hidden.push(at.name);
    }
    expect(stops).toBeGreaterThan(12);
    expect(hidden).toEqual([]);

    // An exercise opened from the list at the end of the page is shown from its top.
    await page.getByText('Whole workout').click();
    await page
      .getByRole('list', { name: 'Active workout list' })
      .getByRole('button')
      .nth(1)
      .click();
    await fully(page.getByTestId('viewing-note'), 'the exercise viewed');

    // What a new length changed is said under the length, where the finger is.
    await page.getByRole('button', { name: 'Back to the current set' }).click();
    const surface = page.getByTestId('length-slider');
    await surface.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await settled(page);
    const box = (await surface.boundingBox())!;
    await page.touchscreen.tap(box.x + (box.width * 3) / 8, box.y + 10);
    const change = page.getByTestId('recalibration-summary');
    await expect(change).toContainText('Recalibrated to 30 min');
    await fully(change, 'what the length changed');
  });

  test('text twice as large fits the narrowest phone', async ({ page }) => {
    await begin(page);
    await page.setViewportSize({ width: 360, height: 740 });
    await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
    await expectNoHorizontalOverflow(page);
    await page.getByTestId('log-set').first().click();
    await expect(page.getByTestId('rest-timer')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await page.getByTestId('logged-value').first().click();
    await expectNoHorizontalOverflow(page);
    for (const route of ['today', 'plan', 'progress', 'settings']) {
      await page.goto(`./#/${route}`);
      await expect(page.locator('h1')).toBeVisible();
      await expectNoHorizontalOverflow(page);
    }
  });
});

interface Faint {
  text: string;
  contrast: number;
  needs: number;
}

/**
 * Every word in view that is hard to read. axe leaves out text over a picture or a gradient, which
 * every piece of this steel is, so each word's colour is held against the pixels behind it.
 */
async function faintWords(page: Page): Promise<Faint[]> {
  const texts = await page.evaluate(() => {
    const found: { text: string; color: string; alpha: number; needs: number; box: number[] }[] =
      [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const text = walk.currentNode.textContent?.trim();
      const element = walk.currentNode.parentElement;
      if (!text || !element || element.closest('[aria-hidden="true"], :disabled')) continue;
      const style = getComputedStyle(element);
      if (style.visibility === 'hidden') continue;
      const range = document.createRange();
      range.selectNodeContents(walk.currentNode);
      const box = range.getClientRects()[0];
      if (!box || box.width < 3 || box.top < 0 || box.bottom > innerHeight) continue;
      // Only what is in front along its whole height: not a word half under a docked button.
      const reachable = [box.top + 1, box.bottom - 1].every((y) => {
        const top = document.elementFromPoint(box.left + box.width / 2, y);
        return top !== null && (element.contains(top) || top.contains(element));
      });
      if (!reachable) continue;
      let alpha = 1;
      for (let one: Element | null = element; one; one = one.parentElement) {
        alpha *= Number(getComputedStyle(one).opacity);
      }
      const size = parseFloat(style.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
      found.push({
        text,
        color: style.color,
        alpha,
        needs: large ? 3 : 4.5,
        box: [box.left, box.top, box.width, box.height],
      });
    }
    return found;
  });
  const bare = await page.addStyleTag({
    content: '*, *::before, *::after { color: #0000 !important; text-shadow: none !important; }',
  });
  const picture = (await page.screenshot({ scale: 'css' })).toString('base64');
  await bare.evaluate((style) => (style as HTMLElement).remove());
  return page.evaluate(
    async ({ picture, texts }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${picture}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const pixels = canvas.getContext('2d', { willReadFrequently: true })!;
      pixels.drawImage(image, 0, 0);
      const linear = (value: number) =>
        value / 255 <= 0.03928 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4;
      const light = ([r, g, b]: number[]) =>
        0.2126 * linear(r!) + 0.7152 * linear(g!) + 0.0722 * linear(b!);
      return texts
        .map(({ text, color, alpha, needs, box: [left, top, width, height] }) => {
          const [r, g, b, own = 1] = color.match(/[\d.]+/g)!.map(Number);
          // In pieces along the line, so one dark or light end is not averaged away.
          const pieces = Math.max(1, Math.min(6, Math.round(width! / 40)));
          let contrast = 21;
          for (let piece = 0; piece < pieces; piece += 1) {
            const { data } = pixels.getImageData(
              Math.round(left! + (width! * piece) / pieces),
              Math.round(top! + height! * 0.2),
              Math.max(1, Math.round(width! / pieces)),
              Math.max(1, Math.round(height! * 0.6)),
            );
            const behind = [0, 1, 2].map((channel) => {
              let sum = 0;
              for (let at = channel; at < data.length; at += 4) sum += data[at]!;
              return sum / (data.length / 4);
            });
            const seen = own * alpha;
            const front = [r!, g!, b!].map((value, at) => value * seen + behind[at]! * (1 - seen));
            const [bright, dark] = [light(front), light(behind)].sort((one, two) => two - one);
            contrast = Math.min(contrast, (bright! + 0.05) / (dark! + 0.05));
          }
          return { text, contrast: Math.round(contrast * 100) / 100, needs };
        })
        .filter(({ contrast, needs }) => contrast < needs);
    },
    { picture, texts },
  );
}

test('every word stands out from the steel, in every accent', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'android-412', 'the colours are the same at every width');
  test.setTimeout(90_000);
  await ensureProfile(page);
  await pick(page, 'Look', 'Knurl');
  // A colour on its way to another is neither: each is read once it is there.
  await page.addStyleTag({ content: '* { transition: none !important; }' });
  const everyAccent = async (where: string) => {
    // A message just shown lies over the page, and lets a tap through to it.
    const messages = page.locator('[role="status"][aria-live="polite"] > *');
    await expect(messages).toHaveCount(0, { timeout: 10_000 });
    await settled(page);
    for (const accent of ACCENTS) {
      await page.evaluate((name) => {
        document.documentElement.dataset.accent = name;
      }, accent.toLowerCase());
      expect(await faintWords(page), `${where}, ${accent}`).toEqual([]);
    }
  };
  await everyAccent('Settings');
  for (const route of ['today', 'progress', 'plan']) {
    await page.goto(`./#/${route}`);
    await expect(page.locator('h1')).toBeVisible();
    await everyAccent(route);
  }
  await page.goto('./#/today');
  await page.getByTestId('start-workout').click();
  await expect(page.getByTestId('workout-stats')).toBeVisible();
  await skipWarmupIfShown(page);
  await everyAccent('the set in front');
  await page.getByTestId('log-set').first().click();
  await expect(page.getByTestId('rest-timer')).toBeVisible();
  await everyAccent('a rest');
});
