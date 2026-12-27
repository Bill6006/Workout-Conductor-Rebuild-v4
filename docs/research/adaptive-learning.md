# What the app learns from one lifter's own log

The owner's request (2026-12-25): learn from the lifter's own training in five areas (attendance, the
response to training, recovery, exercises, changes made by hand), with current research, no
duplicate of what is there, no unreliable assumption, no more typing, and "Distinguish performance
improvements from proven muscle growth."

Every number the rules use is in `src/engine/rules/ruleTable.ts`, marked as research or judgement.
The studies were read on PubMed on 2026-12-25; "simulated" below means lifters made up for the test,
trained by the app's own plans, never anyone's log.

## Bottom line

| Area        | What one log can say                                                          | What it cannot                                                     |
| ----------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Attendance  | How often a week's sessions are really made, after two or three weeks         | Why a session was missed; that a missed one cost anything          |
| Response    | Whether a load was right last time; whether a lift is stuck and short of sets | A personal best volume; that a stronger lift means a bigger muscle |
| Recovery    | One number for the lifter, after about four months                            | A window of each muscle's own; when a muscle has repaired          |
| Exercises   | That a lift was going up, or keeps being left out                             | That one exercise grows a muscle more for this lifter than another |
| Own changes | That the same change was made again and again                                 | Why; that it is the better choice                                  |

## Attendance

**Evidence.** With a week's sets equal, how they are spread has little or no effect on size
(Schoenfeld 2019, 30558493; Pelland 2026, 41343037), so the week's total is what a missed session
takes away. No trial has tested making up a missed one, for or against. No study says how many weeks
show a pattern. Plans for what to do when a day falls away help people keep active (Peng 2022,
35742582, activity in general, not lifting).

**What was wrong.** Every plan of the week counted each ticked day still to come as trained. A lifter
who seldom makes the last one had its muscles short of their week, and no day before it knew.

**What is built** (`src/engine/planning/attendance.ts`)

- The last eight whole weeks with training, the newer ones counting more, say how often a first, a
  second, a third session still came after this weekday. A session made a day late counts; a last day
  always missed does not. The schedule itself counts as one more week with every session made, so one
  missed moves little, and two whole weeks are needed before it is read as anything but kept. The
  lifter's first week says nothing, nor does the one they come back in after a week off: both begin
  wherever they begin.
- The week's need reads each session still to come at that chance. What a doubtful day would have
  brought is asked for today, within the rules that already bound a day (a lift's sets, the length of
  the session, a muscle still resting).
- The Physique Goal's numbers are read at the sessions a week the lifter usually makes, and say so. Since
  2026-12-26 they are read on the days and at the lengths they are usually trained too (`physique-clarity.md`).
- A day not ticked that the lifter trains in three of the latest four weeks, while a ticked day is
  missed in as many, takes that day's place: the weeks are planned on the days really trained, as many
  as are ticked. The Plan tab says so ("Planned on Wed in place of Tue, as you train most weeks."), the
  ticks stay as they were, and training the ticked day again for two weeks takes it back.
- A day of the lifter's own beside every ticked one gets a full session of the plan when the week has
  one left, not a catch-up.
- A day that stands in for another counts in the week only while it has a session open: those trained,
  today's and the ticked ones to come have theirs first. In a week that trains the ticked day after all,
  both had counted, and each day before the last was asked for too little. Of two such days the first to
  come has the one left. A catch-up or a second workout is no session of the week, so the day that stands
  in still has its own.
- Whatever asks when the next session is reads the days really trained too: a set more for the lift to
  push, what a physique's extra sets must leave rested, and the day a suggested deload starts.
- Nothing is owed: no missed set is carried into the next week.

**Measured.** Ten simulated patterns of attendance: the chance of a session was read with an error of
0.150, against 0.324 for the schedule taken as kept. 216 simulated lifters: the week's shortfall over
all muscles went from 32.2 sets to 32.0, better for 59 and worse for 5, and the same to the set for
all 36 who train as they ticked. So it is a small gain, for lifters who miss days.

One day always moved to a day not ticked, weeks 6 to 14, the same lifter in the app before, in the app
now, and with the days really trained ticked:

| Sessions, minutes | Lifters | Sets short a week: before | Now  | Ticked so | Nearer / further |
| ----------------- | ------- | ------------------------- | ---- | --------- | ---------------- |
| 2 of 60           | 15      | 84.0                      | 71.1 | 71.5      | 15 / 0           |
| 3 of 60           | 45      | 45.7                      | 37.5 | 37.7      | 30 / 3           |
| 4 of 60           | 28      | 24.2                      | 17.5 | 18.2      | 22 / 3           |
| 5 of 60           | 21      | 12.9                      | 11.8 | 11.7      | 11 / 5           |
| 6 of 60           | 6       | 4.9                       | 3.1  | 3.3       | 4 / 0            |
| 3 of 45           | 15      | 55.8                      | 53.1 | 52.9      | 9 / 1            |
| 4 of 90           | 5       | 24.7                      | 15.5 | 19.1      | 4 / 1            |

Planned on the ticked days, a week had counted a session on a day it never came: 18 weeks of 1,215 had no
leg work, and none has now. On two sessions a week more of them come with a muscle still resting (3 to 45
of 270, as many as with those days ticked: they are closer together); over all the others as many do as
before (836, and 832 now, of 4,077).

**Tested and not built.** Offering to untick a day that is always missed: three days ticked and
trained met 73.8% of the targets, four ticked with three trained 75.5 to 77.3%. Unticking would not
help.

## Rating

**Evidence.** Loads set by how the last sessions went build as much strength as loads fixed ahead, or
a little more (Hickmott 2022, 35038063: +2.07 kg, -0.32 to 4.46; Huang 2025, 40791980, a network
meta-analysis that ranks such methods first). No trial moved a lift's load on a rating of the whole
session.

**What was wrong.** The app asked how each session felt, and said "expect a small load step" or
"loads hold", and no plan read the answer.

**What is built** (`progression.ts`)

- Too hard: a weight that would go up is lifted once more first. One session, so a lift always rated
  so still moves.
- Too easy: a lift whose own sets had a rep or more to spare over the reserve asked goes up without a
  second session, and an accessory whose sets had the reps to reach the top of its range counts as
  there. The rating alone never moves a lift that its sets do not bear out.
- The summary's words now say what the plan does.

**Measured.** 150 simulated lifters over 24 weeks, whose rating followed how the sets went: the mean
distance from the reserve asked went from 1.93 reps to 1.92, sets too light from 43.9% to 43.1%, sets
too heavy from 12.3% to 12.7%. Moving every lift on "too easy" alone was tried first and took
advanced lifters under their rep floor in 7.3% of sets against 5.8%. So the gain is small, and the
main thing repaired is that the app now does what it said.

## Stalled lifts

**Evidence.** More weekly sets build more strength and more size, with less and less for each set
added, for strength above all (41343037; Schoenfeld 2017, 27433992). So a set more does most where
there are fewest.

**What is built** (`src/engine/strategy/plateau.ts`)

- A route opened for a lift whose prime movers had four fifths of their weekly sets or fewer, in the
  middle one of the last four weeks, begins with a set more, then a new rep range, a variation and a
  short deload. Any other keeps the order it had. A route already open is left as it was.
- A step taken stays in the lift's plans until two sessions have had it, and those judge it. Before, it
  was in the one workout it was tapped in, and the next session, without it, judged it too. Six sessions
  with no room for it, or three weeks away from the lift, end it.
- A set more goes where the lifter's own go (below), with the same limits. It is not offered on a day
  that is easier, sore, low, or a deload's, nor where a day shorter than that weekday usually is has no
  room for it: it waits for a usual one, through six of the lift's sessions at most (a judgement). A lift
  whose days never have room for it, one at the five sets a plan gives at most, or one whose muscles hold
  back for a lift being pushed goes on to the next step. Where the last step is none here, the coach
  offers another lift for the pattern, as after every step was tried; never for the lift being pushed.
- Undo takes back the step with the change, and gives back any step the tap had passed over.

**What one log cannot say.** A lift's estimated max swings by 4 to 5% from day to day (32681399). For
one lift trained once a week over twelve weeks, that leaves an uncertainty of about 0.4% a week in how
fast it rises, and four sets a week more or fewer are worth about 0.03% a week of strength (from
41343037). A personal best volume cannot be told from noise like that, so the app does not claim one.
Raising each lifter's own volume by a fifth beat a fixed 22 sets in one study of 16 people (Scarpelli
2022, 32108724); raising it by 30 or 60% did not beat keeping it in another, with 29 who finished
(Barsuhn 2025, 39665246).

## Recovery

In `recovery-time-course.md`, "Learning R". Each muscle's own window, moved half a day after five
sessions of each kind, was no nearer the truth than the estimate alone, on 600 simulated lifters. It
is now one number for the lifter, from every lift read together, once eight lifts on three days or more
were done early.

## Which lifts the plan picks

**Evidence.** No study shows that one exercise grows a muscle better for one person than another.
Some planned variation may help and frequent change at random may hinder (Kassiano 2022, 35438660,
eight studies of young men). Progress on a lift is in good part practice of that lift (Kassiano 2026, 41379528: training the squat
raised it 47%, training the leg extension raised it 21%), and it does not show that its muscles grew more
(Loenneke 2019, 30902152, an argument; Buckner 2021, 33724646).

**What is built** (`generate.ts`, `strategy/variety.ts`)

- A lift that was going up when it was last done keeps its place in the rotation for twelve weeks;
  any other keeps it for three. After a break or a change of place, the plan comes back to it. Going
  up means six sessions or more over four weeks or more, on a line that rises by more than two of its
  standard errors.
- A lift the lifter keeps leaving out gives way, for eight weeks, to another up to about a grade less
  suited (`Your own changes`).
- Nothing lowers a lift for not going up: a stall has its route, twelve flat weeks have the offer of a
  change, and an ache has its own pattern. Those were there.

The app never says a lift "works best" for anyone or that a muscle grew.

## Your own changes

**Evidence.** Lifters who chose their exercises gained slightly more lean mass in one study of 17
(+2.5% against +1.4%; 29016481). Heavy and light loads build a similar amount of muscle,
and heavy ones more strength (Schoenfeld 2017, 28834797), so a lift that is not a main strength lift can
have the range its lifter likes. Rests of three minutes built more strength and thigh size
than one minute (Schoenfeld 2016, 26605807). The order of the lifts matters to which gets stronger, not
to size (Nunes 2021, 32077380). No study says how many times a change has to be made to be a habit of
the lifter's: three of four over a fortnight is a judgement, and each is shown and undone in one step.

**Told apart: today's and lasting.** A change made once or twice is that day's. It becomes the lift's
own setting when three of its last four sessions, the newest among them, ask for it, the first of them
two weeks or more before. One session without it ends it.

**A day that says nothing.** Easier or harder, shorter than usual, a deload week, a low check-in, ill or
in pain, short of time, a saved workout or a catch-up: a change made on one of those is that day's, for
or against.

| What you change                                                    | What the plan then does                                                               | What ends it                                |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------- | ------------------------------------------- |
| Fewer sets of a lift                                               | Starts it at your number, two sets fewer at most; the week's need goes on other lifts | Changing them back once                     |
| More sets of a lift                                                | Adds them after what the week owes every muscle: two at most, five in all             | Changing them back once                     |
| Reps of a lift that is not a main strength lift                    | Plans it in your range                                                                | Changing them once                          |
| Rest between a lift's sets                                         | Starts the timer at yours, up to five minutes, never under the role's least           | Setting it back once                        |
| The same swap, three times running over two weeks                  | Makes it for you for twelve weeks                                                     | Swapping back once, or Stop on the Plan tab |
| A lift skipped or swapped away three times of four, over two weeks | Another comes first where one fits, for eight weeks                                   | Training it                                 |
| A lift left out for comfort twice of four                          | The same, at once                                                                     | Training it                                 |

**A set asked for costs no other muscle its week.** It goes into the minutes the day has left; else in the
place of a set whose every muscle has its week without it; else over the day's length, five minutes at most
(a judgement), and never on a short day or against a time to end by. The Physique Goal chooses its lifts and
places first. Simulated on whole weeks, two sets more of one lift: the sets short of the week's targets,
17.7 without, were 17.7, 17.7, 17.0, 17.0 and 15.8 for five lifts, in 57.7 to 60.0 minutes a session. By hand
they had gone over the day by whatever they took, and nothing was planned around them.

One session gives a muscle 11 sets of the week's need at most (`carryMuscleSets`). A set asked for on one
lift is held to that by the muscle the lift leads with alone (a judgement): on a push day the presses and
the pushdown bring the triceps past it by themselves, and the bench press took no set more on any such day.

The last lift of a workout skipped says the day was long enough, and nothing of the lift. A set taken off
that the week's need or a physique's place had added asks only for no more than the plan's own number. A
coach's card taken for the day, a set or other reps, is the coach's idea: it is no habit of the lifter's
however often they take it. A lift swapped, begun or not, hands on its own sets and the week's, and none
asked for on it alone, but for the last one; a count set by hand that day passes on as set.

**Not learned.** An order moved by hand, a lift added by hand, warm-ups, easier and harder days, sets left
undone at the end, and different habits at two places. Each says too little, or something else.

**It is a preference, not a finding.** The page of what the app has learned says so.

## Checked together

**300 simulated lifters, 14 weeks each,** the same lifter with the same days and the same luck in the
app before and after: five physiques, two to six days, 30 to 60 minutes, four pairs of goals, three
levels. A quarter trained every session, a quarter missed one in five, a quarter seldom made the
week's last one, and a quarter took a week off. Everything on at once.

| Over all of them                               | Before | After |
| ---------------------------------------------- | ------ | ----- |
| Sets short of the week's targets, all muscles  | 49.4   | 49.4  |
| Sets a week for a physique's own muscles       | 8.8    | 8.8   |
| Minutes a session                              | 44.9   | 44.9  |
| Sessions with a muscle really still resting    | 15.1%  | 15.0% |
| Sets under the rep floor                       | 6.5%   | 6.9%  |
| Sets too light, over a rep and a half to spare | 56.0%  | 54.6% |

156 were planned the same to the set, 21 came nearer their targets by over half a set in all and 20
further off. Both loads' lines are advanced lifters, by the rating (above): under the floor 7.2% to
8.3%, too light 52.3% to 48.0%. So with nothing to learn from but sessions made and missed, the plan
stays what it was: these lifters gain little, and lose nothing.

**108 lifters with a habit,** through the whole app, 14 weeks each: twelve of each kind, three to five
days, 45 and 60 minutes. The changes they still made by hand in the last ten weeks:

| Every time they do it                 | Before | After |
| ------------------------------------- | ------ | ----- |
| One set fewer of a lift               | 17.1   | 0.2   |
| Skip the same lift                    | 15.2   | 0.4   |
| Other reps for a lift                 | 13.1   | 0.1   |
| A longer rest after a lift            | 9.6    | 2.8   |
| Swap the same lift for the same other | 9.4    | 0.0   |
| More sets of a lift                   | 8.2    | 3.2   |
| Sore on the same lift                 | 0.4    | 0.1   |
| Any change to any lift, now and then  | 12.2   | 12.2  |

The last line is the one that must not move: changes with no pattern taught nothing, in all twelve.
More sets are still tapped on the days with no room for them, and cost nobody a week: 19.2 sets short of
the targets before and 19.3 now, in 51.7 minutes both times. Of the twelve who changed nothing, one who
trained three days a week had fewer sets for the lats, 12.8 a week and not 14.5: their recovery was read anew,
and the order of the week's sessions with it. Over the 300 above such changes even out.
The muscle of the lift always skipped got its work back from another lift: side delts went from
1.5 to 9.2 sets a week to 4.5 to 12.1, and all twelve lifters came nearer their targets.

## Uncertainty

- The simulated lifters recover, tire and gain as the research says a lifter does. A real one may not, and
  no simulation shows a muscle growing.
- Every threshold marked judgement in the rule table is one: no study sets it.
- A lifter training twice a week teaches the recovery almost nothing.
- Nothing here is a finding about the owner, or anyone. It is a way of planning from what was logged.

## Sources

Read on PubMed on 2026-12-25; none was marked as retracted.

| PMID               | What it is                                                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------------ |
| 41343037           | Pelland 2026, Sports Med: 67 studies, 2,058 people; sets and sessions a week against strength and size |
| 27433992           | Schoenfeld 2017: weekly sets and size, a meta-analysis                                                 |
| 30558493           | Schoenfeld 2019: sessions a week and size, a meta-analysis                                             |
| 35742582           | Peng 2022: planning and physical activity, a meta-analysis                                             |
| 35038063           | Hickmott 2022, Sports Med Open: loads and sets set by the day, 15 studies                              |
| 40791980           | Huang 2025, J Exerc Sci Fit: ways of setting loads by the day, a network meta-analysis                 |
| 32108724           | Scarpelli 2022, J Strength Cond Res: 16 people, each leg its own volume, 8 weeks                       |
| 39665246           | Barsuhn 2025, J Appl Physiol: 55 people, 29 finished, 8 weeks                                          |
| 32681399           | Grgic 2020: how repeatable a tested max is                                                             |
| 17194226           | Jones 2006: recovery repeated within a person, 10 people                                               |
| 35438660           | Kassiano 2022, J Strength Cond Res: varying exercises, 8 studies                                       |
| 41379528           | Kassiano 2026: squat against leg extension, 63 untrained women                                         |
| 30902152, 33724646 | Loenneke 2019, an argument, and Buckner 2021: whether size drives strength                             |
| 29016481           | Rauch 2020: exercises chosen or fixed, 17 men                                                          |
| 28834797           | Schoenfeld 2017, J Strength Cond Res: heavy and light loads, 21 studies                                |
| 26605807           | Schoenfeld 2016, J Strength Cond Res: rests of one and three minutes, 21 men, 8 weeks                  |
| 32077380           | Nunes 2021, Eur J Sport Sci: the order of exercises, 11 studies                                        |
