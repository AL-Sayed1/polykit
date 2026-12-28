// PolyKit renderer feature: Settings → Addons. Install a .pkaddon file, remove or update one, and restart.
// Installs and removals are staged by the main process (src/main/addonHost.js) and take effect on the next start.
(function attachPolyKitSettingsAddons(pkRoot) {
  'use strict';

  const maxMb = () => pkRoot.PolyKitProjectMeta.ADDON_LIMITS.maxPackageMb;
  let appCtx = null;
  let wired = false;
  let needsRestart = false;
  let popup = null;

  const doc = () => pkRoot.document;
  const $ = (id) => doc()?.getElementById(id);
  const toast = (msg) => appCtx?.toast?.(msg);
  const api = () => pkRoot.polykit?.addons;

  function el(tag, attrs = {}, children = []) {
    const node = doc().createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, String(v));
    }
    for (const c of [].concat(children)) if (c) node.appendChild(c);
    return node;
  }

  function statusOf(a, safeMode) {
    if (a.pendingInstall) return ['Restart to install', 'pill-warning'];
    if (a.pendingRemoval) return ['Removed on restart', 'pill-warning'];
    if (a.pendingUpdate) return ['Update on restart', 'pill-warning'];
    if (safeMode) return ['Off (safe mode)', 'pill-neutral'];
    if (a.pendingToggle) return [a.enabled ? 'On after restart' : 'Off after restart', 'pill-warning'];
    if (a.enabled === false) return ['Off', 'pill-neutral'];
    if (a.dev && a.status === 'active') return ['From folder', 'pill-submitted'];
    if (a.status === 'active') return ['On', 'pill-submitted'];
    if (a.status === 'incompatible') return [a.error || 'Needs a newer PolyKit', 'pill-critical'];
    if (a.status === 'error') return ['Could not start', 'pill-critical'];
    return [a.status || 'Off', 'pill-neutral'];
  }

  function row(a, safeMode) {
    const [label, tone] = statusOf(a, safeMode);
    const title = el('div', { class: 'pk-addon-title' }, [
      el('strong', { text: a.name || a.id }),
      el('span', { class: 'pk-addon-ver', text: a.version ? `v${a.version}` : '' }),
      el('span', { class: `pill ${tone}`, text: label }),
    ]);
    const info = el('div', { class: 'pk-addon-info' }, [title]);
    if (a.description) info.appendChild(el('div', { class: 'pk-addon-desc', text: a.description }));
    const by = a.dev
      ? `Loaded from ${a.dir || 'a folder'} · pkaddon dev --stop ${a.id} unlinks it`
      : [a.author && `By ${a.author}`, a.id].filter(Boolean).join(' · ');
    info.appendChild(el('div', { class: 'pk-addon-by', text: by }));
    if (a.status === 'error' && a.error) info.appendChild(el('div', { class: 'pk-addon-error', text: a.error }));
    const started = pkRoot.PolyKitAddons?.list?.().find((x) => x.id === a.id);
    if (started?.status === 'failed' && started.error) info.appendChild(el('div', { class: 'pk-addon-error', text: `Could not start: ${started.error}` }));
    if (a.provides?.length) info.appendChild(el('div', { class: 'pk-addon-by', text: 'Supplies course files' }));
    const notes = new Set([...(a.notices || []), ...(pkRoot.PolyKitAddons?.notices?.(a.id) || [])]);
    for (const note of notes) info.appendChild(el('div', { class: 'pk-addon-note', text: note }));
    if (a.linksAllowed) {
      const revoke = el('button', { type: 'button', class: 'btn btn-sm pk-addon-revoke', text: 'Ask again' });
      revoke.addEventListener('click', async () => {
        await api()?.revokeLinks(a.id);
        toast(`PolyKit will ask before ${a.name || a.id} opens a link`);
        render();
      });
      info.appendChild(el('div', { class: 'pk-addon-by' }, [el('span', { text: 'Its polykit:// links run without asking. ' }), revoke]));
    }

    const actions = el('div', { class: 'pk-addon-actions' });
    if (!a.pendingInstall && !a.pendingRemoval) {
      const box = el('input', { type: 'checkbox', class: 'toggle-switch toggle-switch-sm', 'aria-label': `Use ${a.name || a.id}` });
      box.checked = a.enabled !== false;
      box.addEventListener('change', async () => {
        const res = await api()?.setEnabled(a.id, box.checked);
        if (!res?.success) toast(res?.message || 'Could not change the addon');
        else toast(`${a.name || a.id} is ${box.checked ? 'on' : 'off'} after a restart`);
        render();
      });
      actions.appendChild(box);
    }
    if (a.dev) {
      // A linked folder: `pkaddon dev --stop` unlinks it, Remove would only touch the installed copy.
    } else if (a.pendingRemoval) {
      const keep = el('button', { type: 'button', class: 'btn btn-sm', text: 'Keep' });
      keep.addEventListener('click', async () => {
        await api()?.cancelRemove(a.id);
        render();
      });
      actions.appendChild(keep);
    } else {
      const rm = el('button', { type: 'button', class: 'btn btn-danger btn-sm', text: a.pendingInstall ? 'Cancel' : 'Remove' });
      rm.addEventListener('click', async () => {
        if (!a.pendingInstall) {
          const sure = pkRoot.PolyKitSheet?.confirm
            ? await pkRoot.PolyKitSheet.confirm({
                title: `Remove ${a.name || a.id}?`,
                text: 'It is removed the next time PolyKit starts.',
                confirmLabel: 'Remove',
                danger: true,
              })
            : true;
          if (!sure) return;
        }
        const res = await api()?.remove(a.id);
        if (!res?.success) return toast(res?.message || 'Could not remove the addon');
        if (res.restartRequired) needsRestart = true;
        render();
      });
      actions.appendChild(rm);
    }
    return el('div', { class: 'pk-addon-row', 'data-addon-id': a.id }, [pkRoot.PolyKitAddonReview?.logo(a.logo), info, actions]);
  }

  async function install(file) {
    if (!file) return;
    if (!/\.pkaddon$/i.test(file.name || '')) return toast('Pick a .pkaddon file');
    if (file.size > maxMb() * 1024 * 1024) return toast(`That file is larger than ${maxMb()} MB`);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const about = await api()?.describe(bytes).catch((err) => ({ success: false, message: err?.message }));
    if (!about?.success) return toast(about?.message || 'That file is not a PolyKit addon');
    if (!(await pkRoot.PolyKitAddonReview?.open(about.addon))) return;
    const res = await api()?.install(bytes).catch((err) => ({ success: false, message: err?.message }));
    if (!res?.success) return toast(res?.message || 'That file is not a PolyKit addon');
    needsRestart = true;
    toast(`${res.addon?.name || 'Addon'} ${res.update ? 'updates' : 'installs'} when PolyKit restarts`);
    render();
  }

  function wire() {
    if (wired) return;
    wired = true;
    const input = $('set-addon-file');
    input?.addEventListener('change', async () => {
      const file = input.files?.[0];
      input.value = '';
      await install(file);
    });
    $('btn-set-addons-restart')?.addEventListener('click', () => api()?.restart());
    doc().addEventListener('polykit:addons-changed', () => render());
    // The list of installed addons lives in a popup, so a long list never crowds Settings.
    popup = pkRoot.PolyKitManageSheet?.create({
      id: 'addons-sheet',
      title: 'Addons',
      sub: 'Switching an addon off keeps it and its data. Changes take effect when PolyKit restarts.',
      body: [$('set-addons-list')],
      filter: { placeholder: 'Search addons…', rows: '.pk-addon-row' },
    }) || null;
    if (popup) $('set-addons-popup-parts')?.remove();
    $('btn-set-addons-manage')?.addEventListener('click', () => popup?.open());
  }

  /** The card's one line in place of the list: what is installed and what is on. */
  function drawSummary(list, active, safeMode) {
    const box = $('set-addons-summary');
    if (!box) return;
    box.classList.toggle('hidden', !list.length);
    if (!list.length) return popup?.close();
    const names = list.map((a) => a.name || a.id);
    $('set-addons-summary-main').textContent = list.length === 1
      ? `${names[0]} is ${safeMode ? 'off for now' : active ? 'on' : 'installed'}`
      : `${list.length} addons, ${active} on`;
    const sub = $('set-addons-summary-sub');
    // A problem with an addon must not hide inside the popup, so the summary line names the first one.
    const troubled = list
      .map((a) => ({ a, notes: [...new Set([...(a.notices || []), ...(pkRoot.PolyKitAddons?.notices?.(a.id) || [])])] }))
      .filter((x) => x.notes.length);
    sub.classList.toggle('is-warning', Boolean(troubled.length));
    if (troubled.length) {
      const first = troubled[0];
      sub.textContent = `${first.a.name || first.a.id}: ${first.notes[0]}${troubled.length > 1 ? ` (and ${troubled.length - 1} more to check)` : ''}`;
      return;
    }
    sub.textContent = list.length === 1
      ? [list[0].version && `v${list[0].version}`, list[0].author && `by ${list[0].author}`].filter(Boolean).join(' · ')
      : names.slice(0, 4).join(', ') + (names.length > 4 ? ', …' : '');
  }

  async function render() {
    wire();
    const host = $('set-addons-list');
    if (!host || !api()) return;
    const res = await api().list().catch(() => null);
    const list = res?.addons || [];
    const safeMode = Boolean(res?.safeMode);
    host.replaceChildren(...list.map((a) => row(a, safeMode)));
    const pending = list.some((a) => a.pendingInstall || a.pendingRemoval || a.pendingUpdate || a.pendingToggle);
    $('btn-set-addons-restart')?.classList.toggle('hidden', !(pending || needsRestart));
    const active = list.filter((a) => a.status === 'active' && !a.pendingInstall).length;
    drawSummary(list, active, safeMode);
    pkRoot.PolyKitOfficialAddonCard?.refresh();
    pkRoot.PolyKitAddonUpdates?.render(list);
    const badge = $('set-addons-badge');
    if (badge) {
      badge.textContent = list.length ? `${active} on` : 'None installed';
      badge.className = `pill ${active ? 'pill-submitted' : 'pill-neutral'}`;
    }
    const meta = $('set-addons-meta');
    if (meta) {
      meta.textContent = safeMode
        ? 'Addons are off for this session (safe mode). Restart PolyKit normally to turn them back on.'
        : pending
          ? 'Changes take effect when PolyKit restarts.'
          : list.length
            ? ''
            : 'No addons installed.';
    }
  }

  pkRoot.PolyKitSettingsAddons = {
    attach(ctx) {
      appCtx = ctx;
    },
    render,
    _statusOf: statusOf,
  };
})(typeof window !== 'undefined' ? window : globalThis);
