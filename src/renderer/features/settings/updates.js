// PolyKit renderer feature: Settings → General → Updates, and the sidebar update button.
// The main process checks the GitHub releases page (src/main/updates.js) and pushes its status here.
(function attachPolyKitSettingsUpdates(pkRoot) {
  'use strict';

  let appCtx = null;
  let wired = false;
  let last = null;

  const doc = () => pkRoot.document;
  const $ = (id) => doc()?.getElementById(id);
  const api = () => pkRoot.polykit?.updates;
  const toast = (msg) => appCtx?.toast?.(msg);

  function when(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function describe(s) {
    if (!s) return 'PolyKit looks for new versions on its GitHub releases page.';
    const cur = `You have PolyKit ${s.current}.`;
    if (s.mode === 'store') return `${cur} The Microsoft Store keeps it up to date.`;
    const latest = s.latest?.version;
    switch (s.status) {
      case 'checking':
        return `${cur} Checking for updates…`;
      case 'up-to-date':
        return `${cur} That is the newest version${s.checkedAt ? ` (checked ${when(s.checkedAt)})` : ''}.`;
      case 'downloading': {
        const pct = Math.round((s.progress || 0) * 100);
        return `${cur} Downloading PolyKit ${latest}… ${pct}%`;
      }
      case 'ready':
        if (s.installing) return `Getting PolyKit ${latest} ready. PolyKit restarts by itself.`;
        return `PolyKit ${latest} is downloaded and checked. Restart to install it.`;
      case 'available':
        if (s.latest?.needs) return `PolyKit ${latest} needs ${s.latest.needs} or newer, so this computer stays on ${s.current}.`;
        return s.installable
          ? `PolyKit ${latest} is available.`
          : `PolyKit ${latest} is available. Download it from GitHub and install it over this one.`;
      case 'error':
        return `${cur} The last check did not work: ${s.error || 'unknown error'}`;
      default:
        return `${cur}${s.checkedAt ? ` Last checked ${when(s.checkedAt)}.` : ''}`;
    }
  }

  async function install() {
    const res = await api()?.install().catch((err) => ({ success: false, message: err?.message }));
    if (res && !res.success && res.message) toast(res.message);
  }

  function actionFor(s) {
    if (!s) return null;
    if (s.mode === 'store') return { label: 'Open Microsoft Store', run: () => api()?.openDownload(), quiet: true };
    if (s.status === 'ready') return { label: 'Restart to Update', run: install };
    if (s.status === 'available' && !s.installable && !s.latest?.needs) return { label: 'Download', run: () => api()?.openDownload() };
    if (s.status === 'error' && s.latest?.version) return { label: 'Download', run: () => api()?.openDownload() };
    return null;
  }

  function paint(s) {
    last = s || last;
    const st = last;
    const desc = $('settings-updates-desc');
    if (desc) desc.textContent = describe(st);
    const notes = $('settings-updates-notes');
    if (notes) {
      const text = (st?.status === 'available' || st?.status === 'ready' || st?.status === 'downloading') ? st?.latest?.notes || '' : '';
      notes.textContent = text;
      notes.hidden = !text;
    }
    const store = st?.mode === 'store';
    $('set-auto-update')?.closest('label')?.classList.toggle('hidden', store);
    const checkBtn = $('btn-check-updates');
    checkBtn?.classList.toggle('hidden', store);
    if (checkBtn) checkBtn.disabled = st?.status === 'checking' || st?.status === 'downloading' || Boolean(st?.installing);
    const action = actionFor(st);
    const actBtn = $('btn-update-action');
    if (actBtn) {
      actBtn.hidden = !action;
      actBtn.disabled = Boolean(st?.installing);
      actBtn.classList.toggle('btn-primary', !action?.quiet);
      if (action) actBtn.textContent = action.label;
    }
    const side = $('sidebar-update-btn');
    if (side) {
      const show = st?.status === 'ready' || (st?.status === 'available' && !st.latest?.needs);
      side.hidden = !show;
      side.disabled = Boolean(st?.installing);
      if (show) {
        side.textContent = st.status === 'ready' ? `Restart to update to ${st.latest?.version}` : `PolyKit ${st.latest?.version} is out`;
        side.title = st.status === 'ready' ? 'The update is downloaded. Restart PolyKit to install it.' : 'Open Settings to see the new version';
      }
    }
  }

  function wire() {
    if (wired) return;
    wired = true;
    $('btn-check-updates')?.addEventListener('click', async () => {
      const res = await api()?.check().catch(() => null);
      if (res) paint(res);
      if (res?.status === 'up-to-date') toast('PolyKit is up to date');
    });
    $('btn-update-action')?.addEventListener('click', () => actionFor(last)?.run());
    $('sidebar-update-btn')?.addEventListener('click', () => {
      if (last?.status === 'ready') return install();
      appCtx?.api?.switchView?.('settings');
      pkRoot.setTimeout(() => $('settings-updates-row')?.scrollIntoView({ block: 'center' }), 60);
    });
    $('set-auto-update')?.addEventListener('change', async (e) => {
      const on = Boolean(e.target.checked);
      await pkRoot.polykit?.settings?.save({ auto_update: on }).catch(() => null);
      toast(on ? 'PolyKit will check for updates automatically' : 'Automatic update checks are off');
    });
    api()?.onStatus?.((s) => paint(s));
  }

  function attach(ctx) {
    appCtx = ctx;
    if (!api()) return;
    wire();
    api().status().then(paint).catch(() => null);
  }

  function render(settings) {
    const box = $('set-auto-update');
    if (box && settings) box.checked = settings.auto_update !== false;
    if (api()) api().status().then(paint).catch(() => null);
  }

  pkRoot.PolyKitSettingsUpdates = { attach, render, _describe: describe };
})(typeof window !== 'undefined' ? window : globalThis);
