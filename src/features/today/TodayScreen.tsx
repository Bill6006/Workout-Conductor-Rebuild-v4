import { useState } from 'react';
import { routeHref, sectionHref } from '../../app/navigation';
import { getExercise, requireExercise } from '../../catalog/exercises/catalog';
import { useToast } from '../../components/Toast/useToast';
import { AdaptiveCoachCard } from '../../components/AdaptiveCoach/AdaptiveCoachCard';
import { Card } from '../../components/Card/Card';
import { ExerciseDetailSheet } from '../../components/ExerciseDetail/ExerciseDetailSheet';
import { FactList } from '../../components/FactList/FactList';
import { ScreenHeader } from '../../components/Screen/Screen';
import { useLook } from '../../core/look/useLook';
import { undoAvailable } from '../../core/state/session';
import { useAppState, useAppSelector, useAppStore } from '../../core/state/useAppStore';
import { formatDayLabel, useNow } from '../../core/time/clock';
import { localWeekday } from '../../core/time/localDate';
import { entryAlternatives } from '../../engine/alternatives/entryAlternatives';
import { standsIn } from '../../engine/planning/attendance';
import { REST_TODAY, illnessOf } from '../../engine/readiness/checkIn';
import type { RecalibrationTrigger } from '../../engine/recalibration/types';
import {
  isStopped,
  planOwnExercise,
  type WorkoutBlock,
  type WorkoutEntry,
} from '../../engine/workout/types';
import { stoppedNote } from '../../engine/workout/setText';
import type { CoachAction, CoachSignal } from '../../engine/coach/coachConductor';
import { useCoach } from '../coach/useCoach';
import { GOAL_OPTIONS, labelFor, styleLabel } from '../profile/labels';
import { LocationSheet } from './LocationSheet';
import { ReadinessSheet } from './ReadinessSheet';
import { useLifeMirrorPrefill } from './useLifeMirrorPrefill';
import { WorkoutPreviewCard } from './WorkoutPreviewCard';
import { dayNoteOf } from './dayNote';
import { longerWords, useLongerOffer } from './useLongerOffer';
import { PhysiqueDay } from '../profile/PhysiqueDay';
import { usePhysiqueAhead } from '../profile/usePhysiqueAhead';
import { physiqueEmphasis } from '../../engine/volume/physique';
import { doneKeys } from '../../core/state/session';
import { postponeRefusal, postponeRefusalText } from '../../engine/workout/sequence';
import styles from './TodayScreen.module.css';
import { useTodayWorkout } from './useTodayWorkout';

/** What the Equipment busy button says when it is off on Today (Maintenance 25). */
function busyReason(refusal: ReturnType<typeof postponeRefusal>): string | null {
  return refusal ? postponeRefusalText(refusal, 'today') : null;
}

interface Selection {
  entry: WorkoutEntry;
  block: WorkoutBlock;
}

function clockLabel(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function TodayScreen() {
  const state = useAppState();
  const store = useAppStore();
  const toast = useToast();
  const now = useNow();
  const today = useTodayWorkout();
  const [selected, setSelected] = useState<Selection | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);
  // Item 48: today's Life Mirror check-in, read as the check-in opens with nothing told today
  // (the review of item 48: a check-in told stands over it, so nothing is read for it).
  const lifeMirror = useLifeMirrorPrefill(checkingIn && !today?.session.constraints.readiness);
  const lifeMirrorOn = useAppSelector((state) => state.lifeMirrorLink.on);
  const [choosingPlace, setChoosingPlace] = useState(false);
  const coach = useCoach();
  const knurl = useLook() === 'knurl';
  // "Longer would help" beside the length control (Maintenance 34).
  const longer = useLongerOffer();
  // Where the Physique Goal is expected to change the week ahead (docs/research/physique-clarity.md).
  const physiqueWeek = usePhysiqueAhead();
  const history = useAppSelector((state) => state.history);
  const coachRoutes = useAppSelector((state) => state.coachRoutes);
  const hasBarcode = useAppSelector((state) =>
    state.barcodes.some((item) => item.locationId === state.profile?.currentLocationId),
  );

  if (!today) {
    return (
      <>
        <ScreenHeader title="Today" intro={formatDayLabel(now)} />
        <Card eyebrow="Setup" title="No profile yet">
          <p className={styles.body}>
            {state.error ?? 'Finish setup to see your workout.'}{' '}
            <a href={routeHref('onboarding')}>Open setup</a>
          </p>
        </Card>
      </>
    );
  }

  const { profile, location, workout, session, defaultEstimatedMinutes, context } = today;
  const selectedExercise = selected ? requireExercise(selected.entry.exerciseId) : null;
  const logged: ReadonlySet<string> = new Set(
    session.completed.sets
      .filter((set) => !set.skipped)
      .map((set) => `${set.entryId}:${set.setIndex}`),
  );
  // Every set done or skipped, as the engine counts them.
  const done = doneKeys(session.completed);
  // A stopped exercise has nothing left to change: its sheet says so in place of its actions.
  const selectedStopped = selected !== null && isStopped(selected.entry);
  // A catch-up offers no swap it would turn down (Maintenance 31, the thirteenth review of round M).
  // The sheet's list is the coach's too (`entryAlternatives`): a harder variation it offers is here.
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

  // Every session-only action closes the sheet and runs through the one Recalibration Engine.
  const act = (trigger: RecalibrationTrigger) => {
    setSelected(null);
    if (trigger.type === 'skip') {
      // With logged sets the store trims the exercise instead of asking the engine to remove it.
      void store.skipExercise(trigger.entryId).catch(() => undefined);
      return;
    }
    void store.recalibrate(trigger);
  };

  // Coach actions are taps the user makes; the card never applies anything itself.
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
        // The sheet lives on the workout screen: go there and have it open.
        store.requestFinish();
        window.location.hash = routeHref('workout');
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
        // watch found falling (Maintenance 36); the profile save rebuilds the plan.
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
  const readiness = session.constraints.readiness;
  // A fever or aches all over (Maintenance 33): a rest day, nothing to start; the plan is kept, so
  // a check-in changed back gives it again.
  const resting = session.status === 'preview' && illnessOf(readiness) === 'body';
  const nowIso = new Date(now).toISOString();
  const weekday = localWeekday(nowIso);
  const ticked = profile.schedule.availableDays.includes(weekday);
  const own = !ticked && standsIn(profile, state.readHistory, nowIso, state.learnedResets);
  const note = dayNoteOf(session, ticked, own ? weekday : null);

  const coachCard = coach ? (
    <AdaptiveCoachCard
      card={coach.card}
      fatigue={coach.fatigue}
      policy={coach.policy}
      onAction={onCoachAction}
      onDismiss={(signal) => void store.dismissCoachSignal(signal)}
    />
  ) : null;

  const checkInCard = (
    <Card eyebrow="Readiness" title={readiness ? 'Checked in for today' : 'Quick check-in'}>
      <p className={styles.body} data-testid="readiness-summary">
        {readiness
          ? `Energy ${readiness.energy}/5 · soreness ${readiness.soreness}/5 · sleep ${readiness.sleep}/5 · motivation ${readiness.motivation}/5${readiness.stress !== undefined ? ` · stress ${readiness.stress}/5` : ''}${readiness.mood !== undefined ? ` · mood ${readiness.mood}/5` : ''}${illnessOf(readiness) === 'head' ? ' · head cold' : illnessOf(readiness) === 'body' ? ' · fever or aches' : ''}${readiness.jointDiscomfort.length ? ` · ${readiness.jointDiscomfort.join(', ')} discomfort` : ''}${readiness.timePressure ? ' · short on time' : ''}.`
          : 'Thirty seconds on how you feel, your joints and your time. Low answers change what the app expects of your first sets; a cold, a sore joint or little time change the plan.'}
        {coach ? ` Fatigue ${coach.fatigue.level}: ${coach.fatigue.evidence[0]}` : ''}
      </p>
      <button
        type="button"
        className={styles.link}
        onClick={() => setCheckingIn(true)}
        data-testid="readiness-open"
      >
        {readiness ? 'Update check-in' : 'Check in'}
      </button>
    </Card>
  );

  const profileCard = (
    <Card eyebrow="Your profile" title="What the conductor knows">
      <FactList
        items={[
          { label: 'Goal', value: labelFor(GOAL_OPTIONS, profile.goals.primary) },
          { label: 'Style', value: styleLabel(profile) },
          {
            label: 'Schedule',
            value: `${profile.schedule.weeklyFrequency} × ${profile.schedule.typicalDurationMinutes} min per week`,
          },
          { label: 'History', value: `${state.history.length} logged workouts` },
        ]}
      />
      <a className={styles.link} href={routeHref('settings')}>
        Edit in Settings
      </a>
    </Card>
  );

  return (
    <>
      <ScreenHeader title="Today" intro={formatDayLabel(now)} />

      <WorkoutPreviewCard
        beforeSession={
          knurl ? (
            <>
              {coachCard}
              {checkInCard}
            </>
          ) : null
        }
        afterSession={knurl ? profileCard : null}
        workout={workout}
        logged={logged}
        done={done}
        defaultEstimatedMinutes={defaultEstimatedMinutes}
        location={location}
        onChangeLocation={() => setChoosingPlace(true)}
        onSelect={(entry, block) => setSelected({ entry, block })}
        onDurationChange={(choice) => store.setDurationChoice(choice)}
        summary={session.lastSummary}
        changes={session.lastChanges}
        canUndo={undoAvailable(session)}
        onUndo={() => {
          store.undoRecalibration().catch((error: unknown) => {
            toast.show(error instanceof Error ? error.message : 'Undo could not finish', 'error');
          });
        }}
        onDismissSummary={() => store.dismissSummary()}
        endBy={{
          on: session.constraints.endBy !== null,
          label: clockLabel(session.constraints.endBy),
        }}
        onEndByChange={(on) => void store.setEndBy(on)}
        sessionStatus={session.status}
        onStart={() => {
          if (session.status === 'preview') store.startWorkout();
          window.location.hash = routeHref('workout');
        }}
        onShowBarcode={hasBarcode ? () => store.openBarcodeSheet() : undefined}
        restToday={resting}
        emphasis={physiqueEmphasis(profile)}
        physique={<PhysiqueDay profile={profile} week={physiqueWeek} />}
        longer={
          longer && session.status === 'preview'
            ? {
                ...longerWords(longer),
                onTake: () => {
                  store.takeLonger(longer).catch((error: unknown) => {
                    toast.show(
                      error instanceof Error ? error.message : 'The length could not change',
                      'error',
                    );
                  });
                },
                onDecline: () => {
                  store.declineLonger(longer).catch((error: unknown) => {
                    toast.show(
                      error instanceof Error ? error.message : 'Not now could not be kept',
                      'error',
                    );
                  });
                },
              }
            : null
        }
        dayNote={
          resting
            ? {
                text: REST_TODAY,
                actionLabel: 'Update check-in',
                onAction: () => setCheckingIn(true),
              }
            : note
              ? { text: note.text }
              : null
        }
      />

      {knurl ? null : coachCard}

      {knurl ? null : checkInCard}

      <LocationSheet open={choosingPlace} onClose={() => setChoosingPlace(false)} />

      <ReadinessSheet
        key={readiness ? 'set' : 'unset'}
        open={checkingIn}
        initial={readiness}
        lifeMirror={lifeMirror}
        lifeMirrorOn={lifeMirrorOn}
        onClose={() => setCheckingIn(false)}
        onSubmit={(next) => {
          setCheckingIn(false);
          void store.recalibrate({ type: 'readiness', readiness: next });
        }}
      />

      {knurl ? null : profileCard}

      <ExerciseDetailSheet
        exercise={selectedExercise}
        onClose={() => setSelected(null)}
        availableEquipment={context.availableEquipment}
        alternatives={alternatives}
        stoppedNote={
          selected && selectedStopped
            ? stoppedNote(workout.blocks, selected.entry, logged)
            : undefined
        }
        sessionActions={
          selected && !selectedStopped
            ? {
                pinned: selected.entry.pinned,
                onPin: () =>
                  act({ type: 'pin', entryId: selected.entry.id, pinned: !selected.entry.pinned }),
                onBusy: () => act({ type: 'equipment-busy', entryId: selected.entry.id }),
                // Moved behind the next exercise with a set to do (Maintenance 25), by the
                // engine's own rule.
                busyDisabledReason: busyReason(
                  postponeRefusal(
                    workout,
                    selected.entry.id,
                    (entryId, index) => done.has(`${entryId}:${index}`),
                    state.session?.constraints.postponed,
                  ),
                ),
                onUncomfortable: () => act({ type: 'uncomfortable', entryId: selected.entry.id }),
                onSkip: () => act({ type: 'skip', entryId: selected.entry.id }),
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
      />
    </>
  );
}
