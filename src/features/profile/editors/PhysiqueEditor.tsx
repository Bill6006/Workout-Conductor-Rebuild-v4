import type { ReactNode } from 'react';
import { ChipSelect } from '../../../components/Form/ChipSelect';
import { ChoiceGroup } from '../../../components/Form/ChoiceGroup';
import { Field } from '../../../components/Form/Field';
import type { MuscleId } from '../../../catalog/muscles/muscles';
import { keyedLines } from '../../../core/screen/keyedLines';
import type { PhysiqueGoal, UserProfile } from '../../../core/validation/profile';
import {
  CUSTOM_MOST,
  customPicks,
  physiqueGoalOf,
  physiqueMuscles,
} from '../../../engine/volume/physique';
import { updateProfile } from '../draft';
import {
  CUSTOM_MUSCLE_OPTIONS,
  PHYSIQUE_CHANGES,
  PHYSIQUE_KEEPS,
  PHYSIQUE_OPTIONS,
  PHYSIQUE_PLAN_DELOAD,
  PHYSIQUE_PLAN_NONE,
  PHYSIQUE_PLAN_WORKING,
  PHYSIQUE_RESEARCH,
  physiquePlanLine,
  physiquePlanRead,
  physiqueRows,
} from '../physiqueText';
import type { PlannedSets } from '../usePlannedSets';
import type { EditorProps } from './EditorProps';
import styles from './editors.module.css';

/**
 * The sets a week the physique is about, muscle by muscle: what the lifter's own plan gives without
 * it and with it, and the target the plan works toward (`weeklyTargets`). The targets stand while
 * the plan's own numbers are worked out.
 */
function PhysiqueSets({ profile, planned }: { profile: UserProfile; planned: PlannedSets }) {
  const rows = physiqueRows(profile, planned);
  const cell = (sets: number | null) => sets ?? (planned.done ? '–' : '…');
  const read = planned.withIt !== null && planned.without !== null;
  const short = physiquePlanLine(rows, planned.usual);
  return (
    <>
      <table className={styles.physiqueSets} data-testid="physique-targets">
        <caption>Sets a week</caption>
        <thead>
          <tr>
            <th scope="col">Muscle</th>
            <th scope="col">Without it</th>
            <th scope="col">Your plan</th>
            <th scope="col">Target</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.muscle}>
              <th scope="row">{row.name}</th>
              <td>{cell(row.without)}</td>
              <td>{cell(row.plan)}</td>
              <td>{row.target}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={styles.summary} data-testid="physique-plan-read" aria-live="polite">
        {read
          ? physiquePlanRead(planned.usual, profile.schedule)
          : planned.done
            ? PHYSIQUE_PLAN_NONE
            : PHYSIQUE_PLAN_WORKING}
        {read && planned.deload ? ` ${PHYSIQUE_PLAN_DELOAD}` : null}
      </p>
      {short ? (
        <p className={styles.summary} data-testid="physique-plan-short">
          {short}
        </p>
      ) : null}
    </>
  );
}

/**
 * What the chosen physique brings each muscle, what it changes and never changes, and the research,
 * folded away until asked for.
 */
function PhysiqueWhy({
  profile,
  planned,
  day,
}: {
  profile: UserProfile;
  planned: PlannedSets;
  day: ReactNode;
}) {
  const goal = physiqueGoalOf(profile);
  return (
    <div className={styles.physiqueWhy} data-testid="physique-why">
      {day}
      {physiqueMuscles(profile).length > 0 ? (
        <PhysiqueSets profile={profile} planned={planned} />
      ) : (
        <p className={styles.summary} data-testid="physique-targets">
          {goal === 'custom'
            ? 'Pick a muscle to ask the week for more of it.'
            : 'No muscle is asked for more: the week goes where your goals put it.'}
        </p>
      )}
      <p className={styles.summary} data-testid="physique-changes">
        {PHYSIQUE_CHANGES}
      </p>
      <p className={styles.summary} data-testid="physique-keeps">
        {PHYSIQUE_KEEPS}
      </p>
      <details className={styles.research} data-testid="physique-research">
        <summary className={styles.researchSummary}>The research</summary>
        <ul className={styles.researchList}>
          {keyedLines(PHYSIQUE_RESEARCH).map(({ key, line }) => (
            <li key={key}>{line}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}

/**
 * The Physique Goal (docs/research/physique-goal.md): the proportions the lifter is building
 * toward, a layer over the goals. Custom emphasis keeps its muscles while another physique is
 * chosen, so they are there on the way back.
 */
export function PhysiqueEditor({
  draft,
  onChange,
  planned,
  day = null,
}: EditorProps & {
  planned: PlannedSets;
  /** What it changes of today's workout and the week ahead, over what it brings the week. */
  day?: ReactNode;
}) {
  const { profile } = draft;
  const goal = physiqueGoalOf(profile);
  const picks = customPicks(profile.physique?.emphasis);
  const full = picks.length >= CUSTOM_MOST;

  function setGoal(next: PhysiqueGoal) {
    onChange(
      updateProfile(draft, (current) => ({
        ...current,
        physique: { ...current.physique, goal: next },
      })),
    );
  }

  function setPicks(values: MuscleId[]) {
    onChange(
      updateProfile(draft, (current) => ({
        ...current,
        physique: { ...current.physique, goal: 'custom', emphasis: customPicks(values) },
      })),
    );
  }

  return (
    <div className={styles.stack}>
      <Field label="Physique goal" hint="The shape you are building toward, on top of your goals.">
        <ChoiceGroup
          label="Physique goal"
          value={goal}
          options={PHYSIQUE_OPTIONS}
          layout="stack"
          onChange={setGoal}
        />
      </Field>
      {goal === 'custom' ? (
        <Field label="Muscles to emphasise" hint="Up to four take the most. Five or six share it.">
          <ChipSelect<MuscleId>
            label="Muscles to emphasise"
            values={picks}
            options={CUSTOM_MUSCLE_OPTIONS}
            onChange={setPicks}
            // No more than Custom takes: the rest are marked unavailable, and the line below says why.
            max={CUSTOM_MOST}
          />
          <p
            className={`${styles.summary} ${styles.physiquePicked}`}
            data-testid="physique-picked"
            aria-live="polite"
          >
            {full
              ? `${picks.length} picked, the most it takes. Take one off to add another.`
              : `${picks.length} picked.`}
          </p>
        </Field>
      ) : null}
      <PhysiqueWhy profile={profile} planned={planned} day={day} />
    </div>
  );
}
