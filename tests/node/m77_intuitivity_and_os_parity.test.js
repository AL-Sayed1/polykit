'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const Platform = require('../../src/shared/platform');
const { buildTopbarMenuTemplate } = require('../../src/main/topbar');
const { readSourceGroup } = require('../shared/sourceTree');

const ROOT = path.resolve(__dirname, '../..');

test('Platform OS-aware file manager and delete key helpers cover darwin, win32, and linux', () => {
  assert.equal(Platform.fileManagerName('darwin'), 'Finder');
  assert.equal(Platform.fileManagerName('win32'), 'File Explorer');
  assert.equal(Platform.fileManagerName('linux'), 'Files');

  assert.equal(Platform.revealInFolderLabel('darwin'), 'Reveal in Finder');
  assert.equal(Platform.revealInFolderLabel('win32'), 'Show in File Explorer');
  assert.equal(Platform.revealInFolderLabel('linux'), 'Show in Files');

  assert.equal(Platform.deleteKeyName('darwin'), 'Delete');
  assert.equal(Platform.deleteKeyName('win32'), 'Backspace');
  assert.equal(Platform.deleteKeyName('linux'), 'Backspace');
});

test('Renderer HTML and help content avoid hedged Ctrl/Cmd, (Win/Mac), and PC-only copy', () => {
  const html = readSourceGroup('html');
  assert.doesNotMatch(html, /Ctrl\/Cmd/, 'index.html should use data-title-tpl instead of Ctrl/Cmd');
  assert.doesNotMatch(html, /on your PC/i, 'index.html should say "on this computer" rather than "on your PC"');
  assert.doesNotMatch(html, /macOS Topbar Menu Bar/, 'index.html should use concise "Menu Bar Item"');

  const pagesDir = path.join(ROOT, 'src/renderer/features/help/pages');
  const helpContentSrc = fs.readdirSync(pagesDir).map((f) => fs.readFileSync(path.join(pagesDir, f), 'utf8')).join('\n');
  assert.doesNotMatch(helpContentSrc, /\(Win\/Mac\)|Win\/Mac Background|Ctrl\/Cmd/, 'help docs pages should use OS-aware copy');

  const kipDataSrc = fs.readFileSync(path.join(ROOT, 'src/renderer/kip/data.js'), 'utf8');
  assert.doesNotMatch(kipDataSrc, /'Sticky note: Ctrl\+K|'Sticky note: Press Ctrl\+Shift\+P|'Sticky note: You can Ctrl\+Click/, 'kip/data.js sticky notes should format shortcuts per OS');
});

test('macOS topbar menu exposes Pomodoro Timer and dynamic Kip Pop Out / Dock Back toggle', () => {
  let pomoOpened = 0;
  let kipToggled = 0;
  const tplDocked = buildTopbarMenuTemplate(null, {
    openPomodoro: () => { pomoOpened += 1; },
    toggleKip: () => { kipToggled += 1; },
    isKipOut: () => false,
  });
  const pomoItem = tplDocked.find((i) => i.label === 'Pomodoro Timer');
  const popItem = tplDocked.find((i) => i.label === 'Pop Out Kip');
  assert.ok(pomoItem, 'Pomodoro Timer should be in topbar menu');
  assert.ok(popItem, 'Pop Out Kip should show when Kip is docked');
  pomoItem.click();
  popItem.click();
  assert.equal(pomoOpened, 1);
  assert.equal(kipToggled, 1);

  const tplOut = buildTopbarMenuTemplate(null, { isKipOut: () => true });
  assert.ok(tplOut.some((i) => i.label === 'Dock Kip Back'), 'Dock Kip Back should show when Kip is popped out');
});

test('Phase 3 daily-flow UI contracts: Calendar primary +New Task, Notes input, single Start Focus CTA', () => {
  const html = readSourceGroup('html');
  assert.ok(html.includes('id="btn-cal-new-task"'), 'Calendar should have primary + New Task button');
  assert.ok(html.includes('id="task-notes-input"'), 'New Task modal should include optional Notes input');
  assert.ok(html.includes('id="btn-dash-refresh-timetable"'), 'Timetable menu should offer direct Refresh Timetable');
  assert.ok(html.includes('<div class="nav-section-label">Web Links</div>'), 'External sidebar section should be labeled Web Links');
  assert.ok(html.includes('id="btn-pomo-start"') && html.includes('class="btn btn-primary btn-sm hidden" id="btn-pomo-start"'), 'Duplicate dial Start Focus button stays hidden while footer Start Focus remains primary');
  assert.ok(html.includes('id="btn-pomo-footer-start"'), 'Footer Start Focus CTA remains present');

  const pomoWidgetSrc = fs.readFileSync(path.join(ROOT, 'src/renderer/features/today/widgets/pomodoro.js'), 'utf8');
  assert.doesNotMatch(pomoWidgetSrc, /\bpkRoot\b/, 'today/widgets/pomodoro.js must reference its IIFE parameter `root`, not `pkRoot`');
});
