import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyLook } from '../../core/look/look';
import type { HoldState } from '../../core/state/session';
import { formatLogged } from '../../features/workout/setFormat';
import { SETTLE_MS } from '../Dock/settle';
import { SetLogger } from '../SetLogger/SetLogger';
import { HoldTimer } from './HoldTimer';

/** Maintenance 20: a hold logs seconds, with a countdown above the button. */

const target = {
  kind: 'working' as const,
  reps: [35, 60] as [number, number],
  rir: 0,
  weight: 50,
  label: 'Set 1 of 2',
};

function holdAt(startMs: number, seconds: number, extra: Partial<HoldState> = {}): HoldState {
  return {
    entryId: 'e1',
    setIndex: 0,
    seconds,
    startedAt: new Date(startMs).toISOString(),
    endsAt: new Date(startMs + seconds * 1000).toISOString(),
    pausedRemaining: null,
    held: null,
    ...extra,
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  applyLook({ look: 'classic' });
});

describe('the logger for a hold', () => {
  it('counts seconds, asks no reps in reserve, and logs none', async () => {
    const onCommit = vi.fn();
    const user = userEvent.setup();
    render(
      <SetLogger
        units="lb"
        target={target}
        initial={{ weight: 50, reps: 35, rir: null }}
        mode="log"
        weightStep={5}
        onCommit={onCommit}
        hold
      />,
    );
    expect(screen.getByTestId('logger-reps')).toHaveAccessibleName('Seconds, 35. Tap to type');
    expect(screen.getByTestId('reps-hint')).toHaveTextContent('Target 35 s');
    expect(screen.queryByTestId('logger-rir')).toBeNull();
    await user.click(screen.getByTestId('log-set'));
    expect(onCommit).toHaveBeenCalledWith({ weight: 50, reps: 35, rir: null });
  });

  it('takes the seconds a countdown filled in and keeps the weight that was turned', async () => {
    const user = userEvent.setup();
    const props = {
      units: 'lb' as const,
      target,
      initial: { weight: 50, reps: 35, rir: null },
      mode: 'log' as const,
      weightStep: 5,
      onCommit: vi.fn(),
      hold: true,
    };
    const { rerender } = render(<SetLogger {...props} filled={null} />);
    await user.click(screen.getByRole('button', { name: /^Increase weight/ }));
    expect(screen.getByTestId('logger-weight')).toHaveTextContent('55');
    rerender(<SetLogger {...props} filled={{ reps: 28, nonce: 'a|28' }} />);
    expect(screen.getByTestId('logger-reps')).toHaveTextContent('28');
    expect(screen.getByTestId('logger-weight')).toHaveTextContent('55');
    // The same fill again changes nothing the lifter has set since.
    await user.click(screen.getByRole('button', { name: 'Increase seconds' }));
    rerender(<SetLogger {...props} filled={{ reps: 28, nonce: 'a|28' }} />);
    expect(screen.getByTestId('logger-reps')).toHaveTextContent('29');
  });

  it('reads as seconds once logged', () => {
    const base = { entryId: 'e1', setIndex: 0, kind: 'working' as const, completedAt: '' };
    expect(
      formatLogged(
        { ...base, exerciseId: 'plank', reps: 45, weight: null, rir: null, skipped: false },
        'lb',
      ),
    ).toBe('45 s');
    expect(
      formatLogged(
        { ...base, exerciseId: 'farmer-carry', reps: 30, weight: 50, rir: null, skipped: false },
        'lb',
      ),
    ).toBe('50 lb × 30 s');
  });
});

describe('the hold timer', () => {
  it('offers today’s seconds, then counts down with a Stop, then says what was held', () => {
    vi.useFakeTimers({ now: Date.parse('2026-09-22T12:00:00.000Z') });
    const onStart = vi.fn();
    const onStop = vi.fn();
    const props = { seconds: 35, paused: false, onStart, onStop };
    const { rerender } = render(<HoldTimer {...props} hold={null} />);
    expect(screen.getByTestId('hold-start')).toHaveTextContent('Start hold · 35 s');
    act(() => screen.getByTestId('hold-start').click());
    expect(onStart).toHaveBeenCalledTimes(1);

    rerender(<HoldTimer {...props} hold={holdAt(Date.now(), 35)} />);
    expect(screen.getByTestId('hold-timer')).toHaveAttribute('data-state', 'running');
    expect(screen.getByTestId('hold-clock')).toHaveTextContent('0:35');
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(screen.getByTestId('hold-clock')).toHaveTextContent('0:25');
    act(() => screen.getByTestId('hold-stop').click());
    expect(onStop).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(26_000);
    });
    expect(screen.getByTestId('hold-timer')).toHaveAttribute('data-state', 'done');
    expect(screen.getByTestId('hold-held')).toHaveTextContent('Held 35 s');
    expect(screen.getByTestId('hold-start')).toHaveTextContent('Start again · 35 s');
  });

  it('leaves its buzz to the alerts, with its sounds under the one switch (Maintenance 29)', () => {
    vi.useFakeTimers({ now: Date.parse('2026-09-22T12:00:00.000Z') });
    const vibrate = vi.fn();
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: vibrate });
    const running = holdAt(Date.now(), 5);
    const props = { seconds: 5, paused: false, onStart: vi.fn(), onStop: vi.fn() };
    const { unmount } = render(<HoldTimer {...props} hold={running} />);
    act(() => {
      vi.advanceTimersByTime(6_000);
    });
    expect(vibrate).not.toHaveBeenCalled();
    unmount();
  });

  it('freezes while the workout is paused, and nothing starts until it resumes', () => {
    vi.useFakeTimers({ now: Date.parse('2026-09-22T12:00:00.000Z') });
    const frozen = holdAt(Date.now() - 5_000, 30, { pausedRemaining: 25 });
    const { rerender } = render(
      <HoldTimer hold={frozen} seconds={30} paused onStart={vi.fn()} onStop={vi.fn()} />,
    );
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByTestId('hold-clock')).toHaveTextContent('0:25');
    expect(screen.getByText('Hold paused')).toBeInTheDocument();
    rerender(<HoldTimer hold={null} seconds={30} paused onStart={vi.fn()} onStop={vi.fn()} />);
    expect(screen.getByTestId('hold-start')).toBeDisabled();
  });

  /** Start again comes up where Stop was, by the clock: a Stop a moment late is not a new hold. */
  it('takes no press on Start again for a moment, from the moment it is there (Knurl)', () => {
    vi.useFakeTimers({ now: Date.parse('2026-09-22T12:00:00.000Z') });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      return this.matches('[data-testid="hold-start"]')
        ? new DOMRect(16, 480, 380, 48)
        : new DOMRect(0, 0, 0, 0);
    });
    const sheets = () => document.querySelectorAll<HTMLElement>('[data-settling]');
    const props = { seconds: 5, paused: false, onStart: vi.fn(), onStop: vi.fn() };
    const step = (ms: number) => act(() => vi.advanceTimersByTime(ms));
    const done = () => screen.getByTestId('hold-timer').dataset.state === 'done';
    for (const look of ['knurl', 'classic'] as const) {
      applyLook({ look });
      const { rerender, unmount } = render(<HoldTimer {...props} hold={holdAt(Date.now(), 5)} />);
      for (let ms = 0; ms < 6_000 && !done(); ms += 50) {
        expect(sheets()).toHaveLength(0);
        step(50);
      }
      expect(done()).toBe(true);
      expect(sheets(), look).toHaveLength(look === 'knurl' ? 1 : 0);
      if (look === 'knurl') expect(sheets()[0]!.style.top).toBe('480px');
      step(SETTLE_MS);
      expect(sheets()).toHaveLength(0);
      // Stopped by a tap, it is the finger's own doing.
      rerender(<HoldTimer {...props} hold={holdAt(Date.now(), 5)} />);
      step(1_000);
      rerender(<HoldTimer {...props} hold={holdAt(Date.now() - 1_000, 5, { held: 1 })} />);
      expect(done()).toBe(true);
      expect(sheets()).toHaveLength(0);
      unmount();
      // It ran out while the app was away; the next one waits again.
      const away = render(<HoldTimer {...props} hold={holdAt(Date.now() - 60_000, 5)} />);
      expect(done()).toBe(true);
      expect(sheets()).toHaveLength(0);
      away.rerender(<HoldTimer {...props} hold={holdAt(Date.now(), 5)} />);
      step(6_000);
      expect(done()).toBe(true);
      away.rerender(<HoldTimer {...props} hold={holdAt(Date.now(), 5)} />);
      for (let ms = 0; ms < 6_000 && !done(); ms += 50) step(50);
      expect(sheets(), 'the next one').toHaveLength(look === 'knurl' ? 1 : 0);
      step(SETTLE_MS);
      away.unmount();
    }
  });
});
