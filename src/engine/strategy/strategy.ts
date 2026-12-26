import { getExercise, requireExercise } from '../../catalog/exercises/catalog';
import { muscleName, type MuscleId, MUSCLE_IDS } from '../../catalog/muscles/muscles';
import type { UserProfile } from '../../core/validation/profile';
import type { WorkoutRecord } from '../../core/validation/workoutRecord';
import { weightStep } from '../plateMath/plateMath';
import {
  RETURN_AFTER_DAYS,
  judgedSet,
  performanceHistory,
  type PerformancePoint,
} from '../progression/progression';
import {
  BACK_OFF,
  backOffDropFor,
  backOffMiss,
  pastBackOffDays,
  withoutBackOffDays,
  structureRuns,
} from '../progression/backOffs';
import { amountText, holdById } from '../workout/setText';
import { MAX_BACK_OFF_DROP } from '../workout/types';
import type { LastingSwap } from '../planning/lastingSwaps';
import { leftOutOften } from '../planning/turnedAway';
import type { FatigueSignal } from '../recovery/fatigue';
import { inLastDays } from '../volume/lastDays';
import { physiqueMuscles } from '../volume/physique';
import { computeWeeklyVolume, goalWeights, weeklyTargets } from '../volume/weeklyVolume';

/**
 * Multi-session strategy: plateau diagnosis across recent qualifying sessions,
 * computed on demand from the records (no stored analysis snapshots). Every
 * insight needs at least two sessions of evidence and stays a recommendation
 * the user applies; nothing here changes a workout by itself.
 */

export type PlateauKind = 'load' | 'rep' | 'fatigue' | 'recovery' | 'fit' | 'coverage';

export type StrategyRecommendation =
  | 'hold'
  | 'add-reps'
  | 'add-weight'
  | 'increase-rest'
  | 'micro-deload'
  | 'adjust-volume'
  | 'open-alternatives';

export interface StrategyInsight {
  kind: PlateauKind;
  recommendation: StrategyRecommendation;
  headline: string;
  why: string[];
  exerciseId?: string;
  muscle?: MuscleId;
  sessions: number;
  confidence: 'low' | 'medium' | 'high';
  severity: number;
}

export interface StrategyInput {
  history: readonly WorkoutRecord[];
  profile: UserProfile;
  now: string;
  /** An instant of the day the workout on the screen is of (`workoutDay`); absent, now's. */
  day?: string;
  fatigue: FatigueSignal;
  /** The kept swaps in force: a lift one stands in for needs no other looked for. */
  swaps?: readonly LastingSwap[];
}

const DAY_MS = 86_400_000;

/** Records with at least one completed working set, newest first. */
export function qualifyingSessions(history: readonly WorkoutRecord[]): WorkoutRecord[] {
  return history
    .filter((record) =>
      record.entries.some((entry) =>
        entry.sets.some((set) => set.kind === 'working' && set.completed),
      ),
    )
    .sort((a, b) => (b.completedAt ?? b.startedAt).localeCompare(a.completedAt ?? a.startedAt));
}

function sameLoad(a: PerformancePoint, b: PerformancePoint, step: number): boolean {
  if (a.bestWeight === null || b.bestWeight === null) return a.bestWeight === b.bestWeight;
  return Math.abs(a.bestWeight - b.bestWeight) < step / 2;
}

function firstToLastDrop(point: PerformancePoint): number {
  const first = point.sets[0];
  const last = point.sets[point.sets.length - 1];
  return first && last ? first.reps - last.reps : 0;
}

/**
 * The sessions a note may compare (Maintenance 23): newest first, back to the last break of three
 * weeks or more, and stopping at a session the weights at a place pushed (lighter, more reps),
 * which says nothing about the load or the rest.
 */
function sinceLastBreak(points: readonly PerformancePoint[]): PerformancePoint[] {
  const run: PerformancePoint[] = [];
  for (const point of points) {
    if (point.light) break;
    const newer = run[run.length - 1];
    if (newer && Date.parse(newer.date) - Date.parse(point.date) >= RETURN_AFTER_DAYS * DAY_MS) {
      break;
    }
    run.push(point);
  }
  return run;
}

function exerciseInsights(
  input: StrategyInput,
  sessions: readonly WorkoutRecord[],
): StrategyInsight[] {
  const insights: StrategyInsight[] = [];
  const ids = new Set(
    sessions.flatMap((record) =>
      record.entries
        .filter((entry) => entry.sets.some((set) => set.kind === 'working' && set.completed))
        .map((entry) => entry.exerciseId),
    ),
  );
  for (const exerciseId of ids) {
    const exercise = getExercise(exerciseId);
    // Load, fade and flat-rep insights read reps; a hold's seconds have their own progression.
    if (!exercise || exercise.measure === 'seconds') continue;
    // The top sets alone, past the lift's straight days at the back-offs' load (the fifth review
    // of round N).
    const points = sinceLastBreak(
      performanceHistory(withoutBackOffDays(exerciseId, sessions), exercise, 4).filter(
        (point) => !point.viaFamily,
      ),
    );
    if (points.length < 3) continue;
    const [a, b, c] = points as [PerformancePoint, PerformancePoint, PerformancePoint];
    const step = weightStep(exercise, input.profile.units);
    const units = input.profile.units;
    const stuck = sameLoad(a, b, step) && sameLoad(b, c, step);
    const load = a.bestWeight === null ? 'bodyweight' : `${a.bestWeight} ${units}`;

    // At bodyweight there is no weight to add or take off: the lift's own target says what to
    // do instead, and the coach offers it on the day the lift is in the workout (Maintenance 21).
    const noWeight = a.bestWeight === null;
    if (stuck && [a, b, c].filter((point) => point.topAll).length >= 2) {
      // Rated too hard, the plan has the load lifted once more first.
      if (noWeight || a.rated === 'too-hard') continue;
      insights.push({
        kind: 'load',
        recommendation: 'add-weight',
        headline: `${exercise.name} is ready for more load`,
        why: [
          `Three sessions at ${load} while hitting the top of the range.`,
          `Next step: add ${step} ${units} and work back up the range.`,
        ],
        exerciseId,
        sessions: 3,
        confidence: 'high',
        severity: 2,
      });
      continue;
    }
    if (stuck && [a, b].every((point) => point.under)) {
      if (noWeight) continue;
      insights.push({
        kind: 'load',
        recommendation: 'micro-deload',
        headline: `${exercise.name} is stalling at ${load}`,
        why: [
          'Below the rep floor two sessions in a row at the same load.',
          'A 10% micro-deload rebuilds the reps before adding load again.',
        ],
        exerciseId,
        sessions: 2,
        confidence: 'medium',
        severity: 3,
      });
      continue;
    }
    const drops = [a, b, c].filter((point) => firstToLastDrop(point) >= 2).length;
    if (drops >= 2) {
      insights.push({
        kind: 'rep',
        recommendation: 'increase-rest',
        headline: `${exercise.name} fades late in the sets`,
        why: [
          `Reps dropped by 2 or more from the first to the last set in ${drops} of the last 3 sessions.`,
          'More rest between sets keeps the later sets in range.',
        ],
        exerciseId,
        sessions: drops,
        confidence: 'medium',
        severity: 2,
      });
      continue;
    }
    if (stuck && !a.topAll && a.bestReps <= c.bestReps && a.floorAll && c.floorAll) {
      insights.push({
        kind: 'rep',
        recommendation: 'add-reps',
        headline: `${exercise.name} reps have flattened`,
        why: [
          `Best set ${c.bestReps} reps three sessions ago, ${a.bestReps} now, at ${load}.`,
          'Hold the load and push each set one rep higher before adding weight.',
        ],
        exerciseId,
        sessions: 3,
        confidence: 'medium',
        severity: 1,
      });
    }
  }
  return insights;
}

function fitInsights(input: StrategyInput, sessions: readonly WorkoutRecord[]): StrategyInsight[] {
  const appearances = new Map<string, { total: number; swappedOrSkipped: number }>();
  for (const record of sessions.slice(0, 8)) {
    // Each exercise counts once a workout: an exercise stopped and the one that took over its
    // sets are one swap, not an appearance and a swap (Maintenance 22).
    const seen = new Map<string, boolean>();
    for (const entry of record.entries) {
      const ids = [entry.exerciseId, ...(entry.replacedFrom ? [entry.replacedFrom] : [])];
      for (const id of ids) {
        const swappedOrSkipped =
          (entry.replacedFrom !== undefined && id === entry.replacedFrom) ||
          record.skippedExerciseIds.includes(id);
        seen.set(id, (seen.get(id) ?? false) || swappedOrSkipped);
      }
    }
    for (const [id, swappedOrSkipped] of seen) {
      const stat = appearances.get(id) ?? { total: 0, swappedOrSkipped: 0 };
      stat.total += 1;
      if (swappedOrSkipped) stat.swappedOrSkipped += 1;
      appearances.set(id, stat);
    }
  }
  const insights: StrategyInsight[] = [];
  for (const [exerciseId, stat] of appearances) {
    if (stat.total < 3 || stat.swappedOrSkipped < 2) continue;
    const exercise = getExercise(exerciseId);
    if (!exercise || input.swaps?.some((swap) => swap.from === exerciseId)) continue;
    const given = leftOutOften(exerciseId, input.history, input.now) !== null;
    insights.push({
      kind: 'fit',
      recommendation: 'open-alternatives',
      headline: `${exercise.name} keeps getting swapped or skipped`,
      why: [
        `${stat.swappedOrSkipped} of its last ${stat.total} appearances were replaced or skipped.`,
        given
          ? 'The plan looks for another lift in its place for now. Mark it disliked in the Library to leave it out for good.'
          : 'Pick an alternative you will actually do, or mark it disliked in the Library.',
      ],
      exerciseId,
      sessions: stat.swappedOrSkipped,
      confidence: stat.total >= 4 ? 'high' : 'medium',
      severity: 2,
    });
  }
  return insights;
}

function coverageInsights(
  input: StrategyInput,
  sessions: readonly WorkoutRecord[],
): StrategyInsight[] {
  const day = input.day ?? input.now;
  const recent = inLastDays(sessions, day, 14);
  if (recent.length < 3) return [];
  const thisWeek = computeWeeklyVolume(input.history, day);
  const lastWeek = computeWeeklyVolume(input.history, day, 1);
  const weights = goalWeights(input.profile);
  const targets = weeklyTargets(input.profile);
  // A muscle the Physique Goal names is a priority muscle, a small one too.
  const named = new Set(physiqueMuscles(input.profile));
  const insights: StrategyInsight[] = [];
  for (const muscle of MUSCLE_IDS) {
    if (weights[muscle] < 1.05 && !named.has(muscle)) continue;
    const target = targets[muscle];
    if (target <= 0) continue;
    const done = thisWeek[muscle].direct + thisWeek[muscle].indirect;
    const before = lastWeek[muscle].direct + lastWeek[muscle].indirect;
    if (done < target * 0.5 && before < target * 0.5) {
      insights.push({
        kind: 'coverage',
        recommendation: 'adjust-volume',
        headline: `${muscleName(muscle)} is under its weekly target`,
        why: [
          `${Math.round(done)} of ${target} sets this week and ${Math.round(before)} of ${target} last week.`,
          'One more set on its exercises, or a session that leads with it, closes the gap.',
        ],
        muscle,
        sessions: recent.length,
        confidence: 'medium',
        severity: 1,
      });
    }
  }
  return insights;
}

function recoveryInsights(
  input: StrategyInput,
  sessions: readonly WorkoutRecord[],
): StrategyInsight[] {
  const insights: StrategyInsight[] = [];
  const { fatigue } = input;
  const anchors = sessions.slice(0, 4).map((record) => {
    const best = record.entries
      .filter((entry) => !holdById(entry.exerciseId))
      .flatMap((entry) =>
        entry.sets
          .filter((set) => set.kind === 'working' && set.completed && set.weight !== null)
          .map((set) => ({
            id: entry.exerciseId,
            e1rm: (set.weight ?? 0) * (1 + Math.min(set.reps, 12) / 30),
          })),
      )
      .sort((a, b) => b.e1rm - a.e1rm)[0];
    return best ?? null;
  });
  const [n1, n2, o1, o2] = anchors;
  const declining =
    n1 && n2 && o1 && o2 && (n1.e1rm + n2.e1rm) / 2 < ((o1.e1rm + o2.e1rm) / 2) * 0.95;
  if (fatigue.level === 'high' && declining) {
    insights.push({
      kind: 'fatigue',
      recommendation: 'micro-deload',
      headline: 'Fatigue is high and performance is slipping',
      why: [
        ...fatigue.evidence.slice(0, 2),
        'Top-set estimates fell 5% or more over the last two sessions.',
      ],
      sessions: 4,
      confidence: 'medium',
      severity: 3,
    });
  } else if (fatigue.level === 'high') {
    insights.push({
      kind: 'fatigue',
      recommendation: 'hold',
      headline: 'Fatigue is high',
      why: [...fatigue.evidence.slice(0, 3), 'Hold loads today and let the reps confirm recovery.'],
      sessions: Math.max(2, fatigue.sessionsLast7Days),
      confidence: 'medium',
      severity: 2,
    });
  }
  // Days in a row are no sign in themselves since Maintenance 33 (`recovery.ts`): sessions rated
  // too hard are.
  if (fatigue.hardRatings >= 2) {
    insights.push({
      kind: 'recovery',
      recommendation: 'hold',
      headline: 'Recovery is behind',
      why: [
        `${fatigue.hardRatings} recent sessions rated too hard.`,
        'A rest day, or a shorter session at held loads, beats a flat one.',
      ],
      sessions: Math.max(2, fatigue.hardRatings),
      confidence: 'medium',
      severity: 2,
    });
  }
  return insights;
}

export function analyzeStrategy(input: StrategyInput): StrategyInsight[] {
  const sessions = qualifyingSessions(input.history).slice(0, 12);
  if (sessions.length < 2) return [];
  return [
    ...exerciseInsights(input, sessions),
    ...fitInsights(input, sessions),
    ...coverageInsights(input, sessions),
    ...recoveryInsights(input, sessions),
  ].sort((a, b) => b.severity - a.severity || a.headline.localeCompare(b.headline));
}

/**
 * Whether a set beats an estimated max. A set the weights at a place pushed counts every rep, as
 * the rules read it, and so does the session it is compared with (Maintenance 23).
 */
function beaten(
  set: { weight: number | null; reps: number; asked?: { weight: number } },
  max: number | null,
): boolean {
  if (max === null || set.weight === null) return false;
  const light = set.asked !== undefined && set.weight > 0 && set.weight < set.asked.weight;
  const estimate = set.weight * (1 + (light ? set.reps : Math.min(set.reps, 12)) / 30);
  return estimate > max * 1.02;
}

/** Plain-language feedback on a just-saved session, exercise by exercise, then overall. */
export function sessionFeedback(
  record: WorkoutRecord,
  history: readonly WorkoutRecord[],
  profile: UserProfile,
): string[] {
  const units = profile.units;
  const before = history.filter((candidate) => candidate.id !== record.id);
  const lines: string[] = [];
  let progressed = 0;
  let onTarget = 0;
  let short = 0;
  for (const entry of record.entries) {
    const sets = entry.sets.filter((set) => set.kind === 'working' && set.completed);
    if (sets.length === 0) continue;
    const exercise = requireExercise(entry.exerciseId);
    // On top set plus back-offs, the top set is graded, as the rules read it; back-offs short never
    // hold its load (Maintenance 32, item 11). It is graded against the session its target read,
    // past the lift's straight days at the back-offs' load (the fifth review of round N).
    const top = sets.find((set) => set.tier === 'top');
    const previous = performanceHistory(
      top ? pastBackOffDays(entry.exerciseId, before, structureRuns(profile)) : before,
      exercise,
      1,
    ).find((point) => !point.viaFamily);
    const best =
      top ??
      ([...sets].sort(
        (a, b) => (b.weight ?? 0) * b.reps - (a.weight ?? 0) * a.reps || b.reps - a.reps,
      )[0] as (typeof sets)[number]);
    // Graded as the rules read each set: a pushed set answers to what it showed (Maintenance 23).
    const floorMet = (set: (typeof sets)[number]) => {
      const judged = judgedSet(set);
      return !judged.targetReps || judged.reps >= judged.targetReps[0];
    };
    const floor = top ? floorMet(top) : sets.every(floorMet);
    const backOffs = sets.filter((set) => set.tier === 'back-off');
    const backOffsPlanned = Math.max(0, (entry.plannedSets ?? sets.length) - 1);
    // The drop widens only after back-offs a rep or more harder than asked on average, two
    // sessions running (the third review of round N), and the line says when it has (the fourth).
    // It reads only back-offs lifted at the drop's load, as the drop's correction does (the tenth
    // review: back-offs at the follow's step were promised a wider drop that never came).
    const miss = top === undefined ? null : backOffMiss(entry.sets, entry.backOffAt);
    const drop = entry.backOffDrop;
    const next =
      drop === undefined ? undefined : backOffDropFor(entry.exerciseId, [...before, record]);
    const widens =
      drop !== undefined && next !== undefined && next > drop
        ? `, two sessions running: their drop widens to ${Math.round(next * 100)}%`
        : drop !== undefined && drop >= MAX_BACK_OFF_DROP
          ? ''
          : ', and a second session like it widens their drop';
    const backOffNote =
      top === undefined
        ? ''
        : miss !== null && miss <= -BACK_OFF.MISS_REPS
          ? `; the back-offs ran a rep or more harder than asked${widens}`
          : !backOffs.every(floorMet)
            ? '; a back-off fell under its reps'
            : backOffs.length < backOffsPlanned
              ? `; ${backOffs.length} of ${backOffsPlanned} back-offs`
              : '';
    const planned = entry.plannedSets ?? sets.length;
    const hold = exercise.measure === 'seconds';
    const bestLine =
      hold && best.weight === null
        ? amountText(best.reps, true)
        : `${best.weight === null ? 'bodyweight' : `${best.weight} ${units}`} × ${amountText(best.reps, hold)}`;
    // A hold progresses by holding longer at the same load or more.
    const heldLonger =
      hold &&
      previous !== undefined &&
      best.reps > previous.bestReps &&
      (best.weight ?? 0) >= (previous.bestWeight ?? 0);
    if (heldLonger && previous) {
      progressed += 1;
      const before =
        previous.bestWeight === null
          ? amountText(previous.bestReps, true)
          : `${previous.bestWeight} × ${amountText(previous.bestReps, true)}`;
      lines.push(`${exercise.name}: progressed, ${before} became ${bestLine}.`);
    } else if (!hold && previous && beaten(best, previous.asked?.e1rm ?? previous.e1rm)) {
      progressed += 1;
      lines.push(
        `${exercise.name}: progressed, ${previous.bestWeight ?? 'bodyweight'} × ${previous.bestReps} became ${bestLine}${backOffNote}.`,
      );
    } else if ((!top && sets.length < planned) || !floor) {
      short += 1;
      lines.push(
        hold
          ? `${exercise.name}: short, ${sets.length} of ${planned} sets${floor ? '' : ' under the target seconds'}.`
          : `${exercise.name}: short, ${sets.length} of ${planned} sets${floor ? '' : ' with reps under the floor'}. Hold the load next time.`,
      );
    } else {
      onTarget += 1;
      lines.push(`${exercise.name}: on target at ${bestLine}${backOffNote}.`);
    }
  }
  if (lines.length === 0) return ['Nothing logged this session, so there is nothing to grade.'];
  const summary = `${progressed} progressed, ${onTarget} on target, ${short} short.`;
  const rating = record.rating;
  // Pain is said once, in the summary's Next time line, so the feedback keeps to the effort.
  const tone =
    rating?.effort === 'too-hard'
      ? 'Rated too hard: a weight due to go up is lifted once more first, unless it just was.'
      : rating?.effort === 'too-easy'
        ? 'Rated too easy: a lift that had the reps to spare goes up in weight.'
        : '';
  return [summary, ...lines.slice(0, 6), ...(tone ? [tone] : [])];
}
