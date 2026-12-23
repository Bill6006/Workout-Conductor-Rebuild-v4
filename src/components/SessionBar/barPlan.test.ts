import { describe, expect, it } from 'vitest';
import { requireExercise } from '../../catalog/exercises/catalog';
import { estimateSeconds } from '../../engine/duration/duration';
import { restCategory } from '../../engine/progression/roles';
import type { WorkoutBlock } from '../../engine/workout/types';
import { plan } from '../../test/backOffs';
import { minuteMarks, sessionBar } from './barPlan';

const workout = plan();
const blocks = workout.blocks;

const secondsOf = (block: WorkoutBlock) => {
  const { work, rest, setup } = estimateSeconds([block], requireExercise);
  return work + rest + setup;
};

describe('the session as a loaded bar', () => {
  it('has a plate for each part in its order, a pair as two of one width', () => {
    const { plates } = sessionBar(workout);
    expect(plates.map((plate) => plate.id)).toEqual(blocks.map((block) => block.id));
    expect(plates.map((plate) => plate.number)).toEqual(blocks.map((_, index) => index + 1));
    expect(plates.map((plate) => plate.moves)).toEqual(blocks.map((block) => block.entries.length));
    // The plan under test has both, or the lines above prove little.
    expect(new Set(plates.map((plate) => plate.moves))).toEqual(new Set([1, 2]));
  });

  it('is as wide for each part as the time the plan gives it, and full', () => {
    const { warmup, plates } = sessionBar(workout);
    const all = warmup + plates.reduce((sum, plate) => sum + plate.share, 0);
    expect(all).toBeCloseTo(100);
    const perSecond = (warmup || 0) / (workout.warmup.generalMinutes * 60);
    expect(perSecond).toBeGreaterThan(0);
    for (const [index, plate] of plates.entries()) {
      expect(plate.share).toBeCloseTo(secondsOf(blocks[index]!) * perSecond);
    }
  });

  it('stands the lift that leads tallest, and pairs and light moves lowest', () => {
    const { plates } = sessionBar(workout);
    expect(plates[0]!.height).toBe(1);
    for (const [index, plate] of plates.entries()) {
      const block = blocks[index]!;
      const light =
        block.kind !== 'straight' || restCategory(block.entries[0]!.role) === 'isolation';
      if (index > 0) expect(plate.height).toBe(light ? 0.6 : 0.8);
    }
    expect(plates.some((plate) => plate.height === 0.6)).toBe(true);
  });

  it('is tall for a second main lift too, and low for a light move that leads', () => {
    const [first, second] = blocks as [WorkoutBlock, WorkoutBlock];
    const asRole = (block: WorkoutBlock, role: WorkoutBlock['entries'][number]['role']) => ({
      ...block,
      kind: 'straight' as const,
      entries: [{ ...block.entries[0]!, role }],
    });
    const heights = (...some: WorkoutBlock[]) =>
      sessionBar({ ...workout, blocks: some }).plates.map((plate) => plate.height);
    expect(heights(asRole(first, 'primary-strength'), asRole(second, 'primary-strength'))).toEqual([
      1, 1,
    ]);
    expect(heights(asRole(first, 'isolation'), asRole(second, 'primary-hypertrophy'))).toEqual([
      0.6, 0.8,
    ]);
  });

  it('lights the part that leads before the start, and the part under way after it', () => {
    expect(sessionBar(workout).plates.map((plate) => plate.state)).toEqual(
      blocks.map((_, index) => (index === 0 ? 'now' : 'steel')),
    );
    const underWay = sessionBar(workout, {
      currentId: blocks[1]!.id,
      isDone: (block) => block.id === blocks[0]!.id,
    });
    expect(underWay.plates.map((plate) => plate.state)).toEqual(
      blocks.map((_, index) => (index === 0 ? 'steel' : index === 1 ? 'now' : 'todo')),
    );
    const allDone = sessionBar(workout, { currentId: null, isDone: () => true });
    expect(new Set(allDone.plates.map((plate) => plate.state))).toEqual(new Set(['steel']));
  });

  it('changes nothing in the plan it draws, and draws a session with nothing in it', () => {
    const before = structuredClone(workout);
    sessionBar(workout);
    expect(workout).toEqual(before);
    expect(sessionBar({ blocks: [], warmup: { generalMinutes: 0 } })).toEqual({
      warmup: 0,
      plates: [],
    });
  });
});

describe('the minutes under it', () => {
  it('are every ten, every five on a short day and every twenty on a long one, then the last', () => {
    expect(minuteMarks(61)).toEqual({ step: 10, marks: [0, 10, 20, 30, 40, 50, 61] });
    expect(minuteMarks(59)).toEqual({ step: 10, marks: [0, 10, 20, 30, 40, 59] });
    expect(minuteMarks(30)).toEqual({ step: 5, marks: [0, 5, 10, 15, 20, 30] });
    expect(minuteMarks(15)).toEqual({ step: 5, marks: [0, 5, 10, 15] });
    expect(minuteMarks(120)).toEqual({ step: 20, marks: [0, 20, 40, 60, 80, 120] });
  });

  it('never have two on top of each other', () => {
    for (let total = 5; total <= 180; total += 1) {
      const { marks } = minuteMarks(total);
      const gap = marks.at(-1)! - marks.at(-2)!;
      // The last is written "59 min": it needs about an eighth of the bar to itself.
      expect(gap / total, `${total} minutes`).toBeGreaterThan(0.1);
    }
  });
});
