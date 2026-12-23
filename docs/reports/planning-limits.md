# The planning limits (2026-12-22)

Built on the owner's word of 2026-12-22, outside the rounds, as its own chunk. YELLOW: waiting for
the owner's phone review, like every round since 2026-10-11.

## The ask

Six limits of the plan itself, older than the Physique Goal and found while it was tested
(`docs/reports/physique-goal.md`, Review). Mending them changes how the app plans with no physique
chosen, so they waited for the owner's word, given as they were put:

1. After a hard start, any further change brings the week's extra sets back (the sets the app adds
   when the week is short).
2. A pinned lift loses them twice on "Make it easier", and can drop to no sets.
3. A hard start can cut a lift to one set.
4. One logged out of order is never held back.
5. The last seven days are counted to the hour, so the minute you train can change which session you
   get.
6. Five or six Strength days can put up to 30 leg sets in one week.

**A correction to the second,** as I put it to the owner: the app has no "Make it easier" button. The
engine has the setting (`intensity`) and no screen sends it, as Maintenance 24 had already found
(`docs/research/effort-setting.md`). Over 1,024 changes the screens can send, one or two in a row, with
one lift pinned or three, the live app never left a pinned lift under two sets: what a lifter could
meet there was the first limit, on a pinned lift as on any other. The second is mended in the engine,
for the day a button asks for it.

## Research

`docs/research/week-reading-and-leg-weeks.md` settles the two that are training rules (5 and 6); the
other four are faults with no training question in them.

- **The week's unit:** the trials and meta-analyses behind the app's targets count each muscle's sets
  by the training week, every weekly session in it once. None gives a reason for an edge that falls on
  a session. How long a muscle stays below its best is a matter of hours, so recovery is still read in
  hours.
- **The leg sets:** past 20 a week no more growth of the quads is shown in trained lifters (Baz-Valle
  et al. 2022), strength needs far less (Currier et al. 2026), and the trials past 20 disagree. They do
  not show that 30 harm; they show no reason for a plan to give them by itself.
- **Judgement, said as judgement:** the number 20, for every goal; that it counts the split's sessions,
  not the sets added to them; that it holds only where the split has other sessions to give; that the
  upper body has no such most; and which day a week starts to count from.

## The build

**The week by the calendar** (`src/engine/volume/lastDays.ts`): the last seven days are the days before
today, and today takes the place of the oldest once a set is trained in it, so each weekday counts once
at any minute. Every reader of the week or of the last two weeks goes through it: the plan and the
muscle ranking (`weeklyVolume.ts`), the fatigue card, the coverage card, the coach's insights and
signals, the catch-up. "The last two days", fresh after four and a lift familiar for three weeks count
days on the calendar too. A workout under way past midnight is planned again by the day it was begun,
until another is trained on a day after it (`workoutDay`), and the coach reads the week by the same day,
unless the workout was left for days. Recovery is still read in hours, and so are the longer waits this
round leaves alone: the lighter return after three weeks away from a lift, how long a lift is kept before
another is offered, the coach's cards.

**The leg week** (`src/engine/volume/legWeek.ts`): the split's sessions bring the quads, the hamstrings
and the glutes at most twenty sets each in any seven days. One that would pass it waits for another day
(`chooseTemplate`), and no order of the week's sessions goes further past it than the rotation's own
(`splitOrder`). Each session counts at the sets the split gives it, so sets added to it, by hand or by
the app, cost no leg day. It holds on the splits of four days a week and more, which have other sessions
to give; three days a week and a new lifter's split, with one such session, are as they were.

**The week's extra sets when the day turns** (`recalibrate.ts`, `generate.ts`):

- **A hard start holds them back over the plan, never out of it** (`easeLaid`): they come off the
  lifts not begun, before the ease, and the plan each lift keeps under the ease (`eased`) has them
  marked. So every change after it is made to the whole plan and holds them back again, the ease takes
  one set of a lift's own and no more, and taking the hard start back gives the plan back whole, with
  its lines. One that keeps a lift at its fewest sets stays. This closes 1 and 3.
- **A pinned lift is counted from its own sets** (`settleKept`), the week's on top of them, so the
  day's settings and the hold take each set once. Two sets stay. This closes 2.
- **A lift's straight sets are alike** (`givenToDo`): while one is still to do it may stand for a set of
  the week's, whichever was logged first. This closes 4.
- **Mended with them,** as the same marks would have gone wrong: sets taken off by hand come off the
  week's first (`fewerOfTheWeeks`; before, the day then held back the lift's own as well, to none), and
  a set added by hand under a hard start counts from what the lifter sees (`withoutHeldSets`). "Sets for
  what this week is short of wait for another day." is among what the change says once, when they go,
  not at every change after.

**Found on the way, and mended:** the "last week" of the Progress screen's coverage and of the coach's
coverage words counted this week's sets in it again (19 hamstring sets last week and 9.5 this week read
as 28.5 last week). It is the seven days before the last seven now (`computeWeeklyVolume(…, 1)`).

**Stored:** the record a lift keeps under the ease has two more optional fields, `carried` and
`carriedFor`, read through the same schema as the lift's own and dropped alone when unreadable. No
stored enum extended. An older copy of the app reads every record, and gives those sets back unmarked,
as it always did.

## Measured

Weeks of nine, planned and trained at times around five in the afternoon, up to an hour and a half
either way, every workout as long as it was planned to be. The research doc has the full tables.

- **The minute:** 22% of a lifter's sessions (1,141 of 5,184) were not the ones the same lifter gets at
  one steady time. Now 5% are not (267), and all but 20 of those come from recovery, which the split's
  order reads in hours on purpose.
- **The legs:** Strength had 19% of its training days end a week past 21 leg sets, 35 at most, and on
  Monday to Saturday 65%. Now none do on four days a week and more, on either goal.
- **Recovery and targets** on the same weeks: Strength 3.82 muscles too soon a week, now 2.89, and 34.8
  sets short of the targets, now 34.3; six Strength days 7.76, now 4.35, and 11.3, now 8.8. Build muscle
  1.78, now 1.75, and 27.8, now 27.3.
- **Plan shows what comes more often:** of 744 sessions it showed ahead, 24 came as another at the gym
  (35 before) and 22 at home (84 before). It reads the days ahead from today's workout with the sets
  the week's need gave it.

**How much changes:** with these rules about a quarter of a Build muscle lifter's sessions, and nearly
half of a Strength lifter's, are not the ones the app gave before at the same times (620 and 1,190 of
2,592). Most of it is the split's sessions falling on other days.

**What changes for a lifter on the default schedule** (four days, 60 minutes, Build muscle, Balanced)
whose training times vary: the week is push, pull and lower in turn, with a second push, lower or pull
day. The upper day that came in about one week of seven, when the minutes fell so, no longer does. Sets
a week, before and now:

|        | Weeks with an upper day | Lats | Side delts | Upper chest | Chest | Upper back | Quads | Hamstrings | Glutes |
| ------ | ----------------------- | ---- | ---------- | ----------- | ----- | ---------- | ----- | ---------- | ------ |
| Before | 7 of 48                 | 11.0 | 6.7        | 7.3         | 9.8   | 12.8       | 12.7  | 12.1       | 12.7   |
| Now    | 0 of 48                 | 10.7 | 6.3        | 7.0         | 9.3   | 12.7       | 13.3  | 12.7       | 13.3   |

**On the V-taper and Bigger upper body** the same rules bring an upper day every week (24 and 27 of 48
before): more lats, side delts and upper chest, the legs at their targets and no more, and the arms
worked hard too soon in one session of four. The Physique Goal's own report said an upper day in 35 of
48 weeks and legs that lose nothing; it was measured on workouts that took no time.
`docs/research/physique-goal.md` has the numbers as they are now.

## Tests

- `src/engine/volume/lastDays.test.ts` (new): each weekday once at any minute, today's in the place of
  the oldest once a set is done in it; the week before with no day in both; a workout over midnight; a
  clock put back; both clock changes; the day a workout under way is of, and when it is today's.
- `src/engine/volume/weekReading.test.ts` (new): the same sessions, ranks, words and familiar lifts ten
  minutes either side of last week's time, through two weeks of training too, and at every hour of the
  day; a workout under way past midnight planned again by the day it was begun, with the same lifts,
  sets, lift to push, split's order and swap lists, and by today once another was trained on a day after
  it; last week's column with no set of this week in it.
- `src/features/coach/coachWeek.test.ts` (new) and `coachConductor.round.test.ts`: the coach's cards on a
  workout under way the same before midnight and after it, and read by today where it was left for days.
- `src/engine/volume/legWeek.test.ts` (new): what counts toward a leg week and on which day; planned
  weeks that never pass it, for every goal; the lower day still given after sets added to the last, by
  hand and by the app, at the gym and at home; three days and a new lifter left as they were; the
  session chosen and the split's order under it.
- `src/engine/recalibration/weeksSets.test.ts` (new): the week's sets under a hard start through every
  change the screens can send, on a copy (marked on what came in for a lift part done), in storage, and
  back with the plan; done out of order; pinned; with a count set by hand; the fewest a lift keeps, one
  that came in for a lift part done among them; moved sets, a deload week.
- `src/core/state/weeksSetsHeld.store.test.ts` (new): the same in the app, through a reload.
- `src/features/plan/weekCarry.test.tsx` (new) and `weeklyPlan.test.ts`: Plan and the coach read the
  days ahead from today's workout with the sets the week's need gave it.
- `catchUpDay.test.ts`, `weeklyVolume.test.ts`: a catch-up offered all through the fourteenth day after
  the last workout; a muscle trained today or yesterday said so by the calendar.
- `e2e/planningLimits.spec.ts` (new): both in a real browser, at three sizes: a hard start logged, a lift
  pinned after it and the set undone; Progress's "last week". Both fail on the build that was live
  before (its extra sets come back, 2 to 4; its last week reads 9 where 6 were done).
- `e2e/coach.spec.ts`, `coachAndHints.spec.ts` and `screenshots.spec.ts`: their stalled bench press was
  last trained seven days ago to the second, the edge of limit 5. The live app had just let it go; now
  it is in the week until today's workout is trained, so the day is a pull day, and the card waits for
  one with the bench press. Trained a day earlier, the tests pass on both builds.
- `splitOrder*.test.ts`, `physiqueGuards.test.ts`, `physiqueSession.test.ts` and
  `physiqueRealTimes.test.ts`: the order under the leg week, a moved set under a hard start as before,
  and the physiques' weeks at real training times as they are now. The test lifter's workouts last as
  long as they were planned to (`src/test/physiqueWeeks.ts`).
- The day rules among them (`lastDays`, `weekReading`, `legWeek`, `coachWeek`, `catchUpDay` and
  `physiqueSession`) run again in two more zones (`scripts/test-zones.mjs`).

**Main's own tests on the new engine:** of the 161 in the files this round changed, 148 pass. The
thirteen that do not are the six limits themselves, or what follows from them: a muscle trained 2.4 days
ago (limit 5), a moved set done out of order (limit 4), nine on which session comes in a given week
(limits 5 and 6), the words "trained in the last day", and one that reads a field since renamed. Each
has its new case beside it.

## Review

Two adversarial reviewers, one on the week and the legs, one on the week's extra sets, each with
probes and fuzzes against the version that was live.

**The week and the legs:**

1. **HIGH, one set added to a lower day kept the next lower day out for a week.** The rule was first
   built as a count of every set done, and twenty is exactly two lower days: with the app's own extra
   set, one added by hand or a deadlift swapped in, the next lower day was refused, at home for a
   default lifter on six days every week. Fixed: it counts the split's sessions at the split's own sets.
2. **HIGH, a deadlift as the lift to push** displaced lower days the same way. Fixed with it.
3. **HIGH, at home Plan showed a lower day that then came as another session** (16 of 48 on the default
   days, 3 before). Fixed with it (measured above).
4. **HIGH, "4+ days to recover" was said of 3.5 days.** Fixed: the words count whole days gone by, one
   within three hours of whole among them.
5. **MEDIUM, plans still passed 20**, to 21 or 22 with a set of the week's need on top. By design now,
   and said so.
6. **MEDIUM, a new lifter got the upper day again and again:** their split has one session with no leg
   sets. Fixed: the rule leaves that split, and three days a week, as they were.
7. **MEDIUM, "two days" and "four days" still turned on the half day.** Fixed: they are days on the
   calendar.
8. **MEDIUM, two tests loosened and gaps** (no workout with a length, no home place, no lower day with
   sets added). Fixed: the tests put back or replaced by exact ones, the gaps filled.
9. **LOW:** statements in the docs, and the catch-up's two weeks read in hours. Fixed.

**The week's extra sets:**

1. **MEDIUM, a saved copy marked sets as the week's that were not,** after a count set by hand and a
   swap under a hard start: the next hold took the lift to no sets and was refused. Fixed.
2. **MEDIUM, an unreadable set in a stored record** still gave back its marks, with the same end. Fixed.
3. **MEDIUM, a hard start could still leave one set,** in 15 of 2,240 cases: an end time had trimmed the
   lift to one and a moved set made two. Fixed: that set stays.
4. **LOW, "Make it harder" had changed as well.** Put back: it is none of the six.
5. **LOW:** a lift's line counting a set that had gone, a line with no muscle in it that could stand
   twice, two comments out of date. Fixed.
6. **LOW, six rules no test held.** Each has one now.

Found sound: 17,000 random chains of changes with no lift left without sets and no link broken; a hard
start laid and taken back the same plan as none; stored sessions read both ways between the two
versions; no cost in speed that shows.

**The second pass,** two other reviewers on the fixed build, found no HIGH. Each finding is fixed, with
a test, unless it says otherwise.

On the week and the legs:

1. **MEDIUM, at 30 minutes leg sessions that would have fitted are held back.** Stated, with what it
   costs (Known limits, and the research doc).
2. **MEDIUM, at home the glutes hold back a session the quads and hamstrings had room for.** Stated too.
3. **MEDIUM, Plan showed an upper Monday that never came** on the default days: it read the days ahead
   from today's workout without the week's extra sets. Fixed. Opened before the day's workout, it showed
   another next session on 12 of 186 days; now on none (4 on the live app).
4. **LOW, a change made after midnight** brought in lifts trained the evening before (38 of 168). Fixed: a
   workout is planned again by the day it was begun (the third pass found three readings left out).
5. **LOW, a catch-up's leg sets** could stop an order of the split (5 of 1,774). Fixed.
6. **LOW, "trained in the last day"** was said of a muscle trained up to two days ago. It says today or
   yesterday now.
7. **LOW, the catch-up's two weeks** were still read in hours, against what this report said. Fixed.
8. **LOW, a test** read three of the eight styles. It reads all eight.
9. **LOW, older and left:** a workout ended with nothing logged takes its turn in the rotation, and one
   dated ahead reads as trained today (Known limits).

On the week's extra sets:

1. **MEDIUM, a lift that came in for one part done kept the week's sets as its own** under a hard start
   (237 of 1,589): three sets asked where one was left. Fixed: the fewest are the slot's, the sets done
   before counted. All 1,589 are the live app's again.
2. **LOW, "This week is short of" came back** after the last lift holding those sets was skipped, or the
   workout finished early (147 of 160). Fixed.
3. **LOW, a lift said it had sets for a muscle it does not work** (12 of 1,780). Fixed.
4. **LOW, a copy saved under a hard start** named the day's minutes, not its own. Fixed.
5. **LOW, three rules no test held.** Each has one now.

Found sound by them: 39,285 hard starts with no lift not begun under its fewest sets (1,744 cases on the
live app); 9,034 looks at a pinned lift, none under two; 39,422 steps under a hard start laid and taken back, each
the same as without it; 19,933 steps in the app's own store with reloads, no logged set lost; 8,211
workouts handed between the live version and this one, all read; two lower days always within twenty, at
every goal, level and style.

**The third pass,** by the same two on the fixed build, found no HIGH and no MEDIUM. Each finding is
fixed, with a test, unless it says otherwise.

On the week and the legs:

1. **LOW, a lift to push, changed after midnight,** was planned by the new day: its place, its sets and
   the next session's. As on the live app. Fixed.
2. **LOW, the split's order went at a change after midnight,** and its line with it, so another session
   could come next (5 of 27). As on the live app. Fixed.
3. **LOW, the swap sheet after midnight** ranked the lifts by the new day's week, a slip of this round.
   Fixed.
4. **LOW,** four statements in the docs that said more than was so. Corrected.

On the week's extra sets:

1. **LOW, a saved copy's line** counted sets the copy does not hold (44 of 157, and 149 on the live app),
   and without a hard start named the day's minutes, not its own (as on the live app). Fixed.
2. **LOW, the week's sets given twice** to a lift that comes in for one part done, as on the live app.
   Left, and said (Known limits).
3. **LOW, two rules no test held.** Each has one now.

Found sound by them: 8,547 changes without a hard start, each as on the live app; a hard start laid and
taken back the same plan as none over 52,952 steps; 16,366 steps in the app's own store, no logged set
lost; 1,311 changes of 23 kinds the same either side of midnight.

**The fourth pass,** at those fixes, found slips of theirs, all LOW:

1. **A lift to push was added the day after it was trained on another device** (11 of 100 workouts
   picked up the day after). Fixed: a workout is of today once another was trained since, or where the
   clock was ahead when it began (`workoutDay`).
2. **The coach's card changed at midnight** (7 of 20 workouts). Fixed: it reads the week by the day of
   the workout under way.
3. **A saved copy's line left out sets the copy holds,** those of what came in for a lift part done.
   Fixed: the copy marks them. Its line is right in all 756 copies tried (293 on the live app).
4. Smaller things over midnight, most of them on the live app too. Left, and said (Known limits).

**The fifth pass,** a last look by both at those fixes, all LOW:

1. **The coach's card called an old week this week** on a workout left under way for days (38 of 45 at
   eight days). Fixed: it reads the week by the workout's day only for one begun today or yesterday.
2. **Another device's workout of the same evening, arriving after midnight,** made the day today's, and
   lifts not begun changed (21 of 64, 11 on the live app). Fixed: only one trained on a day after it
   does (11 of 64).
3. **A workout dated ahead** turned the day for every change after midnight, and 78 of 276 gave another
   plan than before it. Fixed: none does.
4. **After midnight the coach's card and Progress can differ,** and **a copy can mark one set too many.**
   Left, and said (Known limits).
5. **Two rules no test held.** Each has one now.

Found sound by them: a deload week, a catch-up, a second workout the same day and the night the clocks go
back, each the same either side of midnight; 32,406 saved copies, each with the sets it had before; 246
copies handed between the live version and this one, all read with the same sets.

**The last look** at what the fifth changed found nothing new: the day a workout is of against the rule
restated on its own, 240,000 cases in twelve zones, none wrong; and 1,124 plans, 562 swap lists and 280
readings of the coach, each as it was before, but for the cases changed on purpose.

## Reverts

`tools/reverts/mutate-planning-limits.py`: 154 entries, each the revert of one rule alone: the week by
the calendar and every reader of it, the day a workout under way is of, the leg week, and the week's
extra sets under a hard start, in storage, on a copy and in Plan. All 154 ran on the final code, and
every one was caught.

Of the older tables, every entry on the lines this round changed, or whose tests it changed, ran again
on the final code, 209 in all, and every one was caught: Maintenance 26 32, 27 4, 28 3, 30 3, 31 24,
32 2, 33 6, 34 8, 38 54, the priority muscles 2, and the Physique Goal 71.

Re-anchored to this round's code, each then caught: Maintenance 26's 34y, 34y2d, 42w3, 42w6, 42z1, 42z5
and 42z49, 27's R44-12d, 31's C13c, H155 and F7, 33's Z35 and Z60, 34's H1, H2 and H3, 38's O19, G1, G3,
K7, K8 and C4, and the Physique Goal's W3, W4, P6, X9, C1, C2, C3, X16 and R9. The Physique Goal's C5 now
undoes the rule that took its place, and R8 and R11 went with the arithmetic they guarded. Every runner
finds every anchor it found on main (Maintenance 24 and 25 miss the 63 and 106 they miss on main).

## Verification

- **Local**, `npm run verify` step by step, with other work on the computer: lint, types, unit tests
  (4,354 passed + 5 skipped by design, 684 files), the day rules in two more zones (177 and 177), the
  build, the privacy scan and verify-build. Two things came up in the unit tests and the browser suite:
  - One week test of the Physique Goal ran past its fifteen seconds. It passed alone, and it and its
    neighbour have a minute now.
  - The coach's stalled bench press failed at every width: its sessions sat on the edge this round
    moves (Tests). Seeded a day earlier, the browser suite again: 448 passed at the three widths + 14
    skipped by design. The ten installed-app tests stopped there on a worker that took over twenty
    seconds to start, and on a connection their own local server dropped; alone they passed, 5 and 5.
- **CI:** run 51199438882 on `8e630a6`: success, unit 4,354 passed + 5 skipped by design, the day rules
  177 and 177, the browser suite 458 passed + 14 skipped by design, none on a second try.
- **Deploy Pages** run 51204803853: the live marker reads `8e630a6`. Live suite from the owner's
  machine: 453 passed + 19 skipped by design, none failed. Both phone steps below are walked in it, on
  sessions of its own (`e2e/planningLimits.spec.ts`), and the Physique Goal's (1N) were walked again on
  the live build in a fresh browser at 412 px: every one as written.

## Known limits

- **Recovery is still read in hours,** so a session can still move with the time of day where a muscle
  is close to the end of its window (5% of sessions). The lighter return after three weeks away from a
  lift counts hours too: on the day itself, the minute can decide the weight, as on the live app.
- **A little more too soon on Build muscle:** over every schedule of two to six days, muscles worked hard
  well inside their window went from 1,580 to 1,653 in eight weeks, 5% more. On Strength they went from
  3,017 to 2,625.
- **Strength on days bunched at a weekend:** on 6 of the 35 four-day schedules and 6 of the 21 five-day
  ones a week has over half a muscle more too soon than before, two at most (Monday, Thursday, Saturday
  and Sunday; Monday, Wednesday, Friday, Saturday and Sunday). With the legs held to two full sessions,
  those days have only the upper body left to give. Their weeks are less short of the targets than
  before. Three other ways to choose that day's session were measured and were worse over all schedules.
- **An order can change a later session** on four to six Strength days, where a leg session waits: a
  muscle can have two sessions fewer in eight weeks than in the plain rotation, on five and six days up
  to ten and twelve, the lats and upper back most often. The order spares far more recovery than it
  costs in sets (the research doc).
- **Three days a week and a new lifter** can still have up to 27 and up to 34 glute sets inside seven
  days, as before: their split has one session with no leg sets, and giving it two days running was worse.
- **At home the glutes reach twenty sets first,** and hold back a session the quads and hamstrings had
  room for. On five Strength days at home the quads get about 11 sets a week where they had 12 to 16 (the
  target is 13, or 16 with Bigger lower body) and the hamstrings 7 to 9 where they had 9 to 10. Sets
  added by hand cost no session.
- **A saved lower day loaded in the place of an upper-body day** counts as the leg session it is, and a
  later one waits for it: seven of nine on five Strength days at the gym, five of nine at home, none on
  the default schedule.
- **At 30 minutes a leg session is held back now and then that would have fitted,** because a session to
  come counts at the split's own sets, and half an hour gives about half of them for the quads and 70%
  for the glutes: 18 of the 21 held back at the gym on five and six Strength days, none at 45 minutes and
  more. On five days the quads get 8 sets a week where they had 9.5.
- **Bigger upper body on six Strength days** trains the upper back 22 to 25 sets a week (18 to 21
  before): the legs hold to two full sessions, so four of the six are for the upper body, which has no
  most.
- **The week's sets given twice, as on the live app:** a lift part done that stops for a sore joint, or
  for a move home, can be stood in for by one with the week's sets on top again, one or two more than
  were planned (50 of 66 such stand-ins for a sore joint, 20 of 120 for a move home). Barbell Bench Press
  with one of its four sets done, then a move home: Dumbbell Bench Press comes in with four, five in all.
  A copy saved then can be one or two off in how many it marks as the week's, as on the live app. Fixed
  after it, on the owner's word of the same day: `docs/reports/stand-in-sets.md`.
- **A saved copy can mark one set too many as the week's:** a lift swapped part done, its last set taken
  back, and the place changed after that (8 of 2,122 copies with such a lift). Loaded on another day, a
  hard start or a low check-in then holds back one set of the lift's own. Fixed with the one above.
- **Left as they are on the live app, small:** a lift set again (swapped, moved for busy equipment)
  keeps the week's set and loses the line that says so; with no hard start, the plan's "This week is
  short of" line still counts the sets of a lift skipped, or left by finishing early; a lift begun and
  then swapped hands the week's sets still to do to its stand-in as the stand-in's own; and the workout
  screen shows a change's first line alone, so "Sets for what this week is short of wait for another
  day." is read only on Today, never after a hard start.
- **Older, and outside the six:** a workout ended with nothing logged still takes its turn, so another
  session comes when the day is planned again (55 of 80 days, 57 on the live app); and a workout dated
  ahead reads as trained today (23 of 60, and 26).
- **A workout under way over midnight, small:** picked up days later it keeps the words of the day it
  was begun ("yesterday" is that day's), and the next focus shown at its end is read by the new day
  (another on 5 of 9). After midnight, until it is finished, the coach's card gives the week of the day it
  was begun and Progress today's, so their numbers for a muscle can differ (22 of 134 coverage cards,
  none on the live app). As on the live app, Plan leaves it out of the week until it is finished; a hard
  start told after midnight does not read a check-in told before it; and with low energy after several
  hard days, a longer length picked after midnight can give back a set that was held (12 of 238, 22 on
  the live app).
- **For good, not only for the day:** on a lift under way when the start turns out hard, the week's
  sets still to do go and do not come back if the hard start is taken back; a set moved for a Physique
  Goal goes home for good, and to neither lift where the one that gave it has begun.

## Review on the phone

Two steps, both in `docs/reports/consolidated-phone-review.md`:

1. **Now (2G):** **Progress**, **Weekly coverage against targets**, **How this is calculated**: each
   muscle's line ends "last week N", about one week's sets.
2. **As it comes up (3G):** after a hard start, change something: pin a lift, skip one, or pick a
   shorter length. No lift goes back up.

The sessions themselves need no step: the days will bring what the rules above say. If a week looks
wrong to you, say which days it had.
