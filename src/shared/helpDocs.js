// PolyKit Docs (the Help view): the page registry, the inline text format, and search. Pure logic, no DOM (UMD:
// <script> in the renderer, require() in Node tests). Pages are added by src/renderer/features/help/pages/*.js and
// drawn by src/renderer/features/help.js.
//
// A page: { id, group, title, kicker, summary, icon, open: { view, section, label }, hero: { showcase, caption },
//           guide, keywords: [], sections: [{ id, title, blocks: [] }], related: [] }
// guide (optional): one short, plain tip Kip says from the corner of the page header (at most GUIDE_MAX characters).
// A block is an array whose first item names it:
//   ['p', text]                    a paragraph
//   ['steps', [text, ...]]         numbered steps
//   ['list', [text, ...]]          a bulleted list
//   ['tip', text, title?] ['note', text, title?] ['warn', text, title?]   call-outs
//   ['keys', [[actionId, label, domId?], ...]]   live shortcut rows (an action id from src/shared/shortcuts.js,
//                                                 or 'key:Mod+,' for a fixed key that cannot be changed)
//   ['table', [head, ...], [[cell, ...], ...]]
//   ['facts', [[label, value], ...]]     a small grid of facts
//   ['code', label, source]              a code sample with a Copy button (shown as written, no inline format)
//   ['cards', [[icon, title, text], ...]] feature cards
//   ['showcase', showcaseId, caption]    a live demo (src/renderer/features/help/showcase/*.js)
//   ['try', sandboxId, caption]          a try-it sandbox the reader can touch (src/renderer/features/help/sandbox.js)
//   ['showme', targetId, label]          a button that opens the real feature and spotlights one control in it; the
//                                         targets (view, Study Hub section, CSS selector) are SHOW_ME in features/help.js
//   ['figure', src, alt, caption]        a picture from the app's own assets
//   ['open', view, label, section?]      a button that opens that part of PolyKit
//   ['launch', [[query, label], ...]]     buttons that open Spotlight with the query typed in ('+task ', 'files: ')
//   ['shortcuts', categoryId]            the live list for one category of src/shared/shortcuts.js: every action
//                                         with its current keys, then the fixed keys of that category
//   ['map']                              every group and page, as cards (the welcome page)
//   ['aiskill']                          the "Build Addons with AI" card (features/mcp/aiSkillCard.js)
//   ['official']                         the official addons with their Install buttons (features/settings/officialAddonCard.js)
// Inline text (escaped first, then): **bold**, `code`, {key:Mod+Shift+J} (static keys), {kbd:actionId} (the
// action's current keys), {ui:Button name}, [[page-id]] or [[page-id|link text]], {os:Windows text|macOS text},
// [link text](https://...) (a web page or download, opened in the browser; https only).
(function attachPolyKitHelpDocs(global) {
  'use strict';

  const GROUPS = [
    { id: 'start', title: 'Get started' },
    { id: 'day', title: 'Your day' },
    { id: 'study', title: 'Study' },
    { id: 'notebooks', title: 'Notebooks' },
    { id: 'coursework', title: 'Coursework' },
    { id: 'power', title: 'Power tools' },
    { id: 'trust', title: 'Trust' },
    // Pages that installed addons bring, then the guide for people who build addons (always last).
    { id: 'addons', title: 'Addons' },
    { id: 'developers', title: 'Build addons' },
  ];
  const GUIDE_MAX = 90;
  const BLOCK_KINDS = ['map', 'p', 'steps', 'list', 'tip', 'note', 'warn', 'keys', 'table', 'facts', 'code', 'cards', 'showcase', 'figure', 'open', 'launch', 'shortcuts', 'try', 'showme', 'aiskill', 'official'];
  // The registries, looked up when needed (loaded by their own <script> in the renderer or require() in Node).
  const loadShared = (globalName, relPath) => global[globalName] || (typeof module !== 'undefined' && module.exports ? require(relPath) : null);
  const shortcutRegistry = () => loadShared('PolyKitShortcuts', './shortcuts');

  function builtInFacts() {
    const views = loadShared('PolyKitViews', './views');
    const meta = loadShared('PolyKitProjectMeta', './projectMeta');
    const qtypes = loadShared('PolyKitQuestionTypes', './questionTypes');
    const mcp = loadShared('PolyKitMcpCatalog', './mcpCatalog');
    const tabCount = views?.WORKSPACE_TAB_ORDER?.length || 6;
    const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
    return {
      workspaceTabCount: String(tabCount),
      workspaceTabCountWord: NUMBER_WORDS[tabCount] || String(tabCount),
      workspaceTabRange: `1–${tabCount}`,
      mcpToolCount: String(mcp?.MCP_TOOL_COUNT || 10),
      mcpPort: String(meta?.DEFAULT_MCP_PORT || 7799),
      questionTypeCount: String(qtypes?.QUESTION_TYPE_COUNT || 15),
      repoSlug: meta?.REPO?.slug || 'AL-Sayed1/polykit',
      license: meta?.LICENSE || 'GPL-3.0-only',
      aiToolNames: meta?.formatAiToolList?.() || 'Claude Code, Codex, Antigravity, GitHub Copilot and Cursor',
      addonMaxPkgMb: String(meta?.ADDON_LIMITS?.maxPackageMb || 50),
      addonMaxUnpackedMb: String(meta?.ADDON_LIMITS?.maxUnpackedMb || 150),
      addonMaxFiles: Number(meta?.ADDON_LIMITS?.maxFiles || 2000).toLocaleString('en-US'),
      addonMaxShortcuts: String(meta?.ADDON_LIMITS?.maxShortcuts || 30),
      addonMaxNotifications: String(meta?.ADDON_LIMITS?.maxNotifications || 10),
    };
  }

  function resolveTokens(text, opts = {}) {
    const facts = opts.facts ? { ...builtInFacts(), ...opts.facts } : builtInFacts();
    let s = String(text ?? '');
    if (opts.version !== undefined && opts.version !== null && opts.version !== '') {
      s = s.replace(/\{version\}/g, String(opts.version));
    }
    return s.replace(/\{fact:([a-zA-Z0-9_]+)\}/g, (match, key) => (Object.prototype.hasOwnProperty.call(facts, key) ? facts[key] : match));
  }

  const pages = [];
  const byId = new Map();

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /** Adds pages in reading order. A page id may be added once. */
  function addPages(list) {
    for (const page of list || []) {
      if (!page || !page.id) throw new Error('PolyKitHelpDocs.addPages: a page needs an id');
      if (byId.has(page.id)) throw new Error(`PolyKitHelpDocs.addPages: "${page.id}" is already added`);
      const p = { keywords: [], sections: [], related: [], ...page };
      pages.push(p);
      byId.set(p.id, p);
    }
  }

  const get = (id) => byId.get(id) || null;

  /**
   * Pages in nav order: by group, then in the order they were added. A page with `after: '<page id>'` (or
   * `before`) is placed next to that page, in that page's group, so an addon page can sit among PolyKit's own.
   */
  function ordered() {
    const rank = (g) => {
      const i = GROUPS.findIndex((x) => x.id === g);
      return i < 0 ? GROUPS.length : i;
    };
    const anchorOf = (p) => (p.after && byId.has(p.after) ? p.after : p.before && byId.has(p.before) ? p.before : '');
    const placed = pages.filter((p) => !anchorOf(p));
    const list = placed.map((p, i) => ({ p, i })).sort((a, b) => rank(a.p.group) - rank(b.p.group) || a.i - b.i).map((x) => x.p);
    // Anchored pages go in the order they were added; one may anchor on another that was placed before it.
    let pending = pages.filter((p) => anchorOf(p));
    for (let guard = 0; pending.length && guard < 20; guard += 1) {
      const left = [];
      for (const p of pending) {
        const at = list.findIndex((x) => x.id === anchorOf(p));
        if (at < 0) {
          left.push(p);
          continue;
        }
        let to = p.after ? at + 1 : at;
        if (p.after) while (to < list.length && list[to].after === p.after) to += 1;
        list.splice(to, 0, p);
      }
      if (left.length === pending.length) {
        list.push(...left);
        break;
      }
      pending = left;
    }
    return list;
  }

  /** The group a page shows in: the group of the page it is placed next to, else its own. */
  const groupOf = (p) => {
    const anchor = (p.after && byId.get(p.after)) || (p.before && byId.get(p.before));
    return anchor && anchor !== p ? groupOf(anchor) : p.group;
  };

  /**
   * Adds sections to a page that is already there. opts.after: the id of the section to follow (default: the end).
   * Each section can carry `addon` so Help can mark where it came from.
   */
  function addSections(pageId, sections, { after = '' } = {}) {
    const page = byId.get(pageId);
    if (!page) throw new Error(`PolyKitHelpDocs.addSections: there is no page "${pageId}"`);
    for (const sec of sections || []) {
      if (!sec || !sec.id) throw new Error('PolyKitHelpDocs.addSections: a section needs an id');
      if (page.sections.some((x) => x.id === sec.id)) throw new Error(`PolyKitHelpDocs.addSections: "${pageId}#${sec.id}" is already there`);
    }
    const at = after ? page.sections.findIndex((x) => x.id === after) : -1;
    const list = (sections || []).map((sec) => ({ blocks: [], ...sec }));
    if (at >= 0) page.sections.splice(at + 1, 0, ...list);
    else page.sections.push(...list);
  }

  function nav() {
    const list = ordered();
    return GROUPS.map((g) => ({ ...g, pages: list.filter((p) => groupOf(p) === g.id) })).filter((g) => g.pages.length);
  }

  function neighbours(id) {
    const list = ordered();
    const i = list.findIndex((p) => p.id === id);
    return { prev: i > 0 ? list[i - 1] : null, next: i >= 0 && i < list.length - 1 ? list[i + 1] : null };
  }

  // ---------------------------------------------------------------- inline text

  const isMac = (platform) => platform === 'darwin';
  // [link text](https://...): a web address after the text is escaped, so it holds no quote or angle bracket.
  const WEB_LINK = /\[([^[\]]+)\]\((https:\/\/[^\s()"'<>]+)\)/g;

  /** Picks the OS half of {os:Windows text|macOS text}. Linux reads the Windows half. */
  function pickOs(text, platform) {
    return String(text ?? '').replace(/\{os:([^|{}]*)\|([^{}]*)\}/g, (_, win, mac) => (isMac(platform) ? mac : win));
  }

  /** [[page]], [[page#section]] and either with |label. */
  const PAGE_LINK = /\[\[([a-z0-9-]+)(?:#([a-z0-9-]+))?(?:\|([^\]]+))?\]\]/g;

  /**
   * Inline text to HTML. opts: { platform, keys(accel) -> label, action(id) -> label, title(pageId) -> title }.
   * Text is escaped before any markup is added, so only the format above becomes HTML.
   */
  function inline(text, opts = {}) {
    const keys = opts.keys || ((a) => a);
    const action = opts.action || ((id) => id);
    const title = opts.title || ((id) => (get(id) ? get(id).title : id));
    let s = esc(resolveTokens(pickOs(text, opts.platform), opts));
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/\{key:([A-Za-z0-9+=\-[\]\\/,.;']+)\}/g, (_, accel) => `<kbd class="pk-doc-kbd" data-kbd="${accel}">${esc(keys(accel))}</kbd>`);
    s = s.replace(/\{kbd:([a-zA-Z0-9.]+)\}/g, (_, id) => `<kbd class="pk-doc-kbd" data-shortcut="${id}">${esc(action(id))}</kbd>`);
    s = s.replace(/\{ui:([^{}]+)\}/g, '<span class="pk-doc-ui">$1</span>');
    s = s.replace(PAGE_LINK, (_, id, section, label) => {
      const known = Boolean(get(id));
      const text2 = label || esc(title(id));
      const at = section ? ` data-doc-section="${section}"` : '';
      return known ? `<a href="#" class="pk-doc-link" data-doc-link="${id}"${at}>${text2}</a>` : `<span class="pk-doc-link is-missing">${text2}</span>`;
    });
    s = s.replace(WEB_LINK, (_, label, url) => `<a class="pk-doc-link is-web" href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`);
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    return s;
  }

  /** Inline text to plain words (search, tooltips): the same format, with the markup dropped. */
  function plain(text, opts = {}) {
    const keys = opts.keys || ((a) => a);
    const action = opts.action || ((id) => id);
    return resolveTokens(pickOs(text, opts.platform), opts)
      .replace(/`([^`]+)`/g, '$1')
      .replace(/\{key:([^}]+)\}/g, (_, a) => keys(a))
      .replace(/\{kbd:([^}]+)\}/g, (_, id) => action(id))
      .replace(/\{ui:([^}]+)\}/g, '$1')
      .replace(PAGE_LINK, (_, id, section, label) => label || (get(id) ? get(id).title : id))
      .replace(WEB_LINK, '$1')
      .replace(/\*\*([^*]+)\*\*/g, '$1');
  }

  /** Every string a block holds, for search. */
  function blockText(block) {
    const [kind, a, b] = block;
    if (kind === 'p' || kind === 'tip' || kind === 'note' || kind === 'warn') return [a, typeof b === 'string' ? b : null].filter(Boolean);
    if (kind === 'steps' || kind === 'list') return a || [];
    if (kind === 'keys') return (a || []).map((r) => r[1]);
    if (kind === 'table') return [...(a || []), ...(b || []).flat()];
    if (kind === 'facts') return (a || []).flat();
    if (kind === 'code') return [a].filter(Boolean);
    if (kind === 'cards') return (a || []).map((c) => `${c[1]} ${c[2]}`);
    if (kind === 'showcase' || kind === 'figure') return [b, block[3]].filter(Boolean);
    if (kind === 'open') return [b];
    if (kind === 'try') return [b].filter(Boolean);
    if (kind === 'showme') return [b].filter(Boolean);
    if (kind === 'launch') return (a || []).map((r) => `${r[0]} ${r[1]}`);
    if (kind === 'official') return ["Kip's Break Arcade", 'Official addon', 'Install'];
    if (kind === 'aiskill') return ['Build Addons with AI', 'Install for AI Tools', 'Copy Prompt', 'Claude Code Codex Antigravity Copilot Cursor skill'];
    if (kind === 'shortcuts') {
      const S = shortcutRegistry();
      if (!S) return [];
      const inBlock = (x) => (a === 'addons' ? String(x.category).startsWith('addon.') : x.category === a);
      return [...S.ACTIONS.filter(inBlock).map((x) => `${x.label} ${x.description || ''}`), ...S.CONTEXT_KEYS.filter((x) => x.category === a).map((x) => x.label)];
    }
    return [];
  }

  // ---------------------------------------------------------------- search

  const words = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);

  function scoreText(text, terms, weight) {
    const ws = words(text);
    let score = 0;
    for (const t of terms) {
      if (ws.includes(t)) score += weight;
      else if (ws.some((w) => w.startsWith(t))) score += weight * 0.6;
    }
    return score;
  }

  function snippetOf(text, terms, max = 140) {
    const lower = text.toLowerCase();
    let at = -1;
    for (const t of terms) {
      at = lower.indexOf(t);
      if (at >= 0) break;
    }
    if (at < 0 || text.length <= max) return text.length > max ? `${text.slice(0, max - 1).trim()}…` : text;
    const start = Math.max(0, at - 40);
    const out = text.slice(start, start + max).trim();
    return `${start > 0 ? '…' : ''}${out}${start + max < text.length ? '…' : ''}`;
  }

  /**
   * Pages (and the section inside each that matches best) for a query. Every word must match somewhere on the page.
   * Returns [{ page, section, score, snippet }], best first.
   */
  function search(query, opts = {}) {
    const terms = words(query);
    if (!terms.length) return [];
    const out = [];
    for (const page of ordered()) {
      const head = `${page.title} ${page.kicker || ''}`;
      const all = [head, page.keywords.join(' '), page.summary, ...page.sections.map((s) => `${s.title} ${s.blocks.flatMap(blockText).map((t) => plain(t, opts)).join(' ')}`)].join(' ');
      const allWords = words(all);
      if (!terms.every((t) => allWords.some((w) => w.startsWith(t)))) continue;
      let score = scoreText(head, terms, 8) + scoreText(page.keywords.join(' '), terms, 5) + scoreText(page.summary, terms, 3);
      let best = null;
      for (const sec of page.sections) {
        const body = sec.blocks.flatMap(blockText).map((t) => plain(t, opts)).join(' ');
        const secWords = words(`${sec.title} ${body}`);
        const covered = terms.filter((t) => secWords.some((w) => w.startsWith(t))).length;
        // A live list of every shortcut repeats what the feature pages explain, so it ranks a little lower.
        const reference = sec.blocks.some((b) => b[0] === 'shortcuts') ? 0.6 : 1;
        const s = (covered * 6 + scoreText(sec.title, terms, 4) + scoreText(body, terms, 1)) * reference;
        if (s > 0 && (!best || s > best.s)) best = { sec, s, body };
      }
      score += best ? best.s : 0;
      const snippet = best ? snippetOf(best.body || best.sec.title, terms) : plain(page.summary, opts);
      out.push({ page, section: best ? best.sec : null, score, snippet });
    }
    return out.sort((a, b) => b.score - a.score);
  }

  // ---------------------------------------------------------------- checks

  /**
   * Problems in the registry (tests run this). showcaseIds / sandboxIds / showmeIds: the demos, sandboxes and
   * "Show me" targets that exist.
   */
  function validate({ showcaseIds = null, sandboxIds = null, showmeIds = null, views = null } = {}) {
    const problems = [];
    const factRe = /\{fact:([a-zA-Z0-9_]+)\}/g;
    const knownFacts = builtInFacts();
    const checkText = (page, text) => {
      for (const [, id, section] of String(text || '').matchAll(PAGE_LINK)) {
        if (!byId.has(id)) problems.push(`${page.id}: link to missing page "${id}"`);
        else if (section && !byId.get(id).sections.some((sec) => sec.id === section)) problems.push(`${page.id}: link to missing section "${id}#${section}"`);
      }
      for (const m of String(text || '').matchAll(factRe)) if (!Object.prototype.hasOwnProperty.call(knownFacts, m[1])) problems.push(`${page.id}: unknown fact "${m[1]}"`);
      if (/\b(Ctrl|Cmd)\s*\/\s*(Cmd|Ctrl)\b/.test(text)) problems.push(`${page.id}: hedged OS wording "${text}"`);
    };
    for (const page of pages) {
      if (!GROUPS.some((g) => g.id === page.group)) problems.push(`${page.id}: unknown group "${page.group}"`);
      if (!page.title || !page.summary) problems.push(`${page.id}: needs a title and a summary`);
      if (views && page.open && !views.includes(page.open.view)) problems.push(`${page.id}: opens unknown view "${page.open.view}"`);
      for (const r of page.related) if (!byId.has(r)) problems.push(`${page.id}: related page "${r}" is missing`);
      if (page.hero && page.hero.showcase && showcaseIds && !showcaseIds.includes(page.hero.showcase)) problems.push(`${page.id}: hero demo "${page.hero.showcase}" is missing`);
      checkText(page, page.summary);
      if (page.guide !== undefined) {
        if (typeof page.guide !== 'string' || !page.guide.trim()) problems.push(`${page.id}: guide must be a line of text`);
        else if (page.guide.length > GUIDE_MAX) problems.push(`${page.id}: guide is longer than ${GUIDE_MAX} characters`);
        else checkText(page, page.guide);
      }
      const ids = new Set();
      for (const sec of page.sections) {
        if (!sec.id || ids.has(sec.id)) problems.push(`${page.id}: section id "${sec.id}" is missing or repeated`);
        ids.add(sec.id);
        for (const block of sec.blocks) {
          if (!BLOCK_KINDS.includes(block[0])) problems.push(`${page.id}#${sec.id}: unknown block "${block[0]}"`);
          if (block[0] === 'showcase' && showcaseIds && !showcaseIds.includes(block[1])) problems.push(`${page.id}#${sec.id}: demo "${block[1]}" is missing`);
          if (block[0] === 'showme' && (!block[2] || (showmeIds && !showmeIds.includes(block[1])))) problems.push(`${page.id}#${sec.id}: "Show me" target "${block[1]}" is missing or has no label`);
          if (block[0] === 'try' && sandboxIds && !sandboxIds.includes(block[1])) problems.push(`${page.id}#${sec.id}: sandbox "${block[1]}" is missing`);
          if (views && block[0] === 'open' && !views.includes(block[1])) problems.push(`${page.id}#${sec.id}: opens unknown view "${block[1]}"`);
          if (block[0] === 'shortcuts' && block[1] !== 'addons' && shortcutRegistry() && !shortcutRegistry().CATEGORIES.some((c) => c.id === block[1])) problems.push(`${page.id}#${sec.id}: unknown shortcut category "${block[1]}"`);
          blockText(block).forEach((t) => checkText(page, t));
        }
      }
    }
    return problems;
  }

  // ---------------------------------------------------------------- first-run invite

  /**
   * Whether to invite someone to the docs right after their first launch. Returns 'skip' (already decided once),
   * 'existing' (they have used PolyKit before: record that and never invite) or 'show'.
   * signals: { storedKeys: localStorage keys present before this launch wrote any, signedIn, tasks, decks, pinned }.
   */
  function inviteDecision(recorded, signals = {}) {
    if (recorded) return 'skip';
    const ownKeys = (k) => /^help\.(page|invite|guide)/.test(k);
    const used = (signals.storedKeys || []).some((k) => !ownKeys(String(k)))
      || Boolean(signals.signedIn)
      || Number(signals.tasks) > 0
      || Number(signals.decks) > 0
      || Number(signals.pinned) > 0;
    return used ? 'existing' : 'show';
  }

  function removeByAddon(addonId) {
    for (let i = pages.length - 1; i >= 0; i -= 1) {
      if (pages[i]?.addon === addonId) {
        byId.delete(pages[i].id);
        pages.splice(i, 1);
      }
    }
    for (const p of pages) {
      if (Array.isArray(p.sections)) p.sections = p.sections.filter((s) => s?.addon !== addonId);
    }
  }

  const api = { GROUPS, BLOCK_KINDS, GUIDE_MAX, inviteDecision, esc, addPages, addSections, removeByAddon, get, ordered, nav, neighbours, pickOs, resolveTokens, builtInFacts, inline, plain, blockText, search, validate, words, _pages: pages };

  global.PolyKitHelpDocs = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
