// Maintenance 28, item 1: the day rules read the device's zone, so a runner in UTC cannot tell a rule
// on the device's days from one on UTC days. Their tests run again here, in a zone behind UTC and in
// one far ahead of it. A zone that does not take fails the run; it never passes it.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vitest = path.join(root, 'node_modules', 'vitest', 'vitest.mjs');

/** Each zone, with its offset at noon on 10 September 2026 as `getTimezoneOffset` gives it. */
const ZONES = [
  { zone: 'America/New_York', offset: 240 },
  { zone: 'Pacific/Kiritimati', offset: -840 },
];

/** The tests of the day rules. */
const FILES = [
  'src/core/time/localDays.test.ts',
  'src/features/today/useTodayWorkout.localDay.test.tsx',
  'src/engine/planning/deload.test.ts',
  'src/engine/planning/weekModel.test.ts',
  'src/engine/planning/weekModel.realLengths.test.ts',
  'src/engine/planning/expectedLengths.test.ts',
  'src/core/state/secondRebuiltPastMidnight.store.test.ts',
  'src/core/state/checkInCarried.store.test.ts',
  'src/engine/readiness/checkInPastMidnight.test.ts',
  // Item 48: Life Mirror read from 04:00 on this device's day, and its readings against the
  // lifter's own of the four weeks before today.
  'src/core/state/lifeMirror.store.test.ts',
  'src/features/today/lifeMirrorScreens.screens.test.tsx',
  'src/engine/readiness/lifeMirror.test.ts',
  // Maintenance 36: the schedule watch's easier days, counted on this device's calendar.
  'src/engine/planning/scheduleWatch.test.ts',
  // The week read by its days, and the legs' sets in any seven: calendar days on this device, over a
  // clock change too.
  'src/engine/volume/lastDays.test.ts',
  'src/engine/volume/weekReading.test.ts',
  'src/engine/volume/legWeek.test.ts',
  // The coach's week on a workout under way over midnight: the day it was begun.
  'src/features/coach/coachWeek.test.ts',
  // The days a catch-up is offered on, the fourteenth after the last workout among them.
  'src/engine/planning/catchUpDay.test.ts',
  // The Physique Goal's weeks: read to the hour, as the app then read the last seven days, nine
  // weeks that crossed New York's clock change passed there and failed in UTC, on CI.
  'src/engine/workoutGenerator/physiqueSession.test.ts',
  // What the app learns of its lifter: the weeks and weekdays trained, and how long a change has been
  // made, by the lifter's own days.
  'src/engine/planning/attendance.test.ts',
  'src/engine/planning/turnedAway.test.ts',
  'src/engine/progression/ownSettings.test.ts',
  'src/engine/strategy/plateau.test.ts',
];

for (const { zone, offset } of ZONES) {
  const env = { ...process.env, TZ: zone };
  const probe = spawnSync(
    process.execPath,
    ['-e', 'process.stdout.write(String(new Date(2026, 8, 10, 12).getTimezoneOffset()))'],
    { env, encoding: 'utf8' },
  );
  if (probe.stdout !== String(offset)) {
    console.error(`The zone ${zone} did not take: offset ${probe.stdout || probe.stderr}.`);
    process.exit(1);
  }
  console.log(`\nThe day rules in ${zone}:`);
  const run = spawnSync(process.execPath, [vitest, 'run', ...FILES], {
    cwd: root,
    env,
    stdio: 'inherit',
  });
  if (run.status !== 0) process.exit(run.status ?? 1);
}
