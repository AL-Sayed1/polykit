// Customizable sidebar "Web Links" section: manages addon-registered links and user custom links.
// - Hides the entire WEB LINKS header whenever zero links are visible (outside Today customize mode).
// - In Today customize mode: reorder (drag or Up/Down), edit (title, URL, icon/emoji), remove cleanly
//   (no persistent dock/tray; removed addon links stay hidden across reloads), and add either a custom
//   link or a link from installed addons (including previously removed ones).
(function attachPolyKitSidebarLinks(pkRoot) {
  'use strict';

  const STORAGE_KEY = 'polykit_sidebar_links_v1';
  const DEFAULT_ICON_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>';
  const EMOJI_CHOICES = ['', '🔗', '🎓', '📚', '🗓️', '📝', '💻', '🏛️', '📧', '🌐', '⭐', '📊', '🔬'];

  const cleanText = (v, max = 40) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);
  const slugify = (v) => String(v || 'link').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'link';

  function safeUrl(raw) {
    const s = String(raw || '').trim();
    if (!s) return '';
    try {
      const u = new URL(s);
      return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
    } catch {
      return '';
    }
  }

  function defaultState() {
    return { order: [], hidden: [], overrides: {}, custom: [] };
  }

  function loadState() {
    try {
      const raw = JSON.parse(pkRoot.localStorage?.getItem(STORAGE_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return defaultState();
      return {
        order: Array.isArray(raw.order) ? raw.order.filter((x) => typeof x === 'string') : [],
        hidden: Array.isArray(raw.hidden) ? raw.hidden.filter((x) => typeof x === 'string') : [],
        overrides: raw.overrides && typeof raw.overrides === 'object' ? raw.overrides : {},
        custom: Array.isArray(raw.custom) ? raw.custom.filter((x) => x && typeof x.id === 'string' && safeUrl(x.url)) : [],
      };
    } catch {
      return defaultState();
    }
  }

  function saveState(state) {
    try {
      pkRoot.localStorage?.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* storage unavailable */
    }
  }

  const instances = new WeakMap();

  function createController(doc) {
    let state = loadState();
    let arranging = false;
    let dragId = '';
    const addonLinks = new Map(); // id -> { id, addonId, label, url, title, removed }

    const sectionEl = () => doc.getElementById('sidebar-web-links-section');
    const slotEl = () => doc.getElementById('addon-links-slot');
    const addBtnEl = () => doc.getElementById('btn-sidebar-add-link');

    const ensureIconNode = (iconStr) => {
      const wrap = doc.createElement('span');
      wrap.className = 'nav-icon';
      const clean = String(iconStr || '').trim();
      if (clean) {
        const em = doc.createElement('span');
        em.className = 'sidebar-link-emoji';
        em.textContent = clean.slice(0, 4);
        wrap.appendChild(em);
      } else {
        wrap.innerHTML = DEFAULT_ICON_SVG;
      }
      return wrap;
    };

    const allKnownItems = () => {
      const map = new Map();
      for (const item of addonLinks.values()) {
        if (item.removed) continue;
        const ov = state.overrides[item.id] || {};
        map.set(item.id, {
          id: item.id,
          source: 'addon',
          addonId: item.addonId,
          label: cleanText(ov.label ?? item.label, 40) || item.label,
          url: safeUrl(ov.url ?? item.url) || item.url,
          title: cleanText(ov.label ?? item.title ?? item.label, 80),
          icon: typeof ov.icon === 'string' ? ov.icon : '',
        });
      }
      for (const c of state.custom) {
        const href = safeUrl(c.url);
        if (!href) continue;
        map.set(c.id, {
          id: c.id,
          source: 'custom',
          addonId: '',
          label: cleanText(c.label, 40) || href,
          url: href,
          title: cleanText(c.label || href, 80),
          icon: typeof c.icon === 'string' ? c.icon : '',
        });
      }
      return map;
    };

    const orderedVisibleItems = () => {
      const known = allKnownItems();
      const hidden = new Set(state.hidden);
      const out = [];
      const seen = new Set();
      for (const id of state.order) {
        if (seen.has(id) || hidden.has(id)) continue;
        const item = known.get(id);
        if (item) {
          out.push(item);
          seen.add(id);
        }
      }
      for (const [id, item] of known) {
        if (seen.has(id) || hidden.has(id)) continue;
        out.push(item);
        seen.add(id);
      }
      return out;
    };

    const syncOrderFromList = (items) => {
      const visibleIds = items.map((x) => x.id);
      const hiddenOnly = state.order.filter((id) => !visibleIds.includes(id));
      state.order = [...visibleIds, ...hiddenOnly];
      saveState(state);
    };

    const moveItem = (id, delta) => {
      const items = orderedVisibleItems();
      const idx = items.findIndex((x) => x.id === id);
      const target = idx + delta;
      if (idx < 0 || target < 0 || target >= items.length) return;
      const [moved] = items.splice(idx, 1);
      items.splice(target, 0, moved);
      syncOrderFromList(items);
      render();
    };

    const removeItem = (id) => {
      if (addonLinks.has(id)) {
        if (!state.hidden.includes(id)) state.hidden.push(id);
        saveState(state);
      } else {
        state.custom = state.custom.filter((c) => c.id !== id);
        state.order = state.order.filter((x) => x !== id);
        delete state.overrides[id];
        saveState(state);
      }
      render();
    };

    const restoreAddonLink = (id) => {
      state.hidden = state.hidden.filter((x) => x !== id);
      if (!state.order.includes(id)) state.order.push(id);
      saveState(state);
      render();
    };

    const buildLinkFormBody = ({ initialLabel = '', initialUrl = '', initialIcon = '' } = {}) => {
      let chosenIcon = String(initialIcon || '');
      const wrap = doc.createElement('div');
      wrap.className = 'sidebar-link-form';
      wrap.innerHTML = `
        <label class="sidebar-link-field">
          <span>Title</span>
          <input type="text" class="input" data-sl="label" maxlength="40" placeholder="e.g. Student Portal" />
        </label>
        <label class="sidebar-link-field">
          <span>URL</span>
          <input type="url" class="input" data-sl="url" placeholder="https://example.edu" />
        </label>
        <div class="sidebar-link-field">
          <span>Icon / Emoji</span>
          <div class="sidebar-link-icon-grid" data-sl="grid"></div>
          <input type="text" class="input" data-sl="emoji" maxlength="4" placeholder="Or type any emoji" />
        </div>
        <div class="sidebar-link-error hidden" data-sl="error"></div>`;
      const labelEl = wrap.querySelector('[data-sl="label"]');
      const urlEl = wrap.querySelector('[data-sl="url"]');
      const emojiEl = wrap.querySelector('[data-sl="emoji"]');
      const gridEl = wrap.querySelector('[data-sl="grid"]');
      const errEl = wrap.querySelector('[data-sl="error"]');
      labelEl.value = initialLabel;
      urlEl.value = initialUrl;
      emojiEl.value = EMOJI_CHOICES.includes(chosenIcon) ? '' : chosenIcon;

      const syncGrid = () => {
        gridEl.querySelectorAll('.sidebar-link-icon-opt').forEach((b) => {
          b.classList.toggle('active', b.dataset.icon === chosenIcon);
        });
      };
      for (const em of EMOJI_CHOICES) {
        const b = doc.createElement('button');
        b.type = 'button';
        b.className = 'sidebar-link-icon-opt';
        b.dataset.icon = em;
        b.title = em ? `Use ${em}` : 'Default link icon';
        b.innerHTML = em ? '' : DEFAULT_ICON_SVG;
        if (em) b.textContent = em;
        b.addEventListener('click', () => {
          chosenIcon = em;
          emojiEl.value = '';
          syncGrid();
        });
        gridEl.appendChild(b);
      }
      emojiEl.addEventListener('input', () => {
        chosenIcon = emojiEl.value.trim();
        syncGrid();
      });
      syncGrid();

      return {
        el: wrap,
        read() {
          const label = cleanText(labelEl.value, 40);
          const url = safeUrl(urlEl.value);
          const icon = (emojiEl.value.trim() || chosenIcon).slice(0, 4);
          if (!label) {
            errEl.textContent = 'Enter a link title.';
            errEl.classList.remove('hidden');
            return null;
          }
          if (!url) {
            errEl.textContent = 'Enter a valid http:// or https:// URL.';
            errEl.classList.remove('hidden');
            return null;
          }
          errEl.classList.add('hidden');
          return { label, url, icon };
        },
      };
    };

    const openEditModal = (item) => {
      const Sheet = pkRoot.PolyKitSheet;
      if (!Sheet?.open) return;
      const form = buildLinkFormBody({
        initialLabel: item.label,
        initialUrl: item.url,
        initialIcon: item.icon,
      });
      Sheet.open({
        title: 'Edit web link',
        body: form.el,
        buttons: [
          { label: 'Cancel', value: null },
          {
            label: 'Save',
            primary: true,
            value: () => {
              const vals = form.read();
              if (!vals) return undefined;
              if (item.source === 'custom') {
                const target = state.custom.find((c) => c.id === item.id);
                if (target) {
                  target.label = vals.label;
                  target.url = vals.url;
                  target.icon = vals.icon;
                }
              } else {
                state.overrides[item.id] = { label: vals.label, url: vals.url, icon: vals.icon };
              }
              saveState(state);
              render();
              return true;
            },
          },
        ],
      });
    };

    const openAddModal = () => {
      const Sheet = pkRoot.PolyKitSheet;
      if (!Sheet?.open) return;
      let tab = 'custom';
      const wrap = doc.createElement('div');
      wrap.className = 'sidebar-link-modal';

      const tabs = doc.createElement('div');
      tabs.className = 'segmented sidebar-link-tabs';
      tabs.innerHTML = `
        <button type="button" class="active" data-sl-tab="custom">Custom link</button>
        <button type="button" data-sl-tab="addon">From installed addons</button>`;
      wrap.appendChild(tabs);

      const form = buildLinkFormBody();
      wrap.appendChild(form.el);

      const addonPane = doc.createElement('div');
      addonPane.className = 'sidebar-link-addon-list hidden';
      const liveAddons = [...addonLinks.values()].filter((x) => !x.removed);
      if (!liveAddons.length) {
        const empty = doc.createElement('p');
        empty.className = 'pk-muted-text';
        empty.textContent = 'No installed addons expose sidebar web links.';
        addonPane.appendChild(empty);
      } else {
        for (const a of liveAddons) {
          const isHidden = state.hidden.includes(a.id);
          const row = doc.createElement('div');
          row.className = 'sidebar-link-addon-row';
          const info = doc.createElement('div');
          info.className = 'sidebar-link-addon-info';
          const name = doc.createElement('strong');
          name.textContent = a.label;
          const meta = doc.createElement('span');
          meta.className = 'pk-muted-text';
          meta.textContent = `${a.addonId} · ${a.url}`;
          info.append(name, meta);
          const act = doc.createElement('button');
          act.type = 'button';
          act.className = isHidden ? 'btn btn-primary btn-xs' : 'btn btn-ghost btn-xs';
          act.textContent = isHidden ? 'Add' : 'In sidebar';
          act.disabled = !isHidden;
          if (isHidden) {
            act.addEventListener('click', () => {
              restoreAddonLink(a.id);
              act.textContent = 'In sidebar';
              act.className = 'btn btn-ghost btn-xs';
              act.disabled = true;
            });
          }
          row.append(info, act);
          addonPane.appendChild(row);
        }
      }
      wrap.appendChild(addonPane);

      tabs.querySelectorAll('[data-sl-tab]').forEach((b) => {
        b.addEventListener('click', () => {
          tab = b.dataset.slTab;
          tabs.querySelectorAll('[data-sl-tab]').forEach((x) => x.classList.toggle('active', x.dataset.slTab === tab));
          form.el.classList.toggle('hidden', tab !== 'custom');
          addonPane.classList.toggle('hidden', tab !== 'addon');
        });
      });

      Sheet.open({
        title: 'Add web link',
        body: wrap,
        buttons: [
          { label: 'Close', value: null },
          {
            label: 'Add Link',
            primary: true,
            value: () => {
              if (tab !== 'custom') return true;
              const vals = form.read();
              if (!vals) return undefined;
              const id = `custom:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
              state.custom.push({ id, label: vals.label, url: vals.url, icon: vals.icon });
              state.order.push(id);
              saveState(state);
              render();
              return true;
            },
          },
        ],
      });
    };

    const render = () => {
      const section = sectionEl();
      const slot = slotEl();
      if (!slot) return;

      const items = orderedVisibleItems();
      slot.innerHTML = '';
      if (section) {
        section.classList.toggle('is-arranging', arranging);
        section.classList.toggle('hidden', items.length === 0 && !arranging);
      }

      const addBtn = addBtnEl();
      if (addBtn && !addBtn.dataset.bound) {
        addBtn.dataset.bound = '1';
        addBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          openAddModal();
        });
      }

      items.forEach((item, idx) => {
        const row = doc.createElement('div');
        row.className = 'sidebar-link-row';
        row.dataset.linkId = item.id;
        if (item.addonId) row.dataset.addon = item.addonId;
        if (arranging) {
          row.draggable = true;
          row.addEventListener('dragstart', (e) => {
            dragId = item.id;
            row.classList.add('is-dragging');
            try { e.dataTransfer?.setData('text/plain', item.id); } catch {}
          });
          row.addEventListener('dragend', () => {
            dragId = '';
            row.classList.remove('is-dragging');
            slot.querySelectorAll('.is-drag-over').forEach((n) => n.classList.remove('is-drag-over'));
          });
          row.addEventListener('dragover', (e) => {
            if (!dragId || dragId === item.id) return;
            e.preventDefault();
            row.classList.add('is-drag-over');
          });
          row.addEventListener('dragleave', () => row.classList.remove('is-drag-over'));
          row.addEventListener('drop', (e) => {
            e.preventDefault();
            row.classList.remove('is-drag-over');
            const fromId = dragId || (() => { try { return e.dataTransfer?.getData('text/plain') || ''; } catch { return ''; } })();
            if (!fromId || fromId === item.id) return;
            const cur = orderedVisibleItems();
            const fromIdx = cur.findIndex((x) => x.id === fromId);
            const toIdx = cur.findIndex((x) => x.id === item.id);
            if (fromIdx < 0 || toIdx < 0) return;
            const [moved] = cur.splice(fromIdx, 1);
            cur.splice(toIdx, 0, moved);
            syncOrderFromList(cur);
            render();
          });
        }

        const btn = doc.createElement('button');
        btn.type = 'button';
        btn.className = 'nav-btn';
        if (item.addonId) btn.dataset.addon = item.addonId;
        btn.title = arranging ? `${item.label} — drag to reorder` : item.title;
        const left = doc.createElement('span');
        left.className = 'nav-btn-left';
        const lbl = doc.createElement('span');
        lbl.className = 'nav-label';
        lbl.textContent = item.label;
        left.append(ensureIconNode(item.icon), lbl);
        btn.appendChild(left);
        btn.addEventListener('click', () => {
          if (arranging) return;
          pkRoot.polykit?.window?.openExternal?.(item.url);
        });
        row.appendChild(btn);

        if (arranging) {
          const actions = doc.createElement('div');
          actions.className = 'sidebar-link-actions';
          const mkAct = (label, title, disabled, onClick) => {
            const ab = doc.createElement('button');
            ab.type = 'button';
            ab.className = 'sidebar-link-act';
            ab.textContent = label;
            ab.title = title;
            ab.setAttribute('aria-label', title);
            ab.disabled = disabled;
            ab.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
            return ab;
          };
          actions.append(
            mkAct('↑', 'Move link up', idx === 0, () => moveItem(item.id, -1)),
            mkAct('↓', 'Move link down', idx === items.length - 1, () => moveItem(item.id, 1)),
            mkAct('✎', 'Edit link', false, () => openEditModal(item)),
            mkAct('×', 'Remove link', false, () => removeItem(item.id)),
          );
          row.appendChild(actions);
        }

        slot.appendChild(row);
      });
    };

    const registerAddonLink = ({ addonId, label, url, title }) => {
      const baseId = `addon:${addonId}:${slugify(label || url)}`;
      let linkId = baseId;
      let n = 2;
      while (addonLinks.has(linkId) && !addonLinks.get(linkId).removed) {
        linkId = `${baseId}-${n}`;
        n += 1;
      }
      const entry = {
        id: linkId,
        addonId,
        label: cleanText(label, 40) || 'Link',
        url: safeUrl(url) || url,
        title: cleanText(title || label, 80),
        removed: false,
      };
      addonLinks.set(linkId, entry);
      render();
      return {
        id: linkId,
        remove() {
          if (entry.removed) return;
          entry.removed = true;
          addonLinks.delete(linkId);
          render();
        },
      };
    };

    const setArranging = (on) => {
      arranging = Boolean(on);
      render();
    };

    const reset = () => {
      state.order = [];
      state.hidden = [];
      saveState(state);
      render();
    };

    // Initial render so empty header stays hidden immediately on boot.
    render();

    return { registerAddonLink, setArranging, reset, render, openAddModal, getState: () => ({ ...state }) };
  }

  function get(doc = pkRoot.document) {
    if (!doc) return null;
    if (!instances.has(doc)) instances.set(doc, createController(doc));
    return instances.get(doc);
  }

  pkRoot.PolyKitSidebarLinks = { get };
  if (typeof module !== 'undefined' && module.exports) module.exports = { get };
})(typeof window !== 'undefined' ? window : globalThis);
