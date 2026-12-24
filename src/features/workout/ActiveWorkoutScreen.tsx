import { sectionHref } from '../../app/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getExercise, requireExercise } from '../../catalog/exercises/catalog';
import { isHold } from '../../catalog/exercises/exerciseSchema';
import { HoldTimer } from '../../components/HoldTimer/HoldTimer';
import { holdById, stoppedNote } from '../../engine/workout/setText';
import { readingLine } from '../../engine/progression/reserveCheck';
import { AdaptiveCoachCard } from '../../components/AdaptiveCoach/AdaptiveCoachCard';
import { holdSounds, restSounds } from '../../core/alerts/restSounds';
import { Button } from '../../components/Button/Button';
import { Card } from '../../components/Card/Card';
import { bottomOf, type BottomState } from '../../components/Dock/bottom';
import { Dock } from '../../components/Dock/Dock';
import { useStrip } from '../../components/Dock/useDock';
import { useInReach, useInView, useShownAtTop } from '../../components/Dock/useInView';
import { usePast } from '../../components/Dock/usePast';
import { useTall } from '../../components/Dock/useTall';
import { DurationSelector } from '../../components/DurationSelector/DurationSelector';
import { ExerciseCard } from '../../components/ExerciseCard/ExerciseCard';
import {
  ExerciseDetailSheet,
  type EditActions,
  type TargetNotes,
} from '../../components/ExerciseDetail/ExerciseDetailSheet';
import { HowToSheet } from '../../components/ExerciseDetail/HowToSheet';
import { PlateLine } from '../../components/PlateStack/PlateStack';
import { isCoreStability } from '../../catalog/movementPatterns/movementPatterns';
import { backOffNote, effortGuidance, restGuidance } from './effort';
import { ProgressBar } from '../../components/ProgressBar/ProgressBar';
import { RestTimer } from '../../components/RestTimer/RestTimer';
import { ScreenHeader } from '../../components/Screen/Screen';
import { SessionBar } from '../../components/SessionBar/SessionBar';
import { sessionBar } from '../../components/SessionBar/barPlan';
import { SetLogger, type SetLoggerValues } from '../../components/SetLogger/SetLogger';
import { Sheet } from '../../components/Sheet/Sheet';
import { SupersetGroup } from '../../components/SupersetGroup/SupersetGroup';
import { useToast } from '../../components/Toast/useToast';
import { ByTheClock } from '../../core/look/ByTheClock';
import { useLook } from '../../core/look/useLook';
import { explainSaveFailure } from '../../core/storage/explainSaveFailure';
import {
  doneKeys,
  elapsedSeconds,
  heldSeconds,
  undoAvailable,
  type WorkoutSession,
} from '../../core/state/session';
import { useAppSelector, useAppStore } from '../../core/state/useAppStore';
import { useTicker } from '../../core/time/useTicker';
import type { UnitSystem } from '../../core/validation/profile';
import type { SessionRating } from '../../core/validation/workoutRecord';
import { entryAlternatives } from '../../engine/alternatives/entryAlternatives';
import { liveSetRecords } from '../../engine/scoring/personalRecords';
import { declineKey, type CoachAction, type CoachSignal } from '../../engine/coach/coachConductor';
import { useCoach } from '../coach/useCoach';
import { ReadinessSheet } from '../today/ReadinessSheet';
import { useLifeMirrorPrefill } from '../today/useLifeMirrorPrefill';
import { remainingMinutes } from '../../engine/duration/duration';
import { dropSetWeight } from '../../engine/recalibration/dropSet';
import {
  fitWeight,
  loadingFor,
  loadingKeyFor,
  handWeightsAt,
  platesHere,
  specFor,
} from '../../engine/loading/loading';
import { enteredE1rm, enteredMaxFor } from '../../engine/progression/maxes';
import { hasNoLoad, startRatio } from '../../engine/progression/startingLoad';
import { repsSlip, weightSlip, type SlipQuestion } from '../../engine/progression/slips';
import type { SetKind } from '../../engine/workout/types';
import { contextFor } from '../../engine/recalibration/recalibrate';
import type { RecalibrationTrigger } from '../../engine/recalibration/types';
import {
  currentPosition,
  nextBlockAfter,
  postponeRefusal,
  postponeRefusalText,
  workoutProgress,
} from '../../engine/workout/sequence';
import {
  isStopped,
  planOwnExercise,
  type SetPrescription,
  type WorkoutBlock,
  type WorkoutEntry,
} from '../../engine/workout/types';
import styles from './ActiveWorkout.module.css';
import { EntryPanels } from './EntryPanels';
import { LoggedSets } from './LoggedSets';
import { describeSetPosition } from './setFormat';
import { RatingSheet } from './RatingSheet';
import { MaxSheet } from './MaxSheet';
import { offersMax } from './offersMax';
import { previousPerformance } from './previousPerformance';
import { liveWeightOn, type LiveWeight } from './liveWeight';

interface Editing {
  entryId: string;
  setIndex: number;
}

interface Selection {
  entry: WorkoutEntry;
  block: WorkoutBlock;
}

/** Notes or plates open under an exercise. */
interface OpenPanel {
  entryId: string;
  panel: 'notes' | 'plates';
}

/** The session, its clock and Pause, which stay on top of the page in Knurl. */
function LiveStrip({ children }: { children: ReactNode }) {
  const strip = useRef<HTMLDivElement>(null);
  useStrip(strip);
  return (
    <div ref={strip} className={styles.live}>
      {children}
    </div>
  );
}

function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return `${minutes}:${rest.toString().padStart(2, '0')}`;
}

/** What a pair's or a circuit's move is called: A1 and A2, or its place in the circuit. */
function memberPrefix(block: WorkoutBlock, index: number): string {
  return block.kind === 'superset' ? `A${index + 1}` : `${index + 1}`;
}

function withoutKey<T>(record: Record<string, T>, key: string): Record<string, T> {
  const next = { ...record };
  delete next[key];
  return next;
}

function roundTo(value: number, step: number): number {
  return Math.max(0, Math.round(value / step) * step);
}

/**
 * Prefilled logger values. Ramp and drop sets carry loads the engine already
 * scaled, so they prefill as prescribed; only a set with no target falls back
 * to a fraction of the last working weight. A working set follows the last
 * logged working set of this exercise, else the target, else last time.
 */
function initialFor(
  session: WorkoutSession,
  entry: WorkoutEntry,
  set: SetPrescription,
  previousWeight: number | null,
  step: number,
  workingLogged: boolean,
  /** A hold starts from today's seconds, never from the top of its range or the last hold. */
  hold = false,
): SetLoggerValues {
  const draft = workingLogged ? session.drafts[entry.id] : undefined;
  const firstReps = hold ? set.targetReps[0] : set.targetReps[1];
  if (set.kind === 'warmup' || set.kind === 'drop') {
    const rir = hold ? null : set.kind === 'warmup' ? 5 : 0;
    if (set.targetWeight !== null) {
      return { weight: set.targetWeight, reps: firstReps, rir };
    }
    const base = draft?.weight ?? previousWeight;
    return {
      weight:
        base === null || base === undefined
          ? null
          : set.kind === 'warmup'
            ? roundTo(base * 0.6, step)
            : dropSetWeight(base, step),
      reps: firstReps,
      rir,
    };
  }
  // A top set or a back-off starts from its own target when the set logged last on the lift was of
  // the other kind (Maintenance 32, item 11): the first back-off is lighter than the top set just
  // logged, and the top set heavier than a back-off.
  const last = [...session.completed.sets]
    .reverse()
    .find((done) => done.entryId === entry.id && done.kind === 'working' && !done.skipped);
  const lastTier = entry.sets.find((planned) => planned.index === last?.setIndex)?.tier;
  const from = set.tier !== undefined && lastTier !== set.tier ? undefined : draft;
  const base = from?.weight ?? set.targetWeight ?? previousWeight;
  return {
    weight: base ?? null,
    reps: hold ? firstReps : (from?.reps ?? firstReps),
    rir: hold ? null : (from?.rir ?? set.targetRir),
  };
}

function loggedValues(session: WorkoutSession, entryId: string, setIndex: number): SetLoggerValues {
  const logged = session.completed.sets.find(
    (candidate) => candidate.entryId === entryId && candidate.setIndex === setIndex,
  );
  return {
    weight: logged?.weight ?? null,
    reps: logged?.reps ?? 0,
    rir: logged?.rir ?? null,
  };
}

/**
 * The active workout: one unmistakable current set, fast logging, the rest
 * timer, both superset moves together, and every edit routed through the one
 * Recalibration Engine. Panels and sheets keep the screen compact.
 */
export function ActiveWorkoutScreen() {
  const store = useAppStore();
  const toast = useToast();
  const session = useAppSelector((state) => state.session);
  const profile = useAppSelector((state) => state.profile);
  const history = useAppSelector((state) => state.history);
  // The set today's reserve check is on, if any (Maintenance 27, item 43).
  const checkSet = useMemo(
    () => store.reserveCheckSetFor(session),
    // The check follows the session, the log and the lifter's yes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store, session, history, profile],
  );
  const workoutCount = useAppSelector((state) => state.workoutCount);
  // The logging habit line: shown under a working set until any weight has been logged.
  const anyWeights = history.some((record) =>
    record.entries.some((entry) => entry.sets.some((set) => set.weight !== null)),
  );
  const instructions = useAppSelector((state) => state.customInstructions);
  const locations = useAppSelector((state) => state.locations);
  const currentLocation = locations.find((place) => place.id === profile?.currentLocationId);
  const calibrating = useAppSelector((state) => state.calibration.status !== 'idle');
  const soundsOn = useAppSelector((state) => state.localSettings.restSounds);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [selected, setSelected] = useState<Selection | null>(null);
  // How to opens on its own (Maintenance 25, item 7): the demonstration and the steps.
  const [howTo, setHowTo] = useState<Selection | null>(null);
  // Today can ask for the end-of-workout sheet; it opens here and the request is cleared.
  const [finishing, setFinishing] = useState<'idle' | 'rating' | 'discard'>(() =>
    store.getSnapshot().finishRequested ? 'rating' : 'idle',
  );
  useEffect(() => {
    store.clearFinishRequest();
  }, [store]);
  // A workout ended from the coach's card is ended early, exactly like the End workout early link.
  const [endedEarly, setEndedEarly] = useState(() => store.getSnapshot().finishRequested);
  const [checkingIn, setCheckingIn] = useState(false);
  // Item 48: today's Life Mirror check-in, read as the check-in opens with nothing told today
  // (the review of item 48: a check-in told stands over it, so nothing is read for it).
  const lifeMirror = useLifeMirrorPrefill(checkingIn && !session?.constraints.readiness);
  const lifeMirrorOn = useAppSelector((state) => state.lifeMirrorLink.on);
  const [maxFor, setMaxFor] = useState<Selection | null>(null);
  // The one-time offer can be snoozed; the same sheet opened from Options cannot.
  const [maxOffer, setMaxOffer] = useState(true);
  const coach = useCoach();
  const coachRoutes = useAppSelector((state) => state.coachRoutes);
  const strengthMaxes = useAppSelector((state) => state.strengthMaxes);
  /** Weight currently shown in a logger, so Plate Math follows it before the set is logged. */
  /**
   * The weight the dial has been turned to, per exercise, with the dial it was turned on: a dial
   * that starts again (a new target, say) starts from its own value (the ninth review).
   */
  const [liveWeights, setLiveWeights] = useState<Record<string, LiveWeight>>({});
  /** A block opened from the Whole workout list, to edit its sets; null shows the current one. */
  const [viewingBlockId, setViewingBlockId] = useState<string | null>(null);
  /** Why the last save did not go through, in plain words; the session stays until it does. */
  const [saveProblem, setSaveProblem] = useState<string | null>(null);
  /** A tap on the target line asks the Plates panel of that exercise to open. */
  const [platesRequest, setPlatesRequest] = useState<{ entryId: string; at: number } | null>(null);
  const active = session?.status === 'active';
  const now = useTicker(1000, active);
  const knurl = useLook() === 'knurl';
  const tall = useTall();
  /** The notes and plates open now, the last one opened last (Knurl). */
  const [panels, setPanels] = useState<readonly OpenPanel[]>([]);
  const onPanel = useCallback((entryId: string, panel: OpenPanel['panel'] | null) => {
    setPanels((open) => {
      const others = open.filter((one) => one.entryId !== entryId);
      if (panel === null && others.length === open.length) return open;
      return panel === null ? others : [...others, { entryId, panel }];
    });
  }, []);
  const { room, ...scrolled } = usePast(knurl, {
    session,
    now,
    editing,
    viewing: viewingBlockId,
    panels,
    tall,
  });
  // Knurl keeps the thumb at the bottom of a page that is long under it, so what a tap opens
  // elsewhere on the page is brought into view.
  const lastPanel = panels.at(-1);
  useInView(knurl && lastPanel ? `[data-panels="${lastPanel.entryId}"]` : null, lastPanel?.panel);
  useInView(knurl && viewingBlockId ? '[data-seek="viewing"]' : null, viewingBlockId, 'start');
  useInView(knurl && saveProblem ? '[data-seek="not-saved"]' : null, saveProblem);
  // So is what a set brings in at its top: what it changed, and what the coach has to say.
  const sets = session?.completed.sets;
  const restEnds = session?.rest?.endsAt;
  const change = knurl ? (session?.lastSummary ?? null) : null;
  const prompt = knurl && coach?.card ? declineKey(coach.card.signal) : null;
  useShownAtTop('[data-testid="recalibration-summary"]', change, sets, restEnds);
  useShownAtTop('[data-testid="coach-card"]', prompt, sets, restEnds);
  // How many rests the lifter has ended: the next set's numbers are wanted then.
  const [restsEnded, setRestsEnded] = useState(0);
  useInReach(restsEnded);

  if (!session || !profile || session.status === 'preview' || session.status === 'completed') {
    return null;
  }

  const { workout } = session;
  const units: UnitSystem = profile.units;
  const location = locations.find((candidate) => candidate.id === profile.currentLocationId);
  const context = contextFor({ profile, location }, session.constraints);
  const keys = doneKeys(session.completed);
  const isDone = (entryId: string, setIndex: number) => keys.has(`${entryId}:${setIndex}`);
  const position = currentPosition(workout, isDone);
  const progress = workoutProgress(workout, isDone);
  const elapsed = elapsedSeconds(session, now);
  // Time left adds up with the clock: the general warm-up is still ahead until the first set is
  // logged, and a rest in progress counts for what is left of it.
  const restSecondsLeft = session.rest
    ? (session.rest.pausedRemaining ?? (Date.parse(session.rest.endsAt) - now) / 1000)
    : 0;
  // A hold counting down has already used part of its set's time.
  const holdLeft =
    session.hold && session.hold.held === null
      ? (session.hold.pausedRemaining ?? (Date.parse(session.hold.endsAt) - now) / 1000)
      : null;
  // Stopped or run out, the hold is behind the lifter either way: all of it counts as done.
  const holdSecondsDone = !session.hold
    ? 0
    : holdLeft === null
      ? session.hold.seconds
      : Math.min(session.hold.seconds, Math.max(0, session.hold.seconds - holdLeft));
  const minutesLeft = Math.round(
    remainingMinutes({
      blocks: workout.blocks,
      exerciseOf: requireExercise,
      isDone,
      generalWarmupMinutes: workout.warmup.generalMinutes,
      anythingLogged: session.completed.sets.length > 0,
      elapsedSeconds: elapsed,
      restSecondsLeft,
      holdSecondsDone,
      pace: workout.duration.pace ?? 1,
    }),
  );
  const currentBlock = position
    ? workout.blocks.find((block) => block.id === position.blockId)
    : undefined;
  const viewingBlock =
    viewingBlockId !== null && viewingBlockId !== currentBlock?.id
      ? (workout.blocks.find((block) => block.id === viewingBlockId) ?? null)
      : null;
  const nextBlock = currentBlock ? nextBlockAfter(workout, currentBlock.id, isDone) : undefined;
  const lastLogged = session.completed.sets[session.completed.sets.length - 1];
  const undoable =
    lastLogged && !lastLogged.skipped
      ? { entryId: lastLogged.entryId, setIndex: lastLogged.setIndex }
      : null;
  const paused = session.status === 'paused';

  // What stands at the bottom of the screen in Knurl: the numbers of the set in front of the lifter
  // (of a pair, the move being corrected comes before the one to log) or the rest.
  const correcting =
    editing &&
    (viewingBlock ?? currentBlock)?.entries.some(
      (entry) =>
        entry.id === editing.entryId && entry.sets.some((set) => set.index === editing.setIndex),
    )
      ? editing
      : null;
  const front = correcting ?? (viewingBlock ? null : position);
  const resting = session.rest && position ? session.rest : null;
  const restOver = resting !== null && restSecondsLeft <= 0;
  const standing: BottomState = {
    tall,
    numbers: correcting ? 'correct' : front ? 'log' : null,
    checking: correcting
      ? session.completed.sets.some(
          (set) =>
            set.entryId === correcting.entryId &&
            set.setIndex === correcting.setIndex &&
            Boolean(set.reserveCheck),
        )
      : front !== null &&
        checkSet?.entryId === front.entryId &&
        checkSet.setIndex === front.setIndex,
    panelHere: panels.some((open) => open.entryId === front?.entryId),
    panelAnywhere: panels.length > 0,
    ...scrolled,
    rest: resting ? (restOver ? 'over' : 'running') : null,
  };
  const bottom = bottomOf(standing);

  // Skip today has nothing to do once every set is logged; the button says so instead of failing.
  const skipReasonFor = (entry: WorkoutEntry) =>
    entry.sets.every((set) => isDone(entry.id, set.index))
      ? 'Every set is logged. Edit a set from its row instead.'
      : null;
  // Equipment busy moves an exercise behind the next one with a set to do (Maintenance 25), by
  // the engine's own rule.
  const busyReasonFor = (entry: WorkoutEntry) => {
    const refusal = postponeRefusal(workout, entry.id, isDone, session.constraints.postponed);
    return refusal ? postponeRefusalText(refusal, 'workout') : null;
  };

  const act = (trigger: RecalibrationTrigger) => {
    setSelected(null);
    if (trigger.type === 'skip') {
      // With logged sets the store trims the exercise instead of asking the engine to remove it.
      void store.skipExercise(trigger.entryId).then(
        (result) => {
          if (result.kind === 'trimmed') {
            toast.show(
              `Skipped the rest of ${result.name}: ${result.skippedSets} ${result.skippedSets === 1 ? 'set' : 'sets'} marked skipped. Tap a set to change it.`,
              'success',
            );
          }
        },
        (error: unknown) => {
          toast.show(error instanceof Error ? error.message : 'Could not skip', 'error');
        },
      );
      return;
    }
    void store.recalibrate(trigger);
  };

  // Compact PR feedback: what the logged sets of this exercise have already beaten.
  const prBadge = (entry: { id: string; exerciseId: string }) =>
    liveSetRecords(
      entry.exerciseId,
      session.completed.sets.filter((set) => set.entryId === entry.id),
      history,
    )
      .map((pr) => pr.label)
      .join(' · ') || null;

  // The one-time max offer: a lift without its own history, nothing done yet, not declined.
  const knowMaxFor = (entry: WorkoutEntry, block: WorkoutBlock) => {
    if (!offersMax(entry, session.completed.sets, strengthMaxes, new Date().toISOString())) {
      return undefined;
    }
    return () => {
      setMaxOffer(true);
      setMaxFor({ entry, block });
    };
  };

  const onCoachAction = (action: CoachAction, signal: CoachSignal) => {
    // A four-week swap's route step is recorded once the swap is kept (the review of item 49).
    if (action.kind !== 'lasting-swap') void store.noteCoachAction(action);
    // A save that failed says so, rather than leaving the card looking taken (the review).
    const failed = (fallback: string) => (error: unknown) => {
      toast.show(error instanceof Error ? error.message : fallback, 'error');
    };
    switch (action.kind) {
      case 'recalibrate':
        // Once the change lands its route step is recorded, or its offer marked as taken, so the
        // same button never comes back.
        store.takeCoachChange(action, signal).catch((error: unknown) => {
          toast.show(
            error instanceof Error ? error.message : 'The change could not finish',
            'error',
          );
        });
        break;
      case 'rest':
        // The rest gets its seconds and the offer is marked as taken for that rest, so the button
        // never comes back for it (Maintenance 25).
        try {
          if (store.takeCoachRest(signal, action.deltaSeconds)) {
            toast.show(`Added ${action.deltaSeconds} s to this rest.`, 'success');
          } else {
            toast.show('Already added to this rest.', 'info');
          }
        } catch (error) {
          toast.show(error instanceof Error ? error.message : 'The rest could not change', 'error');
        }
        break;
      case 'readiness':
        setCheckingIn(true);
        break;
      case 'alternatives': {
        const block = workout.blocks.find((candidate) =>
          candidate.entries.some((entry) => entry.id === action.entryId),
        );
        const entry = block?.entries.find((candidate) => candidate.id === action.entryId);
        if (block && entry) setSelected({ entry, block });
        break;
      }
      case 'backup':
        // Straight to Export and import, open, in view (Maintenance 25).
        window.location.hash = sectionHref('settings', 'backup');
        break;
      case 'finish':
        setEndedEarly(true);
        setFinishing('rating');
        break;
      case 'focus':
        void store.setCoachFocus(action.muscle).then(() => {
          if (!action.route) store.acceptCoachSignal(signal);
        });
        break;
      case 'style':
        // The plan is rebuilt under the new style by the profile save itself.
        void store.setProgramStyle(action.style).catch(() => undefined);
        break;
      case 'end-push':
        // The plan is rebuilt without the push by the profile save itself (item 44).
        void store.endPush().catch(failed('The push could not be ended'));
        break;
      case 'lasting-swap':
        // The four-week swap a pain pattern or a variety offer makes (items 45 and 49), as the
        // keep switch makes it.
        void store.takeCoachSwap(action).catch(failed('The swap could not be kept'));
        break;
      case 'schedule':
        // The schedule moved to the real week (item 46), or back to the one before a change the
        // watch found falling (Maintenance 36), as on Today; the profile save rebuilds the plan.
        void store
          .moveSchedule(
            action.weeklyFrequency,
            action.availableDays,
            action.back ? { back: true } : {},
          )
          .catch(failed('The schedule could not be saved'));
        break;
      case 'settings':
        // The honest goals-versus-time card (Maintenance 34): the schedule, where the lifter sets
        // their days and their Default length; nothing changes until they change it.
        window.location.hash = '#/settings/schedule';
        break;
    }
  };

  const commitLog = (entry: WorkoutEntry, set: SetPrescription, values: SetLoggerValues) => {
    // The tap that starts a rest is what lets the browser play the rest's sounds.
    if (soundsOn) restSounds.unlock();
    // The dial's live value belongs to the set just logged; the next set starts from its own rule.
    setLiveWeights((current) => withoutKey(current, entry.id));
    void store.logSet(entry.id, set.index, values).then(
      () => {
        // A reserve check says what it found at once (Maintenance 27, item 43).
        const check = values.reserveCheck;
        // A check logged as a skip read nothing (the re-check of item 43).
        if (check && values.reps > 0) {
          toast.show(
            readingLine({
              stop: values.reps,
              judged: values.rir,
              total: check.total,
              failedEarly: check.failedEarly === true,
              stopped: check.stopped === true,
            }),
            'info',
          );
        }
      },
      (error: unknown) => {
        toast.show(error instanceof Error ? error.message : 'Could not log the set', 'error');
      },
    );
  };

  const startHold = (entryId: string, setIndex: number, seconds: number) => {
    // The tap that starts a hold is what lets the browser play its ticks and end tone.
    if (soundsOn) holdSounds.unlock();
    store.startHold(entryId, setIndex, seconds);
  };

  const commitEdit = (entryId: string, setIndex: number, values: SetLoggerValues) => {
    setEditing(null);
    void store.logSet(entryId, setIndex, values).catch((error: unknown) => {
      toast.show(error instanceof Error ? error.message : 'Could not save the set', 'error');
    });
  };

  const finish = async (rating: SessionRating | null) => {
    setFinishing('idle');
    setSaveProblem(null);
    try {
      await store.finishWorkout(rating, { endedEarly });
    } catch (error) {
      // Said on the screen in plain words, and it stays there until the next attempt.
      setSaveProblem(explainSaveFailure(error));
    }
  };

  const restIn = (form: 'large' | 'line' | 'in-dock') =>
    resting && (form === 'in-dock') === (bottom.rest === 'in-dock') ? (
      <RestTimer
        rest={resting}
        paused={paused}
        onAdjust={(delta) => store.adjustRest(delta)}
        onSkip={() => {
          store.skipRest();
          setRestsEnded((ended) => ended + 1);
        }}
        form={form}
      />
    ) : null;

  const loggerFor = (entry: WorkoutEntry, block: WorkoutBlock) => {
    const exercise = requireExercise(entry.exerciseId);
    // Today's reserve check, when it is this lift's (Maintenance 27, item 43).
    const checkHere = checkSet?.entryId === entry.id ? checkSet.setIndex : null;
    const hold = isHold(exercise);
    // What this place can load for the exercise today: the dial's step, its list, its plates.
    const loading = loadingFor(currentLocation?.loading, session.loading, exercise, units);
    const step = loading.step;
    const previous = previousPerformance(history, entry.exerciseId);
    const logged = session.completed.sets.filter((set) => set.entryId === entry.id);
    const editingHere = editing && editing.entryId === entry.id ? editing : null;
    const editingSet = editingHere
      ? entry.sets.find((set) => set.index === editingHere.setIndex)
      : undefined;
    const currentHere = position && position.entryId === entry.id ? position : null;
    // The logger in front of the lifter: a new target starts it again from its own value.
    const dialKey = currentHere
      ? `log-${entry.id}-${currentHere.setIndex}-${currentHere.set.targetWeight ?? 'none'}`
      : null;
    const liveWeight = liveWeightOn(liveWeights[entry.id], dialKey);
    const workingLogged = logged.some((set) => set.kind === 'working' && !set.skipped);
    // Numbers that look like slips are asked about once before they steer anything (item 40,
    // docs/research/slip-checks.md): a weight far past the lift's history (today's sets and the
    // max entered count with it) or past what the place loads, a bar lighter than empty, and reps
    // far past the range and anything the lift has logged. A number kept once is not asked about
    // again.
    const heaviest =
      loading.available && loading.available.length > 0 ? Math.max(...loading.available) : null;
    const savedMax = enteredMaxFor(strengthMaxes, exercise.id, units);
    const repsBefore = history.flatMap((record) =>
      record.entries.flatMap((done) =>
        done.exerciseId === exercise.id
          ? done.sets
              .filter((set) => set.kind === 'working' && set.completed)
              .map((set) => set.reps)
          : [],
      ),
    );
    const slipFor =
      (
        kind: SetKind,
        range: readonly [number, number],
        editing: number | undefined,
        target: number | null,
      ) =>
      (values: SetLoggerValues): SlipQuestion | null => {
        if (values.reps === 0) return null;
        // Every set of the lift logged today counts as the lifter's word. The one being corrected
        // may spare a question, never make one: kept once, or plausible, it is no best (the
        // re-check of item 40, its third and fourth passes).
        const today = logged.filter((done) => !done.skipped && done.setIndex !== editing);
        const own = logged.find((done) => !done.skipped && done.setIndex === editing);
        const weight =
          values.weight !== null && values.weight > 0
            ? weightSlip({
                exercise,
                weight: values.weight,
                reps: values.reps,
                units,
                history,
                today: today.map((done) => ({
                  weight: done.weight,
                  reps: done.reps,
                  working: done.kind === 'working',
                })),
                saved: savedMax,
                profile,
                heaviest,
                place: profile.currentLocationId,
                editing: own ? { weight: own.weight, reps: own.reps, working: false } : null,
                target,
                now: new Date(now).toISOString(),
                maxes: strengthMaxes,
              })
            : null;
        if (weight) return weight;
        if (hold || kind !== 'working') return null;
        const repsToday = today.filter((done) => done.kind === 'working').map((done) => done.reps);
        const repsKept = own ? [own.reps] : [];
        return repsSlip(values.reps, range, [...repsToday, ...repsKept, ...repsBefore]);
      };
    // One rule for the dial and the plate line: the dial's own starting value, or the weight
    // the dial has been turned to, or, with no set in front of you, the last working weight
    // logged here. A warm-up's draft never reaches a working set.
    const dialRaw = currentHere
      ? initialFor(
          session,
          entry,
          currentHere.set,
          previous?.weight ?? null,
          step,
          workingLogged,
          hold,
        )
      : null;
    // This set's countdown, and the seconds it has finished with: they fill the dial.
    const holdHere =
      hold &&
      currentHere &&
      session.hold?.entryId === entry.id &&
      session.hold.setIndex === currentHere.setIndex
        ? session.hold
        : null;
    const heldHere = holdHere ? heldSeconds(holdHere, now) : null;
    // A weight derived here rather than written by the engine lands on what the place can load.
    const dial =
      dialRaw && dialRaw.weight !== null && currentHere?.set.targetWeight === null
        ? { ...dialRaw, weight: fitWeight(dialRaw.weight, loading) }
        : dialRaw;
    const lastWorkingWeight =
      [...logged]
        .filter((set) => set.kind === 'working' && !set.skipped && set.weight !== null)
        .sort((a, b) => a.setIndex - b.setIndex)
        .map((set) => set.weight)
        .pop() ?? null;
    const draftWeight =
      editingHere && editingSet
        ? loggedValues(session, entry.id, editingSet.index).weight
        : (liveWeight ??
          dial?.weight ??
          lastWorkingWeight ??
          // An exercise being looked at, not worked: its planned working weight.
          entry.sets.find((set) => set.kind === 'working')?.targetWeight ??
          null);
    // The plates for the weight on the dial, drawn as on the Plates panel (Maintenance 25, item 8).
    const helper =
      draftWeight !== null && draftWeight !== undefined && draftWeight > 0 ? (
        <PlateLine
          result={platesHere(
            exercise,
            draftWeight,
            units,
            loading,
            specFor(currentLocation?.loading, exercise),
          )}
        />
      ) : null;

    const setsSoFar = (
      <LoggedSets
        entry={entry}
        logged={logged}
        units={units}
        currentSetIndex={currentHere?.setIndex ?? null}
        undoable={undoable}
        onEdit={(setIndex) => setEditing({ entryId: entry.id, setIndex })}
        onUndo={() => store.undoLastSet()}
        compact={block.kind !== 'straight'}
        checkSetIndex={checkHere}
      />
    );
    // Docked, a set of a pair stands away from its move's name (Knurl).
    const nameInPair =
      block.kind === 'straight'
        ? undefined
        : `${memberPrefix(block, block.entries.indexOf(entry))} ${exercise.name}`;
    const setLogger =
      editingHere && editingSet ? (
        <SetLogger
          key={`edit-${entry.id}-${editingSet.index}`}
          units={units}
          target={{
            kind: editingSet.kind,
            reps: editingSet.targetReps,
            rir: editingSet.targetRir,
            weight: editingSet.targetWeight,
            label: describeSetPosition(editingSet, entry),
          }}
          initial={loggedValues(session, entry.id, editingSet.index)}
          reserveCheck={
            logged.find((set) => set.setIndex === editingSet.index)?.reserveCheck ?? null
          }
          mode="edit"
          hold={hold}
          exerciseName={nameInPair}
          noLoad={hasNoLoad(exercise)}
          weightStep={step}
          onCommit={(values) => commitEdit(entry.id, editingSet.index, values)}
          question={slipFor(
            editingSet.kind,
            editingSet.targetReps,
            editingSet.index,
            editingSet.targetWeight,
          )}
          onCancel={() => setEditing(null)}
          onDelete={() => {
            setEditing(null);
            store.deleteLoggedSet(entry.id, editingSet.index);
          }}
          disabled={calibrating}
        />
      ) : currentHere ? (
        <>
          <SetLogger
            key={dialKey ?? undefined}
            units={units}
            target={{
              kind: currentHere.kind,
              reps: currentHere.set.targetReps,
              rir: currentHere.set.targetRir,
              weight: currentHere.set.targetWeight,
              label: describeSetPosition(currentHere.set, entry),
            }}
            initial={
              dial ??
              initialFor(
                session,
                entry,
                currentHere.set,
                previous?.weight ?? null,
                step,
                workingLogged,
                hold,
              )
            }
            hold={hold}
            exerciseName={nameInPair}
            filled={
              holdHere && heldHere !== null
                ? { reps: heldHere, nonce: `${holdHere.startedAt}|${heldHere}` }
                : null
            }
            timer={
              hold ? (
                <HoldTimer
                  hold={holdHere}
                  seconds={currentHere.set.targetReps[0]}
                  paused={paused}
                  disabled={calibrating}
                  onStart={() =>
                    startHold(entry.id, currentHere.setIndex, currentHere.set.targetReps[0])
                  }
                  onStop={() => store.stopHold()}
                />
              ) : null
            }
            available={loading.available}
            onWeightHintTap={
              // A move with no load and no weight held has no Weights tab to open.
              hasNoLoad(exercise) && !(draftWeight !== null && draftWeight > 0)
                ? undefined
                : () => setPlatesRequest({ entryId: entry.id, at: Date.now() })
            }
            note={
              currentHere.set.kind === 'working' ? (entry.progression?.rack?.line ?? null) : null
            }
            mode="log"
            reserveCheck={checkHere === currentHere.setIndex ? {} : null}
            weightStep={step}
            onCommit={(values) => commitLog(entry, currentHere.set, values)}
            question={slipFor(
              currentHere.kind,
              currentHere.set.targetReps,
              undefined,
              currentHere.set.targetWeight,
            )}
            disabled={calibrating}
            helper={helper}
            noLoad={hasNoLoad(exercise)}
            weightHint={
              currentHere.set.targetWeight === null && hasNoLoad(exercise)
                ? exercise.load === 'band'
                  ? 'Band tension'
                  : 'Bodyweight'
                : undefined
            }
            onChange={(values) =>
              setLiveWeights((current) => ({
                ...current,
                [entry.id]: { dial: dialKey ?? '', weight: values.weight },
              }))
            }
          />
          {currentHere.kind === 'warmup' ? (
            <div className={styles.warmupActions}>
              <button
                type="button"
                className={styles.smallButton}
                onClick={() => store.skipWarmup(entry.id)}
                data-testid="skip-warmup"
              >
                Skip warm-up sets
              </button>
              <span className={styles.panelNote}>Ramp sets never count as working sets.</span>
            </div>
          ) : null}
          {currentHere.kind === 'working' &&
          !anyWeights &&
          workoutCount > 0 &&
          !hasNoLoad(exercise) ? (
            <p className={styles.panelNote} data-testid="logging-note">
              No weights logged yet. Targets follow your last logged load.
            </p>
          ) : null}
        </>
      ) : null;
    const tools = (
      <EntryPanels
        entry={entry}
        block={block}
        exercise={exercise}
        units={units}
        currentWeight={draftWeight}
        loading={loading}
        spec={specFor(currentLocation?.loading, exercise)}
        placeLoading={currentLocation?.loading}
        hand={handWeightsAt(currentLocation?.equipment ?? []) ?? undefined}
        placeName={currentLocation?.name ?? 'this place'}
        missingPlates={session.loading.missingPlates}
        onSaveLoading={(spec) =>
          currentLocation
            ? store.saveLoading(currentLocation.id, loadingKeyFor(exercise), spec)
            : Promise.reject(new Error('Pick a place on Today first.'))
        }
        onSaveMachine={(specs) =>
          currentLocation
            ? store.saveLoadings(currentLocation.id, specs)
            : Promise.reject(new Error('Pick a place on Today first.'))
        }
        onSetMissingPlates={(plates) => store.setMissingPlates(plates)}
        openRequest={
          platesRequest?.entryId === entry.id ? { panel: 'plates', at: platesRequest.at } : null
        }
        instruction={instructions.find((item) => item.exerciseId === entry.exerciseId)}
        onSaveNotes={(notes, cues) => store.saveExerciseNotes(entry.exerciseId, { notes, cues })}
        onHowTo={() => setHowTo({ entry, block })}
        onOptions={() => setSelected({ entry, block })}
        onPanel={knurl ? onPanel : undefined}
      />
    );
    if (!knurl) {
      return (
        <>
          {setsSoFar}
          {setLogger}
          {tools}
        </>
      );
    }
    // Knurl docks the numbers and the exercise's tools at the bottom of the screen, never higher
    // than the exercise's name (`bottomOf`).
    const here = front?.entryId === entry.id;
    const inFront = front?.entryId ?? viewingBlock?.entries[0]?.id;
    return (
      <div className={styles.work} data-k="work" data-front={entry.id === inFront}>
        {setsSoFar}
        <Dock className={styles.dock} docked={bottom.docked && here}>
          {setLogger}
          {bottom.place && here ? (
            <div data-rest-line style={bottom.docked ? undefined : { height: room }}>
              {bottom.docked ? restIn('in-dock') : null}
            </div>
          ) : null}
          {tools}
        </Dock>
      </div>
    );
  };

  const renderBlock = (block: WorkoutBlock) => {
    if (block.kind === 'straight') {
      const entry = block.entries[0] as WorkoutEntry;
      return (
        <ExerciseCard
          key={block.id}
          entry={entry}
          block={block}
          units={units}
          position={position}
          logged={session.completed.sets.filter((set) => set.entryId === entry.id)}
          previous={previousPerformance(history, entry.exerciseId)}
          availableEquipment={context.availableEquipment}
          badge={prBadge(entry)}
          onShowDetail={() => setHowTo({ entry, block })}
          onKnowMax={knowMaxFor(entry, block)}
          restStyle={profile.restStyle}
        >
          {loggerFor(entry, block)}
        </ExerciseCard>
      );
    }
    return (
      <SupersetGroup
        key={block.id}
        block={block}
        units={units}
        position={position}
        logged={session.completed.sets.filter((set) =>
          block.entries.some((entry) => entry.id === set.entryId),
        )}
        onEditRound={(entryId, setIndex) => setEditing({ entryId, setIndex })}
      >
        {block.entries.map((entry, index) => (
          <ExerciseCard
            key={entry.id}
            entry={entry}
            block={block}
            units={units}
            position={position}
            logged={session.completed.sets.filter((set) => set.entryId === entry.id)}
            previous={previousPerformance(history, entry.exerciseId)}
            availableEquipment={context.availableEquipment}
            prefix={memberPrefix(block, index)}
            active={position?.entryId === entry.id}
            badge={prBadge(entry)}
            onShowDetail={() => setHowTo({ entry, block })}
            onKnowMax={knowMaxFor(entry, block)}
            restStyle={profile.restStyle}
          >
            {loggerFor(entry, block)}
          </ExerciseCard>
        ))}
      </SupersetGroup>
    );
  };

  const selectedExercise = selected ? requireExercise(selected.entry.exerciseId) : null;
  // Why the target is what it is, in Options (Maintenance 25, item 7: moved from How to).
  const targetNotes = (entry: WorkoutEntry): TargetNotes => {
    const exercise = requireExercise(entry.exerciseId);
    const previous = previousPerformance(history, entry.exerciseId);
    const lastTime = previous
      ? exercise.measure === 'seconds'
        ? `Last time: ${previous.weight === null ? '' : `${previous.weight} ${units} × `}${previous.reps} s, ${previous.sets} working sets.`
        : `Last time: ${previous.weight === null ? 'bodyweight' : `${previous.weight} ${units}`} × ${previous.reps}${previous.rir === null ? '' : ` @ RIR ${previous.rir}`}, ${previous.sets} working sets.`
      : null;
    return {
      lastTime,
      why: [
        ...(entry.progression?.evidence ?? []),
        ...(entry.manual?.weight || entry.manual?.reps
          ? ['You set this by hand; the engines keep your values.']
          : []),
        ...(backOffNote(entry, units) ? [backOffNote(entry, units) as string] : []),
        ...effortGuidance(
          'working',
          entry.sets.find((set) => set.kind === 'working')?.targetRir ?? 2,
          entry.role,
          exercise.measure === 'seconds',
          isCoreStability(exercise.movementPattern),
          entry.sets.find((set) => set.kind === 'working')?.tier,
        ).evidence,
        ...restGuidance(entry.role, entry.restSeconds).evidence,
      ],
    };
  };
  const howToInstruction = howTo
    ? instructions.find((item) => item.exerciseId === howTo.entry.exerciseId)
    : undefined;
  // A stopped exercise has nothing left to change: its sheet says so in place of its actions.
  const selectedStopped = selected !== null && isStopped(selected.entry);
  // A catch-up offers no swap it would turn down (Maintenance 31, the thirteenth review of round M).
  // The sheet's list is the coach's too (`entryAlternatives`): a lift held at the heaviest weight
  // here ranks first the variations that stay heavy with what you have.
  const alternatives =
    selected && selectedExercise && !selectedStopped
      ? entryAlternatives({
          profile,
          location,
          workout,
          block: selected.block,
          entry: selected.entry,
          constraints: session.constraints,
          completed: session.completed,
          history,
          now: new Date().toISOString(),
          coachRoutes,
        })
      : null;
  const selectedStarted = selected
    ? session.completed.sets.some((set) => set.entryId === selected.entry.id)
    : false;
  const editActions: EditActions | undefined =
    selected && !selectedStopped
      ? {
          canReorder: !selectedStarted,
          inSuperset: selected.block.kind !== 'straight' && !selectedStarted,
          hasWarmup: selected.entry.sets.some(
            (set) => set.kind === 'warmup' && !isDone(selected.entry.id, set.index),
          ),
          // A lift with no load keeps one warm-up set; one skipped was never done.
          canAddRamp: !(
            hasNoLoad(requireExercise(selected.entry.exerciseId)) &&
            selected.entry.sets.some(
              (set) =>
                set.kind === 'warmup' &&
                !session.completed.sets.some(
                  (done) =>
                    done.entryId === selected.entry.id &&
                    done.setIndex === set.index &&
                    done.skipped,
                ),
            )
          ),
          onAddSet: () => act({ type: 'sets', entryId: selected.entry.id, workingDelta: 1 }),
          onRemoveSet: () => act({ type: 'sets', entryId: selected.entry.id, workingDelta: -1 }),
          onAddRamp: () => act({ type: 'add-warmup', entryId: selected.entry.id }),
          onSkipWarmup: () => {
            setSelected(null);
            store.skipWarmup(selected.entry.id);
          },
          onRepRange: (reps) => act({ type: 'rep-range', entryId: selected.entry.id, reps }),
          onMoveUp: () => act({ type: 'reorder', entryId: selected.entry.id, direction: 'up' }),
          onMoveDown: () => act({ type: 'reorder', entryId: selected.entry.id, direction: 'down' }),
          onSplit: () => act({ type: 'split-superset', blockId: selected.block.id }),
        }
      : undefined;

  const blockDone = (block: WorkoutBlock) =>
    block.entries.every((entry) => entry.sets.every((set) => isDone(entry.id, set.index)));

  const title = 'Workout';
  const intro = paused ? 'Paused. Resume when you are ready.' : 'Log the set in front of you.';

  const stats = (
    <div className={styles.stats} data-testid="workout-stats">
      <div className={styles.stat}>
        <span className={styles.statLabel}>Elapsed</span>
        <span className={styles.statValue} data-testid="elapsed-clock">
          {formatClock(elapsed)}
        </span>
      </div>
      <div className={styles.stat}>
        <span className={styles.statLabel}>Left</span>
        <span className={styles.statValue} data-testid="time-left">
          ~{minutesLeft} min
        </span>
      </div>
      <div className={styles.stat}>
        <span className={styles.statLabel}>Sets</span>
        <span className={styles.statValue}>
          {progress.workingDone}/{progress.workingTotal}
        </span>
      </div>
    </div>
  );

  const setsDone = (
    <ProgressBar
      value={progress.workingDone}
      max={progress.workingTotal}
      label="Working sets done"
    />
  );

  const length = (
    <DurationSelector
      choice={workout.duration.choice}
      defaultMinutes={session.defaultEstimatedMinutes}
      onChange={(choice) => store.setDurationChoice(choice)}
      id="active-duration-select"
    />
  );

  const pause = (
    <button
      type="button"
      className={styles.pauseButton}
      onClick={() => (paused ? void store.resumeWorkout() : store.pauseWorkout())}
      data-testid="pause-toggle"
    >
      {paused ? 'Resume' : 'Pause'}
    </button>
  );

  const changed = session.lastSummary ? (
    <div className={styles.summary} role="status" data-testid="recalibration-summary">
      <span className={styles.summaryText}>{session.lastSummary.headline}</span>
      <span className={styles.summaryActions}>
        {undoAvailable(session) ? (
          <button
            type="button"
            className={styles.smallButton}
            onClick={() => {
              store.undoRecalibration().catch((error: unknown) => {
                toast.show(
                  error instanceof Error ? error.message : 'Undo could not finish',
                  'error',
                );
              });
            }}
          >
            Undo
          </button>
        ) : null}
        <button
          type="button"
          className={styles.smallButton}
          onClick={() => store.dismissSummary()}
          aria-label="Dismiss summary"
        >
          ✕
        </button>
      </span>
    </div>
  ) : null;

  const endEarly = (
    <button
      type="button"
      className={styles.endEarly}
      onClick={() => {
        setEndedEarly(true);
        setFinishing('rating');
      }}
      data-testid="end-early"
    >
      End workout early
    </button>
  );

  const coachCard = coach ? (
    <AdaptiveCoachCard
      card={coach.card}
      fatigue={coach.fatigue}
      policy={coach.policy}
      onAction={onCoachAction}
      onDismiss={(signal) => void store.dismissCoachSignal(signal)}
    />
  ) : null;

  const notSaved = saveProblem ? (
    <div
      className={styles.summary}
      role="alert"
      data-testid="save-problem"
      data-seek={knurl ? 'not-saved' : undefined}
    >
      <p className={styles.summaryText}>{saveProblem}</p>
      <div className={styles.summaryActions}>
        <button
          type="button"
          className={styles.smallButton}
          onClick={() => {
            setSaveProblem(null);
            setFinishing('rating');
          }}
          data-testid="save-retry"
        >
          Try again
        </button>
        <button
          type="button"
          className={styles.smallButton}
          onClick={() => setSaveProblem(null)}
          aria-label="Dismiss"
        >
          ×
        </button>
      </div>
    </div>
  ) : null;

  const viewing = viewingBlock ? (
    <>
      <p
        className={styles.panelNote}
        data-testid="viewing-note"
        data-seek={knurl ? 'viewing' : undefined}
      >
        Viewing {viewingBlock.label}.{' '}
        <button
          type="button"
          className={styles.linkButton}
          onClick={() => setViewingBlockId(null)}
          data-testid="back-to-current"
        >
          Back to the current set
        </button>
      </p>
      {renderBlock(viewingBlock)}
    </>
  ) : null;

  const current = currentBlock ? (
    viewingBlock ? null : (
      renderBlock(currentBlock)
    )
  ) : (
    <Card tone="accent" eyebrow="All sets done" title="Workout complete">
      <p className={styles.panelNote}>
        Every set is logged. Save the workout to write it to your history and see the summary.
      </p>
      <button
        type="button"
        className={styles.finishButton}
        onClick={() => {
          setEndedEarly(false);
          setFinishing('rating');
        }}
        data-testid="finish-workout"
      >
        Finish workout
      </button>
    </Card>
  );

  const upNext = nextBlock ? (
    <Card eyebrow="Up next" title={nextBlock.label}>
      <p className={styles.panelNote}>
        {nextBlock.entries
          .map((entry) => {
            const first = entry.sets.find((set) => set.kind === 'working');
            return first
              ? `${requireExercise(entry.exerciseId).name}: ${
                  holdById(entry.exerciseId)
                    ? `hold ${first.targetReps[0]} s`
                    : `${first.targetReps[0]}-${first.targetReps[1]} reps @ RIR ${first.targetRir}`
                }`
              : requireExercise(entry.exerciseId).name;
          })
          .join(' · ')}
      </p>
    </Card>
  ) : null;

  const wholeWorkout = (
    <details className={styles.listDetails}>
      <summary className={styles.listSummary}>Whole workout</summary>
      <ol className={styles.list} aria-label="Active workout list">
        {workout.blocks.map((block) => {
          const done = blockDone(block);
          const isNow = currentBlock?.id === block.id;
          return (
            <li
              key={block.id}
              className={styles.listRow}
              data-state={done ? 'done' : isNow ? 'current' : 'upcoming'}
              data-kind={block.kind}
            >
              <button
                type="button"
                className={styles.listButton}
                aria-pressed={viewingBlockId === block.id}
                onClick={() => setViewingBlockId(isNow ? null : block.id)}
              >
                <span className={styles.listLabel}>{block.label}</span>
                <span className={styles.listMeta}>
                  {done
                    ? 'done'
                    : isNow
                      ? 'now'
                      : `${block.rounds} ${block.kind === 'straight' ? 'sets' : 'rounds'}`}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </details>
  );

  // What a new length changed, and its undo, are said under the length, where the finger is.
  const [latest, before] = session.log;
  const byLength = (latest?.trigger === 'undo' ? before : latest)?.trigger === 'duration';

  // The same parts in both looks (docs/reports/knurl-look.md). Knurl keeps the session, its clock
  // and Pause in a strip that stays on top, and what the thumb needs at the bottom: the set in
  // front of you, or the rest. The length, and what is said once, stand under them. The rest is the
  // last thing in the page, so its clock is there wherever the page is scrolled to.
  const page = knurl ? (
    <>
      <ByTheClock over={restOver} ends={resting?.endsAt} />
      <LiveStrip>
        <div className={styles.unseen}>
          <h1>{title}</h1>
          <p>{intro}</p>
          {setsDone}
          {/* The rest's own words move into the dock as it ends, where a reader misses them. */}
          <p aria-live="polite">{restOver ? 'Rest over' : ''}</p>
        </div>
        <SessionBar
          size="strip"
          plan={sessionBar(workout, { currentId: currentBlock?.id ?? null, isDone: blockDone })}
        />
        <div className={styles.liveRow}>
          {stats}
          {pause}
        </div>
      </LiveStrip>
      {paused ? <p className={styles.pausedLine}>{intro}</p> : null}
      {byLength ? null : changed}
      {coach?.card ? coachCard : null}
      {viewing}
      {current}
      {currentBlock ? null : notSaved}
      {coach?.card ? null : coachCard}
      {upNext}
      <Card eyebrow={paused ? 'Paused' : 'Active workout'} title={workout.title}>
        {length}
        {byLength ? changed : null}
        {endEarly}
        {currentBlock ? notSaved : null}
      </Card>
      {wholeWorkout}
      {bottom.rest === null || bottom.rest === 'in-dock' ? null : restIn(bottom.rest)}
    </>
  ) : (
    <>
      <ScreenHeader title={title} intro={intro} />

      <Card tone="accent" eyebrow={paused ? 'Paused' : 'Active workout'} title={workout.title}>
        {stats}
        {setsDone}
        <div className={styles.headRow}>
          {length}
          {pause}
        </div>
        {changed}
        {endEarly}
      </Card>

      {coachCard}
      {resting ? (
        <RestTimer
          rest={resting}
          paused={paused}
          onAdjust={(delta) => store.adjustRest(delta)}
          onSkip={() => store.skipRest()}
        />
      ) : null}
      {notSaved}
      {viewing}
      {current}
      {upNext}
      {wholeWorkout}
    </>
  );

  return (
    <>
      {page}

      <HowToSheet
        exercise={howTo ? requireExercise(howTo.entry.exerciseId) : null}
        onClose={() => setHowTo(null)}
        own={howToInstruction}
      />

      <ExerciseDetailSheet
        exercise={selectedExercise}
        onClose={() => setSelected(null)}
        targetNotes={selected && !selectedStopped ? targetNotes(selected.entry) : undefined}
        availableEquipment={context.availableEquipment}
        alternatives={alternatives}
        stoppedNote={
          selected && selectedStopped
            ? stoppedNote(
                workout.blocks,
                selected.entry,
                new Set(
                  session.completed.sets
                    .filter((set) => !set.skipped)
                    .map((set) => `${set.entryId}:${set.setIndex}`),
                ),
              )
            : undefined
        }
        sessionActions={
          selected && !selectedStopped
            ? {
                pinned: selected.entry.pinned,
                onPin: () =>
                  act({ type: 'pin', entryId: selected.entry.id, pinned: !selected.entry.pinned }),
                onBusy: () => act({ type: 'equipment-busy', entryId: selected.entry.id }),
                onUncomfortable: () => act({ type: 'uncomfortable', entryId: selected.entry.id }),
                onSkip: () => act({ type: 'skip', entryId: selected.entry.id }),
                skipDisabledReason: skipReasonFor(selected.entry),
                busyDisabledReason: busyReasonFor(selected.entry),
                onPain: (joint) => act({ type: 'pain', entryId: selected.entry.id, joint }),
                onUseAlternative: (exerciseId, keep) => {
                  const entryId = selected.entry.id;
                  setSelected(null);
                  store.swapExercise(entryId, exerciseId, keep).catch((error: unknown) => {
                    toast.show(
                      error instanceof Error ? error.message : 'The swap could not be kept',
                      'error',
                    );
                  });
                },
                keepInPlaceOf: (
                  getExercise(planOwnExercise(workout.blocks, selected.entry)) ??
                  requireExercise(selected.entry.exerciseId)
                ).name,
              }
            : undefined
        }
        editActions={editActions}
        maxAction={
          selected &&
          selectedExercise &&
          startRatio(selectedExercise) !== null &&
          !isHold(selectedExercise)
            ? {
                line: (() => {
                  const saved = strengthMaxes.maxes[selectedExercise.id];
                  return saved
                    ? `${Math.round(enteredE1rm(saved))} ${saved.units}, entered ${new Date(saved.enteredAt).toLocaleDateString()}.`
                    : 'None entered. The target comes from your logged sets.';
                })(),
                label: strengthMaxes.maxes[selectedExercise.id]
                  ? 'Update your max'
                  : 'Enter your max',
                onOpen: () => {
                  setMaxOffer(false);
                  setMaxFor(selected);
                  setSelected(null);
                },
              }
            : undefined
        }
      />

      {maxFor ? (
        <MaxSheet
          key={maxFor.entry.id}
          exercise={requireExercise(maxFor.entry.exerciseId)}
          entry={maxFor.entry}
          units={units}
          open
          offer={maxOffer}
          onClose={() => setMaxFor(null)}
        />
      ) : null}

      <ReadinessSheet
        key={session.constraints.readiness ? 'set' : 'unset'}
        open={checkingIn}
        initial={session.constraints.readiness}
        lifeMirror={lifeMirror}
        lifeMirrorOn={lifeMirrorOn}
        onClose={() => setCheckingIn(false)}
        onSubmit={(next) => {
          setCheckingIn(false);
          void store.recalibrate({ type: 'readiness', readiness: next });
        }}
      />

      <RatingSheet
        open={finishing === 'rating'}
        endedEarly={endedEarly}
        onClose={() => setFinishing('idle')}
        onSave={(rating) => void finish(rating)}
        onDiscard={() => setFinishing('discard')}
      />
      <Sheet
        open={finishing === 'discard'}
        title="Discard this workout?"
        onClose={() => setFinishing('rating')}
        footer={
          <div className={styles.ratingActions}>
            <Button
              variant="secondary"
              onClick={() => setFinishing('rating')}
              data-testid="discard-cancel"
            >
              Keep workout
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setFinishing('idle');
                store.discardWorkout();
                toast.show('Workout discarded · nothing was saved', 'success');
              }}
              data-testid="discard-confirm"
            >
              Discard workout
            </Button>
          </div>
        }
      >
        <p className={styles.panelNote}>
          Nothing from this session will be saved: no sets, no records, no progress. This cannot be
          undone.
        </p>
      </Sheet>
    </>
  );
}
