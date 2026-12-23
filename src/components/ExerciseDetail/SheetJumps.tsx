import { useEffect, useRef, useState } from 'react';
import styles from './ExerciseDetail.module.css';

interface SheetJumpsProps {
  /** The parts of the sheet in their order; each stands in the sheet as `data-sheet-part`. */
  parts: { id: string; label: string }[];
}

/** The part of the sheet that scrolls stands right under this bar. */
const bodyUnder = (bar: HTMLElement | null) =>
  bar?.nextElementSibling instanceof HTMLElement ? bar.nextElementSibling : null;

const partsIn = (body: HTMLElement) => [...body.querySelectorAll<HTMLElement>('[data-sheet-part]')];

/**
 * Knurl's way round the exercise's long sheet (docs/reports/knurl-look.md): a segment that goes to
 * each part and marks the one in view. Every part stays on the sheet, one under another, so
 * nothing is a tap further away than it was.
 */
export function SheetJumps({ parts }: SheetJumpsProps) {
  const bar = useRef<HTMLElement>(null);
  const [here, setHere] = useState(parts[0]?.id);

  useEffect(() => {
    const body = bodyUnder(bar.current);
    if (!body) return;
    const look = () => {
      const all = partsIn(body);
      const line = body.getBoundingClientRect().top + 60;
      // The end of the sheet is the last part's, however short that part is.
      const atEnd =
        body.scrollTop > 0 && body.scrollTop + body.clientHeight >= body.scrollHeight - 2;
      const current = atEnd
        ? all.at(-1)
        : (all.filter((part) => part.getBoundingClientRect().top <= line).at(-1) ?? all[0]);
      if (current?.dataset.sheetPart) setHere(current.dataset.sheetPart);
    };
    body.addEventListener('scroll', look, { passive: true });
    return () => body.removeEventListener('scroll', look);
  }, []);

  const goTo = (id: string) => {
    const body = bodyUnder(bar.current);
    const part = body ? partsIn(body).find((one) => one.dataset.sheetPart === id) : undefined;
    if (!body || !part) return;
    // To what the part says, past the line that closes the one before it.
    const top = (part.firstElementChild ?? part).getBoundingClientRect().top;
    body.scrollTop += top - body.getBoundingClientRect().top - 8;
  };

  return (
    <nav ref={bar} className={styles.jumps} aria-label="Parts of this sheet">
      {parts.map((part) => (
        <button
          key={part.id}
          type="button"
          aria-current={here === part.id ? 'true' : undefined}
          onClick={() => goTo(part.id)}
        >
          {part.label}
        </button>
      ))}
    </nav>
  );
}
