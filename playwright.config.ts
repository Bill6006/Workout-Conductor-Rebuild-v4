import { defineConfig, devices } from '@playwright/test';

/**
 * Browser and mobile tests run against the production build served by
 * `vite preview` under the GitHub Pages subpath, so what is tested is what ships.
 *
 * Service workers are blocked in the parallel smoke projects: many contexts
 * installing the same worker on one origin stall each other's asset fetches in
 * Chromium, which is a test artifact rather than a product behaviour. PWA
 * behaviour (install, control after reload, offline shell) is verified in the
 * dedicated `pwa` project, which runs serially after the smoke projects.
 *
 * Two workers everywhere: more parallel Chromium contexts destabilised the
 * browser on the development machine, and CI runs two as well.
 */

const REPO_NAME = 'Workout-Conductor-Rebuild-v4';
const base = process.env.VITE_BASE_PATH ?? `/${REPO_NAME}/`;
const port = 4173;
// 127.0.0.1 on purpose: "localhost" resolves to both loopback stacks and the
// preview server binds only one of them, which made the browser's first
// connection attempt stall on Windows. The preview script binds the same host.
const localURL = `http://127.0.0.1:${port}${base}`;

/**
 * Set E2E_BASE_URL to run the same suite against a deployed build, for example
 * the permanent GitHub Pages URL after a deploy. No local server is started then.
 */
const deployedURL = process.env.E2E_BASE_URL;
const baseURL = deployedURL ?? localURL;

/**
 * The app wears Knurl until the lifter chooses (docs/reports/knurl-look.md), so the suite sees
 * Knurl. In Classic the setting is saved before the first page opens: the `classic` project runs the
 * main paths there, and E2E_LOOK=classic runs every test there.
 */
const classicLook = {
  cookies: [],
  origins: [baseURL, `http://127.0.0.1:4175${base}`].map((url) => ({
    origin: new URL(url).origin,
    localStorage: [
      {
        name: 'wc.v1.settings',
        value: JSON.stringify({
          schemaVersion: 1,
          onboardingCompletedAt: null,
          lastExportAt: null,
          lastImportAt: null,
          look: 'classic',
        }),
      },
    ],
  })),
};
const allClassic = process.env.E2E_LOOK === 'classic';

const pixel7 = { ...devices['Pixel 7'], deviceScaleFactor: 2 };
const smokeSpecs =
  /(smoke|onboarding|library|duration|recalibration|activeWorkout|startingLoads|coachRound|sessionPolish|cloud|cloudSetup|cloudRecovery|loggerFixes|loadingRound|plates|sessionContext|alerts|maxAndWeights|styles|timing|sessionReopen|barcode|storage|midWorkout|swaps|bodyweight|roundF|roundG|roundH|roundI|roundIPhone|roundK|roundL|roundM|holdAndPain|coachAndHints|coach|progress|media|howTo|dataSafety|a11y|zoom|screenshots|physiqueGoal|planningLimits|standInSets|knurlLook|knurlDials)\.spec\.ts/;
const classicSpecs = /(smoke|activeWorkout|recalibration|plates|a11y|zoom)\.spec\.ts/;
const pwaSpecs = /pwa\.spec\.ts/;
/**
 * The installed app moving to a new release (Maintenance 25): two real builds served one at a
 * time on their own origin by scripts/pwa-update-server.mjs, so a release can be "deployed" under
 * a running app. Only against the local builds: a deployed site cannot be switched.
 */
const pwaUpdateSpecs = /pwaUpdate\.spec\.ts/;
const pwaUpdatePort = 4175;
const pwaUpdateURL = `http://127.0.0.1:${pwaUpdatePort}${base}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 2,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  timeout: 30_000,
  expect: { timeout: 5_000 },
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    serviceWorkers: 'block',
    ...(allClassic ? { storageState: classicLook } : {}),
  },
  projects: [
    {
      name: 'android-412',
      testMatch: smokeSpecs,
      use: pixel7,
    },
    {
      name: 'android-360',
      testMatch: smokeSpecs,
      // 1x is enough for the narrow-width layout check and keeps evidence files small.
      use: { ...pixel7, viewport: { width: 360, height: 800 }, deviceScaleFactor: 1 },
    },
    {
      name: 'desktop',
      testMatch: smokeSpecs,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'classic',
      testMatch: classicSpecs,
      use: { ...pixel7, storageState: classicLook },
    },
    {
      name: 'pwa',
      testMatch: pwaSpecs,
      dependencies: ['android-412', 'android-360', 'desktop', 'classic'],
      use: { ...pixel7, serviceWorkers: 'allow' },
    },
    {
      name: 'pwa-update',
      testMatch: pwaUpdateSpecs,
      dependencies: ['pwa'],
      use: { ...pixel7, serviceWorkers: 'allow', baseURL: pwaUpdateURL },
    },
  ],
  webServer: deployedURL
    ? undefined
    : [
        {
          command: 'npm run preview',
          url: localURL,
          reuseExistingServer: !process.env.CI,
          timeout: 60_000,
        },
        {
          // Builds its two releases on first use, inside the update test.
          command: 'node scripts/pwa-update-server.mjs',
          port: pwaUpdatePort,
          reuseExistingServer: !process.env.CI,
          timeout: 60_000,
        },
      ],
});
