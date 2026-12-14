const fs = require('fs');
const shortcuts = require('../shared/shortcuts');

const MAX_TOPBAR_TITLE_LEN = 60;

function truncateLabel(text, maxLen = MAX_TOPBAR_TITLE_LEN) {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'PolyKit';
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

function cleanPart(val) {
  if (val === null || val === undefined) return '';
  const s = String(val).trim();
  if (!s || s === 'undefined' || s === 'null') return '';
  return s;
}

function formatNextClass(nextClass) {
  if (!nextClass || typeof nextClass !== 'object') return '';
  const label = cleanPart(nextClass.label);
  if (label) return label;

  const course = cleanPart(nextClass.course);
  const time = cleanPart(nextClass.time);
  const location = cleanPart(nextClass.location);
  const parts = [course, time].filter(Boolean);
  if (!parts.length && location) parts.push(location);
  return parts.join(' · ');
}

function formatNextDeadline(nextDeadline) {
  if (!nextDeadline || typeof nextDeadline !== 'object') return '';
  const label = cleanPart(nextDeadline.label);
  if (label) return label;

  const title = cleanPart(nextDeadline.title || nextDeadline.name);
  if (!title) return '';
  const hrs = nextDeadline.hoursLeft ?? nextDeadline.hours_left;
  if (typeof hrs === 'number' && Number.isFinite(hrs)) {
    const rounded = hrs < 24 ? `${hrs.toFixed(1)}h` : `${Math.round(hrs / 24)}d`;
    return `${title} (${rounded})`;
  }
  return title;
}

function formatTopbarTitle(summary) {
  if (!summary || typeof summary !== 'object') return 'PolyKit';
  if (summary.show_next_event === false) return 'PolyKit';

  const classText = formatNextClass(summary.nextClass);
  if (classText) return truncateLabel(classText);

  const deadlineText = formatNextDeadline(summary.nextDeadline);
  if (deadlineText) return truncateLabel(deadlineText);

  return 'PolyKit';
}

function pickAction(actions, ...keys) {
  if (!actions || typeof actions !== 'object') return () => {};
  for (const k of keys) {
    if (typeof actions[k] === 'function') return actions[k];
  }
  return () => {};
}

/** Menu items that addons added (src/main/addonHost.js → api.menu.add). */
function addonMenuItems(actions, where) {
  let items = [];
  try {
    items = typeof actions?.addonMenuItems === 'function' ? actions.addonMenuItems() : [];
  } catch {
    items = [];
  }
  return (Array.isArray(items) ? items : []).filter(
    (it) =>
      it &&
      typeof it.label === 'string' &&
      (it.where === where || it.where === 'both' || (!it.where && where === 'tray')) &&
      ((typeof it.view === 'string' && /^[a-z][a-z0-9-]{0,40}$/.test(it.view)) || (typeof it.url === 'string' && /^https:\/\//i.test(it.url)))
  );
}

function buildTopbarMenuTemplate(summary = null, actions = {}) {
  const openApp = pickAction(actions, 'openApp', 'onOpenApp');
  const navigate = pickAction(actions, 'navigate', 'onNavigate');
  const refreshPortals = pickAction(actions, 'refreshPortals', 'onRefresh');
  const openPomodoro = pickAction(actions, 'openPomodoro', 'onPomodoro');
  const toggleKip = pickAction(actions, 'toggleKip', 'onToggleKip');
  const kipOut = Boolean(actions?.isKipOut?.());
  const openExternalLink = pickAction(actions, 'openExternalLink');
  const addonItems = addonMenuItems(actions, 'tray');
  const toggleGlobalShortcutsPaused = pickAction(actions, 'toggleGlobalShortcutsPaused');
  const globalShortcutsPaused = Boolean(actions?.isGlobalShortcutsPaused?.());
  const quit = pickAction(actions, 'quit', 'onQuit');

  const tpl = [];
  const nextClassText = summary ? formatNextClass(summary.nextClass) : '';
  const nextDeadlineText = summary ? formatNextDeadline(summary.nextDeadline) : '';

  if (nextClassText) {
    tpl.push({ label: truncateLabel(`Next Class: ${nextClassText}`, 72), enabled: false });
  }
  if (nextDeadlineText) {
    tpl.push({ label: truncateLabel(`Due Next: ${nextDeadlineText}`, 72), enabled: false });
  }
  if (tpl.length) {
    tpl.push({ type: 'separator' });
  }

  tpl.push(
    { label: 'Open PolyKit', click: () => openApp() },
    { type: 'separator' },
    { label: 'Today / Schedule', click: () => navigate('dashboard') },
    ...addonItems.filter((it) => it.view).map((it) => ({ label: it.label, click: () => navigate(it.view) })),
    { label: 'Settings', click: () => navigate('settings') },
    { type: 'separator' },
    { label: 'Refresh Portals', click: () => refreshPortals() },
    { label: 'Pomodoro Timer', click: () => openPomodoro() },
    { label: kipOut ? 'Dock Kip Back' : 'Pop Out Kip', click: () => toggleKip() },
    ...addonItems.filter((it) => it.url).map((it) => ({ label: it.label, click: () => openExternalLink(it.url) })),
    { type: 'separator' },
    {
      label: 'Pause Global Shortcuts',
      type: 'checkbox',
      checked: globalShortcutsPaused,
      click: () => toggleGlobalShortcutsPaused(),
    },
    { type: 'separator' },
    { label: 'Quit', click: () => quit() }
  );

  return tpl;
}

/** The addon shortcut that opens an addon menu item's page, so the menu shows the same keys as Settings. */
function addonViewAction(it) {
  const a = shortcuts.ACTIONS.find((x) => x.addonId && x.addonId === it.addonId && x.view === it.view);
  return a ? a.id : '';
}

/** Built-in View menu entries with addon pages placed after the page their `after` names, or at the end. */
function withAddonViews(builtIn, addonItems, toItem) {
  const out = builtIn.map(([id, entry]) => ({ id, entry }));
  for (const it of addonItems) {
    const at = it.after ? out.findIndex((e) => e.id === it.after) : -1;
    let pos = at < 0 ? out.length : at + 1;
    while (pos < out.length && out[pos].after === it.after && it.after) pos += 1;
    out.splice(pos, 0, { id: it.view, after: it.after, entry: toItem(it) });
  }
  return out.map((e) => e.entry);
}

// `bindings` are the user's shortcuts (actionId → accelerator); the registry defaults apply when none are given.
function buildApplicationMenuTemplate(actions = {}, bindings = shortcuts.resolveBindings({}, process.platform)) {
  const navigate = pickAction(actions, 'navigate', 'onNavigate');
  const refreshPortals = pickAction(actions, 'refreshPortals', 'onRefresh');
  const openPomodoro = pickAction(actions, 'openPomodoro', 'onPomodoro');
  const run = pickAction(actions, 'runShortcut');
  const isMac = process.platform === 'darwin';
  const item = (label, id, click) => {
    const accelerator = shortcuts.toElectron(bindings[id], process.platform);
    return accelerator ? { label, accelerator, click } : { label, click };
  };
  const view = (label, id) => item(label, `view.${id}`, () => navigate(id));
  const kipMenu = pickAction(actions, 'kipMenu', 'onKipMenu');
  const kipMenuItem = item('Kip Quick Actions', 'kip.menu', () => kipMenu());
  const tuckKip = pickAction(actions, 'tuckKip', 'onTuckKip');
  const tuckItem = item('Tuck Kip Away', 'kip.tuck', () => tuckKip());
  const toggleKip = pickAction(actions, 'toggleKip', 'onToggleKip');
  const kipItem = item('Pop Out or Dock Kip', 'kip.toggle', () => toggleKip());

  const appSubmenu = [
    { role: 'about', label: 'About PolyKit' },
    { type: 'separator' },
    view('Settings…', 'settings'),
    { type: 'separator' },
  ];
  if (isMac) {
    appSubmenu.push(
      { role: 'services' },
      { type: 'separator' },
      { role: 'hide' },
      { role: 'hideOthers' },
      { role: 'unhide' },
      { type: 'separator' }
    );
  }
  // The system's own quit, whatever asks for it; main.js decides whether PolyKit keeps running.
  appSubmenu.push({ role: 'quit', label: 'Quit PolyKit' });

  return [
    {
      label: 'PolyKit',
      submenu: appSubmenu,
    },
    {
      label: 'File',
      submenu: [
        item('Refresh Portals', 'general.refresh', () => refreshPortals()),
        item('Sync All Portals', 'general.sync', () => refreshPortals()),
        item('Pomodoro Timer', 'study.pomodoro', () => openPomodoro()),
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        ...withAddonViews(
          [
            ['dashboard', view('Today', 'dashboard')],
            ['tasks', view('Tasks', 'tasks')],
            ['calendar', view('Calendar', 'calendar')],
            ['moodle', view('Moodle Hub', 'moodle')],
            ['study', view('Study Hub', 'study')],
            ['ide', view('AI Integration & MCP', 'ide')],
          ],
          addonMenuItems(actions, 'view').filter((it) => it.view),
          (it) => item(it.label, addonViewAction(it), () => navigate(it.view))
        ),
        { type: 'separator' },
        view('Help & Guide', 'help'),
        { type: 'separator' },
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        item('Actual Size', 'nav.zoomReset', () => run('nav.zoomReset')),
        item('Zoom In', 'nav.zoomIn', () => run('nav.zoomIn')),
        item('Zoom Out', 'nav.zoomOut', () => run('nav.zoomOut')),
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: isMac
        ? [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, kipItem, kipMenuItem, tuckItem, { type: 'separator' }, { role: 'front' }]
        : [{ role: 'minimize' }, { role: 'close' }, { type: 'separator' }, kipItem, kipMenuItem, tuckItem],
    },
  ];
}

function loadTrayImage(nativeImage, iconPath) {
  if (!nativeImage) return null;
  try {
    if (iconPath && fs.existsSync(iconPath)) {
      const img = nativeImage.createFromPath(iconPath);
      if (img && (typeof img.isEmpty !== 'function' || !img.isEmpty())) {
        if (typeof img.setTemplateImage === 'function') {
          img.setTemplateImage(true);
        }
        return img;
      }
    }
  } catch {
    // Fall back to empty template image
  }
  return typeof nativeImage.createEmpty === 'function' ? nativeImage.createEmpty() : null;
}

function createTopbarManager({
  app,
  Tray,
  Menu,
  nativeImage,
  iconPath = '',
  enabled = true,
  onAction = () => {},
  getBindings,
  isKipOut = () => false,
  isGlobalShortcutsPaused = () => false,
  getAddonMenuItems = () => [],
} = {}) {
  const isMac = process.platform === 'darwin';
  let tray = null;
  let isEnabled = Boolean(enabled);
  let lastSummary = { show_next_event: true };

  const actions = {
    openApp: () => onAction('openApp'),
    navigate: (view) => onAction('navigate', view),
    refreshPortals: () => onAction('refreshPortals'),
    openPomodoro: () => onAction('openPomodoro'),
    toggleKip: () => onAction('toggleKip'),
    isKipOut: () => Boolean(isKipOut()),
    kipMenu: () => onAction('kipMenu'),
    tuckKip: () => onAction('tuckKip'),
    runShortcut: (id) => onAction('runShortcut', id),
    toggleGlobalShortcutsPaused: () => onAction('toggleGlobalShortcutsPaused'),
    isGlobalShortcutsPaused: () => Boolean(isGlobalShortcutsPaused()),
    openExternalLink: (url) => onAction('openExternalLink', url),
    addonMenuItems: () => getAddonMenuItems(),
    quit: () => {
      if (typeof onAction === 'function') onAction('quit');
      if (app && typeof app.quit === 'function') app.quit();
    },
  };

  if (!isMac) {
    return {
      isSupported: false,
      updateSummary() {},
      refreshMenu() {},
      setRecording() {},
      setEnabled(next) {
        isEnabled = Boolean(next);
      },
      destroy() {},
      getTray() {
        return null;
      },
    };
  }

  let recording = false;

  function applyAppMenu() {
    if (Menu && typeof Menu.buildFromTemplate === 'function' && typeof Menu.setApplicationMenu === 'function') {
      // While Settings records a combination the menu holds no shortcuts, so the window sees the keys.
      const bindings = recording ? {} : getBindings?.();
      const appMenu = Menu.buildFromTemplate(buildApplicationMenuTemplate(actions, bindings));
      Menu.setApplicationMenu(appMenu);
    }
  }

  function ensureTray() {
    if (!isEnabled || tray || !Tray) return tray;
    const img = loadTrayImage(nativeImage, iconPath);
    tray = new Tray(img);
    if (typeof tray.setToolTip === 'function') {
      tray.setToolTip('PolyKit');
    }
    return tray;
  }

  function renderTray() {
    if (!isEnabled) return;
    const t = ensureTray();
    if (!t) return;
    if (typeof t.setTitle === 'function') {
      t.setTitle(formatTopbarTitle(lastSummary));
    }
    if (Menu && typeof Menu.buildFromTemplate === 'function' && typeof t.setContextMenu === 'function') {
      t.setContextMenu(Menu.buildFromTemplate(buildTopbarMenuTemplate(lastSummary, actions)));
    }
  }

  applyAppMenu();
  if (isEnabled) {
    renderTray();
  }

  return {
    isSupported: true,
    refreshMenu() {
      applyAppMenu();
      if (isEnabled && tray) renderTray();
    },
    setRecording(on) {
      recording = Boolean(on);
      applyAppMenu();
    },
    updateSummary(summary) {
      if (summary && typeof summary === 'object') {
        lastSummary = { ...lastSummary, ...summary };
      }
      if (!isEnabled) return;
      renderTray();
    },
    setEnabled(next) {
      const nextBool = Boolean(next);
      if (nextBool === isEnabled) {
        if (isEnabled && !tray) renderTray();
        return;
      }
      isEnabled = nextBool;
      applyAppMenu();
      if (!isEnabled) {
        if (tray && typeof tray.destroy === 'function') {
          tray.destroy();
        }
        tray = null;
      } else {
        renderTray();
      }
    },
    destroy() {
      if (tray && typeof tray.destroy === 'function') {
        tray.destroy();
      }
      tray = null;
    },
    getTray() {
      return tray;
    },
  };
}

module.exports = {
  formatTopbarTitle,
  buildTopbarMenuTemplate,
  buildApplicationMenuTemplate,
  createTopbarManager,
};
