# The Knurl look, its accent colors, and the way back to Classic (2026-12-23)

Built on the owner's word of 2026-12-23, outside the rounds, as its own chunk. Live since 2026-12-24 (`769bf53`);
lower, and lit, since later that day (`e57b74c`).
YELLOW: waiting for the owner's phone review, like every round since 2026-10-11.

## The ask

After choosing the Knurl mock-up of two ideas drawn on 2026-12-22, the owner asked whether it can go
in "without breaking anything", with "being able to change the theme of this look", "the accents and
stuff", and "somewhere in the settings" a way "to switch it back to the classic look which is the way
that my app currently looks right now", making "sure none of the features or intelligence break during
the process".

What the owner had settled on the mock-up before: the logging wheels stay metal; steel and one accent
color, no rainbow; pictures in their own colors; the accents orange, red, gold, blue and the app's own
lime.

## The build

**One app, two looks.** There is one set of screens, and the look only says how it is drawn. The page
carries `data-look` and `data-accent`; every part's stylesheet ends with one block for Knurl, and no
rule of Classic was changed or removed. Where Knurl lays a part out differently the same pieces, with
the same handlers, names and roles, are put in another order.

**Settings, Look:** Knurl or Classic, and in Knurl the accent color: orange, red, gold, lime or blue.
Either takes effect at once, stays on this device, and needs no reload. The app opens in Knurl with
orange; Classic keeps its lime, and the accent picked is there again on the way back.

**Nothing under `src/engine` changed**, and nothing in how a workout is planned, logged, saved or
copied to the cloud.

**Stored:** two new optional settings on the device, `look` and `accent`. One that cannot be read is
dropped alone. No stored enum extended. An older copy of the app passes both by.

### Where the app differs from the mock-up

- **The number wheels do not roll under a finger.** A swipe that starts on one scrolls the page, as
  today, so a scroll never changes a weight. The arrows and tapping the number to type it work as
  before. (Wheels that turn were live for some hours on 2026-12-27, and were taken out on the owner's
  word: `docs/reports/knurl-dials.md`.)
- **The rest** runs in the place of the numbers, with a smaller clock (72 px). Over, or while a set is
  corrected or notes or plates are open, it is one line, so nothing in use is under it.
- **The exercise's sheet** is one page with a bar that jumps to its parts, not separate tabs, so
  nothing is a tap further away.
- **Setup** has a filled bar for its steps, as in Classic, not seven plates.
- **The rest, the hold and Stop** are yellow in the lime accent, as in the mock-up, so what is running
  never looks like the lime button that logs. The owner chose to keep it that way (2026-12-24).
- What a change did, with its Undo, stands right under the workout's top strip until it is put away.
  What a new length changed stands under the length, on Today and in a workout.

### Kept in reach

One thing at a time stands at the bottom of a workout (`src/components/Dock/bottom.ts`):

- **The set in front of you,** with the exercise's tools, never over the exercise's name. While a
  logged set of a superset's other move is corrected, that one stands there instead.
- **The rest, large, while it runs.** Once it is over, the numbers come back with its one line over
  the tools. A set corrected during a rest has the bottom, with the same line in it.
- **Nothing but the rest's one line** while notes or plates are open, on a phone on its side, while the
  keyboard is up, and once the page is scrolled past the exercise, so the clock is always on the
  screen. A reserve check is too tall to dock and stays in the page.
- **The rest, still large, at the end of the page,** running or over: were it to give way there, the
  page would drop. Continue, or a little way back up, brings the numbers.

The page behind never moves by itself as a rest runs out, nor jumps as a finger scrolls: only the numbers
come up to the bottom. The line has a place over the tools only where they stand there, and from then on
the place keeps its height; where they stand higher up, the line is at the bottom by itself, and changes
places with the tools once a finger has scrolled back (`src/components/Dock/usePast.ts`).

Start and Done dock the same way. The page leaves room for whatever is docked and for the strip on
top, so what takes the focus is never behind either, and what a tap opens further down (notes, plates,
another exercise, a save that failed) comes into view. Messages and the offer of a new version stand
over the dock.

**A press lands on what the finger saw, or counts for nothing,** all over the app
(`src/core/look/strayPress.ts`). Two things change a page under a finger:

- **A tap.** Skip gives way to Log, a card goes and the numbers come up, a sheet closes over Pause: a
  double tap would press both. Once what was tapped is no longer where it was tapped, a second tap there
  presses nothing for 450 ms, as long as the log button has always waited by itself. What stays takes
  every tap: an arrow tapped ten times counts ten. So does +15 s, which moves as the rest starts again,
  where it is by then; and a run of taps on −15 s presses nothing else once the rest is over.
- **The clock.** A rest runs out and the numbers come up, or a coach's offer about it goes; a hold runs
  out and Log moves up to where its Stop was. For 450 ms a press counts only on what could be pressed in
  that place just before, and +15 s, seen there, has it where it is now.

A swipe scrolls as ever, and the keyboard never waits. Classic is as it was, its
double taps too: asked whether it should get this rule, the owner chose to leave it (2026-12-24).

On a page scrolled no further than Log needs, the rest's line, running or over, can be under the tabs: on
a small phone, and on any while a coach's card stands on top. Log, or Save, comes first there.

### Lower, and lit (2026-12-24)

After a first workout in Knurl the owner found the coach's prompt hard to notice, and the wheels so tall
that the sets done and to come were hidden behind them. That the numbers stay put while the page scrolls
under them, they like; and rather than have it cramped, they would scroll a little. On a phone of their
size (384x754), in CSS pixels:

|                                      | Before     | Now        |
| ------------------------------------ | ---------- | ---------- |
| The numbers, Log set and the tools   | 422        | 330        |
| ... in a warm-up                     | 507        | 378        |
| A wheel, and the number in it        | 158 and 57 | 112 and 44 |
| Log set                              | 64         | 54         |
| The rest                             | 295        | 251        |
| The strip on top                     | 115        | 97         |
| The row of a set                     | 51         | 43         |
| The coach's prompt after a short set | 268        | 239        |

- **The sets done and to come stand above the numbers** where a lift begins; before, they were behind
  them. After many sets, under a long name or under a prompt it still takes a short scroll.
- **What the coach asks is lit:** the accent round it, along its edge and in its name, with a short glow as
  it comes, which a phone set to less motion leaves out. A warning about safety is taped off in stripes,
  in any accent, and a card with nothing to ask is a plain one. What a set changed has the lit edge too,
  here and on Today.
- **It is seen as it comes** (`src/components/Dock/useInView.ts`). A prompt stands at the top of the page,
  and on a page scrolled a little the browser keeps what is read in its place, so it came in out of
  sight. Now the page goes to its top for it, once: only as the answer to the lifter's own set, and only
  while a rest runs; between the two moves of a superset it waits for that. What a set changed moves
  nothing, nor does the clock, or the app opened again. The prompt comes before what the set changed, so
  both its answers are above the rest's clock.
- **A rest the lifter ends** leaves the page where it is, to the pixel, unless the next set's numbers would
  be under the tabs, as after a prompt left unanswered: then they come up.
- **A message, or the offer of a new version,** stands clear of the numbers wherever they end: on a tall
  screen that is now higher up than the bottom (`useOverDock`, `src/components/Dock/useDock.ts`). In large
  text the offer may stand over the bar on top, and with too little room on both sides of the numbers it
  takes the side with more.

## Evidence

No training rule is touched, so no research. For the screen: touch targets of 44 px and more (since the
wheels are lower, 40 for their arrows, whose area reaches past what is drawn, and 38 for what is in a
set's row; WCAG 2.2 asks for 24 at AA), and text contrast of 4.5 to 1 (3 to 1 for large text), as it asks
at AA.

## The review

An independent reviewer read the change and used the app in both looks, on phones from 360x740 to
412x839, on its side and with the keyboard up. Classic held. In Knurl it found nine problems, all fixed:

1. a double tap on Log or Skip could log a set nobody did, or open Plates;
2. "Rest done" lay over the tools and part of Log on a page not yet scrolled;
3. a running rest lay over the set being corrected and the note being typed;
4. the offer of a new version lay over the docked button;
5. what a new length changed, a save that failed and an exercise opened from Whole workout appeared
   out of sight;
6. so did Plates and Notes;
7. the keyboard's way through the page passed controls hidden behind the rest, and a question about a
   mistyped weight moved the page further than it needed;
8. text twice as large made a 360 px phone scroll sideways;
9. a second finger on the length set it.

It also named three tests too weak to have caught these.

A second pass found Classic the same as the live app in 29 states on two phones and 16 on their side,
and in Knurl what the first fixes had left or brought:

1. Continue, or Skip while correcting a set, tapped twice on the one-line rest pressed Log or Save;
2. Log was not taken for a moment after the keyboard closed, nor the first tap on a page a tab opened;
3. the rest left the screen once the page was scrolled down to Whole workout;
4. the keyboard's focus was lost as a rest ran out.

The rest became the last thing in the page.

A third pass found Classic the same again and the fixes holding, and what a rule for the bottom of a
workout alone does not reach:

1. "Not now" on a coach's card, tapped twice, pressed an arrow of the numbers that came up;
2. a sheet's ×, tapped twice, paused the workout;
3. the rest's line left the screen at the end of a superset's page, and of any page with the list closed;
4. a wanted press was lost where only the rest's words had changed: Save just after a rest ran out, an
   arrow tapped fast;
5. the page jumped as the large rest gave way at its end.

So the rule for a double tap now looks at what was tapped, anywhere in the app, in place of a wait for the
whole page; and the rest's line keeps its place.

A fourth pass found those fixed and Classic the same, and what was left lies with the clock:

1. a rest that ran out while the page was scrolled uncovered the page itself: a finger on its way to +15 s
   could land on a logged set's Undo;
2. the wait after a hold came up to a second late: a late Stop started a new hold, and a wanted Log was lost;
3. 15 s taken off by a tap, which ended the rest, stopped the whole dock for a moment;
4. the page dropped as the large rest ran out at its end;
5. the large rest gave way up to a second after Whole workout was opened under it;
6. in a browser's tab, a phone that was turned lost its place on the page.

A fifth found those fixed but for the first two, where the wait was laid on the places a press might go
wrong, and missed some:

1. a press on the lower part of a hold's Stop, just after the hold ran out, logged the set;
2. numbers in sight above the large rest took no press for a moment as it ran out, though they had not moved;
3. +15 s tapped twice on a rest that was over added it once;
4. the page dropped by the line's height as a finger scrolled up from its end;
5. Skip, tapped again and again right after Log, never answered.

So the rule now asks of each press whether what it lands on was there, in place of guessing where one may
land; and the line stands by itself where the numbers are higher up.

A sixth found those fixed, Classic the same in 29 states and 133 presses at random right, and:

1. a coach's offer about the rest goes by a clock of its own: "Not now", pressed just as the rest ended,
   could take back the set just logged;
2. +15 s pressed in the second after "Go", as the rest gave way, was lost;
3. a run of taps on −15 s that went on after the rest was over could log a set (found while it ran).

All three are fixed, each fix in this section has its own test, and a last check of them on two phones
found nothing new. Left as they are, since at worst a press is lost once and the next counts, or a sheet
opens:

- for the 450 ms after a rest has run out, what the finger's own tap or swipe has just brought up takes no
  press, nor does what was less than half in sight;
- from then on, a press on the place where the large rest had its +15 s is for what stands there by now.

### The lower block's own review

Independent passes again, on phones from 320 to 430 wide, on their side, in large text. Classic held in each.
The first found nine problems, all fixed:

1. the page went to its top for every set that changed the plan, and could leave the next set's numbers
   under the tabs;
2. Skip did not bring the numbers back where they are part of the page: Notes or Plates open, a small phone,
   or one on its side;
3. both answers to a prompt could be behind the rest's clock;
4. the page crept a few pixels at every Skip;
5. a warning that went on to the next lift was not shown;
6. an ordinary set took the page to a notice already read, after the app was opened again;
7. the target under a wheel, which opens Plates, was small to a thumb and close to Log set;
8. a card with nothing to ask was lit like a prompt;
9. a warning about safety looked like a tip, in orange.

GitHub's browser tests found that the offer of a new version lay over the first lines of the lower block on
a tall screen.

The second pass found the one that mattered most, in those fixes: where the numbers are part of the page, a
rest ended with Skip left the app blank at the next step, in a new enough browser. Nothing logged was lost.
Such a browser gives a promise for a scroll, and React was handed it to call. No test had seen it, for the
tests' own scrolling gave nothing back; it gives a promise now, on every screen. The pass also found the
offer over the numbers in large text, fixed; and a reserve check, taller than the screen, whose Log set is a
short swipe down after Skip, left so, since its words are to be read first.

A third pass found the blank page gone, in every way it knew to end a rest or leave the page, and two smaller
faults in where the offer stands: it did not follow a rest's line that is a clock again, once notes are
closed or the phone is upright, and with too little room it covered more than it had to. Both are fixed.
That pass's own steps, run again, find what is docked clear of it in a phone's normal text, but for a frame or
two as the page moves; in a few places on the page it stands over the bar on top instead. In text half as
large again it still covers up to 109 px of the numbers in some places, until it is answered.

## Measured

Synthetic lifters only.

- **Classic against the live app,** the same lifter and the same taps side by side: 450 pictures of every page
  and of a workout's steps, at 412x839, 360x740 and 1280x800, are the same to the pixel. In the words, only
  the build's own commit in Settings differs. (The browser's guess at the free space on the computer was
  left out of the comparison: it changes by itself.)
- **An update in the middle of a workout,** from the live app to this one and back, on two phones: the
  same sets, the rest still running, the pause and the save all carry over, and opening the new version
  changes nothing stored. The app as it was before opens a workout kept by this one.
- **Contrast,** read off the pixels because the automatic check skips text over metal: 14 screens in all
  five accents, 16,060 pieces of text, none too faint.
- **Every page, word by word and control by control,** in both looks from the same state
  (`src/app/bothLooks.screens.test.tsx`): whatever Classic says or lets you press, Knurl does too. What
  Knurl adds is written down in the test.
- **Scrolling** costs about the same per frame: Today 0.6 ms in Classic and 1.0 in Knurl, a workout 2.8
  and 3.0, of the 16.7 a frame has.
- **Size:** the code is 1431 KB (1404 before; 426 zipped, 416 before), the styles 198 KB (82 before; 33
  zipped, 15 before), with one typeface of 232 KB and three small pictures of metal, 28 KB together. The
  whole app, exercise pictures included, went from 7.6 to 8.0 MB.

## Tests

- `npm run test:unit` draws every screen's tests twice, in Classic and in Knurl
  (`scripts/test-knurl.mjs`).
- The browser suite runs in Knurl; its main flows run again in Classic (the `classic` project).
  `E2E_LOOK=classic npx playwright test` runs all of it in Classic.
- `e2e/knurlLook.spec.ts`: the look and the accent, a workout the same in either look, a swipe over the
  wheels and the length changing nothing, the tap after a drag along the length, the docks on three
  phones, a finger's double taps, the rest in sight wherever the page is scrolled, a superset's too, what
  a tap opens, text twice as large, the contrast.
- GitHub, on the build that shipped (`769bf53`, Deploy Pages run 51551412395): 4544 unit tests in 702
  files, the 177 local-day tests in two time zones, 855 screen tests again in Knurl, and 525 browser
  tests (31 more are skipped by design). The whole browser suite in Classic, on the owner's computer:
  490 passed + 29 skipped by design. Live suite from the owner's machine: 520 passed + 36 skipped by design, each test given 90 s. One of them, a restored cloud token's notice, first looked too late on two of the three sizes: the notice goes with the first sync, in either look, and in Knurl the page takes a little longer to load over the network. The test now holds that sync until it has read the notice, and passes on all three.
- GitHub, on the lower, lit build (`e57b74c`, Deploy Pages run 51641142386): 4572 unit tests in 703 files,
  the 177 local-day tests in two time zones, 883 screen tests again in Knurl, and 535 browser tests
  (36 more are skipped by design). Live suite from the owner's machine: 530 passed + 41 skipped by
  design, each test given 90 s. The phone steps of 1P, walked on the live app as a new visitor at the
  owner's size, each do what they say.
- **Reverts:** `tools/reverts/mutate-knurl-look.py`, 225 entries, every one caught.

## Review on the phone

`docs/reports/consolidated-phone-review.md`, blocks 1P and 2H.
