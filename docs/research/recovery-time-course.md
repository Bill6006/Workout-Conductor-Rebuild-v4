# Recovery time-course, individual differences and the noise in strength measures

_Research report, 2026-10-11, for the week-model, recovery and schedule-watch proposal. Carried into the repository on 2026-10-17 for the cloud handoff (docs/handoff/CLOUD_HANDOFF.md). EB = evidence-based, PJ = product judgement._

The raw notes and saved abstracts stayed on the working machine and are not in the repository; every claim below cites its PubMed ID (or DOI) so it can be checked again.

125 PMIDs were verified (99 abstracts newly read).

## Bottom line
1. **Fixed windows are too rigid as rules, but sound as starting estimates (priors).**
   - Recovery depends mostly on proximity to failure x the number of such sets; then lower-body compound work, exercise novelty, eccentric or long-length emphasis.
   - "Heavy" is the wrong trigger: 8x3 heavy recovered faster than 8x10 (28447186); at equal velocity loss, lighter loads recovered slower (30836680).
   - People differ widely: 286 men fell into clusters with lowest strength at 82%, 61% and 42% (27116346).
2. **Priors keyed to effort and region:**
   - about 24 h after 3+ RIR;
   - 36-48 h after 1-2 RIR;
   - about 48 h after failure, upper body;
   - up to 72 h after high-volume or failure lower-body compound work.
   - Deadlift is not slower than squat (30779596).
3. **Per muscle.** Fatigue is local (Behm 2021 33818751: SMD -0.02, none for strength). Consecutive days are not a problem in themselves (27682004, 29967584, 30363041). Add a light whole-body layer (sleep, stress, several hard days in a row), not a day cap.
4. **The best signal is performance at a known load** (load, reps and RIR, or velocity). Perceived recovery works within a person (35255478). Soreness, CK and hormones are poor (10028132, 12453160, 23247672).
5. **e1RM noise** is about 4% per session (1RM CV 4.2%: 32681399; 1-RIR load CV 2.7-6.2%: 36135029).
   - A single session must fall about 9-11% to mean anything.
   - Four weeks versus four weeks detects about 5% with 4 exposures per lift per block, about 4% with 8.
   - It cannot detect stalls: a trained lifter gains about 1% a month (32865942).

## Recommended model
**Prior R per muscle**, from its hardest prime-mover sets:

| Hardest sets | Upper body | Lower-body compound |
|---|---|---|
| 3+ RIR | 24 h (EB) | 24 h (EB) |
| 1-2 RIR | 36 h (PJ) | 48 h (EB) |
| 0 RIR, or 12+ reps near failure | 48 h (EB) | 72 h (EB) |

**Adjusters:**
- 6+ hard sets for the muscle in one session: +24 h, capped at 72 h upper, 96 h lower (direction EB, size PJ).
- New exercise, first 3 weeks, or 6+ months off: +24 h (direction EB: 18550979, 30722654, 11528337; size PJ).
- Eccentric or long-length (RDL, Nordic, deep fly, overhead extension): +12 h (direction EB: 11194107, 20852880; size PJ).
- Calves and lower-body isolation use the upper-body values (PJ).
- Synergists count at half (PJ, from 41343037, 28029681, 25807025).
- No sex or age adjustment (EB: 40112869, 40174882).
- **Whole-body layer:** <=6 h sleep, high stress, or 3+ consecutive hard days with low perceived recovery -> +12 h to all, or an easier session (direction EB: 35708888, 24343323, 28716692; size PJ).

**Signals, strongest first:**
1. First working set's e1RM versus that exercise's median over its last 3-5 rested exposures. Act on a single session only at >=8% below (PJ, from SD 4.4%, 15705040).
   - Each set is read against what it asked (PJ, added 2026-10-24 by the first review of Maintenance 33; the app also reads the fatigue drift and the learning below so). At the same load, range and reserve, sets compare as lifted. Where the plan asked otherwise (a load step, a deload, a lift later in the session), reps anywhere in the range at the asked load and reserve read as asked: a set stopped where the plan asked shows only that the ask was met, and reserve far from failure is read poorly (Halperin 2022, 34542869; Zourdos 2021, 30747900). Uncertainty: a fall that stays within the range at a changed ask is not seen.
2. RIR at a known load 2+ worse (PJ).
3. Perceived recovery 3+ below the person's normal, on 0-10 (PJ; within-person only).
4. Soreness: a local tie-break only.
5. Velocity, if a sensor exists.
- Not used: CK, hormones, HRV.

**Learning R** (PJ, modelled on the 27967274 Bayesian individualisation; rewritten 2026-12-25):
- One number for the lifter, over every lift read together: a muscle's own recovery hardly repeats from
  one time to the next (20 to 70% of 10 lifters by muscle, 80% with the muscles pooled; 17194226).
- Each lift done with hard sets after hard work for its muscles is a reading: its first set against the
  same lift rested at the same load, reps and reserve asked, and how much of the window had run.
- A lift is expected to dip after hard work and come back as the window runs (28965198, 30036284,
  36752989). The factor that stretches that way back is weighed from half to over half again, starting
  from lifters differing by about a fifth, so few readings move it little. A lifter who gains stands over
  their earlier sessions on every day: that level is read apart.
- From eight lifts done early, on three days or more; the last 26 weeks of readings; steps of an eighth (6 h in 48).
- Bounds: R within 12-96 h, and within 0.75-1.5x its prior: a lift back to strength is not the whole of
  recovery.
- Skip sick or short-sleep days.
- **Why it changed.** The first rule moved each muscle's window half a day either way after five early
  and five rested sessions. On 600 lifters simulated on the app's own plans, whose true recovery was known,
  it was no nearer the truth than the estimate alone; one number is, from about four months on:

  | Weeks of training | Estimate alone | First rule | One number |
  |---|---|---|---|
  | 8 | 15.5 h off | 15.6 h | 15.1 h |
  | 16 | 15.9 h | 16.5 h | 14.6 h |
  | 26 | 16.6 h | 17.3 h | 14.4 h |
  | 40 | 16.9 h | 17.7 h | 14.5 h |

  "Too soon" was said or not said wrongly 15.9% of the time with the estimate alone, 16.5% with the first
  rule and 12.7% with one number, at 40 weeks. There the windows were nearer the truth for 43% of the
  lifters, as near for 39% and further for 18% (over 6 h further for 2%).
- **Limits.** Two sessions a week teach it almost nothing: a lift is seldom done early. It says when lifts
  perform again, not when a muscle has repaired. The simulated lifters recover the way the model expects,
  which a real one may not.

**"Too soon"** (PJ):
- Only when the planned work for that muscle is hard (any failure, or 3+ sets at <=2 RIR) and the elapsed time is < 0.75 R, or when the first-set check fails.
- Suggest a swap, fewer sets or a higher RIR.
- Never flag light work (34350481, 11834116).

## Schedule watch
- **e1RM per lift per session** = load x (1 + (reps + RIR)/30), using sets of <=10 reps at <=3 RIR (formula PJ; limits EB).
- **Typical error:** 4% (EB). After about 10 sessions, use the person's own SD around their trend (PJ).
- **Single session:** real only at 9.3% (90%) or 11% (95%).
- **Block means:** threshold = z x 4% x sqrt(2/n).
  - n = 4: 4.7% (90%) or 5.5% (95%).
  - n = 8: 3.3% or 3.9%.
  - Sessions needed per block = 2 x (z x 4 / decline)^2: 5 for a 5% fall, 14 for a 3% fall.
- **"Not working"** (PJ), when both hold:
  - the fall shows in >=2 lifts, or in the muscle average;
  - it persists after 3-5 easier days. A 6-day overload dip cleared in 3 days (27093538); nonfunctional overreaching takes weeks (16888042).
- Fewer than 4 exposures per block: extend to 6-8 weeks or pool lifts. Judge stalls over 8-12 weeks.
- Compare the same time of day (30704301). Log sleep, illness, stress and dieting (23247672, 32679567). 92.5% of unexplained drops involved stressors outside training (32679567).
- **Early warnings, not proof:** perceived recovery down 1-2 weeks; RPE rising at fixed loads; aches.

### As built (Maintenance 36, 2026-10-31)

The approved proposal: "Compare the weeks after a schedule change with the weeks before. If it's
clearly worse than normal week-to-week noise, show one card with the old schedule one tap away. If
not, stay silent." Its numbers are in `src/engine/rules/ruleTable.ts` (`watch...`), each marked;
the citations were checked again on PubMed on 2026-10-31.

- **A change** is a change of the sessions a week or the days, from Settings or the coach's card.
  The app keeps the last one: when, the schedule before, the schedule after, and when that one was
  set. Two changes within a week are one (PJ: the days are often set again while a week settles),
  and one undone within the week is none. A schedule set again since without a record of its own
  leaves the watch nothing to compare.
- **What is read:** the compound lifts' first working set of each session, read as a max as the
  first-set check reads it (12 reps or fewer, 3 or fewer in reserve). Isolation lifts are left out:
  their max reads poorly, and each lift read is one more chance of a coincidence (below). Where the
  plan asked the same range and reserve of both sets compared, they are compared as lifted, whatever
  the loads: a load the plan lowered after missed sets is the fall itself. Where it asked another
  range or reserve (a deload week, a new split's range, a day's reserve), each is read against its
  own ask, so the plan's own change lifted as asked is never a fall. Days ill or after a short night
  are left out, as for the learned windows.
- **The four weeks after against the weeks before** (EB: about 5% detectable with 4 sessions a side).
  The weeks before are the four before the change, eight where four hold fewer than 4 sessions of a
  lift; a lift with fewer than 4 on either side, or a break of more than three weeks around the
  change (strength holds about three weeks, McMaster 2013, 23529287), is not read. The four weeks
  after are read once, when they are over, and stay as read.
- **A fall** is the mean, over every pair of sessions that reads, of how the set after did against
  the set before, in logs (block means); its noise is e × √(1/n after + 1/n before) for the sets that
  paired. e is 4% (EB), or from ten sessions before the change the lift's own spread around its
  trend, never under 4% (the research's PJ, with a floor: a steady spread is not trusted to make the
  watch quicker to speak, while a wide one keeps a noisy lifter from being told a fall the noise
  made).
- **Clearly worse than the noise:** the compound lifts read must fall together, their mean fall
  beyond z × √(the sum of their noises squared) ÷ their number, z = 1.645 (one-sided 95%), and two or
  more must each fall beyond z × their own noise (4.7% at 4 sessions a side). One test for the lifts
  together holds the chance of a false finding the same however many lifts are read (the review of
  Maintenance 36: with each lift tested alone, two coincidences among twenty lifts read were likely,
  and a default rotation was told a false fall 44% of the time in simulation).
- **Still there after easier days:** after the four weeks, each of those lifts' first set that came
  three days or more after its muscles' last hard sets (sets of 3 or fewer in reserve), counted from
  the day each session began, together still under the weeks before beyond their noise. Fresh sets,
  after the four weeks: a fall that clears is a hard stretch passing, not the schedule (EB direction:
  a six-day overload dip cleared in 3 days, 27093538; size PJ). With no such sets the watch waits,
  and after eight weeks it says nothing.
- **Measured in simulation** (`src/engine/planning/scheduleWatch.simulation.test.ts`), with the
  research's noise, 4% a session, and the watch read daily from week 4 to week 8: a false finding
  for 0 to 1.2% of 500 lifters (upper and lower body twice a week, full body three times, each lift
  once a week, a fifth of the noise shared by the day, a stalled lifter, a 1% a month trend); a
  lasting 8% fall in every lift found for 99.7 to 100% of 300 lifters, in the upper-body lifts
  alone 98%, and a 6% fall twice a week 98%.
- **The card** (before a workout starts, under the owner's card limits, below a same-day recovery
  card): the lifts and about how far each fell, that they are still down after easier days, and,
  under the card, never cut, the schedule before, with "Go back to it". Not now keeps it away for
  that change: the schedule it offers is the same whatever lift falls or recovers since. The way
  back is a change the watch leaves alone, so it never offers back the schedule that was falling.
  Settings, Coaching, "After a schedule change" turns it off.
- **Not built:** a stall check (it needs 8-12 weeks, above); the muscle average as a separate rule
  (the lifts' mean fall is its place); matching the time of day (30704301): a change that moves the
  sessions from evenings to mornings can read as a fall.
- **Uncertainty:** for a lifter steadier than 4% the watch errs to silence. The easier-days rule
  waits on a lifter who never has three days off a lift's muscles; a fall then goes unsaid.

## Owner questions
1. "Too soon": warn, ease automatically, or block?
2. Strength or size first?
3. Bar-velocity data?
4. Learned windows silent, or shown for approval?
5. Is "5% e1RM fall in 2+ lifts, persisting after an easier week" the right trigger?
6. Ask sleep, stress and recovery daily?
7. Synergists at half, or exercise-specific?
8. Allow early re-exposure so the windows can learn to shorten?
