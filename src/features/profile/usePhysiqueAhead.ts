import { useEffect, useReducer } from 'react';
import { localDayKey } from '../../core/time/localDate';
import type { AppState } from '../../core/state/appStore';
import type { WorkoutSession } from '../../core/state/session';
import { useAppState, useAppStore } from '../../core/state/useAppStore';
import { sessionsAhead, type DayPlanned } from '../../engine/planning/weeksAhead';
import { illnessOf } from '../../engine/readiness/checkIn';
import { physiqueEmphasis, physiqueMuscles } from '../../engine/volume/physique';
import { changeLine, physiqueChange, weekStillReason } from '../../engine/workout/physiqueDay';
import { allEntries, type GeneratedWorkout } from '../../engine/workout/types';
import { keptToday, weekListed } from '../plan/weekListed';
import { START_MS, keptByLog, planKey, whileIdle } from './workedOut';

/** A session of the week ahead the Physique Goal is expected to change, and how. */
export interface PhysiqueSession {
  /** An instant of its day. */
  at: string;
  /** The session, where Plan lists it so too: its order for a week to come is read again that week. */
  title: string | null;
  /** "+3 sets for side delts, −3 for triceps" (`changeLine`). */
  change: string;
}

/** The sessions of the week ahead it is expected to change, or why it is expected to change none. */
export interface PhysiqueAhead {
  /** The soonest first. */
  sessions: readonly PhysiqueSession[];
  /** Why there is none, where there is a reason to give. */
  still: string | null;
}

/** The Physique Goal on the day and in the week ahead. */
export interface PhysiqueWeek {
  /** Today's workout; none on a rest day, or with nothing left to do. */
  today: GeneratedWorkout | null;
  /** The sessions after today's; null until worked out. */
  ahead: PhysiqueAhead | null;
  /** No more is being worked out: with none ahead then, they could not be. */
  done: boolean;
}

const keptFrom = keptByLog<PhysiqueAhead | null>();

/** The day's workout, for what the goal changed of it. */
function workoutToday(session: WorkoutSession | null): GeneratedWorkout | null {
  if (!session || allEntries(session.workout.blocks).length === 0) return null;
  const rests = session.status === 'preview' && illnessOf(session.constraints.readiness) === 'body';
  return rests ? null : session.workout;
}

/** Today's workout by what the sessions after it read of it. */
const keyOfToday = (today: DayPlanned | null): string =>
  today
    ? JSON.stringify([
        today.workout.templateId,
        today.workout.blocks,
        today.workout.duration.estimatedMinutes,
        today.workout.physiqueShift ?? null,
        today.order,
        today.length,
      ])
    : '';

/** The sessions of the week ahead the goal changes, each planned as the app will plan it (`sessionsAhead`). */
function* changesAhead(
  state: AppState & { profile: NonNullable<AppState['profile']> },
  ...[input, today]: [Parameters<typeof sessionsAhead>[0], DayPlanned | null]
): Generator<undefined, PhysiqueAhead, undefined> {
  const ahead = yield* sessionsAhead(input, today);
  yield;
  const emphasis = physiqueEmphasis(state.profile);
  const listed = weekListed(state, keptToday(state, input.now), input.now);
  const sessions = ahead.flatMap(({ at, workout }): PhysiqueSession[] => {
    const change = physiqueChange(workout, emphasis);
    if (!change) return [];
    const day = listed.find(({ date }) => localDayKey(date) === localDayKey(at));
    const title = day?.templateId === workout.templateId ? workout.title : null;
    return [{ at, title, change: changeLine(change) }];
  });
  const still = weekStillReason(ahead.map(({ workout }) => workout.physiqueStill));
  return { sessions, still: sessions.length > 0 ? null : still };
}

/**
 * Where the Physique Goal is expected to change the week ahead (docs/research/physique-clarity.md), for
 * Today, Plan and the setting: the sessions Plan lists, from today's workout as it stands. Nothing is
 * worked out with no physique to build toward, nor while the screen has no use for it.
 */
export function usePhysiqueAhead(reading = true): PhysiqueWeek {
  const store = useAppStore();
  const state = useAppState();
  const { profile, readHistory } = state;
  const [, redraw] = useReducer((count: number) => count + 1, 0);
  const wanted = reading && profile !== null && physiqueMuscles(profile).length > 0;
  const input = wanted ? store.planningFrom(profile) : null;
  const today = wanted ? store.todayPlanned() : null;
  const kept = keptFrom(readHistory);
  const key = input
    ? `${planKey(input)}${keyOfToday(today)}${JSON.stringify(keptToday(state, input.now))}`
    : null;
  useEffect(() => {
    if (!profile || !input || key === null || kept.has(key)) return undefined;
    let stop = () => {};
    const timer = window.setTimeout(() => {
      stop = whileIdle(changesAhead({ ...state, profile }, input, today), (ahead) => {
        kept.set(key, ahead);
        redraw();
      });
    }, START_MS);
    return () => {
      window.clearTimeout(timer);
      stop();
    };
    // `input`, `today` and what Plan lists are what `kept` and `key` say.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kept, key]);
  const day = wanted ? workoutToday(state.session) : null;
  if (key === null) return { today: day, ahead: null, done: true };
  const ahead = kept.get(key);
  return { today: day, ahead: ahead ?? null, done: ahead !== undefined };
}
