import { describe, expect, it } from 'vitest';
import { bottomOf, type Bottom, type BottomState } from './bottom';

const UPRIGHT: BottomState = {
  tall: true,
  numbers: 'log',
  checking: false,
  panelHere: false,
  panelAnywhere: false,
  past: false,
  apart: false,
  stays: false,
  rest: null,
};
const notesOpen = { panelHere: true, panelAnywhere: true };

/** docs/reports/knurl-look.md: one thing at a time, and nothing the lifter is using under it. */
describe('what stands at the bottom of the screen in a workout', () => {
  /** `place` is said where the rest's line has one in the numbers' dock. */
  it.each<[string, Partial<BottomState>, Omit<Bottom, 'place'> & { place?: true }]>([
    ['the numbers of the set to log', {}, { docked: true, rest: null }],
    [
      'a running rest, large, over a page that scrolls',
      { rest: 'running' },
      { docked: false, rest: 'large' },
    ],
    [
      'the numbers once it is over, with its line in them',
      { rest: 'over' },
      { docked: true, rest: 'in-dock', place: true },
    ],
    [
      '... but the large rest where the page would drop',
      { rest: 'over', stays: true },
      { docked: false, rest: 'large' },
    ],
    [
      '... and there with another exercise looked at',
      { numbers: null, rest: 'over', stays: true },
      { docked: false, rest: 'large' },
    ],
    [
      '... though not over the notes being typed',
      { ...notesOpen, rest: 'over', stays: true },
      { docked: false, rest: 'line' },
    ],
    [
      '... and only its line where the numbers stand higher up',
      { rest: 'over', apart: true },
      { docked: false, rest: 'line', place: true },
    ],
    ['the numbers being corrected', { numbers: 'correct' }, { docked: true, rest: null }],
    [
      '... while a rest runs too, its line in them',
      { numbers: 'correct', rest: 'running' },
      { docked: true, rest: 'in-dock', place: true },
    ],
    ['nothing over the notes being typed', notesOpen, { docked: false, rest: null }],
    [
      '... but the line of a rest',
      { ...notesOpen, rest: 'running' },
      { docked: false, rest: 'line' },
    ],
    ['... running or over', { ...notesOpen, rest: 'over' }, { docked: false, rest: 'line' }],
    [
      "the same line while the pair's other move has its notes open",
      { panelAnywhere: true, rest: 'running' },
      { docked: false, rest: 'line' },
    ],
    [
      '... and the numbers, which are of the move in front',
      { panelAnywhere: true },
      { docked: true, rest: null },
    ],
    [
      'nothing for a reserve check, too tall to dock',
      { checking: true },
      { docked: false, rest: null },
    ],
    [
      '... with its rest over, the line',
      { checking: true, rest: 'over' },
      { docked: false, rest: 'line' },
    ],
    [
      '... being corrected during a rest, the line',
      { checking: true, numbers: 'correct', rest: 'running' },
      { docked: false, rest: 'line' },
    ],
    [
      'nothing while another exercise is looked at',
      { numbers: null },
      { docked: false, rest: null },
    ],
    [
      '... but the rest that runs',
      { numbers: null, rest: 'running' },
      { docked: false, rest: 'large' },
    ],
    [
      '... and its line once it is over',
      { numbers: null, rest: 'over' },
      { docked: false, rest: 'line' },
    ],
    ['nothing once the exercise is scrolled past', { past: true }, { docked: false, rest: null }],
    [
      '... but the line of the rest that runs',
      { past: true, rest: 'running' },
      { docked: false, rest: 'line' },
    ],
    [
      '... or is over, its place in the numbers kept',
      { past: true, rest: 'over' },
      { docked: false, rest: 'line', place: true },
    ],
    [
      '... while a set far above is being corrected',
      { past: true, numbers: 'correct', rest: 'running' },
      { docked: false, rest: 'line', place: true },
    ],
    ['nothing on a phone on its side', { tall: false }, { docked: false, rest: null }],
    [
      '... but the line of a rest there',
      { tall: false, rest: 'running' },
      { docked: false, rest: 'line' },
    ],
    [
      '... and while a number is typed there',
      { tall: false, numbers: 'correct', rest: 'running' },
      { docked: false, rest: 'line' },
    ],
  ])('is %s', (_, state, bottom) => {
    expect(bottomOf({ ...UPRIGHT, ...state })).toEqual({ place: false, ...bottom });
  });
});
