# How a number wheel turns under a finger

**Not in the app any more.** Built on 2026-12-26, live for some hours, and taken out on 2026-12-27 on the owner's word
(`docs/reports/knurl-dials.md`, Taken out). The code this page speaks of is in the history at `cf7e361`. What still holds
in the app is "A tap that Chrome lost", for the length slider.

Knurl draws the weight, the reps and the reps in reserve as steel wheels. This page is about how they turn
under a finger, run on after a flick and stop: what phones do, the rules here, and what they measure. What was
built and tested is in `docs/reports/knurl-dials.md`.

## The question

The owner, 2026-12-26: "Make the Knurl weight, reps and RIR dials support vertical swipe gestures with
velocity-based momentum, natural deceleration and snapping to valid increments. Preserve their existing metallic
appearance, value limits and logging behavior. Make slow adjustments precise and fast flicks fluid. Retain arrows
as an optional fallback."

Two of these pull against each other. A list that runs far after a flick is fluid, and hard to stop on one
number. Nothing here says how to train, so this is a choice of design. The numbers start from what Android itself
does, since that is what the owner's thumb knows, and were changed where a wheel is not a list.

## What a phone does

- **It waits before it follows.** A finger counts as tapping until it has gone 8 dp (`ViewConfiguration`,
  `TOUCH_SLOP`).
- **It reads the last 100 ms.** The speed at the lift is a least-squares fit of the moves in that time, and a finger
  that has said nothing for 40 ms has stopped (`VelocityTracker`, `HORIZON` and `ASSUME_POINTER_STOPPED_TIME`).
- **A list runs far.** By `OverScroller`'s own formula a finger let go at 1,000 px/s carries a list 194 px in 555
  ms, and at 3,000 px/s 1,309 px in 1,247 ms.
- **Its number picker runs less.** `NumberPicker` takes an eighth of the greatest speed a list takes, so 1,000 dp/s,
  and draws the wheel to a number at the end, over 800 ms.
- **A swipe is not enough by itself.** WCAG 2.2 asks that whatever a path or a drag does can be done without one
  (2.5.1 and 2.5.7). Someone who asks for less motion may still scroll: "the essential movement associated with
  scrolling" is excepted (2.3.3).

## The rules

`src/components/SetLogger/spin.ts` holds the motion, `turnable.ts` the finger.

1. **The wheel goes with the finger, one to one.** About 32 px a number: the step at which the numbers are drawn
   round the drum. The higher number stands over the window, so a finger that goes down brings it in. Down raises,
   up lowers.
2. **It follows after 4 px, and a swipe is one from 10.** Under that the arrow or the number under the finger has the
   tap. Half of Android's slop, because nothing else here waits for a swipe up or down.
3. **A slow finger is exact.** Let go slower than six numbers a second (about 190 px/s), the wheel goes to the nearest
   number and nowhere else.
4. **A faster one runs on, and slows as steel does:** by a share of its speed (400 ms), and by a small steady rub that
   makes it stop where a share alone would creep. No flick counts for more than 120 numbers a second.
5. **It stops on a number without a jump.** Where it would have stopped by itself is worked out as it is let go. The
   rub is then set a shade higher or lower, so that it stops on the number nearest to that. It leaves at the speed of
   the finger, and each frame goes no further than the one before.
6. **It only ever shows what the arrows reach:** the same step, the same limits, the weights this place has. At an
   end it gives less than half a number under a finger, comes back as soon as the finger does, and takes a flick
   with a nudge of a fifth of a number. The nudge is left out for who asks for less motion.
7. **The number in the window is the number that counts.** Log, an arrow or typing stops a wheel first. A number held
   150 ms is told to the screen, so its plates are drawn under the finger.
8. **A page that still moves keeps the finger.** For 150 ms after the page has scrolled, a finger that lands on a
   wheel stops the page, or moves it on, and turns nothing.

Rules 1 and 7, and the numbers in 2, 4, 6 and 8, are judgement, tried on the wheel. The 100 and 40 ms are Android's.

## Measured

**How far a flick runs,** for the wheel and for a list of Android's at the same speed:

| Finger, px/s | The wheel runs on  | A list runs on  |
| ------------ | ------------------ | --------------- |
| 150          | 0, to the nearest  | 7 px, 137 ms    |
| 300          | 1 number, 236 ms   | 24 px, 229 ms   |
| 600          | 3 numbers, 377 ms  | 80 px, 381 ms   |
| 1,000        | 6 numbers, 514 ms  | 194 px, 555 ms  |
| 2,000        | 16 numbers, 731 ms | 647 px, 925 ms  |
| 3,000        | 27 numbers, 871 ms | 1,309 px, 1.2 s |
| 3,840 (most) | 36 numbers, 959 ms | 2,009 px, 1.5 s |

Up to 1,000 px/s it is a list's own run, 203 px against 194. Past that it stops sooner, so that a hard flick is over
in under a second and a weight is never far out of hand: in steps of 5 lb the most is about 180 lb.

**On a phone** (Android 16 with Chrome 133, 384 px wide, a virtual one, touched through Android's own input):

- 36 px slowly is one number, up and down, on all three wheels.
- 80 px in 80 ms took the weight from 45 to 85 or 90, from one try to the next. 160 px in 50 ms took it 34 numbers on,
  from 90 to 260, and back again.
- The page did not move once. The frames came 16.7 ms apart, with none to four late ones in a turn.

**A slow lift** of six to eight numbers a second may pass its number by up to 4.5 px and come back. Nothing faster
passes it at all.

## A tap that Chrome lost

Found on the virtual phone, and then made to happen in Chromium on a computer too. A swipe on something that takes
swipes for itself (`touch-action`) does not move the page. Chrome begins to fling the page by it all the same,
unseen. For more than a second after, it takes the next tap, wherever it lands, for the one that stops that fling:
Log pressed right after a flick did nothing.

The cure is to take the touch itself as well (`preventDefault` on `touchmove`, for one finger only). A tap 20 ms after
a flick then counts, on both. The length slider on Today had the same flaw since the day it shipped, and has the same
cure.

## Known limits

- **No other phone.** It was tried on one version of Android and Chrome, and on none of Apple's. On an iPhone the same
  events exist, but nothing here was seen there.
- **How it feels is not measured.** That a run looks and stops right is a matter of taste, and the owner's to judge.
- **A scroll cannot start on a wheel any more.** It can start anywhere else, and two fingers on a wheel still zoom.

## Sources

Android's own code, as of 2026-12-26 (android.googlesource.com, `platform/frameworks`):

- `base`: `core/java/android/view/ViewConfiguration.java`, `core/java/android/widget/OverScroller.java` and
  `core/java/android/widget/NumberPicker.java`
- `native`: `libs/input/VelocityTracker.cpp` and `include/input/VelocityTracker.h`

W3C, Understanding WCAG 2.2:

- Pointer gestures: <https://www.w3.org/WAI/WCAG22/Understanding/pointer-gestures>
- Dragging movements: <https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements>
- Animation from interactions: <https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions>
