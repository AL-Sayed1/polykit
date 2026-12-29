// PolyKit renderer feature: Settings → startup page, "Restore defaults" and About.
(function attachPolyKitSettingsMaintenance(pkRoot) {
  'use strict';

  const START_VIEW_KEY = 'polykit_last_view';
  const RESETS = {
    general: ['Restore General defaults?', 'Startup, background, update and menu options go back to their defaults.'],
    appearance: ['Restore Appearance defaults?', 'The theme follows your system again and zoom returns to 100%.'],
    notifications: ['Restore Notification defaults?', 'Alerts, lead times and intervals go back to their defaults.'],
    study: ['Restore Study defaults?', 'Daily limits, memory target, FSRS weights and session defaults go back to their defaults. Your decks and review history stay.'],
    all: ['Reset all settings?', 'Every option, keyboard shortcut and the focus timer go back to their defaults. Your sign-ins, tasks, decks, notebooks, addons, calendar feeds and offline files stay.'],
  };

  let appApi = null;
  const $ = (id) => pkRoot.document.getElementById(id);
  const polykit = () => appApi?.polykit;
  const toast = (msg) => appApi?.toast(msg);
  const prefs = () => pkRoot.PolyKitPrefs;

  /** The pages in the sidebar, which include any an addon added. */
  function pages() {
    return [...pkRoot.document.querySelectorAll('.nav-btn[data-nav]')]
      .filter((button) => !['settings', 'addons', 'help'].includes(button.dataset.nav))
      .map((button) => [button.dataset.nav, (button.querySelector('.nav-btn-left span:last-child') || button).textContent.trim()]);
  }

  function drawStartup(settings) {
    const picker = $('set-start-view');
    if (picker) {
      const option = ([value, label]) => {
        const el = pkRoot.document.createElement('option');
        el.value = value;
        el.textContent = label;
        return el;
      };
      picker.replaceChildren(...[['', 'Today'], ['last', 'The page I left open'], ...pages().filter(([id]) => id !== 'dashboard')].map(option));
      picker.value = settings?.start_view || '';
    }
    const hidden = $('set-start-hidden');
    if (hidden) hidden.checked = Boolean(settings?.start_hidden);
    // Only Windows can switch a Store app's start-up entry, so that build gets a button to the right page.
    const store = Boolean(settings?.store_build);
    $('set-autostart-switch')?.classList.toggle('hidden', store);
    $('btn-startup-apps')?.classList.toggle('hidden', !store);
    syncHiddenRow(settings);
  }

  // Starting hidden needs a login start and somewhere to reopen PolyKit from.
  function syncHiddenRow(settings) {
    const usable = ['win32', 'darwin'].includes(polykit()?.platform) && (settings?.autostart || settings?.store_build) && settings.close_to_tray !== false;
    $('settings-start-hidden-row')?.classList.toggle('hidden', !usable);
  }

  async function render(settings) {
    drawStartup(settings);
    const about = await polykit()?.settings?.about?.().catch(() => null);
    if (about?.success && $('set-about-version')) $('set-about-version').textContent = about.version;
  }

  async function save(partial) {
    appApi.state.settings = await polykit().settings.save(partial);
    syncHiddenRow(appApi.state.settings);
    toast('Saved');
  }

  async function reset(scope) {
    const [title, text] = RESETS[scope] || [];
    if (!title) return;
    const sure = await pkRoot.PolyKitSheet.confirm({ title, text, confirmLabel: scope === 'all' ? 'Reset all settings' : 'Restore defaults', danger: true });
    if (!sure) return;
    const res = await polykit().settings.reset(scope);
    if (!res?.success) return toast(res?.message || 'Could not reset');
    appApi.state.settings = res;
    appApi.state.studyNeedsRefresh = true;
    if (scope === 'appearance' || scope === 'all') {
      await pkRoot.PolyKitThemes?.use?.(null);
      await appApi.applyAppZoom(1, true);
    }
    if (scope === 'all') appApi.syncPomodoroFromSettings();
    await appApi.loadSettingsView();
    toast('Defaults restored');
  }

  async function restart(addonsOff) {
    const sure = await pkRoot.PolyKitSheet.confirm({
      title: addonsOff ? 'Restart with addons off?' : 'Restart PolyKit?',
      text: addonsOff
        ? 'PolyKit restarts without loading any addon, which helps when one is causing trouble. They come back on the next normal start.'
        : 'PolyKit closes and opens again.',
      confirmLabel: 'Restart',
    });
    if (sure) await polykit().settings.restart({ addonsOff });
  }

  /** Opens the page chosen in Settings → General. Today is already showing. */
  async function openStartPage() {
    const settings = await polykit()?.settings?.get?.().catch(() => null);
    const wanted = settings?.start_view === 'last' ? prefs()?.get(START_VIEW_KEY, '') : settings?.start_view;
    if (wanted && wanted !== 'dashboard' && pages().some(([id]) => id === wanted)) appApi.switchView(wanted);
  }

  function remember(view) {
    if (!['settings', 'help', 'addons'].includes(view)) prefs()?.set(START_VIEW_KEY, view);
  }

  function attach(appCtx) {
    appApi = appCtx.api;
    const view = $('view-settings');
    // The reset buttons are found by their data-reset, so a section only needs the button.
    view?.addEventListener('click', (e) => {
      const button = e.target.closest?.('[data-reset]');
      if (button) reset(button.dataset.reset);
    });
    $('set-start-view')?.addEventListener('change', (e) => save({ start_view: e.target.value }));
    $('set-start-hidden')?.addEventListener('change', (e) => save({ start_hidden: e.target.checked }));
    for (const id of ['set-autostart-enabled', 'set-close-to-tray']) {
      $(id)?.addEventListener('change', () => syncHiddenRow({
        autostart: $('set-autostart-enabled')?.checked,
        close_to_tray: $('set-close-to-tray')?.checked,
        store_build: appApi.state?.settings?.store_build,
      }));
    }
    $('btn-startup-apps')?.addEventListener('click', () => polykit().settings.openStartupApps());
    const platform = pkRoot.PolyKitPlatform;
    const show = $('btn-set-show-data');
    if (show && platform) show.textContent = platform.revealInFolderLabel(polykit()?.platform);
    show?.addEventListener('click', async () => {
      const res = await polykit().settings.showDataFolder();
      if (!res?.success) toast(res?.message || 'Could not open the folder');
    });
    $('btn-set-restart')?.addEventListener('click', () => restart(false));
    $('btn-set-restart-safe')?.addEventListener('click', () => restart(true));
  }

  pkRoot.PolyKitSettingsMaintenance = { attach, render, openStartPage, remember };
})(typeof window !== 'undefined' ? window : globalThis);
