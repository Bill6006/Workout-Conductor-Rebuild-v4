import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePast } from './usePast';

/** docs/reports/knurl-look.md: the rest's clock is on the screen wherever the page is scrolled to. */
describe('an exercise scrolled past', () => {
  let edge = 700;
  const box = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');
  const to = (bottom: number, height = 900) => {
    edge = bottom;
    box.mockImplementation(() => ({ bottom: edge, height }) as DOMRect);
    act(() => {
      window.dispatchEvent(new Event('scroll'));
    });
  };
  function Page({ on = true }: { on?: boolean }) {
    const past = usePast(on ? '[data-front="true"]' : null);
    return (
      <p data-front="true" data-testid="exercise">
        {past ? 'past' : 'here'}
      </p>
    );
  }
  const shown = () => screen.getByTestId('exercise').textContent;
  afterEach(() => {
    box.mockReset();
  });

  it('is past once nothing of it shows under the bar on top, and back well into the screen', () => {
    render(<Page />);
    to(700);
    expect(shown()).toBe('here');
    to(140);
    expect(shown(), 'its last line').toBe('here');
    to(120);
    expect(shown(), 'gone').toBe('past');
    // The large rest shrinks to a line then: the page's end moves by that much, and no more.
    to(120 + 260);
    expect(shown(), 'the page moved with it').toBe('past');
    to(460);
    expect(shown(), 'scrolled back').toBe('here');
  });

  it('is never past where nothing is drawn, nor where it is not asked', () => {
    const view = render(<Page />);
    to(0, 0);
    expect(shown()).toBe('here');
    to(100);
    expect(shown()).toBe('past');
    view.rerender(<Page on={false} />);
    expect(shown()).toBe('here');
  });
});
