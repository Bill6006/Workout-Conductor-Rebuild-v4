import type { ReactNode } from 'react';
import { useLook } from '../../core/look/useLook';
import styles from './RowIcon.module.css';

/** Drawn for the app in plain lines, on a grid of 24. */
const DRAWINGS = {
  look: (
    <path d="M12 3.5s6.3 6.2 6.3 10.7a6.3 6.3 0 0 1-12.6 0C5.7 9.7 12 3.5 12 3.5zM12 17.3a3.2 3.2 0 0 1-3.2-3.2" />
  ),
  goals: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M12 12h.01" />
    </>
  ),
  physique: (
    <>
      <circle cx="12" cy="4.8" r="2.3" />
      <path d="M4.5 11c2.5-1.3 4.8-1.8 7.5-1.8s5 .5 7.5 1.8M9 9.5V21M15 9.5V21M9 15h6" />
    </>
  ),
  push: <path d="M3 17.5h18M6.5 14v7M17.5 14v7M12 13V3M8.5 6.5L12 3l3.5 3.5" />,
  programming: (
    <>
      <path d="M4 7h9M20 12h-9M4 17h7" />
      <circle cx="17" cy="7" r="2.5" />
      <circle cx="7" cy="12" r="2.5" />
      <circle cx="15" cy="17" r="2.5" />
    </>
  ),
  schedule: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4M8 15h4" />
    </>
  ),
  preferences: (
    <path d="M12 20.2S4 15.5 4 9.7A4.3 4.3 0 0 1 12 7.5a4.3 4.3 0 0 1 8 2.2c0 5.8-8 10.5-8 10.5z" />
  ),
  library: (
    <>
      <rect x="2" y="9" width="3" height="6" rx="1" />
      <rect x="5" y="7" width="3" height="10" rx="1" />
      <rect x="16" y="7" width="3" height="10" rx="1" />
      <rect x="19" y="9" width="3" height="6" rx="1" />
      <path d="M8 12h8" />
    </>
  ),
  limitations: <path d="M12 3l7.5 2.8v5.7c0 4.5-3 7.7-7.5 9.5-4.5-1.8-7.5-5-7.5-9.5V5.8z" />,
  units: <path d="M3 15.5L15.5 3 21 8.5 8.5 21zM7 11.5l2 2M10 8.5l2.5 2.5M13 5.5l2 2" />,
  tooSoon: <path d="M12 4l9 16H3zM12 10v4.5M12 17.2v.1" />,
  longer: (
    <>
      <circle cx="11" cy="13" r="7.5" />
      <path d="M11 9v4l2.5 1.5M19 3v5M16.5 5.5h5" />
    </>
  ),
  goalsTime: <path d="M6 21V4M6 5h12l-3 3.7 3 3.8H6" />,
  scheduleWatch: <path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4" />,
  lifeMirror: <path d="M3 12h4l2.5-6 4.5 12 2.5-6H21" />,
  learned: (
    <path d="M9.3 18h5.4M10.3 21h3.4M12 3a6 6 0 0 0-3.7 10.7c.7.6 1 1.3 1 2.3h5.4c0-1 .3-1.7 1-2.3A6 6 0 0 0 12 3z" />
  ),
  access: (
    <>
      <circle cx="8" cy="15.5" r="4" />
      <path d="M11 12.5L19.5 4M16 7.5l2.7 2.7" />
    </>
  ),
  places: (
    <>
      <path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z" />
      <circle cx="12" cy="10" r="2.3" />
    </>
  ),
  weights: (
    <>
      <circle cx="12" cy="12" r="8.7" />
      <circle cx="12" cy="12" r="2.3" />
      <path d="M12 6.3v.2M7 15l.2-.1M17 15l-.2-.1" />
    </>
  ),
  presets: (
    <path d="M4 6.5L5.5 8 8 5.5M4 12.5L5.5 14 8 11.5M4 18.5L5.5 20 8 17.5M11.5 7H20M11.5 13H20M11.5 19H20" />
  ),
  sounds: <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 21h4" />,
  notifications: <path d="M4 5h16v11h-8.5L7 20v-4H4z" />,
  cloud: <path d="M7 18.5a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18 9.6a4.5 4.5 0 0 1-.6 8.9z" />,
  backup: <path d="M8 20V5M4.5 8.5L8 5l3.5 3.5M16 4v15M12.5 15.5L16 19l3.5-3.5" />,
  'automatic-backups': (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  storage: (
    <>
      <ellipse cx="12" cy="6" rx="7.5" ry="3" />
      <path d="M4.5 6v12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3" />
    </>
  ),
  'older-exports': <path d="M12 3v11M8 10.5l4 4 4-4M4 14v6h16v-6" />,
  setup: <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 3.5v4h-4" />,
  credits: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M10 9.5v5l4.5-2.5z" />
    </>
  ),
  about: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11.2v5M12 7.8v.1" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type RowIconName = keyof typeof DRAWINGS;

const known = (name: string): name is RowIconName => Object.hasOwn(DRAWINGS, name);

/** A setting's own sign on a small steel tile, in Knurl; Classic's rows have none. */
export function RowIcon({ name }: { name: string | undefined }) {
  const knurl = useLook() === 'knurl';
  if (!knurl || name === undefined || !known(name)) return null;
  return (
    <span className={styles.tile} aria-hidden="true">
      <svg viewBox="0 0 24 24">{DRAWINGS[name]}</svg>
    </span>
  );
}
