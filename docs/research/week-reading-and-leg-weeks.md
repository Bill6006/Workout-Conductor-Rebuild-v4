# Reading the week, and a week's leg sets

_Research for the planning-limits round, 2026-12-22. EB = evidence-based, PJ = product judgement._

The owner approved fixing six planning problems found while the Physique Goal was tested. Two of them
are training rules and are settled here:

- the last seven days were counted to the hour, so the minute a lifter trained could change which
  session came next;
- five or six Strength days could put up to 30 leg sets in one week.

The other four are faults in how the week's extra sets are held back, with no training question in
them (`docs/recalibration-engine.md`).

## 1. How a week is read

### What was wrong

The plan reads each muscle's sets in "the last seven days" to choose the day's session, and it counted
them back in hours from now. A lifter who trains on the same weekdays always has one session exactly
seven days back. Trained ten minutes later than last week, it was out of the week; ten minutes
earlier, it was in. So the muscles of that one session read as behind or as done by the minute, at the
very moment the plan is made. The same edge sat under three more readings:

| Reading                                            | Edge              | What it changed           |
| -------------------------------------------------- | ----------------- | ------------------------- |
| Each muscle's sets this week                       | 7 × 24 h          | the session, the coverage |
| The sessions of the last two weeks                 | 14 × 24 h         | the rotation, a deload    |
| A muscle "trained in the last two days"            | 2 × 24 h          | the session               |
| A muscle fresh after four days, a lift three weeks | 4 × 24, 21 × 24 h | the session, the lift     |

Progress and the coach's coverage words also read "last week" as the seven days that ended a week ago,
with this week's sets counted in it again: a lifter with 19 hamstring sets last week and 9.5 this week
was told 28.5.

### What the evidence says

1. **Weekly sets are counted by the training week, not by the hour** (EB for the unit). The trials and
   meta-analyses the app's targets rest on count each muscle's sets a week with every weekly session
   in it once (Schoenfeld et al. 2017, 27433992; Pelland et al. 2026, 41343037; Currier et al. 2026,
   41843416). None finds a difference between a session 167 and one 169 hours ago.
2. **How the week's sets are spread hardly matters at equal sets** (Schoenfeld et al. 2019, 30558493;
   Pelland et al. 2026 for size; frequency helps strength a little). So no training reason asks for an
   edge that falls on a session.
3. **Recovery is read in hours, and stays so.** How long a muscle stays below its best is a matter of
   hours (`docs/research/recovery-time-course.md`), so the recovery windows, the 48-hour rule of a
   catch-up and the days a plan says a muscle has had to recover are left as elapsed time.

### The rule, as built (PJ, on the evidence above)

- **Each weekday counts once.** The last seven days are the days on this device's calendar before
  today, and today takes the place of the oldest of them once a set is trained in it. Before Tuesday's
  workout the week still has last Tuesday's, after it this Tuesday's. A workout counts on the day it
  was begun, as every count of training days does. One under way past midnight is planned again by the
  day it was begun, the lift to push, the split's order and the lifts offered in a swap with it (the
  reviews: read by the new day, a shorter length picked at ten past twelve brought in lifts trained the
  evening before, on 38 of 168 changes, and lost the split's order). Over 10,560 changes and 616 swap
  lists, read at ten to twelve and at ten past, none differs. The coach reads the week by the same day:
  by the new one its card changed at midnight on 7 of 20 workouts, as the week let its oldest day go.
  For one left under way for days it reads today's, the week its card calls this week.
- **A workout left under way is of today once another was trained on a day after it,** on another device
  (`workoutDay`): by the day it was begun, picked up again it added a lift to push the day after that
  lift was trained (11 of 100 workouts). So is one begun with the clock ahead. Another device's workout
  of the same evening moves nothing: it is in the day already.
- **The last fourteen days** are read the same way, so a lifter on three days a week always has six
  sessions in them (the number a deload asks for).
- **"Last week"** is the seven days before those, with no day in both.
- **How long ago a muscle or a lift was trained is a number of calendar days** wherever the plan ranks
  or chooses by it: "the last two days" are yesterday and today, a muscle ranks as fresh from the
  fourth day on, and a lift stays familiar for twenty-one days. Each is the same at any hour of the
  day.

**The other reading of the week measured:** today and the six days before it, whether or not today is
trained. It is steadier to say, but a lifter opening the app on a leg day would read last week's leg
day as gone and the legs as behind, and it changed plans that were sound: a Strength lifter on four
days got a full-body day on Monday and the lower day on Tuesday every week, the legs trained again a
day later, and on five days more weeks passed 20 leg sets, not fewer.

**Fresh from the fourth day or from the fifth.** The live app gave both answers. A real workout ends
about an hour after it begins, so on the day itself "four days ago" was 3.96 days and not yet fresh;
the Plan screen's own forecast, whose workouts take no time, read the same day as 4.0 and fresh. The
rule as written says "four days or more". Both were measured on 48 lifters: Balanced, new to training
and not, at the gym and at home, three to six days a week for eight weeks, always at five in the
afternoon. The muscles too soon a week, and the sets a week short of the targets:

|                      | Live app   | From the fifth day | From the fourth day |
| -------------------- | ---------- | ------------------ | ------------------- |
| In training, the gym | 3.60, 19.1 | 2.65, 18.2         | 2.56, 17.9          |
| In training, at home | 3.90, 25.5 | 3.74, 25.0         | 3.64, 25.0          |
| New to it, the gym   | 1.04, 26.1 | 1.01, 26.1         | 1.04, 26.0          |
| New to it, at home   | 1.53, 31.6 | 1.50, 31.6         | 1.44, 31.5          |

(Both columns on the right have the leg week below in them.) From the fourth day is no worse on either
count by more than a rounding, and it is what the Physique Goal's weeks were built on: from the fifth,
the V-taper lost its upper day (`docs/research/physique-goal.md`).

### Measured

Every workout here lasts as long as it was planned to. (The first measurements of this round, and those
of the Physique Goal, were of workouts that ended as they began, which no lifter's do.) Each lifter's
nine weeks planned at one same minute every day and again at times around five in the afternoon, up to
an hour and a half either way; eight schedules of two to six days, 45, 60 and 75 minutes, Build muscle
and Strength, three sets of times:

- **Before,** 22% of the sessions differed from the same lifter's at one minute (1,141 of 5,184).
- **Now** 5% do (267 of 5,184). What is left is recovery, which is read in hours on purpose: the
  split's order spares a muscle that is not ready (`docs/research/split-order.md`). With the order off,
  20 of 5,184 differ.
- **The Plan screen shows what comes more often.** Of the sessions it showed ahead over four weeks,
  nine lifters at the gym and the same nine at home, 24 of 744 came as another at the gym (35 before)
  and 22 of 744 at home (84 before). Plan and the coach read the days ahead from today's workout with
  the sets the week's need gave it, as Today shows it. Read without them, as before, a lifter on the
  default four days was shown an upper Monday that never came (the second review).

**What a lifter on the default four days sees** (Build muscle, Balanced, times that vary): push, pull
and lower in turn, with a second push, lower or pull day. Before, an upper day came in about one week of
seven, when the minutes fell so (7 of 48). The lats, side delts and chest get up to half a set a week
less than that mix gave, the legs half a set more.

## 2. A week's leg sets

### What was wrong

At five and six days a week a Strength split has two sessions that train the legs, the lower day and
the full-body day, and a lower day gives the quads and glutes ten sets each. The plan chooses a day's
session by which muscles are behind, and nothing said how much was too much, so three of those
sessions, or four, fell inside seven days.

### What the evidence says

1. **More weekly sets grow a muscle more, with less from each added set** (EB). In the largest
   meta-regression the gains flatten as sets rise, and strength flattens much sooner than size
   (Pelland et al. 2026, 41343037).
2. **For the quads no more growth is shown past 20 sets a week.** A meta-analysis of trained lifters
   compared 12-20 with more than 20 sets: quads no difference (p = 0.19), biceps none (p = 0.59),
   triceps better past 20 (p = 0.01). It recommends 12-20 as the standard (Baz-Valle et al. 2022,
   35291645).
3. **Trials past 20 leg sets disagree:**
   - 12, 18 and 24 lower-body sets: squat strength rose 18, 26 and 10 kg, best at 18, with no clear
     difference in size (Aube et al. 2022, 32058362);
   - 30 and 60 per cent more than a lifter's own leg sets did no better than keeping them (Barsuhn et
     al. 2025, 39665246);
   - 32 sets grew the thigh and raised the squat more than 16, in groups of nine (Brigatto et al.
     2022, 31868813);
   - adding four to six sets a fortnight from 22 raised the squat more, with no clear difference in
     size (Enes et al. 2024, 37796222).
4. **Strength needs less.** Two to three sets, twice a week or more, is the recommendation for
   strength (Currier et al. 2026, 41843416), so a Strength week is the last that needs 30.

**Uncertain:** the trials are small, count sets in different ways, and none tested what this plan did
(three lower days in seven). They do not show that 30 leg sets harm a trained lifter. They show no
reason for a plan to give them by itself.

### The rule, as built (the direction EB, the number PJ)

- **The split's sessions bring at most twenty sets in any seven days** to the quads, to the hamstrings
  and to the glutes: today and the six calendar days before it, a secondary muscle's set at half as the
  week counts it. Twenty is the top of the range reviewed as standard, the cap the lift to push already
  keeps, and exactly two lower days at their fullest, so two a week always stay possible.
- **It counts sessions, each at the sets the split gives it.** A lower day is ten sets of the quads
  however many were added to it, by hand or by the app, and one cut short is what was done of it. Built
  first as a count of every set done, one set added to a lower day kept the next lower day out for a
  week (the review). So a set of the week's need on top is welcome, and a plan's own total can read 21.
- **At the choice of the day's session:** one that would take a leg muscle past twenty waits, and the
  split gives another, with no leg sets, in its place.
- **Only where the split has more than one such session to give:** the splits of four days and more of a
  lifter in training. Of full body, upper and lower, which three days a week and a new lifter have, the
  upper day alone has no leg sets: held to twenty there, new lifters had one session two days running 26
  and 21 times in 432, at the gym and at home (1 and 4 before), and more muscles too soon (1.42 a week
  against 1.04, and 2.65 against 1.53).
- **In the split's order** (`docs/research/split-order.md`): no order of the week's sessions is taken
  that goes further past it than the rotation's own.
- **For every goal, and the same with a Physique Goal.** Build muscle on five days came to 30 too, on 28
  of the 945 training days of its 21 schedules.
- **Not the upper body.** Nearly every session works those muscles a few sets at a time, so no choice
  of session would keep a most there, and for the triceps more than 20 is found better.
- **The lifter's own choices stand.** Sets added by hand and a catch-up cost no session: neither the
  choice of a session nor the split's order counts them. A saved lower day loaded in the place of an
  upper-body day is a leg session like any other, and a later one waits for it: of nine loaded on five
  Strength days at the gym, seven brought one leg session fewer in the five after.

### Measured

The same lifters and times as above, Balanced. "Short" adds up what every muscle lacks of its weekly
target, "too soon" counts the muscles a week trained hard well inside their recovery window; both over
the last six weeks of nine.

|                              | Training days ending seven days past 21 leg sets | Most leg sets in seven days | Too soon, a week | Sets short, a week |
| ---------------------------- | ------------------------------------------------ | --------------------------- | ---------------- | ------------------ |
| Build muscle, all schedules  | 0.8%, now 0.2%                                   | 30, now 27                  | 1.78, now 1.75   | 27.8, now 27.3     |
| Strength, all schedules      | 19%, now 0.5%                                    | 35, now 27                  | 3.82, now 2.89   | 34.8, now 34.3     |
| Strength, four days          | 4%, now none                                     | 27, now 21                  | 4.33, now 4.14   | 26.9, now 27.2     |
| Strength, five days          | 17%, now none                                    | 32, now 21                  | 5.37, now 3.61   | 17.9, now 16.8     |
| Strength, Monday to Saturday | 65%, now none                                    | 35, now 20                  | 7.76, now 4.35   | 11.3, now 8.8      |

What is left past 21 is on three days a week, where the rule has no say: now and then two lower days and
a full-body day fall inside seven days, 26 or 27 sets of the glutes. A new lifter's split comes to 31
at the gym and to 34 at home, as before.

**Every schedule of two to six days** (119 of them, 60 minutes, eight weeks, at times that vary): none
of four to six days passes 21. Muscles too soon in the eight weeks, added over the schedules, before and
now:

|              | Two days | Three days | Four days | Five days | Six days |
| ------------ | -------- | ---------- | --------- | --------- | -------- |
| Build muscle | 132, 150 | 419, 419   | 392, 407  | 401, 431  | 236, 246 |
| Strength     | 147, 147 | 436, 436   | 937, 887  | 969, 804  | 528, 351 |

- **Build muscle has a little more too soon,** 5% over all its schedules: half of it from the week read
  by its days, half from the third lower day that no longer comes on five and six days. Its sets short
  of the targets are the same to within half a set a week.
- **Strength has 13% less,** and on four, five and six days fewer sets short: 25.2 a week against 26.9,
  16.2 against 17.4 and 8.7 against 11.2.
- **Not on every schedule.** Over three sets of times, 6 of the 35 four-day Strength schedules and 6 of
  the 21 five-day ones have over half a muscle a week more too soon than before, the most on Monday,
  Thursday, Saturday and Sunday (2.3 a week against 0.3) and on Monday, Wednesday, Friday, Saturday and
  Sunday (7.4 against 5.1): with the leg sessions held to two, days bunched at a weekend have only
  sessions of the upper body left to give. Each of the twelve is less short of its targets than before.
  On 8 and 15 others, and on all 7 of six days, it is over half a muscle fewer.

### At home, and at 30 minutes

**At home the glutes reach twenty first.** A lower day at home gives about 7 sets of the quads, 5.5 of
the hamstrings and 11 of the glutes, where a gym's gives 10, 9.5 and 10. The rule holds a third leg
session back all the same, so on five Strength days the quads and hamstrings get less than they did and
stay under their targets. Sets a week over six weeks, before and now, with the target last:

| Strength at home                               | Quads            | Hamstrings      | Glutes           | Too soon, a week | All muscles short |
| ---------------------------------------------- | ---------------- | --------------- | ---------------- | ---------------- | ----------------- |
| Monday to Friday, 45 min                       | 14.3, 11.0 of 13 | 9.5, 6.8 of 10  | 21.1, 16.0 of 13 | 3.9, 5.1         | 27.8, 26.8        |
| Monday to Friday, 60 min, Bigger lower body    | 14.3, 11.5 of 16 | 9.7, 9.4 of 13  | 23.2, 20.3 of 16 | 6.5, 7.8         | 24.6, 23.3        |
| Mon, Tue, Thu, Fri, Sat, 60, Bigger lower body | 15.6, 11.0 of 16 | 10.4, 7.4 of 13 | 25.1, 17.8 of 16 | 5.9, 6.3         | 24.0, 26.1        |

**Judgement:** it stays. The evidence above on more than twenty sets is about the quads; for the glutes
at 25 sets a week it says nothing, for or against, and a rule that let the session in for the quads would
bring those weeks back. A lifter who wants more for the quads at home can add sets by hand, which costs
no session.

**At 30 minutes a session that would have fitted is held back now and then.** The session to come
counts at the split's own sets whatever the day's length, and a lower day of half an hour really gives
5, 6.5 and 7. Of the sessions held back on five and six Strength days, 18 of 21 at the gym and 4 of 20
at home would have ended the seven days at twenty or fewer; at 45 and 60 minutes, none of 112. Monday to
Friday the quads get 8.3 sets a week (9.6 before, 13 the target) and the glutes 11.7 (13.2), all muscles
together are 42.8 sets short (44.1), and 1.4 muscles are too soon (2.1). On six days the legs have what
they had, with 3.7 too soon (2.5). Left so: what a session gives at a length is known only once it is
planned, and half an hour on five or six Strength days is a schedule of its own.

### Other ways to fill the day

**Three other ways to fill the day of a session that waits were measured and set aside:** giving the
session with the fewest muscles trained since yesterday, giving the one with the smallest share of them,
and letting the rotation hold back the last session alone, not the last two. They had 932, 932 and 928
muscles too soon on the five-day Strength schedules, against 804 as built. The split's order finds the
better week from the plain choice.

### An order can change a later session

The split's rotation reads a week trained in the split's order on the rotation's own days, so that an
order does not change which sessions come after it (Maintenance 38). The legs' sets are read on the days
they were really trained: read on the rotation's days, weeks of 30 stayed. So where a session waits,
mostly on four to six Strength days, an order can change which session comes later.

- Over eight weeks a muscle has two sessions fewer than in the plain rotation on 5 of the 35 four-day
  Strength schedules. On five days 15 of 21 have a muscle with two or more fewer, ten at most, and on
  six days 4 of 7, twelve at most: the lats and the upper back most often. Before, it was 2, 12 and 1,
  five fewer at most.
- What the order buys for it is recovery: 804 muscles too soon against the plain rotation's 1,403 on
  five days, 351 against 571 on six and 887 against 1,198 on four. The weeks are a little shorter of
  their targets than the plain rotation's: 16.2 sets against 14.7 on five days, 8.7 against 8.2 on six
  and 25.2 against 25.1 on four.
- On two and three days every muscle keeps its sessions to within one, and for Build muscle on all the
  schedules but one.

**Two ways round it were measured while the rule was being built, and set aside:** refusing every order
after which the next session is not the rotation's, and reading the legs on the rotation's days with
each order checked over two weeks. Both left more muscles too soon and more sets short, and the second
one week of 27 leg sets.
