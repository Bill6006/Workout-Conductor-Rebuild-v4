import { expect, test, type Page } from '@playwright/test';
import { ensureProfile, skipWarmupIfShown } from './helpers';

/**
 * Knurl's number wheels under a real finger (docs/reports/knurl-dials.md): the browser's own idea of
 * who a swipe belongs to, which no unit test has. On the desktop a mouse turns them.
 */

type Field = 'weight' | 'reps' | 'rir';
interface Point {
  x: number;
  y: number;
}

async function startSet(page: Page): Promise<void> {
  await ensureProfile(page);
  await page.goto('./#/settings');
  await page
    .getByRole('radiogroup', { name: 'Look' })
    .getByRole('radio', { name: /^Knurl/ })
    .click();
  await page.goto('./#/today');
  await page.getByTestId('start-workout').click();
  await expect(page.getByTestId('workout-stats')).toBeVisible();
  await skipWarmupIfShown(page);
  await expect(page.getByTestId('logger-weight')).toBeInViewport({ ratio: 1 });
}

const wheel = (page: Page, field: Field) =>
  page.locator(`[data-testid="set-logger"] [data-field="${field}"]`);
/** The number the logger has. */
const has = async (page: Page, field: Field) =>
  Number(
    /, ([\d.]+)\./.exec(
      (await page.getByTestId(`logger-${field}`).getAttribute('aria-label'))!,
    )![1],
  );
const middle = async (page: Page, field: Field): Promise<Point> => {
  const box = (await wheel(page, field).locator('[data-wheel="drum"]').boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
/** How far a finger goes for one number: the drum's round, from the number over the window to it. */
const pitch = (page: Page, field: Field) =>
  wheel(page, field).evaluate((dial) => {
    const place = (name: string) => {
      const box = dial.querySelector(`[data-wheel="${name}"]`)!.getBoundingClientRect();
      return box.top + box.height / 2;
    };
    const round = dial.querySelector('[data-wheel="drum"]')!.getBoundingClientRect().height / 2;
    return round * Math.asin((place('under') - place('over')) / 2 / round);
  });
const still = (page: Page) => expect(page.locator('[data-turning]')).toHaveCount(0);

/**
 * A swipe of so many pixels at so many a second. A finger's has a clock of its own, so that a slow
 * computer makes no slow finger of it; a mouse is only ever slow here, and stops before it lets go.
 */
async function swipe(page: Page, from: Point, by: number, speed: number): Promise<void> {
  const ms = (Math.abs(by) / speed) * 1000;
  const steps = Math.max(3, Math.min(12, Math.round(ms / 8)));
  const at = (step: number) => ({ x: from.x, y: from.y + (by * step) / steps });
  if (test.info().project.name === 'desktop') {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let step = 1; step <= steps; step += 1) await page.mouse.move(at(step).x, at(step).y);
    await page.waitForTimeout(80);
    await page.mouse.up();
    return;
  }
  const touch = await page.context().newCDPSession(page);
  const start = Date.now() / 1000;
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', step: number) =>
    touch.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [at(step)],
      timestamp: start + (ms * step) / steps / 1000,
    });
  await send('touchStart', 0);
  for (let step = 1; step <= steps; step += 1) await send('touchMove', step);
  await send('touchEnd', steps);
  await touch.detach();
}
const onTouch = () =>
  test.skip(test.info().project.name === 'desktop', 'there is no finger on a desktop');

test.describe("Knurl's number wheels", () => {
  test('go with a finger a number at a time, down raises, and the page stays where it is', async ({
    page,
  }) => {
    await startSet(page);
    const was = { weight: await has(page, 'weight'), reps: await has(page, 'reps') };
    const one = await pitch(page, 'weight');
    const page0 = await page.evaluate(() => window.scrollY);
    for (const [field, numbers, to] of [
      ['weight', 2, was.weight + 10],
      ['weight', -1, was.weight + 5],
      ['reps', -2, was.reps - 2],
      ['reps', 1, was.reps - 1],
    ] as const) {
      const from = await middle(page, field);
      await swipe(page, from, numbers * one + Math.sign(numbers) * 4, 90);
      await still(page);
      expect(await has(page, field)).toBe(to);
    }
    expect(await page.evaluate(() => window.scrollY)).toBe(page0);
  });

  test('run on after a flick and stop on a number, and the very next tap counts', async ({
    page,
  }) => {
    onTouch();
    await startSet(page);
    // The empty bar: there is no weight under it.
    const bar = await has(page, 'weight');
    const rir = await has(page, 'rir');
    const arrow = (await page.getByRole('button', { name: 'Increase RIR' }).boundingBox())!;
    const flick = async (by: number, speed: number) => {
      await swipe(page, await middle(page, 'weight'), by, speed);
      await expect(page.locator('[data-turning]')).toHaveCount(1);
      // Chrome took this tap for the one that stops the page it was still flinging, unseen.
      await page.touchscreen.tap(arrow.x + arrow.width / 2, arrow.y + arrow.height / 2);
      await still(page);
      return has(page, 'weight');
    };
    // Two numbers by hand, and some by itself; faster, and it runs further.
    const light = await flick(70, 1100);
    expect(light).toBeGreaterThan(bar + 5 * 5);
    expect(light % 5).toBe(0);
    expect(await flick(70, 3000)).toBeGreaterThan(light + 15 * 5);
    // Hard back: it stops at its end.
    await flick(-90, 4000);
    expect(await flick(-90, 4000)).toBe(bar);
    expect(await has(page, 'rir')).toBe(rir + 4);
  });

  test('are logged with the number in the window, turning or not', async ({ page }) => {
    onTouch();
    await startSet(page);
    const log = page.getByTestId('log-set');
    await log.evaluate((button) =>
      button.addEventListener(
        'click',
        () => {
          const strip = '[data-field="weight"] [data-turning] [data-near="true"]';
          document.body.dataset.seen =
            document.querySelector(strip)?.textContent ??
            document.querySelector('[data-field="weight"] [data-wheel="number"]')!.textContent;
        },
        { capture: true },
      ),
    );
    const box = (await log.boundingBox())!;
    await swipe(page, await middle(page, 'weight'), 90, 4000);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + 12);
    const stored = () =>
      page.evaluate(
        () =>
          (
            JSON.parse(localStorage.getItem('wc.v1.session') ?? '{}') as {
              completed?: { sets: { weight: number }[] };
            }
          ).completed?.sets.map((set) => set.weight) ?? [],
      );
    await expect.poll(async () => (await stored()).length).toBe(1);
    const seen = await page.evaluate(() => Number(document.body.dataset.seen));
    expect(seen).toBeGreaterThan(0);
    expect(await stored()).toEqual([seen]);
  });

  test('begin to turn just where they stood', async ({ page }) => {
    onTouch();
    await startSet(page);
    const box = (part: Element) => {
      const { left, top, width, height } = part.getBoundingClientRect();
      return [left, top, width, height];
    };
    const drawn = (names: string[]) =>
      Promise.all(names.map((name) => wheel(page, 'weight').locator(name).evaluate(box)));
    // A phone may well draw it a hair off the middle.
    await page.addStyleTag({ content: '[data-wheel="number"] { translate: 0 0.5px; }' });
    const stood = await drawn(['[data-wheel="over"]', '[data-wheel="number"]']);
    const touch = await page.context().newCDPSession(page);
    const { x, y } = await middle(page, 'weight');
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y + 4 }],
    });
    await expect(page.locator('[data-turning]')).toHaveCount(1);
    // The numbers that stood there are gone, and those that roll are drawn in their place.
    for (const name of ['over', 'number', 'under'])
      await expect(wheel(page, 'weight').locator(`[data-wheel="${name}"]`)).toBeHidden();
    const rolls = await drawn(['[data-wheel="reel"] b:nth-child(2)', '[data-near="true"]']);
    for (const [part, was] of stood.entries())
      for (const [side, at] of was.entries())
        expect(Math.abs(rolls[part]![side]! - at)).toBeLessThan(0.1);
    // The phone takes the finger for itself: the wheel turned nothing.
    await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await still(page);
    await touch.detach();
    await expect(wheel(page, 'weight').locator('[data-wheel="reel"]')).toBeHidden();
    await expect(wheel(page, 'weight').locator('[data-wheel="number"]')).toBeVisible();
  });

  test('leave the page to a finger that moves it already, and to two that zoom it', async ({
    page,
  }) => {
    onTouch();
    await startSet(page);
    const was = await has(page, 'weight');
    const from = await middle(page, 'weight');
    // Told to the browser before a finger comes, so that a busy page cannot scroll by one.
    const allows = () =>
      wheel(page, 'weight').evaluate((dial) =>
        ['[data-wheel="drum"]', 'button', '[data-testid="logger-weight"]'].map(
          (name) => getComputedStyle(dial.querySelector(name)!).touchAction,
        ),
      );
    expect(await allows()).toEqual(['pinch-zoom', 'pinch-zoom', 'pinch-zoom']);
    await page.evaluate(() => window.scrollBy(0, 2));
    await expect(page.locator('[data-passing]').first()).toBeAttached();
    await swipe(page, from, -160, 900);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(40);
    expect(await has(page, 'weight')).toBe(was);

    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.locator('[data-passing]')).toHaveCount(0);
    const { x, y } = await middle(page, 'weight');
    const touch = await page.context().newCDPSession(page);
    const two = (type: 'touchStart' | 'touchMove', apart: number) =>
      touch.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: [
          { x, y: y + apart, id: 0 },
          { x: x + 40, y: y - apart, id: 1 },
        ],
      });
    await two('touchStart', 10);
    for (let apart = 14; apart <= 70; apart += 4) await two('touchMove', apart);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await touch.detach();
    await expect.poll(() => page.evaluate(() => window.visualViewport!.scale)).toBeGreaterThan(1.2);
    await still(page);
    expect(await has(page, 'weight')).toBe(was);
  });

  test('stay quiet for the arrows and for typing, which work as ever', async ({ page }) => {
    await startSet(page);
    const was = await has(page, 'weight');
    await page.getByRole('button', { name: /^Increase weight/ }).click();
    expect(await has(page, 'weight')).toBe(was + 5);
    await page.getByRole('button', { name: /^Decrease weight/ }).click();
    expect(await has(page, 'weight')).toBe(was);
    await page.getByTestId('logger-reps').click();
    const typed = page.getByRole('spinbutton', { name: 'Reps' });
    await expect(typed).toBeFocused();
    await typed.fill('9');
    await typed.press('Enter');
    expect(await has(page, 'reps')).toBe(9);
    await still(page);
  });
});
