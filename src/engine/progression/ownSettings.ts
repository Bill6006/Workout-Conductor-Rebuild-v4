import { localDaysBetween, localWeekKey } from '../../core/time/localDate';
import type { LoggedExercise, WorkoutRecord } from '../../core/validation/workoutRecord';
import { RULES } from '../rules/ruleTable';
import { isPlanned } from '../workout/planned';
import type { GivenSets } from '../workout/types';

/**
 * What the lifter keeps changing about a lift by hand (docs/research/adaptive-learning.md, Your own
 * changes). A workout saves, beside each lift, what its lifter's own changes ask of it against the
 * plan's rule (`ownMark`); a change made once is that day's, and one made again and again is the
 * lifter's own setting, which the plan then starts from (`prescribeFor`).
 *
 * In force: the lift's newest session and at least two of the three before it ask the same way, the
 * first of them a fortnight or more before the newest. So a busy week is no habit, and one session
 * without it, or put back by hand, ends it at once. A plan that starts from a setting left as it is
 * saves it again. Nothing here says what works best for anyone: it is what the lifter chooses.
 */

/** What one saved workout says of a lift (`LoggedExercise.own`). */
export type OwnMark = NonNullable<LoggedExercise['own']>;

type Range = [number, number];

/** The lifter's own settings for a lift, as far as any are in force. */
export interface OwnSettings {
  /** Working sets more or fewer than the rule's; 0, no more than the rule's. */
  sets?: number;
  /** The range the lifter trains it in, in place of the rule's as it was when they chose it. */
  reps?: { to: Range; of: Range };
  /** Seconds more or less on its rest timer. */
  rest?: number;
  /** A coach's step being tried on the lift (`withTrials`): a set more, or another range. */
  trial?: Trial;
}

/** A stalled lift's step as the plan carries it while it is tried (`strategy/plateau.ts`). */
export interface Trial {
  sets?: 1;
  reps?: Range;
  /** The sessions of the lift it is still tried for. */
  left: number;
}

interface Session {
  at: string;
  own: OwnMark;
  trial?: Trial;
}

const NONE: OwnSettings = {};
const settingsOf = new WeakMap<readonly WorkoutRecord[], Map<string, OwnSettings>>();

export const sameRange = (a: readonly number[], b: readonly number[]) =>
  a[0] === b[0] && a[1] === b[1];

/** The lifter's own settings for a lift, read from the log. */
export function ownSettings(exerciseId: string, history: readonly WorkoutRecord[]): OwnSettings {
  let known = settingsOf.get(history);
  if (!known) {
    known = readSettings(history);
    settingsOf.set(history, known);
  }
  return known.get(exerciseId) ?? NONE;
}

/**
 * Whether a lift's sets are the lifter's own number: it gives none away; and where they keep to the
 * rule's or under (`fewest`), the week's need adds none to it either.
 */
export function atOwnCount(
  exerciseId: string,
  history: readonly WorkoutRecord[],
  fewest = false,
): boolean {
  const { sets } = ownSettings(exerciseId, history);
  return sets !== undefined && (!fewest || sets <= 0);
}

/**
 * The sets asked for on a lift over the rule's: those its lifter keeps adding, and the one of a coach's
 * step being tried. No part of its rule: they go where the day has room for them, once every muscle
 * has what the week owes it (`workoutGenerator/setGiven.ts`).
 */
export function setsAsked(
  exerciseId: string,
  history: readonly WorkoutRecord[],
): { own: number; coach: number } {
  const { sets = 0, trial } = ownSettings(exerciseId, history);
  return { own: Math.max(0, sets), coach: trial?.sets ?? 0 };
}

const setsInWords = (count: number) => (count === 1 ? 'a set' : `${count} sets`);
const KEEP_ADDING = 'You keep adding ';
const STEP_TRIED = 'The coach’s step being tried here: ';
const SET_MORE = 'one set more.';

/** What a lift says of the sets it was given for its lifter or for a coach's step (`givenOn`). */
export function askedLines({ own, coach }: { own: number; coach: number }): string[] {
  const them = own === 1 ? 'it' : 'them';
  return [
    ...(own > 0
      ? [
          `${KEEP_ADDING}${setsInWords(own)} here, so its plan has ${them}. Take ${them} off once and that ends.`,
        ]
      : []),
    ...(coach > 0 ? [`${STEP_TRIED}${SET_MORE}`] : []),
  ];
}

/** Whether a reason under a lift is one of those (`askedLines`). */
export const isAskedLine = (line: string): boolean =>
  line.startsWith(KEEP_ADDING) || line === `${STEP_TRIED}${SET_MORE}`;

/**
 * What a lift's plan has for the lifter's own changes, in a line each, with what ends it: for the
 * reasons under its target. `reps` is the range it is planned at now, and `restBy` the seconds its
 * timer starts at over the plan's or under it, as far as the timer goes (`ownRest`). The sets more a
 * lift was given say so where the plan has them (`askedLines`).
 */
export function ownLines(
  exerciseId: string,
  history: readonly WorkoutRecord[],
  reps: readonly number[],
  restBy: number,
): string[] {
  const own = ownSettings(exerciseId, history);
  const sets = Math.abs(own.sets ?? 0);
  const them = sets === 1 ? 'it' : 'them';
  const range = (at: readonly number[]) => `${at[0]}–${at[1]}`;
  return [
    ...(own.sets === undefined || own.sets > 0
      ? []
      : own.sets < 0
        ? [
            `You keep taking ${setsInWords(sets)} off here, so its plan does. Put ${them} back once and that ends.`,
          ]
        : ['You keep taking off the sets added here for the week, so its plan adds none.']),
    ...(own.reps && !own.trial?.reps && sameRange(own.reps.to, reps)
      ? [
          `You keep setting ${range(own.reps.to)} here, so its plan does. Change it once and that ends.`,
        ]
      : []),
    ...(restBy !== 0
      ? [
          `Its rest timer starts up to ${Math.abs(restBy)} s ${restBy > 0 ? 'longer' : 'shorter'} between its sets, as you keep setting it. In a pair, or short on time, it starts as planned.`,
        ]
      : []),
    ...(own.trial?.reps ? [`${STEP_TRIED}${range(own.trial.reps)}.`] : []),
  ];
}

/** Every lift with a setting in force, by its id. */
export function allOwnSettings(
  history: readonly WorkoutRecord[],
): ReadonlyMap<string, OwnSettings> {
  ownSettings('', history);
  return settingsOf.get(history) as Map<string, OwnSettings>;
}

const saidBy = (logged: LoggedExercise) =>
  logged.own !== undefined || triedOn(logged) !== undefined;

function readSettings(history: readonly WorkoutRecord[]): Map<string, OwnSettings> {
  const marked = new Set<string>();
  // The plans read ahead say nothing of what the lifter does: only that a step tried runs on.
  const saved = history.filter((record) => !isPlanned(record));
  for (const record of saved) {
    for (const logged of record.entries) if (saidBy(logged)) marked.add(logged.exerciseId);
  }
  const settings = new Map<string, OwnSettings>();
  if (marked.size === 0) return settings;
  // The last weeks with training in them. By the newest date, one workout dated months ahead by a
  // wrong clock silenced every setting.
  const [since = ''] = [...new Set(saved.map((record) => localWeekKey(record.startedAt)))]
    .sort()
    .slice(-RULES.ownForgetWeeks.value);
  const sessions = new Map<string, Session[]>();
  for (const record of saved) {
    const at = record.startedAt;
    if (localWeekKey(at) < since) continue;
    const lifts = new Map<string, Session>();
    for (const logged of record.entries) {
      if (!marked.has(logged.exerciseId) || !trained(logged)) continue;
      const trial = triedOn(logged);
      // A lift met twice in a workout (stopped and picked up again) is one session of it.
      const before = lifts.get(logged.exerciseId);
      lifts.set(logged.exerciseId, {
        at,
        own: { ...before?.own, ...logged.own },
        ...((trial ?? before?.trial) ? { trial: trial ?? before?.trial } : {}),
      });
    }
    for (const [id, session] of lifts) sessions.set(id, [...(sessions.get(id) ?? []), session]);
  }
  const planned = (id: string) =>
    history.filter(
      (record) =>
        isPlanned(record) &&
        record.entries.some((logged) => logged.exerciseId === id && trained(logged)),
    ).length;
  for (const [id, seen] of sessions) {
    const own = inForce(seen.sort((a, b) => b.at.localeCompare(a.at)));
    if (own.trial && planned(id) >= own.trial.left) delete own.trial;
    if (Object.keys(own).length > 0) settings.set(id, own);
  }
  return settings;
}

/** Whether a lift had a working set done in the workout. */
export const trained = (logged: LoggedExercise) =>
  logged.sets.some((set) => set.kind === 'working' && set.completed);

/** A lift's settings from its sessions, the newest first. */
function inForce(sessions: readonly Session[]): OwnSettings {
  const ways = <T>(read: (own: OwnMark) => T | undefined, same: (a: T, b: T) => boolean): T[] => {
    const [first, ...rest] = sessions;
    const now = first ? read(first.own) : undefined;
    if (!first || now === undefined) return [];
    const alike = (session: Session) => {
      const value = read(session.own);
      return value !== undefined && same(value, now);
    };
    const before = rest.slice(0, RULES.ownOf.value - 1).filter(alike);
    const long = rest.some(
      (session) => alike(session) && localDaysBetween(session.at, first.at) >= RULES.ownDays.value,
    );
    if (before.length + 1 < RULES.ownLeast.value || !long) return [];
    return [now, ...before.map((session) => read(session.own) as T)];
  };
  const sameWay = (a: number, b: number) => Math.sign(a) === Math.sign(b);
  const least = (values: readonly number[]) =>
    values.reduce((low, value) => (Math.abs(value) < Math.abs(low) ? value : low));
  const sets = ways((own) => own.sets, sameWay);
  const rest = ways((own) => own.rest, sameWay);
  const reps = ways(
    (own) => (own.reps && own.of ? { to: own.reps, of: own.of } : undefined),
    (a, b) => sameRange(a.to, b.to) && sameRange(a.of, b.of),
  );
  const most = RULES.ownSetsMost.value;
  return {
    ...(sets.length > 0 ? { sets: Math.min(most, Math.max(-most, least(sets))) } : {}),
    ...(reps.length > 0 ? { reps: reps[0] as { to: Range; of: Range } } : {}),
    ...(rest.length > 0 && least(rest) !== 0 ? { rest: least(rest) } : {}),
    ...(sessions[0]?.trial ? { trial: sessions[0].trial } : {}),
  };
}

/**
 * What a session of a lift saves where its lifter changed nothing: the settings its plan started
 * from, so each stays in force.
 */
export function ownKept(
  exerciseId: string,
  history: readonly WorkoutRecord[],
): OwnMark | undefined {
  const { sets, reps, rest } = ownSettings(exerciseId, history);
  if (sets === undefined && reps === undefined && rest === undefined) return undefined;
  return {
    ...(sets !== undefined ? { sets } : {}),
    ...(reps ? { reps: reps.to, of: reps.of } : {}),
    ...(rest !== undefined ? { rest } : {}),
  };
}

/** A lift's session as it ended, against what its plan showed before the lifter changed it. */
export interface OwnChanges {
  /**
   * The working sets shown before the first change by hand and those it ended with, and what of those
   * shown the lift had been given over its own, by what they were for (`givenOn`).
   */
  sets?: { from: number; to: number; given: GivenSets };
  /** The range shown before the first change by hand, and the one it ended with. */
  reps?: { from: Range; to: Range };
  /** Seconds put on (or taken off) each rest between its sets by hand, none where none was. */
  rests: readonly number[];
  /** Seconds its timer started at over the plan's: a setting's, as far as the timer goes. */
  restFrom: number;
}

/**
 * The sets a lift's lifter asks for over the rule's, or under it, from the count they changed; undefined
 * for no setting, what a set put back or taken off once ends. Read from what the plan showed, not from
 * what it was asked: on a day with no room for all of a setting, one set off had left the next plan as
 * it was.
 *
 * A set put back that the time fit had cut is the plan's own and asks for nothing. One taken off is first
 * of those they keep adding, as the line under the lift says, then a coach's step's, which says nothing of
 * them, then the week's, which asks for no more than the rule, or their setting under it, and then the
 * rule's own. Those the plan had over the rule by none of these are the day's as the week's are: a place
 * given for the Physique Goal puts them there unmarked (`setsPlacedOn`), and one taken off had read as one
 * fewer than the rule.
 */
function setsAskedFor(
  rule: number,
  kept: number | undefined,
  { from, to, given }: NonNullable<OwnChanges['sets']>,
): number | undefined {
  const under = Math.min(0, kept ?? 0);
  // What the plan had as the lift's own, against what the rule and their setting ask.
  const over = from - given.own - given.coach - given.week - (rule + under);
  if (to > from) {
    const more = to - from - Math.max(0, -over);
    if (more <= 0) return kept;
    return Math.max(kept ?? 0, under + given.own + more) || undefined;
  }
  const off = from - to - given.own;
  if (off <= 0) return -off || undefined;
  if (off <= given.coach) return given.own > 0 ? undefined : kept;
  const days = given.coach + given.week + Math.max(0, over);
  return under - Math.max(0, off - days);
}

/**
 * What a session of a lift says of its lifter's own settings: `rule` is the plan's own sets and range
 * for it, before any setting of theirs.
 */
export function ownMark(
  exerciseId: string,
  history: readonly WorkoutRecord[],
  rule: { sets: number; reps: Range },
  changes: OwnChanges,
): OwnMark | undefined {
  const kept = ownKept(exerciseId, history);
  const mark: OwnMark = { ...kept };
  if (changes.sets && changes.sets.from !== changes.sets.to) {
    const sets = setsAskedFor(rule.sets, kept?.sets, changes.sets);
    if (sets === undefined) delete mark.sets;
    else mark.sets = sets;
  }
  if (changes.reps && !sameRange(changes.reps.from, changes.reps.to)) {
    delete mark.reps;
    delete mark.of;
    if (!sameRange(changes.reps.to, rule.reps)) {
      mark.reps = [changes.reps.to[0], changes.reps.to[1]];
      mark.of = [rule.reps[0], rule.reps[1]];
    }
  }
  // From where the timer started: at its shortest, set back to the plan's rest it ends the setting.
  const rest = usualRest(changes.rests);
  if (rest !== 0) {
    const now = changes.restFrom + rest;
    if (now === 0) delete mark.rest;
    else mark.rest = now;
  }
  return Object.keys(mark).length > 0 ? mark : undefined;
}

/** The seconds most of a lift's rests were changed by: the middle one, the nearer to none of two. */
function usualRest(rests: readonly number[]): number {
  if (rests.length === 0) return 0;
  const sorted = [...rests].sort((a, b) => a - b);
  const low = sorted[Math.ceil(sorted.length / 2) - 1] as number;
  const high = sorted[Math.floor(sorted.length / 2)] as number;
  if (Math.sign(low) !== Math.sign(high)) return 0;
  return Math.abs(low) < Math.abs(high) ? low : high;
}

/** The step tried on a lift, where the log as read carries one: never saved (`withTrials`). */
function triedOn(logged: LoggedExercise): Trial | undefined {
  return (logged as { trial?: Trial }).trial;
}

/**
 * The log as the rules read it, each lift with a coach's step being tried carrying it on its newest
 * session (`trialsOf`, strategy/plateau.ts): its next plan has the step in it. The records given are
 * left as they are, and nothing of a trial is saved.
 */
export function withTrials(
  history: readonly WorkoutRecord[],
  trials: ReadonlyMap<string, Trial>,
): readonly WorkoutRecord[] {
  if (trials.size === 0) return history;
  const left = new Map(trials);
  const newest = [...history]
    .map((record, index) => ({ record, index }))
    .sort((a, b) => Date.parse(b.record.startedAt) - Date.parse(a.record.startedAt));
  const read = [...history];
  for (const { record, index } of newest) {
    if (left.size === 0) break;
    const on = record.entries.filter((logged) => left.has(logged.exerciseId) && trained(logged));
    if (on.length === 0) continue;
    read[index] = {
      ...record,
      entries: record.entries.map((logged) =>
        on.includes(logged) ? { ...logged, trial: left.get(logged.exerciseId) } : logged,
      ),
    };
    for (const logged of on) left.delete(logged.exerciseId);
  }
  return read;
}

/**
 * The log with the lifter's own changes saved up to a reset taken out of it, the lifts they turned
 * away among them: each lift is the plan's own again, and learning starts from the changes after. A
 * lift wanted back since (`LearnedResets.wantedBack`) was turned away by none before it. The records
 * given are left as they are.
 */
export function withoutOwnBefore(
  history: readonly WorkoutRecord[],
  reset: string | null,
  wantedBack: Readonly<Record<string, string>> = {},
): readonly WorkoutRecord[] {
  const until = reset === null ? -Infinity : Date.parse(reset);
  let changed = false;
  const read = history.map((record) => {
    const at = Date.parse(record.completedAt ?? record.startedAt);
    const stands = (record.turnedAway ?? []).filter(
      ({ exerciseId }) => at > until && at > Date.parse(wantedBack[exerciseId] ?? '1970-01-01'),
    );
    const own = at <= until && record.entries.some((logged) => logged.own !== undefined);
    if (!own && stands.length === (record.turnedAway ?? []).length) return record;
    changed = true;
    return {
      ...record,
      turnedAway: stands.length > 0 ? stands : undefined,
      entries: own
        ? record.entries.map((logged) => {
            if (logged.own === undefined) return logged;
            const plain = { ...logged };
            delete plain.own;
            return plain;
          })
        : record.entries,
    };
  });
  return changed ? read : history;
}
