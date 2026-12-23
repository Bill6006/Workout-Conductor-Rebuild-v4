import { useRef, type ReactNode } from 'react';
import { useDock } from './useDock';

interface DockProps {
  className?: string | undefined;
  /** Whether what it holds stands at the bottom now, or is part of the page. */
  docked?: boolean;
  /** Names what it holds: once that changes, a press waits a moment (`settle`). */
  holds?: string;
  children: ReactNode;
}

/** What Knurl keeps in reach at the bottom of a page (docs/reports/knurl-look.md). */
export function Dock({ className, docked = true, holds = '', children }: DockProps) {
  const dock = useRef<HTMLDivElement>(null);
  useDock(dock, `${docked ? 'docked' : 'in the page'} ${holds}`);
  return (
    <div ref={dock} className={className} data-docked={docked}>
      {children}
    </div>
  );
}
