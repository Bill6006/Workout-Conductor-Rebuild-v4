import { useImperativeHandle, useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';
import styles from './SetLogger.module.css';
import { DRAWN, turnable, type Dial, type Turning } from './turnable';

export type WheelHandle = Pick<Turning, 'stop'>;

interface WheelProps extends Dial {
  /** The arrows and the number between them: the wheel at rest. */
  children: ReactNode;
  ref?: Ref<WheelHandle>;
}

/**
 * A dial's number wheel in Knurl. A finger turns it, a flick makes it run on, and it stops on a
 * number the arrows would reach too; they and typing the number work as ever, so that nothing here
 * takes a swipe (docs/reports/knurl-dials.md).
 */
export function Wheel({ value, next, turns, onTurn, children, ref }: WheelProps) {
  const box = useRef<HTMLDivElement>(null);
  const dial = useRef<Dial>({ value, next, turns, onTurn });
  const turning = useRef<Turning | null>(null);
  useLayoutEffect(() => {
    turning.current = turnable(box.current!, () => dial.current);
    return () => turning.current?.leave();
  }, []);
  useLayoutEffect(() => {
    dial.current = { value, next, turns, onTurn };
    turning.current?.drawn();
  });
  useImperativeHandle(ref, () => ({ stop: () => turning.current?.stop() ?? false }), []);
  return (
    <div ref={box} className={styles.wheel} data-turns={turns || undefined}>
      <i className={styles.drum} data-wheel="drum" aria-hidden="true" />
      {children}
      <span className={styles.reel} data-wheel="reel" aria-hidden="true">
        {Array.from({ length: DRAWN }, (_, index) => (
          <b key={index} />
        ))}
      </span>
      <i className={styles.shade} aria-hidden="true" />
    </div>
  );
}
