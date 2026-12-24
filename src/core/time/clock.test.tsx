import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { lookBefore } from '../look/strayPress';
import { useMomentReached, useNow } from './clock';

vi.mock('../look/strayPress', () => ({ lookBefore: vi.fn() }));

/**
 * The owner's report of 2026-11-01: back in front, the app reads the time again at once, so a new
 * day's plan never waits for the minute's timer, which waits while the app is in the background.
 */

function Now() {
  return <span data-testid="now">{useNow()}</span>;
}

afterEach(() => {
  vi.useRealTimers();
});

describe('the clock, back in front', () => {
  it('reads the time again at once on focus, on pageshow and when the page shows again', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    render(<Now />);
    const shown = () => Number(screen.getByTestId('now').textContent);
    const later = (iso: string, event: () => void) => {
      vi.setSystemTime(new Date(iso));
      act(event);
      expect(shown()).toBe(Date.parse(iso));
    };
    later('2026-09-09T12:00:00.000Z', () => window.dispatchEvent(new Event('focus')));
    later('2026-09-10T12:00:00.000Z', () => window.dispatchEvent(new Event('pageshow')));
    later('2026-09-11T12:00:00.000Z', () => document.dispatchEvent(new Event('visibilitychange')));
  });
});

/** A coach's offer about a rest goes as the rest ends (Maintenance 25), maybe under a finger. */
describe('a moment that comes', () => {
  function Offer({ until }: { until: number }) {
    return <span data-testid="offer">{useMomentReached(until) ? 'gone' : 'there'}</span>;
  }
  const shown = () => screen.getByTestId('offer').textContent;

  it('has the page looked at while what it takes away still stands', () => {
    vi.useFakeTimers({ now: new Date('2026-09-09T12:00:00.000Z') });
    const stood: (string | null)[] = [];
    vi.mocked(lookBefore).mockImplementation(() => void stood.push(shown()));
    const ends = Date.parse('2026-09-09T12:00:02.000Z');
    const view = render(<Offer until={ends} />);
    act(() => vi.advanceTimersByTime(1999));
    expect([shown(), stood]).toEqual(['there', []]);
    act(() => vi.advanceTimersByTime(1));
    expect([shown(), stood]).toEqual(['gone', ['there']]);
    // Taken off by a tap, 15 s are gone at once: what that changes, the finger did itself.
    view.rerender(<Offer until={ends - 15_000} />);
    act(() => vi.advanceTimersByTime(1));
    expect([shown(), stood]).toEqual(['gone', ['there']]);
  });
});
