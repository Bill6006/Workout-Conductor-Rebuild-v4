import { useEffect, useState, useSyncExternalStore } from 'react';
import { lookBefore } from '../look/strayPress';

/**
 * A tiny clock store so components can read "now" without calling impure
 * functions during render. Updates once a minute while anything subscribes, and at once when the
 * app comes back to the front.
 */

const TICK_MS = 60_000;

let snapshot = Date.now();
let timer: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();

function tick(): void {
  snapshot = Date.now();
  for (const notify of listeners) notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!timer) {
    timer = setInterval(tick, TICK_MS);
    // Back in front, the time is read again at once (the owner's report of 2026-11-01): the
    // minute's timer waits while the app is in the background, so the time it last read could be
    // the day before's, and a plan from that day stayed on screen until the next save, a Home
    // place's among them, put the new day's in its place.
    if (typeof window !== 'undefined') {
      document.addEventListener('visibilitychange', tick);
      window.addEventListener('pageshow', tick);
      window.addEventListener('focus', tick);
    }
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = undefined;
      if (typeof window !== 'undefined') {
        document.removeEventListener('visibilitychange', tick);
        window.removeEventListener('pageshow', tick);
        window.removeEventListener('focus', tick);
      }
    }
  };
}

function getSnapshot(): number {
  return snapshot;
}

function getServerSnapshot(): number {
  return 0;
}

/** Epoch milliseconds, refreshed about once a minute. */
export function useNow(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/**
 * Whether the moment `atMs` has come (Maintenance 25), re-rendering once when it does: a running
 * rest's end, which the minute clock would see up to a minute late. Null is never.
 */
export function useMomentReached(atMs: number | null): boolean {
  const [reached, setReached] = useState<number | null>(null);
  useEffect(() => {
    if (atMs === null) return undefined;
    const wait = Math.max(0, atMs - Date.now());
    const id = window.setTimeout(() => {
      // What this changes on the page changes by itself, maybe under a finger; a moment that had
      // passed already changes nothing a finger was after.
      if (wait > 0) lookBefore();
      setReached(atMs);
    }, wait);
    return () => window.clearTimeout(id);
  }, [atMs]);
  return atMs !== null && reached === atMs;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function formatDayLabel(epochMs: number, locale = 'en-US'): string {
  if (!epochMs) return '';
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  }).format(new Date(epochMs));
}

export function formatDateTime(iso: string | null | undefined, locale = 'en-US'): string {
  if (!iso) return 'never';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'unknown';
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}
