/** As long as a logger waits before its button takes a second tap (SetLogger). */
export const SETTLE_MS = 450;

let ends: number | undefined;

/**
 * What stands at the bottom has changed under the finger: for a moment the page takes no press, so
 * the second half of a double tap never lands on what came in its place (another set's Log, Skip,
 * a plate). `data-settling` lays a clear sheet over the page (src/styles/knurl.css), under the tabs,
 * the messages and any open sheet, which all stay as they are. Scrolling goes on through it.
 */
export function settle(): void {
  const page = document.documentElement;
  page.dataset.settling = '';
  window.clearTimeout(ends);
  ends = window.setTimeout(() => {
    delete page.dataset.settling;
  }, SETTLE_MS);
}
