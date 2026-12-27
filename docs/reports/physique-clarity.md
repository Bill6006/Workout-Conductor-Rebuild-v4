# What a Physique Goal changes, said plainly (2026-12-26)

Status: YELLOW until the owner's phone review. The research, the rules and every measured number are in
`docs/research/physique-clarity.md`. This page is the round's report.

## The ask

The owner switched between Physique Goals and saw the same workout each time, with only the priority labels
moving. They asked whether that is intended, and whether the goal changes the week at all. The answer: a day can
rightly stay the same, since the goals' plan comes first and a physique spends only what is spare in it. But the
app never said so, its labels moved on days when nothing had, and the table under the setting was read at every
ticked day and at its full length. They asked for all three to be fixed, for every physique:

1. "Explain why today's workout remains unchanged when switching physique goals, and indicate where the selected
   goal is expected to influence upcoming training."
2. "Keep muscle priority labels accurate. Distinguish intended muscle priorities from actual workout
   adjustments."
3. "Correct weekly volume projections using the user's learned session durations and attendance patterns."

Their limit: "Preserve the existing planning intelligence, progression, recovery and safety rules."

## The build

**Three rows on Today and under the setting** (`PhysiqueDay.tsx`), in both looks:

- **Goal:** what it is for. "V-taper: side delts, lats and 3 more".
- **Today:** what it changed, "+2 sets for side delts, −3 for triceps.", or why it changed nothing, "No change:
  forearms and traps still need these sets this week." There are nineteen reasons, each the check that stopped the
  change when the day was planned (`physiqueStill.ts`). None is worked out afterwards for the screen.
- **Next:** the session it is likely to change next, and how: "Likely Thu, Pull + arms: +2 sets for lats, −2 for
  biceps." The app plans the coming week for it, one session after another (`sessionsAhead`). With none, it says
  why.

**Plan** has the same under each session it is likely to change. Under the week's targets it says which of them the
goal raises.

**The labels** are the ranking of the lifter's own goals. A muscle the physique gave sets today moves up, with the
count beside it, "Side delts +3". On a day it left alone, no label moves whichever goal is chosen.

**The table** under the setting is read on the days and at the lengths the lifter really trains, and says so: "as you
usually train: about 2 of 3 sessions a week, 45 min each". It shows half sets.

**What a save says.** "Physique goal saved. No change today: ...", with the reason. Or what changed: "Today's
workout: 1 set moved.", or "Today is back to your goals' own plan: ...".

**Stored:** four optional fields on the plan and one on the session (`docs/data-model.md`). An older copy of the app
keeps them and plans without them.

## What changed in the plans

Nothing, but for one case. A workout under way kept what the week asked of it, read for the goal it was begun
under. With another goal chosen part way, the plan took from that what the new goal asks, which was never in it.
So a switch could move sets no goal asked for, or leave in those of the goal before. Now that is read right.

## Measured

Simulated lifters, planned by the app and trained as their habits have it:

|                                                                | Result                 |
| -------------------------------------------------------------- | ---------------------- |
| Days with a goal beside the same day on Balanced, said wrongly | 0 of 2,016             |
| Days changed by hand or switched, said wrongly                 | 0 of 507, and 0 of 610 |
| Switches of goal under way, said wrongly                       | 0 of 448               |
| Plans the same as before: days, whole weeks, changes to a day  | 1,750; 980; 1,233: all |
| Sets a week the table is off, for each muscle a goal names     | 1.34 before, 0.75 now  |
| ... for a lifter who always trains 45 of 60 minutes            | 1.74 before, 0.16 now  |
| Changes said to be "likely" that came                          | 268 of 301             |

## The review

The words were read against a real switch to Balanced, day by day, in five simulations written for it. What they
found, all fixed:

- A change was told beside a day no lifter sees: the one the goals would have given had there never been a
  physique. A V-taper after another goal's leg day "took a set" from the quads. Each is now told beside the day a
  switch to Balanced gives.
- A switch from a goal that had changed today to one that does not said "1 exercise replaced" over "No change". It
  says that today is back to the goals' own plan.
- A workout begun under one goal had its changes told as the next one's.
- A set the lifter took off by hand was still counted as given. It is the goal's that goes first, and a day they left
  all of it out of says that.
- A lift the goal had brought in stopped being told of once its sets were set by hand.
- A day with the same sets in another order said "No change". It says "No sets added".
- A workout loaded from the lifter's own was given the reason of another plan.
- The change under way described above.
- A save that moved a set said "1 set trimmed". It says "1 set moved".
- "The rest of this workout stays as it is" was not true where the rest was planned again. The words are "this workout
  is already under way".

## Tests

- New: `physiqueStill` (each reason), `physiqueDay` (the words), `physiqueTold.store` (every goal after four weeks of
  every goal, beside a real switch to Balanced; changes by hand; a goal chosen under way), `usePhysiqueAhead`,
  `physiqueDay.screens` (the whole app: Today, Plan and the setting), `workoutSchema.physique`, `session.carryAsked`.
  More in `attendance`, `weeksAhead`, `physiqueShift`, `physiqueSave.store`, `usePlannedSets` and `PhysiqueEditor`, and a
  browser test that switches goals on a training day.
- The undo table (`tools/reverts/table_physique_clarity.txt`): 145 of this round's rules undone one at a
  time, every one caught. 36 of them only once a test was written or sharpened for it.
- The 68 entries of older tables on lines this round changed: every one caught, one of them, "today's own workout is
  not planned again", by a test sharpened here.

## Limits

- "Likely" is not a promise: a missed day, a check-in or another length moves it. About one in nine does not come.
- For a lifter who misses sessions at random, the table still says half a set to a set a muscle too many. How often
  they miss is known, and which session it will be is not.
- A change counts direct work. A press that also helps the upper chest is not counted for it.
- A day planned before this version has no reason kept with it, and says "No change." alone until it is planned again.
- The rest are on the research page.

## Verification

On the code that is live, `1f8c7be`:

- Unit: 5,522 passed + 5 skipped by design (737 files), the day rules in two more zones, and the screens' tests again
  in Knurl, 935 passed; here and in CI.
- Browser: 538 passed + 36 skipped by design, here, in CI and in the deploy (Deploy Pages run 52043338555).
- Live: the marker reads `1f8c7be`; against the live app 533 passed + 41 skipped by design, each test given 90 s. A
  fresh install walked through every goal on it at 384 x 754, in both looks: every row as in the steps below, and no
  error.

## Review on the phone

The same steps, with the rest of the review, are in `docs/reports/consolidated-phone-review.md` (1N, 2I and 3H). What
the rows say depends on the weekday, so the steps say what to look for.

In a Chrome Incognito tab at the live URL, **Use defaults and skip setup**:

1. **Settings**, **Physique goal**: pick **V-taper / athletic**. Under the table are two rows, **Today** and **Next**.
2. **Today**: three rows with the muscle labels. **Goal:** "V-taper: side delts, lats and 3 more". **Today:** "No change:
   chest, front delts and forearms still need these sets this week." **Next** names the session it is likely to change,
   and how.
3. **Plan**: the same words under each session it is likely to change, and under the week's targets, "V-taper raises
   the weekly targets of side delts, lats, upper chest and 2 more."
4. **Settings**, **Physique goal**, **Bigger lower body**, then **Today**: no change again, with the reason. The labels are
   the same four, and **Next** is now a lower body day.
5. **Start Workout**, log a set, and pick another goal: "No change: this workout is already under way."

On the installed app, looking only:

6. **Settings**, **Physique goal**: the line under the table says how it was read. Where you train other days or shorter
   than planned, it says "as you usually train:", with how many sessions a week and how long.
7. **Today**: read the three rows on a few days. A day with a change has it in the row **Today**, on the label, "Side
   delts +2", and in the lifts below. A day without has a reason that fits it, and labels with no number.
