import { useRef, type ReactNode } from 'react';
import { useDock } from './useDock';
import { useSettle } from './useSettle';

interface DockProps {
  className?: string | undefined;
  /** Whether what it holds stands at the bottom now, or is part of the page. */
  docked?: boolean;
  children: ReactNode;
}

/** What Knurl keeps in reach at the bottom of a page (docs/reports/knurl-look.md). */
export function Dock({ className, docked = true, children }: DockProps) {
  const dock = useRef<HTMLDivElement>(null);
  useDock(dock, docked);
  useSettle('');
  return (
    <div ref={dock} className={className} data-docked={docked}>
      {children}
    </div>
  );
}

/** For a page whose docks hold one thing after another: `holds` names what is there (`useSettle`). */
export function Settle({ holds }: { holds: string }) {
  useSettle(holds);
  return null;
}
