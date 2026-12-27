import { digitsOf, shownAs } from './digits';
import { give, letGo, numbersFrom, settle, speedOf } from './spin';
import type { Next, Numbers, Run, Sample } from './spin';

/** What a wheel is, as its logger has it now. */
export interface Dial {
  /** The number in the window; null for none yet. */
  value: number | null;
  next: Next;
  /** Whether a finger turns it: not while its number is typed, nor while the app is planning. */
  turns: boolean;
  /** It has come to another number. */
  onTurn: (to: number | null) => void;
}

export interface Turning {
  /** Stops a wheel that turns at the number in the window. Says whether that is news. */
  stop: () => boolean;
  /** The logger has drawn itself again, with its own number in the window. */
  drawn: () => void;
  /** Lets go of the wheel for good. */
  leave: () => void;
}

/** The wheel goes with a finger from here on... */
const SLOP_PX = 4;
/** ... which has only tapped until it goes this far: the arrow or the number under it has the tap. */
const SWIPE_PX = 10;
/** A number held in the window this long is told, finger or no finger, so that its plates are shown. */
const DWELL_MS = 150;
/** A page that has moved this lately is still moving, and a finger is for the page. */
const PASSING_MS = 150;

interface Finger {
  id: number;
  /** Where it came down, and how far it has been from there. */
  down: number;
  far: number;
  /** The number in the window then: the wheel goes back to it if the phone takes the finger away. */
  home: number;
  /** Where it took the wheel, and the place in the window then. */
  y: number;
  from: number;
  /** The wheel goes with it; and it stopped one that had other numbers to come. */
  turns: boolean;
  caught: boolean;
  trail: Sample[];
  /** The place it has the wheel at. */
  place: number;
}

/** A drum of numbers: half as tall as `round`, each number `lean` round from the one before. */
interface Shape {
  round: number;
  lean: number;
  /** How far a finger goes for one number. */
  pitch: number;
  /** How tall the numbers beside the window are. */
  small: number;
  /** How far off that round the page has the three at rest: a hair, over, in and under the window. */
  hair: readonly [number, number, number];
}

/** The numbers drawn at once: the one in the window and two either way, the last two in the dark. */
export const DRAWN = 5;

/**
 * Turns a number wheel under a finger (docs/reports/knurl-dials.md). While it turns its numbers roll
 * past on a strip of their own, drawn here frame by frame: the logger, and the screen round it, hear
 * of a number only once the wheel has come to it. At rest the wheel is as the logger draws it.
 */
export function turnable(box: HTMLElement, dial: () => Dial): Turning {
  const part = (name: string) => box.querySelector<HTMLElement>(`[data-wheel="${name}"]`);
  const drum = part('drum')!;
  const reel = part('reel')!;
  const strip = [...reel.children].map((item) => ({
    item: item as HTMLElement,
    place: NaN,
    /** Whether it is drawn as the one in the window, and how tall its number is there. */
    near: false,
    tall: 1,
  }));

  /** What rolls past, from the moment it turns until the logger draws the number it came to. */
  let numbers: Numbers | null = null;
  /** The place in the window. */
  let at = 0;
  /** The number the logger has. */
  let said: number | null = null;
  let shape: Shape = { round: 0, lean: 0, pitch: 1, small: 1, hair: [0, 0, 0] };
  /** How tall a number so many digits wide is in the window. */
  const talls = new Map<number, number>();
  /** How far the steel has come round before this turn. */
  let steel = 0;
  let finger: Finger | null = null;
  let run: { path: Run; since: number } | null = null;
  let frame = 0;
  let dwell: number | undefined;
  let passing: number | undefined;
  /** The browser may make a click of a swipe: it presses nothing. */
  let swiped = false;

  const measure = (): Shape => {
    const { top, height } = drum.getBoundingClientRect();
    const round = height / 2;
    const off = (name: string) => {
      const place = part(name)?.getBoundingClientRect();
      return place ? place.top + place.height / 2 - top - round : 0;
    };
    const [over, window, under] = [off('over'), off('number'), off('under')];
    const beside = (under - over) / 2;
    const small = parseFloat(getComputedStyle(strip[0]!.item).fontSize) || 1;
    // A page without a layout has a wheel all the same: a test's.
    if (!(beside > 0 && beside < round))
      return { round: 56, lean: 32 / 56, pitch: 32, small, hair: [0, 0, 0] };
    const lean = Math.asin(beside / round);
    const hair = [over + beside, window, under - beside] as const;
    return { round, lean, pitch: round * lean, small, hair };
  };

  const bring = (on: (typeof strip)[number], near: boolean) => {
    if (on.near === near) return;
    on.near = near;
    on.item.dataset.near = String(near);
  };

  const write = (on: (typeof strip)[number], place: number) => {
    const number = numbers?.at(place);
    const text = number === undefined ? '' : shownAs(number);
    const digits = digitsOf(text);
    on.place = place;
    on.item.textContent = text;
    on.item.style.setProperty('--digits', String(digits));
    let tall = talls.get(digits);
    if (tall === undefined) {
      bring(on, true);
      tall = parseFloat(getComputedStyle(on.item).fontSize) || 1;
      talls.set(digits, tall);
    }
    on.tall = tall;
  };

  const draw = () => {
    const { round, lean, small, hair } = shape;
    const middle = Math.round(at);
    for (let place = middle - 2; place <= middle + 2; place += 1) {
      const on = strip[((place % DRAWN) + DRAWN) % DRAWN]!;
      if (on.place !== place) write(on, place);
      const under = at - place;
      const far = Math.abs(under);
      const near = place === middle;
      const tall =
        far < 1
          ? small + ((on.tall - small) * (1 + Math.cos(Math.PI * far))) / 2
          : small * (1.35 - 0.35 * far);
      const side = under < 0 ? hair[0] : hair[2];
      const down = round * Math.sin(under * lean) + hair[1] + (side - hair[1]) * Math.min(1, far);
      const { item } = on;
      bring(on, near);
      item.style.opacity = String(Math.max(0, Math.min(1, 2 - far)));
      item.style.transform = `translateY(${down}px) scale(${tall / (near ? on.tall : small)})`;
    }
    const turned = (steel + at) * shape.pitch;
    drum.style.backgroundPosition = `0 ${turned}px, 50% 0, 0 ${turned}px`;
  };

  const ask = () => {
    frame ||= requestAnimationFrame(tick);
  };

  /** The strip goes, and the logger's own numbers are there. */
  const bare = () => {
    steel += at;
    numbers = null;
    delete box.dataset.turning;
  };

  const still = () => {
    cancelAnimationFrame(frame);
    window.clearTimeout(dwell);
    frame = 0;
    run = null;
  };

  /** From when it comes down until it is let go, a finger is followed wherever it goes. */
  const grasp = (hand: Finger | null) => {
    finger = hand;
    const heed = hand ? window.addEventListener : window.removeEventListener;
    heed('pointermove', move);
    heed('pointerup', up);
    heed('pointercancel', up);
  };

  /** Tells the logger the number in the window, if that is news. */
  const tell = (): boolean => {
    const number = numbers?.at(numbers.reach(Math.round(at)));
    if (number === undefined || number === said) return false;
    said = number;
    dial().onTurn(number);
    return true;
  };

  const linger = () => {
    window.clearTimeout(dwell);
    dwell = window.setTimeout(tell, DWELL_MS);
  };

  const rest = (place: number): boolean => {
    still();
    grasp(null);
    at = place;
    draw();
    const news = tell();
    // A new number stays on the strip until the logger has drawn it too.
    if (!news) bare();
    return news;
  };

  function tick(now: number) {
    frame = 0;
    if (run) {
      const time = Math.max(0, now - run.since);
      if (time >= run.path.ms) {
        rest(run.path.to);
        return;
      }
      at = run.path.at(time);
      ask();
    }
    draw();
  }

  const take = () => {
    const { value, next } = dial();
    numbers = numbersFrom(value, next);
    said = value;
    at = 0;
    box.dataset.turning = 'true';
    // The screen may have turned, or its text grown, since the last time.
    talls.clear();
    for (const on of strip) {
      on.place = NaN;
      bring(on, false);
    }
    shape = measure();
    draw();
  };

  const follow = (hand: Finger, y: number) => {
    const { reach } = numbers!;
    const wanted = hand.from + (y - hand.y) / shape.pitch;
    const towards = wanted < 0 ? Math.floor(wanted) : Math.ceil(wanted);
    const end = reach(towards);
    let past = end === towards ? 0 : wanted - end;
    if (Math.abs(past) > 1) {
      // It slips from there on, and comes back as soon as the finger does.
      hand.y += (past - Math.sign(past)) * shape.pitch;
      past = Math.sign(past);
    }
    at = past === 0 ? wanted : end + give(past);
    const place = reach(Math.round(at));
    if (place !== hand.place) {
      hand.place = place;
      linger();
    }
    ask();
  };

  const down = (event: PointerEvent) => {
    // A second finger turns nothing. A first one is the only one there is, whatever was missed.
    if (event.button !== 0 || (finger && !event.isPrimary)) return;
    swiped = false;
    if (!dial().turns || box.dataset.passing) return;
    // Once its last number is in the window, a tap is for the arrow or the number under it.
    const caught = run !== null && Math.round(at) !== run.path.to;
    const turns = run !== null || finger?.turns === true;
    still();
    const home = numbers?.reach(Math.round(at)) ?? 0;
    const { pointerId: id, clientY: y } = event;
    grasp({ id, down: y, far: 0, home, y, from: at, turns, caught, trail: [], place: home });
    if (turns) linger();
  };

  function move(event: PointerEvent) {
    if (finger?.id !== event.pointerId) return;
    const gone = event.clientY - finger.down;
    finger.far = Math.max(finger.far, Math.abs(gone));
    if (!finger.turns) {
      if (finger.far < SLOP_PX || !dial().turns) return;
      if (!numbers) take();
      finger.turns = true;
      finger.y += Math.sign(gone) * SLOP_PX;
      finger.from = at;
      finger.home = finger.place = Math.round(at);
    }
    const moves = event.getCoalescedEvents?.() ?? [];
    for (const { clientY, timeStamp } of moves.length > 0 ? moves : [event])
      finger.trail.push({ at: clientY / shape.pitch, time: timeStamp });
    follow(finger, event.clientY);
  }

  function up(event: PointerEvent) {
    if (finger?.id !== event.pointerId) return;
    const { turns, caught, far, home, trail } = finger;
    grasp(null);
    if (!turns) return;
    still();
    swiped = caught || far >= SWIPE_PX;
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // What the phone takes for itself, a pinch or a call, has turned nothing.
    const path =
      event.type === 'pointercancel'
        ? settle(at, home)
        : letGo(at, far < SWIPE_PX ? 0 : speedOf(trail, event.timeStamp), numbers!.reach, !calm);
    run = { path, since: performance.now() };
    ask();
  }

  const click = (event: MouseEvent) => {
    // A keyboard's press, or a screen reader's, has no finger and counts none.
    if (!swiped || event.detail === 0) return;
    swiped = false;
    event.preventDefault();
    event.stopPropagation();
  };

  /**
   * Chrome goes on flinging the page by a swipe that never moved it, and then takes the next tap, on
   * Log as anywhere, for the one that stops it. A swipe that is the wheel's own flings nothing. Two
   * fingers are the page's, to zoom it.
   */
  const claim = (event: TouchEvent) => {
    if (finger && event.touches.length === 1 && event.cancelable) event.preventDefault();
  };

  const scrolled = () => {
    if (!box.dataset.passing) box.dataset.passing = 'true';
    window.clearTimeout(passing);
    passing = window.setTimeout(() => delete box.dataset.passing, PASSING_MS);
  };

  box.addEventListener('pointerdown', down);
  box.addEventListener('touchmove', claim, { passive: false });
  box.addEventListener('click', click, true);
  window.addEventListener('scroll', scrolled, { passive: true });

  return {
    stop: () => (numbers && (finger?.turns || run) ? rest(numbers.reach(Math.round(at))) : false),
    drawn: () => {
      if (!numbers) return;
      const { value, turns } = dial();
      if (!finger?.turns && !run) bare();
      else if (value !== said) {
        // Another hand has set it: a hold that ran out, or a number typed.
        still();
        grasp(null);
        bare();
      } else if (!turns) rest(numbers.reach(Math.round(at)));
    },
    leave: () => {
      still();
      grasp(null);
      window.clearTimeout(passing);
      box.removeEventListener('pointerdown', down);
      box.removeEventListener('touchmove', claim);
      box.removeEventListener('click', click, true);
      window.removeEventListener('scroll', scrolled);
    },
  };
}
