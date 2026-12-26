import { getExercise } from '../../catalog/exercises/catalog';
import { localDaysBetween } from '../../core/time/localDate';
import type { UserProfile } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import type { CoachingPolicy } from '../coach/experience';
import { withoutBackOffDays } from '../progression/backOffs';
import {
  RETURN_AFTER_DAYS,
  performanceHistory,
  sameZoneAsLatest,
  type PerformancePoint,
} from '../progression/progression';
import { trained, type Trial } from '../progression/ownSettings';
import { RULES } from '../rules/ruleTable';
import { inLastDays } from '../volume/lastDays';
import { withoutPhysique } from '../volume/physique';
import { computeWeeklyVolume, weeklyTargets } from '../volume/weeklyVolume';
import { isPlanned } from '../workout/planned';

/**
 * Stall detection by exposure, and the coach route that follows.
 *
 * An exposure is one session with completed working sets of a lift. A lift
 * has stalled when the newest N exposures (N from the experience policy) show
 * no better estimated max than the oldest of them, and the sets were done at
 * the prescribed effort. Sets that ended far from failure are a different
 * diagnosis (undershooting), and missed reps are left to the progression
 * engine's deload rules.
 *
 * A stalled lift gets a route of one-tap steps, walked one step at a time:
 * shift the rep range, swap for a variation, take a short deload, add volume;
 * volume first where the log shows the lift's muscles short of their sets.
 * The route lives in the `meta` store, is backed up, and is closed the moment
 * the lift's estimated max moves. Nothing here is applied by itself.
 */

export type StallKind = 'stalled-at-effort' | 'undershooting';

export interface StallDiagnosis {
  exerciseId: string;
  kind: StallKind;
  /** Exposures in the window that showed no better estimated max. */
  exposures: number;
  totalExposures: number;
  baselineE1rm: number;
  latestE1rm: number;
  effortMet: number;
  effortUnknown: number;
  firstDate: string;
  lastDate: string;
  why: string[];
}

export type RouteStep = 'rep-range' | 'variation' | 'deload' | 'volume';

export const ROUTE_STEPS: readonly RouteStep[] = ['rep-range', 'variation', 'deload', 'volume'];

export const ROUTE_STEP_LABEL: Record<RouteStep, string> = {
  'rep-range': 'shift the rep range',
  variation: 'swap for a variation',
  deload: 'short deload',
  volume: 'add a set',
};

/**
 * A step taken, and when; with what the lift's plans carry of it while it is tried (`trialsOf`): the
 * range it shifted the lift to, or the set more. One taken on a copy from before that names neither.
 */
export interface AppliedStep {
  step: number;
  at: string;
  reps?: [number, number];
  sets?: 1;
}

export interface CoachRoute {
  exerciseId: string;
  /** Index into ROUTE_STEPS of the step currently on offer. */
  step: number;
  /**
   * The lift's muscles were well short of their weekly sets as the route opened (`shortOfSets`): the
   * set more comes first, the other steps after it in their order. Absent on any other route, and on
   * one saved before.
   */
  volumeFirst?: true;
  startedAt: string;
  baselineE1rm: number;
  applied: AppliedStep[];
  /** Every step was tried without the max moving. */
  exhausted: boolean;
}

export interface CoachRoutes {
  id: 'coach-routes';
  routes: Record<string, CoachRoute>;
}

const VOLUME_STEP = ROUTE_STEPS.indexOf('volume');

/** A route's steps in the order it takes them, each an index into ROUTE_STEPS. */
export function routeOrder(route: Pick<CoachRoute, 'volumeFirst'>): number[] {
  const all = ROUTE_STEPS.map((_, index) => index);
  return route.volumeFirst ? [VOLUME_STEP, ...all.filter((index) => index !== VOLUME_STEP)] : all;
}

/** Where a step comes in the route's order, from 1: the number its card gives it. */
export function stepNumber(
  route: Pick<CoachRoute, 'volumeFirst' | 'step'>,
  step = route.step,
): number {
  return routeOrder(route).indexOf(step) + 1;
}

/** The step after the one on offer in the route's order, or null after the last. */
export function stepAfter(route: Pick<CoachRoute, 'volumeFirst' | 'step'>): number | null {
  return routeOrder(route)[stepNumber(route)] ?? null;
}

/** A route as it opens: at its first step. */
export function openedRoute(
  exerciseId: string,
  baselineE1rm: number,
  startedAt: string,
  volumeFirst: boolean,
): CoachRoute {
  const start = volumeFirst ? { volumeFirst: true as const } : {};
  return {
    exerciseId,
    step: routeOrder(start)[0] as number,
    ...start,
    startedAt,
    baselineE1rm,
    applied: [],
    exhausted: false,
  };
}

/** The weeks a stalled lift's work is read over, and the fewest of them that say anything. */
const SHORT_WEEKS = 4;
const SHORT_LEAST_WEEKS = 3;

/**
 * Whether a stalled lift is well short of work (docs/research/adaptive-learning.md, Stalled lifts):
 * in the middle one of its last weeks its prime movers had, on average, no more than
 * `routeShortShare` of the sets a week the goals ask for them. A set more does most where there are
 * fewest, for strength as for size (41343037), so it comes before a new rep range, a variation or a
 * deload. The middle week, not the mean: one week cut short by a trip says nothing of the others.
 */
export function shortOfSets(
  exerciseId: string,
  profile: UserProfile,
  history: readonly WorkoutRecord[],
  now: string,
): boolean {
  const muscles = getExercise(exerciseId)?.primaryMuscles ?? [];
  const weeks = Array.from({ length: SHORT_WEEKS }, (_, back) => back)
    .filter((back) => inLastDays(history, now, 7, back).length > 0)
    .map((back) => computeWeeklyVolume(history, now, back));
  if (muscles.length === 0 || weeks.length < SHORT_LEAST_WEEKS) return false;
  const targets = weeklyTargets(withoutPhysique(profile));
  const shares = weeks
    .map(
      (week) =>
        muscles.reduce(
          (sum, muscle) =>
            sum + (week[muscle].direct + week[muscle].indirect) / Math.max(1, targets[muscle]),
          0,
        ) / muscles.length,
    )
    .sort((a, b) => a - b);
  const middle = shares.length / 2;
  const median =
    ((shares[Math.ceil(middle) - 1] as number) + (shares[Math.floor(middle)] as number)) / 2;
  return median <= RULES.routeShortShare.value;
}

export const COACH_ROUTES_ID = 'coach-routes';

export function emptyRoutes(): CoachRoutes {
  return { id: COACH_ROUTES_ID, routes: {} };
}

function effortTarget(point: PerformancePoint): number | null {
  const targets = point.sets
    .map((set) => set.targetRir)
    .filter((value): value is number => value !== null);
  if (targets.length === 0) return null;
  return targets.reduce((a, b) => a + b, 0) / targets.length;
}

/** At or beyond the prescribed effort: the sets ended within half a rep of the target RIR. */
function effortMet(point: PerformancePoint): boolean | null {
  const target = effortTarget(point);
  if (target === null || point.avgRir === null) return null;
  return point.avgRir <= target + 0.5;
}

function undershot(point: PerformancePoint): boolean {
  const target = effortTarget(point);
  return target !== null && point.avgRir !== null && point.avgRir >= target + 1.5;
}

const tenths = (value: number) => Math.round(value * 10) / 10;

/**
 * What was logged, where the rules read a point's reserve through item 43's checks (the re-check):
 * the read reserve is never quoted as if logged.
 */
function loggedNote(point: PerformancePoint): string {
  const logged = point.loggedAvgRir;
  return logged !== undefined && logged !== null && tenths(logged) !== tenths(point.avgRir ?? 0)
    ? ` (${tenths(logged)} as logged, read through your reserve checks)`
    : '';
}

function shortDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** Enough sessions to hold a full stall window of one rep range out of a three-range rotation. */
const ZONED_EXPOSURES = 12;

export function exactExposures(
  history: readonly WorkoutRecord[],
  exerciseId: string,
  limit = 8,
): PerformancePoint[] {
  const exercise = getExercise(exerciseId);
  if (!exercise) return [];
  // A session the weights at a place pushed says little about a stall at the load asked, and
  // the stall's remedies move a load the place cannot make: it is left out (Maintenance 23). So
  // is a straight day at the back-offs' load: a stall reads the top sets alone (the fifth review of
  // round N).
  return performanceHistory(withoutBackOffDays(exerciseId, history), exercise, limit)
    .map((point) => point.asked ?? point)
    .filter((point) => !point.viaFamily && point.e1rm !== null && !point.light);
}

function diagnose(
  exerciseId: string,
  points: PerformancePoint[],
  policy: CoachingPolicy,
  units: string,
): StallDiagnosis | null {
  const window = points.slice(0, policy.stallExposures);
  if (window.length < policy.stallExposures) return null;
  const oldest = window[window.length - 1] as PerformancePoint;
  const baseline = oldest.e1rm as number;
  const newer = window.slice(0, -1);
  const improved = newer.some((point) => (point.e1rm as number) > baseline * 1.01);
  if (improved) return null;
  const missed = window.filter((point) => point.under).length;
  if (missed >= 2) return null;
  // Every set at the top of the range last time is progression's job (add load), not a stall.
  if ((window[0] as PerformancePoint).topAll) return null;
  const met = window.filter((point) => effortMet(point) === true).length;
  const unknown = window.filter((point) => effortMet(point) === null).length;
  const under = window.filter(undershot).length;
  const latest = window[0] as PerformancePoint;
  const name = getExercise(exerciseId)?.name ?? exerciseId;
  const span = `${shortDate(oldest.date)} to ${shortDate(latest.date)}`;
  const maxLine = `Best estimated max ${baseline} ${units} then, ${latest.e1rm} ${units} now (${span}).`;
  if (under * 2 >= window.length) {
    return {
      exerciseId,
      kind: 'undershooting',
      exposures: window.length,
      totalExposures: points.length,
      baselineE1rm: baseline,
      latestE1rm: latest.e1rm as number,
      effortMet: met,
      effortUnknown: unknown,
      firstDate: oldest.date,
      lastDate: latest.date,
      why: [
        maxLine,
        `Sets ended ${tenths(latest.avgRir ?? 0)} reps in reserve on average${loggedNote(latest)}, well short of the prescribed effort, in ${under} of ${window.length} exposures.`,
      ],
    };
  }
  return {
    exerciseId,
    kind: 'stalled-at-effort',
    exposures: window.length,
    totalExposures: points.length,
    baselineE1rm: baseline,
    latestE1rm: latest.e1rm as number,
    effortMet: met,
    effortUnknown: unknown,
    firstDate: oldest.date,
    lastDate: latest.date,
    why: [
      maxLine,
      unknown === window.length
        ? `${name}: effort was not logged, so the stall is read from the loads and reps alone.`
        : `Prescribed effort was reached in ${met} of ${window.length - unknown} logged exposures.`,
    ],
  };
}

/** Every lift with enough exposures and no progress, newest evidence first. */
export function detectStalls(
  history: readonly WorkoutRecord[],
  profile: UserProfile,
  policy: CoachingPolicy,
): StallDiagnosis[] {
  const ids = new Set(
    history.flatMap((record) =>
      record.entries
        .filter((entry) => entry.sets.some((set) => set.kind === 'working' && set.completed))
        .map((entry) => entry.exerciseId),
    ),
  );
  const stalls: StallDiagnosis[] = [];
  for (const exerciseId of ids) {
    // A stall is read within one rep range: a lift that rotates its ranges is judged on the
    // sessions run at the newest one, so a light day neither fakes a stall nor hides one.
    const points = sameZoneAsLatest(exactExposures(history, exerciseId, ZONED_EXPOSURES));
    const stall = diagnose(exerciseId, points, policy, profile.units);
    if (stall) stalls.push(stall);
  }
  return stalls.sort(
    (a, b) => b.exposures - a.exposures || a.exerciseId.localeCompare(b.exerciseId),
  );
}

export interface RouteEvent {
  exerciseId: string;
  kind: 'started' | 'advanced' | 'resolved' | 'exhausted' | 'lapsed';
  step: number;
  detail: string;
}

/** A step as a tap took it: the lift, the step, and when. */
export interface RouteStepTaken {
  exerciseId: string;
  step: number;
  at: string;
  /** The step the route was at: the tap may pass over some the day could not give. */
  from?: number;
}

/** A step a tap took, read from the routes before it and after; undefined where it took none. */
export function routeStepTaken(
  before: CoachRoutes,
  after: CoachRoutes,
  exerciseId: string,
  step: number,
): RouteStepTaken | undefined {
  const route = after.routes[exerciseId];
  const at = route?.applied.find((one) => one.step === step)?.at;
  if (!route || at === undefined) return undefined;
  const from = before.routes[exerciseId]?.step ?? routeOrder(route)[0] ?? step;
  return { exerciseId, step, at, from };
}

/**
 * The routes with a step taken back, as its Undo does: the coach may offer it again, and any before it
 * that the tap passed over, for a day that can give it.
 */
export function withoutRouteStep(routes: CoachRoutes, taken: RouteStepTaken): CoachRoutes {
  const route = routes.routes[taken.exerciseId];
  const applied = route?.applied.filter((one) => one.step !== taken.step || one.at !== taken.at);
  if (!route || !applied || applied.length === route.applied.length) return routes;
  const back = { ...route, step: taken.from ?? route.step, applied };
  return { ...routes, routes: { ...routes.routes, [taken.exerciseId]: back } };
}

/** Marks the step on offer as applied now; starts the route first if the stall had none yet. */
export function applyRouteStep(
  routes: CoachRoutes,
  exerciseId: string,
  step: number,
  baselineE1rm: number,
  now: string,
  /** The order a route opened by the tap takes, and the range a new rep range shifts the lift to. */
  taken: { volumeFirst?: boolean; reps?: [number, number] } = {},
): CoachRoutes {
  const existing =
    routes.routes[exerciseId] ??
    openedRoute(exerciseId, baselineE1rm, now, taken.volumeFirst === true);
  if (existing.applied.some((entry) => entry.step === step)) return routes;
  return {
    ...routes,
    routes: {
      ...routes.routes,
      [exerciseId]: {
        ...existing,
        step,
        applied: [
          ...existing.applied,
          {
            step,
            at: now,
            ...(step === VOLUME_STEP ? { sets: 1 as const } : {}),
            ...(taken.reps ? { reps: taken.reps } : {}),
          },
        ],
      },
    },
  };
}

const isRange = (reps: unknown): reps is [number, number] =>
  Array.isArray(reps) &&
  reps.length === 2 &&
  reps.every((count) => Number.isInteger(count) && count >= 1 && count <= 100) &&
  reps[0] <= reps[1];

/** Whether a step is one the lift's own plans carry while it is tried. */
const isCarried = (applied: AppliedStep): boolean => applied.sets === 1 || isRange(applied.reps);

/** How a step the plans carry has gone since it was taken. */
interface StepRun {
  /** The lift's sessions that had it (`LoggedExercise.tried`), and all of them. */
  had: number;
  sessions: number;
  /** The lift went three weeks without a session: it comes back lighter, as if the step were not taken. */
  broken: boolean;
}

/** The lift's sessions after a moment, the oldest first, and whether each had the step tried on it. */
function sessionsAfter(
  exerciseId: string,
  moment: string,
  history: readonly WorkoutRecord[],
): { at: string; had: boolean }[] {
  return history
    .flatMap((record) => {
      const at = record.completedAt ?? record.startedAt;
      const on = record.entries.filter(
        (logged) => logged.exerciseId === exerciseId && trained(logged),
      );
      if (isPlanned(record) || at <= moment || on.length === 0) return [];
      return [{ at, had: on.some((logged) => logged.tried === true) }];
    })
    .sort((a, b) => a.at.localeCompare(b.at));
}

function stepRun(
  exerciseId: string,
  applied: AppliedStep,
  history: readonly WorkoutRecord[],
  now: string,
): StepRun {
  const since = sessionsAfter(exerciseId, applied.at, history);
  const times = [applied.at, ...since.map(({ at }) => at), now];
  return {
    had: since.filter(({ had }) => had).length,
    sessions: since.length,
    broken: times
      .slice(1)
      .some((at, index) => localDaysBetween(times[index] as string, at) >= RETURN_AFTER_DAYS),
  };
}

/** The sessions without a step that say the days have no room for it. */
const mostWithout = ({ exposuresPerRouteStep: tries }: Tries) => tries * RULES.routeTries.value;

/** Whether a step has had the sessions that judge it, or as many without it as say the days have no room. */
const stepIsOver = (run: StepRun, policy: Tries): boolean =>
  run.had >= policy.exposuresPerRouteStep || run.sessions >= mostWithout(policy);

type Tries = Pick<CoachingPolicy, 'exposuresPerRouteStep'>;

/**
 * The lift's sessions since its last step was taken, or since the route opened, once they are as many as
 * say the days have no room for the step on offer (`mostWithout`): it waits no longer. Until then null.
 */
export function waitedOut(
  route: Pick<CoachRoute, 'exerciseId' | 'startedAt' | 'applied'>,
  history: readonly WorkoutRecord[],
  policy: Tries,
): number | null {
  const from = [route.startedAt, ...route.applied.map(({ at }) => at)].sort().at(-1) as string;
  const sessions = sessionsAfter(route.exerciseId, from, history).length;
  return sessions >= mostWithout(policy) ? sessions : null;
}

/**
 * After a workout: start routes for new stalls, close routes whose lift moved,
 * and advance a route once its applied step has had its exposures: for one the lift's plans carry,
 * the sessions that had it, and a reading of the lift's max since.
 */
export function reconcileRoutes(
  routes: CoachRoutes,
  stalls: readonly StallDiagnosis[],
  history: readonly WorkoutRecord[],
  policy: CoachingPolicy,
  now: string,
  /** Whether a lift's muscles are short of their weekly sets (`shortOfSets`): its route opens there. */
  short: (exerciseId: string) => boolean = () => false,
): { routes: CoachRoutes; events: RouteEvent[] } {
  const next: Record<string, CoachRoute> = { ...routes.routes };
  const events: RouteEvent[] = [];
  for (const stall of stalls) {
    if (stall.kind !== 'stalled-at-effort' || next[stall.exerciseId]) continue;
    const opened = openedRoute(stall.exerciseId, stall.latestE1rm, now, short(stall.exerciseId));
    next[stall.exerciseId] = opened;
    events.push({
      exerciseId: stall.exerciseId,
      kind: 'started',
      step: opened.step,
      detail: `Stalled for ${stall.exposures} exposures; route opened.`,
    });
  }
  for (const route of Object.values(next)) {
    const points = exactExposures(history, route.exerciseId);
    const latest = points[0]?.e1rm ?? null;
    if (latest !== null && latest > route.baselineE1rm * 1.01) {
      delete next[route.exerciseId];
      events.push({
        exerciseId: route.exerciseId,
        kind: 'resolved',
        step: route.step,
        detail: `Estimated max moved from ${route.baselineE1rm} to ${latest}; route closed.`,
      });
      continue;
    }
    const applied = route.applied.find((entry) => entry.step === route.step);
    if (!applied || route.exhausted) continue;
    const since = points.filter((point) => point.date > applied.at).length;
    if (isCarried(applied)) {
      const run = stepRun(route.exerciseId, applied, history, now);
      if (run.broken) {
        const others = route.applied.filter((entry) => entry !== applied);
        next[route.exerciseId] = { ...route, applied: others };
        events.push({
          exerciseId: route.exerciseId,
          kind: 'lapsed',
          step: route.step,
          detail: 'Three weeks without the lift ended the step before it was judged.',
        });
        continue;
      }
      if (!stepIsOver(run, policy) || since === 0) continue;
    } else if (since < policy.exposuresPerRouteStep) continue;
    const after = stepAfter(route);
    if (after === null) {
      next[route.exerciseId] = { ...route, exhausted: true };
      events.push({
        exerciseId: route.exerciseId,
        kind: 'exhausted',
        step: route.step,
        detail: 'Every route step was tried without the max moving.',
      });
    } else {
      next[route.exerciseId] = { ...route, step: after };
      events.push({
        exerciseId: route.exerciseId,
        kind: 'advanced',
        step: after,
        detail: `${ROUTE_STEP_LABEL[ROUTE_STEPS[route.step] as RouteStep]} did not move the max after ${since} exposures.`,
      });
    }
  }
  return { routes: { id: COACH_ROUTES_ID, routes: next }, events };
}

/**
 * The steps being tried (docs/research/adaptive-learning.md, Stalled lifts): a new rep range or a set
 * more, taken and not yet judged, for as many sessions of the lift as judge it. Until it was carried,
 * a step was in the one workout it was tapped in, and the next one, without it, judged it too. Three
 * weeks without the lift end it.
 */
export function trialsOf(
  routes: CoachRoutes,
  history: readonly WorkoutRecord[],
  policy: Tries,
  now: string,
): Map<string, Trial> {
  const trials = new Map<string, Trial>();
  for (const route of Object.values(routes.routes)) {
    // Read as saved, by any copy of the app: one that does not read is none, and never the log's end.
    const taken = Array.isArray(route?.applied) ? route.applied : [];
    const applied = taken.find((entry) => entry?.step === route.step);
    if (!applied || typeof applied.at !== 'string' || route.exhausted) continue;
    if (!isCarried(applied)) continue;
    const run = stepRun(route.exerciseId, applied, history, now);
    if (run.broken || stepIsOver(run, policy)) continue;
    trials.set(route.exerciseId, {
      left: policy.exposuresPerRouteStep - run.had,
      ...(applied.sets === 1 ? { sets: 1 as const } : { reps: applied.reps }),
    });
  }
  return trials;
}

/** Whether the route went past a step without taking it: the place could not give it (Maintenance 24). */
export function wentPast(
  route: Pick<CoachRoute, 'step' | 'applied' | 'volumeFirst'>,
  step: number,
): boolean {
  return (
    stepNumber(route, step) < stepNumber(route) &&
    !route.applied.some((entry) => entry.step === step)
  );
}

/** "1 shift the rep range (done) → 2 swap for a variation (now) → 3 short deload → 4 add a set" */
export function describeRoute(
  route: Pick<CoachRoute, 'step' | 'applied' | 'exhausted' | 'volumeFirst'>,
): string {
  return routeOrder(route)
    .map((step, index) => {
      const label = `${index + 1} ${ROUTE_STEP_LABEL[ROUTE_STEPS[step] as RouteStep]}`;
      const applied = route.applied.some((entry) => entry.step === step);
      if (step === route.step) {
        if (route.exhausted) return `${label} (${applied ? 'tried' : 'passed over'})`;
        return `${label} (${applied ? 'applied' : 'now'})`;
      }
      if (applied) return `${label} (done)`;
      return wentPast(route, step) ? `${label} (passed over)` : label;
    })
    .join(' → ');
}
