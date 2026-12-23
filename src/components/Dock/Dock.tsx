import { useRef, type ReactNode } from 'react';
import { useDock } from './useDock';

interface DockProps {
  className?: string | undefined;
  /** Whether what it holds is to stand at the bottom; its styles have the last word. */
  docked?: boolean;
  children: ReactNode;
}

/** What Knurl keeps in reach at the bottom of a page (docs/reports/knurl-look.md). */
export function Dock({ className, docked = true, children }: DockProps) {
  const dock = useRef<HTMLDivElement>(null);
  useDock(dock);
  return (
    <div ref={dock} className={className} data-dock data-docked={docked}>
      {children}
    </div>
  );
}
