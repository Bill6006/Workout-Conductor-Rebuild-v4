import { expect, type Locator, type Page } from '@playwright/test';

/**
 * A hard start made in a browser (Maintenance 26, item 42): today's first two lifts given targets
 * their own logs set, and sets logged well short of them.
 */

const SESSION_KEY = 'wc.v1.session';

/** The set in front, ready to log. */
export const logger = (page: Page) => page.locator('[data-testid="set-logger"][data-mode="log"]');

async function typeInto(
  dial: Locator,
  field: 'weight' | 'reps' | 'rir',
  label: string,
  value: string,
) {
  await dial.getByTestId(`logger-${field}`).click();
  const input = dial.getByRole('spinbutton', { name: label });
  await input.fill(value);
  await input.press('Enter');
}

/** A set was just logged with a rest after it: skip the rest and let the next set come in front. */
export async function skipRest(page: Page): Promise<void> {
  const timer = page.getByTestId('rest-timer');
  await expect(timer).toBeVisible();
  await page.getByTestId('skip-rest').click();
  await expect(timer).toBeHidden();
}

export type StoredEntry = Record<string, unknown> & {
  exerciseId: string;
  /** Sets the week's need gave the lift. */
  carried?: number;
  sets: Record<string, unknown>[];
};
type Session = { workout: { blocks: { kind: string; entries: StoredEntry[] }[] } };

/** Today's session as the app has it stored. */
async function storedSession(page: Page): Promise<Session> {
  const stored = await page.evaluate((key) => window.localStorage.getItem(key), SESSION_KEY);
  return JSON.parse(stored ?? '{}') as Session;
}

/** Every lift of today's workout as the app has it stored. */
export async function storedLifts(page: Page): Promise<StoredEntry[]> {
  return (await storedSession(page)).workout.blocks.flatMap((block) => block.entries);
}

/**
 * Today's first two straight lifts with targets their own logs set: 8-12 reps with nothing in
 * reserve on the weight they have, three working sets, no ramps. The rest of the plan is left as
 * built. A start is read against the smaller of a target's reserve and the plan's (the re-check of
 * item 42), and none is the smaller whatever the style plans, so three short is three short.
 */
export async function judgeableStart(page: Page): Promise<string[]> {
  const session = await storedSession(page);
  const straight = session.workout.blocks.filter((block) => block.kind === 'straight').slice(0, 2);
  if (straight.length < 2) throw new Error('fewer than two straight lifts');
  session.workout.blocks = [
    ...straight,
    ...session.workout.blocks.filter((block) => !straight.includes(block)),
  ];
  const names: string[] = [];
  for (const block of straight) {
    const entry = block.entries[0] as StoredEntry;
    names.push(entry.exerciseId);
    entry.warmupSets = 0;
    entry.dropSet = false;
    delete entry.manual;
    delete entry.carried;
    delete entry.carriedFor;
    entry.progression = {
      mode: 'reps',
      evidence: ['Last: as logged'],
      sessions: 2,
      viaFamily: false,
      confidence: 'medium',
      setsAdvice: 0,
    };
    const working = entry.sets.filter((set) => set.kind === 'working').slice(0, 3);
    entry.sets = working.map((set, index) => ({
      ...set,
      index,
      targetReps: [8, 12],
      targetRir: 0,
    }));
  }
  await page.evaluate(({ key, value }) => window.localStorage.setItem(key, value), {
    key: SESSION_KEY,
    value: JSON.stringify(session),
  });
  await page.reload();
  await expect(page.getByTestId('start-workout')).toBeVisible();
  return names;
}

/**
 * Puts first in today's workout, in its row and in the list, the first lift that holds two of the
 * week's sets, so a test can begin it. As the plan built it.
 */
export async function leadWithTheWeeks(page: Page): Promise<StoredEntry> {
  const session = await storedSession(page);
  const { blocks } = session.workout;
  const wanted = (entry: StoredEntry) => entry.carried === 2;
  const block = blocks.find((one) => one.entries.some(wanted));
  const lead = block?.entries.find(wanted);
  if (!block || !lead) throw new Error('no lift with two of the week’s sets today');
  block.entries = [lead, ...block.entries.filter((entry) => entry !== lead)];
  session.workout.blocks = [block, ...blocks.filter((one) => one !== block)];
  await page.evaluate(({ key, value }) => window.localStorage.setItem(key, value), {
    key: SESSION_KEY,
    value: JSON.stringify(session),
  });
  await page.reload();
  await expect(page.getByTestId('start-workout')).toBeVisible();
  return lead;
}

/** Logs the set in front: 5 reps at 0 in reserve (three short of 8 at 0), or as prefilled. */
export async function logSet(page: Page, short: boolean): Promise<void> {
  const card = logger(page);
  if (short) {
    await typeInto(card, 'reps', 'Reps', '5');
    await expect(card.getByTestId('logger-reps')).toContainText('5');
    await typeInto(card, 'rir', 'RIR', '0');
    await expect(card.getByTestId('logger-rir')).toContainText('0');
  }
  await card.getByTestId('log-set').click();
  // A question would only come from a slip; these are plausible numbers.
  await expect(card.getByTestId('slip-question')).toHaveCount(0);
  // Every set here has a rest after it.
  await skipRest(page);
}
