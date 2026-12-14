// What Spotlight draws: its result rows and filter menu. The app's sheet and desktop Kip's Spotlight window both
// call this, so the two cannot drift apart. Every value is escaped here.
(function (root) {
  'use strict';

  function highlightSnippet(esc, text, terms = []) {
    const clean = String(text || '').trim();
    if (!clean) return '';
    const escaped = esc(clean);
    const validTerms = (Array.isArray(terms) ? terms : [])
      .map((t) => String(t || '').trim())
      .filter((t) => t.length >= 2)
      .sort((a, b) => b.length - a.length);
    if (!validTerms.length) return escaped;
    const pattern = validTerms.map((t) => esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    if (!pattern) return escaped;
    return escaped.replace(new RegExp(`(${pattern})`, 'gi'), '<mark class="spotlight-mark">$1</mark>');
  }

  function resultsHtml({ items, activeIdx, emptyMessage, esc }) {
    if (!items.length) {
      return `<div style="padding:18px; text-align:center; color:var(--text-tertiary); font-size:12.5px;">${esc(emptyMessage)}</div>`;
    }
    return items
      .map((it, i) => {
        const activeCls = i === activeIdx ? 'spotlight-active selected' : '';
        if (it.kind === 'cmd-preview') {
          return `
            <div class="master-item spotlight-item is-cmd-preview ${activeCls}" data-sp-idx="${i}">
              <div class="spotlight-cmd-head">
                <div class="wrap-flex" style="gap:6px; align-items:center;">
                  <span class="pill ${esc(it.badgeClass || 'pill-accent')} mono">${esc(it.badge || 'Action')}</span>
                  ${it.subBadge ? `<span class="pill pill-neutral mono">${esc(it.subBadge)}</span>` : ''}
                </div>
                <div class="wrap-flex">
                  <span class="spotlight-cmd-hint mono">${esc(it.enterHint || 'Press Enter')}</span>
                  ${it.edit ? `<button type="button" class="btn btn-sm" data-sp-edit>Edit <kbd class="kbd">${esc(root.PolyKitPlatform.formatShortcut('Mod+E'))}</kbd></button>` : ''}
                </div>
              </div>
              <div class="spotlight-cmd-title">${esc(it.title || it.label)}</div>
              ${Array.isArray(it.chips) && it.chips.length ? `
                <div class="spotlight-cmd-chips">
                  ${it.chips.map((c) => `<span class="pill ${esc(c.cls || 'pill-neutral')} mono">${esc(c.text)}</span>`).join('')}
                </div>
              ` : ''}
              ${it.footer ? `<div style="font-size:11.5px; color:var(--text-secondary);">${esc(it.footer)}</div>` : ''}
            </div>
          `;
        }
        if (it.kind === 'vault-hit') {
          const loc = [it.courseShortname, it.locationLabel].filter(Boolean).join(' · ');
          const metaBits = [it.moduleName, it.matchCount > 1 ? `${it.matchCount} matches` : '1 match'].filter(Boolean);
          const snippetHtml = it.snippet ? highlightSnippet(esc, it.snippet, it.matchedTerms) : '';
          return `
            <div class="master-item spotlight-item is-vault-hit ${activeCls}" data-sp-idx="${i}">
              <div class="spotlight-hit-head">
                <span class="spotlight-hit-ext">${esc(it.ext || 'FILE')}</span>
                <span class="spotlight-hit-file">${esc(it.filename || it.label)}</span>
                ${loc ? `<span class="spotlight-hit-loc">${esc(loc)}</span>` : ''}
              </div>
              ${snippetHtml ? `<div class="spotlight-hit-snippet">${snippetHtml}</div>` : ''}
              <div class="spotlight-hit-meta">${esc(metaBits.join(' · '))}</div>
            </div>
          `;
        }
        const showSub = it.sub && (!it.badge || String(it.sub).toLowerCase() !== String(it.badge).toLowerCase());
        return `
          <div class="master-item spotlight-item spotlight-item-std ${activeCls}" data-sp-idx="${i}">
            <span class="spotlight-item-main">${it.badge ? `<span class="spotlight-badge">${esc(it.badge)}</span>` : ''}${esc(it.label)}</span>
            ${showSub ? `<span class="spotlight-item-sub">${esc(it.sub)}</span>` : ''}
          </div>
        `;
      })
      .join('');
  }

  function filterMenuHtml(defs, esc) {
    return defs
      .map((grp) => `
        <div>
          <div class="spotlight-filter-group-title">${esc(grp.section)}</div>
          <div class="spotlight-filter-list">
            ${grp.items.map((it) => `
              <button type="button" class="spotlight-filter-opt" data-sp-filter="${esc(it.token)}" role="menuitem">
                <span class="spotlight-filter-tok">${esc(it.label)}</span>
                <span class="spotlight-filter-copy">
                  <span class="spotlight-filter-title">${esc(it.title)}</span>
                  <span class="spotlight-filter-desc">${esc(it.desc)}</span>
                </span>
              </button>
            `).join('')}
          </div>
        </div>
      `)
      .join('');
  }

  const RESIZE = { duration: 170, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' };

  /**
   * Draws the rows and glides the list to its new height. While a search is `pending` the height is held, so
   * the list only resizes once results have settled.
   */
  function applyResults(box, html, pending) {
    const from = box.firstElementChild ? box.offsetHeight : 0;
    box.getAnimations?.().forEach((a) => a.cancel());
    box.style.height = '';
    box.innerHTML = html;
    if (!from) return;
    if (pending) {
      box.style.height = `${from}px`;
      return;
    }
    const to = box.offsetHeight;
    if (!to || to === from || root.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    box.animate?.([{ height: `${from}px` }, { height: `${to}px` }], RESIZE);
  }

  root.PolyKitSpotlightView = { resultsHtml, filterMenuHtml, highlightSnippet, applyResults };
})(typeof window !== 'undefined' ? window : globalThis);
