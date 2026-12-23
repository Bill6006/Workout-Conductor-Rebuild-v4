import { useRef } from 'react';
import { Card } from '../Card/Card';
import { useStrip } from '../Dock/useDock';
import { useLook } from '../../core/look/useLook';
import { keyedLines } from '../../core/screen/keyedLines';
import styles from './Screen.module.css';

interface ScreenHeaderProps {
  title: string;
  intro?: string;
}

/** The most letters of an intro that fit beside the title: the day on Today. */
const BESIDE_TITLE = 24;

export function ScreenHeader({ title, intro }: ScreenHeaderProps) {
  // In Knurl the title stays on top as the page scrolls under it, so a sentence sits below it, on
  // the page, and only a short line stays beside it.
  const knurl = useLook() === 'knurl';
  const below = knurl && intro !== undefined && intro.length > BESIDE_TITLE;
  const header = useRef<HTMLDivElement>(null);
  useStrip(header, knurl);
  const line = intro ? <p className={styles.intro}>{intro}</p> : null;
  return (
    <>
      <div ref={header} className={styles.header}>
        <h1 className={styles.title}>{title}</h1>
        {below ? null : line}
      </div>
      {below ? line : null}
    </>
  );
}

interface PlaceholderCardProps {
  title: string;
  arrivesIn: string;
  items: readonly string[];
}

/** Honest "what will live here" card used while a screen's real feature is unbuilt. */
export function PlaceholderCard({ title, arrivesIn, items }: PlaceholderCardProps) {
  return (
    <Card eyebrow={`Arrives in ${arrivesIn}`} title={title}>
      <ul className={styles.list}>
        {keyedLines(items).map(({ key, line }) => (
          <li key={key}>{line}</li>
        ))}
      </ul>
    </Card>
  );
}
