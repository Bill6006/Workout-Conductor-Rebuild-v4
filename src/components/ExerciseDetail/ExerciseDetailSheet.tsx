import { useState } from 'react';
import { exerciseEquipmentLabel } from '../../catalog/exercises/catalog';
import {
  JOINTS,
  isHold,
  type CatalogExercise,
  type Joint,
} from '../../catalog/exercises/exerciseSchema';
import { movementPatternName } from '../../catalog/movementPatterns/movementPatterns';
import { muscleName } from '../../catalog/muscles/muscles';
import { SWAP_WEEKS } from '../../engine/planning/lastingSwaps';
import { PAIN_GATE_LINE } from '../../engine/readiness/checkIn';
import type { AlternativeResult } from '../../engine/alternatives/rankAlternatives';
import { useLook } from '../../core/look/useLook';
import { useOwnDemonstration } from '../../features/library/useOwnDemonstration';
import { ChoiceGroup } from '../Form/ChoiceGroup';
import { Toggle } from '../Form/Toggle';
import { Sheet } from '../Sheet/Sheet';
import styles from './ExerciseDetail.module.css';
import { ExerciseDemo, ExerciseThumb } from './ExerciseMedia';
import { ExerciseTeaching } from './ExerciseTeaching';
import { SheetJumps } from './SheetJumps';
import { keyedLines } from '../../core/screen/keyedLines';

export interface PreferenceControls {
  preferred: boolean;
  disliked: boolean;
  onPrefer: () => void;
  onDislike: () => void;
}

/**
 * Actions for an exercise in today's workout; none touch the saved profile. Only a swap kept
 * for a few weeks is saved, as a lasting swap the Plan tab shows and can stop.
 */
export interface SessionActions {
  pinned: boolean;
  onPin: () => void;
  onBusy: () => void;
  /**
   * When set, Equipment busy is greyed out and this says why (Maintenance 25): the exercise is
   * the last one left to do, so there is nothing to move it behind.
   */
  busyDisabledReason?: string | null;
  onUncomfortable: () => void;
  onSkip: () => void;
  /** When set, Skip today is greyed out and this says why. */
  skipDisabledReason?: string | null;
  onPain: (joint: Joint) => void;
  /** `keep`: use it in place of the plan's own exercise for the next few weeks, wherever it fits. */
  onUseAlternative: (exerciseId: string, keep: boolean) => void;
  /** The plan's own exercise a kept swap takes the place of: this one, or the one it was swapped in for. */
  keepInPlaceOf: string;
}

/** Set and order edits for an exercise in the active workout; each runs through the engine. */
export interface EditActions {
  canReorder: boolean;
  inSuperset: boolean;
  hasWarmup: boolean;
  /** False for a lift with no load that has its one warm-up set already. */
  canAddRamp: boolean;
  onAddSet: () => void;
  onRemoveSet: () => void;
  onAddRamp: () => void;
  onSkipWarmup: () => void;
  onRepRange: (reps: [number, number]) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onSplit: () => void;
}

/**
 * Why today's target is what it is, for an exercise in the active workout (Maintenance 25, item 7:
 * moved here from the card's How to, which now teaches the exercise and nothing else).
 */
export interface TargetNotes {
  /** Last time's best working set, or null with no history. */
  lastTime: string | null;
  /** The engine's reasons for the target, then the effort and rest lines. */
  why: readonly string[];
}

/** The lifter's own max for this lift: what is saved, and the way to enter or update it. */
export interface MaxAction {
  /** "216 lb, entered Sep 18" or that none is saved. */
  line: string;
  label: string;
  onOpen: () => void;
}

interface ExerciseDetailSheetProps {
  exercise: CatalogExercise | null;
  onClose: () => void;
  availableEquipment?: ReadonlySet<string>;
  alternatives?: AlternativeResult | null;
  preference?: PreferenceControls;
  sessionActions?: SessionActions;
  editActions?: EditActions;
  maxAction?: MaxAction;
  targetNotes?: TargetNotes;
  /** Set for an exercise that has stopped: said in place of the session's actions. */
  stoppedNote?: string;
}

const ROLE_LABELS: Record<CatalogExercise['defaultRole'], string> = {
  'primary-strength': 'Primary strength',
  'secondary-strength': 'Secondary strength',
  'primary-hypertrophy': 'Primary hypertrophy',
  'secondary-hypertrophy': 'Secondary hypertrophy',
  isolation: 'Isolation',
  specialization: 'Specialization',
  corrective: 'Corrective',
  'warm-up': 'Warm-up',
  finisher: 'Finisher',
};

function repRangeLabel(exercise: CatalogExercise): string {
  const { strength, hypertrophy } = exercise.repRanges;
  // A hold's range is seconds: it starts at the first and grows toward the second.
  if (isHold(exercise)) return `${hypertrophy[0]}-${hypertrophy[1]} s`;
  const parts = [`${hypertrophy[0]}-${hypertrophy[1]} hypertrophy`];
  if (strength) parts.unshift(`${strength[0]}-${strength[1]} strength`);
  return parts.join(' · ');
}

function jointName(joint: Joint): string {
  const words = joint.replace('-', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const JOINT_OPTIONS = JOINTS.map((joint) => ({ value: joint, label: jointName(joint) }));

export function ExerciseDetailSheet({
  exercise,
  onClose,
  availableEquipment,
  alternatives,
  preference,
  sessionActions,
  editActions,
  maxAction,
  targetNotes,
  stoppedNote,
}: ExerciseDetailSheetProps) {
  const knurl = useLook() === 'knurl';
  const [painJoint, setPainJoint] = useState<Joint>('shoulder');
  // The keep-for-weeks switch belongs to the exercise it was turned on for.
  const [keepFor, setKeepFor] = useState<string | null>(null);
  const [repLow, setRepLow] = useState('');
  const [repHigh, setRepHigh] = useState('');
  // Shut, it keeps reading the exercise it last showed, so it opens on the picture the lifter has
  // now (the eleventh pass of item 50).
  const [last, setLast] = useState(exercise?.id ?? '');
  if (exercise && exercise.id !== last) setLast(exercise.id);
  const own = useOwnDemonstration(exercise?.id ?? last);
  // Closed, the switch goes back off: it is never carried to the next time the sheet opens.
  if (!exercise && keepFor !== null) setKeepFor(null);
  if (!exercise) return null;

  const traits = [
    exercise.compound ? 'Compound' : 'Isolation',
    exercise.unilateral ? 'One side at a time' : null,
    exercise.dropSetSafe ? 'Drop-set safe' : 'No drop sets',
    exercise.supersetFriendly ? 'Superset friendly' : 'Keep it solo',
    `Warm-up: ${exercise.warmup}`,
    exercise.barWeight ? `Bar ${exercise.barWeight.lb} lb / ${exercise.barWeight.kg} kg` : null,
    `Setup ~${exercise.setupSeconds}s`,
  ].filter((trait): trait is string => Boolean(trait));

  const demo = (
    <ExerciseDemo
      key={exercise.id}
      exercise={exercise}
      customMedia={own.media}
      onPickFile={own.pick}
      onRemove={own.remove}
      busy={own.busy}
    />
  );

  const muscles = (
    <div className={styles.chips} aria-label="Muscles">
      {exercise.primaryMuscles.map((muscle) => (
        <span key={muscle} className={`${styles.chip} ${styles.chipPrimary}`}>
          {muscleName(muscle)}
        </span>
      ))}
      {exercise.secondaryMuscles.map((muscle) => (
        <span key={muscle} className={styles.chip}>
          {muscleName(muscle)}
        </span>
      ))}
    </div>
  );

  const facts = (
    <dl className={styles.facts}>
      <dt>Pattern</dt>
      <dd>{movementPatternName(exercise.movementPattern)}</dd>
      <dt>Equipment</dt>
      <dd>{exerciseEquipmentLabel(exercise, availableEquipment)}</dd>
      <dt>Role</dt>
      <dd>{ROLE_LABELS[exercise.defaultRole]}</dd>
      <dt>{isHold(exercise) ? 'Seconds' : 'Reps'}</dt>
      <dd>{repRangeLabel(exercise)}</dd>
      <dt>Difficulty</dt>
      <dd>{exercise.difficulty}</dd>
    </dl>
  );

  const traitChips = (
    <div className={styles.chips} aria-label="Traits">
      {traits.map((trait) => (
        <span key={trait} className={styles.chip}>
          {trait}
        </span>
      ))}
      {exercise.limitationFlags.map((flag) => (
        <span key={flag} className={`${styles.chip} ${styles.chipWarn}`}>
          {flag.replace(/-/g, ' ')}
        </span>
      ))}
    </div>
  );

  const preferences = preference ? (
    <div className={styles.prefRow}>
      <button
        type="button"
        className={styles.prefButton}
        aria-pressed={preference.preferred}
        onClick={preference.onPrefer}
      >
        {preference.preferred ? 'Preferred ✓' : 'Prefer'}
      </button>
      <button
        type="button"
        className={styles.prefButton}
        aria-pressed={preference.disliked}
        onClick={preference.onDislike}
      >
        {preference.disliked ? 'Disliked ✓' : 'Dislike'}
      </button>
    </div>
  ) : null;

  const stopped = stoppedNote ? (
    <section className={styles.section} aria-label="This session">
      <h3 className={styles.sectionTitle}>This session only</h3>
      <p className={styles.text} data-testid="stopped-note">
        {stoppedNote}
      </p>
    </section>
  ) : null;

  const session = sessionActions ? (
    <section className={styles.section} aria-label="This session">
      <h3 className={styles.sectionTitle}>This session only</h3>
      <p className={styles.text}>
        Each change recalibrates just what it touches. Your saved profile and place stay as they
        are.
      </p>
      <div className={styles.actionGrid}>
        <button
          type="button"
          className={styles.actionButton}
          aria-pressed={sessionActions.pinned}
          onClick={sessionActions.onPin}
        >
          {sessionActions.pinned ? 'Pinned ✓' : 'Pin'}
        </button>
        <button
          type="button"
          className={styles.actionButton}
          onClick={sessionActions.onBusy}
          disabled={Boolean(sessionActions.busyDisabledReason)}
          data-testid="equipment-busy"
        >
          Equipment busy
        </button>
        <button
          type="button"
          className={styles.actionButton}
          onClick={sessionActions.onUncomfortable}
        >
          Uncomfortable
        </button>
        <button
          type="button"
          className={styles.actionButton}
          onClick={sessionActions.onSkip}
          disabled={Boolean(sessionActions.skipDisabledReason)}
          data-testid="skip-today"
        >
          Skip today
        </button>
      </div>
      {sessionActions.skipDisabledReason ? (
        <p className={styles.text} data-testid="skip-reason">
          {sessionActions.skipDisabledReason}
        </p>
      ) : sessionActions.busyDisabledReason ? (
        <p className={styles.text} data-testid="busy-reason">
          {sessionActions.busyDisabledReason}
        </p>
      ) : null}
      {knurl ? (
        <>
          <h3 className={styles.sectionTitle}>Does something hurt?</h3>
          <ChoiceGroup
            label="Which joint hurts?"
            value={painJoint}
            options={JOINT_OPTIONS}
            onChange={setPainJoint}
            layout="four"
            compact
          />
          <button
            type="button"
            className={styles.protect}
            onClick={() => sessionActions.onPain(painJoint)}
          >
            Hurts, protect it
          </button>
        </>
      ) : (
        <div className={styles.painRow}>
          <select
            aria-label="Which joint hurts?"
            value={painJoint}
            onChange={(event) => setPainJoint(event.target.value as Joint)}
          >
            {JOINTS.map((joint) => (
              <option key={joint} value={joint}>
                {jointName(joint)}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={styles.actionButton}
            onClick={() => sessionActions.onPain(painJoint)}
          >
            Hurts, protect it
          </button>
        </div>
      )}
      <p className={styles.text} data-testid="pain-gate">
        {PAIN_GATE_LINE}
      </p>
    </section>
  ) : null;

  const target = targetNotes ? (
    <section className={styles.section} aria-label="Today's target">
      <h3 className={styles.sectionTitle}>Why this target</h3>
      {targetNotes.lastTime ? (
        <p className={styles.text} data-testid="last-time">
          {targetNotes.lastTime}
        </p>
      ) : null}
      <ul className={styles.list} data-testid="progression-evidence">
        {keyedLines(targetNotes.why).map(({ key, line }) => (
          <li key={key}>{line}</li>
        ))}
      </ul>
    </section>
  ) : null;

  const max = maxAction ? (
    <section className={styles.section} aria-label="Your max">
      <h3 className={styles.sectionTitle}>Your max</h3>
      <p className={styles.text} data-testid="max-line">
        {maxAction.line}
      </p>
      <div className={styles.actionGrid}>
        <button
          type="button"
          className={styles.actionButton}
          onClick={maxAction.onOpen}
          data-testid="edit-max"
        >
          {maxAction.label}
        </button>
      </div>
    </section>
  ) : null;

  const setsAndOrder = editActions ? (
    <section className={styles.section} aria-label="Sets and order">
      <h3 className={styles.sectionTitle}>Sets and order</h3>
      <div className={styles.actionGrid}>
        <button type="button" className={styles.actionButton} onClick={editActions.onAddSet}>
          + Working set
        </button>
        <button type="button" className={styles.actionButton} onClick={editActions.onRemoveSet}>
          − Working set
        </button>
        {editActions.canAddRamp ? (
          <button type="button" className={styles.actionButton} onClick={editActions.onAddRamp}>
            + Ramp set
          </button>
        ) : null}
        {editActions.hasWarmup ? (
          <button type="button" className={styles.actionButton} onClick={editActions.onSkipWarmup}>
            Skip warm-up sets
          </button>
        ) : null}
        {editActions.canReorder ? (
          <>
            <button type="button" className={styles.actionButton} onClick={editActions.onMoveUp}>
              Move up
            </button>
            <button type="button" className={styles.actionButton} onClick={editActions.onMoveDown}>
              Move down
            </button>
          </>
        ) : null}
        {editActions.inSuperset ? (
          <button type="button" className={styles.actionButton} onClick={editActions.onSplit}>
            Split superset
          </button>
        ) : null}
      </div>
      <div className={styles.painRow}>
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={120}
          placeholder="low"
          aria-label={isHold(exercise) ? 'Seconds low' : 'Rep range low'}
          value={repLow}
          onChange={(event) => setRepLow(event.target.value)}
        />
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={120}
          placeholder="high"
          aria-label={isHold(exercise) ? 'Seconds high' : 'Rep range high'}
          value={repHigh}
          onChange={(event) => setRepHigh(event.target.value)}
        />
        <button
          type="button"
          className={styles.actionButton}
          disabled={repLow === '' || repHigh === ''}
          onClick={() => editActions.onRepRange([Number(repLow), Number(repHigh)])}
        >
          {isHold(exercise) ? 'Set seconds' : 'Set reps'}
        </button>
      </div>
    </section>
  ) : null;

  const swaps = alternatives ? (
    <section className={styles.section} aria-label="Alternatives">
      <h3 className={styles.sectionTitle}>Alternatives, best match first</h3>
      <p className={styles.text}>
        Ranked by muscles, pattern, role, equipment here, your limitations, what you have done, this
        week's load, and any joint that hurts today.
        {sessionActions
          ? ' Use one to swap only this exercise; the rest of the workout stays put.'
          : ''}
      </p>
      {sessionActions && exercise && alternatives.candidates.length > 0 ? (
        <Toggle
          label={`Keep it for the next ${SWAP_WEEKS} weeks`}
          description={`Where it fits, the plan picks it in place of ${sessionActions.keepInPlaceOf} until then.`}
          checked={keepFor === exercise.id}
          onChange={(on) => setKeepFor(on ? exercise.id : null)}
        />
      ) : null}
      {alternatives.candidates.length === 0 ? (
        <p className={styles.empty}>{alternatives.emptyReason}</p>
      ) : (
        <ol className={styles.alternatives}>
          {alternatives.candidates.map((candidate) => (
            <li key={candidate.exercise.id} className={styles.alternative}>
              <ExerciseThumb exercise={candidate.exercise} />
              <div className={styles.alternativeBody}>
                <div className={styles.alternativeHead}>
                  <span className={styles.alternativeName}>{candidate.exercise.name}</span>
                  <span className={styles.score}>{candidate.score}</span>
                </div>
                <span className={styles.alternativeMeta} data-testid="alternative-reasons">
                  {candidate.reasons.join(' · ')}
                </span>
                <span className={styles.alternativeMeta}>
                  {candidate.keyDifference} · {candidate.equipment} · ~{candidate.setupSeconds}s
                  setup
                </span>
                <span className={styles.alternativeMeta}>
                  {candidate.preservesProgression ? 'Keeps progression history' : 'New progression'}
                  {candidate.supersetImpact !== 'none'
                    ? ` · ${candidate.supersetImpact === 'breaks' ? 'breaks the superset' : 'changes the superset'}`
                    : ''}
                </span>
                {candidate.warnings.length > 0 ? (
                  <span className={styles.alternativeWarn}>{candidate.warnings[0]}</span>
                ) : null}
              </div>
              {sessionActions ? (
                <button
                  type="button"
                  className={styles.useButton}
                  data-testid="use-alternative"
                  onClick={() =>
                    sessionActions.onUseAlternative(
                      candidate.exercise.id,
                      keepFor !== null && keepFor === exercise?.id,
                    )
                  }
                  aria-label={`Use ${candidate.exercise.name} instead`}
                >
                  Use
                </button>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </section>
  ) : null;

  // The same parts in both looks. Knurl's sheet in a workout starts with what the lifter came to
  // change, and a segment under the title goes to each part (docs/reports/knurl-look.md).
  if (knurl && (session || stopped)) {
    const parts = [
      {
        id: 'session',
        label: 'This session',
        content: (
          <>
            {stopped}
            {session}
          </>
        ),
      },
      ...(swaps ? [{ id: 'swaps', label: 'Swaps', content: swaps }] : []),
      {
        id: 'how-to',
        label: 'How to',
        content: (
          <>
            {demo}
            {muscles}
            {facts}
            {traitChips}
            {preferences}
            <ExerciseTeaching exercise={exercise} />
          </>
        ),
      },
      ...(target || max || setsAndOrder
        ? [
            {
              id: 'sets',
              label: 'Sets',
              content: (
                <>
                  {setsAndOrder}
                  {max}
                  {target}
                </>
              ),
            },
          ]
        : []),
    ];
    return (
      <Sheet open title={exercise.name} onClose={onClose} bar={<SheetJumps parts={parts} />}>
        {parts.map((part) => (
          <div key={part.id} className={styles.part} data-sheet-part={part.id}>
            {part.content}
          </div>
        ))}
      </Sheet>
    );
  }

  return (
    <Sheet open title={exercise.name} onClose={onClose}>
      {demo}
      {muscles}
      {facts}
      {traitChips}
      {preferences}
      {stopped}
      {session}
      {target}
      {max}
      {setsAndOrder}
      <ExerciseTeaching exercise={exercise} />
      {swaps}
    </Sheet>
  );
}
