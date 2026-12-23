import { useLook } from '../../core/look/useLook';
import { DURATION_CHOICES, durationLabel, isDurationChoice } from '../../engine/duration/duration';
import type { DurationChoice } from '../../engine/workout/types';
import styles from './DurationSelector.module.css';
import { LengthSlider } from './LengthSlider';

interface DurationSelectorProps {
  choice: DurationChoice;
  defaultMinutes: number;
  /** A promise it returns settles once the session has its new length. */
  onChange: (choice: DurationChoice) => unknown;
  id?: string;
}

/**
 * The one workout-length control: a quick dropdown with 15, 30, 45, and
 * Default time. Native select so Android opens its own picker. In Knurl the
 * same select lies under a slider with a stop for each length.
 */
export function DurationSelector({
  choice,
  defaultMinutes,
  onChange,
  id = 'duration-select',
}: DurationSelectorProps) {
  const knurl = useLook() === 'knurl';
  const select = (
    <select
      id={id}
      className={styles.select}
      value={String(choice)}
      data-testid="duration-select"
      onChange={(event) => {
        const raw = event.target.value;
        const parsed = raw === 'default' ? 'default' : Number(raw);
        if (isDurationChoice(parsed)) void onChange(parsed);
      }}
    >
      {DURATION_CHOICES.map((option) => (
        <option key={String(option)} value={String(option)}>
          {durationLabel(option, defaultMinutes)}
        </option>
      ))}
    </select>
  );
  if (knurl) {
    return (
      <LengthSlider choice={choice} defaultMinutes={defaultMinutes} onPick={onChange}>
        <label className={styles.label} htmlFor={id}>
          Workout length
        </label>
        {select}
      </LengthSlider>
    );
  }
  return (
    <label className={styles.control} htmlFor={id}>
      <span className={styles.label}>Workout length</span>
      <span className={styles.selectWrap}>
        {select}
        <span className={styles.chevron} aria-hidden="true">
          ▾
        </span>
      </span>
    </label>
  );
}
