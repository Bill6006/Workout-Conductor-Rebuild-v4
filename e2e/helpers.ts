import { expect, type Locator, type Page } from '@playwright/test';

/** Lands on Today with a saved profile, completing first-run setup with defaults when needed. */
export async function ensureProfile(page: Page): Promise<void> {
  await page.goto('./');
  const skip = page.getByRole('button', { name: 'Use defaults and skip setup' });
  const today = page.getByRole('heading', { level: 1, name: 'Today' });
  await expect(skip.or(today)).toBeVisible();
  if (await skip.isVisible()) {
    await skip.click();
    await expect(today).toBeVisible();
    // Setup moves to Today's route just after Today shows: a reload made before it lands is
    // cancelled by it (net::ERR_ABORTED), so a test that reloads next waits for it.
    await expect(page).toHaveURL(/#\/today$/);
  }
}

/** Five in the afternoon of the coming Tuesday on this device: a training day of the defaults. */
export function comingTuesday(): Date {
  const date = new Date();
  date.setHours(17, 0, 0, 0);
  date.setDate(date.getDate() + ((2 - date.getDay() + 7) % 7 || 7));
  return date;
}

/**
 * Makes the planned workout open with the given exercise, two working sets of it, whatever
 * today's template is, so the test does not depend on the day it runs.
 */
export async function openWith(
  page: Page,
  exerciseId: string,
  targetReps: [number, number],
  targetRir: number,
  role?: string,
): Promise<void> {
  await page.evaluate(
    ({ key, exerciseId, targetReps, targetRir, role }) => {
      const session = JSON.parse(window.localStorage.getItem(key) ?? '{}');
      const block = session.workout.blocks.find(
        (candidate: { kind: string }) => candidate.kind === 'straight',
      );
      session.workout.blocks = [
        block,
        ...session.workout.blocks.filter((b: unknown) => b !== block),
      ];
      const entry = block.entries[0];
      const working = entry.sets.filter((set: { kind: string }) => set.kind === 'working');
      entry.exerciseId = exerciseId;
      if (role) entry.role = role;
      entry.warmupSets = 0;
      entry.dropSet = false;
      delete entry.progression;
      entry.sets = working.slice(0, 2).map((set: Record<string, unknown>, index: number) => ({
        ...set,
        index,
        targetReps,
        targetRir,
        targetWeight: null,
      }));
      window.localStorage.setItem(key, JSON.stringify(session));
    },
    { key: 'wc.v1.session', exerciseId, targetReps, targetRir, role },
  );
  await page.reload();
  await expect(page.getByTestId('start-workout')).toBeVisible();
}

export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const widths = await page.evaluate(() => {
    const clientWidth = document.documentElement.clientWidth;
    const offenders = Array.from(document.querySelectorAll<HTMLElement>('body *'))
      .map((el) => ({ el, rect: el.getBoundingClientRect() }))
      .filter(
        ({ el, rect }) =>
          rect.right > clientWidth + 1 ||
          (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'visible'),
      )
      .sort(
        (a, b) =>
          Math.max(b.rect.right, b.el.scrollWidth) - Math.max(a.rect.right, a.el.scrollWidth),
      )
      .slice(0, 8)
      .map(
        ({ el, rect }) =>
          `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} right=${Math.round(rect.right)} scrollW=${el.scrollWidth} clientW=${el.clientWidth} text=${(el.textContent ?? '').trim().slice(0, 28)}`,
      );
    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth,
      innerWidth: window.innerWidth,
      offenders,
    };
  });
  expect(
    widths.scrollWidth,
    `page must not scroll horizontally (innerWidth ${widths.innerWidth})\n${widths.offenders.join('\n')}`,
  ).toBeLessThanOrEqual(widths.clientWidth);
}

export const TABS = [
  { id: 'today', label: 'Today' },
  { id: 'workout', label: 'Workout' },
  { id: 'progress', label: 'Progress' },
  { id: 'plan', label: 'Plan' },
  { id: 'settings', label: 'Settings' },
] as const;

/**
 * A sheet just closed gives its place in the history back once the render settles (Maintenance 29,
 * item 14): a test going elsewhere at once waits for it, as no hand is that fast.
 */
export async function sheetGivenBack(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(
        () => ((history.state as { openViews?: string[] } | null)?.openViews ?? []).length,
      ),
    )
    .toBe(0);
}

/** Whether the page is drawn in Knurl, where a test reads what only one look has. */
export async function inKnurl(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.dataset.look === 'knurl');
}

/** Says which joint hurts, on the exercise's sheet: a dropdown in Classic, the joints in Knurl. */
export async function sayJoint(within: Page | Locator, joint: string): Promise<void> {
  const list = within.getByRole('combobox', { name: 'Which joint hurts?' });
  const joints = within.getByRole('radiogroup', { name: 'Which joint hurts?' });
  await expect(list.or(joints)).toBeVisible();
  if (await list.isVisible()) await list.selectOption({ label: joint });
  else await joints.getByRole('radio', { name: joint, exact: true }).click();
}

/** Skips the ramp sets when the exercise has any; a lift at the empty bar starts on its working set. */
export async function skipWarmupIfShown(page: Page): Promise<void> {
  const skipWarmup = page.getByTestId('skip-warmup');
  if (await skipWarmup.isVisible()) await skipWarmup.click();
}

/**
 * Ticks today on the saved profile's schedule, for a test of the day's usual plan: on a day the
 * default schedule does not tick, a lifter with a workout in the last two weeks gets a catch-up
 * (Maintenance 31, item 12), and since the owner's word of 2026-10-31 nothing on Today chooses the
 * full session instead. Today by the page's own clock. The caller reloads to read it.
 */
export async function tickToday(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
    const today = days[new Date().getDay()];
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('workout-conductor-v4');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['profile'], 'readwrite');
      const store = tx.objectStore('profile');
      const read = store.get('current');
      read.onsuccess = () => {
        const profile = read.result as { schedule: { availableDays: string[] } } | undefined;
        if (profile && today && !profile.schedule.availableDays.includes(today)) {
          profile.schedule.availableDays = [...profile.schedule.availableDays, today];
          store.put(profile);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
}
