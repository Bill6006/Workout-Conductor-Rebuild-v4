# Knurl's number wheels turn under a finger (2026-12-26)

Status: **taken out again on 2026-12-27**, on the owner's word. Under "Taken out" is what the app has now; the rest of
this page is the report of the round as it was, on `cf7e361`.

## Taken out

The owner, 2026-12-27: "Remove the newly added swipe, flick and momentum functionality from the Knurl dials, restoring
their original arrow controls. Revert only this specific feature. Preserve all unrelated improvements, existing
functionality and workout data."

- **The dials are the ones from before.** Every file under `src/components/SetLogger` is byte for byte as it was at
  `1f8c7be`, the version before the swipes: the arrows and typing. A swipe that starts on a wheel scrolls the page, and
  changes no number.
- **One cure stays:** right after a drag along Today's length slider the next tap was lost. That was older than the
  swipes and has nothing to do with the dials (`LengthSlider.tsx`). Its tests and its four undo entries stay too, now in
  `tools/reverts/table_knurl_look.txt` (S7 to S7d). It is the only difference left in the app's code.
- **Workout data:** the swipes stored nothing of their own, so there is nothing to undo. Tried: three sets logged
  with swiped weights on the build with the swipes, then the app's own update to the one without. Every stored record was
  the same after it, the workout went on, and it was saved with the sets of both.

On the code that is live, `29a2830`:

- Unit: 5,523 passed + 5 skipped by design (737 files), the day rules in two more zones, and the screens' tests again
  in Knurl, 936 passed; here, in CI and in the deploy.
- Browser: 540 passed + 37 skipped by design, in CI and in the deploy (Deploy Pages run 52124869684).
  Here three of them needed a second run: this computer was slow to hand out the first page of the new build.
- Live: the marker reads `29a2830`; against the live app 535 passed + 42 skipped by design, each test given 90 s.
- The live update itself: three sets logged with swiped weights on `cf7e361`, live, and the same browser opened again after
  the deploy. The app offered the new version, and after Reload every stored record was the same, a swipe up over the
  weight scrolled the page and left the weight, the arrows and typing worked, and the workout was saved with all its sets.

## The ask

The owner: "Make the Knurl weight, reps and RIR dials support vertical swipe gestures with velocity-based momentum,
natural deceleration and snapping to valid increments. Preserve their existing metallic appearance, value limits and
logging behavior. Make slow adjustments precise and fast flicks fluid. Retain arrows as an optional fallback. Test
on mobile touchscreens and deploy live."

This takes the place of what was settled when Knurl was built, that a swipe over the wheels scrolls the page
(`docs/reports/knurl-look.md`).

## The build

**A wheel goes with the finger.** Down raises, as the number over the window comes into it, and up lowers. A number
is as far as it is drawn, about 32 px, so a slow finger moves one at a time and lets go on the nearest.

**A flick runs on.** It leaves at the finger's own speed, slows as steel does, and stops exactly on a number, in
under a second even at its hardest. At an end it stops with a small nudge.

**The same numbers as the arrows.** The step, the limits and the weights the place has are one rule for the arrows,
the numbers beside the window and the wheel (`step` in `SetLogger.tsx`). The seconds of a hold turn too, the reps in
all of a reserve check, and a set that is being corrected.

**What is in the window is what is logged.** Log stops a wheel that still turns, and takes the number seen. If that
is 0 reps where the button said "Log set", the button changes to "Skip set" first and nothing is logged. A question
about a slip is asked again once a wheel has left the number it was about.

**The arrows are as they were,** and so is tapping a number to type it. Nothing needs a swipe. A press that shakes
by a few pixels is still a press.

**A tap on a wheel that turns only stops it.** Two fingers on a wheel still zoom the page. A page that is still moving
is stopped by a finger, wherever that lands, and no number changes.

**The steel is untouched.** Standing still, every pixel is as before, in both looks. Turning, the same numbers roll
past in the same type, under the same shade, and the brushed steel turns with them. The arrows, the pointers and the
knurling stay where they are.

**Classic is as it was:** arrows and typing.

**Stored:** nothing new. Nothing under `src/engine` changed.

## What is different for the owner

- **A swipe that starts on a wheel no longer scrolls the page.** It turns the wheel. A scroll can start anywhere else.
- **The length slider on Today.** Right after a drag along it, Chrome lost the next tap, wherever it was. That had
  been so since the slider shipped, was found by testing this, and is cured with it. The research page says how.

## Measured

On an Android 16 phone with Chrome 133, a virtual one of 384 x 754 pixels, by touches sent through Android itself:

- 36 px slowly: one number, up and down, on each wheel. The page never moved.
- 80 px in 80 ms: 45 to 85 or 90 lb, from one try to the next. 160 px in 50 ms: 34 numbers on, 90 to 260, and back.
- Log pressed as the weight ran past 200: "200 lb × 6 @ RIR 2".
- 16.7 ms from frame to frame, with none to four late in a turn.

On five screens from 320 to 844 pixels wide, one of them on its side, against the app as it was live: the wheels at
rest, being typed in and after an arrow are the same to the pixel in Knurl, and in Classic the page is the same element
by element. The long numbers were turned as well: 1002.5 lb, the four wheels of a reserve check, dumbbells in uneven
steps.

## The review

What an adversarial reading and the phone found, all fixed:

- The next tap after a flick was lost, Log's too. Chrome was flinging the page by a swipe that had never moved it.
- A mouse press that shook by 5 to 9 px on an arrow was lost.
- Half way between two numbers, neither was marked as the one in the window.
- A wheel pulled past its end and let go could jump to it.
- Log, tapped as the reps ran down to 0, would have logged a skip under a button that said "Log set".
- Two wheels let go in the same instant: the second one's number took the first one's away.
- A finger the phone takes for itself, for a pinch or a call, left the wheel where it had been drawn to. It goes back.
- "Keep" on a question about a slip would have logged the number asked about, with another one in the window.

## Tests

- New: `spin` (the numbers, the speed of a finger, a run and its end), `SetLogger.turn` (a finger on the wheels, on a
  clock of the test's own) and `e2e/knurlDials.spec.ts` (real touches in the browser at two sizes of phone, a mouse on
  the desktop). More in `DurationSelector` and `e2e/knurlLook.spec.ts`.
- `e2e/knurlLook.spec.ts` held the old rule for the wheels. That half of the test is gone, the length's half stays.
- The undo table (`tools/reverts/table_knurl_dials.txt`): 89 of this round's rules undone one at a time,
  every one caught. Nine are run in a browser. Five were caught only once a test was written or sharpened for them.
- The 33 entries of older tables on lines this round changed: every one caught.

## Limits

- It was tried on a virtual phone and in Chromium on a computer, not on the owner's own phone.
- How far a flick should run is a matter of feel. The numbers are in one place (`spin.ts`) and easy to change.
- The rest are on the research page.

## Verification

On the code that is live, `cf7e361`:

- Unit: 5,570 passed + 5 skipped by design (739 files), the day rules in two more zones, and the screens' tests again
  in Knurl, 968 passed; in CI and in the deploy. Here two of the week planner's tests ran out of time with eight at work
  at once, and passed when their file ran by itself.
- Browser: 554 passed + 41 skipped by design, here and in the deploy (Deploy Pages run 52066371867). In CI one of them,
  a page reload in the test of the lifter's own pictures, passed on its second try.
- Live: the marker reads `cf7e361`; against the live app 549 passed + 46 skipped by design, each test given 90 s.
- Live, on the virtual phone, with the live app's own files and Android's own touches: the six steps for the live URL
  below, each as written, and no error on the page.

## Review on the phone

None of it is left to do. What the owner's phone can still show is in `docs/reports/consolidated-phone-review.md`, 1P: a
swipe up that starts on a wheel moves the page and not the weight, and the tap after a drag along the length counts.
