// PolyKit core: shared resizable, collapsible split-view sidebar helper.
// Used by Study Hub (Notebooks <-> Decks), Moodle Hub, Canvas Hub, and any addon split pane.
(function attachPolyKitSplitSidebar(global) {
  const groups = new Map();

  function wire({
    sidebar,
    resizer,
    collapseBtn,
    expandBtn,
    syncGroup = 'default',
    keys = {},
    defaultWidth = 300,
    minWidth = 200,
    maxWidth = 520,
    collapseThreshold = 130,
  } = {}) {
    if (!sidebar) return null;
    if (!groups.has(syncGroup)) {
      groups.set(syncGroup, new Set());
    }
    const registry = groups.get(syncGroup);
    for (const entry of [...registry]) {
      if (!entry.sidebar?.isConnected) registry.delete(entry);
    }
    const existing = [...registry].find((e) => e.sidebar === sidebar);
    if (!existing) {
      registry.add({ sidebar, expandBtn });
    } else {
      existing.expandBtn = expandBtn;
    }

    const W_KEY = keys.width || `polykit_${syncGroup}_sidebar_w`;
    const C_KEY = keys.collapsed || `polykit_${syncGroup}_sidebar_collapsed`;
    const legacyWidthKeys = Array.isArray(keys.legacyWidths)
      ? keys.legacyWidths
      : (keys.legacyWidth ? [keys.legacyWidth] : []);
    const legacyCollapsedKeys = Array.isArray(keys.legacyCollapsed)
      ? keys.legacyCollapsed
      : (typeof keys.legacyCollapsed === 'string' && keys.legacyCollapsed ? [keys.legacyCollapsed] : []);

    const readSavedWidth = () => {
      try {
        let raw = localStorage.getItem(W_KEY);
        if (raw === null) {
          for (const lk of legacyWidthKeys) {
            const candidate = localStorage.getItem(lk);
            if (candidate !== null) {
              raw = candidate;
              localStorage.setItem(W_KEY, candidate);
              break;
            }
          }
        }
        const w = Number(raw);
        return Number.isFinite(w) && w >= minWidth ? Math.min(maxWidth, Math.round(w)) : defaultWidth;
      } catch {
        return defaultWidth;
      }
    };

    const readSavedCollapsed = () => {
      try {
        const cur = localStorage.getItem(C_KEY);
        if (cur !== null) return cur === '1';
        for (const lk of legacyCollapsedKeys) {
          const candidate = localStorage.getItem(lk);
          if (candidate !== null) return candidate === '1';
        }
        return false;
      } catch {
        return false;
      }
    };

    const applyWidth = (px, persist = false) => {
      const clamped = Math.max(minWidth, Math.min(maxWidth, Math.round(px)));
      for (const entry of registry) {
        entry.sidebar?.style.setProperty('--split-list-width', `${clamped}px`);
      }
      if (persist) {
        try {
          localStorage.setItem(W_KEY, String(clamped));
          for (const lk of legacyWidthKeys) {
            if (localStorage.getItem(lk) !== null) localStorage.setItem(lk, String(clamped));
          }
        } catch {}
      }
    };

    const applyCollapsed = (collapsed, persist = true) => {
      const next = Boolean(collapsed);
      for (const entry of registry) {
        entry.sidebar?.classList.toggle('is-collapsed', next);
        entry.expandBtn?.classList.toggle('hidden', !next);
      }
      if (persist) {
        try {
          localStorage.setItem(C_KEY, next ? '1' : '0');
          for (const lk of legacyCollapsedKeys) {
            if (localStorage.getItem(lk) !== null) localStorage.setItem(lk, next ? '1' : '0');
          }
        } catch {}
      }
    };

    const applySelfCollapsed = (collapsed, persist = true) => {
      const next = Boolean(collapsed);
      sidebar.classList.toggle('is-collapsed', next);
      expandBtn?.classList.toggle('hidden', !next);
      if (persist) {
        try {
          localStorage.setItem(C_KEY, next ? '1' : '0');
        } catch {}
      }
    };

    const syncCollapse = keys.syncCollapse !== false;
    const setCollapsedImpl = syncCollapse ? applyCollapsed : applySelfCollapsed;

    applyWidth(readSavedWidth(), false);
    setCollapsedImpl(readSavedCollapsed(), false);

    if (collapseBtn && collapseBtn.dataset.sbBound !== '1') {
      collapseBtn.dataset.sbBound = '1';
      collapseBtn.addEventListener('click', () => setCollapsedImpl(true, true));
    }
    if (expandBtn && expandBtn.dataset.sbBound !== '1') {
      expandBtn.dataset.sbBound = '1';
      expandBtn.addEventListener('click', () => setCollapsedImpl(false, true));
    }

    if (resizer && resizer.dataset.sbBound !== '1') {
      resizer.dataset.sbBound = '1';
      let dragging = false;
      resizer.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        dragging = true;
        sidebar.classList.add('is-resizing');
        resizer.classList.add('is-dragging');
        document.body.classList.add('resizing-sidebar');
        try { resizer.setPointerCapture?.(e.pointerId); } catch {}
      });
      window.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const rect = sidebar.parentElement?.getBoundingClientRect();
        if (!rect) return;
        const w = e.clientX - rect.left;
        if (w < collapseThreshold) {
          setCollapsedImpl(true, false);
        } else {
          setCollapsedImpl(false, false);
          applyWidth(w, false);
        }
      });
      window.addEventListener('pointerup', (e) => {
        if (!dragging) return;
        dragging = false;
        sidebar.classList.remove('is-resizing');
        resizer.classList.remove('is-dragging');
        document.body.classList.remove('resizing-sidebar');
        const isCol = sidebar.classList.contains('is-collapsed');
        setCollapsedImpl(isCol, true);
        if (!isCol) {
          const curW = parseInt(getComputedStyle(sidebar).width, 10) || defaultWidth;
          applyWidth(curW, true);
        }
        try { resizer.releasePointerCapture?.(e.pointerId); } catch {}
      });
      resizer.addEventListener('dblclick', () => {
        setCollapsedImpl(false, true);
        applyWidth(defaultWidth, true);
      });
    }

    return {
      setCollapsed: (collapsed, persist = true) => setCollapsedImpl(collapsed, persist),
      setWidth: (px, persist = true) => applyWidth(px, persist),
      savedWidth: readSavedWidth,
      savedCollapsed: readSavedCollapsed,
      isCollapsed: () => sidebar.classList.contains('is-collapsed'),
    };
  }

  function syncGroup(syncGroupName = 'default', keys = {}, defaultWidth = 300) {
    const registry = groups.get(syncGroupName);
    if (!registry) return;
    const W_KEY = keys.width || `polykit_${syncGroupName}_sidebar_w`;
    const C_KEY = keys.collapsed || `polykit_${syncGroupName}_sidebar_collapsed`;
    let savedW = defaultWidth;
    let collapsed = false;
    try {
      const w = Number(localStorage.getItem(W_KEY));
      if (Number.isFinite(w) && w >= 200) savedW = Math.min(520, Math.round(w));
      collapsed = localStorage.getItem(C_KEY) === '1';
    } catch {}
    for (const entry of [...registry]) {
      if (!entry.sidebar?.isConnected) { registry.delete(entry); continue; }
      entry.sidebar.style.setProperty('--split-list-width', `${savedW}px`);
      if (keys.syncCollapse !== false) {
        entry.sidebar.classList.toggle('is-collapsed', collapsed);
        entry.expandBtn?.classList.toggle('hidden', !collapsed);
      }
    }
  }

  const api = { wire, syncGroup };
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  global.PolyKitSplitSidebar = api;
})(typeof window !== 'undefined' ? window : globalThis);
