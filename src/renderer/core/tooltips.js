// Unified in-app hover tooltips matching PolyKit's .toolbar-hover-card Warm Studio styling.
// - Intercepts native [title] attributes so the OS tooltip never clashes with the in-app card.
// - Supports rich data-tip-title / data-tip-desc / data-tip-meta / data-tip-kbd / data-tip-delay.
// - Every tooltip waits the same 750ms hover delay independently (no shared warm-group wait pool).
(function attachPolyKitTooltips(pkRoot) {
  'use strict';

  const DEFAULT_DELAY_MS = 750;
  const GAP_PX = 8;
  const EDGE_PX = 8;
  const SKIP_WRAP_SELECTOR = '.toolbar-search-wrap, .toolbar-pomo-wrap, .toolbar-sync-wrap, .toolbar-addon-wrap, .pk-hint-wrap, .course-offline-wrap';
  const TRIGGER_SELECTOR = '[data-tip-title], [data-tip-desc], [data-tip], [title], [data-pk-orig-title]';
  const SHORTCUT_RE = /^(.*?)\s*\(((?:Ctrl|Cmd|Alt|Opt|Option|Shift|Mod|Win|Meta|⌘|⌥|⇧|⌃)[^)]{0,24})\)\s*$/i;

  function parseTitle(raw) {
    const clean = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!clean) return null;
    let title = clean;
    let kbd = '';
    const m = clean.match(SHORTCUT_RE);
    if (m && m[1].trim()) {
      title = m[1].trim();
      kbd = m[2].trim();
    }
    const dashIdx = title.indexOf(' — ');
    if (dashIdx > 0) {
      return {
        title: title.slice(0, dashIdx).trim(),
        desc: title.slice(dashIdx + 3).trim(),
        kbd,
        meta: '',
      };
    }
    return { title, desc: '', kbd, meta: '' };
  }

  function install(doc = pkRoot.document) {
    if (!doc || doc.__pkTooltipsInstalled) return;
    doc.__pkTooltipsInstalled = true;

    let tipEl = null;
    let activeTarget = null;
    let stashedOnlyTarget = null;
    let showTimer = null;

    const ensureEl = () => {
      if (tipEl && tipEl.isConnected) return tipEl;
      tipEl = doc.createElement('div');
      tipEl.id = 'pk-app-tooltip';
      tipEl.className = 'pk-app-tooltip';
      tipEl.setAttribute('role', 'tooltip');
      tipEl.setAttribute('aria-hidden', 'true');
      doc.body.appendChild(tipEl);
      return tipEl;
    };

    const stashTitle = (el) => {
      if (!el || typeof el.getAttribute !== 'function') return;
      if (el.hasAttribute('title')) {
        const cur = el.getAttribute('title');
        if (cur) el.dataset.pkOrigTitle = cur;
        el.removeAttribute('title');
      }
    };

    const restoreTitle = (el) => {
      if (!el || !el.dataset || el.dataset.pkOrigTitle === undefined) return;
      if (!el.hasAttribute('title')) {
        el.setAttribute('title', el.dataset.pkOrigTitle);
      }
      delete el.dataset.pkOrigTitle;
    };

    const readSpec = (el) => {
      const ds = el.dataset || {};
      if (ds.tipTitle || ds.tipDesc || ds.tipMeta) {
        return {
          title: ds.tipTitle || '',
          desc: ds.tipDesc || '',
          kbd: ds.tipKbd || '',
          meta: ds.tipMeta || '',
        };
      }
      if (ds.tip) return parseTitle(ds.tip);
      const rawTitle = ds.pkOrigTitle || el.getAttribute('title') || '';
      return parseTitle(rawTitle);
    };

    const delayFor = (el) => {
      const raw = el.dataset?.tipDelay;
      if (raw !== undefined && raw !== '') {
        const n = Number(raw);
        if (Number.isFinite(n) && n >= 0) return n;
      }
      return DEFAULT_DELAY_MS;
    };

    const position = (target, box, trInput = null) => {
      const tr = trInput || target.getBoundingClientRect();
      const br = box.getBoundingClientRect();
      const vw = pkRoot.innerWidth || doc.documentElement.clientWidth || 1024;
      const vh = pkRoot.innerHeight || doc.documentElement.clientHeight || 768;

      const sidebar = target.closest?.('#sidebar, .sidebar');
      const preferRight = Boolean(sidebar) || target.dataset?.tipSide === 'right';
      if (preferRight) {
        const anchorRight = sidebar ? sidebar.getBoundingClientRect().right : tr.right;
        if (anchorRight + GAP_PX + br.width + EDGE_PX <= vw) {
          const left = anchorRight + GAP_PX;
          const top = Math.max(EDGE_PX, Math.min(vh - br.height - EDGE_PX, tr.top + tr.height / 2 - br.height / 2));
          box.style.left = `${Math.round(left)}px`;
          box.style.top = `${Math.round(top)}px`;
          box.classList.remove('is-above');
          box.classList.add('is-right');
          return;
        }
      }

      box.classList.remove('is-right');
      let left = tr.left + tr.width / 2 - br.width / 2;
      left = Math.max(EDGE_PX, Math.min(vw - br.width - EDGE_PX, left));

      let top = tr.bottom + GAP_PX;
      let above = false;
      if (top + br.height + EDGE_PX > vh && tr.top - br.height - GAP_PX >= EDGE_PX) {
        top = tr.top - br.height - GAP_PX;
        above = true;
      }
      top = Math.max(EDGE_PX, Math.min(vh - br.height - EDGE_PX, top));
      box.style.left = `${Math.round(left)}px`;
      box.style.top = `${Math.round(top)}px`;
      box.classList.toggle('is-above', above);
    };

    const hide = (restore = true) => {
      if (showTimer) {
        clearTimeout(showTimer);
        showTimer = null;
      }
      const prev = activeTarget;
      activeTarget = null;
      if (restore && prev) restoreTitle(prev);
      if (tipEl && tipEl.classList.contains('is-visible')) {
        tipEl.classList.remove('is-visible');
        tipEl.setAttribute('aria-hidden', 'true');
      }
    };

    const renderAndShow = (target) => {
      if (!target || !target.isConnected) return hide(false);
      const tr = target.getBoundingClientRect();
      if (tr.width === 0 && tr.height === 0) return hide();
      const spec = readSpec(target);
      if (!spec || (!spec.title && !spec.desc)) return hide();
      const box = ensureEl();
      box.innerHTML = '';

      if (spec.title || spec.kbd) {
        const head = doc.createElement('div');
        head.className = 'pk-tip-head';
        if (spec.title) {
          const t = doc.createElement('span');
          t.className = 'pk-tip-title';
          t.textContent = spec.title;
          head.appendChild(t);
        }
        if (spec.kbd) {
          const k = doc.createElement('kbd');
          k.className = 'kbd pk-tip-kbd';
          k.textContent = spec.kbd;
          head.appendChild(k);
        }
        box.appendChild(head);
      }
      if (spec.desc) {
        const d = doc.createElement('div');
        d.className = 'pk-tip-desc';
        d.textContent = spec.desc;
        box.appendChild(d);
      }
      if (spec.meta) {
        const m = doc.createElement('div');
        m.className = 'pk-tip-meta';
        m.textContent = spec.meta;
        box.appendChild(m);
      }

      position(target, box, tr);
      box.setAttribute('aria-hidden', 'false');
      box.classList.add('is-visible');
    };

    // The note editor redraws any of its own content whose attributes change. Moving a title aside there redrew the
    // element under the pointer again and again, so it could not be clicked. That content keeps its title; a
    // data-tip there still gets the in-app card, because reading one changes nothing.
    const isEditorContent = (el) => {
      const editor = el.closest('.ProseMirror');
      if (!editor) return false;
      const widget = el.closest('.ProseMirror-widget');
      return !(widget && editor.contains(widget));
    };

    const findTrigger = (node) => {
      if (!node || typeof node.closest !== 'function') return null;
      const el = node.closest(TRIGGER_SELECTOR);
      if (!el) return null;
      if (el.tagName === 'title' || el.tagName === 'TITLE') return null;
      if (el.hasAttribute?.('title') && isEditorContent(el)) return null;
      if (el.closest(SKIP_WRAP_SELECTOR)?.querySelector('.toolbar-hover-card')) return { el, suppressOnly: true };
      return { el, suppressOnly: false };
    };

    const clearSuppressed = () => {
      if (stashedOnlyTarget) {
        restoreTitle(stashedOnlyTarget);
        stashedOnlyTarget = null;
      }
    };

    const enter = (node) => {
      const found = findTrigger(node);
      if (!found) {
        clearSuppressed();
        if (activeTarget) hide();
        return;
      }
      const { el: target, suppressOnly } = found;
      if (suppressOnly) {
        if (activeTarget) hide();
        if (stashedOnlyTarget !== target) {
          clearSuppressed();
          stashTitle(target);
          stashedOnlyTarget = target;
        }
        return;
      }
      clearSuppressed();
      if (target === activeTarget) return;
      hide();
      activeTarget = target;
      stashTitle(target);
      const spec = readSpec(target);
      if (!spec || (!spec.title && !spec.desc)) {
        hide();
        return;
      }
      const delay = delayFor(target);
      if (delay <= 0) renderAndShow(target);
      else {
        showTimer = setTimeout(() => {
          showTimer = null;
          if (activeTarget === target) renderAndShow(target);
        }, delay);
      }
    };

    doc.addEventListener('pointerover', (e) => enter(e.target), true);
    doc.addEventListener('pointerout', (e) => {
      if (stashedOnlyTarget && (!e.relatedTarget || !stashedOnlyTarget.contains?.(e.relatedTarget)) && stashedOnlyTarget.contains?.(e.target)) {
        clearSuppressed();
      }
      if (!activeTarget) return;
      if (e.relatedTarget && activeTarget.contains?.(e.relatedTarget)) return;
      if (activeTarget.contains?.(e.target)) hide();
    }, true);
    doc.addEventListener('focusin', (e) => enter(e.target), true);
    doc.addEventListener('focusout', (e) => {
      if (stashedOnlyTarget && stashedOnlyTarget.contains?.(e.target)) clearSuppressed();
      if (activeTarget && activeTarget.contains?.(e.target)) hide();
    }, true);
    doc.addEventListener('pointerdown', () => hide(), true);
    doc.addEventListener('click', () => hide(), true);
    doc.addEventListener('scroll', () => hide(), true);
    doc.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') hide();
    }, true);
    pkRoot.addEventListener?.('resize', () => hide());
    pkRoot.addEventListener?.('blur', () => hide());
    return { hide };
  }

  let activeCtl = null;
  const hide = () => activeCtl?.hide?.();
  pkRoot.PolyKitTooltips = { install: (d) => { activeCtl = install(d) || activeCtl; return activeCtl; }, hide, parseTitle };
  if (typeof pkRoot.document !== 'undefined') {
    if (pkRoot.document.readyState === 'loading') {
      pkRoot.document.addEventListener('DOMContentLoaded', () => { activeCtl = install(pkRoot.document) || activeCtl; }, { once: true });
    } else {
      activeCtl = install(pkRoot.document) || activeCtl;
    }
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { install, parseTitle };
})(typeof window !== 'undefined' ? window : globalThis);
