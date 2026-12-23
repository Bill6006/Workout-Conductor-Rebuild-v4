# The sets of a lift that comes in part way (2026-12-22)

Built on the owner's word of 2026-12-22, outside the rounds, as its own chunk. YELLOW: waiting for
the owner's phone review, like every round since 2026-10-11.

## The ask

A known limit of the planning limits' report, older than that round, was put to the owner so: if you
swap out a lift partway for a sore joint, its replacement can come with one or two sets too many. The
owner: "Yes approved, fix the sore-joint swap".

## The fault

The app adds up to two sets to a lift for a muscle the week is short of (the week's sets, Maintenance
34). When a lift is stopped part done, another comes in for it with the sets it had left, and the
week's sets are among them.

- **Straight after "Hurts, protect it" the count was right:** one of five sets done, four on the lift
  that came in.
- **At the next change that plans the rest of the day again it was not.** A lift that came in and is
  not begun is built again then. The step that hands out the week's sets took it for a new lift: the
  muscle was still short, there was room, and it was given one or two on top of the four.
- **What brings such a change on:** another length, a check-in, another place, supersets on or off, a
  setting changed. So the extra set often came a little after the swap, or with it where the joint was
  told in the check-in itself.

**It is wider than the sore joint,** because one line of code gave the sets. The same happened to what
comes in after "Not comfortable" and after a move to another place, and to lifts the week had given
nothing: theirs took one or two of the week's sets on top of the lift's own. Mending the line mends
them all, and the sore joint alone could only be mended by writing the fault back in for the others. A
swap you pick yourself never had it: the lift you choose is locked, and is not built again.

There is no training question here, so no research. The plan decides how many sets a muscle gets, and a
lift changed part way is no reason for more.

## The build

- **What comes in never has more sets than the lift before it had left** (`leftBySlot`, step 6 of
  `generateWorkout`). The week's sets go to it only up to that count: at another length, where the day
  was trimmed, they may still fill it back to it.
- **The least any lift stopped in the place had left** is the count, where a second is stopped too.
- **A set taken back after the stop (Undo)** is left again. The app forgot it at the next plan, and the
  place came out a set short; the count of a stop now takes it back in (`closeAtLogged`).
- **A set moved for the Physique Goal** goes home when the lift that took it stops, and what comes in
  may be given it again, as before. The stop now says how many went (`stopped.moved`), so the most it
  may have is what the lift had left with them.
- **The day's other lifts:** where what came in had taken a set too many, that set may now go to
  another lift of the day for a muscle the week is short of, under the same rules and in the same room.

**Mended with it, as the same count was wrong there:**

- **"This week is short of the chest: 2 sets more for it"** added the marks of the lift stopped to those
  of the lift that came in, and could say three or four where the day held two. The two are read as one
  now (`weeksSetsOver`, `weeksSetsAt`), and a set moved for the Physique Goal counts there only where it
  was given again. Where nothing came in, it goes by the marks, the most any lift stopped there has.
- **A saved copy** leaves the stopped lift out and marks the week's sets on the one that came in, by
  the same count (`withWeeksSetsOf`). It could be one or two off.

**Stored:** one new optional field, `stopped.moved`, dropped alone when it cannot be read. No stored
enum extended. An older copy of the app reads every record and passes the field by. A workout begun
before the update keeps the sets it has until something plans the rest of its day again.

## Measured

Synthetic lifters only (24 schedules and goals), the live version and this one side by side from the
same state: every lift of the day with sets to come, stopped after one set, after two and with one left.

| After                                                | Cases | Too many, before | Too many, now |
| ---------------------------------------------------- | ----- | ---------------- | ------------- |
| A sore joint, then a change that plans the day again | 5,340 | 670              | 0             |
| A sore joint, then 45 minutes                        | 1,245 | 18               | 0             |
| A sore joint told in the check-in                    | 535   | 19               | 0             |
| "Not comfortable", then a change                     | 1,335 | 153              | 0             |
| A move home                                          | 746   | 90               | 0             |

- **In the app's own store,** with every save between, another 48 schedules and goals: 936 times a lift
  with the week's sets was stopped and the day then changed, 454 of them with too many before, none now.
- **Fewer than were left** came out in 137 of the table's cases, the same 137 on both: a shorter session,
  and a moved set with no lift to give it again.
- **The rest of the day:** 14,643 changes where the live version gave none too many plan the same day on
  both, set for set. In the 777 where it did, the other lifts are the same in 618, and in 159 another
  lift the week is short of has a set more instead. No day runs past the length by more than the plan
  allows (one minute).
- **"This week is short of ..."** says as many as the day holds in all 10,644 plans read; 343 said one or
  two too many before. A second count of 4,567 agrees, and in 9,548 plans with nothing in for a lift
  stopped it is word for word as it was.
- **Saved copies:** 9,244 read. The marks are right on 9,234, and one too many on 10 (Known limits);
  before, 615 had the wrong marks and 498 a set or two too many.
- **A set of the stopped lift taken back (Undo),** one or more still done, then a change that plans the
  day again, 1,562 times:

  |        | The count kept | A set short | Too many | Nothing came in |
  | ------ | -------------- | ----------- | -------- | --------------- |
  | Before | 238            | 1,024       | 172      | 128             |
  | Now    | 1,422          | 30          | 0        | 110             |

  Of the 30, 26 are a moved set that went to another lift, and 4 a full day with no minutes left. Nothing
  comes in where no other lift fits or the time is short. With every set taken back the lift is planned
  as one not begun, the same on both.

## Tests

- `src/engine/recalibration/standInSets.test.ts` (new, 31): what comes in after a sore joint (told on the
  lift, in the check-in, or both), "Not comfortable" and a move home, then through another plan, another
  length and back, a set taken back, and a second lift stopped in the same place; the other lifts as they
  were; a moved set, given again and in storage; sets added by hand; the plan's line, said once; a saved
  copy's marks; a stop with no count, and a workout begun before the update. 26 of the 31 fail on the
  version before; the other five hold what was right already.
- `src/engine/recalibration/weeksSets.test.ts`: two tests of a lift that came in with the week's sets
  twice, restated on a session saved before this fix, since the app makes none now.
- `src/core/state/standInSets.store.test.ts` (new, 3): the same in the app, through every change, a set
  taken back, a reload and a saved copy.
- `e2e/standInSets.spec.ts` (new, at three sizes): a sore joint, another length and back, in a real
  browser. It fails on the build that was live before: four sets left, five on the lift that came in.

## Review

One independent reviewer, who had not seen the work, on its own copy and with its own programs: about
22,000 random runs of changes on the engine, 394 through the app's whole store beside the live
version's, its own count of the plan's line and of the copies, and a real browser on all seven weekdays.
The rule itself held: in 3,245 places where a lift had come in and was not begun, the live version had
given more than were left in 61, and this one in none. It found four faults:

1. **A set of the stopped lift taken back (Undo),** then any change that plans the day again: the place
   came out a set short, 4 of 5. The live version forgot the set too, but on a lift with the week's sets
   its own fault often hid that. **Fixed:** the set is left again.
2. **Every lift of a place stopped, and nothing in:** "This week is short of ..." added up the marks of
   each, 6 where the day held 5. **Fixed.**
3. **Sets added by hand to a lift that came in and was stopped too:** the line and the copy then took
   them for the week's, or lost the week's. **Fixed:** the place is read from the lift that was given the
   most of the week's sets.
4. **Sets added by hand, and a third lift in the same place:** it gets the least any of the lifts before
   it had left, so one or two of those added are not handed on. As before for most lifts: left, and under
   Known limits.

**The fixes re-checked,** in 4,710 runs with nothing taken back (no plan differs from the version
reviewed) and 7,510 with sets taken back, deleted and done again. The four held, and it found one more:

5. **A set added by hand after a moved set had gone home** read as the week's in the line and the copy.
   **Fixed:** a moved set counts only where it was given again.

**The last fix re-checked,** over 1,068 runs of changes, two more sweeps of the line and the copies (5,235
lines, 8,934 copies) and the reviewer's own count of the week's sets in a place through 5,055 more: two
and three lifts stopped there, pairs, sets added by hand, records spoiled one field at a time. Nothing
new, which ended the review.

It also found step 1O of the phone review wrong on some weekdays (put right, and walked on all seven),
and the faults under Known limits that are the same on the version before.

## Reverts

`tools/reverts/mutate-stand-in-sets.py`: 41 entries, each the revert of one rule alone: the most what
comes in may have, a set taken back, a moved set gone home and its count in storage, the count of the
week's sets in a place, a saved copy's marks and the plan's line. All 41 ran on the final code, and every
one was caught.

Of the older tables, every entry on the lines this changed, or whose tests it changed, ran again, 125 in
all, and every one was caught: the planning limits 58, the Physique Goal 43, Maintenance 34 21, 26 2 and
33 1. The eleven on the lines the review's fixes touched ran once more after them. Re-anchored to this
code, each then caught: the planning limits' H16g, H16h, H16i and O5, the Physique Goal's C1 and C3, and
Maintenance 33's Z9. Every runner finds every anchor it found on main (Maintenance 24 and 25 miss the 63
and 106 they miss on main).

## Verification

- **Local**, `npm run verify` step by step on the final code: lint, types, unit tests (4,388 passed + 5
  skipped by design, 686 files), the day rules in two more zones (177 and 177), the build, the privacy
  scan, verify-build, and the browser suite: 461 passed at the three widths + 14 skipped by design.
  Three screen tests (an equipment preset, and Life Mirror's check-in twice) ran out of time in the full
  unit run, with undo-checks running beside it, and passed on their own. They wait for something on
  screen that this change does not touch: timed, the check-in's takes a tenth to half a second on this
  version and on the one before alike.
- **CI:** run 51261344968 on `d27ef7c`: success, unit 4,388 passed + 5 skipped by design, the day rules
  177 and 177, the browser suite 461 passed + 14 skipped by design, none on a second try.
- **Deploy Pages** run 51265788662: the live marker reads `d27ef7c`. Live suite from the owner's
  machine: 455 passed + 19 skipped by design, the ten installed-app tests run after the rest. One test, a
  long walk of some twenty screenshots, ran past its 30 seconds with the computer busy, and passed 3 of 3
  given 90: it takes 28 here on the same build and 25 in CI, about a third of it waiting for notices
  to fade. The phone step below was walked again on the live build in a fresh browser at 412 px, on five
  days from Wednesday to Sunday: as written.

## Known limits

**With this change:**

- **A third lift in one place** gets the least any lift stopped there had left. One or two sets added by
  hand to the second are then not handed on. In 72 cases made for it this one is short in 34, and the
  version before was in 30 of them (right in 2, over in 2).
- **A set of the stopped lift taken back** is left again for a lift that came in and is not begun, and
  that the app chose. Once that lift is begun, or where you picked it, the set goes to no one, as before.
- **A finished lift, a move to another place, then its last set taken back:** a lift with that one set
  comes in. Before, the set was lost.
- **A workout begun before the update** keeps an extra set until the day is planned again.

**The same before it:**

- **Fewer sets than were left:** a shorter session trims what comes in like any lift, and a set moved for
  the Physique Goal may not find its way back. A lift picked up again, as after home and back, can have
  one fewer too.
- **After a set is taken back, what came in is planned afresh at the next change:** another lift can come
  in its place, and with little time left, or none that fits, none does (186 of 512 cases made for it).
- **A saved copy can mark one set too many as the week's** where a set moved for the Physique Goal was
  given again to what came in (10 of 9,244, the same before). The sets themselves are right.
- **A moved set given again** can leave the day with one set more than before the stop, because the lift
  it came from has its own back too.
- **"This week is short of ..."** counts all the marks of a lift stopped with nothing in for it, and those
  of a lift swapped back in with fewer sets; and after a lift is skipped or swapped by choice, or
  "Lighter", it is not said again until the day is next planned.
- **A set taken back, then a sore joint told on the lift that came in,** leaves two lifts in at once, one
  of them with a single set.

## Review on the phone

One step, now: 1O in `docs/reports/consolidated-phone-review.md`, in an Incognito tab, so your own
workout is not touched.

The step was walked in a fresh browser at 412 px, on this build and on the one before it, on all seven
weekdays: as written there, and one set more before. Early in the week the row can hold fewer sets,
because today's plan keeps the week's need it read before a setting was changed, as it always has.
