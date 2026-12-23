import type { LabelledOption } from '../../features/profile/labels';
import styles from './Form.module.css';

/**
 * How the chips stand. The last three are chips side by side in Classic; in Knurl a scale runs from
 * least to most with a stop to each word, a segment is a short choice in one groove, and four stand
 * four across (docs/reports/knurl-look.md).
 */
const LAYOUTS = {
  wrap: styles.chips,
  'grid-2': styles.chipsGrid,
  'grid-3': styles.chipsGrid3,
  stack: styles.chipsStack,
  scale: `${styles.chips} ${styles.chipsScale}`,
  segment: `${styles.chips} ${styles.chipsSegment}`,
  four: `${styles.chips} ${styles.chipsFour}`,
};

interface ChoiceGroupProps<T extends string> {
  label: string;
  value: T;
  options: readonly LabelledOption<T>[];
  onChange: (value: T) => void;
  layout?: keyof typeof LAYOUTS;
  compact?: boolean;
}

/** Single-select chips (radio semantics). */
export function ChoiceGroup<T extends string>({
  label,
  value,
  options,
  onChange,
  layout = 'wrap',
  compact = false,
}: ChoiceGroupProps<T>) {
  const chipClass = compact ? `${styles.chip} ${styles.chipCompact}` : styles.chip;

  return (
    <div role="radiogroup" aria-label={label} className={LAYOUTS[layout]}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          className={chipClass}
          onClick={() => onChange(option.value)}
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
