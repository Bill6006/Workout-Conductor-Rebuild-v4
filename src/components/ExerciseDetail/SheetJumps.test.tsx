import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Sheet } from '../Sheet/Sheet';
import { SheetJumps } from './SheetJumps';

const PARTS = [
  { id: 'session', label: 'This session' },
  { id: 'swaps', label: 'Swaps' },
  { id: 'sets', label: 'Sets' },
];

/** The body starts 100 down the screen and shows 500 of 1200; each part stands where it is told. */
const BODY_TOP = 100;
const SEEN = 500;
const TALL = 1200;
const AT: Record<string, number> = { session: 0, swaps: 400, sets: 1100 };

function shown() {
  render(
    <Sheet open title="Back Squat" onClose={vi.fn()} bar={<SheetJumps parts={PARTS} />}>
      {PARTS.map((part) => (
        <div key={part.id} data-sheet-part={part.id}>
          <h3>{part.label} it is</h3>
        </div>
      ))}
    </Sheet>,
  );
  const body = screen.getByRole('navigation').nextElementSibling as HTMLElement;
  let scrolled = 0;
  Object.defineProperties(body, {
    clientHeight: { value: SEEN },
    scrollHeight: { value: TALL },
    scrollTop: {
      get: () => scrolled,
      set: (to: number) => {
        scrolled = Math.max(0, Math.min(TALL - SEEN, to));
        fireEvent.scroll(body);
      },
    },
  });
  body.getBoundingClientRect = () => new DOMRect(0, BODY_TOP, 400, SEEN);
  for (const part of PARTS) {
    const section = body.querySelector<HTMLElement>(`[data-sheet-part='${part.id}']`)!;
    const box = (offset: number) => () =>
      new DOMRect(0, BODY_TOP + AT[part.id]! + offset - scrolled, 400, 300);
    section.getBoundingClientRect = box(0);
    // Its words start 20 under its top, past the line between it and the part before.
    section.firstElementChild!.getBoundingClientRect = box(20);
  }
  return body;
}

const marked = () =>
  screen
    .getAllByRole('button')
    .filter((button) => button.getAttribute('aria-current') === 'true')
    .map((button) => button.textContent);

describe("the way round the exercise's sheet", () => {
  it('names the parts, all of them on the sheet at once, and starts on the first', () => {
    const body = shown();
    expect(screen.getByRole('navigation', { name: 'Parts of this sheet' })).toBeInTheDocument();
    for (const part of PARTS) {
      expect(screen.getByRole('button', { name: part.label })).toBeInTheDocument();
      expect(body).toHaveTextContent(`${part.label} it is`);
    }
    expect(marked()).toEqual(['This session']);
  });

  it('goes to a part, its first words under the bar, and marks it', async () => {
    const body = shown();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Swaps' }));
    expect(body.scrollTop).toBe(400 + 20 - 8);
    expect(marked()).toEqual(['Swaps']);
    await userEvent.setup().click(screen.getByRole('button', { name: 'This session' }));
    expect(body.scrollTop).toBeLessThan(20);
    expect(marked()).toEqual(['This session']);
  });

  it('marks a last part too short to reach the top once the sheet is at its end', async () => {
    const body = shown();
    await userEvent.setup().click(screen.getByRole('button', { name: 'Sets' }));
    expect(body.scrollTop).toBe(TALL - SEEN);
    expect(marked()).toEqual(['Sets']);
  });

  it('follows the finger', () => {
    const body = shown();
    act(() => {
      body.scrollTop = 300;
    });
    expect(marked()).toEqual(['This session']);
    act(() => {
      body.scrollTop = 350;
    });
    expect(marked()).toEqual(['Swaps']);
  });
});
