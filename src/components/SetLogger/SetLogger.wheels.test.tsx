import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyLook } from '../../core/look/look';
import { SetLogger, type SetLoggerValues } from './SetLogger';

const target = {
  kind: 'working' as const,
  reps: [4, 6] as [number, number],
  rir: 2,
  weight: 185,
  label: 'Set 2 of 4',
};

function shown(initial: SetLoggerValues, available?: readonly number[]) {
  const onCommit = vi.fn();
  render(
    <SetLogger
      units="lb"
      target={{ ...target, weight: initial.weight }}
      initial={initial}
      mode="log"
      weightStep={5}
      available={available}
      onCommit={onCommit}
    />,
  );
  return onCommit;
}

type Field = 'weight' | 'reps' | 'rir';
const wheel = (field: Field) => document.querySelector<HTMLElement>(`[data-field="${field}"]`)!;
/** The numbers over and under the one in the window. */
const either = (field: Field) =>
  [...wheel(field).querySelectorAll('.neighbour')].map((number) => number.textContent);

/** docs/reports/knurl-look.md: the numbers over and under are where the two arrows go. */
describe("Knurl's wheels", () => {
  beforeEach(() => applyLook({ look: 'knurl' }));

  it('show the number each arrow brings, and bring it', async () => {
    shown({ weight: 185, reps: 6, rir: 2 });
    expect(either('weight')).toEqual(['190', '180']);
    expect(either('reps')).toEqual(['7', '5']);
    expect(either('rir')).toEqual(['3', '1']);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Increase weight by 5 lb' }));
    expect(screen.getByTestId('logger-weight')).toHaveTextContent('190');
    expect(either('weight')).toEqual(['195', '185']);
    await user.click(screen.getByRole('button', { name: 'Decrease reps' }));
    expect(screen.getByTestId('logger-reps')).toHaveTextContent('5');
    expect(either('reps')).toEqual(['6', '4']);
  });

  it('go by the weights the place has, and show nothing past the last one either way', async () => {
    shown({ weight: 30, reps: 8, rir: 0 }, [20, 25, 30, 40]);
    expect(either('weight')).toEqual(['40', '25']);
    // Nothing is left under none in reserve.
    expect(either('rir')).toEqual(['1', '']);
    const user = userEvent.setup();
    const [up, , down] = wheel('weight').querySelectorAll('button');
    await user.click(up!);
    expect(either('weight')).toEqual(['', '30']);
    for (let turn = 0; turn < 3; turn += 1) await user.click(down!);
    expect(screen.getByTestId('logger-weight')).toHaveTextContent('20');
    expect(either('weight')).toEqual(['25', '']);
  });

  it('are out of the way of a number being typed, and of a screen reader', async () => {
    shown({ weight: 185, reps: 6, rir: 2 });
    for (const number of wheel('weight').querySelectorAll('.neighbour')) {
      expect(number).toHaveAttribute('aria-hidden', 'true');
    }
    await userEvent.setup().click(screen.getByTestId('logger-weight'));
    expect(screen.getByRole('spinbutton', { name: 'Weight' })).toBeInTheDocument();
    expect(wheel('weight').querySelectorAll('.neighbour')).toHaveLength(0);
    expect(either('reps')).toEqual(['7', '5']);
  });

  it('are drawn small enough for a long weight', () => {
    shown({ weight: 1002.5, reps: 6, rir: 2 });
    const wide = (field: Field) =>
      Number(
        screen
          .getByTestId(`logger-${field}`)
          .querySelector<HTMLElement>('.number')!
          .style.getPropertyValue('--digits'),
      );
    expect(wide('weight')).toBe(5.5);
    expect(wide('reps')).toBe(1);
  });

  it('log what the window shows, as Classic does, which has no wheel', async () => {
    const onCommit = shown({ weight: 185, reps: 6, rir: 2 });
    act(() => applyLook({ look: 'classic' }));
    expect(either('weight')).toEqual([]);
    expect(screen.getByTestId('set-logger').querySelector('.drum, .shade')).toBeNull();
    expect(screen.getByTestId('logger-weight')).toHaveTextContent('185');
    act(() => applyLook({ look: 'knurl' }));
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Increase weight by 5 lb' }));
    await user.click(screen.getByTestId('log-set'));
    expect(onCommit).toHaveBeenCalledExactlyOnceWith({ weight: 190, reps: 6, rir: 2 });
  });
});
