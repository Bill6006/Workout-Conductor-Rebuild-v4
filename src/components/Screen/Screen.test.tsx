import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { applyLook } from '../../core/look/look';
import { ScreenHeader } from './Screen';

/** The title stays on top in Knurl while the page scrolls under it: what stands beside it is short. */
describe("a page's first words", () => {
  const at = (look: 'classic' | 'knurl', intro: string) => {
    applyLook({ look });
    const view = render(<ScreenHeader title="Plan" intro={intro} />);
    const title = screen.getByRole('heading', { level: 1, name: 'Plan' });
    const beside = title.parentElement!.contains(screen.getByText(intro));
    view.unmount();
    return beside;
  };

  it('keep a day beside the title, and put a sentence under it in Knurl', () => {
    const day = 'Wednesday, December 23';
    const sentence = 'Your week, your days, and what each one is for.';
    expect(at('knurl', day)).toBe(true);
    expect(at('knurl', sentence)).toBe(false);
    expect(at('classic', day)).toBe(true);
    expect(at('classic', sentence)).toBe(true);
  });
});
