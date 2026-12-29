// Surface actions renderer helper (UMD).
// Draws actions registered via api.surfaces.addAction() into named host containers (sidebar creation bars,
// ribbon groups, empty states, toolbars). With no addons registered, hosts stay empty and clean.
(function attachPolyKitSurfaceActions(global) {
  'use strict';

  const doc = () => global.document;
  const cleanText = (v, max = 60) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

  function iconNode(markup) {
    const helper = global.PolyKitTopbarButtons?.iconNode;
    return helper ? helper(markup) : null;
  }

  function createButton(action, ctx) {
    const btn = doc().createElement('button');
    btn.type = 'button';
    btn.dataset.addon = action.addonId;
    btn.dataset.surfaceAction = action.key;
    btn.title = cleanText(action.title || action.label, 120);
    const toneClass = action.tone === 'primary' ? ' is-primary' : action.tone === 'accent' ? ' is-accent' : '';
    const style = ctx?.style || 'create';
    if (style === 'ribbon-big') {
      btn.className = `pk-ribbon-big${toneClass}`;
    } else if (style === 'button') {
      btn.className = `btn${action.tone === 'primary' ? ' btn-primary' : action.tone === 'accent' ? ' btn-accent' : ''}${ctx?.size ? ` btn-${ctx.size}` : ''}`;
    } else {
      btn.className = `pk-side-create-btn${toneClass}`;
    }
    const svg = iconNode(action.icon);
    if (svg) btn.appendChild(svg);
    const span = doc().createElement('span');
    span.textContent = cleanText(action.label, 40);
    btn.appendChild(span);
    btn.addEventListener('click', () => {
      Promise.resolve()
        .then(() => action.run())
        .catch((err) => console.error(`[addons] ${action.addonId} surface action ${action.key}:`, err));
    });
    return btn;
  }

  /** The button behind which the rest waits, so a toolbar stays a toolbar with many addons. */
  function moreButton(actions, ctx) {
    const btn = createButton({ key: 'more', addonId: '', label: 'From your addons', run: () => {} }, ctx);
    btn.removeAttribute('data-addon');
    btn.addEventListener('click', () => global.PolyKitMenu.open({
      anchor: btn,
      label: 'From your addons',
      items: actions.map((action) => ({ label: cleanText(action.label, 40), run: () => createButton(action, ctx).click() })),
    }));
    return btn;
  }

  function renderInto(host, surface, ctx = {}) {
    if (!host || !global.PolyKitAddonSlots?.surfaceActions) return 0;
    host.querySelectorAll('[data-surface-action]').forEach((node) => node.remove());
    const actions = global.PolyKitAddonSlots.surfaceActions(surface);
    const { max = Infinity } = ctx;
    const shown = actions.length > max ? actions.slice(0, max - 1) : actions;
    for (const action of shown) host.appendChild(createButton(action, ctx));
    if (shown.length < actions.length) host.appendChild(moreButton(actions.slice(shown.length), ctx));
    return actions.length;
  }

  function bindHost(host, surface, getCtx = () => ({})) {
    if (!host) return () => {};
    const draw = () => renderInto(host, surface, getCtx());
    draw();
    const off = global.PolyKitAddonSlots?.onChange?.((what) => {
      if (what === 'surfaceActions' || what === 'rollback') draw();
    }) || (() => {});
    return off;
  }

  const api = { renderInto, bindHost };
  global.PolyKitSurfaceActions = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
