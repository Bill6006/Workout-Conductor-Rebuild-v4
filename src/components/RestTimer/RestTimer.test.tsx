import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyLook } from '../../core/look/look';
import { lookBefore } from '../../core/look/strayPress';
import type { RestState } from '../../core/state/session';
import { RestTimer } from './RestTimer';

vi.mock('../../core/look/strayPress', async (original) => ({
  ...(await original<typeof import('../../core/look/strayPress')>()),
  lookBefore: vi.fn(),
}));

/**
 * Maintenance 29, the owner's item 7: the rest's buzzes go with its sounds, under the one switch,
 * from the app-wide alerts. The timer on the screen shows the end and no longer buzzes on its own,
 * so a rest never buzzes twice, nor with the switch off.
 */
describe('the rest timer', () => {
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'vibrate');
  });

  it('shows the end of the rest without a buzz of its own', () => {
    vi.useFakeTimers({ now: Date.parse('2026-09-22T12:00:00.000Z') });
    const vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: vibrate });
    const start = Date.now();
    const rest: RestState = {
      entryId: 'e1',
      setIndex: 0,
      seconds: 5,
      startedAt: new Date(start).toISOString(),
      endsAt: new Date(start + 5_000).toISOString(),
      pausedRemaining: null,
      nextLabel: 'Next: Bench Press · set 2 of 4',
    };
    render(
      <RestTimer rest={rest} paused={false} onAdjust={() => undefined} onSkip={() => undefined} />,
    );
    act(() => {
      vi.advanceTimersByTime(6_000);
    });
    expect(screen.getByTestId('rest-timer')).toHaveAttribute('data-done', 'true');
    expect(vibrate).not.toHaveBeenCalled();
  });

  /** Its own clock may see the end after the page's: a late press is told by either (`strayPress`). */
  it('has the screen looked at just before it shows the end, and only where it ran out', () => {
    vi.useFakeTimers({ now: Date.parse('2026-09-22T12:00:00.000Z') });
    const stood: (string | null)[] = [];
    vi.mocked(lookBefore).mockImplementation(
      () => void stood.push(screen.getByTestId('skip-rest').textContent),
    );
    const upTo = (seconds: number): RestState => ({
      entryId: 'e1',
      setIndex: 0,
      seconds,
      startedAt: new Date().toISOString(),
      endsAt: new Date(Date.now() + seconds * 1000).toISOString(),
      pausedRemaining: null,
      nextLabel: 'Next: Bench Press · set 2 of 4',
    });
    const timer = (rest: RestState) => (
      <RestTimer rest={rest} paused={false} onAdjust={vi.fn()} onSkip={vi.fn()} />
    );
    const { rerender } = render(timer(upTo(5)));
    act(() => vi.advanceTimersByTime(4_000));
    expect(stood).toEqual([]);
    act(() => vi.advanceTimersByTime(3_000));
    expect(screen.getByTestId('skip-rest')).toHaveTextContent('Continue');
    expect(stood, 'as it was').toEqual(['Skip']);
    // The next one is ended by its −15 s.
    rerender(timer(upTo(60)));
    act(() => vi.advanceTimersByTime(1_000));
    rerender(timer(upTo(-1)));
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.getByTestId('skip-rest')).toHaveTextContent('Continue');
    expect(stood).toEqual(['Skip']);
  });

  it('has the way on in the middle in Knurl, and at the end in Classic as before', () => {
    const start = Date.now();
    const rest: RestState = {
      entryId: 'e1',
      setIndex: 0,
      seconds: 60,
      startedAt: new Date(start).toISOString(),
      endsAt: new Date(start + 60_000).toISOString(),
      pausedRemaining: null,
      nextLabel: 'Next: Bench Press · set 2 of 4',
    };
    for (const [look, buttons] of [
      ['classic', ['−15 s', '+15 s', 'Skip']],
      ['knurl', ['−15 s', 'Skip', '+15 s']],
    ] as const) {
      applyLook({ look });
      const view = render(
        <RestTimer
          rest={rest}
          paused={false}
          onAdjust={() => undefined}
          onSkip={() => undefined}
        />,
      );
      expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(buttons);
      view.unmount();
    }
  });
});
