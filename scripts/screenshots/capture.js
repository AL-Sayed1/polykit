'use strict';

// Dev-only: runs the real app in a real window against the E2E mock portals, with a temporary data folder
// full of fictional demo data, and saves screenshots. Nothing here touches your own PolyKit data.
//
//   node scripts/screenshots/capture.js                    every shot into images/
//   node scripts/screenshots/capture.js --out=DIR a b      only shots "a" and "b" into DIR
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const args = process.argv.slice(2);
const outDir = path.resolve(ROOT, args.find((a) => a.startsWith('--out='))?.slice(6) || 'images');
const only = args.filter((a) => !a.startsWith('--'));

async function main() {
  const { createHermeticEnv } = require('../../tests/e2e/helpers/testEnv');
  const { createMockPortalSuite } = require('../../tests/e2e/helpers/mockServers');
  const { STUDENT, CLASS_SCHEDULE } = require('../../tests/e2e/fixtures/syntheticData');
  const suite = await createMockPortalSuite();
  const env = createHermeticEnv({ prefix: 'polykit-shots-' });
  try {
    env.seedConfig({
      theme: 'dark',
      moodle: {
        base_url: suite.urls.moodle,
        token: STUDENT.moodleToken,
        user_info: { userid: STUDENT.moodleUserId, username: STUDENT.id.toLowerCase(), fullname: STUDENT.fullName },
      },
      notifier: { enabled: false },
    });
    env.seedSharedData({ schedule: CLASS_SCHEDULE });
    require('./demoData').seed(env.dataDir);
    fs.mkdirSync(outDir, { recursive: true });
    // POLYKIT_SHOTS_ADDONS=../polykit-moodle-addon,... installs those addon folders (the Moodle picture needs its addon).
    for (const dir of (process.env.POLYKIT_SHOTS_ADDONS || '').split(',').filter(Boolean)) {
      const { buildPackage } = require('../../src/services/addonPackage');
      const staged = path.join(env.dataDir, 'addons', '.staged');
      fs.mkdirSync(staged, { recursive: true });
      fs.writeFileSync(path.join(staged, `${path.basename(path.resolve(dir))}.pkaddon`), buildPackage(path.resolve(dir)));
    }

    const childEnv = env.getChildEnv({
      POLYKIT_SMOKE_MODE: '1', // no tray, notifications or watchers
      POLYKIT_KIP_PET: '1',
      POLYKIT_MOCK_REWRITE_MAP: JSON.stringify(suite.rewriteMap),
      POLYKIT_SHOTS_OUT: outDir,
      POLYKIT_SHOTS_MOODLE: JSON.stringify({ baseUrl: suite.urls.moodle, token: STUDENT.moodleToken }), // the mock portal
      POLYKIT_SHOTS_ONLY: only.join(','),
    });
    delete childEnv.ELECTRON_RUN_AS_NODE;
    const code = await new Promise((resolve, reject) => {
      const child = spawn(require('electron'), [path.join(__dirname, 'app.js')], { cwd: ROOT, env: childEnv, stdio: 'inherit' });
      child.on('error', reject);
      child.on('exit', resolve);
    });
    process.exitCode = code || 0;
  } finally {
    env.cleanup();
    await suite.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
