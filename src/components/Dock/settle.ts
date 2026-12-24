/** As long as a logger waits before its button takes a second tap (SetLogger). */
export const SETTLE_MS = 450;

let ends: number | undefined;

/**
 * What stands at the bottom has just changed by itself, maybe under a finger on its way to what was
 * there: for a moment it takes no press. `data-settling` lays a clear sheet over what is docked
 * (src/styles/knurl.css). Scrolling goes on through it.
 */
export function settle(): void {
  const page = document.documentElement;
  page.dataset.settling = '';
  window.clearTimeout(ends);
  ends = window.setTimeout(() => {
    delete page.dataset.settling;
  }, SETTLE_MS);
}
