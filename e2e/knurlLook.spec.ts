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
