import type { MuscleId } from '../../catalog/muscles/muscles';
import type { AppState } from '../../core/state/appStore';
import { localDayKey } from '../../core/time/localDate';
import { planWeek, type PlannedSession } from '../../engine/planning/weeklyPlan';
import type { DurationChoice, SplitOrder } from '../../engine/workout/types';

/** What is kept with today's plan, for the week as the plan builds it. */
export interface KeptToday {
  /** Its length now (Maintenance 34): the lifter's choice stands over the forecast. */
  length: DurationChoice;
  /** The split's order (Maintenance 38). */
  order: SplitOrder | null;
  /** The sets its week's need asks of today (Maintenance 34). */
  carry: Partial<Record<MuscleId, number>> | null;
}

/** ... of a session made today; the plan's own without one. */
export function keptToday({ session }: Pick<AppState, 'session'>, nowIso: string): KeptToday {
  const today = session && localDayKey(session.createdAt) === localDayKey(nowIso) ? session : null;
  return {
    length: today?.duration ?? 'default',
    order: today?.constraints.splitOrder ?? null,
    carry: today?.constraints.carry ?? null,
  };
}

/** The sessions of the week ahead as Plan lists them, today's among them. */
export function weekListed(
  {
    profile,
    locations,
    readHistory,
    learnedResets,
  }: Pick<AppState, 'profile' | 'locations' | 'readHistory' | 'learnedResets'>,
  { length, order, carry }: KeptToday,
  nowIso: string,
): PlannedSession[] {
  if (!profile) return [];
  const location = locations.find((item) => item.id === profile.currentLocationId);
  return planWeek(profile, location, readHistory, nowIso, learnedResets, length, { order, carry });
}
