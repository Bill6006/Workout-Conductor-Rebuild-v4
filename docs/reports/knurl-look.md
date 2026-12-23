# The Knurl look, its accent colors, and the way back to Classic (2026-12-23)

Built on the owner's word of 2026-12-23, outside the rounds, as its own chunk. YELLOW: waiting for
the owner's phone review, like every round since 2026-10-11.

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
  before.
- **The rest** runs in the place of the numbers, with a smaller clock (84 px). Over, or while a set is
  corrected or notes or plates are open, it is one line, so nothing in use is under it.
- **The exercise's sheet** is one page with a bar that jumps to its parts, not separate tabs, so
  nothing is a tap further away.
- **Setup** has a filled bar for its steps, as in Classic, not seven plates.
- **The rest, the hold and Stop** are yellow in the lime accent, as in the mock-up, so what is running
  never looks like the lime button that logs.
- What a change did, with its Undo, stands right under the workout's top strip until it is put away.
  What a new length changed stands under the length, on Today and in a workout.

### Kept in reach

One thing at a time stands at the bottom of a workout (`src/components/Dock/bottom.ts`):

- **The set in front of you,** with the exercise's tools, never over the exercise's name. While a
  logged set of a superset's other move is corrected, that one stands there instead.
- **The rest, large, while it runs.** Once it is over, the numbers come back with its one line over
  the tools. A set corrected during a rest has the bottom, with the same line in it.
- **Nothing but the rest's one line** while notes or plates are open, on a phone on its side, and while
  the keyboard is up. A reserve check is too tall to dock and stays in the page.

Start and Done dock the same way. The page leaves room for whatever is docked and for the strip on
top, so what takes the focus is never behind either, and what a tap opens further down (notes, plates,
another exercise, a save that failed) comes into view. Messages and the offer of a new version stand
over the dock.

**A double tap counts once.** Log, Skip and the next set's Log share one place, so for 450 ms after
what stands there has changed, the page takes no press. That is as long as the log button has always
waited by itself. A page just opened takes the first tap at once.

## Evidence

No training rule is touched, so no research. For the screen: touch targets of 44 px and more, and text
contrast of 4.5 to 1 (3 to 1 for large text), as WCAG 2.2 asks at AA.

## Measured

Synthetic lifters only.

- **Contrast,** read off the pixels because the automatic check skips text over metal: 14 screens in all
  five accents, 16,060 pieces of text, none too faint.
- **Every page, word by word and control by control,** in both looks from the same state
  (`src/app/bothLooks.screens.test.tsx`): whatever Classic says or lets you press, Knurl does too. What
  Knurl adds is written down in the test.

## Tests

- `npm run test:unit` draws every screen's tests twice, in Classic and in Knurl
  (`scripts/test-knurl.mjs`).
- The browser suite runs in Knurl; its main flows run again in Classic (the `classic` project).
  `E2E_LOOK=classic npx playwright test` runs all of it in Classic.
- `e2e/knurlLook.spec.ts`: the look and the accent, a workout the same in either look, a swipe over the
  wheels and the length changing nothing, the docks, the contrast.
