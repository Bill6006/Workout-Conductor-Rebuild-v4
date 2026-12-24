/** As long as a logger waits before its button takes a second tap (SetLogger). */
export const SETTLE_MS = 450;

/**
 * What stands there has just changed by itself, maybe under a finger on its way to what was there:
 * for a moment a clear sheet lies over it, over what is docked and under an open dialog, and a press
 * on it counts for nothing. The page scrolls on through it.
 */
export function settle(places: readonly DOMRect[]): void {
  for (const { left, top, width, height } of places) {
    if (!height) continue;
    const sheet = document.createElement('div');
    sheet.dataset.settling = '';
    sheet.setAttribute('aria-hidden', 'true');
    sheet.style.cssText = `position:fixed;z-index:30;left:${left}px;top:${top}px;width:${width}px;height:${height}px`;
    document.body.append(sheet);
    window.setTimeout(() => sheet.remove(), SETTLE_MS);
  }
}
