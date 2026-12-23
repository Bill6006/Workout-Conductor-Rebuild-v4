import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { applyLook } from '../../core/look/look';
import { RestTimer } from '../RestTimer/RestTimer';
import { Dock } from './Dock';

/** Each stands as tall as it says; `sticky` is what its styles make of it now. */
const TALL: Record<string, number> = { start: 94, logger: 430 };
const own = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;
const room = () => document.documentElement.style.getPropertyValue('--k-docked');

const dock = (what: 'start' | 'logger', sticky: boolean) => (
  <Dock className={what} docked={sticky}>
    <style>{`.${what} { position: ${sticky ? 'sticky' : 'static'}; }`}</style>
    {what}
  </Dock>
);

describe('what Knurl keeps at the bottom of a page', () => {
  beforeEach(() => {
    applyLook({ look: 'knurl' });
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return TALL[this.className] ?? 66;
      },
    });
  });
  afterEach(() => Object.defineProperty(HTMLElement.prototype, 'offsetHeight', own));

  it('has the page leave its height free while it stands there, and none once it is gone', () => {
    const view = render(dock('start', true));
    expect(screen.getByText('start')).toHaveAttribute('data-docked', 'true');
    expect(room()).toBe('94px');
    view.rerender(dock('logger', true));
    expect(room()).toBe('430px');
    view.unmount();
    expect(room()).toBe('0px');
  });

  it('takes no room once its styles let it go with the page', () => {
    const view = render(dock('logger', true));
    view.rerender(dock('logger', false));
    expect(screen.getByText('logger')).toHaveAttribute('data-docked', 'false');
    expect(room()).toBe('0px');
  });

  it('counts a finished rest and the numbers over it, and in Classic leaves the page alone', () => {
    const rest = {
      startedAt: '2026-09-02T12:00:00.000Z',
      endsAt: '2026-09-02T12:01:00.000Z',
      seconds: 60,
      pausedRemaining: null,
    };
    const timer = (
      <RestTimer rest={rest as never} paused={false} onAdjust={() => {}} onSkip={() => {}} />
    );
    const sticky = <style>{'.timer { position: sticky; }'}</style>;
    const view = render(
      <>
        {sticky}
        {dock('logger', true)}
        {timer}
      </>,
    );
    expect(room()).toBe('496px');
    view.unmount();
    document.documentElement.style.removeProperty('--k-docked');
    applyLook({ look: 'classic' });
    render(
      <>
        {sticky}
        {timer}
      </>,
    );
    expect(screen.getByTestId('rest-timer')).not.toHaveAttribute('data-dock');
    expect(room()).toBe('');
  });
});
