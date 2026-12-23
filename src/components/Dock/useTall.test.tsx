import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useTall } from './useTall';

function Tall() {
  return <p>{useTall() ? 'tall' : 'short'}</p>;
}

/** A phone on its side, or with its keyboard up, has no room to keep the numbers at the bottom. */
describe('whether the screen is tall enough for a dock', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('follows the screen as it turns, or the keyboard comes', () => {
    let matches = true;
    const listeners = new Set<() => void>();
    const asked: string[] = [];
    vi.stubGlobal('matchMedia', (query: string) => {
      asked.push(query);
      return {
        get matches() {
          return matches;
        },
        addEventListener: (_: string, listener: () => void) => listeners.add(listener),
        removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
      };
    });
    const view = render(<Tall />);
    expect(screen.getByText('tall')).toBeInTheDocument();
    expect(new Set(asked)).toEqual(new Set(['(min-height: 720px)']));
    act(() => {
      matches = false;
      for (const listener of listeners) listener();
    });
    expect(screen.getByText('short')).toBeInTheDocument();
    view.unmount();
    expect(listeners.size).toBe(0);
  });

  it('is tall where nothing can say', () => {
    vi.stubGlobal('matchMedia', undefined);
    render(<Tall />);
    expect(screen.getByText('tall')).toBeInTheDocument();
  });
});
