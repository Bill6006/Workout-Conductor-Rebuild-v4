/**
 * Every number the recovery and readiness rules use, in one table with its source and evidence
 * status (the approved proposal, docs/proposals/week-model-readiness-time.md, part 2: "Every number
 * lives in one table with its source and evidence status, later tuned from your logs"). The research
 * is docs/research/recovery-time-course.md and docs/research/readiness-and-soreness.md, and for time
 * (Maintenance 34) docs/research/training-dose-and-time.md and
 * docs/research/coaching-nudges-and-cooldowns.md, for the Physique Goal
 * docs/research/physique-goal.md, and for a week's leg sets
 * docs/research/week-reading-and-leg-weeks.md; each source below is a PubMed ID from them, or the
 * judgement it rests on. The modules read their numbers from here, never a copy of their own.
 */

/** How a number is known. */
export type RuleBasis =
  /** The evidence gives the number itself. */
  | 'research'
  /** The evidence gives the direction; the size is product judgement. */
  | 'direction research, size judgement'
  /** Product judgement, its reason given. */
  | 'judgement';

export interface Rule {
  value: number;
  /** What the value counts: hours, sets, reps, days, a share of 1. */
  unit: string;
  basis: RuleBasis;
  /** The studies (PubMed IDs) or the reasoning behind it. */
  source: string;
}

function rule(value: number, unit: string, basis: RuleBasis, source: string): Rule {
  return { value, unit, basis, source };
}

export const RULES = {
  // Recovery windows (Maintenance 33): a muscle's starting estimate from its hardest sets.
  hardRir: rule(
    3,
    'reps in reserve',
    'judgement',
    'A set 4 or more short of failure is light work: light work adds no damage worth a window (34350481, 11834116).',
  ),
  easyHours: rule(
    24,
    'hours',
    'research',
    'About a day after sets 3 or more short of failure, upper or lower (recovery-time-course.md).',
  ),
  midHoursUpper: rule(
    36,
    'hours',
    'judgement',
    'Between the 24 h and 48 h the research gives either side of it, for the upper body.',
  ),
  midHoursLower: rule(
    48,
    'hours',
    'research',
    'Lower-body compound work 1-2 short of failure (recovery-time-course.md).',
  ),
  failureHoursUpper: rule(
    48,
    'hours',
    'research',
    'About two days after sets to failure, upper body (recovery-time-course.md).',
  ),
  failureHoursLower: rule(
    72,
    'hours',
    'research',
    'Up to three days after failure or high volume, lower-body compound work (recovery-time-course.md).',
  ),
  longSetReps: rule(
    12,
    'reps',
    'research',
    'A long set near failure (12 or more reps, 1 or less in reserve) counts as failure (recovery-time-course.md; 30836680).',
  ),
  bigDoseSets: rule(
    6,
    'hard sets',
    'direction research, size judgement',
    'More hard sets for a muscle in one session lengthen its recovery (recovery-time-course.md).',
  ),
  bigDoseHours: rule(
    24,
    'hours',
    'direction research, size judgement',
    'A day more for a large dose, never past the cap.',
  ),
  capHoursUpper: rule(
    72,
    'hours',
    'judgement',
    'The longest a large dose takes an upper-body window.',
  ),
  capHoursLower: rule(
    96,
    'hours',
    'judgement',
    'The longest a large dose takes a lower-body compound window.',
  ),
  newLiftDays: rule(
    21,
    'days',
    'direction research, size judgement',
    'A lift is new in its first three weeks (18550979, 30722654, 11528337).',
  ),
  backAfterDays: rule(
    183,
    'days',
    'direction research, size judgement',
    'Six months away makes a lift new again (18550979, 30722654, 11528337).',
  ),
  newLiftHours: rule(
    24,
    'hours',
    'direction research, size judgement',
    'A day more after a new lift (18550979, 30722654, 11528337).',
  ),
  longLengthHours: rule(
    12,
    'hours',
    'direction research, size judgement',
    'Half a day more after long-length or lowering-heavy work (11194107, 20852880).',
  ),
  synergistWeight: rule(
    0.5,
    'of a set',
    'judgement',
    "A synergist's set counts at half toward a muscle's dose (41343037, 28029681, 25807025).",
  ),
  shortNightHours: rule(
    12,
    'hours',
    'direction research, size judgement',
    'Short sleep, high stress or several hard days in a row slow recovery everywhere (35708888, 24343323, 28716692).',
  ),
  shortNightSleep: rule(
    2,
    'check-in sleep (1-5)',
    'judgement',
    'Sleep "Poor" or "Short" reads as a night of 6 hours or less, where strength dips (35708888).',
  ),
  hardDaysRun: rule(
    3,
    'days in a row',
    'judgement',
    'Three or more days running with hard sets, with energy low today, is the whole-body layer (recovery-time-course.md).',
  ),
  tooSoonShare: rule(
    0.75,
    'of the window',
    'judgement',
    '"Too soon" is hard planned work well inside the window: under three quarters of it.',
  ),

  // The first working set (Maintenance 33): the main signal for the day (35038063).
  firstSetDrop: rule(
    0.08,
    'of the rested median',
    'judgement',
    'One session is noisy, about 4% (32681399; SD 4.4%, 15705040): a single day acts only on 8% or more.',
  ),
  firstSetReps: rule(
    12,
    'reps',
    'research',
    'Reserve is judged well only in sets of about 12 reps or fewer, near failure (34542869).',
  ),
  firstSetRir: rule(
    3,
    'reps in reserve',
    'research',
    'Reserve is judged well near failure (34542869).',
  ),
  restedLeast: rule(
    3,
    'sessions',
    'judgement',
    'The fewest rested sessions a median is read from.',
  ),
  restedMost: rule(
    5,
    'sessions',
    'judgement',
    'The most recent rested sessions a median is read from.',
  ),

  // The lifter's own recovery (docs/research/adaptive-learning.md, tuning Maintenance 33's): learned
  // silently within bounds, listed on the learned page. The numbers were settled on 900 simulated
  // lifters trained by the app's own plans, whose true recovery was known.
  learnLeast: rule(
    8,
    'lifts back early',
    'judgement',
    "Modelled on Bayesian individualisation (27967274): eight lifts done again inside a window, over all muscles, before the lifter's windows move.",
  ),
  learnLeastDays: rule(
    3,
    'days with lifts back early',
    'judgement',
    'And on three days or more: the lifts of one day share its form, and one poor session of eight moved every window by an eighth.',
  ),
  learnDip: rule(
    0.1,
    'of a lift',
    'direction research, size judgement',
    'A lift dips after hard work and comes back over one to three days (28965198, 30036284, 36752989). Smaller than it is in the body: a set stopped at the top of its range hides part of a rested day.',
  ),
  learnReturn: rule(
    2.2,
    'per window',
    'direction research, size judgement',
    'How fast the dip closes: a third of it is left half way through a window, a ninth at its end.',
  ),
  learnSpread: rule(
    0.2,
    'of the estimate',
    'direction research, size judgement',
    'Lifters differ widely in recovery (27116346); a fifth either way until their own sessions say more.',
  ),
  learnNoise: rule(
    0.05,
    'of a lift',
    'direction research, size judgement',
    'One first set against another: about 4% a session (32681399), and the days on which every lift goes well or badly.',
  ),
  learnLevel: rule(
    0.02,
    'of a lift',
    'judgement',
    'A lifter who gains stands over their earlier sessions, rested or not: that level is read apart from recovery.',
  ),
  learnFurthest: rule(
    0.15,
    'of a lift',
    'judgement',
    'A first set read further off than this is a mis-logged one more often than a recovery.',
  ),
  learnSteps: rule(8, 'steps to the estimate', 'judgement', 'Six hours in forty-eight.'),
  learnWeeks: rule(
    26,
    'weeks',
    'judgement',
    'The last half year of readings, so a lifter whose recovery changes is not held to years of what it was.',
  ),
  learnLeastHours: rule(12, 'hours', 'judgement', 'No window is learned under half a day.'),
  learnMostHours: rule(96, 'hours', 'judgement', 'No window is learned over four days.'),
  learnLeastShare: rule(
    0.75,
    'of the starting estimate',
    'judgement',
    'No window learned over a quarter shorter: a lift back to strength is not the whole of recovery.',
  ),
  learnMostShare: rule(
    1.5,
    'of the starting estimate',
    'judgement',
    'No window learned over half as long again.',
  ),

  // The check-in (Maintenance 33, decision 1): against the lifter's own baseline, it lowers what
  // the app expects, never the plan (26423706, 10907753).
  baselineDays: rule(
    28,
    'days',
    'judgement',
    "The lifter's own last four weeks of check-ins are the baseline (10907753: compare to the individual).",
  ),
  baselineLeast: rule(
    5,
    'check-ins',
    'judgement',
    "Fewer than five saved check-ins: the scale's middle is the baseline.",
  ),
  worseSpread: rule(
    1,
    'standard deviations',
    'judgement',
    'An item clearly worse: a spread or more under its baseline (26637525: z = -1 gave 5-9% less).',
  ),
  worseItems: rule(
    2,
    'items',
    'judgement',
    'Two or more items clearly worse act; one alone does not (32957081: single items are not validated).',
  ),
  extremeSleep: rule(
    1,
    'check-in sleep (1-5)',
    'judgement',
    'Sleep "Poor" two check-ins running is the extreme the research names: two short nights (8112265, 29422383).',
  ),
  expectationReps: rule(
    1,
    'reps',
    'judgement',
    'The expectation lowered by one step: a rep (sizes from 26637525, 35708888).',
  ),
  expectationShare: rule(
    0.025,
    'of the expected max',
    'judgement',
    'The expectation lowered by one step: 2.5% (35708888: about 3% after a short night).',
  ),

  // The illness gate (Maintenance 33): research for the gate, judgement for the cap.
  headColdRir: rule(
    2,
    'reps in reserve',
    'judgement',
    'Symptoms above the neck are trainable (9140895, 9813869, 12831664): every set at 2 or more in reserve.',
  ),

  // The new coaching cards' limits (Maintenance 33, the owner's decision 5): direction from the
  // research on alert fatigue, every number the owner's.
  cardsPerDay: rule(
    1,
    'new cards',
    'direction research, size judgement',
    "The owner's decision 5: at most one new card a day (alert fatigue: Ancker 2017; just-in-time support: Klasnja 2019).",
  ),
  cardsPerWeek: rule(
    3,
    'new cards',
    'direction research, size judgement',
    "The owner's decision 5: at most three new cards a week (Ancker 2017; Klasnja 2019).",
  ),

  // The forecast at real lengths (Maintenance 34): each weekday's expected length from the lifter's
  // own sessions on it.
  lengthWeeks: rule(
    4,
    'weeks',
    'judgement',
    "The dose report's rolling four-week window: a weekday's lengths over the last four weeks (training-dose-and-time.md).",
  ),
  lengthSessions: rule(
    3,
    'sessions',
    'judgement',
    'The median of the latest three on a weekday: a change of length shows from its second week (proposal part 2: "adapts within about two weeks").',
  ),

  // The lifter's own attendance (docs/research/adaptive-learning.md): how often the sessions a week
  // still has are trained, for what the week is expected to hold.
  attendWeeks: rule(
    8,
    'weeks',
    'judgement',
    'No study says how many weeks show a pattern. In a simulation of ten patterns of attendance, eight weeks read the chance of a session with half the error of the schedule taken as kept (0.15 against 0.32).',
  ),
  attendLeast: rule(
    2,
    'weeks',
    'judgement',
    'Never read from one short week: two whole weeks before the schedule is read as anything but kept.',
  ),
  attendHalves: rule(
    4,
    'weeks',
    'judgement',
    'A week four weeks older counts half, so a change of habit shows within two or three weeks (the same simulation).',
  ),
  attendKept: rule(
    1,
    'weeks',
    'judgement',
    'The schedule counts as one more week with every session made: after eight such weeks, one session missed leaves it at 83% (the same simulation).',
  ),

  // The lifter's rating of a session (docs/research/adaptive-learning.md, Rating).
  ratedHardMore: rule(
    1,
    'sessions at the load',
    'direction research, size judgement',
    'A session rated too hard asks one more at the same weight before it goes up. Loads set by how the last sessions went build as much strength as loads fixed ahead, or a little more (35038063, 40791980); no trial held a step on a rating of the whole session, and one session is the least a hold can be, so a lift always rated so still moves.',
  ),
  ratedEasySpare: rule(
    1,
    'reps',
    'judgement',
    'A session rated too easy moves only a lift with a rep or more to spare over the reserve asked. In 150 simulated logs, moving every clean lift on the rating alone took advanced lifters under their rep floor in 7.3% of sets against 5.8%; with a rep to spare, 6.4%, and fewer sets were too light (37.9% against 39.7%).',
  ),

  // The lifter's own changes, learned (docs/research/adaptive-learning.md, Your own changes).
  ownLeast: rule(
    3,
    "of a lift's last four sessions",
    'judgement',
    "A change by hand is the lifter's own setting once three of the last four sessions of the lift, the newest among them, ask it: as the habit of lifting above the suggested weight is read.",
  ),
  ownOf: rule(4, 'sessions', 'judgement', "The sessions a lift's own setting is read from."),
  ownDays: rule(
    14,
    'days',
    'judgement',
    'And only where it was first asked a fortnight or more before: a busy week is no habit.',
  ),
  ownForgetWeeks: rule(
    12,
    'weeks',
    'judgement',
    'A setting is read from the last twelve weeks of training, a block or two: one not used for longer is chosen anew.',
  ),
  ownSetsMost: rule(
    2,
    'sets',
    'judgement',
    "The most sets a setting puts on a lift or takes off it. The week's need is still met on the muscle's other lifts.",
  ),
  askedOver: rule(
    5,
    'minutes',
    'judgement',
    'How far over its length the sets a lifter keeps adding, or a coach’s they took, may run a usual day with no room for them: by hand they went in on top of it. An end time, a shorter length and a day short of time hold.',
  ),
  ownRestMost: rule(
    300,
    'seconds',
    'judgement',
    "The longest rest the timer starts at for a setting. A longer rest costs time and neither strength nor growth (Schoenfeld et al. 2016, 26605807); the shortest is the role's own floor.",
  ),

  leftOutComfort: rule(
    2,
    "of a lift's last four turns in the plan",
    'judgement',
    'A lift left out for comfort twice in its last four turns gives way to another; one skipped or swapped away does after three (`ownLeast`), over a fortnight (`ownDays`).',
  ),
  leftOutWeeks: rule(
    8,
    'weeks',
    'judgement',
    'How long it gives way for, from the last time: then the plan may offer it again, once.',
  ),
  leftOutScore: rule(
    12,
    'points in its slot',
    'judgement',
    'What a lift left out so often gives away in its slot, where a grade of suitability is ten: another lift up to a grade less suited comes in for it, and none at all where only it fits.',
  ),
  upWeeks: rule(
    12,
    'weeks',
    'judgement',
    'A lift that was going up when it was last done keeps its place in the rotation for twelve weeks, against three for any other: after a break the plan comes back to it. Progress on a lift is performance: it does not show that its muscles grew more (Loenneke et al. 2019, 30902152).',
  ),
  upSessions: rule(
    6,
    'sessions',
    'judgement',
    'The least that say a lift is going up: with fewer, its swing from day to day hides a real rise or makes one up.',
  ),
  upDays: rule(28, 'days', 'judgement', 'And over four weeks or more.'),
  upErrors: rule(
    2,
    'standard errors',
    'judgement',
    'How far its line must rise above no change: about one-sided 95% with the six to twelve sessions it has.',
  ),
  ownSwapWeeks: rule(
    12,
    'weeks',
    'judgement',
    'How long a swap the lifter keeps making is kept for, against the four weeks of one they say to keep: a block or two of training on the lift they choose, then the plan offers its own again.',
  ),

  // A stalled lift's route (docs/research/adaptive-learning.md, Stalled lifts).
  routeShortShare: rule(
    0.8,
    "of the lift's muscles' weekly sets",
    'direction research, size judgement',
    'A stalled lift whose prime movers had four fifths of their weekly sets or fewer takes a set more before the other steps: more sets build more strength and size, most where there are fewest (41343037). Four fifths is two sets short of ten, more than a week is off by chance.',
  ),
  routeTries: rule(
    3,
    'times the sessions that judge a step',
    'judgement',
    "A step the lift's plans carry is judged by the sessions that had it. Once three times as many have gone by, the days have no room for it, and the route moves on.",
  ),

  // The need carried forward (Maintenance 34): a muscle's missing sets this week, filled where the
  // day's plan trains it, within the room its length leaves.
  carryMuscleSets: rule(
    11,
    'sets',
    'direction research, size judgement',
    'Per-session gains plateau at about 11 sets per muscle, from one preprint (Remmert 2025, training-dose-and-time.md): the most a muscle takes in one session with the need carried.',
  ),
  carryLiftSets: rule(
    2,
    'sets',
    'judgement',
    'A lift takes at most two sets more than its own, so each stays within the two to six working sets the roles give.',
  ),

  // What keeps getting cut (Maintenance 34; the proposal's "carry forward what keeps getting cut"):
  // the time fit spares the muscles it cut before.
  cutRunning: rule(
    2,
    'sessions',
    'direction research, size judgement',
    'A muscle the time fit cut in each of the last two sessions is cut twice running: it gives way to any muscle not cut, as the first sets for an under-trained muscle are worth more than a fourth for a covered one (Pelland 2026, 41343037).',
  ),

  // "Longer would help" (Maintenance 34): an inline suggestion beside the length control, never a
  // question (Hussain 2019, 31206159; Kawamoto 2005, 15767266); every number is judgement.
  longerShare: rule(
    0.5,
    'share of the gap',
    'judgement',
    'The next length closes "most" of a muscle\'s gap (proposal part 2) when it gives it at least half of what the week is short.',
  ),
  longerPerDay: rule(
    1,
    'suggestions',
    'direction research, size judgement',
    'At most once a day: prompts once a day or less held their effect (Bidargaddi 2018, 30497999; Bell 2023, 37294612).',
  ),
  longerPerWeek: rule(
    2,
    'suggestions',
    'direction research, size judgement',
    "At most twice in seven days (the proposal's cooldowns; the nudges report: it stays noticeable).",
  ),

  // What the suggestion's answers teach (Maintenance 34, the owner's word of 2026-10-31): taken and
  // trained longer says the time was there; "Not now" says the shorter session was chosen. A pattern
  // over time, never one answer.
  offersWeeks: rule(
    8,
    'weeks',
    'judgement',
    "The answers read are the last eight weeks', two of the dose report's four-week windows, so the pattern moves as the lifter's weeks do.",
  ),
  offersRead: rule(
    4,
    'answers',
    'judgement',
    'The latest four answers to the suggestion make the pattern.',
  ),
  offersPattern: rule(
    2,
    'answers',
    'judgement',
    'A pattern needs two answers of its kind at least: never a lasting reading from one answer (the owner, 2026-10-31).',
  ),
  trainedLonger: rule(
    0.5,
    'share of the step',
    'judgement',
    'Taken and trained longer: the training time reached past halfway from the length it was to the length taken.',
  ),
  chosenPauseDays: rule(
    14,
    'days',
    'direction research, size judgement',
    'A pattern of choosing the shorter session (two "Not now" among the latest answers, two in a row among them) pauses the suggestion two weeks: repeated dismissals lengthen the wait (Rankin 2009, 18854219; the nudges report doubles its week).',
  ),
  limitedPauseDays: rule(
    28,
    'days',
    'judgement',
    'A pattern of time running short after a longer session was taken pauses the suggestion four weeks: offering time the sessions show is not there is advice that cannot be taken (the nudges report: accept rejection, Horvitz 1999).',
  ),

  // The honest goals-versus-time check (Maintenance 34): shown only after weeks below the floor.
  floorSets: rule(
    4,
    'sets a week',
    'research',
    'About 4 hard sets a week for a muscle still grows it (Schoenfeld 2017, 27433992; Iversen 2021, 34125411).',
  ),
  shortWeeks: rule(
    3,
    'weeks',
    'direction research, size judgement',
    'Never one short week: strength holds about 3 weeks (McMaster 2013, 23529287); shown after 3 weeks running below the floor.',
  ),
  materialShare: rule(
    0.25,
    'share of the weekly minutes',
    'judgement',
    "The card comes back only on a material change (Nahum-Shani 2018, 27663578): the weeks' time moved by a quarter or more (the nudges report: above noise).",
  ),

  // The schedule watch (Maintenance 36): the weeks after a schedule change against the weeks before.
  watchError: rule(
    0.04,
    'share of a max',
    'research',
    "A session's max varies about 4% from one session to the next: the 1RM's test-retest CV 4.2% (Grgic 2020, 32681399), the load at one rep in reserve 2.7-6.2% (Lovegrove 2022, 36135029).",
  ),
  watchOwnSessions: rule(
    10,
    'sessions of a lift before the change',
    'judgement',
    'From ten sessions a lift\'s own spread around its trend is read, never under 4% (the recovery report: "after about 10 sessions, use the person\'s own SD around their trend").',
  ),
  watchZ: rule(
    1.645,
    'standard errors',
    'research',
    "A fall clearly beyond that noise, one-sided at 95%: the recovery report's 90% column, 4.7% with 4 sessions of a lift on each side (block means; Weir 2005, 15705040).",
  ),
  watchBlockDays: rule(
    28,
    'days',
    'research',
    'Four weeks against four detect about a 5% fall with 4 sessions of a lift on each side (the recovery report); nothing is said in the first four weeks after a change.',
  ),
  watchLongestDays: rule(
    56,
    'days',
    'direction research, size judgement',
    "With fewer than 4 sessions of a lift in four weeks the weeks run to 8 (the recovery report: 6-8 weeks); past 8 weeks after the change, a fall is no longer the change's to answer for (judgement).",
  ),
  watchSessions: rule(
    4,
    'sessions of a lift on each side',
    'research',
    'Fewer cannot tell a 5% fall from the noise (the recovery report: about 5% with 4 sessions in each block, about 4% with 8).',
  ),
  watchLifts: rule(
    2,
    'lifts',
    'judgement',
    'One lift\'s fall can be its own (a niggle, a new variation); two or more falling together is the schedule\'s (the recovery report: "the fall shows in 2 or more lifts").',
  ),
  watchEasierDays: rule(
    3,
    'days',
    'direction research, size judgement',
    "Still there after three days without hard sets for the lift's muscles: a six-day overload dip cleared in 3 days (Raeder 2016, 27093538), while nonfunctional overreaching lasts weeks (Fry 2006, 16888042).",
  ),
  watchBreakDays: rule(
    21,
    'days',
    'research',
    'Strength holds about 3 weeks without training (McMaster 2013, 23529287): a lift with a longer break around the change is not read, as the break would explain a fall.',
  ),
  watchMergeDays: rule(
    7,
    'days',
    'judgement',
    'A change and another within the week are one change: the days are often set again while a new week settles, and the schedule to go back to is the one trained before.',
  ),

  // The Physique Goal (docs/research/physique-goal.md): a layer over the goals that weights chosen
  // muscles up. The evidence gives the direction (more weekly sets grow a muscle more, with less
  // from each added set); every size is judgement, kept small because trials that raised a trained
  // lifter's volume disagree.
  physiqueMain: rule(
    0.3,
    "of a muscle's base weekly sets",
    'direction research, size judgement',
    "The most the layer adds to a muscle: three weekly sets, which takes a ten-set muscle to 13, inside the 12-20 a week reviewed as a standard range (35291645). Volume a fifth over a lifter's own grew more than a fixed dose (32108724); a third or more over it did not (39665246, 39557664).",
  ),
  physiqueModest: rule(
    0.2,
    "of a muscle's base weekly sets",
    'direction research, size judgement',
    'A lesser emphasis, two weekly sets on a ten-set muscle: the size of the one increase a trial found better than a fixed dose (32108724).',
  ),
  physiqueLight: rule(
    0.1,
    "of a muscle's base weekly sets",
    'judgement',
    'The least that moves a weekly target: one set on a ten-set muscle, for muscles a physique names as support.',
  ),
  physiqueCap: rule(
    1.8,
    "of a muscle's base weekly sets",
    'direction research, size judgement',
    'No weight goes past 1.8 with the layer on: 18 weekly sets on a ten-set muscle, the most the goals alone already ask (a primary and a secondary goal on the chest, 1.75), and under the 20 a week above which trials conflict (35291645).',
  ),
  physiqueBudget: rule(
    1.2,
    "of a muscle's base weekly sets, over every muscle",
    'judgement',
    'A physique asks at most twelve more weekly sets in all across its muscles: emphasis is a share, so more muscles picked means less for each, and picking many cannot raise every target. Custom emphasis follows from it: up to four muscles at the most (4 x 0.3), five or six at the lesser share (6 x 0.2), and no seventh.',
  ),
  physiqueSelection: rule(
    10,
    'points of a pick for a muscle fully emphasised',
    'direction research, size judgement',
    'In a slot that is not a strength lift, a lift scores by the work a set of it gives the emphasised muscles, a muscle worked directly in full and one worked secondarily at half (41343037): 3 for the most emphasis, as a lift for a muscle behind its week scores. Region follows the lift (32922646, 33312291, 31268995), and the size stays under a lift done in the last three weeks (6), so it never brings in a lift over one in the rotation.',
  ),
  physiqueMoves: rule(
    2,
    'sets a session',
    'direction research, size judgement',
    'In a session that fills its length, at most two sets move to lifts for emphasised muscles the week is short of, each from an isolation lift every muscle of which keeps what today owes it with the set gone: the first sets for a muscle short of its week are worth more than one more for a covered muscle (41343037). Two keeps the session the plan built.',
  ),

  // A whole lift's place given to the Physique Goal (docs/research/physique-delivery.md).
  physiquePlaces: rule(
    2,
    'lifts a session',
    'direction research, size judgement',
    'At most two isolation lifts a session give their place to a muscle the physique names that is short of its week: a set is worth more there than to a muscle past its own weekly target (41343037), which it keeps. Two of seven leaves the session the one the split has.',
  ),
  physiquePlaceShare: rule(
    0.5,
    'of the sets given up',
    'judgement',
    'A place is given only where the muscle it is for gains at least half as many sets as the lift gave up, of those the week still asks for: three sets of the triceps for one of the upper chest is no use of them, even where the week can spare them.',
  ),
  physiquePlaceSets: rule(
    2,
    'sets',
    'judgement',
    'The least the week still owes a muscle for a lift of its own to come in: the fewest sets the plan gives any lift.',
  ),
  physiqueLiftSets: rule(
    5,
    'sets',
    'judgement',
    'The most sets a lift is taken to by the ones given to it: the most the plan gives any lift.',
  ),
  physiquePlaceTries: rule(
    12,
    'plans',
    'judgement',
    'How many places are built and read for each one given, the most growth by the curve first: a limit on the work of planning a day.',
  ),

  // The leg week (docs/research/week-reading-and-leg-weeks.md): the most sets the split's sessions,
  // each at its own, bring the quads, hamstrings or glutes in any seven days, where the split has more
  // than one session without them to give instead (`legWeekMost`).
  legWeekSets: rule(
    20,
    'sets in seven days',
    'direction research, size judgement',
    "Trained lifters' quads grew no more on over 20 sets a week than on 12-20 (35291645), and strength gains level off sooner than size (41343037). Trials past 20 disagree: 24 leg sets went with less squat strength than 18 (32058362) and 30-60% more than a lifter's own did no better (39665246), while 32 beat 16 (31868813) and adding sets every fortnight raised the squat (37796222). So more than 20 is not a default; it is also the cap the lift to push keeps.",
  ),
} as const satisfies Record<string, Rule>;

export type RuleId = keyof typeof RULES;
