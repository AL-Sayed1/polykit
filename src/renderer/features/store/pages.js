// The addon store mock's pages, as markup from the state index.js keeps. No page fetches anything.
(function attachPolyKitStorePages(pkRoot) {
  'use strict';

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const icon = (name, size) => pkRoot.PolyKitIcons.svg(name, size);
  const TICK = '<svg class="pk-store-tick" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 1.800l2.700 2 3.300-.1 1 3.200 2.700 1.900-1.100 3.200 1.100 3.200-2.700 1.900-1 3.200-3.300-.1-2.700 2-2.700-2-3.300.1-1-3.200-2.700-1.900L3.400 12 2.300 8.800 5 6.900l1-3.200 3.300.1z"/><path d="M8 12.200l2.800 2.800L16 9.500" fill="none" stroke="var(--bg-canvas)" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const TRUST = 'Addons can do anything PolyKit can. Only get ones you trust.';
  const CATEGORIES = ['Courses', 'Study tools', 'Question types', 'Games', 'Themes'];

  const mb = (bytes) => (bytes >= 1e6 ? `${(bytes / 1e6).toFixed(bytes >= 1e7 ? 0 : 1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`);
  const logo = (a, size) => (a.logo
    ? `<img class="pk-store-logo" src="${esc(a.logo)}" alt="" width="${size}" height="${size}" style="--logo:${size}px" />`
    : `<span class="pk-store-logo is-letter" style="--logo:${size}px">${esc(a.name[0])}</span>`);

  // ---- small parts ----
  /** The one button of an addon: Get, a ring that fills, Update, or what to do with it once it is there. */
  function action(m, a, { big = false } = {}) {
    const own = m.own[a.id];
    const size = big ? '' : ' btn-sm';
    if (own?.busy) return `<button type="button" class="btn${size} pk-store-get is-busy" data-get="${a.id}" style="--pk-done:${own.busy}%" disabled><span>${own.version ? 'Updating…' : 'Getting…'}</span></button>`;
    if (own && m.updates.some((u) => u.id === a.id)) return `<button type="button" class="btn btn-primary${size} pk-store-get" data-get="${a.id}">Update</button>`;
    if (own) return `<button type="button" class="btn${size} pk-store-get" data-open-addon="${a.id}">${a.category === 'Themes' ? 'Use Theme' : 'Open'}</button>`;
    return `<button type="button" class="btn btn-primary${size} pk-store-get${big ? '' : ' is-soft'}" data-get="${a.id}"${a.repo === 'official' ? '' : ' data-ask="1"'}>Get</button>`;
  }

  const from = (a) => (a.repo === 'official' ? '' : `<span class="pk-store-from">${icon('link', 12)}${esc(a.repoName)}</span>`);
  const tagChips = (tags, on = []) => tags.map((t) => `<button type="button" class="pk-store-tag${on.includes(t) ? ' is-on' : ''}" data-tag="${esc(t)}" aria-pressed="${on.includes(t)}">${esc(t)}</button>`).join('');

  /** A card with a picture: the addon's first screenshot, or its logo on its own colour when it has none. */
  const card = (m, a) => `<article class="pk-store-card" data-addon="${a.id}">
  <button type="button" class="pk-store-pic${a.shots.length ? '' : ' is-empty'}" aria-label="${esc(a.name)}">${a.shots.length ? `<img src="${esc(a.shots[0].src)}" alt="" loading="lazy" />` : logo(a, 72)}</button>
  <div class="pk-store-card-row">
    ${logo(a, 40)}
    <div class="pk-store-card-text"><h3>${esc(a.name)}</h3><p>${esc(a.tagline)}</p>${from(a)}</div>
    ${action(m, a)}
  </div>
</article>`;

  const row = (m, a) => `<article class="pk-store-row" data-addon="${a.id}">
  ${logo(a, 44)}
  <div class="pk-store-card-text"><h3><button type="button" class="pk-store-link">${esc(a.name)}</button></h3><p>${esc(a.tagline)}</p>${from(a)}</div>
  ${action(m, a)}
</article>`;

  const shelf = (title, body, { all = '', kind = 'grid' } = {}) => `<section class="pk-store-shelf">
  <header><h2>${esc(title)}</h2>${all ? `<button type="button" class="pk-quiet-link" data-category="${esc(all)}">See all</button>` : ''}</header>
  <div class="pk-store-${kind}">${body}</div>
</section>`;

  // ---- the frame every page shares ----
  function bar(m) {
    const tab = (id, label, n = 0) => `<button type="button" data-page="${id}" class="${(m.page === id || (id === 'discover' && ['search', 'addon'].includes(m.page))) ? 'active' : ''}">${label}${n ? `<span class="pk-store-count">${n}</span>` : ''}</button>`;
    return `<div class="pk-store-bar">
  <div class="pk-store-tabs" role="group" aria-label="Addon pages">${tab('discover', 'Discover')}${tab('installed', 'Installed')}${tab('updates', 'Updates', m.updates.length)}${tab('repositories', 'Repositories')}</div>
  <label class="pk-store-search">${icon('search', 15)}<input type="search" id="pk-store-search" placeholder="Search addons" aria-label="Search addons" autocomplete="off" value="${esc(m.query)}" /></label>
</div>`;
  }

  const categories = (m) => `<div class="pk-store-cats" role="group" aria-label="Categories">${['', ...CATEGORIES].map((c) => `<button type="button" data-category="${c}" class="${c === m.category ? 'is-on' : ''}" aria-pressed="${c === m.category}">${c || 'All'}</button>`).join('')}</div>`;

  // ---- discover ----
  const STORIES = [
    { id: 'kip-arcade', kicker: 'For your next break', title: 'Know your cards, hatch a Kipling' },
    { id: 'canvas', kicker: 'New term', title: 'Bring your courses in' },
    { id: 'linen-sage', kicker: 'New look', title: 'Dress PolyKit in linen' },
  ];

  function hero(m) {
    const s = STORIES[m.slide];
    const a = m.byId(s.id);
    return `<section class="pk-store-hero" data-addon="${a.id}" aria-label="Featured">
  <img class="pk-store-hero-pic" src="${esc(a.shots[0].src)}" alt="" />
  <div class="pk-store-hero-text">
    <span class="pk-store-kicker">${esc(s.kicker)}</span>
    <h1>${esc(s.title)}</h1>
    <p>${esc(a.tagline)}</p>
    <div class="pk-store-hero-who">${logo(a, 40)}<div><b>${esc(a.name)}</b><span>${esc(a.category)}</span></div>${action(m, a, { big: true })}</div>
  </div>
  <div class="pk-store-dots">${STORIES.map((x, i) => `<button type="button" data-slide="${i}" class="${i === m.slide ? 'is-on' : ''}" aria-label="${esc(m.byId(x.id).name)}"></button>`).join('')}</div>
</section>`;
  }

  function discover(m) {
    const of = (c) => m.addons.filter((a) => a.category === c && a.repo === 'official');
    const others = m.addons.filter((a) => a.repo !== 'official');
    return `${hero(m)}
${categories(m)}
${shelf('Your courses, inside PolyKit', of('Courses').map((a) => card(m, a)).join(''), { all: 'Courses', kind: 'grid is-two' })}
${shelf('Ask better questions', of('Question types').map((a) => row(m, a)).join(''), { all: 'Question types', kind: 'list' })}
${shelf('A new look', of('Themes').map((a) => card(m, a)).join(''), { all: 'Themes', kind: 'grid is-four' })}
${others.length ? shelf('From repositories you added', others.map((a) => card(m, a)).join(''), { kind: 'grid is-three' }) : ''}
${shelf('Breaks and extras', [...of('Games'), ...of('Study tools')].map((a) => card(m, a)).join(''), { kind: 'grid is-two' })}
<footer class="pk-store-foot">
  <canvas class="pk-store-kip" data-face="curious"></canvas>
  <div><b>Looking for something else?</b><p>Anyone can make addons and share them from a repository. Paste its link, and its addons show up here.</p></div>
  <button type="button" class="btn" data-add-repository>${icon('plus', 14)}Add Repository</button>
</footer>`;
  }

  // ---- search ----
  function search(m) {
    const pool = m.addons.filter((a) => (!m.category || a.category === m.category) && (!m.repo || a.repo === m.repo));
    const tags = [...new Set([...m.tags, ...pool.flatMap((a) => a.tags)])]
      .map((t) => ({ t, n: m.found.filter((a) => a.tags.includes(t)).length }))
      .filter(({ t, n }) => n || m.tags.includes(t))
      .sort((a, b) => m.tags.includes(b.t) - m.tags.includes(a.t) || b.n - a.n || a.t.localeCompare(b.t)).slice(0, 12).map((x) => x.t);
    const repo = m.repos.find((r) => r.id === m.repo);
    const title = m.query ? `“${esc(m.query)}”` : esc(repo?.name || m.category || m.tags.join(', ') || 'All addons');
    const n = m.found.length;
    return `${categories(m)}
<div class="pk-store-tags">${tagChips(tags, m.tags)}</div>
<header class="pk-store-found"><h1>${title}</h1><span>${n} ${n === 1 ? 'addon' : 'addons'}</span><button type="button" class="pk-quiet-link" data-clear>Clear</button></header>
${n ? `<div class="pk-store-grid is-three">${m.found.map((a) => card(m, a)).join('')}</div>` : `<div class="pk-store-none"><canvas class="pk-store-kip" data-face="confused"></canvas><b>Nothing like that here yet</b><p>Try another word, or add a repository that has it.</p><button type="button" class="btn" data-add-repository>${icon('plus', 14)}Add Repository</button></div>`}`;
  }

  // ---- one addon ----
  const FACT_ICON = { main: 'settings', window: 'panel', mcp: 'tip', shortcuts: 'cursor', alerts: 'comment', questions: 'card', kip: 'star' };
  function addon(m) {
    const a = m.byId(m.addon);
    const own = m.own[a.id];
    const repo = m.repos.find((r) => r.id === a.repo);
    const near = (x) => (x.category === a.category ? 2 : 0) + x.tags.filter((t) => a.tags.includes(t)).length;
    const like = m.addons.filter((x) => x.id !== a.id).sort((x, y) => near(y) - near(x)).slice(0, 3);
    const update = m.updates.some((u) => u.id === a.id);
    return `<button type="button" class="pk-store-back" data-back>${icon('right', 14)}Back</button>
<header class="pk-store-head">
  ${logo(a, 92)}
  <div class="pk-store-head-text">
    <h1>${esc(a.name)}</h1>
    <p>${esc(a.tagline)}</p>
    <div class="pk-store-by">${a.repo === 'official' ? `<span class="is-official">${TICK}Official</span>` : `<button type="button" class="pk-store-from" data-repo="${esc(a.repo)}">${icon('link', 12)}${esc(repo.where)}</button>`}<i></i>${tagChips(a.tags)}</div>
  </div>
  <div class="pk-store-head-act">
    <div>${action(m, a, { big: true })}${own && !own.busy ? `<button type="button" class="btn btn-ghost pk-store-more" data-more="${a.id}" aria-label="More options" aria-haspopup="menu">${icon('more', 16)}</button>` : ''}</div>
    <small>${own?.busy ? (own.version ? `Updating to ${esc(a.version)}` : mb(a.size)) : own?.fresh ? 'Ready to use. No restart needed.' : update ? `You have ${esc(own.version)}` : own ? `Version ${esc(own.version)}` : esc(TRUST)}</small>
  </div>
</header>
${a.shots.length ? `<div class="pk-store-shots-wrap"><div class="pk-store-shots${a.shots.length === 1 ? ' is-one' : ''}">${a.shots.map((s, i) => `<figure><button type="button" data-shot="${i}" aria-label="Open picture: ${esc(s.caption)}"><img src="${esc(s.src)}" alt="${esc(s.caption)}" /></button><figcaption>${esc(s.caption)}</figcaption></figure>`).join('')}</div>${a.shots.length > 1 ? `<button type="button" class="pk-store-step is-back" data-strip="-1" aria-label="Earlier pictures">${icon('right', 18)}</button><button type="button" class="pk-store-step" data-strip="1" aria-label="More pictures">${icon('right', 18)}</button>` : ''}</div>` : ''}
<div class="pk-store-cols">
  <div class="pk-store-main">
    <section class="pk-store-about">${a.about.map((p) => `<p>${esc(p)}</p>`).join('')}</section>
    <section><header class="pk-store-sub"><h2>What’s new</h2><span>${esc(a.version)} · ${esc(a.updated)}</span></header><ul class="pk-store-news">${a.news.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>${a.versions.length > 1 ? '<button type="button" class="pk-quiet-link">Earlier versions</button>' : ''}</section>
  </div>
  <aside class="pk-store-side">
    <dl class="pk-store-facts">
      <div><dt>Made by</dt><dd>${esc(a.by)}</dd></div>
      ${a.repo === 'official' ? '' : `<div><dt>Repository</dt><dd>${esc(repo.name)}</dd></div>`}
      <div><dt>Version</dt><dd>${esc(a.version)}</dd></div>
      <div><dt>Size</dt><dd>${mb(a.size)}</dd></div>
      <div><dt>Works with</dt><dd>PolyKit ${esc(a.polykit.replace(/[^\d.]/g, ''))} and newer</dd></div>
    </dl>
    <section><h2>What it can do</h2><ul class="pk-store-can">${a.facts.map((f) => `<li>${icon(FACT_ICON[f.id] || 'info', 16)}<div><b>${esc(f.title)}</b>${f.detail ? `<span>${esc(f.detail)}</span>` : ''}</div></li>`).join('')}</ul></section>
    <button type="button" class="pk-quiet-link">Source code</button>
  </aside>
</div>
${like.length ? shelf('You might also like', like.map((x) => card(m, x)).join(''), { kind: 'grid is-three' }) : ''}`;
  }

  // ---- installed, updates, repositories ----
  function installed(m) {
    const mine = m.addons.filter((a) => m.own[a.id]?.version || m.own[a.id]?.busy);
    return `<header class="pk-store-title"><h1>Installed</h1><p>Switch an addon off to keep it without using it.</p></header>
<div class="card pk-store-table">${mine.map((a) => `<div class="pk-store-item" data-addon="${a.id}">
  ${logo(a, 40)}
  <div class="pk-store-card-text"><h3><button type="button" class="pk-store-link">${esc(a.name)}</button></h3><p>Version ${esc(m.own[a.id].version)} · ${esc(a.repo === 'official' ? 'PolyKit' : a.repoName)}</p></div>
  <label class="pk-store-switch"><input type="checkbox" class="toggle-switch" data-on="${a.id}" ${m.own[a.id].on ? 'checked' : ''} aria-label="${esc(a.name)} is on" /></label>
  <button type="button" class="btn btn-ghost pk-store-more" data-more="${a.id}" aria-label="More options for ${esc(a.name)}" aria-haspopup="menu">${icon('more', 16)}</button>
</div>`).join('')}</div>
<button type="button" class="pk-quiet-link">Install from a file…</button>`;
  }

  function updates(m) {
    const n = m.updates.length;
    return `<header class="pk-store-title"><div><h1>Updates</h1><p>${n ? `${n} ${n === 1 ? 'addon has' : 'addons have'} something new.` : 'Checked just now.'}</p></div>${n > 1 ? '<button type="button" class="btn btn-primary" data-update-all>Update All</button>' : ''}</header>
${n ? `<div class="card pk-store-table">${m.updates.map((a) => `<div class="pk-store-item is-tall" data-addon="${a.id}">
  ${logo(a, 48)}
  <div class="pk-store-card-text"><h3><button type="button" class="pk-store-link">${esc(a.name)}</button></h3><p>${esc(m.own[a.id].version)} to ${esc(a.version)} · ${mb(a.size)}</p><ul class="pk-store-news">${a.news.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
  ${action(m, a)}
</div>`).join('')}</div>` : `<div class="pk-store-none is-card"><canvas class="pk-store-kip" data-face="happy"></canvas><b>Everything is up to date</b><p>Kip checks once a day while PolyKit is open.</p></div>`}
<section class="pk-store-shelf"><header><h2>Updated lately</h2></header><div class="card pk-store-table">${m.news.map(({ id, when }) => { const a = m.byId(id); return `<div class="pk-store-item" data-addon="${id}">${logo(a, 40)}<div class="pk-store-card-text"><h3><button type="button" class="pk-store-link">${esc(a.name)}</button></h3><p>${esc(a.news[0])}</p></div><span class="pk-store-when">${esc(when)}</span></div>`; }).join('')}</div></section>`;
  }

  function repositories(m) {
    const item = (r) => {
      const list = m.addons.filter((a) => a.repo === r.id);
      return `<div class="card pk-store-repo">
  <div class="pk-store-repo-head">
    <div class="pk-store-card-text"><h3>${esc(r.name)}${r.official ? `<span class="is-official">${TICK}Official</span>` : ''}</h3><p>${esc(r.where)}</p></div>
    <button type="button" class="btn btn-sm" data-repo="${esc(r.id)}">See ${list.length} ${list.length === 1 ? 'Addon' : 'Addons'}</button>
    ${r.official ? '' : `<button type="button" class="btn btn-ghost pk-store-more" data-repo-more="${esc(r.id)}" aria-label="More options for ${esc(r.name)}" aria-haspopup="menu">${icon('more', 16)}</button>`}
  </div>
  <div class="pk-store-repo-logos">${list.slice(0, 9).map((a) => `<button type="button" data-addon="${a.id}" aria-label="${esc(a.name)}" title="${esc(a.name)}">${logo(a, 32)}</button>`).join('')}${list.length > 9 ? `<span>+${list.length - 9}</span>` : ''}</div>
  ${r.problem ? `<p class="pk-store-problem">${icon('warning', 15)}<span>${esc(r.problem)}</span></p>` : ''}
  <label class="pk-store-auto"><span><b>Update its addons by themselves</b><small>${esc(r.auto ? `On. ${r.checked}.` : `Off. New versions wait for you in Updates. ${r.checked}.`)}</small></span><input type="checkbox" class="toggle-switch" data-auto="${esc(r.id)}" ${r.auto ? 'checked' : ''} /></label>
</div>`;
    };
    return `<header class="pk-store-title"><div><h1>Repositories</h1><p>Where your addons and their updates come from.</p></div><button type="button" class="btn btn-primary" data-add-repository>${icon('plus', 14)}Add Repository</button></header>
<div class="pk-store-repos">${m.repos.map(item).join('')}</div>`;
  }

  // ---- sheets ----
  const linkHelp = (problem = '') => `<div class="pk-store-link-help">${problem ? `<b>${esc(problem)}</b>` : ''}<p>Paste the link of a GitHub repository, the way it looks in your browser. For example:</p><code>https://github.com/name/repository</code></div>`;
  const linkBusy = (link) => `<div class="pk-store-link-help"><p>Looking at ${esc(link.where)}…</p></div>`;
  const linkFound = (s) => `<div class="pk-store-link-found">
  <div class="pk-store-link-who"><div class="pk-store-card-text"><h3>${esc(s.name)}</h3><p>${esc(s.where)}</p></div><span class="pill pill-neutral">${s.addons.length} ${s.addons.length === 1 ? 'addon' : 'addons'}</span></div>
  <ul>${s.addons.map((a) => `<li>${logo(a, 36)}<div class="pk-store-card-text"><h3>${esc(a.name)}</h3><p>${esc(a.tagline)}</p></div></li>`).join('')}</ul>
  <p class="pk-store-warn">${icon('warning', 16)}<span>PolyKit doesn’t check these addons. ${esc(TRUST)}</span></p>
</div>`;

  const addSheet = () => `<div class="sheet pk-store-sheet" role="dialog" aria-modal="true" aria-labelledby="pk-store-add-title">
  <h2 id="pk-store-add-title">Add a repository</h2>
  <p>Its addons show up in the store, and get their updates from there.</p>
  <input type="text" class="input" placeholder="Paste a link" aria-label="Link to the repository" autocomplete="off" spellcheck="false" />
  <div data-link-result aria-live="polite">${linkHelp()}</div>
  <div class="pk-store-sheet-foot"><button type="button" class="btn" data-close-sheet>Cancel</button><button type="button" class="btn btn-primary" data-add-repo disabled>Add Repository</button></div>
</div>`;

  const trustSheet = (a) => `<div class="sheet pk-store-sheet" role="dialog" aria-modal="true" aria-labelledby="pk-store-trust-title">
  <div class="pk-store-trust-head">${logo(a, 56)}<div class="pk-store-card-text"><h2 id="pk-store-trust-title">Get ${esc(a.name)}?</h2><p>From ${esc(a.by)}</p></div></div>
  <p class="pk-store-warn">${icon('warning', 16)}<span>PolyKit didn’t make or check this addon. ${esc(TRUST)}</span></p>
  <div class="pk-store-sheet-foot"><button type="button" class="btn" data-close-sheet>Cancel</button><button type="button" class="btn btn-primary" data-get-sure="${a.id}">Get</button></div>
</div>`;

  const lightbox = (a, at) => `<figure class="pk-store-light" data-at="${at}"><img src="${esc(a.shots[at].src)}" alt="${esc(a.shots[at].caption)}" data-shot="${at + 1}" /><figcaption>${esc(a.shots[at].caption)}<span>${at + 1} of ${a.shots.length}</span></figcaption></figure>`;

  /** Draws Kip where a page shows him, standing still. */
  function after(root) {
    const strip = root.querySelector('.pk-store-shots');
    if (strip) {
      const ends = () => {
        strip.parentElement.classList.toggle('at-start', strip.scrollLeft < 8);
        strip.parentElement.classList.toggle('at-end', strip.scrollLeft + strip.clientWidth > strip.scrollWidth - 8);
      };
      strip.addEventListener('scroll', ends);
      ends();
    }
    const { Kip, FLOOR } = pkRoot.PolyKitKipSprite || {};
    if (!Kip) return;
    for (const c of root.querySelectorAll('.pk-store-kip')) {
      c.width = 104;
      c.height = FLOOR + 3;
      const kip = new Kip({ channels: pkRoot.PolyKitKipChannels });
      const face = c.dataset.face;
      kip.base = face;
      kip.expr = face;
      kip.shown = face;
      const g = new pkRoot.PolyKitKipPixel.G(c.getContext('2d'));
      kip.drawScreen();
      kip.blitScreen(g, 0, kip.drawBody(g, 0, 0));
    }
  }

  const PAGES = { discover, search, addon, installed, updates, repositories };
  const page = (m) => `${bar(m)}<div class="pk-store-page is-${m.page}">${PAGES[m.page](m)}</div>`;

  pkRoot.PolyKitStorePages = { page, after, addSheet, trustSheet, linkHelp, linkBusy, linkFound, lightbox };
})(typeof window !== 'undefined' ? window : globalThis);
