import type { UserProfile } from '../../core/validation/profile';
import { physiqueEmphasis, physiqueMuscles } from '../../engine/volume/physique';
import { physiqueDayLine } from '../../engine/workout/physiqueDay';
import styles from './PhysiqueDay.module.css';
import { physiqueAim, physiqueNextLine } from './physiqueText';
import type { PhysiqueWeek } from './usePhysiqueAhead';

/**
 * The Physique Goal on a day (docs/research/physique-clarity.md), each on its own row: what it is for,
 * what it changed of today's workout or why it changed nothing, and the session it is expected to change
 * next. The muscles it is for are no change to the day, and read as one under the same labels.
 */
export function PhysiqueDay({
  profile,
  week,
  aim = true,
}: {
  profile: UserProfile;
  week: PhysiqueWeek;
  /** Whether to say what it is for: not beside its own choices. */
  aim?: boolean;
}) {
  if (physiqueMuscles(profile).length === 0) return null;
  const { today } = week;
  const rows = [
    { name: 'Goal', line: aim ? physiqueAim(profile) : null },
    { name: 'Today', line: today ? physiqueDayLine(today, physiqueEmphasis(profile)) : null },
    { name: 'Next', line: physiqueNextLine(week) },
  ];
  return (
    <dl className={styles.rows} data-testid="physique-day">
      {rows.map(({ name, line }) =>
        line ? (
          <div
            key={name}
            className={styles.row}
            data-working={(name === 'Next' && !week.done) || undefined}
            data-testid={`physique-${name.toLowerCase()}`}
          >
            <dt>{name}</dt>
            <dd>{line}</dd>
          </div>
        ) : null,
      )}
    </dl>
  );
}
