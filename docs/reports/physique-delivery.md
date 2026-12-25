# What a Physique Goal delivers (2026-12-24)

Status: YELLOW until the owner's phone review. The research, the rules and every measured number are in
`docs/research/physique-delivery.md`. This page is the round's report.

## The ask

The owner asked whether the Physique Goal is actually smart. The answer was: not enough. Its card promised
three sets a week more for the side delts and the lats, and the plan gave about one. They approved two
changes:

1. the plan really delivers more, for every physique, by moving volume that is genuinely spare;
2. the card shows what the lifter's own plan gives, beside the targets.

Their limits: direct and indirect work both count; the primary and secondary goals, the legs, recovery,
safety and the length of a session stay as they are; no arbitrary redistribution. And, the same evening:
"Protect balanced development across ALL muscle groups, not just legs. Physique emphasis should never result
in neglecting other muscles."

## The build

**The goals' plan comes first.** Each day is planned as the goals alone would have it. That plan decides the
session, the week's order and the lift in each slot. The physique spends only what is spare inside it.

- **What is spare** (`physiqueSpare.ts`): a muscle gives a set only where today owes it nothing, it keeps its
  own weekly target over the last seven days, and over the last three weeks on average. A muscle the goals
  name keeps the higher target they set it. The legs, the lower back, the core and the coach focus give
  nothing.
- **Three ways to spend it:** a slot takes a lift that gives the physique's muscles more; a set moves
  (`physiqueMove.ts`); an isolation lift gives its place (`physiquePlace.ts`). The finished day is built and
  read again before a place is given, and again whenever the day changes.
- **The next sessions** are chosen from the days as the goals would have had them (`physiqueShift.ts`), so a
  physique no longer changes which session comes. That is where legs and other muscles used to pay.
- **The card** (`PhysiqueSettings.tsx`, `usePlannedSets.ts`): for each muscle, the sets without the physique,
  in the lifter's own plan, and the target. It plans the next three weeks a day at a time while the row is
  open, so the page never locks, and says in words why a plan is short.
- **Stored:** two optional fields, `places` on the plan and `physiqueShift` on the plan and the workout
  (`docs/data-model.md`). An older copy keeps them and plans without them.

## Measured

682 simulated lifters, each beside the same lifter without a physique:

|                                                         | Before     | Now      |
| ------------------------------------------------------- | ---------- | -------- |
| Sets a week more, for each named muscle short of target | +0.60      | +1.17    |
| Lifters with a muscle down and under its own target     | 271 of 682 | 4 of 682 |
| Lifters whose legs gave up sets                         | 84 of 682  | 0 of 682 |

The four are one kind of lifter: three days of 45 minutes, sessions missed at random, the triceps at 9.1 to
9.2 sets of 10. Plans without a physique are the same as before, in all 118 runs, and every lifter keeps the
order of sessions their goals give.

**A stricter or a looser floor?** Asked whether every weekly target as a strict minimum is too restrictive:
holding only the average instead gave 0.03 to 0.05 sets a week more, and cost a lifter who misses sessions up
to a set a week of arm work. What limits the plan is time, recovery and the other muscles' weeks. The strict
floor stays.

## Tests

- New: `physiqueSpare`, `physiquePlace`, `physiquePlaces.plan`, `physiqueShift`, `physiqueDelivery` (16 lifters'
  whole weeks), `physiqueChanges` (days changed before the start and under way, beside the goals' own plan of
  the same change), `weeksAhead`, `weeksAhead.inputs`, `usePlannedSets`, `workoutRecordBuilder.physiqueShift`.
- Rewritten for the new rules: the Physique Goal's own suites and `e2e/physiqueGoal.spec.ts`.

## Reverts

`tools/reverts/mutate-physique-delivery.py`: 364 entries, each rule undone on its own, every one caught by a
test on the final code. So are the 22 entries of the older tables on lines this work moved (Maintenance 26,
30, 31, 34 and 38, and the planning limits), and all 122 of the Physique Goal's own.

Twelve rules had no test that could catch them because another rule already did their work, or because they
changed no plan. They are gone from the code: a lift another place is on never gives (its muscle is still owed
a set), a second pass of the week's need for the physique (the step after it does that), the order of a
muscle's movements, the lift a place came in with read once more under way, a count of the need's sets beside
the goals' plan, what the day built bare keeps read by a rule of its own, a set gone home taken out of the
record twice, two readings that never differed, places refused on a day off the plan, which has none, a slot
left empty given back once the day was built, and a list of the lifts the plan had, kept for a day under way.
For the rest, every changed day of the tests' own lifters (16,450) was planned with and without each rule
still uncaught, and a day it changed became its test.

## Review

Three independent reviewers read the code with nothing but the rules to go by, and tried to make a physique
cost a muscle its week. Each could, in ways the tables above do not see: they read days as first planned.

**The first,** eight findings, all fixed:

- on half-hour sessions a lift picked for the forearms put another muscle's lift out;
- a place already given was kept when the day changed before its start, without asking again;
- under way, a lift not begun was replaced for no reason;
- a lift swapped back into the place it had given counted twice in the choice of the next session;
- a deload day still took the physique's lift picks, and the card did not say when a deload week was among
  the weeks it read;
- the card promised more than the plan does.

**The second** took days changed by the lifter, before the start and under way, beside the goals' own plan of
the same changed day. Cut to half an hour with a placed lift pinned, 15 of 23 days cost a muscle short of its
week up to three sets, the legs among them. A workout begun and then shortened or made easier did the same.
Every place is now asked again at every change, beside that plan, and goes back in part or whole. Like for
like, one of 861 workouts changed under way and four of 360 with a lift pinned still lose a single set to a
rounding of the time or a drop set that landed elsewhere; none of them a leg's or the core's. Also fixed:

- what the physique changed is read afresh at each change, so the days after read a changed day as the goals'
  plan of it, exactly (`physiqueChanges.test.ts`);
- a lift swapped part done is read as one with what came in for the rest;
- a catch-up and a second workout are made of what the goals ask. The physique had a say in which muscles they
  offered;
- the card says why a muscle can have fewer sets with the physique than without: the V-taper names the arms
  "a little", and past their target they give.

My own last passes over that work found three things more, all in days changed after they were planned:

- a lift that came in for the physique could be left with a single set when a workout under way was cut to 45
  minutes. It has two or goes;
- with one set of such a lift done, a day cut short kept the rest of it, and another muscle's lift went: 97 of
  5,755 changed days. It now keeps the sets done and gives its place back, and none of them does;
- pinned, such a lift could go from two sets to four on a harder day with nothing counting the two, and the
  lats had thirteen direct sets in one session. It is held to eleven, as every lift is.

**The third** ran about 2,850 random strings of changes, and the changes that leave the rest of a day alone:
a lift left out, or swapped. Three findings, all fixed:

- those two never asked the physique again. With the bench press left out, the raise kept the pushdown's place
  and the triceps ended at eight sets of ten, where the goals' own day had eleven: 29 of 1,069 lifts left out,
  and six of 1,341 swapped. Counted again over 19 kinds of lifter, none does: of 514 left out, 1,028 swapped
  for comfort or a sore joint, and 3,571 swapped by choice;
- a lift left out that had given a set was read as one the physique had put out, and the next sessions moved;
- a stored plan naming a lift this copy of the app does not know refused every change. It is now read as one
  with no such place.

Checking that fix over whole weeks found what it had broken itself, before it went anywhere: the changed day
was laid out in the split's order with new supersets, and a raise of the physique's left out came back as
another raise. A changed day now keeps its rows, its order and its supersets, and nothing comes in for a lift
the lifter leaves out.

**My own last checks** ran those fixes over the same days again, and 15,699 random strings of changes on the
final code. They found five smaller things, all fixed:

- at half an hour a lift picked for the forearms was itself left out for time, and the day had no curl at all.
  A pick now comes in only where its muscles have more of the day with it;
- a muscle that gives a lift keeps one of its own in the week, and that week was read as eight days. A lifter
  with one triceps lift a week gave it up every other week. It is seven days now, which costs the physique
  0.02 sets a week;
- a day under way lost a place for a shortfall the place had not caused;
- with a lift's place given, the day's drop set went to another lift, which then took none of the week's sets:
  the traps had two fewer;
- a set the lifter added by hand to a lift holding a moved set could be taken off again. A set added by hand
  now changes nothing else.

## Known limits

- Little or nothing to gain at two days a week or at 30 minutes: no muscle has a set to spare there, and the
  card says so.
- With Build muscle alone on four days of 60 minutes the V-taper gives a little less than before (side delts
  8.7 sets against 10.1, lats 12.6 against 14.0). Before, the quads and the glutes paid three sets a week for
  it. They now keep them.
- The card reads every planned day as trained. Missed days lower the week.
- A lift the physique brought in, once pinned or swapped for another, is the lifter's own: on a day cut short
  it stays, and another lift can lose sets for it, as with any pin.
- Two places on a day that runs late are asked for again one at a time, and both can go back to the goals' own
  lifts. No muscle goes short by it.
- The rest are on the research page.

## Verification

- **Local**, on the final code: lint, types, 5,165 unit tests with 5 skipped by design, the day rules in two
  more zones, the screens' 902 tests again in the Knurl look, the build, the privacy scan and verify-build,
  all passed. The browser suite was run twice in full on the owner's computer, and each run had one failure,
  on a different test: a page reload the browser cut off (`pwa.spec.ts`), and a five-second time-out
  (`storage.spec.ts`). Each test then passed every time on its own, 5 of 5 and 30 of 30, and the same commit
  passed whole on GitHub, twice. So the two are read as the load on that computer, not as a fault in the app.
- **Live:** `268ad2c`, deployed by Deploy Pages run 51853283445, which ran every check first: 5,165 unit tests
  passed and 5 skipped by design, the screens' 902 again in Knurl, the browser suite 535 passed and 36 skipped
  by design. The live marker reads `268ad2c`. The live suite, run from the owner's machine with 90 s for each
  test: 530 passed, 41 skipped by design, none failed.

## Review on the phone

The card's numbers depend on the day it is opened and on the lifter's own log, so the steps say what to look
for rather than one number.

In a Chrome Incognito tab at the live URL, **Use defaults and skip setup** (Build muscle with Bigger arms,
four sessions of 60 minutes):

1. **Settings**, **Physique goal**: pick **V-taper / athletic**. Under it, **Sets a week**, with **Without it**,
   **Your plan** and **Target**. The side delts have two or three sets more in **Your plan** than **Without
   it**; the lats and the upper chest the same or up to two more. The triceps have about four fewer than
   without it and the biceps the same or up to two fewer, both still 14 or more, their target.
2. **Today** and **Plan**: the first workout and the week's sessions are the ones **Balanced muscular** gives.
3. **Custom emphasis**: tap six muscles. A seventh does not go in, and the table follows the picks.
4. Back to **Balanced muscular**: "No muscle is asked for more: the week goes where your goals put it."

On the installed app, looking only:

5. **Settings**, **Physique goal**: the table for your own log and goals, and the lines under it where a row is
   short of its target.

As it comes up:

6. **Why this workout** on **Today** names a set moved, or a lift in place of another, and the muscle that
   could spare it. The lift named has that set, and **Progress** shows the muscle called covered at its target.
7. Shorten or ease such a day, or leave a lift out of it: the physique's sets go home first, and no other lift
   loses more than it would have without a physique. The rest of the day keeps its order.
