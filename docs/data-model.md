# Data model

Everything the app knows lives in the user's browser. This document lists where each kind of
data lives, its schema owner, and the rules that protect it.

## Storage owners

| Data                        | Store                                | Owner                                   | Notes                                                                                                                                                                                                                    |
| --------------------------- | ------------------------------------ | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| User profile                | IndexedDB `profile` (key `current`)  | `src/core/validation/profile.ts`        | Goals, schedule, preferences, limitations, techniques, units, bodyweight                                                                                                                                                 |
| Location profiles           | IndexedDB `locations`                | `src/core/validation/location.ts`       | Home, Gym, Travel, Custom; each owns its equipment list                                                                                                                                                                  |
| Workout history             | IndexedDB `workouts`                 | `src/core/validation/workoutRecord.ts`  | One record per finished workout; legacy imports add records with `source: legacy-import`                                                                                                                                 |
| Meta                        | IndexedDB `meta`                     | `src/core/state/appStore.ts`            | Legacy-import receipts; a diagnostic probe exists only during a save check                                                                                                                                               |
| Saved workouts              | IndexedDB `savedWorkouts`            | `src/core/validation/savedWorkout.ts`   | Named copies of a generated workout that load as a fresh session                                                                                                                                                         |
| Automatic backups           | IndexedDB `backups`                  | `src/core/state/appStore.ts`            | The newest three verified full snapshots (after workouts, before imports, manual)                                                                                                                                        |
| Custom exercises            | IndexedDB `customExercises`          | `src/core/validation/customExercise.ts` | User-created exercises, presented to the engines like catalog entries                                                                                                                                                    |
| Custom instructions         | IndexedDB `customInstructions`       | `src/core/validation/customExercise.ts` | Per-exercise setup, execution, cues, notes (keyed by exercise id)                                                                                                                                                        |
| Custom media                | IndexedDB `customMedia`              | `src/core/validation/customExercise.ts` | User-owned image or video as a size-capped data URL; never licensed production media                                                                                                                                     |
| Outbox                      | IndexedDB `outbox`                   | `src/core/storage/indexedDb.ts`         | Local writes the cloud copy has not received; one entry per record; never in a backup                                                                                                                                    |
| Cloud copy token and state  | IndexedDB `cloud`                    | `src/core/cloud/cloudSync.ts`           | The pasted token and the sync cursor; this device only; never in a backup                                                                                                                                                |
| Place barcodes              | IndexedDB `device`                   | `src/core/validation/placeBarcode.ts`   | A place's membership barcode: the picture as added, the code when the phone read it, and the pop-up choice; key `barcode:<place id>`; this device only; never in the cloud copy, a backup or a snapshot (Maintenance 18) |
| Barcodes' second copy       | localStorage `wc.v1.barcodes`        | `src/core/state/barcodeMirror.ts`       | Each barcode again, its picture when it fits (else a smaller copy, else the code alone); restores a barcode the database lost and is healed from it at every open (Maintenance 25)                                       |
| Database address copy       | localStorage `wc.v1.cloudUrl`        | `src/core/cloud/tokenVault.ts`          | The cloud copy's address, beside the token's second copy; heals the database's (Maintenance 25)                                                                                                                          |
| Database birth              | IndexedDB `cloud` (key `birth`)      | `src/core/cloud/cloudSync.ts`           | When this database was made; a cleared phone's own rows from before it come back over setup's defaults (Maintenance 25)                                                                                                  |
| Small settings              | localStorage `wc.v1.settings`        | `src/core/validation/settings.ts`       | Onboarding completion, last export, last import, the device id for the cloud copy                                                                                                                                        |
| Unfinished onboarding draft | localStorage `wc.v1.onboardingDraft` | `src/features/profile/draft.ts`         | Removed when setup finishes                                                                                                                                                                                              |
| Current session             | localStorage `wc.v1.session`         | `src/core/state/session.ts`             | The preview or active workout; never touched by cleanup                                                                                                                                                                  |
| Workouts kept for recovery  | localStorage `wc.v1.sessionRecovery` | `src/core/state/session.ts`             | A stored workout that could not be read back, moved aside before a fresh one replaced it; newest three; never touched by cleanup; device only (Maintenance 17)                                                           |

The database is `workout-conductor-v4`, version 6, opened by `src/core/storage/indexedDb.ts`. Upgrades only add stores.
Every GitHub Pages project of one account shares the same origin and IndexedDB is per origin, so
the name carries the app generation. If a same-named database already exists at a higher
version (another app on the origin, or a newer build), opening recovers by adding the missing
stores one version up without removing any store.
Version 2 added the three custom-content stores, version 5 the `outbox` and `cloud` stores, and
version 6 the `device` store;
upgrades only ever add stores or indexes, and the upgrade test proves version-1 data survives.
A same-named database at exactly our version with stores missing is upgraded one version up.
A deployment never wipes IndexedDB.

The wrapper is the single durable-data owner, and the cloud copy's outbox sits behind it: every
put, delete, and clear on a mirrored store writes its outbox entry in the same transaction, and
records that arrive from the cloud are written through `applyRemote` and `applyRemoteDelete`,
which touch no outbox. See `docs/cloud-copy.md`.

## Schemas

Every schema is a Zod **loose object**: known fields are validated, unknown fields are kept.
That is what lets a backup written by a newer app version pass through an older one intact.

- `UserProfile` (`schemaVersion: 1`): `goals.primary` / `goals.secondary`, `experience`,
  `schedule.weeklyFrequency` (1-7), `schedule.typicalDurationMinutes` (15-180, becomes Default
  time), `schedule.availableDays`, `currentLocationId`, `exercisePreferences.preferred` /
  `.disliked` (exercise names, resolved by alias once the catalog exists),
  `limitations.painAreas` / `.shoulder` / `.avoidBarbellSquats` / `.notes`, `trainingStyle`
  (one of the three original styles, always readable by an older copy of the app), optional
  `programStyle` (the choice, Auto and the four newer styles included; Maintenance 15), optional
  `goals.bodyweight` (lose | hold | gain; the Losing fat switch),
  `techniques.supersets` / `.dropSets` / `.circuits`, `restStyle`, `units`, optional `bodyweight`,
  `createdAt`, `updatedAt`.
- `LocationProfile`: `id`, `name`, `kind` (home | gym | travel | custom), `equipment` (catalog ids
  from `src/catalog/equipment/equipment.ts`, normalized), `notes`, `loading` (what the place can load, keyed by exercise id, `dumbbells`, or `plates`: ranges with a step, or plates per side; Maintenance 12. A machine's own key holding plates per side means that machine is loaded with plates here, its weight the plates on it with no bar or sled counted, and an optional `stack` there keeps the pin stack it had, for a switch back; an older copy drops that field; Maintenance 30), timestamps. `home` always
  exists and cannot be deleted; deleting the current location falls back to Home.
- `LocalSettings` (`schemaVersion: 1`): `onboardingCompletedAt`, `lastExportAt`, `lastImportAt`.
- `Backup` (`format: "workout-conductor-backup"`, `schemaVersion: 2`): `exportedAt`, `app`,
  `data.profile`, `data.locations`, `data.localSettings`, `data.workouts`, `data.customExercises`,
  `data.customInstructions`, `data.customMedia`, `data.savedWorkouts`, and `data.meta`. Schema 1
  files are migrated forward on import (the empty `meta` list is added); unknown fields are kept
  at every level. See `docs/backup-and-restore.md`.
- `CustomExercise` (`id` starts with `custom-`), `CustomInstruction` (keyed by exercise id), and
  `CustomMedia` (`source: "user"`, data URL, at most 3 MB).
- `WorkoutRecord` logged sets and the stored plan's sets carry an optional `asked` (Maintenance
  23): the load and rep range a set stood in for when the weights at the place made less. The
  history judges the set against the reps it showed and counts it toward the load and range
  asked; an unreadable `asked` is dropped, never the set. The stored plan's progression note
  may carry `from` (the weight a target moved from, for the step rule), dropped when unreadable.
- Maintenance 27 (round I) added only optional fields, each dropped when unreadable, never the
  record around it, and extended no stored enum:
  - `UserProfile.reserveCheck` (the yes to reserve checks, item 43); `UserProfile.pushLift`
    (`exerciseId`, `target` in `units`, optional `by`, `since`; item 44); `schedule.since` (when
    the sessions or days were last set, item 46).
  - A logged set's `reserveCheck` (`total` reps to failure, optional `failedEarly`, `stopped`,
    `style`; item 43), on the check set only.
  - A logged exercise's `push` (`natural` | `extra`, the lift to push as the plan had it; item 44).
  - A workout record's `painReports` (`exerciseId`, `joint`: each in-session pain report with the
    exercise it was made on; item 45), a report this copy cannot read dropped alone. Every workout
    saved from item 45 on has it, an empty list too, so a pain joint beyond it is a check-in's; a
    record without it is older, and its pain joints are read as its reports.
  - The stored plan's entry `push` and the session constraints' `painReports`, as above.
  - Meta `learned-resets` (`reserve`, `curves`, `habit`, `pain`: when the lifter reset each learned
    value; item 47). A reset deletes nothing logged: each learner reads only what is logged after
    it. A field a newer copy wrote is kept, and a reset is made from the record as saved, so one a
    sync brought is not written away.
- Maintenance 28 (round J) added only optional fields, each dropped when unreadable, and extended
  no stored enum:
  - A workout record's `trainingSeconds` (the minutes trained, read from the `loggedAt` times of
    the sets done; item 3) and `estimatedSeconds` (the plan's own estimate, at its own pace, of the
    sets done, with the general warm-up the workout started with; item 4). `elapsedSeconds` keeps
    what the workout's clock ran. A record from before has neither: its training time is measured
    from its sets the same way, and it gives no pace.
  - The stored plan's `duration.pace`: the lifter's pace the plan was fitted to (item 4), read
    again by every later estimate of it; absent is the plan's own pace. Its
    `explanation.time.paceMinutes`: the minutes that pace adds to the plan's own parts (below zero,
    takes away); absent at the plan's own pace.
  - The session's `completed.warmupMinutes`: the general warm-up the workout started with, set at
    the start. Its `completion.trainingSeconds`: the training time the completion card shows.
  - A deload window kept from before at midnight UTC is read as the same calendar days on the
    device; a preview kept from before, keyed by the UTC day, is keyed by the device's day it was
    made on. Neither is written back until it next changes.
  - Meta `learned-resets` gains `pace`, the reset of the lifter's pace (item 4).
  - The cloud copy's `day` column of a workout is now the device's day the workout began (item 1;
    before, the UTC day it was finished). Nothing reads it back: each app works out a workout's day
    from its own times.
- Maintenance 31 (round M) added only optional fields to the kept session, each dropped when
  unreadable, never the session around it, and extended no stored enum:
  - The session constraints' `catchUp`: the day's catch-up or second workout (items 12 and 32), its
    `kind` (`catch-up` | `second`), its `muscles` (each with `sets`, `minRir` and `why`, `behind` |
    `remainder`) and the muscles that `sitOut`, read through the engine's own lists
    (`CATCH_UP_KINDS`, `CATCH_UP_REASONS`, `MUSCLE_IDS`); and `fullSession`, the full session taken
    on such a day. A session kept from before has neither, and the day plans as usual.
  - The stored plan's `templateId` may be `catch-up` or `second-workout` (`CATCH_UP_TEMPLATE_IDS`).
    It was always text, never an enum: an older copy shows such a plan with its own title.
  - The stored plan's `catchUpSlots`: the slots a catch-up or a second workout was laid out in
    (each a movement, a role and muscles, with the catch-up's sets and reserve, and for a slot added
    for a muscle a lift misses, `after`, the slot it follows in the plan's order), which a rebuild
    around what the plan keeps fills again. A plan without them, or with ones it cannot read, lays
    its catch-up out again at its next rebuild; an `after` it cannot read is dropped alone.
- Maintenance 32 (round N) added only optional fields, each dropped when unreadable, never the set,
  the exercise or the plan around it, and extended no stored enum:
  - A planned set's and a logged set's `tier` (item 11): `top` or `back-off`, for a main lift on top
    set plus back-offs, read through the engine's own list (`SET_TIERS`). Both stay `working` sets,
    so every count of working sets reads them as before. The progression reads a logged session's
    top set alone; a session logged before has no tier, and every set is read, as before.
  - A planned entry's and a logged exercise's `backOffDrop`: the back-offs' drop from the top set's
    load (0 to 0.2, `MAX_BACK_OFF_DROP`), which the next session's drop starts from. An older copy
    shows the sets as they are and plans its own straight sets.
- The Physique Goal (2026-12-06, `docs/research/physique-goal.md`) added one optional field on the
  profile, two on a planned entry and one on the session kept for Undo, each dropped alone when
  unreadable, never the record, and extended no stored enum:
  - `UserProfile.physique`: `goal` (balanced | v-taper | upper-body | lower-body | custom, read
    through the engine's own list, `PHYSIQUE_GOALS`) and an optional `emphasis`, the muscles Custom
    emphasis picked (`MUSCLE_IDS`), kept while another physique is chosen. A profile without it
    plans as Balanced, which is the plan the goals alone give. A physique a newer copy added reads
    as Balanced here, and a list of muscles this copy cannot read is dropped alone. An older copy
    keeps the field as it is and plans on the goals alone.
  - A planned entry's `carriedFrom` (the ids of the lifts that gave it a set for the physique, each
    among its `carried` sets, Maintenance 34) and `gave` (on the lift that gave one: `to`, the lift
    that took it, and `for`, the muscle, read through `MUSCLE_IDS`). The next change of the plan
    settles the two (`settleGiven`): a set held back goes back to the lift that gave it, unless that
    lift was begun since or its sets were set by hand. An older copy keeps both as they are and
    treats the moved set as one the week's need gave; the next change this copy makes settles them.
    The line for a set moved is read from the link, so it is never stored apart from it.
  - The kept session's `previous.physique` (`true`): the change Undo would take back was a save that
    changed the Physique Goal, so Undo reads the week's need on the profile as it stands. Absent
    after any other change; a value this copy cannot read is dropped alone, never the plan kept for
    Undo. An older copy keeps it and puts the need back with the plan, as after any save.
- What the lifter is told of a physique (2026-12-26, `docs/research/physique-clarity.md`) added five optional
  fields, each dropped alone when unreadable, and extended no stored enum. The first four are for words alone: no
  plan, volume or progression reads them. An older copy keeps them all as they are.
  - The plan's `physiqueToday`: what a switch to Balanced would change of the day, in the shape of `physiqueShift`
    below. The day's change is read from it. A plan without it changed nothing.
  - The plan's `physiqueStill`: why the physique changed nothing (`why`, and the `muscles` it is about). A reason of a
    newer copy's is read and said as none.
  - The plan's `physiqueOf`: the muscles the plan was made to give more, as one string, empty with no physique. A plan
    of another choice than the profile's says it was planned before it. One without it is from before this version.
  - The plan's `ownPriorities`: the ranking of the lifter's own goals, for the labels. Without it they read
    `musclePriorities`, as before.
  - The kept session's `constraints.carryAsked`: how much of `carry` the physique the workout was begun for asked, kept
    once another is chosen under way. Without it the need is read for the physique of the profile, as before.
- What a physique delivers (2026-12-24, `docs/research/physique-delivery.md`) added two optional fields,
  each dropped alone when unreadable, and extended no stored enum:
  - The plan's `places`: the slots whose lift gave its place to a muscle the physique names (`slot`, `from`,
    `for`, `sets`, and `to` where the day's own lift takes the sets). A rebuild asks for each of them
    again, and gives back what the changed day cannot spare. Without it the day is laid out as the split
    has it. An older copy keeps the field and its rebuild gives the slot its own lift back.
  - The plan's and the workout's `physiqueShift`: beside the plan the goals alone give the day, each lift's
    working sets (`lifts`: `sets` above 0 where the goals had more, with their `reps` and `rir`) and the
    `minutes`. The choice of the next sessions reads the workout with it undone (`asTheGoalsHadIt`), and a
    rebuild the lifts it keeps (`keptByTheGoals`). It is read afresh at each rebuild. It is no training log:
    volume, records, recovery and progression never read it. A workout without it, or from an older copy, is
    read as it was trained. One with a number no plan holds (over 20 sets, 100 reps or 240 minutes) is
    dropped alone.
- The planning-limits round (2026-12-22) added two optional fields to the record a lift keeps under
  the day's ease (`eased`, and `stopped.record` with it), each dropped alone when unreadable, and
  extended no stored enum: `carried` and `carriedFor`, how many of the record's sets the week's need
  gave and for which muscles, as on the lift itself and read through the same schema. A record
  without them gives its sets back as the lift's own. An older copy keeps the two as they are and
  gives the sets back unmarked, as it always did.

## Save safety

Critical saves go through `putVerified` (`src/core/storage/verifiedSave.ts`): write, read back,
compare structurally, and only then return a receipt (store, id, verifiedAt, bytes). If the
read-back differs, the previous record is restored and a `SaveVerificationError` is thrown, so
the app never reports a save that did not land. The last receipt is visible under Settings, Your
data, Storage and save check.

## Backup and restore

- Export builds an exact snapshot and hands the user a JSON file; nothing leaves the device.
- Import parses and validates the file, shows a preview (exported date, app version, profile
  goal, place and workout counts, newer-version warning), and only applies on confirmation.
- Restore snapshots the current stores first, writes every record with verification, and rolls
  the snapshot back if any write fails. The pre-import data is never lost.

## What never goes to GitHub

Real profiles, exports, and history, the cloud copy's token, and a membership barcode. The repository holds only source
code, blank defaults, and synthetic demo data; `scripts/privacy-scan.mjs` enforces it, including
a rule against JWT-shaped tokens anywhere and against any libSQL host in the bundle other than the
owner's own database URL.
