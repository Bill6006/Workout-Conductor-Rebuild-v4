import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { applyLook } from '../../core/look/look';
import type { WeekBucket } from '../../engine/scoring/analytics';
import { WeekBars } from './Bars';

const week = (start: string, label: string, sessions: number, planned: number) =>
  ({ start, label, sessions, planned }) as WeekBucket;

const WEEKS = [
  week('2026-08-10', 'Aug 10', 2, 4),
  week('2026-08-17', 'Aug 17', 0, 4),
  week('2026-08-24', 'Aug 24', 5, 4),
  week('2026-08-31', 'Aug 31', 3, 4),
];
const LABEL = 'Sessions per week, 3 of 4 this week';
const titles = () => WEEKS.map((one) => screen.getByTitle(new RegExp(`^Week of ${one.label}:`)));

describe('the weeks on Progress', () => {
  it('say the same in either look, week by week', () => {
    for (const look of ['classic', 'knurl'] as const) {
      applyLook({ look });
      const { unmount } = render(<WeekBars weeks={WEEKS} label={LABEL} />);
      expect(screen.getByRole('img', { name: LABEL })).toBeInTheDocument();
      expect(titles().map((slot) => slot.title)).toEqual([
        'Week of Aug 10: 2 of 4 planned',
        'Week of Aug 17: 0 of 4 planned',
        'Week of Aug 24: 5 of 4 planned',
        'Week of Aug 31: 3 of 4 planned',
      ]);
      unmount();
    }
  });

  it('are plates in Knurl: as tall as their sessions, inside what was planned, this week’s lit', () => {
    applyLook({ look: 'knurl' });
    render(<WeekBars weeks={WEEKS} label={LABEL} />);
    const plates = titles().map((slot) => slot.querySelector<HTMLElement>('.plate'));
    expect(plates.map((plate) => plate?.style.height)).toEqual(['40%', undefined, '100%', '60%']);
    expect(plates.map((plate) => plate?.textContent)).toEqual(['2', undefined, '5', '3']);
    expect(plates.map((plate) => plate?.dataset.now)).toEqual([
      undefined,
      undefined,
      undefined,
      'true',
    ]);
    const planned = titles().map(
      (slot) => slot.querySelector<HTMLElement>('.platePlanned')!.style.height,
    );
    expect(planned).toEqual(['80%', '80%', '80%', '80%']);
  });

  it('say none for a week without a session yet, and hang no plate for it', () => {
    applyLook({ look: 'knurl' });
    render(<WeekBars weeks={[week('2026-08-31', 'Aug 31', 0, 0)]} label={LABEL} />);
    expect(document.querySelectorAll('.plate')).toHaveLength(0);
    expect(screen.getByTitle('Week of Aug 31: 0 of 0 planned')).toHaveTextContent('0');
  });
});
