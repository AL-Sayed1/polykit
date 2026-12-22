'use strict';

// Installing a downloaded update on macOS with Electron's own updater (Squirrel.Mac).
// Squirrel only takes updates from a web address, so the .zip PolyKit has already checked is served to it once from
// this computer, under a random address. Squirrel refuses an app that is not signed like the running one (the same
// "PolyKit Self-Signed" certificate; Apple's paid one is not needed), swaps the app after PolyKit quits, opens it
// again, and puts the old one back if the swap fails.

const fs = require('fs');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const PLIST = 'PolyKit.app/Contents/Info.plist';
const PREPARE_MS = 5 * 60 * 1000; // unpacking and checking the signature of a few hundred MB on a slow disk

/** The .app folder a Mac program runs from, or ''. */
function appBundle(execPath) {
  return /^(.+\.app)\/Contents\/MacOS\/[^/]+$/.exec(String(execPath || ''))?.[1] || '';
}

/** Whether PolyKit may replace itself: not when it runs from the DMG or belongs to another account. */
function canReplace(execPath) {
  const bundle = appBundle(execPath);
  if (!bundle) return false;
  try {
    fs.accessSync(path.posix.dirname(bundle), fs.constants.W_OK);
    fs.accessSync(bundle, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function run(file, args, input) {
  return new Promise((resolve, reject) => {
    const child = execFile(file, args, { encoding: 'buffer', maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => (err ? reject(err) : resolve(stdout)));
    if (input) child.stdin.end(input);
  });
}

/** The oldest macOS the app inside an update runs on, such as '12.0', or '' when it does not say. */
async function minimumSystem(zip) {
  const plist = await run('/usr/bin/unzip', ['-p', zip, PLIST]);
  const xml = String(await run('/usr/bin/plutil', ['-convert', 'xml1', '-o', '-', '-'], plist));
  return /<key>LSMinimumSystemVersion<\/key>\s*<string>([\d.]+)<\/string>/.exec(xml)?.[1] || '';
}

/** Serves `file` to Squirrel at an address only this process knows. */
async function serve(file, version) {
  const secret = crypto.randomBytes(32).toString('hex');
  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === `/${secret}/feed`) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ url: `${base()}/update.zip`, name: version }));
    } else if (req.method === 'GET' && req.url === `/${secret}/update.zip`) {
      res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': fs.statSync(file).size });
      fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  const base = () => `http://127.0.0.1:${server.address().port}/${secret}`;
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return { feed: `${base()}/feed`, close: () => { server.close(); server.closeAllConnections?.(); } };
}

/** Has Squirrel unpack and check the update. Resolves once autoUpdater.quitAndInstall() can put it in place. */
async function prepare({ autoUpdater, file, version, timeoutMs = PREPARE_MS }) {
  const source = await serve(file, version);
  let timer = null;
  const events = {};
  try {
    await new Promise((resolve, reject) => {
      events['update-downloaded'] = () => resolve();
      events['update-not-available'] = () => reject(new Error('macOS did not accept the update.'));
      events.error = (err) => reject(err instanceof Error ? err : new Error(String(err)));
      for (const [name, fn] of Object.entries(events)) autoUpdater.on(name, fn);
      timer = setTimeout(() => reject(new Error('macOS took too long to check the update.')), timeoutMs);
      autoUpdater.setFeedURL({ url: source.feed });
      autoUpdater.checkForUpdates();
    });
  } finally {
    clearTimeout(timer);
    for (const [name, fn] of Object.entries(events)) if (name !== 'error') autoUpdater.removeListener(name, fn);
    source.close(); // the 'error' listener stays: an 'error' event nobody listens to would stop PolyKit
  }
}

module.exports = { appBundle, canReplace, minimumSystem, prepare };
