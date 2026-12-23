/**
 * The look the app wears (docs/reports/knurl-look.md): Knurl, dark steel with one accent colour the
 * lifter picks, or Classic, the look the app had before it. A look is only how the app is drawn.
 * The screens, what they do, the coaching and everything stored are the same in both.
 *
 * The choice is a setting of this device (`LocalSettings`), read before the first screen is drawn.
 * It goes on the page's root as `data-look` and `data-accent`: the styles follow those, and so does
 * a part that is laid out differently in Knurl (`useLook`).
 */

export const LOOKS = ['knurl', 'classic'] as const;
export type Look = (typeof LOOKS)[number];

/** Knurl's accent colours. Classic keeps the lime it always had. */
export const ACCENTS = ['orange', 'red', 'gold', 'lime', 'blue'] as const;
export type Accent = (typeof ACCENTS)[number];

/** What the app wears until the lifter chooses. */
export const DEFAULT_LOOK: Look = 'knurl';
export const DEFAULT_ACCENT: Accent = 'orange';

/** The colour round the page on the phone (its status bar): the top of the page in each look. */
const PAGE_TOP: Record<Look, string> = { knurl: '#2a2f34', classic: '#0e1012' };

/** The two settings a look is read from; either may be absent. */
export interface LookSettings {
  look?: Look | undefined;
  accent?: Accent | undefined;
}

export function chosenLook(settings: LookSettings): { look: Look; accent: Accent } {
  return { look: settings.look ?? DEFAULT_LOOK, accent: settings.accent ?? DEFAULT_ACCENT };
}

const listeners = new Set<() => void>();

/** Puts the chosen look on the page. Nothing happens when the page already wears it. */
export function applyLook(settings: LookSettings): void {
  const { look, accent } = chosenLook(settings);
  const root = document.documentElement;
  // The accent is Knurl's alone: Classic never reads it, and it is there again on the way back.
  const wanted = look === 'knurl' ? accent : undefined;
  if (root.dataset.look === look && root.dataset.accent === wanted) return;
  root.dataset.look = look;
  if (wanted) root.dataset.accent = wanted;
  else delete root.dataset.accent;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', PAGE_TOP[look]);
  for (const listener of listeners) listener();
}

/** The look the page wears now; Classic where none was put on it (a component drawn alone). */
export function lookNow(): Look {
  return document.documentElement.dataset.look === 'knurl' ? 'knurl' : 'classic';
}

export function subscribeToLook(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

interface LookSource {
  getSnapshot: () => { localSettings: LookSettings };
  subscribe: (listener: () => void) => () => void;
}

/** Puts the saved look on the page now, and again whenever the setting changes. */
export function followLook(source: LookSource): () => void {
  const follow = () => applyLook(source.getSnapshot().localSettings);
  follow();
  return source.subscribe(follow);
}
