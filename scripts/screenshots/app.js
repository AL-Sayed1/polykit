'use strict';

// Electron side of capture.js: boots PolyKit, runs the shot list and saves PNGs.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app } = require('electron');
const { installFetchRewriter } = require('../../tests/e2e/helpers/fetchRewriter');
const { shots } = require('./shots');

const ROOT = path.resolve(__dirname, '..', '..');
const out = process.env.POLYKIT_SHOTS_OUT;
const only = (process.env.POLYKIT_SHOTS_ONLY || '').split(',').filter(Boolean);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

app.setPath('userData', process.env.POLYKIT_ELECTRON_USER_DATA);
app.commandLine.appendSwitch('force-device-scale-factor', '1.25');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion'); // Windows stops drawing a covered window, and capturePage fails
installFetchRewriter(JSON.parse(process.env.POLYKIT_MOCK_REWRITE_MAP), { blockExternal: true });

// Nothing on screen may carry this computer's user name, temp folders or a token.
const MASK = `(() => {
  const swaps = ${JSON.stringify([
    [os.tmpdir(), 'C:\\Users\\student\\AppData'],
    [os.homedir(), 'C:\\Users\\student'],
    [os.userInfo().username, 'student'],
  ])};
  const clean = (s) => swaps.reduce((v, [a, b]) => v.split(a).join(b).split(a.split('\\\\').join('/')).join(b), s)
    .replace(/(Bearer |token=|"token": ")[A-Za-z0-9._-]{8,}/g, '$1••••••••');
  const scrub = () => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const v = clean(walker.currentNode.nodeValue);
      if (v !== walker.currentNode.nodeValue) walker.currentNode.nodeValue = v;
    }
    for (const el of document.querySelectorAll('input, textarea')) if (clean(el.value) !== el.value) el.value = clean(el.value);
  };
  scrub();
  // Views that redraw themselves are masked again before the next frame.
  window.__pkMask ||= new MutationObserver(scrub);
  window.__pkMask.observe(document.body, { subtree: true, childList: true, characterData: true });
  const seen = [document.body.innerText, ...[...document.querySelectorAll('input, textarea')].map((e) => e.value)].join(' ');
  return !seen.toLowerCase().includes(${JSON.stringify(os.userInfo().username.toLowerCase())});
})()`;

const windows = [];
app.on('browser-window-created', (_, win) => windows.push(win));

async function run() {
  const main = windows[0];
  const js = (code, win = main) => win.webContents.executeJavaScript(code, true);
  const reload = () => new Promise((resolve) => {
    main.webContents.once('did-finish-load', resolve);
    main.reload();
  });
  const pet = () => windows.find((w) => !w.isDestroyed() && w.webContents.getURL().includes('kipPet.html'));
  const save = async (name, win, rect) => {
    const image = await win.webContents.capturePage(rect);
    fs.writeFileSync(path.join(out, `${name}.png`), image.toPNG());
    console.log(`[shots] ${name}.png ${image.getSize().width}x${image.getSize().height}`);
  };

  // POLYKIT_SHOTS_SIZE=2048x1088 checks a layout at another window size; the README shots use 1440x900.
  const [w, h] = (process.env.POLYKIT_SHOTS_SIZE || '1440x900').split('x').map(Number);
  main.setContentSize(w || 1440, h || 900);
  main.center();
  await wait(2500);
  for (const shot of shots) {
    if (only.length && !only.includes(shot.name)) continue;
    // Every shot starts from a fresh page, so none depends on the one before it.
    await js(`localStorage.removeItem('polykit_pomodoro_runtime_v1')`);
    if (shot.before) await js(shot.before);
    await reload();
    await wait(2500);
    if (shot.run) {
      await js(`(async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const el = (id) => document.getElementById(id);
        const q = (s) => document.querySelector(s);
        const nav = async (view) => { q('[data-nav="' + view + '"]').click(); await wait(1800); };
        ${shot.run}
      })()`);
    }
    await wait(shot.wait ?? 700);
    const assertMasked = async () => {
      if (!(await js(MASK))) throw new Error(`${shot.name}: this computer's user name is still on screen`);
    };
    await assertMasked();
    await wait(500); // capturePage returns the last painted frame, so let the masked one paint
    if (shot.pet) {
      await shot.pet({ js, wait, pet, save: (name) => save(name, pet()) });
      await js('window.polykit.kipPet.dockBack()');
    } else {
      const rect = shot.clip && (await js(`(() => { const r = document.querySelector(${JSON.stringify(shot.clip)}).getBoundingClientRect(); return { x: Math.floor(r.x), y: Math.floor(r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) }; })()`));
      await save(shot.name, main, rect || undefined);
      await assertMasked();
    }
  }
}

app.whenReady().then(async () => {
  try {
    for (let i = 0; i < 50 && !windows.length; i += 1) await wait(100);
    await new Promise((resolve) => (windows[0].webContents.isLoading() ? windows[0].webContents.once('did-finish-load', resolve) : resolve()));
    await run();
    app.exit(0);
  } catch (err) {
    console.error(err);
    app.exit(1);
  }
});

require(path.join(ROOT, 'src', 'main', 'main.js'));
