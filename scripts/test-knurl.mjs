// The Knurl look (docs/reports/knurl-look.md) lays some screens out differently: the same controls,
// in other places. The tests that draw a screen run in Classic with the rest of the suite, and again
// here in Knurl, so a part missing from either look fails. A look that does not take fails the run
// too: src/core/look/knurlRun.test.tsx reads it off the page.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vitest = path.join(root, 'node_modules', 'vitest', 'vitest.mjs');

console.log('\nThe screens in Knurl:');
const run = spawnSync(
  process.execPath,
  [vitest, 'run', '.test.tsx', 'src/core/look', ...process.argv.slice(2)],
  { cwd: root, env: { ...process.env, WC_TEST_LOOK: 'knurl' }, stdio: 'inherit' },
);
process.exit(run.status ?? 1);
