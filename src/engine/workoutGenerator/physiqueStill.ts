import type { MuscleId } from '../../catalog/muscles/muscles';
import { MUSCLE_IDS } from '../../catalog/muscles/muscles';
import { restCategory } from '../progression/roles';
import { allEntries, isStopped, type PhysiqueStill, type PlaceGiven } from '../workout/types';
import { REFUSALS, mayGive, own, owedWith, type PlaceContext, type Refusal } from './physiquePlace';
import { setsIn, shareOf, spares } from './physiqueSpare';

/**
 * Why the Physique Goal added nothing to a day's plan (docs/research/physique-clarity.md). On about
 * half the days it adds nothing, which is right: it takes only what is spare. Said nowhere, a lifter
 * who chose another physique saw the same workout under other labels, and read it as broken. So the plan
 * keeps the reason, found by the checks that made it (`givePlaces`) and never made up afterwards:
 *
 * - `besides`: a catch-up or a second workout, built from what the week lacks for the goals alone;
 * - `outside`: the full session, taken on such a day: the week's need is not read for it;
 * - `saved`: a workout the lifter saved and loaded, which stands as they saved it;
 * - `easy`: a day held back (made easier, a deload, an illness, high fatigue), which takes no set more;
 * - `covered`: the week asks nothing more of today for the muscles it names;
 * - `resting`: those still owed sets are inside their recovery windows;
 * - `main`: the day holds main lifts alone, which it never touches;
 * - `legs`: the day's isolation lifts are for the legs and the core, which give nothing;
 * - `needed`: they are for muscles that need their own sets this week;
 * - `theirs`: they are for the muscles the physique names already, or the day of legs works them all;
 * - `same`: the goals alone give its muscles as much today, after the days before as they were trained;
 * - `yours`: the ones with sets to spare are the lifter's own;
 * - `begun`: the workout keeps the lifts it began with, and a goal chosen since had no part in it;
 * - `few`: what is owed is too little for a lift that comes in;
 * - `full`: the muscle has a full session's sets, or its lifts have the most they take;
 * - `lift`, `time`, `short`, `soon`: a change was built, and that stopped it (`Refusal`).
 */
export const STILL = [
  'besides',
  'outside',
  'saved',
  'easy',
  'covered',
  'resting',
  'main',
  'legs',
  'needed',
  'theirs',
  'same',
  'yours',
  'begun',
  'few',
  ...REFUSALS,
] as const;
export type StillWhy = (typeof STILL)[number];

const still = (why: StillWhy, muscles: readonly MuscleId[] = []): PhysiqueStill =>
  muscles.length > 0 ? { why, muscles: [...muscles] } : { why };

/** A reason that is of the whole day: off the plan, a saved one, held back, or owed nothing at all. */
export const stillPlain = (
  why: 'besides' | 'outside' | 'saved' | 'easy' | 'covered' | 'same' | 'begun' | 'short',
): PhysiqueStill => still(why);

/**
 * The reason for a day left as the goals alone plan it, from the plan and what its checks refused. The
 * first that holds: what the week asks of the day, then whether a lift can give, then what stopped each
 * change that was built, the one that came nearest.
 */
export function whyStill(
  context: PlaceContext,
  refused: readonly { why: Refusal; place: PlaceGiven }[],
): PhysiqueStill {
  if (context.closed) return still('easy');
  const { carry, emphasis, exerciseOf, held, plan } = context;
  const today = setsIn(plan.blocks, exerciseOf);
  const named = MUSCLE_IDS.filter((muscle) => (emphasis[muscle] ?? 0) > 0).sort(
    (a, b) => (emphasis[b] ?? 0) - (emphasis[a] ?? 0),
  );
  const asked = named.filter((muscle) => (carry[muscle] ?? 0) - today(muscle) >= 1);
  if (asked.length === 0) return still('covered');
  const open = asked.filter((muscle) => owedWith(context, muscle, today(muscle)) >= 1);
  if (open.length === 0) return still('resting', asked.filter(held));
  const trains = (muscle: MuscleId) =>
    allEntries(plan.blocks).some(
      (entry) => !isStopped(entry) && exerciseOf(entry.exerciseId).primaryMuscles.includes(muscle),
    );

  // The isolation lifts of the day, and the muscles that keep each of them where it is.
  const keeps = spares(context);
  const lifts = allEntries(plan.blocks)
    .filter(
      (entry) =>
        !isStopped(entry) &&
        restCategory(entry.role) === 'isolation' &&
        !exerciseOf(entry.exerciseId).compound,
    )
    .map((entry) => {
      const exercise = exerciseOf(entry.exerciseId);
      const muscles = [...exercise.primaryMuscles, ...exercise.secondaryMuscles];
      return {
        entry,
        needs: muscles.filter(
          (muscle) => !keeps(muscle, today(muscle) - own(entry) * shareOf(exercise, muscle)),
        ),
      };
    });
  if (lifts.length === 0) return still('main');
  const spare = lifts.filter(({ needs }) => needs.length === 0);
  if (spare.length === 0) {
    // One that works a leg or the core gives nothing whatever else it works: the muscles named are
    // those that would have their week otherwise.
    const needing = lifts
      .filter(({ needs }) => !needs.some(context.keeps))
      .flatMap(({ needs }) => needs);
    if (needing.length === 0) return still(open.every(trains) ? 'theirs' : 'legs');
    const others = [...new Set(needing)].filter((muscle) => !named.includes(muscle));
    return others.length > 0 ? still('needed', others) : still('theirs');
  }
  if (!spare.some(({ entry }) => mayGive(context, entry))) return still('yours');
  if (context.begun) return still('begun');
  const nearest = [...REFUSALS]
    .reverse()
    .flatMap((why) => refused.find((one) => one.why === why) ?? [])[0];
  if (nearest) return still(nearest.why, nearest.why === 'short' ? [] : [nearest.place.for]);
  // Nothing to build: the day's own lifts for them take no more, or no lift comes in for so little, and
  // then one that rests and is owed sets too is what keeps the day as it is.
  const full = open.filter(trains);
  if (full.length > 0) return still('full', full);
  const rests = asked.filter(held);
  return rests.length > 0 ? still('resting', rests) : still('few', open);
}
