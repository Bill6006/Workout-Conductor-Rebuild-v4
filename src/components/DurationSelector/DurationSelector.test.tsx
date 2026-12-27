import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyLook } from '../../core/look/look';
import type { DurationChoice } from '../../engine/workout/types';
import { DurationSelector } from './DurationSelector';

/** 400 wide, so its four stops are 100 each: 15, 30, 45 and the lifter's own length. */
const WIDTH = 400;

function shown(
  choice: DurationChoice = 'default',
  onChange: (to: DurationChoice) => unknown = vi.fn(),
) {
  const view = render(<DurationSelector choice={choice} defaultMinutes={59} onChange={onChange} />);
  const surface = screen.queryByTestId('length-slider');
  if (surface) {
    surface.getBoundingClientRect = () => new DOMRect(0, 0, WIDTH, 80);
  }
  return { ...view, surface: surface!, onChange };
}

const finger = { pointerId: 1, isPrimary: true, button: 0 };
const stopOn = (surface: HTMLElement) => surface.querySelector('[data-on]')?.textContent;

describe('the workout length in either look', () => {
  for (const look of ['classic', 'knurl'] as const) {
    it(`is the same labelled dropdown in ${look}`, async () => {
      applyLook({ look });
      const { onChange } = shown();
      const select = screen.getByRole('combobox', { name: 'Workout length' });
      expect(select).toBe(screen.getByTestId('duration-select'));
      expect(select).toHaveValue('default');
      await userEvent.setup().selectOptions(select, '45');
      expect(onChange).toHaveBeenCalledExactlyOnceWith(45);
    });
  }

  it('is a slider in Knurl alone', () => {
    applyLook({ look: 'classic' });
    expect(shown().surface).toBeNull();
    act(() => applyLook({ look: 'knurl' }));
    expect(screen.getByTestId('length-slider')).toBeInTheDocument();
  });
});

describe("Knurl's slider", () => {
  beforeEach(() => applyLook({ look: 'knurl' }));

  it('shows each length once, and the one chosen', () => {
    const { surface } = shown(30);
    expect([...surface.querySelectorAll('span')].map((stop) => stop.textContent)).toEqual([
      '15min',
      '30min',
      '45min',
      '59Default',
    ]);
    expect(stopOn(surface)).toBe('30min');
    // One thing to a finger that taps a stop and drags on from there (strayPress.test.tsx).
    expect(surface).toHaveAttribute('data-tap', 'length');
  });

  it('changes the length once, as the finger lifts', () => {
    const { surface, onChange } = shown();
    fireEvent.pointerDown(surface, { ...finger, clientX: 350 });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.pointerMove(surface, { ...finger, clientX: 260 });
    expect(stopOn(surface)).toBe('45min');
    fireEvent.pointerMove(surface, { ...finger, clientX: 130 });
    expect(stopOn(surface)).toBe('30min');
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.pointerUp(surface, { ...finger, clientX: 130 });
    expect(onChange).toHaveBeenCalledExactlyOnceWith(30);
  });

  it('takes a tap on a stop, and one past either end', () => {
    const { surface, onChange } = shown();
    fireEvent.pointerDown(surface, { ...finger, clientX: 40 });
    fireEvent.pointerUp(surface, { ...finger, clientX: 40 });
    expect(onChange).toHaveBeenLastCalledWith(15);
    fireEvent.pointerDown(surface, { ...finger, clientX: 250 });
    fireEvent.pointerUp(surface, { ...finger, clientX: -20 });
    expect(onChange).toHaveBeenLastCalledWith(15);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('does nothing for the length already chosen, a second finger or another button', () => {
    const { surface, onChange } = shown(45);
    fireEvent.pointerDown(surface, { ...finger, clientX: 250 });
    fireEvent.pointerUp(surface, { ...finger, clientX: 299 });
    fireEvent.pointerDown(surface, { ...finger, isPrimary: false, clientX: 40 });
    fireEvent.pointerUp(surface, { ...finger, isPrimary: false, clientX: 40 });
    fireEvent.pointerDown(surface, { ...finger, button: 2, clientX: 40 });
    fireEvent.pointerUp(surface, { ...finger, button: 2, clientX: 40 });
    expect(onChange).not.toHaveBeenCalled();
    expect(stopOn(surface)).toBe('45min');
  });

  it('follows the first finger alone while a second one is laid beside it', () => {
    const { surface, onChange } = shown();
    const second = { pointerId: 2, isPrimary: false, button: 0 };
    fireEvent.pointerDown(surface, { ...finger, clientX: 350 });
    fireEvent.pointerMove(surface, { ...finger, clientX: 260 });
    fireEvent.pointerDown(surface, { ...second, clientX: 40 });
    fireEvent.pointerMove(surface, { ...second, clientX: 130 });
    expect(stopOn(surface)).toBe('45min');
    fireEvent.pointerUp(surface, { ...second, clientX: 40 });
    fireEvent.pointerCancel(surface, { ...second, clientX: 40 });
    expect(stopOn(surface)).toBe('45min');
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.pointerUp(surface, { ...finger, clientX: 260 });
    expect(onChange).toHaveBeenCalledExactlyOnceWith(45);
  });

  it('takes the next finger even if the last one was never seen to lift', () => {
    const { surface, onChange } = shown();
    fireEvent.pointerDown(surface, { ...finger, clientX: 350 });
    fireEvent.pointerDown(surface, { ...finger, pointerId: 3, clientX: 130 });
    fireEvent.pointerUp(surface, { ...finger, pointerId: 3, clientX: 130 });
    expect(onChange).toHaveBeenCalledExactlyOnceWith(30);
  });

  it('goes back where it was when the swipe turns out to scroll the page', () => {
    const { surface, onChange } = shown();
    fireEvent.pointerDown(surface, { ...finger, clientX: 350 });
    fireEvent.pointerMove(surface, { ...finger, clientX: 60 });
    expect(stopOn(surface)).toBe('15min');
    fireEvent.pointerCancel(surface, { ...finger, clientX: 60 });
    expect(stopOn(surface)).toBe('59Default');
    fireEvent.pointerUp(surface, { ...finger, clientX: 60 });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('keeps a drag along it from the page, which Chrome would fling, and leaves the rest to it', () => {
    const { surface } = shown();
    /** Whether the page may have the finger, as the browser asks. */
    const mayScroll = (...touches: { clientX: number; clientY: number }[]) => {
      const event = new Event('touchmove', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'touches', { value: touches });
      surface.dispatchEvent(event);
      return !event.defaultPrevented;
    };
    const at = (clientX: number, clientY: number) => ({ clientX, clientY });
    fireEvent.pointerDown(surface, { ...finger, ...at(350, 40) });
    fireEvent.pointerMove(surface, { ...finger, ...at(346, 40) });
    // It may still be a tap.
    expect(mayScroll(at(346, 40))).toBe(true);
    fireEvent.pointerMove(surface, { ...finger, ...at(340, 60) });
    expect(mayScroll(at(340, 60))).toBe(true);
    fireEvent.pointerMove(surface, { ...finger, ...at(300, 60) });
    expect(mayScroll(at(300, 60))).toBe(false);
    expect(mayScroll(at(300, 60), at(200, 60))).toBe(true);
    fireEvent.pointerUp(surface, { ...finger, ...at(300, 60) });
    expect(mayScroll(at(300, 60))).toBe(true);
  });

  it('waits on the new stop until the session has its new length, then shows the session’s own', async () => {
    let settle = () => {};
    const onChange = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          settle = resolve;
        }),
    );
    const { surface } = shown('default', onChange);
    fireEvent.pointerDown(surface, { ...finger, clientX: 150 });
    fireEvent.pointerUp(surface, { ...finger, clientX: 150 });
    expect(stopOn(surface)).toBe('30min');
    // Refused, or not what was asked: the slider never says a length the session does not have.
    await act(async () => settle());
    expect(stopOn(surface)).toBe('59Default');
  });
});
