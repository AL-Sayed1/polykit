/* PolyKit Docs on the web: the in-app Help's live demos, search, menus and "On this page", without the app around it. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const view = $('view-help');
  if (!view) return;
  const rail = view.querySelector('.pk-docs-rail');
  const article = $('help-doc-article');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const site = window.PolyKitSite || { keyOs: () => 'win', toast: () => {} };
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------------------------------------------------------------- live demos and try-it sandboxes
  // The demos draw keys for the computer the reader picked; switching remounts them.
  let mounted = [];
  const platform = () => (site.keyOs() === 'mac' ? 'darwin' : 'win32');
  function mountDemos() {
    mounted.forEach((m) => { try { m.destroy(); } catch { /* already gone */ } });
    mounted = [];
    window.polykit = { platform: platform() };
    const ctx = { platform: platform(), esc };
    const Show = window.PolyKitHelpShowcase;
    const Sandbox = window.PolyKitHelpSandbox;
    if (Show) article.querySelectorAll('[data-showcase]').forEach((el) => {
      el.innerHTML = '';
      try {
        const ctl = Show.mount(el.dataset.showcase, el, ctx);
        if (ctl) mounted.push(ctl);
      } catch (e) { console.warn('demo', el.dataset.showcase, e); }
    });
    if (Sandbox) article.querySelectorAll('[data-sandbox]').forEach((el) => {
      el.innerHTML = '';
      try {
        const ctl = Sandbox.mount(el.dataset.sandbox, el, ctx);
        if (ctl) mounted.push(ctl);
      } catch (e) { console.warn('sandbox', el.dataset.sandbox, e); }
    });
  }
  mountDemos();
  let lastOs = site.keyOs();
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-set-os]')) return;
    requestAnimationFrame(() => {
      if (site.keyOs() !== lastOs) {
        lastOs = site.keyOs();
        mountDemos();
        renderSearch();
      }
    });
  });

  // ---------------------------------------------------------------- Kip's tip
  const guide = article.querySelector('[data-guide]');
  if (guide) {
    requestAnimationFrame(() => guide.classList.add('is-play'));
    guide.addEventListener('click', (e) => {
      if (!e.target.closest('[data-guide-close]')) return;
      const head = guide.closest('.pk-doc-head');
      const title = head?.querySelector('.pk-doc-title');
      if (guide.contains(document.activeElement) && title) {
        title.setAttribute('tabindex', '-1');
        title.focus({ preventScroll: true });
      }
      guide.classList.add('is-leaving');
      setTimeout(() => guide.remove(), reduced() ? 0 : 260);
    });
  }

  // ---------------------------------------------------------------- the rail: groups, menu and search on narrow pages
  view.addEventListener('click', (e) => {
    const t = e.target.closest('[data-group-toggle]');
    if (!t) return;
    const g = t.closest('.pk-docs-navgroup');
    const on = !g.classList.contains('is-open');
    view.querySelectorAll('.pk-docs-navgroup').forEach((x) => {
      x.classList.toggle('is-open', x === g && on);
      x.querySelector('[data-group-toggle]')?.setAttribute('aria-expanded', String(x === g && on));
    });
  });
  const setMenu = (on) => {
    rail.classList.toggle('is-open', on);
    $('btn-help-menu')?.setAttribute('aria-expanded', String(on));
  };
  const setSearch = (on) => {
    rail.classList.toggle('is-searching', on);
    $('btn-help-search')?.setAttribute('aria-expanded', String(on));
  };
  const closeMenus = () => { setMenu(false); setSearch(false); };
  $('btn-help-menu')?.addEventListener('click', () => {
    const on = !rail.classList.contains('is-open');
    closeMenus();
    clearSearch();
    setMenu(on);
  });
  $('btn-help-search')?.addEventListener('click', () => {
    const on = !rail.classList.contains('is-searching');
    closeMenus();
    setSearch(on);
    if (on) $('help-search-input')?.focus();
    else clearSearch();
  });
  document.addEventListener('click', (e) => {
    if (e.target.isConnected && !e.target.closest('.pk-docs-rail')) closeMenus();
  });
  view.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented || !rail.matches('.is-open, .is-searching')) return;
    e.preventDefault();
    const back = rail.classList.contains('is-open') ? $('btn-help-menu') : $('btn-help-search');
    closeMenus();
    back?.focus();
  });

  // ---------------------------------------------------------------- search: the same index the pages are built from
  const input = $('help-search-input');
  const results = $('help-search-results');
  const nav = $('help-doc-nav');
  const base = document.querySelector('script[src$="docs.js"]').src.replace(/assets\/docs\.js.*$/, 'docs/');
  let index = null;
  let loading = null;
  const load = () => loading || (loading = fetch(`${base}search.json`).then((r) => r.json()).then((d) => { index = d; renderSearch(); }).catch(() => { index = []; }));
  const words = (q) => q.toLowerCase().split(/\s+/).filter(Boolean);
  function snippet(text, ws) {
    const lower = text.toLowerCase();
    const at = ws.map((w) => lower.indexOf(w)).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0;
    const start = Math.max(0, at - 40);
    return (start ? '…' : '') + text.slice(start, start + 120).trim() + (start + 120 < text.length ? '…' : '');
  }
  function search(q) {
    const ws = words(q);
    if (!ws.length || !index) return [];
    const out = [];
    for (const p of index) {
      const head = `${p.title} ${p.kicker} ${(p.keywords || []).join(' ')}`.toLowerCase();
      const all = `${head} ${p.summary}`.toLowerCase();
      let pageScore = 0;
      let ok = true;
      for (const w of ws) {
        if (p.title.toLowerCase().startsWith(w)) pageScore += 12;
        else if (head.includes(w)) pageScore += 6;
        else if (all.includes(w)) pageScore += 2;
        else ok = false;
      }
      let best = null;
      for (const s of p.sections || []) {
        const st = s.title.toLowerCase();
        const sx = s.text.toLowerCase();
        let sc = 0;
        let has = true;
        for (const w of ws) {
          if (st.includes(w)) sc += 5;
          else if (sx.includes(w)) sc += 1;
          else if (!all.includes(w)) has = false;
        }
        if (has && sc > (best?.score || 0)) best = { s, score: sc };
      }
      if (!ok && !best) continue;
      const score = (ok ? pageScore : 0) + (best?.score || 0);
      if (!score) continue;
      out.push({ p, s: best && (!ok || best.score >= 5) ? best.s : null, score, ws });
    }
    return out.sort((a, b) => b.score - a.score).slice(0, 12);
  }
  function renderSearch() {
    if (!input) return;
    const q = input.value.trim();
    $('btn-help-search-clear')?.classList.toggle('hidden', !q);
    rail.classList.toggle('has-query', !!q);
    if (!q) {
      results.classList.add('hidden');
      nav.classList.remove('hidden');
      results.innerHTML = '';
      return;
    }
    if (!index) { load(); return; }
    const list = search(q);
    nav.classList.add('hidden');
    results.classList.remove('hidden');
    results.innerHTML = list.length
      ? `<div class="pk-docs-navgroup-title">${list.length === 1 ? '1 page' : `${list.length} pages`}</div>${list.map(({ p, s, ws }) => `
        <a href="${base}${p.url}${s ? `#${encodeURIComponent(s.id)}` : ''}" class="pk-docs-result" role="listitem">
          <strong>${esc(p.title)}${s ? ` <span>· ${esc(s.title)}</span>` : ''}</strong>
          <span>${esc(snippet(s ? s.text : p.summary, ws))}</span>
        </a>`).join('')}`
      : `<p class="pk-docs-noresult">Nothing matches "${esc(q)}". Try a feature's name, like Kip, decks or timetable.</p>`;
  }
  function clearSearch() {
    if (input) input.value = '';
    renderSearch();
  }
  input?.addEventListener('focus', load, { once: true });
  input?.addEventListener('input', renderSearch);
  input?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && input.value.trim()) {
      e.preventDefault();
      clearSearch();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      results.querySelector('.pk-docs-result')?.click();
    }
  });
  $('btn-help-search-clear')?.addEventListener('click', () => { clearSearch(); input?.focus(); });
  // "/" jumps to search, as on most docs sites.
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest('input, textarea, [contenteditable="true"], .pk-doc-demo, .pk-doc-sandbox')) return;
    e.preventDefault();
    if (getComputedStyle($('btn-help-search')).display !== 'none') setSearch(true);
    input?.focus();
    load();
  });

  // ---------------------------------------------------------------- On this page
  const toc = $('help-doc-toc');
  const secs = [...article.querySelectorAll('.pk-doc-sec')];
  if (toc && secs.length && 'IntersectionObserver' in window) {
    const seen = new Map();
    const spy = new IntersectionObserver((entries) => {
      entries.forEach((e) => seen.set(e.target.dataset.sec, e.isIntersecting));
      const first = secs.find((s) => seen.get(s.dataset.sec));
      if (!first) return;
      toc.querySelectorAll('[data-toc]').forEach((a) => {
        const on = a.dataset.toc === first.dataset.sec;
        a.classList.toggle('is-active', on);
        if (on) a.setAttribute('aria-current', 'location');
        else a.removeAttribute('aria-current');
      });
    }, { rootMargin: '-15% 0px -55% 0px' });
    secs.forEach((s) => spy.observe(s));
  }
})();
