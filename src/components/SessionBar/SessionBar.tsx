import type { CSSProperties } from 'react';
import { minuteMarks, type SessionBarPlan } from './barPlan';
import styles from './SessionBar.module.css';

interface SessionBarProps {
  plan: SessionBarPlan;
  /** Tall with numbers and a scale under it on Today; low and bare on top of a workout under way. */
  size?: 'tall' | 'strip';
  /** The minutes under a tall bar run to here. */
  minutes?: number;
}

const wide = (share: number): CSSProperties => ({ width: `${share}%` });

/** The session as a loaded bar. A picture only: everything it shows is also said in words. */
export function SessionBar({ plan, size = 'tall', minutes }: SessionBarProps) {
  const scale = size === 'tall' && minutes ? minuteMarks(minutes) : null;
  return (
    <div className={styles.session} data-size={size} aria-hidden="true">
      <div className={styles.bar}>
        <i className={styles.shaft} />
        <i className={styles.collar} />
        <i className={styles.sleeve} />
        <span className={styles.bare} style={wide(plan.warmup)} />
        {plan.plates.map((plate) => (
          <span key={plate.id} className={styles.part} style={wide(plate.share)}>
            {Array.from({ length: plate.moves }, (_, move) => (
              <span
                key={move}
                className={styles.plate}
                data-state={plate.state}
                style={{ height: `${plate.height * 100}%` }}
              >
                {size === 'tall' && move === 0 ? <b>{plate.number}</b> : null}
              </span>
            ))}
          </span>
        ))}
      </div>
      {scale && minutes ? (
        <div className={styles.scale} style={{ '--marks': minutes / 5 } as CSSProperties}>
          {scale.marks.map((mark) => (
            <span key={mark} style={{ left: `${(mark / minutes) * 100}%` }}>
              {mark === minutes ? `${mark} min` : mark}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
