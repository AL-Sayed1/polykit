// PolyKit renderer feature: a PolyKit file opened from Explorer, Finder or a file manager (see
// src/main/openFiles.js). Each kind goes through the same import as its own Import button:
//   .pkaddon   asks first, names the addon, then installs it for the next start (like Settings → Addons)
//   .polydeck  becomes a deck in Study Hub
//   .polynote  becomes a notebook or page in Study Hub → Notebooks
//   .pkwidget  joins Today (a shared AI widget still waits for its review, as when it is dropped on Today)
(function attachPolyKitOpenFiles(pkRoot) {
  'use strict';

  let appCtx = null;
  let started = false;
  const handled = new Set();
  let chain = Promise.resolve();

  const api = () => appCtx?.polykit || pkRoot.polykit;
  const toast = (...args) => appCtx?.toast?.(...args);
  const goTo = (view) => appCtx?.api?.switchView?.(view);
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const click = (id) => pkRoot.document?.getElementById(id)?.click();

  async function openAddon(entry) {
    const about = await api().files.describeAddon(entry.id);
    if (!about?.success) {
      api().files.dismiss(entry.id);
      toast(about?.message || `${entry.name} is not an addon PolyKit can install.`);
      return;
    }
    const a = about.addon;
    const sure = await pkRoot.PolyKitSheet?.confirm?.({
      title: `Install ${a.name}${a.version ? ` ${a.version}` : ''}?`,
      text: [
        a.author && `By ${a.author}.`,
        a.description,
        'Only install addons from people you trust: an addon runs with the same access as PolyKit. It starts the next time PolyKit opens.',
      ].filter(Boolean).join(' '),
      confirmLabel: 'Install',
    });
    if (!sure) {
      api().files.dismiss(entry.id);
      return;
    }
    const res = await api().files.installAddon(entry.id);
    if (!res?.success) {
      toast(res?.message || 'The addon could not be installed.');
      return;
    }
    pkRoot.PolyKitSettingsAddons?.render?.();
    toast(`${a.name} ${res.update ? 'updates' : 'installs'} when PolyKit restarts.`, {
      actionLabel: 'Restart Now',
      onAction: () => api().addons?.restart?.(),
      duration: 10000,
    });
  }

  async function openDeck(entry) {
    goTo('study');
    await wait(300);
    click('study-tab-practice');
    const res = await api().study.importDeck({ openId: entry.id });
    if (res?.success && res.deck) {
      toast(`Imported "${res.deck.title}" (${res.deck.cards?.length || 0} items)`);
      await appCtx?.api?.loadStudyHub?.(res.deck.id);
    } else {
      toast(res?.message || `${entry.name} could not be imported.`);
    }
  }

  async function openNotebook(entry) {
    goTo('study');
    await wait(300);
    click('study-tab-notes');
    const res = await api().notebook.importBundle({ parentId: null, openId: entry.id });
    if (!res?.success) {
      toast(res?.message || `${entry.name} could not be imported.`);
      return;
    }
    const done = res.data || res;
    toast(`Imported ${done.pages || 1} ${done.pages === 1 ? 'page' : 'pages'}${done.cards ? ` and ${done.cards} ${done.cards === 1 ? 'card' : 'cards'}` : ''}.`);
    await appCtx?.features?.notebookTree?.refresh?.();
    if (done.kind === 'page' && done.id) await appCtx?.features?.notebook?.openDoc?.({ kind: 'page', id: done.id });
  }

  async function openWidget(entry) {
    goTo('dashboard');
    await wait(300);
    const bento = appCtx?.features?.todayBento;
    if (bento?.openSharedFile) await bento.openSharedFile(entry.id);
    else toast('Open Today to add this widget.');
  }

  const OPENERS = { addon: openAddon, deck: openDeck, notebook: openNotebook, widget: openWidget };

  function handle(entry) {
    if (!entry?.id || handled.has(entry.id)) return;
    handled.add(entry.id);
    const run = OPENERS[entry.kind];
    if (!run) return;
    // One at a time, so two files opened together do not ask over each other.
    chain = chain.then(() => run(entry)).catch((err) => toast(err?.message || `${entry.name} could not be opened.`));
  }

  pkRoot.PolyKitOpenFiles = {
    attach(ctx) {
      appCtx = ctx;
    },
    /** Called once the app has loaded, so every import above has its page ready. */
    async start() {
      if (started || !api()?.files) return;
      started = true;
      api().files.onOpened?.(handle);
      const res = await api().files.pending().catch(() => null);
      for (const entry of res?.files || []) handle(entry);
    },
    _openers: OPENERS,
  };
})(typeof window !== 'undefined' ? window : globalThis);
