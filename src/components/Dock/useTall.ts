import { useSyncExternalStore } from 'react';

/** Under this the numbers, the top strip and the tabs would fill the screen between them. */
const QUERY = '(min-height: 720px)';

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const media = window.matchMedia(QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function getSnapshot(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  return window.matchMedia(QUERY).matches;
}

/** True on a phone held upright; false on its side, or while the keyboard takes half the screen. */
export function useTall(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => true);
}
