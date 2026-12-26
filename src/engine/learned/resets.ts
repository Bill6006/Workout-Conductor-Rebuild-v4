/**
 * When the lifter reset each thing the app learned (Maintenance 27, the owner's item 47), kept in
 * the meta store and backed up like the rest. A reset never deletes a logged set: each learner
 * reads only what was logged after its own reset, so a reset is undone by nothing and costs no
 * history.
 */

export const LEARNED_RESETS_ID = 'learned-resets';

/** The learned values a reset applies to: how well reps in reserve are judged (item 43), each
 * lift's own curve (item 41), the habit of lifting above or below the suggested weight, pain
 * patterns (item 45), the lifter's own pace (Maintenance 28, item 4), their own recovery
 * (Maintenance 33), how often they train the sessions a week still has, and the changes they keep
 * making by hand (docs/research/adaptive-learning.md). A copy of the app from before a kind keeps its
 * time as a field it does not know (`parseResets`). */
export const LEARNED_KINDS = [
  'reserve',
  'curves',
  'habit',
  'pain',
  'pace',
  'recovery',
  'attendance',
  'changes',
] as const;
export type LearnedKind = (typeof LEARNED_KINDS)[number];

/**
 * The record: a reset time per kind, and any field a newer copy of the app wrote, kept as it was so
 * a reset made here never writes it away (the review of item 47).
 */
export type LearnedResets = { id: typeof LEARNED_RESETS_ID } & Partial<
  Record<LearnedKind, string>
> & {
    /**
     * When each lift's kept swap was last stopped on the Plan tab: what the log says of turning the
     * lift away up to then says nothing more, so the lift is back for good and not for a day.
     */
    wantedBack?: Record<string, string>;
  } & Record<string, unknown>;

export function emptyResets(): LearnedResets {
  return { id: LEARNED_RESETS_ID };
}

const isTime = (value: unknown): value is string =>
  typeof value === 'string' && Number.isFinite(Date.parse(value));

/**
 * Reads a stored record tolerantly: a time that does not read is dropped, never the rest, and a
 * field this copy does not know is kept as it was.
 */
export function parseResets(raw: unknown): LearnedResets {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return emptyResets();
  const resets: LearnedResets = { ...(raw as Record<string, unknown>), id: LEARNED_RESETS_ID };
  for (const kind of LEARNED_KINDS) {
    if (resets[kind] !== undefined && !isTime(resets[kind])) delete resets[kind];
  }
  const { wantedBack } = raw as { wantedBack?: unknown };
  delete resets.wantedBack;
  if (wantedBack && typeof wantedBack === 'object') {
    const times = Object.entries(wantedBack).filter((one): one is [string, string] =>
      isTime(one[1]),
    );
    if (times.length > 0) resets.wantedBack = Object.fromEntries(times);
  }
  return resets;
}

/** The resets with one learned value reset now. */
export function withReset(resets: LearnedResets, kind: LearnedKind, now: string): LearnedResets {
  return { ...resets, [kind]: now };
}

/** The resets with a lift wanted back now: its kept swap stopped on the Plan tab. */
export function withWantedBack(
  resets: LearnedResets,
  exerciseId: string,
  now: string,
): LearnedResets {
  return { ...resets, wantedBack: { ...resets.wantedBack, [exerciseId]: now } };
}

const later = (a: string, b: string): string => (Date.parse(a) >= Date.parse(b) ? a : b);

/**
 * Two records as one: every field either holds, and each kind's later reset (the record saved and
 * the one shown can differ when a sync brought a reset while another was made here).
 */
export function mergeResets(saved: LearnedResets, shown: LearnedResets): LearnedResets {
  // A field this copy never writes is the saved one's: what is shown can be older (the re-check).
  const merged: LearnedResets = { ...shown, ...saved, id: LEARNED_RESETS_ID };
  for (const kind of LEARNED_KINDS) {
    const a = saved[kind];
    const b = shown[kind];
    if (a !== undefined && b !== undefined) merged[kind] = later(a, b);
  }
  if (saved.wantedBack && shown.wantedBack) {
    const times = { ...shown.wantedBack };
    for (const [id, at] of Object.entries(saved.wantedBack)) {
      times[id] = times[id] === undefined ? at : later(at, times[id]);
    }
    merged.wantedBack = times;
  }
  return merged;
}
