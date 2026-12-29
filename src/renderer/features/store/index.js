// The addon store mock: a clickable picture of the Addons page planned for the next version, in PolyKit's own components.
// It shows the real official addons from demo.js. Nothing is downloaded, installed or saved: every button changes only
// what this page shows, until PolyKit is reloaded. pages.js draws the pages; this file holds the state and the clicks.
(function attachPolyKitStore(pkRoot) {
  'use strict';

  const doc = pkRoot.document;
  const Demo = pkRoot.PolyKitStoreDemo;
  const Pages = pkRoot.PolyKitStorePages;
  if (!doc || !Demo || !Pages) return;

  const byId = (id) => state.addons.find((a) => a.id === id);
  const state = {
    page: 'discover', // discover | installed | updates | repositories | addon | search
    addon: '',
    back: 'discover',
    query: '',
    category: '',
    tags: [],
    repo: '',
    slide: 0,
    addons: Demo.addons.map((a) => ({ ...a })),
    repos: [
      { id: 'official', name: 'PolyKit', where: 'Comes with PolyKit', official: true, auto: true, checked: 'Checked 4 minutes ago' },
    ],
    /** addon id → { version, on, busy (0 to 100), fresh }. */
    own: {
      canvas: { version: '1.2.0', on: true },
      atlas: { version: '1.0.0', on: true },
      'linen-sage': { version: '2.0.0', on: true },
      anki: { version: '1.0.0', on: true },
    },
    news: [{ id: 'linen-sage', when: 'Yesterday' }, { id: 'anki', when: 'Saturday' }],
  };

  const el = () => doc.getElementById('view-addons');
  const isNewer = (a, b) => pkRoot.PolyKitOfficialAddons.isNewer(a, b);
  const updates = () => state.addons.filter((a) => state.own[a.id]?.version && isNewer(a.version, state.own[a.id].version));

  /** The addons a search shows: every word typed, the picked category, every picked tag and the picked repository. */
  function found() {
    const words = state.query.toLowerCase().split(/\s+/).filter(Boolean);
    return state.addons.filter((a) => {
      if (state.category && a.category !== state.category) return false;
      if (state.repo && a.repo !== state.repo) return false;
      if (!state.tags.every((t) => a.tags.includes(t))) return false;
      const text = [a.name, a.tagline, a.category, a.by, ...a.tags, ...a.about].join(' ').toLowerCase();
      return words.every((w) => text.includes(w));
    });
  }

  const model = () => ({ ...state, byId, updates: updates(), found: found() });

  function badge() {
    const n = updates().length;
    const spot = doc.getElementById('nav-addons-badge');
    if (!spot) return;
    spot.textContent = n;
    spot.classList.toggle('hidden', !n);
  }

  function draw({ keepScroll = false } = {}) {
    const root = el();
    const scroller = root.closest('.workspace');
    const top = scroller?.scrollTop || 0;
    const typed = keepScroll && doc.activeElement?.id === 'pk-store-search' ? doc.activeElement.selectionStart : null;
    root.innerHTML = Pages.page(model());
    Pages.after(root, model());
    badge();
    if (scroller) scroller.scrollTop = keepScroll ? top : 0;
    if (typed !== null) {
      const box = doc.getElementById('pk-store-search');
      box.focus();
      box.setSelectionRange(typed, typed);
    }
  }

  function go(page, more = {}) {
    if (page === 'addon' && state.page !== 'addon') state.back = state.page;
    Object.assign(state, { page }, more);
    draw();
  }

  /** Pretends to download and start an addon: the button fills up, then says Open. No restart. */
  function get(id) {
    const a = byId(id);
    const before = state.own[id];
    state.own[id] = { version: before?.version || '', on: true, busy: 4 };
    draw({ keepScroll: true });
    const step = () => {
      const now = state.own[id];
      if (!now?.busy) return;
      now.busy += 16;
      if (now.busy >= 100) {
        state.own[id] = { version: a.version, on: true, fresh: !before };
        state.news = [{ id, when: 'Just now' }, ...state.news.filter((n) => n.id !== id)];
        draw({ keepScroll: true });
        return;
      }
      for (const b of el().querySelectorAll(`[data-get="${id}"]`)) b.style.setProperty('--pk-done', `${now.busy}%`);
      pkRoot.setTimeout(step, 140);
    };
    pkRoot.setTimeout(step, 140);
  }

  function menuFor(id, anchor) {
    const a = byId(id);
    const own = state.own[id];
    const items = [{ label: 'View in the Store', run: () => go('addon', { addon: id }) }];
    if (own) {
      items.push({ label: own.on ? 'Switch Off' : 'Switch On', run: () => { own.on = !own.on; draw({ keepScroll: true }); } });
      items.push({ divider: true }, { label: 'Remove…', danger: true, run: () => { delete state.own[id]; draw({ keepScroll: true }); } });
    }
    pkRoot.PolyKitMenu?.open({ anchor, label: `${a.name} options`, items });
  }

  function menuForRepo(id, anchor) {
    pkRoot.PolyKitMenu?.open({
      anchor,
      label: 'Repository options',
      items: [
        { label: 'See Its Addons', run: () => go('search', { repo: id, query: '', category: '', tags: [] }) },
        { label: 'Copy Link', run: () => {} },
        { divider: true },
        { label: 'Remove Repository…', danger: true, run: () => {
          state.repos = state.repos.filter((r) => r.id !== id);
          state.addons = state.addons.filter((a) => a.repo !== id || state.own[a.id]);
          draw();
        } },
      ],
    });
  }

  // ---- adding a repository ----
  let sheet = null;
  const closeSheet = () => { sheet?.remove(); sheet = null; };

  function openSheet(html) {
    closeSheet();
    sheet = doc.createElement('div');
    sheet.className = 'sheet-backdrop pk-store-sheet-back';
    sheet.innerHTML = html;
    doc.body.append(sheet);
    sheet.addEventListener('pointerdown', (e) => { if (e.target === sheet) closeSheet(); });
    sheet.addEventListener('click', onClick);
    sheet.querySelector('input, .btn-primary')?.focus();
  }

  /** What the pasted text points to: the repository's name and owner, or null while it is not a link yet. */
  function readLink(text) {
    const m = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#].*)?$/i.exec(String(text).trim());
    return m ? { owner: m[1], repo: m[2], where: `github.com/${m[1]}/${m[2]}` } : null;
  }

  /** The repository a link gives. The mock has one sample; a picture can bring another with addSample(). */
  const samples = [...(Demo.samples || [])];
  const sampleFor = (link) => samples.find((s) => s.where.toLowerCase() === link.where.toLowerCase()) || samples[0];

  function preview(input) {
    const link = readLink(input.value);
    const spot = sheet.querySelector('[data-link-result]');
    const add = sheet.querySelector('[data-add-repo]');
    add.disabled = true;
    if (!link) {
      spot.innerHTML = input.value.trim() ? Pages.linkHelp('That is not a link to a repository yet.') : Pages.linkHelp();
      return;
    }
    spot.innerHTML = Pages.linkBusy(link);
    pkRoot.setTimeout(() => {
      if (!sheet || readLink(input.value)?.where !== link.where) return;
      const s = sampleFor(link);
      spot.innerHTML = Pages.linkFound({ ...s, where: s.where });
      add.disabled = false;
      add.dataset.addRepo = s.id;
    }, 500);
  }

  function addRepo(id) {
    const s = samples.find((x) => x.id === id);
    closeSheet();
    if (!state.repos.some((r) => r.id === id)) {
      state.repos.push({ id, name: s.name, where: s.where, by: s.by, about: s.about, auto: false, checked: 'Added just now' });
      state.addons.push(...s.addons.map((a) => ({ ...a, repo: id, by: s.by, repoName: s.name })));
    }
    go('search', { repo: id, query: '', category: '', tags: [] });
  }

  // ---- clicks ----
  function onClick(e) {
    const hit = (name) => e.target.closest(`[data-${name}]`);
    const more = hit('more');
    if (more) return menuFor(more.dataset.more, more);
    const repoMore = hit('repo-more');
    if (repoMore) return menuForRepo(repoMore.dataset.repoMore, repoMore);
    const getBtn = hit('get');
    if (getBtn) return getBtn.dataset.ask ? openSheet(Pages.trustSheet(byId(getBtn.dataset.get))) : get(getBtn.dataset.get);
    const sure = hit('get-sure');
    if (sure) { closeSheet(); return get(sure.dataset.getSure); }
    if (hit('open-addon')) return undefined; // what an addon opens is its own; the mock stays here
    if (hit('update-all')) return updates().forEach((a) => get(a.id));
    const page = hit('page');
    if (page) return go(page.dataset.page, { query: '', category: '', tags: [], repo: '' });
    const slide = hit('slide');
    if (slide) { state.slide = Number(slide.dataset.slide); return draw({ keepScroll: true }); }
    const cat = hit('category');
    if (cat) return go(cat.dataset.category || state.query || state.tags.length ? 'search' : 'discover', { category: cat.dataset.category });
    const tag = hit('tag');
    if (tag) {
      const t = tag.dataset.tag;
      const from = state.page === 'search' ? state.tags : [];
      return go('search', { tags: from.includes(t) ? from.filter((x) => x !== t) : [...from, t], ...(state.page === 'search' ? {} : { query: '', category: '', repo: '' }) });
    }
    const repo = hit('repo');
    if (repo) return go('search', { repo: repo.dataset.repo, query: '', category: '', tags: [] });
    if (hit('clear')) return go('discover', { query: '', category: '', tags: [], repo: '' });
    if (hit('add-repository')) {
      openSheet(Pages.addSheet());
      const input = sheet.querySelector('input');
      input.addEventListener('input', () => preview(input));
      return undefined;
    }
    const add = hit('add-repo');
    if (add) return addRepo(add.dataset.addRepo);
    if (hit('close-sheet')) return closeSheet();
    const shot = hit('shot');
    if (shot) return openShot(Number(shot.dataset.shot));
    const strip = hit('strip');
    if (strip) return doc.querySelector('.pk-store-shots')?.scrollBy({ left: Number(strip.dataset.strip) * 520, behavior: 'smooth' });
    if (hit('back')) return go(state.back === 'addon' ? 'discover' : state.back);
    const card = hit('addon');
    if (card) return go('addon', { addon: card.dataset.addon });
    return undefined;
  }

  function openShot(index) {
    const a = byId(state.addon);
    const at = (index + a.shots.length) % a.shots.length;
    openSheet(Pages.lightbox(a, at));
    sheet.classList.add('is-shot');
  }

  function onKey(e) {
    if (!sheet) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSheet(); return; }
    const box = sheet.querySelector('[data-at]');
    if (box && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) openShot(Number(box.dataset.at) + (e.key === 'ArrowRight' ? 1 : -1));
  }

  function onInput(e) {
    if (e.target.id === 'pk-store-search') {
      // A search typed on another page looks through everything.
      if (state.page !== 'search') Object.assign(state, { category: '', tags: [], repo: '' });
      state.query = e.target.value;
      const on = state.query || state.category || state.tags.length || state.repo;
      state.page = on ? 'search' : 'discover';
      draw({ keepScroll: true });
    }
    const auto = e.target.closest('[data-auto]');
    if (auto) {
      state.repos.find((r) => r.id === auto.dataset.auto).auto = auto.checked;
      draw({ keepScroll: true });
    }
    const on = e.target.closest('[data-on]');
    if (on) {
      state.own[on.dataset.on].on = on.checked;
      draw({ keepScroll: true });
    }
  }

  el().addEventListener('click', onClick);
  el().addEventListener('input', onInput);
  pkRoot.addEventListener('keydown', onKey, true);
  draw();

  pkRoot.PolyKitStore = { go, draw, state, addSample: (s) => samples.push(s), get, add: () => { openSheet(Pages.addSheet()); const input = sheet.querySelector('input'); input.addEventListener('input', () => preview(input)); return input; } };
})(typeof window !== 'undefined' ? window : globalThis);
