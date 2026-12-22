# The Physique Goal (2026-12-06 to 2026-12-22)

Built on the owner's word of 2026-12-06, outside the rounds, as its own chunk. YELLOW: waiting for
the owner's phone review, like every round since 2026-10-11.

## The ask

A Physique Goal setting (Balanced muscular, V-taper / athletic, Bigger upper body, Bigger lower
body, Custom emphasis): a layer over the goals that tells the conductor what proportions the lifter
is building toward, at the shared muscle-priority layer, propagating to every engine where it
genuinely should, with no separate progression, recovery or planning engine. The V-taper to favour
the lats and side delts, the upper chest more modestly and well-developed arms; the abs and core
trained as before and the obliques no size priority unless picked; no extreme volume, and nothing
taken from balance, recovery, joint safety or the lower body. Research first, with what stays
judgement said as judgement.

## Research

`docs/research/physique-goal.md` (35 PubMed records, each checked by its ID):

- **The shape:** raters prefer a broad chest and shoulders over a narrower waist in men in every
  study read; none trained anyone, and none gives a ratio to train toward. Which muscles build it
  is anatomy: the lats and the side delts for width, the upper chest and the arms as support.
- **More for a chosen muscle:** more weekly sets grow a muscle more, each added set a little less
  (Pelland et al. 2026). How many more is not settled (a fifth more helped in one trial, a third or
  more did not in two), so the physique asks three more weekly sets of a muscle at most, and never
  past 18. Weekly sets, not the number of sessions, are what the 2026 position stand ties to size
  (Currier et al. 2026), which is why the physique adds sets, and brings a whole session forward
  only within its own addition.
- **The waist:** no lift narrows it; the obliques grow when loaded, so the V-taper leaves them, and
  the abs, as the goals weight them (judgement from anatomy).
- **Judgement, said as judgement:** the muscles of each physique, the shares (3, 2 and 1 sets on a
  ten-set muscle), the cap (18), the budget (12), Custom's four and six, the lower back not offered,
  two sets moved a session, and the session rule (chosen by measurement, below).

## The build

- **The setting** (`src/features/profile/editors/PhysiqueEditor.tsx`, `physiqueText.ts`): its own row
  in Settings, right after Goals. Each physique says in one line what it favours; under the choice,
  each muscle it asks more of with its weekly sets and the sets without it, what it changes, what it
  never overrides ("Recovery windows, your check-in, and pain and joint limits still decide whether a
  muscle trains today, and every lift moves up by the same rules as before"), and the research,
  folded. Custom emphasis offers every muscle but the lower back, six at most: once six are picked
  the rest are marked unavailable to a screen reader too. Setup does not ask.
- **One layer, at the one place every engine reads a muscle's priority** (`physique.ts`,
  `goalWeights`): each physique adds a share to the goals' weights (three, two or one weekly sets on
  a ten-set muscle), a small muscle's after its discount, never past 18 sets and never more than
  twelve across a physique. Balanced, and a profile with none, plan exactly as before.
- **The rank** (`computeMusclePriorities`): a named muscle's share counts while it is short of the
  physique's week and has had two and a half days since it trained.
- **The day's session** (`chooseTemplate`): the share counts for a session only where that session's
  sets would take the muscle no further past the physique's week than the physique adds to it, and
  once something was trained in the last seven days; otherwise the muscle is read as the goals rank
  it, its week still against the physique's target (`unsharedPriorities`). Chosen by measurement
  (below).
- **A lift for a slot** (`physiqueFit`): a lift scores by the work it gives the physique's muscles,
  secondary muscles at half, never in a strength slot, and never above a lift done in the last three
  weeks; a slot reads "behind" on the goals' own targets.
- **A set moved in a full session** (`physiqueMove.ts`): for a physique muscle still owed a set, into
  the room first, else from an isolation lift whose every muscle keeps what the day owes it, two a
  session at most. The two lifts keep the link (`carriedFrom`, `gave`), so a set held back later goes
  back to the lift that gave it, in the generator and in recalibration (`movesSettled`), and the
  plan's lines are read from the link. It comes back through the day's ease (a hard start,
  "Lighter"): eased again whole, or kept off where an ease the lift keeps for good holds it at its
  floor; never onto a count the lifter set by hand. A change of the day's settings counts a kept
  lift's moved set where it belongs and lays the move again (`settleKept`), and a lift that took a
  set and is stopped under way by a change (a swap, a place left) sends the set still to come home
  (`closeAtLogged`).
- **The readers:** "Longer would help", the goals-and-time card (never for a muscle no session has a
  lift for), the coverage card and the coach's insights count a named muscle as a priority muscle.
- **The store** (`appStore.ts`): a save that changes the emphasis makes today's plan again and reads
  the week's need again with it, whatever else the save changes and whatever it is named for. Any
  other save keeps the need as it was, as before. Undo after a physique save reads the need on the
  profile as it stands; after any other change it puts the need back with the plan, as before.
- **Stored:** `UserProfile.physique` (optional, dropped alone when unreadable); on a planned entry
  `carriedFrom` and `gave` (optional, each dropped alone); and on the session kept for Undo,
  `previous.physique` (optional, dropped alone). No stored enum extended.
- **Not changed:** recovery, readiness, pain, the deload, progression, the time fit's own order, the
  week's need, the catch-up, the split's order. They read the physique through the weights and
  targets, or not at all.

## Measured

At training times that vary, around five in the afternoon and up to an hour and a half either way,
each physique beside Balanced at the same times; the last six weeks of nine read. The full tables
are in the research doc (Measured).

**The default schedule** (four days, 60 minutes, Build muscle; 48 weeks each), sets a week:

| | Weeks with an upper day | Lats | Side delts | Upper chest | Upper back | Quads |
|---|---|---|---|---|---|---|
| Balanced | 17 of 48 | 12.0 | 6.9 | 7.5 | 13.7 | 11.7 |
| V-taper | 35 of 48 | 12.8 | 9.3 | 7.9 | 13.8 | 12.1 |
| Bigger upper body | 36 of 48 | 13.1 | 9.5 | 7.9 | 16.1 | 11.5 |
| Bigger lower body | 0 of 48 | 10.3 | 6.3 | 7.0 | 12.3 | 14.6 |

What the V-taper gives this lifter is side delts, a third more sets, with an upper day in twice as
many weeks. The lats were already within a set of the 13 it asks and gain 0.8; the upper chest gains
0.4; the legs and the abs lose nothing.

**Every schedule** (48: two to six days; 45, 60 and 75 minutes; Build muscle and Strength), through
the store, 144 runs a physique, on average: the V-taper side delts +1.2, lats +0.8, upper chest
+0.2; Bigger upper body upper back +1.9, rear delts +1.8, side delts +0.8, chest and lats +0.5,
biceps -1.9; Bigger lower body quads +0.9, hamstrings and glutes +0.8, calves +0.6. The too-soon
sessions (the app's own reading of a muscle worked hard well inside its recovery window) are level
with Balanced's or under: 959, 921 and 923 of 3,456, against 957.

**The rule for the day's session** was chosen from fourteen variants by an earlier sweep, every
session at nine in the morning; the research doc shows four of them. Counting the share whenever a
muscle was short and recovered gave a Strength lifter on Bigger lower body a second lower day at ten
of sixteen quad sets (weeks of 24, the legs too soon in 4 of 30 sessions). Counting it only while a
whole session's sets were still owed left Bigger lower body with fewer leg sets than Balanced on the
default week (10.8 against 13.3). Leaving the session choice to the goals lost the V-taper's upper
day. The rule built kept that day, and Balanced's sessions for the Strength lifter.

## Tests

- `src/engine/volume/physique.test.ts`: every physique's muscles and shares; Balanced exactly as no
  physique, for every pair of goals; the limits in weekly sets (three a muscle, small ones too;
  twelve across a physique; 18); the rounding; Custom's picks; the rank's rule; the unshared
  reading; the stored field.
- `src/engine/workoutGenerator/physiqueRealTimes.test.ts` (new): what the physiques give at training
  times that vary: the research doc's table read against fresh plans; the side delts clearly more,
  the legs and abs none less; no more sessions too soon, and no leg muscle past 20 sets in a week.
- `src/engine/workoutGenerator/physiqueSession.test.ts` (new): the session rule on a steady week, nine
  every morning: the V-taper's default week, from the first week and after four weeks on Balanced;
  Bigger upper and lower body; the Strength five-day and six-day cases of the first review; the
  empty week; the second review's weeks. Run in two more zones by `scripts/test-zones.mjs`.
- `src/engine/workoutGenerator/physiqueMove.test.ts` (new): every guard of a set moved, on plans
  made by hand; the link through every change, a count set by hand included; the lines; the stored
  link.
- `src/engine/workoutGenerator/physiquePlan.test.ts`: the plan, the time fit, the week's need and the
  catch-up, the slot's pick and its size, a set moved in a full session.
- `src/engine/workoutGenerator/physiqueGuards.test.ts`: recovery and readiness over the physique,
  progression unchanged, the readers, the main lift kept, the time card, the coach's insights; a
  set moved through the day's changes, each against the same day with no set moved: a short night,
  a hard start, a change made under it and the hard start taken back, "Make it easier" or a head
  cold with the lift that gave the set or the lift that took it pinned, a pinned lift the day leaves
  at its floor, the week's own sets held back with it, an ease kept for good on a lift paired with
  one under way (then made easier, or fitted to a new length, with it in front), a lift in front
  made harder, and the lift that took the set swapped while under way (with two moved sets, one of
  them done, and with its last set done first).
- `src/core/state/physiqueSave.store.test.ts`: a save; only a save that changes the physique reads
  the week's need again, whatever else it changes; what reading the need again leaves alone; Undo
  after a physique save, with its mark stored and an unreadable mark dropped alone, after any other
  save, and after a kept swap.
- `src/features/profile/editors/PhysiqueEditor.test.tsx`, `src/features/settings/physiqueRow.screens.test.tsx`,
  `e2e/physiqueGoal.spec.ts`: the setting, its words, the six-muscle limit, the row.

## Review

Bounded adversarial reviews, each finding shown with a failing test and its fix re-checked, then
fuzzes of the day's changes: a plan with a set moved against the same plan with its moves undone by
hand, through chains of hard starts, "Lighter", check-ins, easier and harder, lengths, pins, skips
and sets set by hand, with nothing logged, the lift that gave the set begun, or the lift that took
it begun.

**The first review**, two reviewers (the engine; the store, the screens and the docs), found 17:

1. **HIGH, the physique chose the day's session against recovery** (engine A1, with the store's F4,
   MEDIUM): Bigger lower body brought the lower session back 48 hours on, the legs still inside
   their recovery windows, and trained 30 quad sets a week against the 13 it asks; the V-taper gave
   its own muscles fewer sets than Balanced in ordinary weeks. Fixed: the rank's rule (the share
   counts while a named muscle is short of its week and recovered) and the session rule, chosen
   by a sweep through the store (Measured). What the sweep still shows is in Known limits.
2. **HIGH, a set was moved from a lift whose secondary muscle was short** (A2: the curl gave a set
   the forearms were short of). Fixed: every muscle a lift works keeps what today owes it.
3. **MEDIUM, a set moved and later held back** by a check-in left the lift that gave it a set short
   and its line standing (A3). Fixed: the two lifts keep a link, settled after every change, and
   the lines are read from it.
4. **MEDIUM, a set was moved though the session had room** (A4). Fixed: room first.
5. **MEDIUM, a small muscle broke the stated limits** (A5, F2: the traps went from 8 to 13).
   Fixed: the share is added after the small-muscle discount.
6. **MEDIUM, the pick changed a main lift in rotation** (A6: the front squat, which lists the upper
   back, took the main lift from the back squat). Fixed: no physique score in a strength slot.
7. **MEDIUM, setup run again with a new goal and a technique** kept the need read on the old
   targets (F1). Fixed: a save that changes the physique reads it again, whatever it is named for.
8. **LOW**: float rounding (A7: 1.15 and 0.2 made 13 sets, not 14); the goals-and-time card naming
   the obliques, which no session has a lift for (A8); the research doc's probes (F3); tests that
   passed with their rule reverted (F5); a seventh pick refused without a word to a screen reader
   (F6); Undo after a save planning the next change on the old need (F7); `docs/workout-engine.md`
   saying 1.6 (F8); the copy promising "weekly caps" (F9). All fixed.

**The second review**, the same two areas, confirmed those fixes, found plans with no physique, and
with Balanced, byte-identical to main over 2,248 plans, and found six more:

1. **MEDIUM, the store read the week's need again on every save and every Undo**, which changed
   plans for lifters with no physique. Fixed: only a save that changes the physique reads it again,
   and only that save's Undo (a mark kept with the plan for Undo).
2. **MEDIUM, a hard start left the lift that gave a set a set more** than with no set moved: the
   ease was laid before the set came back. Fixed: the set comes back into the plan under the ease,
   and the ease is laid again.
3. **MEDIUM, "Make it easier" gave a pinned lift that gave a set three sets** where with no set
   moved it had two. Fixed: a kept lift counts the set it gave as its own.
4. **LOW, a change made under a hard start, or the hard start taken back, brought the moved set
   back** un-held. Fixed for the moved set: held back, it leaves the ease's record of the lift that
   took it too. The root, which predates this work, is below.
5. **LOW, the browser test clicked a chip marked unavailable** as if it could be clicked; **the
   doc said more than was measured.** Fixed.
6. **LOW, the Strength weeks' residues** (more too-soon sessions on some schedules, the upper chest
   on four Strength days, the biceps under Bigger upper body). Measured and written in Known limits.

**A fuzz after the second review** (about 9,500 changes) found three more, all fixed with tests:
"Lighter" on a lift that gave a set, paired with a lift under way and held at its floor, gave it
the set back past the ease; a set came back on top of a count set by hand; a pinned lift that took
a set, on a day made easier, was cut with the set and then held back, to one set.

**The re-check** of those fixes (its own fuzz: 228,000 changes over 296 plans) found the store and
the stored data sound, plans with no physique identical to main again, and:

1. **MEDIUM, a rebuild settled the link before recalibration could**, so the ease kept for good was
   passed by there: a curl at three sets where with no set moved it had two, after "Make it
   easier" or a new length. Fixed: the floor rule lives in `settleGiven`, and every place that
   settles a link hands it the floor.
2. **LOW, a hard start takes a lift at its floor plus one carried set down to one set.** This is
   main's own (below); a set moved reaches it only through the known limits.
3. A note: when the lift that gave a set is planned again (any length picked), the lift that took
   it keeps the set as the week's own. Known limits now say so.

Its fuzz, re-run at its own scale after the fix, found one more: **MEDIUM, a lift that gave a set,
kept as the lift in front, made harder from the sets it kept**, had the set back on top when the
lift that took it was planned again: five where with no set moved it had four. Fixed: a kept lift
counts its moved sets where they belong, the day's settings set its count from that, and the move
is laid again on top.

**A second pass of the re-check** (its fuzz: 166,000 changes over 184 plans, five physiques, Build
muscle, Overall size and Strength, swaps and lengths among the changes) found plans with no
physique still identical to main, the earlier findings fixed, and two more, both LOW, fixed with
tests:

1. **A pinned lift that gave a set, left at its floor** by a day made easier after a harder one,
   took the set home while the pinned lift that took it kept it too. Fixed: the move is undone at
   both ends.
2. **A lift that took a set, swapped while under way,** handed the set to what stood in for it as a
   set of its own, past every hold, and "Why this workout" still said the set moved to the lift
   swapped out. Fixed: a lift stopped under way by a change (a swap, a place left) sends the set
   still to come home, and what stands in owes its own sets.

Two overlapping rules were made one with them: an ease kept for good is settled in `settleGiven`
alone, wherever the link is settled.

**A third pass** (130,000 changes over 184 plans, with swaps, swaps back, skips, places left and
lengths among them, and 14,000 with sets logged out of order) found plans with no physique still
identical to main, the two before fixed, and two more, both LOW:

1. **A moved set logged out of order was never held back,** while a swap of the same lift sent it
   home: the day's hold reads the week's sets from the lift's end, as main reads its own, and the
   swap counted the sets still to come. Made consistent: a swap reads them as the hold does, so a
   set done in the moved set's place counts as the moved set. The hold itself is main's (below).
2. **Skipping the rest of a lift under way that took a set** skips the moved set with the rest:
   the store marks the sets skipped and plans nothing again, so the lift that gave it keeps its
   count (the day ends a set short) and the line stays. Left as a known limit: changing how a skip
   is made would change main's behaviour.

**A fourth pass**, on that change alone (3,264 swaps, swaps back, places changed and
"uncomfortable" with sets logged out of order, then 33,000 changes of its fuzz, out of order and in
order), found **nothing new**: no half link, no line left standing, a swap never over the plain day,
and every difference left in a family above or in Known limits.

**CI caught what the reviews had not.** The branch's first run (50985281769, `96b53a9`) failed three
tests that passed on the owner's machine, all on *Balanced's* numbers. Two causes, both in how this
work was measured, neither in the app:

1. The nine test weeks crossed New York's clock change of 1 November, which UTC does not have. The
   weeks now start on 6 July, off every zone's changes, and the file runs in two more zones in every
   verify.
2. Looking into it showed the larger fault: every measured lifter trained at one same minute every
   day. The app reads the last seven days to the hour, so that lifter sits exactly on its edges.
   Measured so, the V-taper gave the lats 14.0 sets against Balanced's 10.7; at times that vary, 12.8
   against 12.0. Everything was measured again, through the store too (768 runs), and the tables,
   the limits and the tests rewritten on it. What held: the averages over every schedule, within 0.3
   of a set, and recovery. What did not: the V-taper's upper day every week, its large gain for the
   lats, its legs trained less than Balanced's (they are not), and no leg muscle past 20 sets where
   Balanced stayed under (Balanced passes it too, in 18 runs of 144; the physiques in 17, 23 and 25).

No app code changed for either.

**Found in passing, and older than this work.** Mending any of these would change how the app plans
with no physique chosen, so they are left for the owner's word. (All six were fixed on that word in
the next round, `docs/reports/planning-limits.md`; the physiques' numbers moved with the last two, and
`docs/research/physique-goal.md`, Measured, has them as they are now.) Four are of the sets the
week's need gives a lift (Maintenance 34):

1. A hard start's ease keeps a lift's sets but not which of them the week's need gave (`carried`):
   a change made under a hard start brings those sets back, and the day no longer holds them.
2. A pinned lift holding the week's sets, on a day made easier, is cut to the day's count and then
   loses those sets too: it can fall below two sets, or to none.
3. A hard start lays its ease before it holds the week's sets back: a lift at its floor plus one
   such set ends with one set.
4. The day's hold reads the week's sets from a lift's end: one logged out of order is never held
   back.

A set moved is one of those sets, so it can meet them too: the first two only once its link is
gone (the lift that gave it skipped or planned again), the third where the lift that took it is at
its floor, the fourth where the moved set is the one logged first.

Two are of the week itself:

5. The last seven days are read to the hour (`computeWeeklyVolume`), so last Monday's session counts
   toward this week or not by the minute the lifter trains this Monday, and the session the app
   brings can change with it. Read by the calendar day, it would not.
6. On five and six Strength days one calendar week can hold three or four leg days: past 24 sets of
   the quads, hamstrings or glutes in 15 of Balanced's 144 runs, 30 at most. The physiques do it as
   often.

## Reverts

`tools/reverts/mutate-physique-goal.py`: 134 entries, each the revert of one rule alone, and every
one caught: the layer and its limits, the rank, the session rule, the pick, a set moved and every
guard of it, the link through every change, the readers, the store's saves and Undo, the stored
fields, and the setting. 133 ran in one pass; the change after it, to how a swap reads the moved
sets still to come, touches the swap path alone, and that path's five entries ran after it. The
thirteen that lean on the session tests ran once more when those tests changed (Review). Five
survived a run on the way. Two (the pick's score, the coverage card) were caught once tests were
added for them. Two guarded one rule the code had in two places: one copy went, and the other's
entry is caught. The last guarded a record nothing read, and went with it.

Of the older tables, every entry on the lines this work changed was run again after the last change
to those lines, and every one was caught: 40 after the first review's fixes (Maintenance 26 2,
27 3, 30 6, 31 3, 33 1, 34 23, 38 2) and 33 after the later ones (Maintenance 24 to 26 11, 27 4,
31 12, 32 1, 33 2, 34 3).
Re-anchored to this work's code, each then caught: Maintenance 30's 31s, Maintenance 31's F7, V12,
X1 and Z23, Maintenance 34's O2, and Maintenance 26's 42z1 and 42z2. Every runner finds every
anchor it found on main (Maintenance 24 and 25 miss the 63 and 106 they miss on main).

## Verification

- **Local**, on the code of `96b53a9`, `npm run verify`: lint, types, unit tests (4218 passed + 5
  skipped by design), the build, the privacy scan and verify-build passed. In the browser suite five
  page loads timed out back to back on the 412 px phone and held back the 10 PWA tests. Alone, the
  two specs passed 9 of 9; one PWA test stopped once on an aborted reload (`net::ERR_ABORTED` from
  the local preview server, as in Maintenance 24 and 35) and then passed 11 of 11. The whole browser
  suite again on the committed build: 452 passed + 14 skipped by design, none failed.
- **Local**, on the final code (`f0bd51b`: tests, scripts and docs after `96b53a9`, no app code):
  lint, types, the privacy scan, unit tests (4220 passed + 5 skipped by design, then the one test
  added after that run) and the day rules in two more zones, 113 and 113; the three test files that
  changed most in six zones, 45 of 45 in each.
- **CI:** run 50985281769 on `96b53a9` failed the three tests above (Review). Run 50992942760 on
  `f0bd51b`: success, unit 4221 passed + 5 skipped by design (677 files), the browser suite 452
  passed + 14 skipped by design.
- **Deploy Pages** run 50996532519: the live marker reads `f0bd51b`. Live suite from the owner's
  machine: 447 passed + 19 skipped by design, none failed.
- The phone steps below, walked on the live build in a fresh browser at 412 px: every one as written.
  Step 2 was walked on each day of a week too, on the local build of the same app code.

## Known limits

The full list, with the measurements, is in `docs/research/physique-goal.md` (Known limits). In
short:

- The upper chest gains little: 0.2 sets a week on average, 0.4 on the default schedule.
- At 45 minutes hardly a set moves (5 in 3,456 sessions); the V-taper's side delts gain 0.6 sets a
  week there, its lats and upper chest 0.2 at most.
- Bigger upper body takes the pull-up over the chin-up: the biceps 1.9 sets a week under Balanced on
  average. On five and six Strength days it trains the upper back 18.1 sets a week (Balanced 16.4).
- Bigger lower body on Monday to Thursday alternates weeks of 20 and 10 quad sets, and on the default
  schedule the upper body gives up what the legs gain (the lats 10.3 against 12.0).
- A Strength lifter on the V-taper, Monday to Thursday, trains the upper chest less than on Balanced
  (4.3 sets a week against 5.9).
- Muscles no session has a lift for (the obliques; the rear delts and traps at three days) reach
  the plan through the coverage card alone; Custom emphasis on a muscle the week already covers
  moves no set.
- A set moved stays moved only while both lifts hold it: not moved again when a hard start is
  taken back; never back to a lift already under way; kept as the week's own where the lift that
  gave it is skipped or planned again; skipped with the rest when the rest of the lift that took it
  is skipped; done when logged out of order.
- Setup does not ask: the Physique Goal is in Settings, and a new lifter starts on Balanced.

## Review on the phone

In a Chrome Incognito tab at the live URL, tap **Use defaults and skip setup**: the tab has its own
empty storage and no cloud token, so nothing here reaches your own plan or history. The default
goals are Build muscle with Bigger arms.

1. **Settings**, **Physique goal** (right after Goals). Pick **V-taper / athletic**. The lines under
   it: side delts 13 sets a week (10 without it), lats 13 (10), upper chest 12 (10), biceps 14 (13),
   triceps 14 (13); what it changes and what it never overrides; **The research**, folded.
2. **Today**: the first session is **Push + arms** whatever the day, and its lateral raise goes from
   3 sets to 4 or 5. **Why this workout** calls the side delts a physique priority, "0 of 13 weekly
   sets"; from Monday to Wednesday it also says which lift gave a set ("A set moved from Cable
   Triceps Pushdown to Incline Dumbbell Press: ..."). **Plan** lists the same sessions as before: the
   physique changes which session comes only once a week has been trained.
3. **Settings**, **Physique goal**, **Custom emphasis**: tap six muscles. The line says "6 picked, the
   most it takes. Take one off to add another.", and a seventh does not go in. Take one off, and
   another does. The row in Settings names three and counts the rest ("Custom: chest, lats, quads
   and 3 more").
4. Back to **Balanced muscular**: Today is the first plan again, the lateral raise at 3 sets.

Close the Incognito tab: everything in it goes.
