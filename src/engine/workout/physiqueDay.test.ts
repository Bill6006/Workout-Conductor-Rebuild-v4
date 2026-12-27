import { describe, expect, it } from 'vitest';
import type { MuscleId } from '../../catalog/muscles/muscles';
import { emphasisKey, PHYSIQUE_PRESETS } from '../volume/physique';
import { STILL } from '../workoutGenerator/physiqueStill';
import {
  bringsMore,
  labelsToday,
  physiqueChange,
  physiqueDayLine,
  setsGivenToday,
  weekStillReason,
} from './physiqueDay';
import type { GeneratedWorkout, MusclePriority, PhysiqueShift } from './types';

/**
 * What the Physique Goal did to a day, in words (docs/research/physique-clarity.md): what it changed,
 * why it changed nothing, and labels that say no more than it did.
 */

const TAPER = PHYSIQUE_PRESETS['v-taper'];
const LOWER = PHYSIQUE_PRESETS['lower-body'];

/** A dumbbell press picked over the machine's. */
const PRESSES = { 'dumbbell-shoulder-press': -3, 'machine-shoulder-press': 3 };

/** What the goals alone have over a day, by lift: below 0 where the physique gave the lift sets. */
const shiftOf = (shift: Record<string, number>): PhysiqueShift => ({
  lifts: Object.fromEntries(Object.entries(shift).map(([id, sets]) => [id, { sets }])),
});
/** A day of these lifts with so many working sets each, and what the physique changed of it. */
function day(
  lifts: Record<string, number>,
  shift: Record<string, number> = {},
  rest: Partial<GeneratedWorkout> = {},
): GeneratedWorkout {
  const entries = Object.entries(lifts).map(([exerciseId, sets], index) => ({
    id: `e${index}`,
    exerciseId,
    sets: Array.from({ length: sets }, () => ({ kind: 'working' })),
  }));
  const changed = Object.keys(shift).length > 0;
  return {
    blocks: [{ id: 'b', kind: 'straight', entries }],
    musclePriorities: [],
    physiqueOf: emphasisKey(TAPER),
    ...(changed ? { physiqueShift: shiftOf(shift), physiqueToday: shiftOf(shift) } : {}),
    ...rest,
  } as unknown as GeneratedWorkout;
}
const priority = (muscle: MuscleId, weight: number, reason = 'goal priority'): MusclePriority => ({
  muscle,
  weight,
  reason,
  weeklySetsDone: 0,
  weeklyTarget: 10,
  daysSinceTrained: null,
});

describe('what the Physique Goal changed of a day', () => {
  it('names the muscles with more sets of their own and those with fewer', () => {
    // The pushdown gave its place to a raise, and a curl a set to the pulldown.
    const pull = day(
      { 'lateral-raise': 3, 'straight-arm-pulldown': 4, 'dumbbell-curl': 2 },
      {
        'lateral-raise': -3,
        'cable-triceps-pushdown': 3,
        'straight-arm-pulldown': -1,
        'dumbbell-curl': 1,
      },
    );
    expect(physiqueDayLine(pull, TAPER)).toBe(
      '+3 sets for side delts, +1 for lats, −3 for triceps, −1 for biceps.',
    );
    expect([...setsGivenToday(pull, TAPER)]).toEqual([
      ['side-delts', 3],
      ['lats', 1],
    ]);
    expect(
      physiqueDayLine(
        day({ 'lateral-raise': 4 }, { 'lateral-raise': -1, 'cable-triceps-pushdown': 1 }),
        TAPER,
      ),
    ).toBe('+1 set for side delts, −1 for triceps.');
  });

  it('names a lift that stands in for another where its muscles have no more sets of their own', () => {
    // Both press for the front delts and the triceps, and the dumbbells help the upper chest too.
    const picked = day({ 'dumbbell-shoulder-press': 3 }, PRESSES);
    expect(physiqueDayLine(picked, TAPER)).toBe(
      'Dumbbell Shoulder Press in place of Machine Shoulder Press.',
    );
    expect(setsGivenToday(picked, TAPER).size).toBe(0);
  });

  it('reads a day beside the one the goals give it now, not the one the days after read', () => {
    // After a V-taper day this week, a lower body goal's leg day has a set fewer for the quads than had
    // there been no physique; switched to Balanced it has as many.
    const legs = day({ 'back-squat': 4 }, {}, { physiqueShift: shiftOf({ 'back-squat': 1 }) });
    legs.physiqueStill = { why: 'legs' };
    expect(physiqueDayLine(legs, TAPER)).toBe('No change: leg and core sets stay.');
    // Kept before the two were told apart, there is the one reading alone.
    const older = { ...day({ 'lateral-raise': 3 }), physiqueOf: undefined };
    older.physiqueShift = shiftOf({ 'lateral-raise': -3 });
    expect(physiqueDayLine(older, TAPER)).toBe('+3 sets for side delts.');
    // Since, a day told of nothing has nothing to say, whatever the days after it read.
    const since = day(
      { 'lateral-raise': 3 },
      {},
      { physiqueShift: shiftOf({ 'lateral-raise': -3 }) },
    );
    expect(physiqueChange(since, TAPER)).toBeNull();
  });

  it('counts a lift the day has twice for the sets it was given, once', () => {
    const twice = day({ 'lateral-raise': 2 }, { 'lateral-raise': -3 });
    twice.blocks = [...twice.blocks, ...twice.blocks];
    expect(physiqueDayLine(twice, TAPER)).toBe('+3 sets for side delts.');
  });

  it('counts what the day holds now: a lift swapped, cut or left out by the lifter', () => {
    const shift = { 'lateral-raise': -3, 'cable-triceps-pushdown': 3 };
    // Swapped for the cable's raise, the side delts still have the sets.
    const swapped = day({ 'cable-lateral-raise': 3 }, shift);
    swapped.blocks[0]!.entries[0]!.replacedFrom = 'lateral-raise';
    expect(physiqueDayLine(swapped, TAPER)).toBe('+3 sets for side delts, −3 for triceps.');
    // One set left of three, and none at all.
    expect(physiqueDayLine(day({ 'lateral-raise': 1 }, shift), TAPER)).toBe(
      '+1 set for side delts, −3 for triceps.',
    );
    const left = day({ 'barbell-row': 4 }, shift);
    expect(setsGivenToday(left, TAPER).size).toBe(0);
    // The pushdown is still gone for it.
    expect(physiqueDayLine(left, TAPER)).toBe('−3 sets for triceps: you left out what it added.');
    // Put back too, nothing of it is left (`toldSettled`).
    expect(physiqueDayLine(day({ 'barbell-row': 4 }), TAPER)).toBe(
      'No change: you left out what it added.',
    );
  });

  it('says nothing of a lift this copy of the app does not know', () => {
    expect(physiqueChange(day({ mine: 3 }, { mine: -3 }), TAPER)).toBeNull();
    expect(physiqueDayLine(day({ mine: 3 }, { mine: -3 }), TAPER)).toBe('No change.');
  });
});

describe('whether what a day differs in is for the muscles the physique names', () => {
  const brings = (lifts: Record<string, number>, shift: Record<string, number>) =>
    bringsMore(day(lifts), shiftOf(shift), TAPER);

  it('is, where one of them has more sets of its own', () => {
    expect(brings({ 'lateral-raise': 3 }, { 'lateral-raise': -3 })).toBe(true);
    // One of them is enough, another of its own giving for it.
    expect(
      brings(
        { 'lateral-raise': 1, 'dumbbell-curl': 2 },
        { 'lateral-raise': -1, 'dumbbell-curl': 1 },
      ),
    ).toBe(true);
  });

  it('is not, where it is another’s, or fewer for its own', () => {
    // A hammer curl for a curl: as many sets for the biceps, and three for the forearms.
    expect(brings({ 'hammer-curl': 3 }, { 'hammer-curl': -3, 'dumbbell-curl': 3 })).toBe(false);
    expect(brings({ 'barbell-shrug': 4 }, { 'barbell-shrug': -1, 'dumbbell-curl': 1 })).toBe(false);
    expect(brings({}, { 'cable-triceps-pushdown': 1 })).toBe(false);
    expect(bringsMore(day({}), undefined, TAPER)).toBe(false);
    // The same sets in another order.
    expect(brings({ 'lateral-raise': 3 }, {})).toBe(false);
  });

  it('is by a lift in another’s place that works more of them, if only as a helper', () => {
    expect(brings({ 'dumbbell-shoulder-press': 3 }, PRESSES)).toBe(true);
    // The other way round, it works less of them.
    const machine = { 'machine-shoulder-press': -3, 'dumbbell-shoulder-press': 3 };
    expect(brings({ 'machine-shoulder-press': 3 }, machine)).toBe(false);
  });
});

describe('a day the Physique Goal changed nothing of', () => {
  const still = (why: string, muscles?: MuscleId[]) =>
    physiqueDayLine(
      day({}, {}, { physiqueStill: { why, ...(muscles ? { muscles } : {}) } }),
      TAPER,
    );

  it('says why, for every reason there is', () => {
    for (const why of STILL) {
      expect(still(why, ['lats']), why).toMatch(/^No change: .+\.$/);
      // Read back from a copy that kept no muscles, it still reads as a sentence.
      expect(still(why), why).toMatch(/^No change: (?!undefined|\s).+\.$/);
    }
    expect(still('legs')).toBe('No change: leg and core sets stay.');
    expect(still('needed', ['chest'])).toBe('No change: chest still needs these sets this week.');
    expect(still('needed', ['rear-delts', 'upper-back', 'traps', 'forearms'])).toBe(
      'No change: rear delts, upper back, traps and others still need these sets this week.',
    );
    expect(still('resting', ['lats', 'side-delts'])).toBe(
      'No change: lats and side delts are still recovering.',
    );
  });

  it('says so plainly where the reason is not known, or the plan is from before it was kept', () => {
    expect(still('a-newer-reason')).toBe('No change.');
    expect(still('constructor')).toBe('No change.');
    expect(physiqueDayLine(day({}, {}, { physiqueOf: undefined }), TAPER)).toBe('No change.');
  });

  it('says it added no sets where the day differs in what is none of its muscles’', () => {
    const hammer = day(
      { 'hammer-curl': 3 },
      { 'hammer-curl': -3 },
      { physiqueStill: { why: 'full', muscles: ['upper-chest'] } },
    );
    expect(physiqueDayLine(hammer, TAPER)).toBe(
      'No sets added: upper chest has a full session already.',
    );
    expect(physiqueChange(hammer, TAPER)).toBeNull();
    // In another order alone, too.
    const order = { physiqueToday: { lifts: {} }, physiqueStill: { why: 'needed' } };
    expect(physiqueDayLine(day({}, {}, order), TAPER)).toBe(
      'No sets added: other muscles still need these sets this week.',
    );
  });

  it('is told of a plan made for another goal, whose changes are none of this one’s', () => {
    // Switched from the V-taper and undone: the V-taper's raise is still in the day.
    const taper = day({ 'lateral-raise': 3 }, { 'lateral-raise': -3, 'cable-triceps-pushdown': 3 });
    expect(physiqueDayLine(taper, LOWER)).toBe(
      'No change: it was planned before you chose this goal.',
    );
    expect(physiqueChange(taper, LOWER)).toBeNull();
    expect(setsGivenToday(taper, PHYSIQUE_PRESETS['upper-body']).size).toBe(0);
    // One from before the goal was kept with the plan is taken for this one's.
    const older = { ...taper, physiqueOf: undefined };
    expect(physiqueDayLine(older, TAPER)).toBe('+3 sets for side delts, −3 for triceps.');
    // Nor is one of a day planned with no goal at all, put back the same way.
    const none = day({ 'lateral-raise': 3 }, {}, { physiqueOf: '' });
    expect(physiqueDayLine(none, TAPER)).toBe(
      'No change: it was planned before you chose this goal.',
    );
  });

  it('is told of a saved workout, whatever the goal of its own day had changed in it', () => {
    const saved = day(
      { 'lateral-raise': 3 },
      { 'lateral-raise': -3, 'cable-triceps-pushdown': 3 },
      { physiqueStill: { why: 'saved' }, physiqueToday: undefined },
    );
    expect(physiqueDayLine(saved, TAPER)).toBe('No change: a saved workout stays as you saved it.');
    expect(setsGivenToday(saved, TAPER).size).toBe(0);
  });
});

describe('the labels of a day', () => {
  const own = [priority('chest', 1.2), priority('lats', 1), priority('side-delts', 0.8)];
  const asked = [
    priority('lats', 1.5, 'physique priority'),
    priority('side-delts', 1.4, 'physique priority'),
    priority('chest', 1.2),
  ];
  const raise = { 'lateral-raise': -3, 'cable-triceps-pushdown': 3 };

  it('are the goals’ own on a day the physique changed nothing of', () => {
    const quiet = day({}, {}, { ownPriorities: own, musclePriorities: asked });
    expect(labelsToday(quiet, TAPER)).toEqual(own);
  });

  it('name the physique for the muscles it gave sets, and for no other', () => {
    const given = day({ 'lateral-raise': 3 }, raise, {
      ownPriorities: own,
      musclePriorities: asked,
    });
    expect(labelsToday(given, TAPER).map(({ muscle, reason }) => [muscle, reason])).toEqual([
      ['side-delts', 'physique priority'],
      ['chest', 'goal priority'],
      ['lats', 'goal priority'],
    ]);
  });

  it('read the week’s ranking on a plan from before the goals’ own was kept', () => {
    expect(labelsToday(day({}, {}, { musclePriorities: asked }), TAPER)).toBe(asked);
  });
});

describe('why a week ahead holds no change', () => {
  const why = (...reasons: (string | null)[]) =>
    weekStillReason(reasons.map((reason) => (reason ? { why: reason } : undefined)));

  it('is the reason most of its sessions have, a day of legs saying nothing of it', () => {
    expect(why('legs', 'needed', 'legs', 'short')).toBe('your other muscles need their own sets.');
    expect(why('covered', 'needed', 'covered')).toBe('its muscles are on course without one.');
    expect(why('soon', 'needed', 'needed')).toBe('your other muscles need their own sets.');
    // The soonest of two as common.
    expect(why('soon', 'needed')).toBe('its muscles need the recovery.');
  });

  it('is one of its own for every reason a session to come can have', () => {
    // An extra workout, a saved one and one under way are today's alone.
    const today = ['besides', 'outside', 'saved', 'begun'];
    for (const reason of STILL) {
      if (today.includes(reason)) expect(why(reason), reason).toBeNull();
      else expect(why(reason), reason).toMatch(/^[a-z].+\.$/);
    }
    expect(why('legs', 'main')).toBe('leg work and main lifts stay.');
    expect(why('legs', 'time', 'legs')).toBe('your sessions have no time left for more.');
  });

  it('is left out where there is no session, or none with a reason it knows', () => {
    expect(why(null, 'a-newer-reason', 'constructor')).toBeNull();
    expect(why()).toBeNull();
  });
});
