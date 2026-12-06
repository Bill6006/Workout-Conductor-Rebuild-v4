import { ChipSelect } from '../../../components/Form/ChipSelect';
import { ChoiceGroup } from '../../../components/Form/ChoiceGroup';
import { Field } from '../../../components/Form/Field';
import type { MuscleId } from '../../../catalog/muscles/muscles';
import { keyedLines } from '../../../core/screen/keyedLines';
import type { PhysiqueGoal, UserProfile } from '../../../core/validation/profile';
import { CUSTOM_MOST, customPicks, physiqueGoalOf } from '../../../engine/volume/physique';
import { updateProfile } from '../draft';
import {
  CUSTOM_MUSCLE_OPTIONS,
  PHYSIQUE_CHANGES,
  PHYSIQUE_KEEPS,
  PHYSIQUE_OPTIONS,
  PHYSIQUE_RESEARCH,
  physiqueTargetLine,
  physiqueTargets,
} from '../physiqueText';
import type { EditorProps } from './EditorProps';
import styles from './editors.module.css';

/**
 * What the chosen physique asks of the week in sets, what it never changes, and the research,
 * folded away until asked for. The sets are the ones the plan reads (`weeklyTargets`).
 */
function PhysiqueWhy({ profile }: { profile: UserProfile }) {
  const goal = physiqueGoalOf(profile);
  const targets = physiqueTargets(profile);
  return (
    <div className={styles.physiqueWhy} data-testid="physique-why">
      {targets.length > 0 ? (
        <ul className={styles.physiqueTargets} data-testid="physique-targets">
          {targets.map((target) => (
            <li key={target.muscle}>{physiqueTargetLine(target)}</li>
          ))}
        </ul>
      ) : (
        <p className={styles.summary} data-testid="physique-targets">
          {goal === 'custom'
            ? 'Pick a muscle to ask the week for more of it.'
            : 'No muscle is asked for more: the week goes where your goals put it.'}
        </p>
      )}
      <p className={styles.summary}>{PHYSIQUE_CHANGES}</p>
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
export function PhysiqueEditor({ draft, onChange }: EditorProps) {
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
    // No more than Custom takes: a seventh tap changes nothing, and the line under the chips says why.
    if (values.length > CUSTOM_MOST) return;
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
      <PhysiqueWhy profile={profile} />
    </div>
  );
}
