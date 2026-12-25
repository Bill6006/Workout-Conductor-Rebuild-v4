# Workout engine

`src/engine/workoutGenerator/generate.ts` is the pure, deterministic generator. Given the profile,
the current place, the workout history, the date, and the workout-length choice, it returns a
`GeneratedWorkout` (see `src/engine/workout/types.ts`): title, goal, duration facts, muscle
priorities, blocks, warm-up plan, explanation, confidence, compromises, and recalibration metadata.

## Inputs to decisions

| Input                       | Owner                               | Effect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Goals and style             | `src/engine/volume/weeklyVolume.ts` | Goal weights per muscle (priority muscles up to 1.75), weekly set targets, template choice. One rule: the goal decides where the weekly volume goes, the programming style decides how each set is done. More overall size leads with legs, back, and chest; Strength progress adds Full body to the rotation; the retired Balanced choice reads as Build muscle. The style is the lifter's pick or what Auto comes to from the goals, experience, and the Losing fat switch (`resolveStyle`, Maintenance 15); Foundation trains full-body and upper/lower sessions whatever the weekly frequency                                                                                                                                                                                                                                                                                                                                                                                                                               |
| The Physique Goal           | `src/engine/volume/physique.ts`     | The proportions the lifter is building toward, as a share per muscle added to the goals' weights in `goalWeights`, the one place the engines read a muscle's priority (`docs/research/physique-goal.md`). Balanced, or none, adds nothing. Up to 0.3 a muscle (three weekly sets on a ten-set muscle), 1.2 over a physique, and no weight past 1.8; a small muscle keeps its discount and takes its share after it, so none is asked for more than three sets over the goals. A muscle's share ranks it up while it is short of the physique's week and last trained three calendar days ago or more. The goals alone choose the day's session, the split's order, the order of trims and each slot's lift; what the physique takes comes from what the week can spare (below, `docs/research/physique-delivery.md`). The week's need and the catch-up read it through the targets, the goals' own share first. The yes-or-no readers count a named muscle as a priority muscle, and a save and Undo read the week's need again |
| Workout history             | `weeklyVolume.ts`                   | Direct and indirect sets in the last seven days, each weekday once (`lastDays.ts`), days since each muscle and exercise, templates in the last fourteen days                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Muscle priorities           | `computeMusclePriorities`           | goal weight × freshness by the calendar (trained today or yesterday: 0.4, two days ago: 0.85, three: 1, four or more: 1.1) + weekly deficit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Template                    | `chooseTemplate`                    | Push + arms, Pull + arms, Lower body, Upper body, Full body; average priority of the muscles covered, minus a rotation penalty for templates used in the last two sessions, plus a strength bonus; on the splits of four days and more, never a session past a week's leg sets (`legWeek.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Place and limitations       | conflict engine                     | Every slot pick and every pairing must pass `checkExerciseFit` and `checkWorkoutConflicts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Preferences and familiarity | `pickForSlot`                       | Preferred exercises rank first; exercises done in the last three weeks get continuity, ones done yesterday are avoided                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Lasting swaps               | `swappedIn` (generator)             | A swap the lifter kept for four weeks (Maintenance 22): where the swapped-in exercise fits the place, the one swapped out is kept out of the whole plan and the coach's offers; its slot takes the swapped-in exercise, or the next best when that one cannot join, or the plan's own pick when nothing else fits. Each entry put in this way records what it stands in for (`standsFor`), and the explanation's swap lines are worked out from those entries at every change (`swapLines`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Progression role            | `src/engine/progression/roles.ts`   | Sets, rep range, RIR, and rest per role and style; warm-up ramp sets per exercise and length                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Workout length              | `src/engine/duration/duration.ts`   | Target minutes, general warm-up budget, time estimate used by fitting and display                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Techniques                  | generator                           | Supersets pair isolation moves with different muscles; circuits replace isolation work on short hypertrophy sessions; one optional drop set on a safe isolation move                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## Duration fitting

The Default session is built first from the template. For any target the engine then:

1. forms a circuit when circuits are on, the template is not strength-priority, and the target is 30 min or less;
2. pairs isolation moves into two-move superset blocks (at most two pairs) when supersets are on and the conflict engine allows the pair;
3. caps the number of list rows (15 min: 3, 30 min: 5, 45 min: 6, Default: 8), leaving rows out in the order below; the main lift is never dropped;
4. while the estimate exceeds the target by more than a minute: shortens rests toward the floors (strength 120 s, hypertrophy 60 s, isolation 45 s), trims one set from the lowest-value exercise (main lift keeps at least three working sets, two with an exact end time), then leaves out a row in the order below while more than two exercises are left (a pair left out can take it to one); a circuit first shrinks to a pair, the move the order leaves out first going, and goes whole only if the pair still does not fit (Maintenance 24, settled from the evidence; a circuit's moves train different muscles, so the pair is one the app would make, though the shrink does not check it). Down to two exercises, a row that still does not fit goes, and a move left out that fits in its place comes in, the one the order below keeps longest first (Maintenance 24): this is how a main lift gives way once no isolation move is left. With none that fits, the row goes all the same: the main lift, never a row to leave out, stays, and the lifts left take back the sets the fit trimmed, each where it sat, while the minutes fit them ("Gave X back a set"), their rests staying at their shortest; with an exact end time the rows go one by one, and the lifts left take back their trimmed sets the same way once the plan fits. A lift the rebuild keeps is fitted like a lift not begun when a change of the day's settings rebuilt its sets (`KeptEntry.trimmable`), and a circuit's rounds, and the count in its label, are the rounds it runs: its longest member's. A row with the main lift in it (a superset) is never left out, so such a session can still run over, and says so. With an exact end time, rows keep going until the plan fits;
   then, when rows left out (by the row cap or for time) left minutes unused, their moves come back on their own while they fit and the row cap allows (rows go whole, so the last one out can leave a gap far bigger than the overrun it cured), the move the order below keeps longest first, then the best. A move brought back, here or in a row's place, is tried as the plan would run it by now: its rest cut as far as the fit cuts rests (never longer than its own, so a short-rest setting keeps its shorter rest), at its sets, then one fewer at a time down to two (one with an exact end time), and its line says so ("Kept X on its own at 2 sets"). Asked to make the session harder, the fit, and a move brought back, may take back an added set but never one the plan already had, except with an exact end time;
5. adds one drop set on the last drop-set-safe isolation move when drop sets are on and either the session is shorter than Default or that muscle is under half its weekly target, unless it would break the time target. A move with no load (bodyweight, a band, Bench Dip, Step-Up) or a core stability move is never drop-set safe, and a set the weights here pushed to its effort takes none (Maintenance 23).

The order rows are left out in (Maintenance 24, `docs/research/short-sessions.md`, `leaveOutRank` in
the generator): isolation exercises first, the one whose least-trained muscle already gets the most
work from the main lifts still in the plan going first (`mainLiftSets`: a main lift's set counts in
full for its primary muscles, at half for its secondary ones, and nothing for the hamstrings in a
squat or a hip thrust); the day's only work for a muscle last among them, core work always counting
as that; then lower-back work (only an exercise the lifter made can be one: the catalog's only lift
with the lower back as a primary muscle is the deadlift, a main lift); and a main (multi-joint) lift
only once no isolation row is left. A row ranks as its best-kept exercise. At equal work the lowest
value goes first, where paired rows are worth more than their weakest member because they save time.
A fresh plan at a default length of 60 or 75 minutes fits every exercise in all 600 the report
checked; one that does not, most likely with light dumbbells, follows the order. A 45-minute default
is a 45-minute session and follows it, as does any rebuild that must leave something out.

Every step is recorded in `explanation.fittingSteps` and shown under "Why this workout", each
step once (`FittingLog`, Maintenance 25): the fit runs in passes, and a step it takes again
counts on its first line ("Trimmed 2 sets from Chin-Up.", one "Shortened rests toward the
realistic minimum."), never as another line. The steps keep the order the fit took them, so a set
trimmed can be given back later, or its lift left out, and both steps are said. A plan stored before
this (a session in progress, a saved workout) is read back with its steps merged the same way
(`explanationOnce`), and "What changed" says a line once, a removal with its reason where a note
gives one. When
even the leanest plan runs over, `duration.overByMinutes` is set and the card says the session
may run a few minutes over (the End-by-exact-time mode arrives with recalibration in Phase 4).

## What the Physique Goal is given

A physique spends only what the lifter's goals leave spare (`docs/research/physique-delivery.md`). On a
day with one, `generateWorkout` plans the day twice or more:

1. **The goals' plan** (`goalsPlan`): the same day with no physique, its need less what the physique asks,
   and the days before it read as the goals alone would have had them (`asTheGoalsHadIt`). It gives the
   session (`sessionFor`), the lift in each slot (`liftsBySlot`), the order the muscles rank in for the
   time fit and for a drop set (`goalsRank`), the one lift a drop set may go on, and the lifts the week's
   need gives its sets to first (`serve`, step 6).
2. **The day's plan** (`withPlaces`). A slot takes another lift than the goals' only where that lift gives
   the physique's muscles more, takes nothing from a muscle short of its week and is not new to the lifter
   (`pickForSlot`), and only where the finished day has more for those muscles with it and takes no
   muscle's needed set for it (`takesOnlySpare`); otherwise the day is built again with the goals' lifts: at
   half an hour the hammer curl picked was itself left out for time. Then sets move (below), and
   up to two isolation lifts give their places (`givePlaces` in `physiquePlace.ts`). A catch-up or a
   second workout takes nothing for it (`offThePlan`): it is made of what the goals ask of the week, and
   only a catch-up with nothing short of that offers what the physique asks on top (`catchUpSpec`).
3. **What it changed** (`shiftBetween`) is kept with the plan and the workout as `physiqueShift`: the sets
   of each lift beside the goals' plan. The choice of the next sessions reads the workout with that undone,
   so a physique never moves the rotation; a lift the physique put out counts there only as far as the sets
   that took its place were done. Recovery, progression and the week's need read what was trained.
4. **A day changed** is planned so again, before it starts and under way. The goals' plan is built around the
   same lifts kept, each as the goals would have had it (`keptByTheGoals`), and every place is asked for
   again. For a lift begun, pinned or swapped in, the place stays with as many of its sets as leave every
   muscle its week beside that plan (`keptPlace`), or no shorter of it than the day is without the place
   (`shortBeside`); otherwise it goes back to the lift that gave it, and the lift that came in goes, unless
   the lifter has begun it or made it their own. Under way (`GenerationConstraints.begun`) there is no new
   place.
   The finished day is then read once more beside the goals' plan (`finished`, by `takenFromShort`). Where a
   muscle that cannot spare it still has less, the day is built bare: no pick, place or moved set, and a kept
   lift without what the physique gave it (`lessThePhysiques`). One it brought in keeps the sets done and
   gives its slot and its row back. That build is taken if it leaves less missing. A count set by hand stays.
   A place a lift came in for says the sets that lift has by now (`placesAsTheyStand`): on a harder day a
   pinned pulldown went from two to four with its place still at two, and the lats had thirteen direct sets.
   `physiqueShift` is read afresh at each rebuild, and a later step that takes a set of it away or sends
   one home settles it (`shiftSettled`).
   A change made in place, a lift left out or swapped or a count set by hand, is no rebuild, so it asks for
   itself (`physiqueAgain` in `recalibrate.ts`), but for a set added by hand, which changes nothing else.
   The day stays as it is unless a muscle goes short beside the goals' plan of the same change, or past what
   a session gives (`physiqueAskedAgain`). Then the day is built
   again with every lift but the physique's kept (`GenerationConstraints.inPlace`): only their slots open, no
   lift goes past the sets it had, no new pair is made, and the time is the day's own. The rows keep their
   order (`inTheirOrder`) and supersets their lifts (`canPair`). A lift of the physique's left out ends its
   place (`placesStanding`) and its line in the shift (`shiftLeftOut`). A place whose lift this copy of the
   app does not know is read as none.

**What a muscle can spare** (`spares` in `physiqueSpare.ts`) is one rule for all of it. With the sets left
to it today: today owes it no more than the half set the need leaves unlisted; it has its own weekly target
over the last seven days, today's sets among them; and over the last three such weeks on average. The target
of a muscle the goals name has their raise in it, so it keeps that much. The legs, the core, the lower back
and the coach focus give nothing.

**A place given** (`PlaceGiven`): an isolation lift the lifter did not choose, pin or swap in, where every
muscle it works can spare it. A lift for the muscle comes in at its sets or fewer (`comesIn`), or the day's
own lift takes up to two more and the slot stays empty. The choices are ordered by what they add on the
dose-response curve against the lifter's targets, twelve at most are built and read
(`RULES.physiquePlaceTries`), and one is given only where the plan built with it `stands`: every other lift
there, compound lifts with their sets, no more minutes, no new compromise, no muscle worked too soon today
or in the sessions of the next three days, at least half the sets given up gained, of those the week still
asks for (`RULES.physiquePlaceShare`), and an isolation lift left for the muscles that gave in the seven days
that end with it. A day the
week asks nothing more of gives none. The plan keeps its places, and a rebuild lays the day out with them
again, or without them where they no longer hold. The sets a place gave a lift the lifter keeps lie on top of
its own through a change of the day's settings, as the week's need does (`settleKept`), to five at most
(`RULES.physiqueLiftSets`).

## A set moved for the Physique Goal

The week's need (Maintenance 34) goes only into the minutes a session has spare, so in a session
that fills its length a muscle the lifter chose to build took nothing more. With a physique
chosen, the generator's step after the need (6b, `giveToPhysique` in `physiqueMove.ts`) gives a
muscle the physique emphasises, still owed a set and free to take one by the need's own rule, a set
on its lift: into the room the session has where there is some, and otherwise moved from an
isolation lift every muscle of which can spare it (`spares`: a set for one it works directly, half a
set for one it works secondarily). Two sets moved a session at most
(`RULES.physiqueMoves`), one from any lift, never from the main lift, the lift to push, a lift
begun, kept or pinned, a lift with a drop set or in a circuit, never leaving a lift under two sets
to do, and only where the session still fits its length. The set is one the week's need gave
(`carried`), so the carry's own gate holds it: none on a day off the plan, in a deload week, on a
day made easier, with an illness or high fatigue, or for a muscle inside its window. The two lifts
keep the link (`carriedFrom`, `gave`): when a change holds the set back or the lift that took it
goes, the lift that gave it takes it back unless it was begun or its sets were set by hand
(`settleGiven`, in the generator's rebuilds and in recalibration's `movesSettled`), and each move's
fitting step ("A set moved from X to Y: ...") is read from the link. A set coming back goes through
the day's ease: a lift under a hard start or "Lighter" takes it into the plan under the ease and is
eased again whole, and one an ease keeps for good, at its floor, keeps it off, wherever the link is
settled (`settleGiven` is handed the floor by the rebuild, the time fit and a change); a hard start
sends the set home for good (`heldCarry`). A change of the day's settings counts a
kept lift's moved set where it belongs and lays the move again on top, undone at both ends where
the day leaves the lift that gave it at its floor (`settleKept`). A lift that took a set and is
stopped under way by a change (`closeAtLogged`: a swap, a place left) sends the set still to come
home, and what stands in owes its own sets (`movedToCome`). The stop counts the sets that went
(`stopped.moved`): where the plan is built again, what stands in may be given as many again, by the
week's need or by a move, and never has more than the lift had left. With no physique nothing moves.

## Time estimation

The estimate is the timeline the workout screen itself runs, so a plan that says 45 minutes takes
45 minutes when its own guidance is followed (Maintenance 16). `estimateSeconds` walks the same set
order (`blockSequence`) and applies the same rest rule (`restBetween` in `workout/sequence.ts`)
as the rest timer, which makes the two impossible to disagree; a test checks, for generated
sessions at every length and at every point through them, that the estimate's rest equals the sum
of the rests the timer would show.

- **A set** is timed at the middle of its rep range and the tempo the app coaches for its job
  (`REP_SECONDS`: 4 s a rep for strength and hypertrophy, 5 s for isolation and for a lift held at
  the heaviest weight a place has, 3 s for ramp and drop sets), plus getting into position
  (`SET_OVERHEAD_SECONDS`). A test holds these to `features/workout/tempo.ts`, the pace the tempo
  bar runs at. Longer sets take longer: a Light weights session is honestly longer per set.
- **Rest** is every rest the timer will show: the set's own rest after every set, including after
  the last set of an exercise (the timer runs it while the lifter walks to the next one), none
  before or after a drop set, a 15 s (superset) or 12 s (circuit) switch inside a paired round,
  the round rest after it, and nothing after the final set of the day.
- **Set-up** comes from the catalog and counts only where it outlasts the rest that led to it.
- **The general warm-up** is added on top (`generalWarmupMinutes`).
- **At the lifter's own pace** (Maintenance 28, the owner's item 4): the plan's own parts stay
  the plan's own, and what the lifter's pace adds or takes away is a part of its own
  (`paceMinutes`), so a plan that says 45 minutes takes this lifter about 45 and the parts still add
  up. The pace (`personalPace` in `duration/trainingTime.ts`) is their training time against the
  plan's own estimate of the sets they did, the middle of their latest eight workouts, from three. A
  workout the plan put under ten minutes, or more than twice or under half its estimate, is left
  out, and the pace moves a plan no further than 1.5 times or 0.8 times.
  - The plan keeps the pace it was fitted to (`duration.pace`) and every later estimate of it reads
    that. A saved plan loads at the pace as it reads that day, with the line that says so.
  - "Why this workout" says the pace as Learned from your log does, and how far plans go when the
    pace is further, once the pace moves the plan by 2% or more.
  - The pace decides only how much fits. Rests are shortened only while the plan overruns its length
    at its own pace, so the rests, weights and reps stay as the length sets them (the review: rests
    cut for a pace were the very ones its reading was read against). A move a fit brings back on its
    own takes the rest the length gives that, at any pace (Maintenance 24).
  - The week ahead on the Plan tab, and the coach's, is planned with what the lifter reset, as
    today's plan is.

**Training time** (Maintenance 28, the owner's item 3) is what History, the completion summary,
its Duration and Duration efficiency show. It is read from the log times of the sets done; a skip
takes no time. The run-up to the first set and every wait between sets count up to ten minutes for
each set logged after them: the longest rest a plan sets is three and a half minutes, and the rest is
the set and the walk to the next lift. Sets logged within a minute of one another were logged at one
go, after they were done, so the wait before them held them all. Training ends with the last set, as
the plan's own estimate does, and it is never more than the workout's own clock. A workout left open
for a day counts its sets, not the day. Its sets are timed against the general warm-up the workout
started with, whatever a rebuild under way leaves of it.

`remainingMinutes` is the workout screen's Left: the remaining timeline, plus the general warm-up
less the clock until the first set is logged, plus what is left of a rest in progress. At the
lifter's own pace, the sets still to come go at it, while what runs on a clock (a rest, a hold, the
warm-up as the clock runs) counts down in real time. So the
length on the dropdown is the clock plus Left.

## Data model notes

- A superset block has exactly two entries and one label, for example
  `A1 Cable Fly + A2 Lateral Raise`; the Workout tab shows one row per block.
- Every set carries `kind`: `warmup`, `working`, or `drop`. Warm-up sets never count toward
  working totals, progression, or PRs.
- `WorkoutRecord` (`src/core/validation/workoutRecord.ts`) is the history shape the volume logic
  reads; Phase 5 logging writes it.
- The workout-length choice lives in app state for the current workout only. The Default option
  shows the complete generated session's length (for example "Default: 50 min"); the planning
  budget behind it is the profile's typical workout length, editable in Settings.

## Week-aware selection (Maintenance 4)

The template choice counts muscles trained in the last two days against a template and muscles
behind their weekly target for it, on top of priority weights and rotation. The week is read by its
days (`volume/lastDays.ts`): each weekday once, today in the place of the oldest once a set is trained
in it, and days ago are days on the calendar, so the minute a lifter trains changes neither. A workout
under way is of the day it was begun, past midnight too, until another is trained on a day after it
(`workoutDay`): it is planned again by that day (`GenerationInput.day`), and the coach reads the week by
it (`CoachInput.day`), unless it was left for days. On the splits of four days and more, a session that would take the quads, hamstrings
or glutes past 20 sets in any seven days waits for another: each session done counts at most the sets the
split gives it, so sets added on top cost no session, nor does a catch-up (`volume/legWeek.ts`,
`legWeekMost`), and the split's order goes no further past it than the rotation. Both rules:
`docs/research/week-reading-and-leg-weeks.md`. Within a template,
candidates whose primary muscles are behind score a little higher, and after the anchor lift the
straight accessories for behind muscles are ordered first (never during a recalibration that
keeps logged work). "Why this workout" says which muscles have had time to recover, which sit out
because they trained in the last two days, which muscles the accessories lead with, and, during a
planned deload week, what the week changes.

## The split by days, and a lift to push (Maintenance 27)

- **The pool by the schedule's sessions a week** (`splitFor`, item 46 and its review): three or
  fewer, full body, upper and lower, as before; four or more, the four-template rotation; Foundation
  keeps full body, upper and lower at any number. Full body alone at one or two days, built first,
  left calves, abs, side delts and upper chest without a direct set; the review withdrew it. The schedule itself moves to the real week through the coach's card
  (`docs/research/real-week.md`).
- **A lift to push** (`pushDay` in `src/engine/planning/pushLift.ts`, item 44,
  `docs/research/push-lift.md`). Where today's template has a slot for the lift's movement, the lift
  takes it and the entry is marked `push: 'natural'`; it gives the place up the day after its last
  session or once it has three sessions in seven days (two from 60). Days are the device's calendar
  days, a workout counted on the day it began.
  On a day without such a slot the week's extra exposure goes first (`push: 'extra'`,
  primary-strength role, the style's heavy range, two or three sets, never to failure) when it is
  due: once a calendar week, while the plan's own sessions of the lift come to two a week or fewer,
  two calendar days after its last session (three after five sets or failure), with room under ten
  sets a week. Before adding it, the generator plans the day without it once (`pushProbe`): the
  extra waits when the next session comes within two days and its template has the lift's slot
  (`templateFor` over a planned record of today), or when a primary muscle would pass twenty sets in
  any seven days the extra is in, or go further over than the day's plan without it, after sets of an
  isolation lift for it came off (`pushCap`): the days before as logged, and the schedule's sessions
  in the six days after as planned (`sessionsAhead`), drop sets counted; no drop set goes on a lift
  for its muscles that day. A rebuild of a day with its extra under way, or swapped, weighs no second
  one; a swapped extra keeps its place first, and the lift swapped away stays away. Both the day's
  main lift and the pushed lift are kept by the time fit, and the main lift stays second; the pushed
  lift's line ("leads") and the main lift's ("is the ... lift") follow the order through rebuilds
  (`keepOrderLines`). A lift swapped in for the pushed lift carries no mark (`pushMarkOf`). "Make it
  harder" adds no set to the pushed lift and leaves it one rep in reserve (`settleKept`).
