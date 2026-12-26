# What the app learns of its lifter (2026-12-26)

Status: YELLOW until the owner's phone review. The research, the rules, every measured number and what is
uncertain are in `docs/research/adaptive-learning.md`. This page is the round's report.

## The ask

"Improve the app's adaptive intelligence across the following five areas": attendance, the response to
training, recovery, how well exercises serve, and the changes made by hand. Audit first; use current
research; no duplicate, no unreliable assumption, no needless complexity, no more typing; tell performance
from proven muscle growth; fit the conductor as it is, every physique option with it.

## What was there, what changed

| Area            | Already there, and kept                                                                                                                                        | Improved                                                                                                                                                                           | Added                                                                                                                                                                                               |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Attendance   | The card that offers another schedule after four weeks above or below it; catch-ups and second workouts from the sets really done; each weekday's usual length | Every session to come used to count as certain. The week's need now counts each at how often it is made, and so do the Physique Goal's numbers                                     | A day trained most weeks without being ticked takes the place of the ticked one no longer trained, and the weeks are planned on it. Another such day gets a session while the week has one open     |
| 2. Response     | Each lift's own rep curve and reserve, its load steps, its trend and stall; the coach's route for a stalled lift                                               | "Too hard" and "too easy" were asked for and read by no plan; they now do what the app says. A step on a stalled lift stays until two sessions have had it, and Undo takes it back | A stalled lift whose muscles are well short of their weekly sets begins with a set more, where research says a set does most                                                                        |
| 3. Recovery     | Each muscle's window from effort, dose, region, length and new lifts                                                                                           | Each muscle's own learned half day was no nearer the truth than none; now one number for the lifter, from every lift together, is                                                  | Nothing                                                                                                                                                                                             |
| 4. Exercises    | Favourites, what suits the place, the equipment and the joints; the offer of a change after twelve flat weeks; aches over weeks                                | A lift going up keeps its place in the rotation for twelve weeks, and comes back after a break or a change of place                                                                | A lift left out three times of four over two weeks, or twice for comfort, gives way to another for eight weeks                                                                                      |
| 5. Your changes | Swaps kept for good by a tap, lifts never wanted, favourites, weights lifted other than planned, the pace                                                      | The page of what the app has learned lists each of these, says what it does, and forgets it on a tap                                                                               | Sets, reps and rests changed in three of a lift's last four sessions, over two weeks, become its own. The same swap three times running is made for the lifter for twelve weeks, said at the finish |

**One day's change is one day's.** A change made on a day that is easier, harder, shorter, sore, low, a
deload's, a catch-up or a saved workout says nothing of what the lifter wants. One session without the
change ends a setting.

**Nothing learned costs another muscle its week.** A set the lifter keeps adding, or a coach's, goes in after
what the week owes every muscle and after the Physique Goal's: into the minutes left, or in the place of a set
whose muscles all have their week without it, or up to five minutes over a usual day, never over a short one.

**Performance, not growth.** The app says that a lift goes up, stalls or feels too hard. It never says that a
lift works best for someone, or that a muscle grew: one log cannot show either.

## Measured

Simulated lifters, never anyone's log; the same lifter with the same luck in the app before and now.

| What                                                                              | Before | Now    |
| --------------------------------------------------------------------------------- | ------ | ------ |
| A lift changed the same way every time: changes still made by hand, weeks 5 to 14 |        |        |
| - one set fewer                                                                   | 17.1   | 0.2    |
| - the same lift skipped                                                           | 15.2   | 0.4    |
| - other reps                                                                      | 13.1   | 0.1    |
| - a longer rest                                                                   | 9.6    | 2.8    |
| - the same swap                                                                   | 9.4    | 0.0    |
| - more sets                                                                       | 8.2    | 3.2    |
| - changes with no pattern (must not move)                                         | 12.2   | 12.2   |
| One day always moved, 4 sessions of 60 minutes: sets short of the week            | 24.2   | 17.5   |
| ... 3 sessions of 60 minutes                                                      | 45.7   | 37.5   |
| How far off the chance of a session to come was                                   | 0.324  | 0.150  |
| How far off a muscle's recovery was after 40 weeks                                | 17.7 h | 14.5 h |
| 300 lifters with nothing to learn but sessions missed: sets short of the week     | 49.4   | 49.4   |

So: much less to change by hand, better weeks for a lifter whose days have moved, and a plan that stays what it
was for one who trains as planned.

## Tried, and not built

- **A best volume of one's own.** For one lift trained once a week over twelve weeks, the noise in how fast it
  rises is about 0.4% a week, and four sets more or fewer a week are worth about 0.03%.
- **A window of each muscle's own:** no nearer the truth than the estimate alone.
- **Offering to untick a day always missed:** three days ticked met 73.8% of the targets, four ticked with three
  trained 75.5 to 77.3%.
- **Moving every load on "too easy" alone:** more sets fell under the rep floor.

## Review

Three reviewers read the build and tested it with lifters of their own: 33 findings, 16 on the changes made by
hand, 12 on the coach's steps, ratings and recovery, and 5 on attendance. The largest:

- Sets a lifter kept adding were in the plan before the week's need, so other muscles could go short. They now
  come last, and take no muscle's week.
- A lift skipped because the day ended there was read as unwanted, and one swapped by the app itself as the
  lifter's own choice. Neither says anything now.
- A coach's step could be judged by sessions that never had it, and waited for ever where no day had room.
- Weeks planned on the ticked days counted a session that never came, and some had no leg work at all. None has
  now.

A fourth reader read the fixes and found seven more, a fifth read those and found seven smaller ones. All
fourteen were real and are fixed:

- The sets a physique adds in the week were read as the lifter's wish for fewer when they took one off.
- A day that stands in for a ticked one was counted beside it, in a week that trained both; and a catch-up used
  up that day's session.
- What asks for the next session (a set more for the lift to push, a physique's extra sets, a deload's start)
  looked to a ticked day the lifter no longer trains.
- A lift swapped, begun or not, passed on sets that were asked for on it alone.
- A coach's set more was lost on a short day, and then waited for ever for a lifter whose every day is one.
- Undo of a coach's step did not give back the steps its tap had passed over.
- The line for a set moved outlived the set; the rest line said more than the timer does; the page of what the
  app has learned listed a range the plan was not using, and a hold's seconds as reps.
- A coach's card taken for one day was learned as the lifter's habit.

The browser tests found one more: the bench press never had room for a coach's set, as the other lifts of a push
day fill the triceps by themselves. It is held by its chest alone now.

A sixth reader found six more in those fixes, and a seventh four small ones in the fixes to them:

- A coach's card told the lifter to drop a lift they had just given the set it asked for, and the lift they were
  pushing.
- A lift swapped with one set left could bring nothing in and still say it was swapped.
- A day under way was read as a short one, by the minutes left.
- "Why this workout" and a saved copy counted a set asked for on a lift as one of the week's.

The last pass found one rare miscount, of a set for a second muscle. Its fix is the line that reader proposed, with a
test of its own.

## Tests

On the code that is live, `73f8406`:

- Unit tests: 5,405 passed and 5 skipped by design, in 731 files; the day rules again in two more time zones,
  264 in each; the screens' 908 again in the Knurl look.
- Browser tests: 535 passed and 36 skipped by design, on the build server. On the live app: 530 passed and 41
  skipped by design.
- The undo table (`tools/reverts/table_adaptive_learning.txt`): 357 entries, each a change taken out again on its
  own, and each caught by a test. Of the older tables, the 128 entries beside the changed lines are caught too.
- The simulations above were run again on this code, with the same totals.

One older browser test failed about once in twenty runs, with nothing wrong in the app: it opened Settings in the
moment a sheet was closing, faster than any hand. It now waits for the sheet, and passed 75 times of 75.

## Limits

- Two sessions a week teach the recovery almost nothing, and thirty-minute days have little room for what is asked.
- More sets are in the plan only where the day has room. A lift whose main muscle is at eleven sets a day, or that
  has five sets, gets none; after six sessions with no room for a coach's set, the coach goes on to the next step.
- A lifter who misses ticked days at random gains little; in 120 pairs a few muscles lost up to a set a week in 11,
  and 26 were better.
- A session after a long journey east or west can read as the next day's for a while.
- A lift that leaves the workout for another place and comes back the same day has its plan's own sets again,
  without one asked for on it that day.
- Not learned: an order moved by hand, a lift added by hand, warm-ups, easier and harder days, the last sets left
  undone, and different habits at two places.
- An older copy of the app reads every record, and plans without what this one learned.
- The simulated lifters recover, tire and gain as the research says. A real one may not, and no simulation shows a
  muscle growing.

## Review on the phone

`docs/reports/consolidated-phone-review.md`: 1Q in an Incognito tab, 2J on the owner's own app, 3I as it comes up.
