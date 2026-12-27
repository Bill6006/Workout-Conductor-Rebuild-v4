/** How many digits wide a number is, so a long weight is drawn small enough for its wheel. */
export function digitsOf(display: string): number {
  const wide = [...display].reduce((sum, char) => sum + (char === '.' ? 0.5 : 1), 0);
  return Math.max(1, wide);
}

/** What a dial shows for a number, and for none yet. */
export const shownAs = (number: number | null): string => (number === null ? '—' : String(number));
