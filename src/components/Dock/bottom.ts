/**
 * What stands at the bottom of the screen in a workout, in Knurl (docs/reports/knurl-look.md): one
 * thing at a time, in reach of the thumb. The numbers of the set in front of you with the exercise's
 * tools; or, while a rest runs, the rest, large enough to read from the floor.
 *
 * The rest is one line instead whenever something else needs the room: it is over, a set is being
 * corrected, notes or plates are open (their text is typed there), the page has been scrolled past
 * the exercise, or the screen is short (a phone on its side, or the keyboard up). Where the numbers
 * are docked its line has a place in their dock, over the tools; elsewhere it stands at the bottom by
 * itself, and the numbers are in the page. At the end of the page, with the exercise above it, a rest
 * that is over stays large. Nothing on the page moves as the clock runs out (`usePast`).
 */
export interface BottomState {
  /** Whether the screen is tall enough to keep the numbers at its bottom and still show the page. */
  tall: boolean;
  /** The set in front of the lifter: to log, being corrected, or none (another exercise is viewed). */
  numbers: 'log' | 'correct' | null;
  /** A reserve check, with a fourth number and its own words, is too tall for a dock. */
  checking: boolean;
  /** Notes or plates are open under the numbers in front of the lifter. */
  panelHere: boolean;
  /** ... or under any exercise on the screen. */
  panelAnywhere: boolean;
  /** The page has been scrolled past the exercise in front, and its numbers with it (`usePast`). */
  past: boolean;
  /** The numbers stand higher up than the bottom, with no place in them for the rest's line. */
  apart: boolean;
  /** The rest is large, at the end of the page. */
  stays: boolean;
  rest: 'running' | 'over' | null;
}

export interface Bottom {
  /** The numbers stand at the bottom. */
  docked: boolean;
  /** The rest: large, or its one line, alone at the bottom or in the numbers' dock. */
  rest: 'large' | 'line' | 'in-dock' | null;
  /** The line's place is in the numbers' dock: kept there while that is scrolled out of sight. */
  place: boolean;
}

export function bottomOf(state: BottomState): Bottom {
  const correcting = state.numbers === 'correct';
  const clear = state.tall && !correcting && !state.panelAnywhere && !state.past;
  if (clear && (state.rest === 'running' || (state.rest === 'over' && state.stays)))
    return { docked: false, rest: 'large', place: false };
  const dock =
    state.tall &&
    state.numbers !== null &&
    !state.checking &&
    !state.panelHere &&
    (state.rest !== 'running' || correcting);
  const docked = dock && !state.past && !state.apart;
  if (state.rest === null) return { docked, rest: null, place: false };
  return { docked, rest: docked ? 'in-dock' : 'line', place: dock };
}
