"""The Knurl look's mutation checks (2026-12-23, docs/reports/knurl-look.md): which look the page wears
and that it is kept, what Knurl draws in place of a part, where it puts what both looks have, and what
it docks. Revert each part alone, run its tests, expect a failure, restore. Prints KILLED (a test
failed) or SURVIVED (every test still passed).

  python mutate-knurl-look.py --repo=PATH            run every entry in a copy of the repository
  python mutate-knurl-look.py --repo=PATH L1 D3      run the entries whose names start with these
  python mutate-knurl-look.py --repo=PATH --check    only check that every anchor is found once

How it looks is checked in a browser (e2e/knurlLook.spec.ts), not here. The table below is data:
nothing in it runs. It is written from table_knurl_look.txt: edit the .txt, then run
table_knurl_look.py.
"""
import os
import pathlib
import re
import subprocess
import sys

# The repository this runner sits in (tools/reverts/ -> the root). Run it in a copy instead, with
# --repo=PATH; see tools/reverts/README.md.
ROOT = pathlib.Path(__file__).resolve().parents[2] if "__file__" in globals() else pathlib.Path.cwd()
for _flag in sys.argv[1:]:
    if _flag.startswith("--repo="):
        ROOT = pathlib.Path(_flag.split("=", 1)[1])

LOOK = "src/core/look/look.ts"
SETTINGS = "src/core/validation/settings.ts"
ROWS = "src/features/settings/LookRows.tsx"
BAR = "src/components/SessionBar/barPlan.ts"
SLIDER = "src/components/DurationSelector/LengthSlider.tsx"
LENGTH = "src/components/DurationSelector/DurationSelector.tsx"
JUMPS = "src/components/ExerciseDetail/SheetJumps.tsx"
SHEET = "src/components/ExerciseDetail/ExerciseDetailSheet.tsx"
LOGGER = "src/components/SetLogger/SetLogger.tsx"
WEEKS = "src/components/Charts/Bars.tsx"
TEMPO = "src/components/TempoBar/TempoBar.tsx"
REST = "src/components/RestTimer/RestTimer.tsx"
HEADER = "src/components/Screen/Screen.tsx"
ICON = "src/components/RowIcon/RowIcon.tsx"
USEDOCK = "src/components/Dock/useDock.ts"
USEVIEW = "src/components/Dock/useInView.ts"
BOTTOM = "src/components/Dock/bottom.ts"
TALL = "src/components/Dock/useTall.ts"
HOLD = "src/components/HoldTimer/HoldTimer.tsx"
DOCK = "src/components/Dock/Dock.tsx"
PAST = "src/components/Dock/usePast.ts"
TAP = "src/core/look/strayPress.ts"
CLOCK = "src/core/time/clock.ts"
CLOCKED = "src/core/look/ByTheClock.ts"
APP = "src/app/App.tsx"
PANELS = "src/features/workout/EntryPanels.tsx"
ACTIVE = "src/features/workout/ActiveWorkoutScreen.tsx"
TODAY = "src/features/today/WorkoutPreviewCard.tsx"
TOAST = "src/components/Toast/Toast.tsx"
UPDATE = "src/app/pwa/UpdatePrompt.tsx"

T_LOOK = "src/core/look/look.test.ts"
T_ROWS = "src/features/settings/lookRows.test.tsx"
T_BAR = "src/components/SessionBar/barPlan.test.ts"
T_LENGTH = "src/components/DurationSelector/DurationSelector.test.tsx"
T_JUMPS = "src/components/ExerciseDetail/SheetJumps.test.tsx"
T_WHEELS = "src/components/SetLogger/SetLogger.wheels.test.tsx"
T_SLIP = "src/components/SetLogger/SetLogger.slip.test.tsx"
T_PAST = "src/components/Dock/usePast.test.tsx"
T_VIEW = "src/components/Dock/useInView.test.tsx"
T_WEEKS = "src/components/Charts/Bars.test.tsx"
T_TEMPO = "src/components/TempoBar/TempoBar.test.tsx"
T_REST = "src/components/RestTimer/RestTimer.test.tsx"
T_HEADER = "src/components/Screen/Screen.test.tsx"
T_ICON = "src/components/RowIcon/RowIcon.test.tsx"
T_DOCK = "src/components/Dock/Dock.test.tsx"
T_HOLD = "src/components/HoldTimer/HoldTimer.test.tsx"
T_BOTTOM = "src/components/Dock/bottom.test.ts"
T_TALL = "src/components/Dock/useTall.test.tsx"
T_TAP = "src/core/look/strayPress.test.tsx"
T_CLOCK = "src/core/time/clock.test.tsx"
T_PANELS = "src/features/workout/EntryPanels.test.tsx"
T_LAYOUT = "src/app/knurlLayout.screens.test.tsx"
T_BOTH = "src/app/bothLooks.screens.test.tsx"
T_UPDATE = "src/app/pwa/UpdatePrompt.test.tsx"

# (name, file, old, new, tests, nth): old and new may be a list of (old, new) pairs.
MUTATIONS = [
    # Which look the page wears, and that it is kept.
    ("L1 the app opens in Knurl until the lifter chooses", LOOK,
     "export const DEFAULT_LOOK: Look = 'knurl';", "export const DEFAULT_LOOK: Look = 'classic';",
     [T_LOOK, T_ROWS], None),
    ("L2 ... in orange", LOOK,
     "export const DEFAULT_ACCENT: Accent = 'orange';", "export const DEFAULT_ACCENT: Accent = 'red';",
     [T_LOOK, T_ROWS], None),
    ("L3 Classic wears no accent", LOOK,
     "  const wanted = look === 'knurl' ? accent : undefined;", "  const wanted = accent;", [T_LOOK], None),
    ("L4 the phone's status bar follows the look", LOOK,
     "  document.querySelector('meta[name=\"theme-color\"]')?.setAttribute('content', PAGE_TOP[look]);\n",
     "", [T_LOOK], None),
    ("L5 a part laid out differently hears of the change", LOOK,
     "  for (const listener of listeners) listener();\n", "", [T_LOOK, T_ROWS], None),
    ("L6 a page nothing was put on is Classic", LOOK,
     "dataset.look === 'knurl' ? 'knurl' : 'classic';", "dataset.look === 'classic' ? 'classic' : 'knurl';",
     [T_LOOK], None),
    ("L7 the saved look is on the page before the first screen", LOOK,
     "  follow();\n  return source.subscribe(follow);", "  return source.subscribe(follow);", [T_LOOK], None),
    ("L8 ... and follows the setting", LOOK,
     "  return source.subscribe(follow);", "  return source.subscribe(() => undefined);", [T_LOOK], None),
    ("L9 a look it does not know is none, and loses nothing beside it", SETTINGS,
     "  look: z.enum(LOOKS).optional().catch(undefined),", "  look: z.enum(LOOKS).optional(),", [T_LOOK], None),
    ("L10 ... an accent too", SETTINGS,
     "  accent: z.enum(ACCENTS).optional().catch(undefined),", "  accent: z.enum(ACCENTS).optional(),",
     [T_LOOK], None),
    ("L11 ... kept on the device", SETTINGS,
     "  look: z.enum(LOOKS).optional().catch(undefined),\n", "", [T_LOOK, T_ROWS], None),
    ("L12 ... the accent too", SETTINGS,
     "  accent: z.enum(ACCENTS).optional().catch(undefined),\n", "", [T_LOOK, T_ROWS], None),
    ("L13 the accent is offered in Knurl alone", ROWS,
     "      {look === 'knurl' ? (\n", "      {look ? (\n", [T_ROWS], None),

    # The session's bar.
    ("B1 a plate is as wide as its part's time, setting up among it", BAR,
     "    return work + rest + setup;", "    return work;", [T_BAR], None),
    ("B2 ... and the bar full, the warm-up with it", BAR,
     "  const all = warmupSeconds + seconds.reduce((sum, part) => sum + part, 0);",
     "  const all = seconds.reduce((sum, part) => sum + part, 0);", [T_BAR], None),
    ("B3 the part under way is lit, not the one that leads", BAR,
     "          : block.id === underWay.currentId\n", "          : index === 0\n", [T_BAR], None),
    ("B4 a part done is steel", BAR,
     "        ? underWay.isDone(block)\n          ? 'steel'", "        ? underWay.isDone(block)\n          ? 'todo'",
     [T_BAR], None),
    ("B5 the minutes under it keep clear of the last", BAR,
     "at < total * 0.83 && at < total - step * 0.95;", "at < total;", [T_BAR], None),

    # The length: the slider over the select.
    ("S1 the length changes once, as the finger lifts, never while it drags", SLIDER,
     "    start.dragged = true;\n    setHeld(nearest(event.clientX));\n",
     "    start.dragged = true;\n    setHeld(nearest(event.clientX));\n    onPick(DURATION_CHOICES[nearest(event.clientX)]!);\n",
     [T_LENGTH], None),
    ("S2 a swipe that scrolls the page changes nothing", SLIDER,
     "        onPointerCancel={cancel}\n", "        onPointerCancel={up}\n", [T_LENGTH], None),
    ("S3 the length already chosen is not chosen again", SLIDER,
     "    if (picked === undefined || index === chosen) {", "    if (picked === undefined) {", [T_LENGTH], None),
    ("S4 a second finger or another button does nothing", SLIDER,
     "    if (!event.isPrimary || event.button !== 0) return;\n", "", [T_LENGTH], None),
    ("S4b ... nor moves the puck beside the first", SLIDER,
     "    if (start?.finger !== event.pointerId) return;\n", "    if (!start) return;\n", [T_LENGTH], None),
    ("S4c ... nor sets the length as it lifts", SLIDER,
     "    if (from.current?.finger !== event.pointerId) return;\n    from.current = null;\n    const index",
     "    if (!from.current) return;\n    from.current = null;\n    const index", [T_LENGTH], None),
    ("S4d ... nor takes it back as it goes", SLIDER,
     "    if (from.current?.finger !== event.pointerId) return;\n    from.current = null;\n    setHeld(null);\n",
     "    from.current = null;\n    setHeld(null);\n", [T_LENGTH], None),
    ("S5 the puck waits for the rebuilt session", SLIDER,
     "    void Promise.resolve(onPick(picked)).then(settle, settle);",
     "    void onPick(picked);\n    settle();", [T_LENGTH], None),
    ("S6 the select stays for a keyboard and a screen reader", LENGTH,
     "        {select}\n      </LengthSlider>", "      </LengthSlider>", [T_LENGTH, T_BOTH], None),
    ("S7 a drag along the length flings no page", SLIDER,
     "    along?.addEventListener('touchmove', claim, { passive: false });\n", "", [T_LENGTH], None),
    ("S7b ... one up or down still scrolls it", SLIDER,
     "      if (Math.abs(finger.clientX - start.x) > Math.abs(finger.clientY - start.y))\n        event.preventDefault();",
     "      event.preventDefault();", [T_LENGTH], None),
    ("S7c ... as does what may be a tap", SLIDER,
     "!start?.dragged || !finger", "!start || !finger", [T_LENGTH], None),
    ("S7d ... and two fingers zoom it", SLIDER,
     " || event.touches.length > 1", "", [T_LENGTH], None),

    # The wheels.
    ("W1 a wheel shows the number each arrow brings", LOGGER,
     "      above: above === current ? '' : String(above),", "      above: String(current),", [T_WHEELS], None),
    ("W2 ... and nothing past the last one", LOGGER,
     "      below: below === current ? '' : String(below),", "      below: String(below),", [T_WHEELS], None),
    ("W3 ... by the weights the place has", LOGGER,
     "    roundWeight(nudge(values.weight ?? target.weight ?? 0, direction, available, weightStep));",
     "    roundWeight((values.weight ?? target.weight ?? 0) + direction * weightStep);", [T_WHEELS], None),
    ("W4 ... out of the way of a number being typed", LOGGER,
     "        {knurl && typing !== field ? (\n          <span className={styles.neighbour} aria-hidden=\"true\">\n            {extra.wheel?.above}",
     "        {knurl ? (\n          <span className={styles.neighbour} aria-hidden=\"true\">\n            {extra.wheel?.above}",
     [T_WHEELS], None),
    ("W5 ... and Classic has none", LOGGER,
     "      {knurl ? <i className={styles.drum} aria-hidden=\"true\" /> : null}",
     "      <i className={styles.drum} aria-hidden=\"true\" />", [T_WHEELS], None),

    ("W6 a question about a slip moves the page only as far as it needs", LOGGER,
     "    if (knurl) changeRef.current?.scrollIntoView?.({ block: 'nearest' });\n", "", [T_SLIP], None),
    ("W7 ... rather than put it in the middle", LOGGER,
     "focus({ preventScroll: knurl });", "focus();", [T_SLIP], None),

    # The exercise's sheet.
    ("J1 a jump goes to its part", JUMPS,
     "    body.scrollTop += top - body.getBoundingClientRect().top - 8;\n", "", [T_JUMPS], None),
    ("J2 the bar marks the part in view", JUMPS,
     "      if (current?.dataset.sheetPart) setHere(current.dataset.sheetPart);\n", "", [T_JUMPS], None),
    ("J3 ... the last one at the end, however short", JUMPS,
     "      const current = atEnd\n", "      const current = atEnd && all.length === 0\n", [T_JUMPS], None),
    ("J4 every part is on the sheet", SHEET,
     "                  {setsAndOrder}\n                  {max}\n", "                  {setsAndOrder}\n",
     [T_BOTH, T_LAYOUT], None),
    ("J5 ... swaps before how to", SHEET,
     "      ...(swaps ? [{ id: 'swaps', label: 'Swaps', content: swaps }] : []),\n", "", [T_LAYOUT, T_BOTH], None),

    # Small parts.
    ("P1 this week says none before its first session", WEEKS,
     "              ) : index === weeks.length - 1 ? (\n                <span className={styles.plateNone}>0</span>\n              ) : null}",
     "              ) : null}", [T_WEEKS], None),
    ("P2 the phases that wait are as dim as they were in Classic", TEMPO,
     "{ classic: 0.45, knurl: 0.62 }", "{ classic: 0.62, knurl: 0.62 }", [T_TEMPO], None),
    ("P3 ... and readable on steel", TEMPO,
     "{ classic: 0.45, knurl: 0.62 }", "{ classic: 0.45, knurl: 0.45 }", [T_TEMPO], None),
    ("P4 the way on is in the middle of the rest's buttons in Knurl alone", REST,
     [("          {knurl ? skip : longer}\n", "          {skip}\n"), ("          {knurl ? longer : skip}\n", "          {longer}\n")],
     "", [T_REST], None),
    ("P5 a sentence stands under the title in Knurl", HEADER,
     "const below = knurl && intro !== undefined && intro.length > BESIDE_TITLE;", "const below = false;",
     [T_HEADER], None),
    ("P6 ... and beside it in Classic", HEADER,
     "const below = knurl && intro !== undefined && intro.length > BESIDE_TITLE;",
     "const below = intro !== undefined && intro.length > BESIDE_TITLE;", [T_HEADER], None),
    ("P7 a row's sign is Knurl's alone", ICON,
     "  if (!knurl || name === undefined || !known(name)) return null;",
     "  if (name === undefined || !known(name)) return null;", [T_ICON], None),

    # What stands at the bottom of a workout: one thing at a time.
    ("E1 nothing but a rest's line on a short screen", BOTTOM,
     "    state.tall &&\n    state.numbers !== null &&", "    state.numbers !== null &&", [T_BOTTOM], None),
    ("E2 a reserve check is too tall to dock", BOTTOM, "    !state.checking &&\n", "", [T_BOTTOM], None),
    ("E3 notes being typed have nothing over them", BOTTOM, "    !state.panelHere &&\n", "", [T_BOTTOM], None),
    ("E4 a running rest has the bottom to itself", BOTTOM,
     "    (state.rest !== 'running' || correcting);", "    true;", [T_BOTTOM], None),
    ("E5 ... but for a set being corrected", BOTTOM,
     "    (state.rest !== 'running' || correcting);", "    state.rest !== 'running';", [T_BOTTOM], None),
    ("E6 the rest is large while it runs, and only then", BOTTOM,
     "(state.rest === 'running' || (state.rest === 'over' && state.stays))", "state.rest !== null",
     [T_BOTTOM], None),
    ("E6b ... or where the page would drop without it", BOTTOM,
     " || (state.rest === 'over' && state.stays)", "", [T_BOTTOM], None),
    ("E7 ... one line on a short screen", BOTTOM,
     "const clear = state.tall && !correcting", "const clear = !correcting", [T_BOTTOM], None),
    ("E8 ... one line while a set is corrected in the page", BOTTOM,
     " && !correcting && !state.panelAnywhere", " && !state.panelAnywhere", [T_BOTTOM], None),
    ("E9 ... one line while notes are open", BOTTOM,
     " && !correcting && !state.panelAnywhere", " && !correcting", [T_BOTTOM], None),
    ("E10 the screen's height is followed as it changes", TALL,
     "  media.addEventListener('change', onChange);\n", "", [T_TALL], None),
    ("E11 ... from as tall as the numbers, the strip and the tabs need", TALL,
     "'(min-height: 720px)'", "'(min-height: 420px)'", [T_TALL], None),

    # The press just after the clock has changed what is on the screen.
    ("G1 what the clock has changed takes no press for a moment", TAP,
     "      if (saw !== undefined) stray ??= { saw };\n", "", [T_TAP], None),
    ("G1b ... and only for a moment", TAP, "late(look, at) ? seenBefore(look, x, y) : undefined",
     "seenBefore(look, x, y)", [T_TAP], None),
    ("G2 ... but for what was there", TAP, "  if (thing && there.includes(named(thing))) return undefined;\n", "",
     [T_TAP], None),
    ("G2b ... in that place", TAP,
     "    x >= place.left && x <= place.right && y >= place.top && y <= place.bottom ? [what] : [],\n",
     "    place ? [what] : [],\n", [T_TAP], None),
    ("G2c ... in sight, not under something", TAP,
     "    if (pressedAt(place.left + place.width / 2, place.top + place.height / 2) === named(thing))\n", "",
     [T_TAP], None),
    ("G2d ... or drawn there again", TAP,
     [("      places.set(named(thing), place);", "      places.set(thing, place);"),
      ("there.includes(named(thing))", "there.includes(thing)")], "", [T_TAP], None),
    ("G3 ... and for the page itself", TAP, "  return moved ?? (thing ? null : undefined);\n",
     "  return moved ?? null;\n", [T_TAP], None),
    ("G9 ... and on +15 s, seen there, wherever it has gone", TAP, "  return moved ?? (thing ? null : undefined);\n",
     "  return thing ? null : undefined;\n", [T_TAP], None),
    ("G9b ... with the bare page under the finger too", TAP, "  return moved ?? (thing ? null : undefined);\n",
     "  return thing ? (moved ?? null) : undefined;\n", [T_TAP], None),
    ("G4 ... after each of two clocks that see the end", TAP,
     "looks = [...looks.filter((look) => late(look, at)), { places, at }];", "looks = [{ places, at }];",
     [T_TAP], None),
    ("G5 ... seen while it still stands", CLOCKED,
     [("    if (this.props.over && !was.over && this.props.ends === was.ends) lookBefore();\n", ""),
      ("componentDidUpdate(): void {}",
       "componentDidUpdate(was: ByTheClockProps): void {\n    if (this.props.over && !was.over && this.props.ends === was.ends) lookBefore();\n  }")],
     "", [T_TAP, T_HOLD, T_REST], None),
    ("G5b ... as the clock runs out, not as a tap ends it", CLOCKED, " && this.props.ends === was.ends", "",
     [T_TAP, T_REST], None),
    ("G5c ... once", CLOCKED, "this.props.over && !was.over &&", "this.props.over &&", [T_TAP, T_REST], None),
    ("G5d ... in Knurl alone", TAP, "  if (lookNow() !== 'knurl' || !document.elementFromPoint) return;",
     "  if (!document.elementFromPoint) return;", [T_TAP], None),
    ("G5e ... where a browser can tell", TAP,
     "  if (lookNow() !== 'knurl' || !document.elementFromPoint) return;",
     "  if (lookNow() !== 'knurl') return;", [T_TAP], None),
    ("G6 a workout's page sees its rest end", ACTIVE, "      <ByTheClock over={restOver} ends={resting?.endsAt} />\n",
     "", [T_LAYOUT], None),
    ("G6b ... which rest", ACTIVE, " ends={resting?.endsAt}", "",
     [T_LAYOUT], None),
    ("G6c ... and so does the rest, by its own clock", REST, "      <ByTheClock over={done} ends={rest.endsAt} />\n",
     "", [T_REST], None),
    ("G6d ... which rest", REST, " ends={rest.endsAt}", "", [T_REST], None),
    ("G8 a coach's offer goes as the rest ends, by a clock of its own", CLOCK,
     "      if (wait > 0) lookBefore();\n", "", [T_CLOCK], None),
    ("G8b ... and not where that had come already", CLOCK, "if (wait > 0) lookBefore();", "lookBefore();",
     [T_CLOCK], None),
    ("G7 a hold too", HOLD, "over={finished !== null && hold?.held === null}", "over={false}",
     [T_HOLD, T_LAYOUT], None),
    ("G7b ... as it runs out, not as it is stopped", HOLD, "over={finished !== null && hold?.held === null}",
     "over={finished !== null}", [T_HOLD, T_LAYOUT], None),

    # A double tap presses one thing.
    ("N1 the second half of a double tap presses nothing, all over the app", APP,
     "  useStrayPressGuard();\n", "", [T_LAYOUT], None),
    ("N1b ... in Knurl alone", TAP, "(knurl ? guardStrayPress() : undefined)", "guardStrayPress()",
     [T_TAP, T_LAYOUT], None),
    ("N1c ... for as long as Knurl is on", TAP,
     "    for (const kind of kinds) window.removeEventListener(kind, hear, true);\n", "", [T_TAP], None),
    ("N2 ... once what was tapped is gone", TAP,
     "    if (second && pressedAt(last.x, last.y) !== last.what) stray ??= { saw: last.what };\n", "",
     [T_TAP], None),
    ("N2b ... and only then: what stays takes every tap", TAP,
     "if (second && pressedAt(last.x, last.y) !== last.what) stray", "if (second) stray", [T_TAP], None),
    ("N2c ... from where it was, not from under a finger that missed it", TAP,
     "pressedAt(last.x, last.y) !== last.what", "pressedAt(x, y) !== last.what", [T_TAP], None),
    ("N3 ... as it comes down", TAP, "['pointerdown', 'mousedown', 'click']", "['mousedown', 'click']",
     [T_TAP], None),
    ("N3b ... with the focus", TAP, "['pointerdown', 'mousedown', 'click']", "['pointerdown', 'click']",
     [T_TAP], None),
    ("N3c ... and as it goes up", TAP, "['pointerdown', 'mousedown', 'click']", "['pointerdown', 'mousedown']",
     [T_TAP], None),
    ("N3d ... nor does the browser for it", TAP, "      event.preventDefault();\n", "", [T_TAP], None),
    ("N3e ... nor the page", TAP, "      event.stopImmediatePropagation();\n", "", [T_TAP], None),
    ("N3f ... seen before the press has done anything", TAP,
     "window.addEventListener(kind, hear, true);", "window.addEventListener(kind, hear);", [T_TAP], None),
    ("N4 ... for as long as a double tap takes", TAP, "WAIT_MS = 450;", "WAIT_MS = 90;", [T_TAP], None),
    ("N4b ... from the tap that counted: who taps on gets through", TAP,
     "      event.stopImmediatePropagation();\n", "      event.stopImmediatePropagation();\n      last.at = at;\n",
     [T_TAP], None),
    ("N4c ... and no longer", TAP, "at - last.at < WAIT_MS && ", "", [T_TAP], None),
    ("N5 ... as far as its halves land apart", TAP, "REACH = 40;", "REACH = 8;", [T_TAP], None),
    ("N5b ... and no further", TAP, " && Math.hypot(x - last.x, y - last.y) <= REACH", "", [T_TAP], None),
    ("N6 ... however long it is held", TAP, "      stray = null;\n    }\n", "    }\n    stray = null;\n", [T_TAP], None),
    ("N6b ... and the next press is a new one", TAP, "      stray = null;\n", "", [T_TAP], None),
    ("N7 a button that has only moved has the second tap where it is now", TAP,
     "      document.querySelector<HTMLElement>(`[data-tap=\"${stray.saw}\"]`)?.click();\n", "", [T_TAP], None),
    ("N7b ... and each after it", TAP, "?.click();\n      last = { what: stray.saw, x, y, at };\n", "?.click();\n",
     [T_TAP], None),
    ("N7d ... as the finger goes up, not as it comes down too", TAP, "if (!press || typeof stray.saw",
     "if (typeof stray.saw", [T_TAP], None),
    ("N8 a button drawn again somewhere else is the same one", TAP,
     "=> thing.getAttribute('data-tap') ?? thing;", "=> thing;", [T_TAP], None),
    ("N8b ... as +15 s is", REST, "data-tap={knurl ? 'rest-longer' : undefined}", "", [T_DOCK], None),
    ("N8f ... and -15 s", REST, "data-tap={knurl && !without ? 'rest-shorter' : undefined}", "", [T_DOCK], None),
    ("N8g ... in Knurl alone too", REST, "data-tap={knurl && !without ?", "data-tap={!without ?", [T_DOCK], None),
    ("N8h ... which a rest that is over may not show", REST, "data-tap={knurl && !without ?", "data-tap={knurl ?",
     [T_DOCK], None),
    ("N8c ... in Knurl alone", REST, "data-tap={knurl ? 'rest-longer' : undefined}", "data-tap=\"rest-longer\"",
     [T_DOCK, T_BOTH], None),
    ("N8d ... and a slider is one thing with all its parts", TAP, "'[data-tap], a, button,", "'a, button,",
     [T_TAP], None),
    ("N8e ... as the length's is", SLIDER, "        data-tap=\"length\"\n", "", [T_LENGTH], None),
    ("N9 the shade round a sheet is not left to close the next one", TAP,
     "(PRESSABLE) ?? top;", "(PRESSABLE) ?? null;", [T_TAP], None),
    ("N11 the keyboard taps nothing twice", TAP, "(press && event.detail === 0) || ", "", [T_TAP], None),
    ("N12 a browser that cannot tell lets it by", TAP, "(press && event.detail === 0) || !document.elementFromPoint",
     "press && event.detail === 0", [T_TAP], None),
    ("N13 a mouse's double click is as the browser counts it", TAP,
     "    const second = mouse\n      ? event.detail > 1\n      : at", "    const second = at", [T_TAP], None),
    ("N13b ... the second of it too", TAP, "event.detail > 1", "false", [T_TAP], None),

    # The rest wherever the page is scrolled to, and the focus with it.
    ("Q1 the rest is the last thing in the page", ACTIVE,
     "      {wholeWorkout}\n      {bottom.rest === null || bottom.rest === 'in-dock' ? null : restIn(bottom.rest)}\n",
     "      {bottom.rest === null || bottom.rest === 'in-dock' ? null : restIn(bottom.rest)}\n      {wholeWorkout}\n",
     [T_LAYOUT], None),
    ("Q2 ... one line once its exercise is scrolled past", ACTIVE,
     "    ...scrolled,\n", "    ...scrolled,\n    past: false,\n", [T_LAYOUT], None),
    ("Q2b ... and as it was, over, where the page would drop", ACTIVE,
     "    ...scrolled,\n", "    ...scrolled,\n    stays: false,\n", [T_LAYOUT], None),
    ("Q2c ... and by itself where the numbers stand higher up", ACTIVE,
     "    ...scrolled,\n", "    ...scrolled,\n    apart: false,\n", [T_LAYOUT], None),
    ("Q3 ... running", BOTTOM, " && !state.panelAnywhere && !state.past;\n", " && !state.panelAnywhere;\n",
     [T_BOTTOM], None),
    ("Q4 ... or over", BOTTOM, "dock && !state.past && !state.apart;", "dock && !state.apart;",
     [T_BOTTOM], None),
    ("Q4a ... or over the numbers' end", BOTTOM, "dock && !state.past && !state.apart;", "dock && !state.past;",
     [T_BOTTOM], None),
    ("Q4b ... with a place kept for it in the numbers", BOTTOM,
     "rest: docked ? 'in-dock' : 'line', place: dock }", "rest: docked ? 'in-dock' : 'line', place: docked }",
     [T_BOTTOM], None),
    ("Q4c ... on the screen", ACTIVE, "{bottom.place && here ? (", "{bottom.docked && here ? (", [T_LAYOUT], None),
    ("Q4d ... as high as it was", ACTIVE, " style={bottom.docked ? undefined : { height: room }}", "",
     [T_LAYOUT], None),
    ("Q5 an exercise is back well into the screen, not where it left", PAST,
     "edge.bottom < BACK ? PAST : HERE", "edge.bottom < underBar() ? PAST : HERE", [T_PAST], None),
    ("Q6 ... and past only once nothing of it shows", PAST,
     "edge.bottom < underBar() ? PAST : HERE", "edge.bottom < underBar() + 70 ? PAST : HERE", [T_PAST], None),
    ("Q6b ... where giving way moves nothing on the page", PAST,
     "  if (atEnd) return was.stays || edge.bottom <= large.getBoundingClientRect().top ? STAYS : HERE;\n", "",
     [T_PAST], None),
    ("Q6c ... nor where the numbers show from behind the rest", PAST,
     "was.stays || edge.bottom <= large.getBoundingClientRect().top ? STAYS : HERE", "STAYS", [T_PAST], None),
    ("Q6d ... still so a little way back", PAST, "return was.stays || edge", "return edge", [T_PAST], None),
    ("Q6e ... on a page that scrolls", PAST, " && window.scrollY > 0;", ";", [T_PAST], None),
    ("Q6f ... with another exercise looked at too", PAST, "return atEnd ? STAYS : HERE;", "return HERE;",
     [T_PAST], None),
    ("Q6g ... and gives way to a finger that scrolls, not by itself", PAST,
     "  if (large && !scrolled) return was.stays ? STAYS : HERE;\n", "", [T_PAST], None),
    ("Q6h ... as it was", PAST, "return was.stays ? STAYS : HERE;", "return HERE;", [T_PAST], None),
    ("Q7 ... followed as the page scrolls", PAST,
     "    window.addEventListener('scroll', onScroll, { passive: true });\n", "", [T_PAST], None),
    ("Q7b ... and as what is on it changes", PAST, "    see(false);\n", "", [T_PAST], None),
    ("Q7c ... a set put in front among it", ACTIVE, "    editing,\n    viewing: viewingBlockId,\n",
     "    editing: null,\n    viewing: viewingBlockId,\n", [T_LAYOUT], None),
    ("Q8 ... never where nothing is drawn", PAST, "!dock || !edge?.height", "!dock || !edge", [T_PAST], None),
    ("Q9 ... nor where it is not asked", PAST, "  return on ? past : HERE;", "  return past;",
     [T_PAST], None),
    ("Q14 the rest's line stays with the numbers as long as its place shows", PAST,
     "past: place.top < underBar(), room: was.room", "past: edge.bottom < underBar(), room: was.room",
     [T_PAST], None),
    ("Q14b ... which keeps its height", PAST,
     "past: place.top < underBar(), room: was.room", "past: place.top < underBar(), room: 0", [T_PAST], None),
    ("Q15 it stands by itself where they stand higher up than the bottom", PAST,
     "    return atBottom ? { ...HERE, room } : APART;", "    return { ...HERE, room };", [T_PAST], None),
    ("Q15b ... down to where it stands in them", PAST,
     "edge.bottom - place.height + room >=", "edge.bottom - place.height >=", [T_PAST], None),
    ("Q15c ... with no room left for it before that is drawn", PAST, ", panels, tall, past]);", ", panels, tall]);",
     [T_PAST], None),
    ("Q10 the exercise in front is the one scrolled past", ACTIVE,
     " data-front={entry.id === inFront}>", ">", [T_LAYOUT], None),
    ("Q11 the focus goes along as the rest moves", REST,
     "  useKeptFocus(timer, without);\n", "", [T_DOCK], None),
    ("Q12 ... to the same button", REST,
     "buttons[without ? Math.max(held, 1) : held]", "buttons[1]", [T_DOCK], None),
    ("Q12b ... or to Continue, once the line has no button to take 15 s off", REST,
     "buttons[without ? Math.max(held, 1) : held]", "buttons[held]", [T_DOCK], None),
    ("Q13 ... and nowhere once the rest is put away", REST,
     "      queueMicrotask(() => {\n        held = null;\n      });\n", "", [T_DOCK], None),

    # Where things stand, and what is docked.
    ("D1 the page leaves room for what is docked", USEDOCK,
     "  if (page.getPropertyValue(name) !== room) page.setProperty(name, room);\n", "", [T_DOCK], None),
    ("D2 ... only while it stands there", USEDOCK,
     "querySelector<HTMLElement>('[data-docked=\"true\"]')", "querySelector<HTMLElement>('[data-docked]')",
     [T_DOCK], None),
    ("D3 ... as tall as it is now", USEDOCK, "    watch.observe(element.current);\n", "", [T_DOCK], None),
    ("D4 ... and none once it is gone", USEDOCK,
     "    leaveRoom();\n    return leaveRoom;\n", "    leaveRoom();\n    return undefined;\n", [T_DOCK], None),
    ("D5 ... nor in Classic", REST,
     "  const docked = knurl && form !== 'in-dock';", "  const docked = form !== 'in-dock';", [T_DOCK], None),
    ("D5b a rest in the numbers' dock is no dock of its own", REST,
     "  const docked = knurl && form !== 'in-dock';", "  const docked = knurl;", [T_DOCK], None),
    ("D6 a reserve check stays in the page", ACTIVE,
     "        checkSet.setIndex === front.setIndex,\n", "        false,\n", [T_LAYOUT], None),
    ("D6b ... and one being corrected", ACTIVE,
     "            Boolean(set.reserveCheck),\n", "            false,\n", [T_LAYOUT], None),
    ("D7 one of a pair's sets is docked at a time, the one being corrected", ACTIVE,
     "docked={bottom.docked && here}", "docked={bottom.docked}", [T_LAYOUT], None),
    ("D7b ... before the one to log", ACTIVE,
     "  const front = correcting ?? (viewingBlock ? null : position);",
     "  const front = viewingBlock ? null : position;", [T_LAYOUT], None),
    ("D7c ... and none of an exercise only looked at", ACTIVE,
     "  const front = correcting ?? (viewingBlock ? null : position);",
     "  const front = correcting ?? position;", [T_LAYOUT], None),
    ("D8 ... which says whose it is", ACTIVE,
     "          exerciseName={nameInPair}\n          noLoad", "          noLoad", [T_LAYOUT], None),
    ("D9 the set in front is docked", ACTIVE,
     "docked={bottom.docked && here}", "docked={false}", [T_LAYOUT], None),
    ("D10 what a new length changed stands under the length", TODAY,
     "          {endByToggle}\n          {changed}\n        </section>", "          {endByToggle}\n        </section>",
     [T_LAYOUT, T_BOTH], None),
    ("D11 ... in a workout too", ACTIVE,
     "  const byLength = (latest?.trigger === 'undo' ? before : latest)?.trigger === 'duration';",
     "  const byLength = false;", [T_LAYOUT], None),
    ("D12 ... and its undo", ACTIVE,
     "  const byLength = (latest?.trigger === 'undo' ? before : latest)?.trigger === 'duration';",
     "  const byLength = latest?.trigger === 'duration';", [T_LAYOUT], None),
    ("D13 a finished rest is one line between the numbers and the tools", ACTIVE,
     "{bottom.docked ? restIn('in-dock') : null}", "{null}", [T_LAYOUT], None),
    ("D13b ... of the set in front alone", ACTIVE, "{bottom.place && here ? (", "{bottom.place ? (",
     [T_LAYOUT], None),
    ("D14 ... which the screen knows is over", ACTIVE,
     "    rest: resting ? (restOver ? 'over' : 'running') : null,", "    rest: resting ? 'running' : null,",
     [T_LAYOUT], None),
    ("D15 ... and says to a reader", ACTIVE, "{restOver ? 'Rest over' : ''}", "{''}", [T_LAYOUT, T_BOTH], None),
    ("D16 notes and plates open under the numbers let go of the bottom", ACTIVE,
     "    panelHere: panels.some((open) => open.entryId === front?.entryId),\n", "    panelHere: false,\n",
     [T_LAYOUT], None),
    ("D17 ... and make the rest one line", ACTIVE,
     "    panelAnywhere: panels.length > 0,\n", "    panelAnywhere: false,\n", [T_LAYOUT], None),
    ("D18 a save that failed is said where the button was", ACTIVE,
     [("      {currentBlock ? null : notSaved}\n", "      {notSaved}\n"), ("        {currentBlock ? notSaved : null}\n", "")],
     "", [T_LAYOUT], None),

    # What a tap opens comes into view.
    ("V1 notes and plates", ACTIVE,
     "  useInView(knurl && lastPanel ? `[data-panels=\"${lastPanel.entryId}\"]` : null, lastPanel?.panel);\n", "",
     [T_LAYOUT], None),
    ("V2 an exercise opened from the whole workout", ACTIVE,
     "  useInView(knurl && viewingBlockId ? '[data-seek=\"viewing\"]' : null, viewingBlockId, 'start');\n", "",
     [T_LAYOUT], None),
    ("V3 a save that failed", ACTIVE,
     "  useInView(knurl && saveProblem ? '[data-seek=\"not-saved\"]' : null, saveProblem);\n", "", [T_LAYOUT], None),
    ("V4 ... in Knurl alone", ACTIVE,
     "useInView(knurl && viewingBlockId ? '[data-seek=\"viewing\"]'", "useInView(viewingBlockId ? '[data-testid=\"viewing-note\"]'",
     [T_LAYOUT], None),
    ("V5 the panels say what is open", PANELS, "    onPanel?.(entry.id, shown);\n", "", [T_PANELS], None),
    ("V6 ... and that nothing is once the exercise is gone", PANELS,
     "    return () => onPanel?.(entry.id, null);\n", "", [T_PANELS], None),
    ("V7 ... nor plates for a move with no weight", PANELS,
     "  const shown = open === 'plates' && !weightsTab ? null : open;", "  const shown = open;", [T_PANELS], None),
    ("V8 the bar on top says how tall it is", HEADER, "  useStrip(header, knurl);\n", "", [T_DOCK], None),
    ("V9 ... in Knurl alone", HEADER, "  useStrip(header, knurl);\n", "  useStrip(header);\n", [T_DOCK], None),
    ("V10 ... only while it stays there", USEDOCK,
     "getComputedStyle(element).position === 'sticky' ? element.offsetHeight : 0", "element.offsetHeight",
     [T_DOCK], None),
    ("V11 ... and no longer once it is gone", USEDOCK,
     "      document.documentElement.style.removeProperty('--k-strip');\n", "", [T_DOCK], None),
    ("V12 ... measured again as the screen turns", USEDOCK,
     "    window.addEventListener('resize', resized);\n", "", [T_DOCK], None),
    ("V13 a phone that is turned leaves the page where it was", USEDOCK,
     "      window.scrollTo(0, at);\n", "", [T_DOCK], None),
    ("V13b ... and a keyboard leaves it to itself", USEDOCK,
     "      if (window.innerWidth === width) return;\n", "", [T_DOCK], None),
    ("V13c ... where it was before the browser moved it", USEDOCK,
     "if (window.innerWidth === width) at = window.scrollY;", "at = window.scrollY;", [T_DOCK], None),
    ("V13d ... as far as it had been scrolled", USEDOCK,
     "    window.addEventListener('scroll', scrolled, { passive: true });\n", "", [T_DOCK], None),

    # What the coach says to a set, at the top of the page, is seen.
    ("V14 what the coach says to a set is shown where it comes in over the top", ACTIVE,
     "    knurl ? (coach?.card?.signal.headline ?? null) : null,\n", "    null,\n", [T_LAYOUT], None),
    ("V15 ... in Knurl alone", ACTIVE,
     "    knurl ? (coach?.card?.signal.headline ?? null) : null,", "    coach?.card?.signal.headline ?? null,", [T_LAYOUT], None),
    ("V16 ... each thing it says, not each kind of thing", ACTIVE,
     "coach?.card?.signal.headline ?? null", "coach?.card?.signal.source ?? null", [T_LAYOUT], None),
    ("V17 ... as the answer to a set, not to another change", ACTIVE,
     "    session?.completed.sets,\n    session?.rest?.endsAt,", "    session,\n    session?.rest?.endsAt,", [T_LAYOUT], None),
    ("V18 ... in the workout's own rest", ACTIVE,
     "    session?.rest?.endsAt,\n", "    '9999-12-31T00:00:00.000Z',\n", [T_LAYOUT], None),
    ("V19 ... once only", USEVIEW, "    was.due = false;\n", "", [T_VIEW], None),
    ("V20 ... each new thing", USEVIEW, "      was.what = what;\n", "", [T_VIEW], None),
    ("V21 ... where the bar on top covers it", USEVIEW, "top < underBar()", "top < 0", [T_VIEW], None),
    ("V22 ... and never by itself", USEVIEW,
     "was.due = what !== null && now - was.setAt <= ANSWER_MS;", "was.due = what !== null;", [T_VIEW], None),
    ("V23 ... though it may come a moment after the set", USEVIEW,
     "const ANSWER_MS = 5000;", "const ANSWER_MS = 0;", [T_VIEW], None),
    ("V24 what was in sight as it came has been seen", USEVIEW,
     "    was.due = false;\n    const top = document.querySelector(selector)?.getBoundingClientRect().top;\n    if (top !== undefined && top < underBar()) window.scrollTo(0, 0);",
     "    const top = document.querySelector(selector)?.getBoundingClientRect().top;\n    if (top === undefined || top >= underBar()) return;\n    was.due = false;\n    window.scrollTo(0, 0);",
     [T_VIEW], None),
    ("V25 ... and it waits while no rest runs", USEVIEW,
     "if (!was.due || restEnds === undefined || now >= Date.parse(restEnds)) return;", "if (!was.due) return;", [T_VIEW], None),
    ("V26 ... which a rest that is over does not", USEVIEW,
     "if (!was.due || restEnds === undefined || now >= Date.parse(restEnds)) return;", "if (!was.due || restEnds === undefined) return;",
     [T_VIEW], None),
    ("V27 what was there as the page opened moves nothing", USEVIEW,
     "useRef({ what, sets, setAt: Number.NEGATIVE_INFINITY,", "useRef({ what: null as string | null, sets, setAt: Date.now(),",
     [T_VIEW], None),
    ("V32 what the coach asks comes before what the set changed", ACTIVE,
     "      {coach?.card ? coachCard : null}\n      {byLength ? null : changed}\n",
     "      {byLength ? null : changed}\n      {coach?.card ? coachCard : null}\n", [T_LAYOUT], None),
    ("V28 a rest the lifter ends brings the numbers back into reach", ACTIVE,
     "          setRestsEnded((ended) => ended + 1);\n", "", [T_LAYOUT], None),
    ("V29 ... not the page as it opens", USEVIEW, "    if (ended === 0) return;\n", "", [T_VIEW], None),
    ("V30 ... only from under the tabs", USEVIEW,
     "    if (numbers.getBoundingClientRect().bottom <= tabs.getBoundingClientRect().top) return;\n", "", [T_VIEW], None),
    ("V31 ... to where their dock stands, not a little over it each time", USEVIEW,
     "window.innerHeight - Number.parseFloat(getComputedStyle(dock).bottom)", "tabs.getBoundingClientRect().top",
     [T_VIEW], None),
    ("V33 ... and by themselves where they are part of the page", USEVIEW,
     "      numbers.scrollIntoView?.({ block: 'nearest' });\n", "", [T_VIEW], None),
    ("V34 ... and React is given nothing to call, or the app goes blank at the next", USEVIEW,
     "      numbers.scrollIntoView?.({ block: 'nearest' });\n",
     "      return numbers.scrollIntoView?.({ block: 'nearest' });\n", [T_VIEW], None),
    # A message, and the word of an update, cover nothing that is docked.
    ("D20 a message stands over what is docked, though that ends higher up than the bottom", USEDOCK,
     "Math.min(tabs.top - dock.top, tabs.top - needs)", "Math.min(dock.height, tabs.top - needs)", [T_DOCK], None),
    ("D21 ... or under it, where there is room", USEDOCK,
     "  if (tabs.top - dock.bottom >= Math.min(needs, dock.top)) return 0;\n", "", [T_DOCK], None),
    ("D21b ... or where there is more of it, with too little on either side", USEDOCK,
     "Math.min(needs, dock.top)", "needs", [T_DOCK], None),
    ("D22 ... for all of it", USEDOCK,
     "  const needs = message.offsetHeight + 24;\n", "  const needs = 24;\n", [T_DOCK], None),
    ("D23 ... and never leaves the screen", USEDOCK,
     "Math.min(tabs.top - dock.top, tabs.top - needs)", "tabs.top - dock.top", [T_DOCK], None),
    ("D24 ... as the page is scrolled", USEDOCK,
     "    window.addEventListener('scroll', place, { passive: true });\n", "", [T_DOCK], None),
    ("D25 ... as the screen turns", USEDOCK,
     "    window.addEventListener('resize', place);\n", "", [T_DOCK], None),
    ("D26 ... as something comes over it", USEDOCK,
     "      childList: true,\n", "", [T_DOCK], None),
    ("D27 ... and as something else takes its place, just as tall", USEDOCK,
     "      attributeFilter: ['data-docked'],\n", "", [T_DOCK], None),
    ("D27c ... or a rest in it is a clock again", USEDOCK,
     "    watch.observe(document.documentElement, { attributeFilter: ['style'] });\n", "", [T_DOCK], None),
    ("D27b ... which covers what it likes", USEDOCK,
     "querySelector('[data-docked=\"true\"]')?.", "querySelector('[data-docked]')?.", [T_DOCK], None),
    ("D28 ... only while there is something to say", USEDOCK,
     "  const on = useLook() === 'knurl' && shown;", "  const on = useLook() === 'knurl';", [T_DOCK], None),
    ("D29 ... in Knurl alone", USEDOCK,
     "  const on = useLook() === 'knurl' && shown;", "  const on = shown;", [T_DOCK], None),
    ("D30 ... what the app says after a tap too", TOAST,
     "  useOverDock(region, toasts.length > 0);\n", "", [T_DOCK], None),
    ("D31 ... and the word of an update", UPDATE,
     "  useOverDock(offer, needRefresh || offlineReady);\n", "", [T_UPDATE], None),
]


def apply(original, old, new, nth):
    pairs = old if isinstance(old, list) else [(old, new)]
    mutated = original
    for part_old, part_new in pairs:
        count = mutated.count(part_old)
        if (nth is None and count != 1) or (nth is not None and count <= nth):
            return None, f"ANCHOR x{count}"
        at = -1
        for _ in range((nth or 0) + 1):
            at = mutated.index(part_old, at + 1)
        mutated = mutated[:at] + part_new + mutated[at + len(part_old):]
    return mutated, None


args = [arg for arg in sys.argv[1:] if not arg.startswith("--")]
check = "--check" in sys.argv
utc = "--utc" in sys.argv
results = []
for name, rel, old, new, tests, nth in MUTATIONS:
    if args and not any(name.startswith(prefix) for prefix in args):
        continue
    path = ROOT / rel
    original = path.read_bytes().decode("utf-8")
    mutated, bad = apply(original, old, new, nth)
    if bad:
        results.append((name, bad, ""))
        print(f"{bad:9} {name}", flush=True)
        continue
    if check:
        continue
    try:
        path.write_bytes(mutated.encode("utf-8"))
        env = dict(os.environ, TZ="UTC") if utc else None
        run = subprocess.run(
            "npx vitest run " + " ".join(tests),
            shell=True, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace",
            env=env,
        )
        out = run.stdout + run.stderr
        summary = re.search(r"Tests\s+(.*)", out)
        line = summary.group(1).strip() if summary else "no summary (compile error?)"
        # A compile error, or a failure that is only a time-out, is no catch (as
        # mutate-install-icon.py reads it): WRONG FAILURE, to run again alone or mend.
        asserted = re.search(r"AssertionError|TestingLibraryElementError|expected .* to ", out)
        # A test file that did not load (a syntax error) is a failed file with no test failed.
        files = re.search(r"Test Files\s+(.*)", out)
        unloaded = files is not None and "failed" in files.group(1) and "failed" not in line
        wrong = (
            summary is None
            or unloaded
            or (re.search(r"Test timed out", out) is not None and not asserted)
        )
        killed = "failed" in line and not wrong
        if utc:
            # As the CI runner: the tests in UTC, then the day rules' tests in two zones.
            zones = subprocess.run(
                "node scripts/test-zones.mjs",
                shell=True, cwd=ROOT, capture_output=True, text=True, encoding="utf-8",
                errors="replace", env=env,
            )
            line = f"UTC: {line}; zones: {'failed' if zones.returncode != 0 else 'passed'}"
            zones_out = zones.stdout + zones.stderr
            zones_asserted = re.search(
                r"AssertionError|TestingLibraryElementError|expected .* to ", zones_out
            )
            if zones.returncode != 0 and not killed and not wrong:
                if zones_asserted:
                    killed = True
                else:
                    wrong = True
        verdict = "WRONG FAILURE" if wrong else "KILLED" if killed else "SURVIVED"
        results.append((name, verdict, line))
    finally:
        path.write_bytes(original.encode("utf-8"))
    print(f"{results[-1][1]:9} {name}: {results[-1][2]}", flush=True)

if check:
    print(f"anchors checked: {len(MUTATIONS)} entries, {len(results)} not found")
    sys.exit(0)
print("\n==== summary")
for name, verdict, line in results:
    print(f"{verdict:9} {name}  [{line}]")
survived = [r for r in results if r[1] != "KILLED"]
print(f"\n{len(results) - len(survived)} killed, {len(survived)} not killed")
