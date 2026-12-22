# Progression engine, fatigue, strategy, and the Adaptive Coach

Four pure modules turn actual completed records into the next targets and one coaching surface.
None of them changes a workout by itself; every change is a tap that runs through the
Recalibration Engine.

## Progression engine (`src/engine/progression/progression.ts`)

`performanceHistory(history, exercise)` reads the completed working sets of an exercise from the
saved records, newest first. Warm-ups and skipped sets never count. When the exact exercise has no
history, exercises in the same progression family stand in, marked `viaFamily`, so an accepted
alternative keeps its lineage.

`recommendNextTarget` returns the load, rep range, RIR, a mode, evidence lines, a session count,
and a confidence:

| Situation (from the last sessions)                                 | Mode                                      | Load                                                       |
| ------------------------------------------------------------------ | ----------------------------------------- | ---------------------------------------------------------- |
| Nothing logged for the exercise or its family                      | `start`                                   | entered max, else body estimate, else empty bar, else none |
| Strength role, every set cleared the floor with reps in reserve    | `weight`                                  | + one increment                                            |
| Strength role, floor cleared but little in reserve, or a set under | `maintain`                                | same                                                       |
| Hypertrophy or isolation, every set at the top of the range        | `weight`                                  | + one increment                                            |
| Hypertrophy or isolation, every set inside the range               | `reps`                                    | same, one more rep                                         |
| One session under the floor                                        | `maintain`                                | same                                                       |
| Two sessions in a row under the floor                              | `deload`                                  | −10 %                                                      |
| Three sessions in a row under the floor                            | `regress`                                 | −15 %                                                      |
| Fatigue high (from `interpretFatigue`)                             | `maintain`                                | same                                                       |
| Two sessions at the top of the range (hypertrophy)                 | `setsAdvice` = 1 (offered, never applied) |

Increments come from the equipment: 5 lb or 2.5 kg on bars, 5 lb or 2 kg per dumbbell, 10 lb or
5 kg on stacks. `applyProgression` writes the load and reps into the working sets, calculated ramp
loads into the warm-up sets (60 %; 50 % and 75 %), and about 80 % into a drop set, and leaves any
value the user set by hand (`entry.manual`) untouched. Its `floor` argument is the empty bar for
bar lifts: no ramp, drop, or working load goes under it. The generator and every substitution
call it, so every card shows a load and a "Why this target".

## Top set plus back-offs (`src/engine/progression/backOffs.ts`, Maintenance 32)

A main lift (primary strength) under Hybrid, Strength focus and Lean-down is a top set and back-offs
(item 11, `docs/research/top-set-back-offs.md`): its target is read at the top set's reserve
(`topSetRir`, one under the day's), and `withBackOffs` makes its first working set the top set and
the rest back-offs, the drop off the top set's load (`backOffLoad`: to the nearest weight the place
has, a half step up, as the research rounds it; never under the bar, never over the top set, and
under it while a drop is in force), at its reps and the day's
reserve (`backOffRir`: one rep more than the top set on a plain day; "harder" takes the back-offs to
1, the top set staying at 1). A lift cut to one working set keeps it as its top set. Each set
carries its `tier`; the day's effort reads on a back-off (`effortRir`), and a top set alone carries
the day's reserve as its own (`carriesDayRir`).

- Straight sets where `backOffsSuit` or `targetTakesBackOffs` says no: another role or style, a hold
  or a lift with no weight to take off, a load that is a guess or eased (`STRAIGHT_MODES`), one the
  place cannot make as asked; and, by the caller, fatigue high, a deload week, a catch-up or second
  workout, the lift to push and its extra, a lift standing in for another, the coach's deload.
- `mainLiftTarget` builds a strength lift's target as the plan does, everywhere a plan or a change
  to it builds one (a max entered too): on a day that leaves it the structure, at the top set's
  reserve; on a day that runs it straight after a session on the structure, a day it is secondary
  included (`ranOnTopSet`), at its
  back-offs' load, the drop off the load the top set would carry (as asked, at the reps asked, where
  the place cannot make it), at the day's reserve, the session read the one its target is read from
  (`straightAfterTop`); such a day is saved as one (`atBackOffs`), the lift to push's extra and a
  lift swapped in after its place was begun included, and the top set reads past it, as past its
  back-offs, back to the lift's last session of its own (`pastBackOffDays`), through two such days
  running at most: past them the lift has left the structure and its straight sessions are its own.
  Such days are passed over wherever they fall, so the progression's rules over sessions (a run of
  misses, clean sessions in a row) read the top sets alone, and so does the lift's own straight
  target. A break is measured from the lift's newest session, whatever the read passes over
  (`topSetRead`, `trainedAt`). A load set by hand there, or the coach's deload, makes the day the
  lifter's own, no such day. The completion's "Next time" reads it the same way, the lift to push on its own
  straight sets.
- In the workout the back-offs follow the top set as lifted, a step up after one clearly easy and
  down after a grind, never over it nor under the bar (`backOffLoadAfter`); a back-off clearly easy
  takes the ones after it up a step, never over the top set either. A lift picked up again after its
  top set carries them on so, with its top set's lines; a top set skipped is no top set lifted. The
  top set's log taken back puts them back where the plan has them, a correction of it where the
  top set as corrected puts them; a back-off's, where the top set as it stands puts them; each way,
  each back-off still logged moves the ones after it as its log did (`backOffsReplayed`).
- The progression reads a session's top set alone (`completedWorking` passes over its back-offs):
  the strength rule, the estimated max, stalls and every line on the last session read it. What
  reads a lift's sessions over weeks reads its top sets alone, past its straight days at the
  back-offs' load (`withoutBackOffDays`): the coach's stalls, the strategy's insights on the lift,
  the fatigue's drift in estimated maxes, the Progress trend, and the session's feedback, which grades
  a top set against the session its target read. Progress lists every session and every working set
  (`performanceHistory(..., everySet)`). A session logged before has no tier and reads every set.
- `backOffDropFor`: the last session's drop on the structure (5% before any), moved 4% for each rep
  of reserve the back-offs missed on average when the last two sessions at that drop both missed by
  a rep or more the same way, within 0 to 20%. A saved workout loaded takes each lift's drop in
  force (`withDropsToday`).

## Fatigue (`src/engine/recovery/fatigue.ts`)

Sessions in the last seven days (each weekday once), consecutive training days, how far logged reps in reserve drifted
below the targets over the last two sessions, "too hard" and pain ratings in the last three, and
today's check-in combine into `fresh`, `normal`, `elevated`, or `high` with evidence lines. High
fatigue holds loads in the progression engine and puts recovery first on the coach.

## Multi-session strategy (`src/engine/strategy/strategy.ts`)

`analyzeStrategy` looks at the last twelve qualifying sessions on demand and never diagnoses from
one poor set or one poor session:

- **Load plateau**: three sessions at the same load while hitting the top of the range → add
  weight; two sessions under the floor at the same load → micro-deload. A loaded lift only:
  at bodyweight there is no weight to add or take off, and the lift's own target says what to
  do instead (Maintenance 21).
- **Rep plateau**: reps fading by two or more from the first to the last set in two of three
  sessions → increase rest; best reps flat over three sessions inside the range → add reps.
- **Fatigue**: fatigue high with top-set estimates down 5 % → micro-deload; high alone → hold.
- **Recovery**: three or more days in a row, or two of three sessions rated too hard → hold.
- **Exercise fit**: replaced or skipped in two of its last three appearances → open alternatives.
- **Coverage**: a goal-priority muscle under half its weekly target two weeks running → adjust
  volume.

`sessionFeedback` grades a saved session exercise by exercise (progressed, on target, short) and
adds the rating's implication; it shows on the completion surface as "Coach".

## Coach Conductor (`src/engine/coach/coachConductor.ts`)

Every system contributes signals; the conductor resolves them by fixed priority:
safety/form > save/storage > recovery/fatigue > plateau > progression > exercise fit > weekly
coverage > rest > tips. Within a domain, severity then confidence decide. The winner becomes the
one gold Adaptive Coach card (`src/components/AdaptiveCoach/AdaptiveCoachCard.tsx`) with a
headline, up to three Why lines, and at most one action. A major action (a micro-deload) needs a
second tap to confirm. The card says how many signals were checked and never applies anything.

Evidence uses actual completed records and logged sets only; the logger's unlogged values and the
next round of a superset are never evidence. Superset coaching reads both moves and lists what was
actually logged this session. Evidence is duration- and readiness-aware through the fatigue signal
and the session's length choice; when recovery comes first, the action is the existing 45-minute
length, not a separate mode.

Actions map to existing systems: recalibration triggers (target weight, rep range, sets, rest
adjust, drop set, duration, add exercise), the rest timer, the readiness check-in, the
alternatives sheet, a backup export, or a coach focus for the next session.

Since Maintenance 24 a weight the coach offers is one ordinary step, onto a weight the place makes
today, missing plates counted (`heavierHere`, `lighterHere`). "Take N today" is one step up (5 lb
for dumbbells and bars, 10 lb for a stack) from the weight last lifted (`progression.from`), fitted
onto the weights there, so a weight off the step grid takes one step, not a step and a half (the
plan's own step rounds onto the grid: `stepUp`). A micro-deload is the plan's (`microDeload`: a
tenth off, at least one step) from today's target or the weight last lifted, whichever is heavier,
fitted the same way; a cut bigger than about a tenth (at a light weight, or onto the weights here)
says how big ("15 lb, 25% lighter, rebuilds the reps before adding load again"). A set the weights
here push (it shows less than the plan asks, `asked`) is offered no step up, and comes down from the
weight it shows. On a lighter day the plan chose, read from its own reasons and never from the
weights alone (a mode of `return`, `estimate`, `deload` or `regress`, or a step down for the work
before the lift today or the lifter's habit, which the target records as `nudged`), no step up is
offered and a micro-deload card is left out: its own note says why. A plan saved before targets
recorded `nudged`, one kept from the day this update lands, is read by its own lines
(`stepsOfSessionLine`, `stepsOfHabitLine`). A weight set by hand under the one last lifted, the
coach's own deload taken among them, is a lighter day too. A weight the place only rounded down
(52.5 typed where a gym's dumbbells go by 5, shown as 50) is not a lighter day; at a place whose
dumbbells are listed, the plan pushes such a set to its effort instead, and a pushed set is offered
no step up. Where the place makes no such weight (the heaviest weight there, a gap in the dumbbells,
a plate missing, nothing lighter), the card is left out, the lift under way or not, rather than
shown with a step the app cannot take; at a gap the plan holds the load and raises the reps (see the
report's known limits). Where today's target already has the step (the plan's own, or one for the
session) or is already a tenth or more lighter (its deload, a reset, a return after a break), the
card is left out too, and the coach never offers a second step on top of it. That holds for a
stalled lift's deload step, which is then left out that day rather than passed over. When the place
moves the step onto a nearer weight, the card's reason names that weight. A stalled lift's route
step the weights here cannot give is passed over, and the card offers the next step: a new rep range
on sets the weights hold well short of the load they stand in for (it could not be loaded at the
same effort), or a deload with nothing lighter here. The weights alone decide it, and the button
waits for a lift not yet begun. Taking the next step moves the route on, so it never stops at a step
this place cannot give; the route line marks the step "(passed over)" while this place cannot give
it, once the next step is taken it is not offered again, and a route done with steps passed over
says so rather than that every step was tried. A set the weights hold only a little short shifts
from the range it stands in for. A route step that changes the plan (`takeCoachChange`) is in place
while the change runs, so its card never offers it again once the overlay goes, is saved once the
change lands, and is taken back when it fails; one that opens a sheet (a variation, a different
exercise) is recorded as the sheet opens.

Every card ends in a tap or a must-know. Cards that only restated a target or a fact are gone:
the superset readout lives on the superset card, the logging tip sits under the first working
set until a weight is logged, and a coverage note with nothing to tap never reaches the card.
Two kinds of card carry no action on purpose: a lowered load (micro-deload or reset), whose
change is already in the plan and whose card says why (only when there is a load: at bodyweight
nothing is lowered), and a safety notice with no safe swap. The profile pain-area watch offers
a swap; an extra set on offer offers "Add the set". Since Maintenance 21 every card has Not now,
including one with nothing to tap, and the coach talks only about the workout on the screen: a
note about a lift that is not in it (a stall route, a strategy note, a "keeps getting swapped"
note) waits for a day that has the lift, in every state from the preview to the finished
workout. Notes about the whole day, week or programme are unaffected.

## Coverage that acts or stays quiet (`coverageSignals`, `src/engine/planning/focus.ts`)

The coverage card fires only once half the week's planned sessions are done, for a muscle still
under 40 percent of its weekly target with nothing for it today, and only when no session still
to come this week reaches it: the generator's own week plan (`planWeek`) says which muscles
each coming session trains, week-aware selection included. With four minutes of room or more
today, its one tap adds two sets of the best accessory for the muscle (`pickAccessoryFor`: fits
the place and the limits, isolation and hypertrophy-friendly first, low joint stress) through
the `add-exercise` trigger, locked and placed after the plan. Without room, the tap sets a coach
focus (meta record `coach-focus`, seven days, backed up): the next session's template choice
and picks favour the muscle, its accessories lead, and "Why this workout" says so. A saved
session that trains the muscle clears the focus; the Plan tab shows the focus with a Clear
button. Plural muscle names read "are".

## Coaching policy by experience (`src/engine/coach/experience.ts`)

The experience level chosen in Settings sets a policy the coach, the progression engine, and
the stall detector all read:

| Policy                                                                  | Beginner    | Intermediate   | Advanced       |
| ----------------------------------------------------------------------- | ----------- | -------------- | -------------- |
| Tone / reasons shown                                                    | explain / 3 | brief / 2      | brief / 2      |
| "Follow today's plan" card when nothing outranks the plan               | yes         | one quiet line | one quiet line |
| Signals that restate a target (ready for more load, aim one rep higher) | shown       | hidden         | hidden         |
| Strength roles: clean sessions before load moves                        | 1           | 1              | 2              |
| Reserve tolerance under the prescribed RIR                              | 0.5         | 0.5            | 0              |
| Double progression: top-of-range sessions before load moves             | 1           | 1              | 2              |
| Exposures without a better max before a stall                           | 3           | 4              | 4              |
| Exposures a route step gets before the next                             | 2           | 2              | 2              |

Deloads, resets, extra-set offers, safety, recovery, coverage, and stalls speak to every level.

## Stall detection and coach routes (`src/engine/strategy/plateau.ts`)

- An exposure is one session with completed working sets of a lift; the estimated max is the
  best set's Epley estimate.
- A stall is the newest N exposures with no estimated max more than 1 percent above the oldest
  of them, at the prescribed effort (average RIR within half a rep of the target). Sets ending
  1.5 reps or more above the target RIR in at least half the exposures are diagnosed as
  undershooting instead, and the plan's next load step is offered where the place makes it
  (Maintenance 24). Two or more exposures under the rep
  floor are left to the deload rules, and a latest exposure at the top of the range is left to
  progression.
- A stalled lift opens a route: shift the rep range (strength range to hypertrophy range or
  back), swap for a variation (the alternatives sheet), short deload (10 percent, second tap),
  add a working set. The card shows the route with the current step marked and offers that step
  as its one action; tapping records the step. After the policy's exposures without a better
  max the next step is offered; when the max moves the route closes; after the last step the
  card asks for a different exercise for the pattern.
- Routes are one record (`coach-routes`) in the meta store, backed up with everything else.

## Targets from the estimated max (`recommendNextTarget`)

Every completed set carries an Epley estimate of the one-rep max. Two cases start from that
estimate instead of the last load:

- **Back from a break.** Twenty-one days or more since the lift's last session: the target is
  90 percent of the load the estimate implies for the top of the rep range at the prescribed
  RIR; forty-two days or more, 85 percent. Mode `return`.
- **A new variation.** No history for the exact exercise but history in its progression family:
  90 percent of the load implied by the family's estimate. Mode `estimate`. Logging a set
  replaces the estimate with real numbers.

Warm-up ramps stay proportional to the working load, so they follow the estimate too.

## Where the first weight comes from (`src/engine/progression/startingLoad.ts`, `maxes.ts`)

A lift with no history of its own takes its first target from the first of these that exists:

1. **A max the lifter entered** (`StrengthMaxes`, meta record `strength-maxes`, backed up). One
   small "Know your max?" link on the card of a lift in `start`, `estimate`, or `return` mode
   opens a sheet that takes a recent set (weight and reps, turned into an estimated max with
   Epley, every rep counted up to thirty since Maintenance 25; a set saved before is read the same
   way from the set it was saved with) or a known one-rep max, and shows the target the save
   leaves the lift at today: the store runs the save's own rebuild on the session without saving
   (`previewStrengthMax`), so the preview is the plan's own weight and reps, with the engine's line
   for the heaviest weight here or the logged sets (docs/research/entered-maxes.md). The first
   target is 90 percent of the load the max implies for the top of the rep range at the
   prescribed RIR. Saving fires the `max` trigger, which re-targets that lift's unlogged,
   untouched entries in today's session and recalculates their ramps; entries with a logged
   working set are left alone and the next session starts from the max. "Not now" hides the link
   for seven days; "Don't ask for this lift" hides it for good; a logged working set hides it
   because the running estimate takes over. After a break of twenty-one days or more, a max
   entered since the last session counts against the logged sets' start (mode `return`,
   Maintenance 25): one that says less sets the start at 90 percent of what it implies, since the
   break may have cost strength; one that says more moves the logged start two steps at most, as
   on a lift trained lately. The preview says "stays" only when the weight, reps and reserve all
   stay (`MaxOutcome` `kept`); any move is `moved`.
2. **A starting estimate from the body** (`estimateStartingMax`). With a bodyweight in
   Settings, the reference max is a fraction of bodyweight per movement pattern and load type
   (bars by pattern; dumbbells per hand at 0.4 of the bar figure; stacks at 0.9; machines,
   single-bell moves, and heavier bars from a per-exercise table), scaled by experience (0.6,
   1, 1.3), sex (women 0.6 for upper-body patterns and 0.7 for lower-body ones; unspecified
   0.8 and 0.85), and age (1 under 35, then 0.92, 0.84, 0.76, and 0.68 by decade). The first
   target is 85 percent of the load that estimate implies. The ratios are conservative
   reference points in the spirit of published norms such as the ACSM bench press and leg press
   tables, not standards: the first logged set replaces them, and in-session autoregulation
   corrects the remaining sets.
3. **The empty bar** for bar lifts (`barWeightFor`: 45 lb or 20 kg for a barbell, and the
   catalog's EZ-bar, trap-bar, and Smith weights), with an evidence line that says so and a
   nudge to add bodyweight in Settings.
4. **Nothing** for stacks, dumbbells, and bodyweight moves without a bodyweight: the lifter
   enters the weight, as before.

Two rules apply everywhere. A bar lift never targets, ramps, or drops below the empty bar
(`floorTarget`, and the `floor` argument of `applyProgression`). A family estimate converts
between load types by the same reference ratios (`convertEstimate`), so 60 lb per hand on a
dumbbell press stands in as about 190 lb on the barbell, not 60. The in-session performance
trigger moves the next sets from the weight actually lifted, not from the planned target, so a
lifter who starts at the bar and logs 135 lb is not sent to 50 lb.

No re-test is scheduled. Reps-in-reserve estimates track a true max well in trained lifters
(Zourdos et al., 2016; Helms et al., 2016), autoregulated loading matches or beats
percentage-of-max loading over a training block (Helms et al., 2018; Graham and Cleather,
2021), and a tested max goes stale within weeks for newer lifters while the running estimate
updates every session. The link only returns after a long break.

The set logger's line under the weight always says what to load: "Target 155 lb", "Warm-up
80 lb", "Drop 125 lb", or "Bodyweight"; ramp and drop sets prefill with the load the engine
already scaled rather than a second discount of it.

## Learning from overrides (`src/engine/progression/overrides.ts`)

Saved sets keep the suggested load next to the logged one. When the first working set of a lift
was logged at least half a step above the suggestion in three of the last four sessions, the
next target steps up one more step and says so; three of four below, it steps down. Only the
ordinary modes follow the habit (load up, reps up, hold, double progression); deloads, resets,
returns from a break, and estimates do not.

## Declined offers (`recordDecline`, `isDeclined` in the coach conductor)

"Not now" on the coach card records the offer by its source and lift in the meta store. A
declined offer stays away for seven days; declined twice, it stays away until the record is
cleared by a restore. Safety signals are never put away for days; since Maintenance 19, Not now
on one sets its concern aside for this workout (`setAsideKey`, kept in `session.coachAccepted`):
the same worry about another exercise stays quiet with it, a new one still shows, and the next
workout starts clean. Since Maintenance 21 a card with nothing to tap is set aside the same way
(`setAsideForWorkout`; its key names the concern, else the lift): a note is never remembered for
days, so a must-know comes back next workout, and the same source's next real offer is not
hidden by it. An offer that is declined, taken or set aside holds no place either: the day's one
progression offer, or the one lowered-load note, goes to the next lift that has one. A lift gets
one offer per pass, so declining its extra set never brings its heaviest-weight card in its
place.

## Fatigue signals beyond the session count (`src/engine/recovery/fatigue.ts`)

Fatigue now also reads the saved check-ins as a trend (low energy or sleep, or soreness, in two of
the last three), rests that ran long between logged sets in the last two sessions (a sign of
grinding), and performance drift, the average change of each lift's estimated max from its
previous exposure to its newest. Each adds to the same score, so the levels fresh, normal,
elevated, and high keep their meaning.

## Deload week (`src/engine/planning/deload.ts`)

A deload week is recommended on the Plan tab when the last fortnight held six or more sessions,
fatigue is elevated or high, and at least one sign says the body is not keeping up: maxes slipping,
sets running closer to failure than planned, hard ratings, or poor check-ins. "Plan it" saves the
week (the next available training day plus seven days) in the meta store. While it runs, every
generated session carries one set fewer per exercise, one more rep in reserve, and loads ten percent
lighter where the place makes a lighter weight; "Why this workout" names the lighter loads only
while a lift has them (Maintenance 24). Cancel removes it. A planned week that has passed is dropped
on load.

The deload week is the week's change, so the coach says nothing during it that pushes for more
(Maintenance 24, `pushesForMore`): no plateau card (a stall, a route step, a load insight, a rep
insight other than a longer rest, rotating the rep ranges), no weekly-coverage card or volume
insight, no heaviest-weight card, and no offer of an extra set, a new rep range or a drop set. Its
lighter loads and extra rep in reserve are the answer to a stalled lift and a muscle behind its
week. Safety, saving, recovery, the note on a lowered load, a longer rest while the workout is
on, and style cards still speak. A lift whose load a tenth off rounds back to the same weight keeps
it, and no longer says "loads 10% lighter".

## What the place can load (`src/engine/loading/loading.ts`, Maintenance 12)

Each location records what it can load under three keys: a stack per machine exercise (the
exercise id), one `dumbbells` record shared by every dumbbell and kettlebell exercise, and
`plates` per side for the rack. Stacks and dumbbells are one or two ranges `{ from, to, step }`,
expanded to the exact weights; the rack is a list of plates. `loadingFor(locationLoading,
sessionLoading, exercise, units)` derives `available` (the list; for a bar, every total its
plates make on it, Maintenance 19), `step` (the real increment: the smallest gap on the stack or
between dumbbells, or twice the smallest plate the rack has today), `cap` (the heaviest weight, or
null), `perSide` for plate math, and for a bar `usual` (the totals with today's missing plates
back) and `missingToday`. `fitWeight` snaps a target down onto the list, never below a floor;
`nudge` moves the dial through real weights. A place with nothing recorded behaves as before.

A bar's totals come from `sideWeights` in `plateMath.ts`: every side weight the plates make,
taking as many of each as needed, so a rack of odd plates loads exactly what it can (45s and 25s
make 145, two 25s a side, but never 115). `platesFor` finds the fewest plates for one side, and
the plate line says what to load: "Bar 45 + 45, 10 each side · 155 lb". A weight the plates
cannot make names the two they can, "The plates here make 95 or 105, not 100 lb"; there is no
shortfall in brackets any more.

Progression fits every target through `applyProgression(..., loading)`. When the target would pass
the cap, `capTarget` holds the load there and raises the rep range by two (`NextTarget.capped`,
copied to `EntryProgression.capped`) with the reason in the evidence. The coach names it once
(`source: 'capped'`), offering a harder variation while the reps have room or an extra set at the
ceiling; `rankAlternatives` adds 12 points to candidates whose starting ratio is below the current
one (`signals.capLimited`); `tempoCue(..., { capped: true })` slows the lowering and adds a pause; a
strength set keeps the fast lift (3-1-X-0), every other role reads 3-1-1-0 (Maintenance 21). A set
well short of its load runs to its effort instead, at its own tempo (Maintenance 23, a strength set
too since Maintenance 25). Manual weights are never re-fitted. A `loading` recalibration trigger
re-fits every unlogged, non-manual entry when a record is saved during a workout, and
`session.loading.missingPlates` is a session-only note that widens the bar's step without touching
the place. The generator's `pickForSlot` now gives a preferred exercise that fits the slot the slot
outright; the score orders the rest. Custom exercises take part in `exercisesByPattern`,
`exercisesByMuscle`, and `findExerciseByName`, so a custom machine marked Preferred is picked for
its slot. The generator fits the first preview through the same `capTarget` and
`applyProgression(..., loading)` path. `NextTarget.from` records the weight a target moved from;
when a target snapped onto the place's list would land on or under `from`, `capTarget` holds the
load and raises the reps by two, naming the next real weight, instead of rounding the increase away
in silence.

Maintenance 19: a target the weights here cannot make is never passed through. `rackFit` takes it
down to the weight under it that they make and adds the reps that keep the effort, the estimated
max held where it was (Epley; one to three reps, never past twenty; a muscle-building set well
short of its load runs to its reserve instead, see Maintenance 23 below), and `capTarget` writes the
line into the evidence and `NextTarget.rack` (copied to `EntryProgression.rack`): "No 2.5s today:
95 instead of 100, two extra reps." when a plate missing today is the reason, naming the plates
whose return would make it, or "The plates here make 95, not 100 lb: two extra reps." when the
rack never does. The logger shows the line by the target. The `loading` trigger now re-fits a
started exercise too: its logged sets stay as they are, its sets still to come land on what the
weights make, and a load the weights changed goes back to the one asked for once they make it
again. Weights carried from the last set that the plates cannot make are dropped before the
rebuild, so the dial starts from the refitted target, and a rebuild mid-session takes today's
missing plates into account (`GenerationConstraints.sessionLoading`).

## Session context (`src/engine/recovery/sessionContext.ts`, Maintenance 13)

Whatever is trained later in a session performs worse, but a target read from a logged set
already carries that day's fatigue, so the rule is never "later means lighter". Before each
exercise, `precedingWorkToday` measures the overlapping work that comes before it: working sets
logged, sets still planned, weighted by `overlapWeight` (a shared primary muscle 1, the same
group 0.5), skipped sets nothing, and anything before a long break (`LONG_BREAK_MINUTES`, 20)
half. `precedingWorkInRecord` takes the same measure on the day the target came from
(`NextTarget.reference`, the record id kept on every `PerformancePoint`). `fatigueSteps` turns
the difference into load steps: +3 sets is a step down, +6 two, -3 a step up only when the
reference day was clean. `recommendNextTarget` applies it when `session.precedingSets` is given;
the generator and every recalibration site pass it (`GenerationConstraints.completedSets`
carries the logged sets and their times). The `resume` trigger also adds one light ramp before
the next working set of the entry in front (`rampBack`).

Ramps (`rampSetsFor` in `roles.ts`) read a `RampContext`: the first heavy compound of a cold
pattern keeps its full ramp; a later exercise on the same pattern gets none unless markedly
heavier (`MARKEDLY_HEAVIER`, 1.25x); the same muscles at a new angle one; a long break puts the
full ramp back. `rampRoom` counts the grid loads under the working weight, so the empty bar
earns no ramp, and `rampWeights` keeps every ramp at least a step under the working weight,
never under the bar, and rising. A target weight set by hand recomputes its pending ramps.

For a lift never done, `estimateFromOtherLifts` (`crossEstimate.ts`) scales each known lift's
estimated max through the reference ratios of `startingLoad.ts`, weighting lifts on the same
muscles most and recent ones more; it comes before the bodyweight estimate and needs no
bodyweight. A known lift is its newest session within 180 days (two within half a day read as one),
the strongest set there, every rep up to thirty (a single as lifted) and a load of nothing aside; or a max entered within
those 180 days and not dated more than a day ahead (`enteredBy`), weighed by its own age. A max
stands for a lift with logs only when entered after the lift began in its newest workout (its first
set logged there of any kind, else that workout's end), as `withEnteredMax` reads one (Maintenance
26, the eighth to tenth passes of item 40). As a ceiling for the slip check (`ceiling`), each lift
is read at its best set in the 180 days (`maxFromSet`), weighed by its newest session's age, and a
max entered where it is higher, never weighed as older than the logs it stands over; the check takes
the higher of the ceiling with and without the maxes, so a max entered never lowers it.

## Offers taken, and where an extra set goes (Maintenance 13 follow-up)

Many offers rest on weeks of history that a tap does not change, so the session remembers each
offer taken: `session.coachAccepted` holds `acceptKey(signal)` (source, exercise, headline) and
`conductCoach` drops any signal whose key is there (`isAccepted`). The screens record it once the
recalibration succeeds; an action that belongs to a route is left to the route's own record.
Offers that add a set skip any entry with `manual.sets`, so they never stack. The
`adjust-volume` recommendation picks direct work: not started, sets untouched, never a strength
role, an exercise that leads with the muscle before one that includes it, isolation before
compound; with nothing direct it offers an accessory (`accessoryActionFor`) or a focus for the
next session. The `sets` trigger refuses to go past `MAX_WORKING_SETS` (8) and says why.

## A max on a lift with history (`withEnteredMax`, Maintenance 14 follow-up)

An entered max sets the first target of a lift without its own history, as before. On a lift
with logged sets the log is the better evidence, so `withEnteredMax` lets a max count only while
`enteredAt` is later than the lift began in its last logged session, its first set there (and not
more than a day ahead of now, which reads as no date: Maintenance 26, the tenth pass of item 40),
and the max is at least `ENTERED_MAX_MARGIN`
(2.5 percent) above the log's estimate. Then the target moves toward what the max implies at
`ENTERED_WITH_HISTORY_FRACTION` (0.95, a little less careful than a first target because the
movement is known), by `ENTERED_MAX_STEPS` (two) at most, with the reason in the evidence. The
next logged session is newer than the max, so the log takes over again without anything being
cleared. The pipeline is `withSessionFatigue(withEnteredMax(recommendBiasedTarget(...)))`. The
max can be entered or updated from the exercise's Options at any time. Since Maintenance 25 the
log's estimate in this comparison reads the last session's best set as an entered set is read,
every rep counted up to thirty (`loggedLikeEntered`), so one set logged and then entered says the
same; the rules that set a target from the log keep their own reading. A target the log's estimate
sets for another rep range (mode `estimate`) counts a max the same way (`MAX_MODES`).

## Programming styles and the rep-range rule (`src/engine/planning/styles.ts`, `styleAdvice.ts`, Maintenance 15)

- **Seven styles.** `prescribe(exercise, role, profile, context?)` shapes every role from the
  style: Hybrid, Hypertrophy focus, and Strength focus exactly as before; Undulating rotates the
  lifts that carry a session (primary and secondary strength, primary hypertrophy) through
  heavy, moderate, and light zones, one zone per logged session of that lift
  (`zoneForCount`, `loggedSessionsOf`); Lean-down is Hybrid with nothing taken to failure;
  Light weights puts every loaded lift at `lightRange` (top of its usual range up, never past
  25); Foundation keeps a new lifter on moderate loads, fewer sets, and reps in reserve.
  `prescribeFor` adds the style and the zone from the profile and the log; the generator, the
  recalibration engine, and the completion summary all call it.
- **Auto.** `adviseStyle(profile)` reads experience, `goals.bodyweight`, and the two goals in a
  fixed order and returns the style, the reason in a sentence, and the sources. `resolveStyle`
  is the pick, or what Auto comes to. It never reads the log, so the plan does not move with a
  good or bad week.
- **The coach's two style offers** (`styleSignals`, preview only): a profile without
  `programStyle` is told once where its goals point, with one action that sets Auto; two or
  more lifts stalled at the prescribed effort under Hybrid or Strength focus bring "Rotate the
  rep ranges", with the research and its limits in the two lines every experience level sees.
  `allowsFailure` keeps Lean-down and Foundation free of drop sets, planned or offered, and
  Lean-down free of the extra-set offer.
- **A weight belongs to the rep range it was lifted at** (`recommendBaseTarget`). Sessions
  whose target range tops sit within `SAME_ZONE_REPS` (2) of today's are the reference; with
  none, or with one older than `ZONE_REFERENCE_DAYS` (42) behind newer sessions at other ranges,
  the load is `ZONE_FRACTION` (95%) of what the latest estimated max implies, in `estimate`
  mode. A break is measured from the latest session at any range.
- **A stall is read within one rep range** (`sameZoneAsLatest`, used by `detectStalls`). An
  estimated max read from fives and one read from fifteens differ by a few percent for the same
  lifter, so a lift that rotates its ranges is judged on the sessions run at the newest one: a
  light day neither fakes a stall nor hides one. A lift at one range is judged exactly as before.
- **Storage.** `programStyle` and `goals.bodyweight` are optional and read an unknown value as
  unset. `trainingStyle` always keeps the nearest original style (`legacyStyleFor`,
  `alignLegacyStyle` in the store), so a copy of the app from before this round still reads a
  synced profile.
- The research, study by study: `docs/research/programming-styles.md`.

## Holds (`withHoldSeconds`, `isHold`, Maintenance 20)

- **What a hold is.** A catalog exercise with `measure: 'seconds'` (Plank, Farmer Carry). The
  field defaults to `'reps'`, so every other exercise and every custom one reads as before. A
  hold's seconds are stored in the existing reps fields (`LoggedSet.reps`, whole seconds, up to
  200), so older records and other devices read them unchanged.
- **The target.** `targetReps` is `[today's seconds, top of the range]`; the top never moves, so
  the rep-range zone rule still sees one range. The first time, today's seconds are the bottom of
  the range. After a session in which every set reached the target, the next is five seconds past
  the shortest hold, rounded down to five (`HOLD_STEP_SECONDS`), never past the top; a set short
  of it keeps the target. At the top on every set, a bodyweight hold is ready for a harder
  variation (`maintain`), and a loaded carry takes the weight the load rule gives (`weight`) and
  starts again from the bottom. Until then a carry keeps the load it was lifted at, whatever the
  role's load rule said. Only the hold's own sessions count: a related exercise's reps are not
  seconds. No extra set is offered on a hold. A long break (`RETURN_AFTER_DAYS`) starts again
  from the bottom, a carry a step lighter; high fatigue repeats the target. When the place has
  nothing heavier than the load it was held at (`settleHold`, in `capTarget` and at the end of
  `recommendNextTarget`), a hold at the top stays at the full seconds; a rack that skips a step
  takes the next real weight, from the bottom.
- **Kept out of the weight maths.** `toPoint` gives a hold no estimated max, so plateau, stall
  routes, the return and zone estimates, `withEnteredMax` and Progress's strength rows pass it
  by. `knownLifts` (cross-lift estimates), personal records, volume (completion and Progress),
  fatigue drift, strategy insights and the coach's rep cards (reps fell, aim higher, capped) skip
  holds by `isHold`/`holdById`. The max sheet is never offered for one. Autoregulation does not
  run on a hold's sets, and `lightRange` keeps a hold's own range.
- **Time.** `workSecondsFor(entry, set, hold)` counts a hold as its seconds plus the set overhead,
  not reps at a tempo; `remainingMinutes` takes away the part of a running hold already counted.
- **The countdown.** `WorkoutSession.hold` (`HoldState`) holds an absolute `endsAt`, frozen into
  `pausedRemaining` by a pause and re-armed by resume, and `held` once stopped early.
  `heldSeconds` is the seconds finished with: `held`, or the full length once `endsAt` passes.
  Start ends a running rest; a log, skip, undo or finish clears it; a rebuild keeps it only while
  its entry is still a hold (`holdStillFits`). The stored field reads an unknown shape as none.

## Pain from the rating (`src/engine/recovery/painReport.ts`, Maintenance 20)

- The rating keeps an optional `joint` beside `pain`. `lastPainReport(history)` reads the
  newest saved workout (by `completedAt ?? startedAt`); with pain and a joint, it is the report,
  however long ago, until a later workout answers it again. Pain without a joint names nothing.
  `painNextLine` promises the coach's flag only for a joint some exercise loads at moderate or
  high stress.
- The coach (`RATING_PAIN_SOURCE`) names the first remaining, unstarted exercise with moderate or
  high stress on that joint, with the source line first ("Sep 12, Push + arms: shoulder."), and
  offers the swap. Not on a finished workout, and not when the same joint is marked as hurting
  today, whose card already covers it.
- The accessory picker treats the joint as a pain joint, and `rankAlternatives` leaves out high
  stress on it and ranks moderate stress 12 lower, with the reason in words.

## Bodyweight lifts and effort (Maintenance 23, round E)

- **Drop sets only where there is weight to drop.** `dropSetSuits(exercise)` (beside `hasNoLoad`
  in `startingLoad.ts`) is false for a lift with no load (`hasNoLoad`: bodyweight, a band, and
  Bench Dip and Step-Up, which list only a bench) and for a core stability move
  (`isCoreStability`: anti-extension and anti-rotation). The catalog (`define.ts`) and a custom
  exercise (`customToCatalogExercise`, whatever its switch says) apply it, so the planner, the
  coach's offer and the drop-set trigger all refuse such a move ("Dead Bug is not safe for a drop
  set."). A refresh of a plan saved earlier ("loading", "max") drops a drop set the exercise no
  longer suits, and its badge with it.
- **No failure on a core stability move.** `rirFloor(exercise)` is `CORE_STABILITY_RIR` (2) for a
  core stability move and 0 otherwise. `prescribe` never goes under it, and neither does
  `adjustPrescription` ("make it harder"), at every caller in the generator, including an
  exercise picked up again after a place change. A Dead Bug keeps two reps in reserve under
  every style and role, and its effort row reads "stop 2 clean reps short, before your form
  slips", with no claim that it can go closer to failure.
- **Sets well short of their load (the owner's item 21, docs/research/lighter-loads.md).** When the
  weights here make less than 90% of the load asked for (`WELL_SHORT`), a set of any role (a
  strength set too since Maintenance 25; not a hold) runs to its planned reps in reserve:
  `extraRepsFor` keeps the estimated-max match without the three-rep cap, never past 30 reps, and
  the line says so: "The weights here make 40, not 50 lb: about 10 more reps, to 2 in reserve." At
  the heaviest weight a place has: "Held at the heaviest weight here (40 lb): about 10 more reps, to
  2 in reserve." At no reps in reserve it reads "to the last clean rep"; where the reserve would
  take more than 30 reps the set stops short of it, and the line promises none: "about 20 more reps,
  up to 30". A set 10% light or less keeps one to three extra reps. A strength set kept those too
  until Maintenance 25; at a third of the max that planned an easy set with an untrue reserve, and
  the owner's main lift at home followed no max entered (docs/research/lighter-loads.md, revised). A
  target set from an estimate (a max entered, the body, a family, a return, a new rep range) keeps
  its load before rounding (`exact`), lightened with the load in a deload week; rounded down onto
  the heaviest weight a place has while it asked for more, it is held there with two more reps at
  most, like a target over it by less than 10%, and its sets stand in for nothing heavier
  (Maintenance 25). `capTarget` takes the role; the generator, a swap, "weights changed" and "max"
  pass it. A set run to its effort keeps its role's tempo and time (the slower tempo of the heaviest
  weight stays for small pushes), takes no drop set from the plan or the coach, and the coach's
  heaviest-weight card offers "Add a set" only once its reps reach 30.
- **A pushed set remembers what it stood in for.** Whenever the weights here make less than
  asked (the heaviest weight or a gap, never a hold), each working set records `asked`: the load
  and range it stands in for (optional in the stored plan and in the logged set, dropped when
  unreadable, never the set). The history judges such a set against what it showed, as logged
  (`asJudged`): lifted light at the weight shown, its reps answer to the reps shown; lifted light
  at another weight, its reps are read at the weight shown by the same effort (Epley); lifted at
  the load asked or heavier, nothing was pushed and it answers to the range asked. The session
  belongs to the range asked (`zoneTop`), and the load it carries forward is the load asked, so a
  push that met its reps keeps the lifter at 30 lb for 6-10 (without the record, it fell to 20 lb
  for 6-10).
  The "Last:" line shows what was lifted, and for a push that matched the effort and met its
  floor a second line says what it stood in for: "At 20 lb, those reps stood in for 30 lb." The
  finish summary grades each set the same way (`judgedSet`), so "short" and "on target" there
  never disagree with the next target.
- **A push short of the effort holds the load asked.** A small push and a set held at 30 reps (a
  strength set too, before Maintenance 25) add fewer reps than the same effort takes
  (`pushedShort`), so meeting them shows the reps were met, not that the load asked was: the next
  target keeps the load asked ("The weights last time made less than 35 lb: the same target
  again."), and such a session never counts as the top of its range or as a clean session. Missing
  the reps shown is a miss like any other, and a deload or a reset then comes down from the weight
  lifted (`missedFrom`): taking 10% off the load asked alone would show the same set again. One that
  met its reps says nothing either way about the load asked, so the runs that move the load pass
  over it (sessions at the top, clean strength sessions): a lifter who trains at the gym and at a
  light home in turn still banks the gym sessions. The run of misses passes over it only between
  misses of that same load, lifted where the weights made it, so such a lifter still deloads after
  two misses at the gym; next to a miss of the set it showed, or standing in for less (the deload
  those misses earned, already served), it ends the run.
- **Light sessions stay out of stalls and notes.** A session with a set lifted under the load asked
  (`light`) says little about a stall at that load, and a stall's remedies move a load the place
  cannot make, so `detectStalls` leaves it out and the history notes stop at it. The rules read
  the estimated max of a set lifted light from every rep, as its push counted them (20 lb × 30 is
  about 40 lb); Progress keeps the estimate it names, reps capped at 12. The finish summary calls
  a lift progressed only past the fuller of the two estimates, so a gym session at 30 lb × 8 is
  not "progress" over 20 lb × 29 at home.
- **The record goes where the set goes.** A set added ("+ Working set", or a new range that adds
  one) copies it; a range set by hand keeps it, and those reps stay when the weights change or the
  place does, before or during the lift: the lift is fitted in place (`refitStarted`, with `hold`),
  from the weight the reps were set at, the same before it starts as under way, claims no reps of
  its own, and keeps what the sets stand in for, or records it when they are fitted under that
  weight. That record remembers the weight: where the weights make it again (the gym, then home,
  then the gym), the load comes back and the set stands in for nothing; a change that leaves the
  lift's own fit where it was keeps a weight autoregulation gave it. Reps set on a set the weights
  had already pushed keep the plan's range in the record, so the session stays in the range asked;
  reps set at the load, before any push, are the range the record keeps. A set with reps set by hand
  keeps the record it has through every change. An entered max fits the load alone from its new
  target (`ownTarget`) and writes a record from the load it asks as the plan fits it
  (`restoreHandReps`): where the step rule holds the load, none, as when the reps are set after the
  max. A load the max reads from an estimate for a rep range (a first target, a return) is read for
  the reps set by hand, never the plan's heavier one. A swap before the lift starts, or a swap back,
  builds the sets to come afresh and leaves what was set by hand for the old ones, reps or weight,
  behind. Setting reps by hand rewrites the note by the target at once, as a refit does. Such a set
  is not one the app ran to its effort (`pushedToEffort` is false for reps set by hand): at the
  heaviest weight it keeps that weight's slower tempo and time, and a drop set it has stays. "The
  next sets go up", and a weight the coach sets (a micro-deload, a route's deload), change a pushed
  set the same way: moved up, at or past the load asked it takes the range asked and stands in for
  nothing, and still under it, it takes the reps the push gives at its new weight (`repush`; reps
  set by hand stay); moved down, it keeps its reps and is easier. Every lift a change of weights or
  of place keeps is fitted again there (`refitEntry`): one with any set done or skipped, or with
  reps set by hand, in place, from what its sets stood in for (`refitStarted`, with the plan's own
  `capTarget`), so the sets done keep their kind and number; any other (the lift in front, a pinned
  one) from a fresh target with the day's fatigue. More weights give the load back and fewer push it
  again. A change of place fits the lifts it keeps before the session is fitted to time; a change of
  weights counts the session's time again. A pushed set stays as it is where the fit at its weight
  stands in for the same load and range, reps a rule moved included; a change that leaves the lift's
  own fit where it was (`planned`, from its rack or heaviest-weight note) leaves a set where
  autoregulation put it, while the weights still make it; a lift the change did not touch keeps its
  lines. Where the sets say what they stand in for, a note that no longer fits is rewritten or goes
  with its line: no "Held at the heaviest weight here (20 lb)" where 50 lb is made, or where a pair
  of 40s makes it a gap; where they do not (a hold), the note stays; for reps set by hand it names
  the weight the set shows, and a step rule's note goes where the weights now make the load it held
  back from. Ramps still to come move only with a working weight that moved, and only those after
  the last working set done lead into it: the rest of the ramp the plan makes for it, each heavier
  than the ramp before it and lighter than the working weight, and gone where there is no room
  (`rampWeights` gives any number of ramps a weight: past three, evenly from 40% to 80%). The plan's
  own ramps carry numbers under its working sets'; a ramp put in since (put back after a long break,
  or on a lift picked up again) carries a later one and climbs on its own, whatever was lifted
  before the break: one put back is three fifths of the working weight. A ramp added by hand or put
  back reads the range its set stands in for, never a push's extra reps. An entered max leaves a
  lift with any set done or skipped, a ramp included, or a weight set for today, as it is, and says
  which; one entered once a lift has begun (after its first set that day, of any kind) counts from
  the next session (`liftBegan`), and one that set the day's target is not counted again; the
  one-time "Know your max?" offer shows only while a max can still set the first target. Every
  rebuild keeps a deload week (`prescriptionToday`, `fitToday`: the "weights changed" and "max"
  refreshes too), and a drop set still to come comes off a lift pushed to its effort wherever a
  rebuild would keep one (weights changed, before or during the lift, a max, a swap, a stand-in, a
  swap back).
- **A step the weights cannot make.** The step rule (hold the load, two more reps, "the reps go up
  first") applies only where the weights make exactly the last load. Where they make less (after
  30 lb, dumbbells to 25 and then 40), the load comes down to what they make and the set follows
  the rules above, so a muscle-building set still runs to its effort. The lift keeps the weight
  its target moved from (`progression.from`, optional in the stored plan), so every refit, after
  a change of weights or of place and back, applies the step rule where the plan did rather than
  pushing the set.
- **Warm-ups at bodyweight (the owner's item 22, docs/research/bodyweight-warm-ups.md).** A lift
  with no load (`hasNoLoad`) gets at most one warm-up set (`rampSetsFor`), of a few easy reps:
  `easyWarmupReps(working)` is a third to a half of the bottom of the working range (2-3 before
  6-12, 1 before 3-6), never more than the working floor. `buildSets(prescription, count, exercise)`
  uses it for the plan and every rebuild; "add-warmup" uses it and refuses a second warm-up
  ("Chin-Up already has its warm-up set.") unless the first was skipped; a rep-range edit moves
  unfinished warm-ups with it, and a change of weights or place keeps them under reps set by hand.
  After twenty minutes away, the lift in front warms up again with a few easy reps and no weight.
  The logger's hints read "A few easy reps" and "Stop well short", when a logged one is corrected
  too, and the exercise sheet hides "+ Ramp set" while the lift has its warm-up.
- **Coming back after a break at bodyweight (the owner's item 24).** After `RETURN_AFTER_DAYS`
  (21) or more, a lift with no load and no weight logged has no estimated max to take 10% off, so
  the first session back starts at the bottom of its range, `[low, min(high, low + 2)]`, with one
  more rep in reserve (two after `LONG_BREAK_DAYS`, 42): "25 days since the last session: start at
  the bottom of the range, 6-8 reps, with a rep more in reserve." The line names only the reserve
  it adds (none once the reserve is 4) and calls a range it does not narrow what it is ("start
  at 4-6 reps"). That session is read as today's range afterwards (`bottomOfToday`: same floor,
  lower top, its top judged against today's), so 8 reps is not "the top of the range".
- **Misses from before a break.** A break is 21 days or more with no session of the lift at any
  rep range (`breakBetween`); a lift rotating its ranges weekly meets each range three weeks
  apart without one. Misses from before a break stop counting, in the fewer-reps run and in
  `consecutiveUnder` for every lift, so a loaded lift's deload no longer counts a miss from before
  the break. The history notes compare only the sessions since the last break, and leave out a
  session a place pushed, which says nothing about the load or the rest.
- **Wording.** The "No weights logged yet" note is not shown under a lift with no load; the
  "Allow drop sets" switch reads "At most one a workout, on an isolation move that suits it.
  Lean-down and Foundation plan none."; the tempo wording is in docs/tempo-guidance.md.

## Lifts done at bodyweight (Maintenance 21)

- **Short of the floor.** A lift done at bodyweight has no weight to take off, so two or more
  sessions in a row under the bottom of its range keep the target (`maintain`) with the line
  "Short of 6 reps twice in a row: try fewer reps over more sets." and a `short` note
  (`{ sessions, floor }`, optional in the stored plan, read as none when unreadable). Nothing is
  lowered, so the coach's lowered-load card never appears for it, and that card now needs a load
  whatever an older copy of the plan says. The run is counted against today's floor: a session
  that missed a higher floor of its own (after "Aim one rep higher", or one raised mid-session)
  but reached today's does not count. One short session reads "the same target again"; a last
  session that reached today's floor falls to the ordinary bodyweight lines ("keep building
  reps"), never to a deload. When the last session was at a
  different range from today's, there is no `short` note and the line reads "Last time was a
  different rep range: log what you do today and the target follows." High fatigue reads "the
  same target".
- **The coach's one tap.** On a day the lift is in the workout and untouched, the progression
  card "Chin-Up: short of 6 reps twice in a row" offers `N+1 sets of (floor-3)-(floor-1) today`:
  a `rep-range` recalibration with `workingDelta: 1`, which sets the remaining sets' reps, adds
  one working set at that range and re-estimates the session (a plain rep-range edit now
  re-estimates it too). Unfinished ramps of a lift with no load follow the new range as a few
  easy reps (Maintenance 23, below), so a warm-up never asks for more reps than the working sets.
  Its Why adds "or swap in Lat Pulldown for a few weeks" only when
  the first listed substitution with a load fits the place and is not already in today's
  workout. It is made only when the floor that was missed is today's floor. Holds and lifts with
  a floor under 3 are never offered it.
- **Nothing assumes a weight.** The first target reads "First time logged: log what you do and
  the next target follows from it."; the summary's next target reads "Chin-Up: bodyweight ×
  6-12 (hold)"; the history notes never say "add 5 lb" or "micro-deload" at bodyweight.
- **A 0 is the bodyweight.** On a lift with no load reference (`startRatio` null, `hasNoLoad`),
  a logged 0 is stored and read as no weight (`loggedLoad`), so it never reads as a load to
  change. `hasNoLoad` is the one test for "no weight" everywhere: the first-target line, the
  summary's next target and the "Bodyweight" line under the weight dial. It covers Bench Dip and
  Step-Up, whose only listed equipment is a bench.
- **A finished workout.** Once the workout is over, the coach makes no offer that would change it:
  no fewer-reps, extra-set or heaviest-weight offer, no route step (a tap there used to record a
  step as applied that never was), no load step for undershooting, no safety swap and no
  check-in. A strategy note about the week keeps its "Lead the next session with …" focus, which
  still applies, unless that focus is already set.
- **Family estimates.** A family estimate passes only between lifts measured the same way: a
  bench press gives a push-up no weight ("New variation: log what you do …"), and a pulldown
  after chin-ups starts from its own first-target rules rather than from the chin-ups' added
  weight. Two lifts done at bodyweight still share their added weight.

## Numbers that look like slips (`src/engine/progression/slips.ts`, Maintenance 26)

The owner's item 40 (`docs/research/slip-checks.md`). A typed number far past anything real is
asked about once, never refused: the set logger (`SetLogger`'s `question`, from `slipFor` on the
workout screen), the max sheet, and bodyweight (held back from Settings' autosave until kept).

- `weightSlip`, in order: a weight past what almost anyone loads (1000 lb or 450 kg on a bar or
  stack, 2000 lb or 900 kg on a sled, 250 lb or 115 kg per dumbbell or added to the body); a bar
  lift lighter than its empty bar
  (`barWeightFor`), unless the lift's own logged sets, before or today, include that weight or
  lighter (`loggedAsLight`: a lighter bar of the lifter's own is asked about once); then, unless a
  set today as heavy and of as many reps covers it (`covered`), a logged weight the place cannot
  make, unless the lift was logged that heavy there; added weight as much as the lifter weighs (an
  upper-body lift only, with a bodyweight inside 30-300 kg). The ceiling and the bodyweight check skip a weight the lift has lifted
  before (`loggedAsHeavy`). Then the lift's own best: a max more than one and a half times what its
  sets (`bestLoggedMax`, today's working sets included; sets and the number typed read alike, every
  rep up to thirty) or the max saved for it say; with none, more than two and a half times its
  family's estimate (from family lifts that carry a load), three and a half times what the other
  lifts suggest (`estimateFromOtherLifts` as a ceiling) or three and a half times the starting
  estimate from the body (with a bodyweight inside 30-300 kg), whichever allows most, and never
  under three and a half times the set's own target (`target`) read alike, which alone makes no
  limit; no estimate questions the empty bar. A hold is read by its load; weight added to the body
  with the body, when its bodyweight is in the range. A lower weight or max is never questioned but
  for the empty bar.
- `repsSlip`: a working set's reps past three times the top of the range and fifteen over it (not a
  hold), unless the lift has logged as many before, today or in its history.
- `bodyweightSlip`: outside 30-300 kg, or a quarter away from the bodyweight confirmed, either way;
  the confirmed one converted to the units shown (`UnitsEditor`), and not when it is itself out of
  the range.
- On the workout screen (`slipFor`) every set of the lift logged today counts; the one being
  corrected is passed apart (`editing`): it spares a correction within one and a half times its own
  reading, and the absolute checks at its own weight, and never makes a question. The question's "Change it" stands where the button pressed stood and takes the
  focus; in the set logger "Keep" answers only once its question has shown for 450 ms
  (`COOLDOWN_MS`). The max sheet refuses a recent set of more than thirty reps.

## Round I learners and offers (Maintenance 27)

Each is documented with its evidence in `docs/research/`; this lists where each lives.

- **Reserve checks** (`src/engine/progression/reserveCheck.ts`, item 43,
  `docs/research/reserve-check.md`). Opt-in (`profile.reserveCheck`), only under a style that takes
  sets to failure. A check is the last working set of one machine or cable isolation lift with
  reps plus reserve at most 13; weekly while learning (fewer than five readings), then every 28
  days; none on a deload day, a low or sore check-in, a hard start, or the first session back after
  21 days. A reading is `(total - stop) - judged`; the estimate is drawn toward the population's
  0.95 rep and acts from four readings that agree (scatter at most 2), as a whole-rep correction
  capped at 2, on machine and cable isolation sets whose reps plus reserve fall in its band, while
  the checks are on; a check set reads the reserve it measured. The store's `readHistory` is the log
  with that read in, each changed set keeping what was logged beside it (`loggedRir`, for "Why this
  target"); the day's plan, every rebuild and the finished workout's next targets read it. The week
  plan (`planWeek`) reads the log as logged: it names templates and muscles, never targets. One
  check a session: one logged stays the day's check.
- **Each lift's own curve** (`src/engine/progression/personalCurve.ts`, item 41,
  `docs/research/personal-curves.md`). Learned from item 43's sets to failure only, two at
  least six reps apart and fourteen days of each other, drawn toward Epley's constant 30. It acts
  when sure (one spread at most 2.5) or clearly different (two spreads past 30, or below what a
  20% last-set loss could make of 30): a threshold a 2,000-lifter simulation of the app's own code
  set. It sets a return after a break and a new rep range's first target, within the reps it
  spans in reps to failure: the rule's load, moved by the lift's own shape between the last set's
  reps to failure and the target's (`curveLoad`), so the rule's own margin is the same for every
  lifter.
- **A lift to push** (`src/engine/planning/pushLift.ts`, `pushPace.ts`, item 44,
  `docs/research/push-lift.md`). The generator's part is in `docs/workout-engine.md`. The pace:
  each session's first working set since the push began (up to 12 reps, reserve at most 3) read as
  `weight × (1 + (reps + reserve) / 30)`; a least-squares line through the logarithms, each rep range
  at its own level, the reading furthest off set aside when over three spreads from the line fitted
  without it; shown after six weeks and ten
  readings once its 95% band is narrower than the pace or twelve weeks have passed; projected only
  within twelve weeks. The coach offers to end the push after the first working set fell three reps
  or more short in each of the last two sessions since the push began, or when the pace's band tops
  out at zero after six weeks, each with its own Not now, and a review each twelve weeks
  (`pushSignals`); while it runs, no offer adds work to a lift for its muscles
  (`addsToPushedMuscles`).
- **Pain patterns** (`src/engine/recovery/painPattern.ts`, item 45,
  `docs/research/pain-patterns.md`). Each in-session pain report keeps its exercise
  (`painReports`) through every later change that day. Over 42 days, since the exercise's last
  break of three weeks or more: two or more reports on it seven calendar days or more apart, in at
  least half its sessions, the latest included, and an alternative with two clean sessions (a report
  on it before a set counts) and no more stress on the joint. A check-in's joints never count for an
  exercise. One safety card (`painPatternSignal`) offers the four-week swap; its Not now holds until
  a new report (`untilNew`) and leaves its place; its "not a diagnosis" and help lines always show
  (`footnote`).
- **The real week** (`src/engine/planning/scheduleFit.ts`, item 46, `docs/research/real-week.md`).
  Four complete weeks with training, all on one side of the schedule or with a day trained in three
  of them off it, bring one card (`scheduleSignals`) to move it (`moveSchedule`); the split follows
  on the tap where the number of days changes it (`splitFor`).
- **What the app has learned** (`src/engine/learned/`, item 47). One Settings section, each value
  with what it is read from and a reset (`learned-resets` in meta): the habit (`overrideBias`
  `since`), the curves (`liftCurve` `resetAt`), the reserve estimate (`reserveCheckStatus`
  `resetAt`), pain patterns (`painPatterns` `since`), and declined offers (cleared). The pace of
  workouts (agreed item 4) is shown as not learned yet.
- **Variety for accessories** (`src/engine/strategy/variety.ts`, item 49,
  `docs/research/accessory-variety.md`). A stalled accessory's variation step, and an exhausted
  route, offer one named alternative as a four-week swap, fitting today's limits; an accessory flat
  for eight weeks after twelve in the plan, since its last break, gets one offer (`varietySignals`),
  none while its stall route is open, one put away leaving its place to the next. Never a main lift,
  never within four weeks of a change, never on a lift with a pain pattern.
