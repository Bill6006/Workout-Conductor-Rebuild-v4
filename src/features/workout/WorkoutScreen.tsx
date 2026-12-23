import { routeHref } from '../../app/navigation';
import { Button } from '../../components/Button/Button';
import { Card } from '../../components/Card/Card';
import { Dock } from '../../components/Dock/Dock';
import { ScreenHeader } from '../../components/Screen/Screen';
import { sessionBar } from '../../components/SessionBar/barPlan';
import { useLook } from '../../core/look/useLook';
import { useAppStore } from '../../core/state/useAppStore';
import { durationLabel } from '../../engine/duration/duration';
import { REST_TODAY, illnessOf } from '../../engine/readiness/checkIn';
import { useTodayWorkout } from '../today/useTodayWorkout';
import { ActiveWorkoutScreen } from './ActiveWorkoutScreen';
import { WorkoutCompletion } from './WorkoutCompletion';
import styles from './WorkoutScreen.module.css';

/** Preview before the start, the active workout while training, the summary after. */
export function WorkoutScreen() {
  const store = useAppStore();
  const today = useTodayWorkout();
  const knurl = useLook() === 'knurl';

  if (!today) {
    return (
      <>
        <ScreenHeader title="Workout" intro="Finish setup on Today to get a workout." />
        <Card eyebrow="Setup" title="No workout yet">
          <p className={styles.meta}>
            <a href={routeHref('today')}>Open Today</a> to finish setup.
          </p>
        </Card>
      </>
    );
  }

  const { session } = today;
  if (session.status === 'active' || session.status === 'paused') return <ActiveWorkoutScreen />;
  if (session.status === 'completed')
    return <WorkoutCompletion session={session} units={today.profile.units} />;
  // A fever or aches all over (Maintenance 33): a rest day here too, as on Today, with nothing to
  // start; the plan is kept, so a check-in changed back gives it again.
  const resting = illnessOf(session.constraints.readiness) === 'body';
  // In Knurl the list is the session standing on end: a plate for each part, as on Today's bar.
  const plates = knurl ? sessionBar(today.workout).plates : null;
  const start = (
    <Button variant="primary" onClick={() => store.startWorkout()} data-testid="start-workout">
      Start Workout
    </Button>
  );

  return (
    <>
      <ScreenHeader
        title="Workout"
        intro="One unmistakable current set, fast logging, and calm recalibration. Start when you are at the first station."
      />
      <Card eyebrow="Active workout list" title={today.workout.title}>
        <p className={styles.meta}>
          {durationLabel(today.workout.duration.choice, today.defaultEstimatedMinutes)} · about{' '}
          {today.workout.duration.estimatedMinutes} min · {today.location?.name ?? 'no place set'}
        </p>
        {session.lastSummary ? (
          <p className={styles.meta} role="status">
            {session.lastSummary.headline}
          </p>
        ) : null}
        <ol className={`${styles.list} ${styles.stand}`} aria-label="Active workout list">
          {today.workout.blocks.map((block, index) => {
            const plate = plates?.[index];
            return (
              <li key={block.id} className={styles.row} data-kind={block.kind}>
                {plate ? (
                  <span
                    className={styles.plate}
                    data-state={plate.state}
                    style={{
                      width: `${plate.height * 100}%`,
                      minHeight: Math.round(Math.max(54, plate.share * 3.4)),
                    }}
                    aria-hidden="true"
                  >
                    {plate.number}
                  </span>
                ) : null}
                <span className={styles.rowLabel}>{block.label}</span>
                <span className={styles.rowMeta}>
                  {block.kind === 'straight' ? `${block.rounds} sets` : `${block.rounds} rounds`}
                </span>
              </li>
            );
          })}
        </ol>
        {resting ? (
          <p className={styles.meta} role="status" data-testid="rest-today">
            {REST_TODAY} <a href={routeHref('today')}>Update check-in</a> on Today.
          </p>
        ) : knurl ? null : (
          start
        )}
        <p className={styles.meta}>
          Change the length, swap, pin, or skip an exercise on{' '}
          <a href={routeHref('today')}>Today</a> or here once started.
        </p>
      </Card>

      <Card eyebrow="Recalibration engine" title="What changed this session">
        {session.log.length === 0 ? (
          <p className={styles.meta}>
            No recalibrations yet. Every change to the workout is routed through one engine and
            listed here with its scope and how long it took.
          </p>
        ) : (
          <ol className={styles.list} aria-label="Recalibration log" data-testid="calibration-log">
            {/* A change's time and trigger key it; its place keeps two from one moment apart. */}
            {session.log.map((item, index) => (
              <li key={`${index}-${item.at}-${item.trigger}`} className={styles.row}>
                <span className={styles.rowLabel}>{item.headline}</span>
                <span className={styles.rowMeta}>
                  {item.label} · {item.scope} · {item.durationMs} ms
                </span>
              </li>
            ))}
          </ol>
        )}
      </Card>
      {knurl && !resting ? <Dock className={styles.dock}>{start}</Dock> : null}
    </>
  );
}
