import type { LabelledOption } from '../../features/profile/labels';
import styles from './Form.module.css';

interface ChipSelectProps<T extends string> {
  label: string;
  values: readonly T[];
  options: readonly LabelledOption<T>[];
  onChange: (values: T[]) => void;
  /** Four stand four across in Knurl, and side by side in Classic. */
  layout?: 'wrap' | 'grid-2' | 'grid-3' | 'four';
  compact?: boolean;
  /**
   * The most that can be picked. Once that many are, the others are marked unavailable and take no
   * tap; one picked can still be taken off. A chip so held keeps the keyboard focus, which a
   * disabled button loses, and says to a screen reader why a tap did nothing.
   */
  max?: number;
}

/** Multi-select chips (toggle-button semantics). */
export function ChipSelect<T extends string>({
  label,
  values,
  options,
  onChange,
  layout = 'wrap',
  compact = true,
  max,
}: ChipSelectProps<T>) {
  const containerClass =
    layout === 'grid-2'
      ? styles.chipsGrid
      : layout === 'grid-3'
        ? styles.chipsGrid3
        : layout === 'four'
          ? `${styles.chips} ${styles.chipsFour}`
          : styles.chips;
  const chipClass = compact ? `${styles.chip} ${styles.chipCompact}` : styles.chip;

  const full = max !== undefined && values.length >= max;
  const held = (value: T) => full && !values.includes(value);

  function toggle(value: T) {
    if (held(value)) return;
    onChange(values.includes(value) ? values.filter((item) => item !== value) : [...values, value]);
  }

  return (
    <div role="group" aria-label={label} className={containerClass}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={values.includes(option.value)}
          aria-disabled={held(option.value) || undefined}
          className={chipClass}
          onClick={() => toggle(option.value)}
        >
          <span>{option.label}</span>
          {option.description ? (
            <span className={styles.chipDescription}>{option.description}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
