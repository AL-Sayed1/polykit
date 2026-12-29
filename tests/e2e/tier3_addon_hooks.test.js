'use strict';

// A test addon that uses every extension point (fixtures/hooks-addon), installed into the real app: each thing it adds
// shows where the built-in version would, follows the same rules, and conflicts are settled with a note.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { describe } = require('node:test');
const { it } = require('./helpers/shard');

const { createMockPortalSuite } = require('./helpers/mockServers');
const { installFetchRewriter } = require('./helpers/fetchRewriter');
const { createHermeticEnv, runElectronSmoke } = require('./helpers/testEnv');
const { STUDENT } = require('./fixtures/syntheticData');
const { buildPackage } = require('../../src/services/addonPackage');

describe('Tier 3: addon extension points in the real app', () => {
  it('T3-AH-01: a demo addon adds shortcuts, settings, a theme, help, a question type, a coursework hub tab, a Calendar layer, a task button, Today figures and buttons, alert switches, Kip window files and a capability', async () => {
    const suite = await createMockPortalSuite();
    const restoreFetch = installFetchRewriter(suite.rewriteMap, { blockExternal: true });
    const env = createHermeticEnv();
    try {
      // A Today card saved under the demo card's former id.
      const bento = require('../../src/shared/bentoGrid');
      const seeded = bento.defaultLayout();
      seeded.breakpoints.lg.push({ i: 'demo-card', widget: 'demo-card', x: 0, y: 200, w: 4, h: 5 });
      fs.mkdirSync(path.join(env.dataDir, 'dashboard'), { recursive: true });
      fs.writeFileSync(path.join(env.dataDir, 'dashboard', 'layout.json'), JSON.stringify(seeded));
      const staged = path.join(env.dataDir, 'addons', '.staged');
      fs.mkdirSync(staged, { recursive: true });
      fs.writeFileSync(path.join(staged, 'hooks-demo.pkaddon'), buildPackage(path.join(__dirname, 'fixtures', 'hooks-addon')));

      // A second addon that is never installed: it is picked in Settings, reviewed and cancelled.
      const picked = path.join(env.dataDir, 'picked-addon');
      fs.cpSync(path.join(__dirname, 'fixtures', 'hooks-addon'), picked, { recursive: true });
      const pickedManifest = JSON.parse(fs.readFileSync(path.join(picked, 'addon.json'), 'utf8'));
      fs.writeFileSync(path.join(picked, 'addon.json'), JSON.stringify({ ...pickedManifest, id: 'review-demo', name: 'Review Demo' }));
      const pickedBase64 = buildPackage(picked).toString('base64');

      const script = `(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const $ = (id) => document.getElementById(id);
        const press = (key, code, mods) => document.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true, ...mods }));
        await sleep(2500);
        const demo = window.__hooksDemo || {};
        const out = {};
        const list = (await window.polykit.addons.list()).addons;
        out.installed = list.map((a) => a.id + ':' + a.status + ':' + (a.error || ''));
        out.notices = window.PolyKitAddons.notices('hooks-demo');
        out.provides = list.find((a) => a.id === 'hooks-demo')?.provides || [];
        const savedLayout = (await window.polykit.dashboard.getLayout())?.layout?.breakpoints?.lg || [];
        out.renamedCard = savedLayout.filter((it) => ['demo-card', 'hooks-demo-card'].includes(it.widget)).map((it) => [it.i, it.widget, it.w, it.h]);

        // Shortcuts: in the registry, bound unless taken, and they run.
        const S = window.PolyKitShortcuts;
        out.category = S.CATEGORIES.some((c) => c.id === 'addon.hooks-demo');
        out.openKeys = window.PolyKitShortcutState.binding('addon.hooks-demo.open');
        out.clashKeys = window.PolyKitShortcutState.binding('addon.hooks-demo.clash');
        // The addon asks for Mod, which is Command on macOS and Control elsewhere.
        const mod = window.polykit.platform === 'darwin' ? { metaKey: true } : { ctrlKey: true };
        press('P', 'KeyP', { ...mod, altKey: true, shiftKey: true });
        await sleep(100);
        out.pings = demo.pings;
        press('Y', 'KeyY', { ...mod, shiftKey: true });
        await sleep(300);
        out.viewAfterShortcut = document.querySelector('.nav-btn[data-nav].active')?.dataset.nav || '';

        // Settings: the row in Calendar, the theme in Appearance, the shortcut list.
        demo.api.views.show('settings');
        await sleep(600);
        out.settingsRow = Boolean($('set-sec-calendar')?.querySelector('.settings-row[data-addon="hooks-demo"] #hooks-demo-toggle'));
        {
          const { page } = demo;
          const tabs = () => [...document.querySelectorAll('.pk-set-nav .pk-set-tab')].map((b) => b.textContent);
          const options = () => [...$('settings-section-picker').options].map((o) => o.textContent);
          const at = () => document.querySelector('.pk-set-tab.is-active')?.textContent;
          const own = { tabs: tabs().slice(-2), same: tabs().join() === options().join(), second: demo.secondPage, before: at() };
          demo.api.settings.reveal(page.querySelector('#hooks-demo-nights'));
          own.revealed = [at(), $('settings-section-picker').selectedOptions[0].textContent, page.offsetParent !== null, page.querySelector('h2').textContent];
          own.holds = [...page.children].map((el) => el.id || el.className);
          const type = (text) => { $('settings-search-input').value = text; $('settings-search-input').dispatchEvent(new Event('input')); };
          type('nightly');
          own.found = [...document.querySelectorAll('.pk-set-section:not(.pk-set-miss)')].map((s) => s.dataset.title);
          type('');
          out.ownPage = own;
          document.querySelector('.pk-set-tab').click();
        }
        out.themeCard = Boolean(document.querySelector('#settings-theme-cards [data-addon-theme="hooks-demo:harbour"]'));
        await window.PolyKitThemes.use('hooks-demo:harbour');
        out.themeAccent = document.documentElement.style.getPropertyValue('--accent').trim();
        out.themeAttr = document.documentElement.dataset.pkTheme;
        out.themeColor = document.documentElement.style.getPropertyValue('color');
        await window.PolyKitThemes.use(null);
        $('btn-shortcuts-open')?.click();
        await sleep(400);
        out.shortcutsText = $('shortcuts-sheet')?.innerText || '';
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
        await sleep(200);

        // Help: placed after Tasks, with a Show me button and an extra section on Tasks.
        const order = window.PolyKitHelpDocs.ordered().map((p) => p.id);
        out.helpAfterTasks = order[order.indexOf('tasks') + 1];
        out.tasksSections = window.PolyKitHelpDocs.get('tasks').sections.map((s) => s.id);
        out.showMe = window.PolyKitHelpShowMe.has('hooks-demo:go');
        out.helpProblems = window.PolyKitHelpDocs.validate();

        // A card's context is its own things only, and what an addon adds it can take back.
        demo.api.widgets.register({ id: 'hooks-demo-ctx', title: 'Ctx', html: '<div></div>', mount(root, w) { out.widgetContext = Object.keys(w).sort(); } });
        const slots = window.PolyKitAddonSlots;
        const counts = () => [slots.calendarLayers().length, slots.taskActions().length, slots.statCards().length, document.querySelectorAll('#addon-chip-gone').length];
        const before = counts();
        const offs = [
          demo.api.calendar.addLayer({ id: 'gone', label: 'Gone', items: () => [] }),
          demo.api.tasks.addAction({ id: 'gone', label: 'Gone', run() {} }),
          demo.api.widgets.addStat({ id: 'gone', label: 'Gone', value: () => '' }),
          demo.api.status.add({ id: 'gone', label: 'Gone', isOnline: () => true }),
        ];
        out.added = counts().map((n, i) => n - before[i]);
        offs.forEach((off) => off());
        out.removed = counts().map((n, i) => n - before[i]);

        // Study Hub: the type is in the editor's list and grades in Exam Mode.
        out.qtype = demo.qtype;
        out.printed = window.PolyKitAddonQuestionTypes.print({ type: 'hooks-demo:pin', data: { place: 'Hall' } })?.blocks[0]?.text;
        out.editorOption = [...($('scard-type')?.options || [])].some((o) => o.value === 'hooks-demo:pin' && o.parentElement?.label === 'From addons');
        const W = window.PolyKitStudyWidgets;
        const card = { id: 'c1', type: 'hooks-demo:pin', prompt: 'Where?', data: { place: 'North Hall' } };
        out.gradeRight = W.gradeExamType(card, new Map([['c1', 'North Hall']]), new Map())?.kind;
        out.gradeWrong = W.gradeExamType(card, new Map([['c1', 'West Wing']]), new Map())?.kind;
        out.answered = W.isExamAnswered(card, new Map([['c1', '']]));

        // Coursework hub: the tab is registered, and show() reaches whoever draws the hub.
        out.hubTabs = window.PolyKitAddonSlots.hubTabs().map((t) => t.id + ':' + t.label);
        demo.api.hub.show('files');
        out.tabShown = demo.tabShown;

        // With two hubs signed in, "View All" on Announcements asks which one.
        const second = (label, seen) => ({ label, isConnected: () => true, showTab: (tab) => { out[seen] = tab; } });
        window.PolyKitAddonSlots.provideCapability("hooks-demo", "coursework-hub", second("Demo LMS", "firstHubTab"));
        window.PolyKitAddonSlots.provideCapability("other-demo", "coursework-hub", second("Second LMS", "secondHubTab"));
        demo.api.views.show("dashboard");
        await sleep(300);
        $("btn-dash-open-anns").click();
        await sleep(150);
        const choices = [...document.querySelectorAll(".pk-menu [role=menuitem]")];
        out.hubChoices = choices.map((b) => b.textContent.trim());
        choices[1]?.click();

        // A page's search command can open something inside the page.
        $("btn-spotlight").click();
        await sleep(200);
        $("spotlight-input").value = "Hooks demo deep";
        $("spotlight-input").dispatchEvent(new Event("input", { bubbles: true }));
        await sleep(400);
        [...document.querySelectorAll("#spotlight-results .spotlight-item")].find((el) => el.textContent.includes("Hooks demo deep"))?.click();
        await sleep(300);
        out.searchCommandRan = Boolean(demo.deep);

        // An addon can open the search with something typed in.
        demo.api.spotlight.open('Hooks demo');
        await sleep(400);
        out.searchOpened = [!$("spotlight-sheet").classList.contains("hidden"), $("spotlight-input").value,
          [...document.querySelectorAll("#spotlight-results .spotlight-item")].some((el) => el.textContent.includes("Hooks demo deep"))];
        $("spotlight-input").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        await sleep(200);

        // Capabilities: when() runs for a provider that is there or arrives later, until it is taken back.
        out.when = [];
        demo.api.capabilities.provide('demo.early', 'early');
        const offEarly = demo.api.capabilities.when('demo.early', (v) => out.when.push(v));
        const offLate = demo.api.capabilities.when('demo.late', (v) => out.when.push(v));
        demo.api.capabilities.provide('demo.late', 'late');
        offEarly(); offLate();
        demo.api.capabilities.provide('demo.late', 'again');

        // Calendar: its own pill, and the item on the page.
        demo.api.views.show('calendar');
        await sleep(600);
        $('btn-cal-sources').click();
        await sleep(100);
        out.layerPill = Boolean(document.querySelector('.pk-popover [data-cal-layer="addon:hooks-demo:exams"]'));
        window.PolyKitPopover.close();
        out.calendarText = $('cal-main-stage')?.innerText || '';

        // Tasks: an entry in the menu of each task, and the panel. Added through the form, the way a person adds one.
        demo.api.views.show('tasks');
        await sleep(400);
        $('btn-tasks-new').click();
        document.querySelector('[data-tp-title]').value = 'Demo task';
        document.querySelector('[data-tp-title]').dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('[data-tp="add"]').click();
        await sleep(800);
        const made = demo.api.tasks.list().find((t) => t.title === 'Demo task');
        out.taskOpened = [demo.api.tasks.open(made.id), $('task-panel').dataset.taskOpen === made.id, demo.api.tasks.open('nothing')];
        document.querySelector('[data-tp="close"]').click();
        document.querySelector('[data-t-more]').click();
        await sleep(100);
        const menuLabel = 'To portal';
        const btn = [...document.querySelectorAll('.pk-menu button, .pk-menu [role="menuitem"]')].find((b) => b.textContent.trim() === menuLabel);
        out.taskButton = Boolean(btn);
        btn?.click();
        await sleep(200);
        out.taskRuns = demo.taskRuns;
        const tools = [...document.querySelectorAll('[data-surface-host="tasks.toolbar"] button')];
        out.toolbar = tools.map((b) => b.textContent.trim());
        tools[0]?.click();
        tools.at(-1)?.click();
        await sleep(100);
        [...document.querySelectorAll('.pk-menu [role="menuitem"]')].at(-1)?.click();
        out.toolbarRuns = demo.surface;
        press('n', 'KeyN', {});
        await sleep(20);
        const elsewhere = demo.nexts;
        demo.api.views.show('hooks-demo');
        await sleep(200);
        press('n', 'KeyN', {});
        await sleep(20);
        out.pageKey = [elsewhere, demo.nexts];
        demo.api.views.show('tasks');
        const panel = demo.api.ui.popover({ anchor: $('btn-tasks-new'), label: 'Demo panel', html: '<button type="button" id="hooks-demo-panel-btn">Hi</button>' });
        const under = panel.root.getBoundingClientRect().top >= $('btn-tasks-new').getBoundingClientRect().bottom;
        const focused = document.activeElement?.id;
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        out.popover = [under, focused, panel.root.isConnected];

        // Today: figures in Stat Cards, after PolyKit's own, and a button on Up Next.
        out.statLabels = [...($('dash-stats-grid')?.querySelectorAll('.stat-label') || [])].map((n) => n.textContent);
        out.statAddon = $('dash-stats-grid')?.querySelectorAll('[data-addon="hooks-demo"]').length;
        out.upNext = window.PolyKitAddonSlots.upNextActions().map((a) => a.key + '>' + a.view);
        out.onBoard = window.PolyKitBentoGrid?.defaultLayout?.().breakpoints.lg.some((it) => it.widget === 'stat-cards');

        // Settings → Notifications: a switch for each alert type, and the addon's alerts follow them.
        const tiles = [...document.querySelectorAll('#settings-notifications-card [data-notif-addon-cat]')];
        out.alertTiles = tiles.map((t) => t.dataset.notifAddonCat + ':' + t.checked);
        out.alerts = await demo.api.invoke('alerts:try');

        // Kip windows and the main process's capability.
        out.kipPetFiles = (await window.polykit.addons.rendererList('kipPet')).addons;
        out.kipPanelFiles = (await window.polykit.addons.rendererList('kipPanel')).addons;
        out.files = await demo.api.invoke('files:list');

        // Pomodoro: no action before a finished focus session; after one, the addon's own top bar button shows
        // (after the Pomodoro button, which stays whole) and opens a stage.
        demo.api.views.show('dashboard');
        await sleep(300);
        const topWrap = document.querySelector('[data-topbar-button="hooks-demo:stretch"]');
        const top = topWrap?.querySelector('button');
        out.breakBefore = topWrap.classList.contains('hidden');
        $('btn-pomodoro').click();
        await sleep(300);
        $('btn-pomo-start').click();
        await sleep(300);
        const realNow = Date.now;
        Date.now = () => realNow() + 2 * 60 * 60 * 1000;
        await sleep(1600);
        Date.now = realNow;
        out.pomo = demo.pomo.slice();
        out.breakAfter = !topWrap.classList.contains('hidden') && top.textContent.trim();
        out.topAfterPomo = topWrap.previousElementSibling?.id;
        out.pomoWhole = $('toolbar-pomo-wrap').querySelectorAll('button').length;
        out.topSize = [top.getBoundingClientRect().height, $('btn-pomodoro').getBoundingClientRect().height];
        out.topKeys = topWrap.querySelector('.toolbar-hover-head kbd')?.textContent || '';
        out.topTitle = topWrap.querySelector('.toolbar-hover-title')?.textContent || '';
        out.sheetAction = [...document.querySelectorAll('#pomo-actions-buttons button')].map((b) => b.textContent.trim()).join(',');
        {
          // A button of only an icon: like the Sync button beside it, with its state in the hint and a mark for a glance.
          const icon = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5"/></svg>';
          const cloud = demo.api.topbar.addButton({ id: 'cloud', label: 'Demo cloud', description: 'Saved.', icon, badge: 'busy', onClick() {} });
          const button = document.querySelector('[data-topbar-button="hooks-demo:cloud"] button');
          const [mine, sync] = [button, $('btn-sync-all')].map((b) => { const c = getComputedStyle(b); return [c.width, c.height, c.backgroundColor, c.borderColor, c.color]; });
          const state = () => [button.getAttribute('aria-label'), document.getElementById(button.getAttribute('aria-describedby')).textContent, button.querySelector('.btn-toolbar-badge')?.className || '', button.textContent];
          out.cloud = [JSON.stringify(mine) === JSON.stringify(sync), state()];
          cloud.update({ badge: 'attention', description: 'Full.' });
          out.cloud.push(state());
          cloud.update({ badge: '' });
          out.cloud.push(state());
          try { demo.api.topbar.addButton({ id: 'odd', label: 'Odd', badge: 'zzz', onClick() {} }); } catch (err) { out.cloud.push(err.message); }
          cloud.remove();
        }
        top.click();
        await sleep(300);
        out.stageOpen = demo.api.stage.isOpen() && Boolean(document.querySelector('.pk-stage #hooks-demo-stage-btn'));
        out.stageModal = document.querySelector('.pk-stage')?.getAttribute('aria-modal');
        press('K', 'KeyK', mod);
        await sleep(300);
        out.spotlightUnderStage = !($('spotlight-sheet')?.classList.contains('hidden') ?? true);
        out.focusInStage = Boolean(document.activeElement?.closest('.pk-stage'));
        document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
        await sleep(300);
        out.stageClosed = demo.stageClosed;
        out.focusBack = !document.querySelector('.pk-stage');
        out.unlock = window.PolyKitKipLevels?.allUnlocks?.().some((u) => u.name === 'Demo Stretch Mat');
        // Kip's wardrobe: the addon's plant stands on his desk and can be pressed, that brings the flags, and its hat goes on.
        demo.api.views.show('dashboard');
        await sleep(600);
        const pot = document.querySelector('#kip-spots button[data-id="hooks-demo:pot"]');
        out.pot = pot?.getAttribute('aria-label') || '';
        pot?.click();
        out.watered = demo.watered;
        $('btn-kip-customize').click();
        await sleep(400);
        const shelf = async (id) => { $('kw-tab-' + id).click(); await sleep(250); return (name) => document.querySelector('#kip-customize-body [data-id="hooks-demo:' + name + '"]'); };
        out.flagsArePresent = Boolean((await shelf('presents'))('flags'));
        const wear = await shelf('wear');
        wear('sprout').click();
        await sleep(250);
        out.sproutOn = wear('sprout').getAttribute('aria-pressed');
        out.sproutKept = window.PolyKitCompanionStorage.get('custom').accessories['hooks-demo:sprout'];
        out.plate = $('kip-customize-sheet').textContent.includes('It grew on him. From ');
        demo.cosmetics.update('sprout', { name: 'Demo Tree' });
        await sleep(250);
        out.renamed = (await shelf('wear'))('sprout').textContent.includes('Demo Tree');
        demo.cosmetics.remove();
        await sleep(250);
        out.takenBack = !(await shelf('wear'))('sprout') && !document.querySelector('#kip-spots button[data-id="hooks-demo:pot"]');
        $('btn-kip-custom-close').click();
        out.xp = demo.api.kip.awardXp(10);
        out.progress = demo.api.kip.progress().xp > 0;

        // The review sheet: picking a file shows what it is first, and Cancel stages nothing.
        const transfer = new DataTransfer();
        const raw = Uint8Array.from(atob('${pickedBase64}'), (c) => c.charCodeAt(0));
        transfer.items.add(new File([raw], 'review-demo.pkaddon'));
        $('set-addon-file').files = transfer.files;
        $('set-addon-file').dispatchEvent(new Event('change', { bubbles: true }));
        await sleep(800);
        const review = document.querySelector('.pk-addon-review');
        out.review = {
          logo: review?.querySelector('img.pk-addon-logo')?.naturalWidth || 0,
          facts: [...(review?.querySelectorAll('.pk-addon-facts li strong') || [])].map((n) => n.textContent),
          trust: review?.querySelector('.pk-addon-trust')?.textContent || '',
          weight: review ? Number(getComputedStyle(review.querySelector('.pk-addon-trust')).fontWeight) : 0,
        };
        [...document.querySelectorAll('.pk-sheet-actions button')].find((b) => b.textContent === 'Cancel')?.click();
        await sleep(600);
        out.afterCancel = (await window.polykit.addons.list()).addons.map((a) => a.id);
        document.getElementById('btn-set-addons-installed').click();
        await sleep(600);
        out.rowLogo = document.querySelector('#view-addons .pk-store-item img.pk-store-logo')?.naturalWidth || 0;
        return out;
      })()`;

      const smoke = await runElectronSmoke({
        dataDir: env.dataDir,
        configPath: env.configPath,
        electronUserData: env.electronUserData,
        rewriteMap: suite.rewriteMap,
        offscreen: true,
        script,
        timeoutMs: 60000,
      });
      assert.equal(smoke.exitCode, 0, smoke.stderr);
      const out = smoke.report.customResult;
      assert.ok(out, JSON.stringify(smoke.report).slice(0, 2000));
      assert.deepEqual(out.installed, ['hooks-demo:active:']);

      assert.equal(out.review.logo, 256);
      assert.ok(out.review.facts.length >= 3, out.review.facts.join(' | '));
      assert.match(out.review.facts[0], /Works in the background/);
      assert.match(out.review.trust, /Only install addons you trust/);
      assert.ok(out.review.weight >= 700);
      assert.deepEqual(out.afterCancel, ['hooks-demo']);
      assert.equal(out.rowLogo, 256);

      assert.equal(out.category, true);
      assert.equal(out.openKeys, 'Mod+Shift+Y');
      assert.equal(out.clashKeys, '', 'keys another action has are never given to an addon');
      assert.ok(out.notices.some((n) => /Clashing shortcut|Mod\+K|Spotlight/i.test(n)), out.notices.join(' | '));
      assert.equal(out.pings, 1, 'the addon shortcut ran');
      assert.equal(out.viewAfterShortcut, 'hooks-demo', 'a shortcut with a view opens it');
      assert.match(out.shortcutsText, /Open Hooks Demo/);

      assert.equal(out.settingsRow, true);
      assert.deepEqual(out.cloud, [true, ['Demo cloud', 'Saved.', 'btn-toolbar-badge is-busy', ''], ['Demo cloud', 'Full.', 'btn-toolbar-badge is-attention', '!'], ['Demo cloud', 'Full.', '', ''], 'topbar.addButton: badge must be one of busy, attention']);
      assert.deepEqual(out.ownPage, {
        tabs: ['About', 'Demo Drive'], same: true, second: 'This addon has its page in Settings already', before: 'Accounts',
        revealed: ['Demo Drive', 'Demo Drive', true, 'Demo Drive'], holds: ['pk-set-heading', 'hooks-demo-lead', 'card ix-16', 'settings-group'],
        found: ['Demo Drive'],
      });
      assert.equal(out.themeCard, true);
      assert.equal(out.themeAccent, '#3fb6a8');
      assert.equal(out.themeAttr, 'hooks-demo:harbour');
      assert.equal(out.themeColor, '', 'only CSS variables are kept');

      assert.equal(out.helpAfterTasks, 'hooks-demo-page');
      assert.ok(out.tasksSections.includes('hooks-demo-more'));
      assert.equal(out.showMe, true);
      assert.deepEqual(out.helpProblems, []);

      assert.equal(out.qtype, 'hooks-demo:pin');
      assert.equal(out.printed, 'Pin Hall');
      assert.deepEqual(out.widgetContext, ['config', 'id', 'instanceId', 'root', 'signal', 'timers']);
      assert.deepEqual(out.added, [1, 1, 1, 1]);
      assert.deepEqual(out.removed, [0, 0, 0, 0]);
      assert.equal(out.editorOption, true);
      assert.equal(out.gradeRight, 'correct');
      assert.equal(out.gradeWrong, 'wrong');
      assert.equal(out.answered, false);

      assert.deepEqual(out.hubTabs, ['hooks-demo-files:Private files']);
      assert.equal(out.tabShown, 'hooks-demo-files', 'show() takes the id the addon gave its tab');
      assert.deepEqual(out.hubChoices, ['Demo LMS', 'Second LMS'], 'two signed-in hubs: the person is asked');
      assert.equal(out.secondHubTab, 'announcements');
      assert.deepEqual(out.searchOpened, [true, 'Hooks demo', true], 'api.spotlight.open shows results for the text');
      assert.equal(out.searchCommandRan, true);

      assert.equal(out.layerPill, true);
      assert.match(out.calendarText, /Demo exam/);

      assert.equal(out.taskButton, true);
      assert.deepEqual(out.taskOpened, [true, true, false]);
      assert.deepEqual(out.taskRuns, ['Demo task']);
      assert.deepEqual(out.toolbar, ['Demo 1', 'Demo 2', 'From your addons']);
      assert.deepEqual(out.toolbarRuns, [[1, 0], [4, 0]]);
      assert.deepEqual(out.pageKey, [0, 1], 'a plain key works on the addon\'s own page only');
      assert.deepEqual(out.popover, [true, 'hooks-demo-panel-btn', false]);

      assert.deepEqual(out.statLabels, ['Classes', 'Due within 48h', 'Due This Week', 'Demo GPA', 'Demo classes']);
      assert.deepEqual(out.renamedCard, [['hooks-demo-card', 'hooks-demo-card', 4, 5]], 'formerIds moved the saved card and kept its size');
      assert.equal(out.statAddon, 2, 'both added figures');
      assert.deepEqual(out.upNext, ['hooks-demo:open>hooks-demo']);
      assert.notEqual(out.onBoard, true, 'Stat Cards waits on the shelf');

      assert.deepEqual(out.alertTiles, ['hooks-demo:alerts:true', 'hooks-demo:quiet:false']);
      assert.equal(out.alerts.first, true);
      assert.equal(out.alerts.again, false, 'a once key shows one time');
      assert.equal(out.alerts.quiet, false, 'an alert type that starts off stays quiet');
      assert.match(out.alerts.unknown, /not in this addon's manifest notifications/);

      assert.equal(out.kipPetFiles.length, 1);
      assert.deepEqual(out.kipPetFiles[0].scripts, ['polykit-addon://hooks-demo/kip.js']);
      assert.deepEqual(out.kipPanelFiles, []);

      assert.deepEqual(out.files, { reached: ['there', 'later'], files: ['notes.pdf'], providers: 1 });
      assert.deepEqual(out.when, ['early', 'late']);

      assert.equal(out.breakBefore, true, 'no break action outside an earned break');
      assert.ok(out.pomo.includes('focus>short_break:true'), JSON.stringify(out.pomo));
      assert.equal(out.breakAfter, 'Stretch');
      assert.equal(out.topAfterPomo, 'toolbar-pomo-wrap', 'after: pomodoro puts it right after the Pomodoro button');
      assert.equal(out.pomoWhole, 1, 'the Pomodoro button is never split');
      assert.equal(out.topSize[0], out.topSize[1], 'the same height as the built-in buttons');
      assert.ok(out.topKeys.length > 0, 'the hover card shows the shortcut keys');
      assert.deepEqual([out.pot, out.watered, out.flagsArePresent], ['Water the demo pot', 1, true], "an addon's thing on Kip's desk");
      assert.deepEqual([out.sproutOn, out.sproutKept, out.plate, out.renamed, out.takenBack], ['true', 'head', true, true, true], "an addon's hat in his wardrobe");
      assert.equal(out.topTitle, 'Demo Stretch');
      assert.equal(out.sheetAction, 'Demo Stretch');
      assert.equal(out.stageOpen, true);
      assert.equal(out.stageModal, 'true');
      assert.equal(out.spotlightUnderStage, false, 'PolyKit shortcuts wait while a stage is open');
      assert.equal(out.focusInStage, true, 'focus moves into the stage');
      assert.equal(out.stageClosed, 'escape');
      assert.equal(out.focusBack, true);
      assert.equal(out.unlock, true);
      assert.equal(out.xp, 10);
      assert.equal(out.progress, true);
      assert.deepEqual([...(smoke.report.pageErrors || [])], []);
    } finally {
      restoreFetch();
      env.cleanup();
      await suite.close();
    }
  });
});
