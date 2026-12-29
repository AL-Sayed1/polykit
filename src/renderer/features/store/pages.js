// The addon store's pages, as markup from the state index.js keeps. An addon is named by its key, "<repository>/<id>",
// because two repositories may list one id. Everything written by an addon's maker goes through esc().
// The website's addon page is drawn by the same parts (site/addons.mjs). Its model brings addresses instead of clicks:
// `link(a)` of an addon, `linkTo(category)` of what one holds, and `src(a, index)` of a picture.
(function attachPolyKitStorePages(pkRoot) {
  'use strict';

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const icon = (name, size) => pkRoot.PolyKitIcons.svg(name, size);
  const TICK = '<svg class="pk-store-tick" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 1.800l2.700 2 3.300-.1 1 3.200 2.700 1.900-1.100 3.200 1.100 3.200-2.700 1.900-1 3.200-3.300-.1-2.700 2-2.700-2-3.300.1-1-3.200-2.700-1.900L3.400 12 2.300 8.800 5 6.900l1-3.200 3.300.1z"/><path d="M8 12.200l2.800 2.800L16 9.500" fill="none" stroke="var(--bg-canvas)" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const TRUST = 'Addons can do anything PolyKit can. Only get ones you trust.';
  const ON_SHELF = 8;
  const WEEK = 7 * 24 * 60 * 60 * 1000;

  const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const mb = (bytes) => (bytes >= 1e6 ? `${(bytes / 1e6).toFixed(bytes >= 1e7 ? 0 : 1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`);
  /** "Dec 28", with the year when it is another one. Takes "2026-12-28" or a time in milliseconds. */
  function day(value) {
    const d = typeof value === 'number' ? new Date(value) : new Date(`${value}T00:00:00`);
    if (!value || Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
  }
  function ago(ms) {
    const min = Math.floor((Date.now() - ms) / 60000);
    if (min < 1) return 'just now';
    if (min < 60) return `${count(min, 'minute')} ago`;
    if (min < 24 * 60) return `${count(Math.floor(min / 60), 'hour')} ago`;
    return `on ${day(ms)}`;
  }
  /** An addon without a logo gets its first letter, in a colour that stays the same for it. */
  const tone = (id) => [...String(id)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7) % 6;
  const logo = (a, size) => (a.logo
    ? `<img class="pk-store-logo" src="${esc(a.logo)}" alt="" width="${size}" height="${size}" style="--logo:${size}px" />`
    : `<span class="pk-store-logo is-letter pk-tt-c${tone(a.id)}" style="--logo:${size}px" aria-hidden="true">${esc((a.name || '?')[0])}</span>`);

  /** Release notes: paragraphs and "- " lists, with **bold** and `code`. Headings and links keep only their words. */
  function notes(md) {
    const inline = (s) => esc(s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1'))
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/&#96;([^&]+)&#96;|`([^`]+)`/g, (_m, a, b) => `<code>${a || b}</code>`);
    const out = [];
    let list = null;
    for (const line of String(md || '').split(/\r?\n/)) {
      const item = /^\s*[-*]\s+(.*)$/.exec(line);
      if (item) {
        if (!list) out.push((list = []));
        list.push(inline(item[1]));
      } else if (line.trim() && !/^\s*#/.test(line)) {
        if (list && /^\s{2,}/.test(line)) list[list.length - 1] += ` ${inline(line.trim())}`;
        else {
          list = null;
          out.push(inline(line.trim()));
        }
      } else if (line.trim()) list = null;
    }
    return out.map((part) => (Array.isArray(part) ? `<ul class="pk-store-news">${part.map((x) => `<li>${x}</li>`).join('')}</ul>` : `<p class="pk-store-note">${part}</p>`)).join('');
  }

  // ---- small parts ----
  /** The one button of an addon: Get, Update, what to do with it once it is there, or what it waits for. */
  function action(m, a, { big = false } = {}) {
    if (m.link) return `<a class="btn btn-primary${big ? '' : ' btn-sm is-soft'} pk-store-get" href="${esc(m.link(a))}" aria-label="Get ${esc(a.name)}">Get</a>`;
    const own = m.own(a);
    const size = big ? '' : ' btn-sm';
    const button = (label, attr, tone = '', more = '') => `<button type="button" class="btn${tone}${size} pk-store-get" ${attr}="${esc(a.key)}"${more}>${esc(label)}</button>`;
    const busy = m.busy.get(a.id);
    if (busy) return `<button type="button" class="btn${size} pk-store-get is-busy" disabled><span>${esc(busy)}</span></button>`;
    if (own?.waits === 'update' && own.stops) return button('Update', 'data-finish', ' btn-primary');
    if (own?.waits) return button('Restart', 'data-restart', ' btn-primary');
    if (own && m.updateFor(a)) return button('Update', 'data-get', ' btn-primary');
    if (own && own.status === 'error') return button('Try Again', 'data-get', ' btn-primary');
    if (own && own.enabled === false) return button('Switch On', 'data-switch-on');
    if (own) {
      const open = m.opens(a.id);
      return open ? button(open, 'data-open-addon') : `<span class="pk-store-have${big ? ' is-big' : ''}">${icon('check', 14)}Installed</span>`;
    }
    return button('Get', 'data-get', big ? ' btn-primary' : ' btn-primary is-soft');
  }

  const from = (m, a) => (a.source === 'official' || (m.page === 'search' && m.source === a.source) ? '' : `<span class="pk-store-from">${icon('link', 12)}<span>${esc(m.repo(a.source)?.name)}</span></span>`);
  const tagChips = (tags) => tags.map((t) => `<button type="button" class="pk-store-tag" data-tag="${esc(t)}">${esc(t)}</button>`).join('');
  /** A listing's picture. index.js fills `src` in once PolyKit has it. */
  const picture = (m, a, i, alt = '') => (m.src ? `<img src="${esc(m.src(a, i))}" alt="${esc(alt)}" loading="lazy" />` : `<img data-picture="${esc(a.key)}" data-index="${i}" alt="${esc(alt)}" />`);
  /** What opens an addon's page. */
  const opener = (m, a, cls, inner, label = '') => {
    const more = label ? ` aria-label="${esc(label)}"` : '';
    return m.link ? `<a class="${cls}" href="${esc(m.link(a))}"${more}>${inner}</a>` : `<button type="button" class="${cls}"${more}>${inner}</button>`;
  };

  /** A card with a picture: the addon's first one, or its logo on its own colour when it has none. */
  const card = (m, a) => `<article class="pk-store-card" data-addon="${esc(a.key)}">
  ${opener(m, a, `pk-store-pic${m.hasPicture(a) ? '' : ` is-empty${a.logo ? '' : ` pk-tt-c${tone(a.id)}`}`}`, m.hasPicture(a) ? picture(m, a, 0) : logo(a, 72), a.name)}
  <div class="pk-store-card-row">
    ${logo(a, 40)}
    <div class="pk-store-card-text"><h3>${esc(a.name)}</h3><p>${esc(a.summary)}</p>${from(m, a)}</div>
    ${action(m, a)}
  </div>
</article>`;

  const row = (m, a) => `<article class="pk-store-row" data-addon="${esc(a.key)}">
  ${logo(a, 44)}
  <div class="pk-store-card-text"><h3>${opener(m, a, 'pk-store-link', esc(a.name))}</h3><p>${esc(a.summary)}</p>${from(m, a)}</div>
  ${action(m, a)}
</article>`;

  /** Addons as cards, or as a plain list when there is no picture among them. */
  const several = (m, addons, kind) => (addons.some(m.hasPicture)
    ? `<div class="pk-store-grid ${kind}">${addons.map((a) => card(m, a)).join('')}</div>`
    : `<div class="pk-store-list">${addons.map((a) => row(m, a)).join('')}</div>`);

  /** The arrows of a row that scrolls. Whoever shows the page marks its ends with at-start and at-end. */
  const arrows = (back, on) => `<button type="button" class="pk-store-step is-back" data-strip="-1" aria-label="${back}">${icon('right', 18)}</button><button type="button" class="pk-store-step" data-strip="1" aria-label="${on}">${icon('right', 18)}</button>`;
  /** More cards than fit beside each other, as one row that scrolls. */
  const rail = (m, addons) => `<div class="pk-store-strip"><div class="pk-store-rail is-four">${addons.map((a) => card(m, a)).join('')}</div>${arrows('Earlier addons', 'More addons')}</div>`;

  /** Which shelves a list of addons fills. A shelf needs more than one addon; the ones left over share the last shelf. */
  function shelvesOf(addons, categories) {
    const many = categories.filter((c) => addons.filter((a) => a.category === c).length > 1);
    return [...many.map((c) => ({ title: c, categories: [c] })), { title: 'More', categories: categories.filter((c) => !many.includes(c)) }];
  }

  /**
   * A shelf of addons, laid out by how many there are: big pictures for a few, a row or a list for many. `category` or
   * `page` is where the rest is.
   */
  function shelf(m, title, list, { category = '', page: to = '', label = 'See all' } = {}) {
    if (!list.length) return '';
    const addons = list.slice(0, ON_SHELF);
    const n = addons.length;
    // Most of them need a picture for a row of pictures to say anything.
    const pictured = addons.filter(m.hasPicture).length * 2 >= n;
    const words = `${label}${label === 'See all' && list.length > 4 ? ` ${list.length}` : ''}`;
    const all = category && m.linkTo ? `<a class="pk-quiet-link" href="${esc(m.linkTo(category))}" data-category="${esc(category)}">${words}</a>`
      : category || to ? `<button type="button" class="pk-quiet-link" ${category ? `data-category="${esc(category)}"` : `data-page="${to}"`}>${words}</button>` : '';
    const rows = () => `<div class="pk-store-list">${addons.map((a) => row(m, a)).join('')}</div>`;
    return `<section class="pk-store-shelf">
  <header><h2>${esc(title)}</h2>${all}</header>
  ${n > 4 ? (pictured ? rail(m, addons) : rows()) : several(m, addons, `is-${['one', 'two', 'three', 'four'][n - 1]}`)}
</section>`;
  }

  // ---- the frame every page shares ----
  function bar(m) {
    const here = (id) => m.page === id || (id === 'discover' && ['search', 'addon'].includes(m.page));
    const tab = (id, label, n = 0) => `<button type="button" data-page="${id}" class="${here(id) ? 'active' : ''}"${here(id) ? ' aria-current="page"' : ''}>${label}${n ? `<span class="pk-store-count">${n}</span>` : ''}</button>`;
    return `<div class="pk-store-bar">
  ${m.leaveTo ? `<button type="button" class="pk-store-leave" data-leave title="Back to ${esc(m.leaveTo)}">${icon('right', 15)}<span>${esc(m.leaveTo)}</span></button>` : ''}
  <div class="pk-store-tabs" role="group" aria-label="Addon store pages">${tab('discover', 'Discover')}${tab('installed', 'Installed')}${tab('updates', 'Updates', m.updates.length)}${tab('repositories', 'Repositories')}</div>
  ${filter(m)}
  <label class="pk-store-search">${icon('search', 15)}<input type="search" id="pk-store-search" placeholder="Search addons" aria-label="Search addons" autocomplete="off" value="${esc(m.query)}" /></label>
</div>`;
  }

  /** The filter button and its menu. A long menu gets a box to find a choice in, and scrolls. */
  function filter(m) {
    const n = m.page === 'search' ? [m.category, m.source, ...m.tags].filter(Boolean).length : 0;
    const button = `<button type="button" class="btn btn-sm pk-store-filter-btn${n ? ' is-on' : ''}" data-filter aria-haspopup="menu" aria-expanded="${Boolean(m.filters)}">${icon('filter', 14)}<span>Filter</span>${n ? `<span class="pk-store-count">${n}</span>` : ''}</button>`;
    return `<div class="pk-store-filter">${button}${m.filters ? filterMenu(m.filters) : ''}</div>`;
  }
  function filterMenu({ categories, tags, sources }) {
    const group = (name, kind, role, list) => (list.length ? `<div class="pk-store-filter-group" role="group" aria-label="${name}"><h4>${name}</h4>${list.map((x) => `<button type="button" role="${role}" aria-checked="${x.on}" data-${kind}="${esc(x.value)}"><i>${x.on ? icon('check', 13) : ''}</i><span>${esc(x.label)}</span><small>${x.n}</small></button>`).join('')}</div>` : '');
    const many = categories.length + tags.length + sources.length > 12;
    return `<div class="pk-store-filters" role="menu" aria-label="Filter addons">
  ${many ? '<div class="pk-store-filter-find"><input type="search" class="input" id="pk-store-filter-find" placeholder="Find a filter" aria-label="Find a filter" autocomplete="off" /></div>' : ''}
  ${group('Category', 'set-category', 'menuitemradio', categories)}${group('Repository', 'set-source', 'menuitemradio', sources)}${group('Tags', 'set-tag', 'menuitemcheckbox', tags)}
  <p class="pk-store-filter-none" hidden>No filter with that name.</p>
</div>`;
  }

  const none = (face, title, text, button = '', card_ = true) => `<div class="pk-store-none${card_ ? ' is-card' : ''}"><span class="pk-store-kip" data-face="${face}"></span><b>${esc(title)}</b><p>${esc(text)}</p>${button}</div>`;
  const addButton = `<button type="button" class="btn" data-add-repository>${icon('plus', 14)}Add Repository</button>`;

  // ---- discover ----
  /** One featured addon, large. `more` goes on top of it. */
  function slide(m, s, more = '') {
    const { a } = s;
    return `<section class="pk-store-hero" data-addon="${esc(a.key)}" aria-label="Featured">
  ${a.pictures.length ? picture(m, a, 0).replace('<img', '<img class="pk-store-hero-pic"') : ''}
  <div class="pk-store-hero-text">
    <span class="pk-store-kicker">${esc(s.kicker)}</span>
    ${m.link ? `<h2>${opener(m, a, 'pk-store-link', esc(s.title))}</h2>` : `<h1>${esc(s.title)}</h1>`}
    <p>${esc(a.summary)}</p>
    <div class="pk-store-hero-who">${logo(a, 40)}<div><b>${esc(a.name)}</b><span>${esc(a.category)}</span></div>${action(m, a, { big: true })}</div>
  </div>
  ${more}
</section>`;
  }
  const dots = (stories, at) => (stories.length > 1 ? `<div class="pk-store-dots">${stories.map((x, i) => `<button type="button" data-slide="${i}" class="${i === at ? 'is-on' : ''}" aria-label="${esc(x.a.name)}"></button>`).join('')}</div>` : '');
  function hero(m) {
    const n = m.stories.length;
    return n ? slide(m, m.stories[m.slide % n], dots(m.stories, m.slide % n)) : '';
  }

  /** While there is no list at all: it is on its way, or could not be had. */
  const noList = (m) => (m.loading
    ? '<div class="pk-store-none" role="status"><span class="pk-store-kip" data-face="curious"></span><b>Getting the addons…</b></div>'
    : none('sad', 'The store could not be reached', 'Check your connection and try again. Your installed addons work as always.', '<button type="button" class="btn" data-refresh>Try Again</button>', false));

  function discover(m) {
    if (!m.addons.length) return noList(m);
    const official = m.addons.filter((a) => a.source === 'official');
    // The newest of each repository first, so one with many addons does not hide the others.
    const others = m.repos.flatMap((r) => (r.official ? [] : m.addons.filter((a) => a.source === r.id)
      .sort((a, b) => String(b.versions[0].date).localeCompare(String(a.versions[0].date))).map((a, turn) => ({ a, turn }))))
      .sort((x, y) => x.turn - y.turn).map((x) => x.a);
    return `${hero(m)}
${m.shelves.map((s) => shelf(m, s.title, official.filter((a) => s.categories.includes(a.category)), { category: s.categories.length === 1 ? s.categories[0] : '' })).join('')}
${shelf(m, 'From repositories you added', others, { page: 'repositories', label: 'Your repositories' })}
<footer class="pk-store-foot">
  <span class="pk-store-kip" data-face="curious"></span>
  <div><b>Looking for something else?</b><p>Anyone can make addons and share them from a repository. Paste its link, and its addons show up here.</p></div>
  ${addButton}
</footer>`;
  }

  // ---- search ----
  function search(m) {
    if (!m.addons.length) return noList(m);
    // Everything in use can be taken away on its own. A lone category or repository is the title, and Clear takes it away.
    const chip = (kind, value, label) => `<button type="button" class="pk-store-chip" data-${kind}="${esc(value)}" aria-label="Remove the filter ${esc(label)}">${esc(label)}${icon('close', 11)}</button>`;
    const title = m.query ? `“${m.query}”` : m.category || m.repo(m.source)?.name || 'Addons';
    const chips = [
      m.category && (m.query || m.source || m.tags.length) && chip('set-category', m.category, m.category),
      m.source && (m.query || m.category || m.tags.length) && chip('set-source', m.source, m.repo(m.source)?.name || ''),
      ...m.tags.map((t) => chip('set-tag', t, t)),
    ].filter(Boolean).join('');
    return `<header class="pk-store-found"><h1>${esc(m.instead ? 'All addons' : title)}</h1><span role="status">${count(m.found.length, 'addon')}</span>${chips ? `<div class="pk-store-chips">${chips}</div>` : ''}<button type="button" class="pk-quiet-link" data-clear>Clear</button></header>
${m.instead ? `<p class="pk-store-instead">There is nothing under ${esc(m.category)} yet, so this is everything the store has.</p>` : ''}
${m.found.length ? several(m, m.found, 'is-three') : none('confused', 'Nothing like that here yet', 'Try another word, or add a repository that has it.', addButton, false)}`;
  }

  // ---- one addon ----
  const FACT_ICON = { main: 'settings', window: 'panel', mcp: 'tip', shortcuts: 'cursor', alerts: 'comment', questions: 'card', kip: 'star' };
  function addon(m) {
    const a = m.byKey(m.addon);
    if (!a) return none('confused', 'This addon is no longer listed', 'Its repository may have been removed.', '<button type="button" class="btn" data-page="discover">Discover</button>', false);
    const own = m.own(a);
    const elsewhere = !own && m.installed.find((x) => x.id === a.id);
    const repo = m.repo(a.source);
    const near = (x) => (x.category === a.category ? 2 : 0) + x.tags.filter((t) => a.tags.includes(t)).length;
    const like = m.addons.filter((x) => x.id !== a.id && near(x)).sort((x, y) => near(y) - near(x)).slice(0, 3);
    const [now, ...rest] = a.versions;
    const earlier = rest.filter((v) => v.notes);
    const line = m.busy.has(a.id) ? mb(a.size)
      : own?.waits ? 'It finishes when PolyKit restarts.'
        : own?.error ? own.error
          : own && m.updateFor(a) ? `You have ${own.version}`
            : own ? (m.fresh === a.id ? 'Ready to use. No restart needed.' : `Version ${own.version}`)
              : elsewhere ? `You have it from ${m.repoName(elsewhere.source)}.` : TRUST;
    return `<button type="button" class="pk-store-back" data-back>${icon('right', 14)}Back</button>
<header class="pk-store-head">
  ${logo(a, 92)}
  <div class="pk-store-head-text">
    <h1>${esc(a.name)}</h1>
    <p>${esc(a.summary)}</p>
    <div class="pk-store-by">${a.source === 'official' ? `<span class="is-official">${TICK}Official</span>` : `<button type="button" class="pk-store-from" data-repo="${esc(a.source)}">${icon('link', 12)}${esc(repo?.where)}</button>`}<i></i>${tagChips(a.tags)}</div>
  </div>
  <div class="pk-store-head-act">
    <div>${action(m, a, { big: true })}${own && !m.busy.has(a.id) ? `<button type="button" class="btn btn-ghost pk-store-more" data-more="${esc(a.key)}" aria-label="More options" aria-haspopup="menu">${icon('more', 16)}</button>` : ''}</div>
    <small role="status">${esc(line)}</small>
  </div>
</header>
${a.pictures.length ? `<div class="pk-store-strip pk-store-shots-wrap"><div class="pk-store-shots${a.pictures.length === 1 ? ' is-one' : ''}">${a.pictures.map((p, i) => `<figure><button type="button" data-shot="${i}" aria-label="Open picture: ${esc(p.caption)}">${picture(m, a, i, p.caption)}</button><figcaption>${esc(p.caption)}</figcaption></figure>`).join('')}</div>${a.pictures.length > 1 ? arrows('Earlier pictures', 'More pictures') : ''}</div>` : ''}
<div class="pk-store-cols">
  <div class="pk-store-main">
    <section class="pk-store-about">${(a.description.length ? a.description : [a.summary]).map((p) => `<p>${esc(p)}</p>`).join('')}</section>
    <section><header class="pk-store-sub"><h2>What’s new</h2><span>${esc([now.version, day(now.date)].filter(Boolean).join(' · '))}</span></header>${notes(now.notes) || '<p class="pk-store-note">Its maker left no notes for this version.</p>'}
    ${earlier.length ? `<details class="pk-store-earlier"><summary class="pk-quiet-link">Earlier versions</summary>${earlier.map((v) => `<div><header class="pk-store-sub"><b>${esc(v.version)}</b><span>${esc(day(v.date))}</span></header>${notes(v.notes)}</div>`).join('')}</details>` : ''}</section>
  </div>
  <aside class="pk-store-side">
    <dl class="pk-store-facts">
      ${a.source === 'official' ? '' : `<div><dt>Repository</dt><dd>${esc(repo?.name)}</dd></div>`}
      <div><dt>Category</dt><dd>${esc(a.category)}</dd></div>
      <div><dt>Version</dt><dd>${esc(a.version)}</dd></div>
      <div><dt>Size</dt><dd>${mb(a.size)}</dd></div>
      ${a.polykit ? `<div><dt>Works with</dt><dd>PolyKit ${esc(a.polykit.replace(/[^\d.]/g, ''))} and newer</dd></div>` : ''}
    </dl>
    <section><h2>What it can do</h2><ul class="pk-store-can">${a.facts.map((f) => `<li>${icon(FACT_ICON[f.id] || 'info', 16)}<div><b>${esc(f.title)}</b>${f.detail ? `<span>${esc(f.detail)}</span>` : ''}</div></li>`).join('')}</ul></section>
    ${a.homepage ? `<button type="button" class="pk-quiet-link" data-homepage="${esc(a.homepage)}">Source code</button>` : ''}
  </aside>
</div>
${shelf(m, 'You might also like', like)}`;
  }

  // ---- installed, updates, repositories ----
  /** What is worth saying about an installed addon besides its version, or ''. */
  function trouble(m, a) {
    if (a.error) return a.error;
    if (a.waits) return { install: 'It starts when PolyKit restarts.', update: 'The new version starts when PolyKit restarts.', remove: 'It goes when PolyKit restarts.', switch: `It switches ${a.enabled ? 'on' : 'off'} when PolyKit restarts.` }[a.waits];
    return a.notes[0] || '';
  }

  function installed(m) {
    const item = (a) => {
      const listed = m.listingOf(a);
      const said = trouble(m, a);
      return `<div class="pk-store-item${listed ? '' : ' is-still'}" data-installed="${esc(a.id)}"${listed ? ` data-addon="${esc(listed.key)}"` : ''}>
  ${logo(a, 40)}
  <div class="pk-store-card-text"><h3>${listed ? `<button type="button" class="pk-store-link">${esc(a.name)}</button>` : esc(a.name)}</h3><p>${esc([a.version && `Version ${a.version}`, a.dev ? `Loaded from ${a.dir}` : m.repoName(a.source)].filter(Boolean).join(' · '))}</p>${said ? `<p class="pk-store-said${a.error ? ' is-bad' : ''}">${esc(said)}</p>` : ''}</div>
  ${m.busy.has(a.id) ? `<span class="pk-store-when" role="status">${esc(m.busy.get(a.id))}</span>` : a.waits ? `<button type="button" class="btn btn-sm" data-restart>Restart</button>` : a.dev || m.safeMode ? '' : `<label class="pk-store-switch"><input type="checkbox" class="toggle-switch" data-on="${esc(a.id)}" ${a.enabled === false ? '' : 'checked'} aria-label="${esc(a.name)} is on" /></label>`}
  ${a.dev ? '' : `<button type="button" class="btn btn-ghost pk-store-more" data-more-installed="${esc(a.id)}" aria-label="More options for ${esc(a.name)}" aria-haspopup="menu">${icon('more', 16)}</button>`}
</div>`;
    };
    return `<header class="pk-store-title"><div><h1>Installed</h1><p>Switch an addon off to keep it without using it.</p></div><button type="button" class="btn" data-install-file>Install from File…</button></header>
${m.safeMode ? `<p class="pk-store-problem">${icon('warning', 15)}<span>Addons are off until PolyKit restarts normally.</span></p>` : ''}
${m.installed.length ? `<div class="card pk-store-table">${m.installed.map(item).join('')}</div>` : none('curious', 'No addons yet', 'Find one you like, and it shows up here.', '<button type="button" class="btn btn-primary" data-page="discover">Discover Addons</button>')}`;
  }

  function updates(m) {
    const list = m.updates.map((u) => ({ u, a: m.byKey(`${u.source}/${u.id}`) })).filter((x) => x.a);
    const ready = m.installed.filter((a) => a.waits === 'update');
    const n = list.length + ready.length;
    const recent = m.recent.filter((r) => !ready.some((a) => a.id === r.id));
    const checked = m.checking ? 'Looking for updates…' : m.checkedAt ? `Checked ${ago(m.checkedAt)}.` : 'Not checked yet.';
    const readyRow = (a) => `<div class="pk-store-item">${logo(a, 48)}<div class="pk-store-card-text"><h3>${esc(a.name)}</h3><p>The new version is downloaded. It starts with PolyKit next time${a.stops ? ', or now' : ''}.</p></div>${m.busy.has(a.id) ? `<span class="pk-store-when">${esc(m.busy.get(a.id))}</span>` : `<button type="button" class="btn btn-sm pk-store-get" ${a.stops ? `data-finish="/${esc(a.id)}">Update Now` : 'data-restart>Restart'}</button>`}</div>`;
    return `<header class="pk-store-title"><div><h1>Updates</h1><p role="status">${esc(checked)}</p></div><div class="pk-store-title-act"><button type="button" class="btn" data-check ${m.checking ? 'disabled' : ''}>Check Now</button>${n > 1 ? `<button type="button" class="btn btn-primary" data-update-all ${m.busy.size ? 'disabled' : ''}>Update All</button>` : ''}</div></header>
${n ? `<div class="card pk-store-table">${list.map(({ u, a }) => `<div class="pk-store-item is-tall" data-addon="${esc(a.key)}">
  ${logo(a, 48)}
  <div class="pk-store-card-text"><h3><button type="button" class="pk-store-link">${esc(a.name)}</button></h3><p>${esc(u.from)} to ${esc(a.version)} · ${mb(a.size)}</p>${notes(a.versions[0].notes)}${u.added.length ? `<p class="pk-store-said">New in this version: ${esc(u.added.map((f) => f.title[0].toLowerCase() + f.title.slice(1)).join(', '))}.</p>` : ''}</div>
  ${action(m, a)}
</div>`).join('')}${ready.map(readyRow).join('')}</div>` : none('happy', 'Everything is up to date', 'PolyKit looks once a day while it is open.')}
${recent.length ? `<section class="pk-store-shelf"><header><h2>Updated lately</h2></header><div class="card pk-store-table">${recent.map((r) => {
    const a = m.addons.find((x) => x.id === r.id);
    return `<div class="pk-store-item${a ? '' : ' is-still'}"${a ? ` data-addon="${esc(a.key)}"` : ''}>${logo(a || r, 40)}<div class="pk-store-card-text"><h3>${a ? `<button type="button" class="pk-store-link">${esc(r.name)}</button>` : esc(r.name)}</h3><p>${esc(r.from ? `${r.from} to ${r.version}${r.auto ? ', by itself' : ''}` : `Installed, version ${r.version}`)}</p></div><span class="pk-store-when">${esc(ago(r.at).replace(/^on /, ''))}</span></div>`;
  }).join('')}</div></section>` : ''}`;
  }

  /** What is wrong with a repository, with what to do about it; '' while it is fine (or was unreachable only briefly). */
  function repoProblem(r) {
    if (r.movedTo) return `<div class="pk-store-problem">${icon('warning', 15)}<span>This repository belongs to someone else now (github.com/${esc(r.movedTo)}). Its updates are paused until you decide.</span><button type="button" class="btn btn-sm" data-accept-move="${esc(r.id)}">Trust the New Owner</button></div>`;
    if (r.problem && r.okAt && Date.now() - r.okAt > WEEK) return `<p class="pk-store-problem">${icon('info', 15)}<span>PolyKit has not reached it since ${esc(day(r.okAt))}. The addons you have keep working.</span></p>`;
    return '';
  }

  function repositories(m) {
    const item = (r) => {
      const list = m.addons.filter((a) => a.source === r.id);
      const checked = r.okAt ? `Checked ${ago(r.okAt)}.` : '';
      return `<div class="card pk-store-repo" data-repository="${esc(r.id)}">
  <div class="pk-store-repo-head">
    <div class="pk-store-card-text"><h3>${esc(r.name)}${r.official ? `<span class="is-official">${TICK}Official</span>` : ''}</h3><p>${esc(r.official ? 'Comes with PolyKit' : r.about || r.where)}</p></div>
    ${list.length ? `<button type="button" class="btn btn-sm" data-repo="${esc(r.id)}">See ${count(list.length, 'Addon')}</button>` : ''}
    ${r.official ? '' : `<button type="button" class="btn btn-ghost pk-store-more" data-repo-more="${esc(r.id)}" aria-label="More options for ${esc(r.name)}" aria-haspopup="menu">${icon('more', 16)}</button>`}
  </div>
  ${list.length ? `<div class="pk-store-repo-logos">${list.slice(0, 9).map((a) => `<button type="button" data-addon="${esc(a.key)}" aria-label="${esc(a.name)}" title="${esc(a.name)}">${logo(a, 32)}</button>`).join('')}${list.length > 9 ? `<span>+${list.length - 9}</span>` : ''}</div>` : ''}
  ${repoProblem(r)}
  <label class="pk-store-auto"><span><b>Update its addons by themselves</b><small>${esc(`${r.auto ? 'On. New versions start with PolyKit the next time you open it.' : 'Off. New versions wait for you in Updates.'} ${checked}`)}</small></span><input type="checkbox" class="toggle-switch" data-auto="${esc(r.id)}" ${r.auto ? 'checked' : ''} /></label>
</div>`;
    };
    return `<header class="pk-store-title"><div><h1>Repositories</h1><p>Where your addons and their updates come from.</p></div><button type="button" class="btn btn-primary" data-add-repository>${icon('plus', 14)}Add Repository</button></header>
<div class="pk-store-repos">${m.repos.map(item).join('')}</div>`;
  }

  // ---- sheets ----
  const sheet = (body, title) => `<div class="sheet pk-store-sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">${body}</div>`;
  const foot = (button, no = 'Cancel') => `<div class="pk-store-sheet-foot"><button type="button" class="btn" data-close-sheet>${no}</button>${button}</div>`;
  const linkHelp = (problem = '') => `<div class="pk-store-link-help">${problem ? `<b>${esc(problem)}</b>` : ''}<p>Paste the link of a GitHub repository, the way it looks in your browser. For example:</p><code>https://github.com/name/repository</code></div>`;
  const linkBusy = () => '<div class="pk-store-link-help"><p>Looking for addons…</p></div>';
  const linkProblem = (message) => `<div class="pk-store-link-help"><b>${esc(message)}</b></div>`;
  const linkFound = (r) => `<div class="pk-store-link-found">
  <div class="pk-store-link-who"><div class="pk-store-card-text"><h3>${esc(r.name)}</h3><p>${esc(r.about || r.where)}</p>${r.about ? `<p>${esc(r.where)}</p>` : ''}</div><span class="pill pill-neutral">${count(r.addons.length, 'addon')}</span></div>
  ${r.addons.length ? `<ul>${r.addons.slice(0, 6).map((a) => `<li>${logo(a, 36)}<div class="pk-store-card-text"><h3>${esc(a.name)}</h3><p>${esc(a.summary)}</p></div></li>`).join('')}${r.addons.length > 6 ? `<li>and ${r.addons.length - 6} more</li>` : ''}</ul>` : ''}
  <p class="pk-store-warn">${icon('warning', 16)}<span>PolyKit doesn’t check these addons. ${esc(TRUST)}</span></p>
</div>`;

  const addSheet = (link = '') => sheet(`<h2>Add a repository</h2>
  <p>Its addons show up in the store, and get their updates from there.</p>
  <input type="text" class="input" placeholder="Paste a link" aria-label="Link to the repository" autocomplete="off" spellcheck="false" value="${esc(link)}" />
  <div data-link-result aria-live="polite">${linkHelp()}</div>
  ${foot('<button type="button" class="btn btn-primary" data-add-repo disabled>Add Repository</button>')}`, 'Add a repository');

  const factList = (facts) => `<ul class="pk-store-can">${facts.map((f) => `<li>${icon(FACT_ICON[f.id] || 'info', 16)}<div><b>${esc(f.title)}</b>${f.detail ? `<span>${esc(f.detail)}</span>` : ''}</div></li>`).join('')}</ul>`;

  /** Before an addon PolyKit did not make: what it is, and that PolyKit has not looked at it. */
  const trustSheet = (m, a, elsewhere) => sheet(`<div class="pk-store-trust-head">${logo(a, 56)}<div class="pk-store-card-text"><h2>Get ${esc(a.name)}?</h2><p>From ${esc(m.repo(a.source)?.where)}</p></div></div>
  ${elsewhere ? `<p>It takes the place of the one from ${esc(m.repoName(elsewhere.source))}, and gets its updates here from then on. What it saved stays.</p>` : ''}
  <p class="pk-store-warn">${icon('warning', 16)}<span>This is not one of PolyKit’s official addons. ${esc(TRUST)}</span></p>
  ${foot('<button type="button" class="btn btn-primary" data-sure>Get</button>')}`, `Get ${a.name}?`);

  /** An official addon that is already installed from another repository. */
  const switchSheet = (m, a, elsewhere) => sheet(`<div class="pk-store-trust-head">${logo(a, 56)}<div class="pk-store-card-text"><h2>Get ${esc(a.name)} from PolyKit?</h2><p>You have it from ${esc(m.repoName(elsewhere.source))}.</p></div></div>
  <p>The official one takes its place, and gets its updates here from then on. What it saved stays.</p>
  ${foot('<button type="button" class="btn btn-primary" data-sure>Get</button>')}`, `Get ${a.name}?`);

  /** Before updates that add or reach something the installed versions did not: [{ addon, added }]. */
  const moreSheet = (list) => sheet(`<h2>${list.length === 1 ? `${esc(list[0].addon.name)} can do more now` : 'These updates can do more than before'}</h2>
  ${list.map(({ addon: a, added }) => `<div class="pk-store-trust-head">${logo(a, 40)}<div class="pk-store-card-text"><h3>${esc(a.name)} ${esc(a.version)}</h3><p>New in this version</p></div></div>${factList(added)}`).join('')}
  ${foot('<button type="button" class="btn btn-primary" data-sure>Update</button>', 'Not Now')}`, 'What is new in this update');

  /** Removing a repository: what happens to the addons that came from it. */
  const dropSheet = (r, mine) => sheet(`<h2>Remove ${esc(r.name)}?</h2>
  <p>${mine.length ? `You have ${count(mine.length, 'addon')} from it: ${esc(mine.map((a) => a.name).join(', '))}.` : 'Its addons leave the store. You have none of them installed.'}</p>
  ${mine.length ? '<div class="pk-store-choose"><button type="button" class="btn" data-drop="keep"><b>Keep the addons</b><span>They go on working, but get no more updates.</span></button><button type="button" class="btn" data-drop="remove"><b>Remove them too</b><span>With everything they saved.</span></button></div>' : ''}
  ${foot(mine.length ? '' : '<button type="button" class="btn btn-danger" data-drop="keep">Remove Repository</button>')}`, `Remove ${r.name}?`);

  /** An addon's pictures, large. viewer.js moves through them. */
  const viewer = (m, a) => `<div class="pk-store-viewer" role="group" aria-label="Pictures of ${esc(a.name)}"><button type="button" class="pk-store-viewer-close" aria-label="Close">${icon('close', 18)}</button><div class="pk-store-viewer-track">${a.pictures.map((p, i) => `<div>${picture(m, a, i, p.caption)}</div>`).join('')}</div><p aria-live="polite"></p>${a.pictures.length > 1 ? arrows('Previous picture', 'Next picture') : ''}</div>`;

  const PAGES = { discover, search, addon, installed, updates, repositories };
  const page = (m) => `${bar(m)}<div class="pk-store-page is-${m.page}">${PAGES[m.page](m)}</div>`;

  pkRoot.PolyKitStorePages = { page, sheet, addSheet, trustSheet, switchSheet, moreSheet, dropSheet, linkHelp, linkBusy, linkProblem, linkFound, notes, shelvesOf, viewer, parts: { arrows, dots, logo, several, shelf, slide }, TRUST };
  if (typeof module !== 'undefined' && module.exports) module.exports = pkRoot.PolyKitStorePages;
})(typeof window !== 'undefined' ? window : globalThis);
