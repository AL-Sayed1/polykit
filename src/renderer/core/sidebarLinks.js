// Customizable sidebar "Web Links" section: manages addon-registered links and user custom links.
// - Hides the entire WEB LINKS header whenever zero links are visible (outside Today customize mode).
// - In Today customize mode: reorder (pointer drag or Alt+Arrow keys), edit (title, URL, icon/emoji), remove cleanly
//   (no persistent dock/tray; removed addon links stay hidden across reloads), and add either a custom
//   link or a link from installed addons (including previously removed ones).
(function attachPolyKitSidebarLinks(pkRoot) {
  'use strict';

  const STORAGE_KEY = 'polykit_sidebar_links_v1';
  const DEFAULT_ICON_PATH = '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>';
  const renderIconSvg = (path, size = 14) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;

  // 32 native line icons matching PolyKit's sidebar aesthetic (4 clean rows x 8 cols).
  const SIDEBAR_ICONS = [
    { id: 'external', label: 'External Link', kw: 'open browser web', path: DEFAULT_ICON_PATH },
    { id: 'globe', label: 'Globe', kw: 'web internet portal site', path: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>' },
    { id: 'link', label: 'Chain Link', kw: 'url anchor', path: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>' },
    { id: 'cap', label: 'Graduation Cap', kw: 'university college campus lms', path: '<path d="M2.5 9.5 12 5l9.5 4.5L12 14z"/><path d="M6.5 11.5v4.5c3 2 8 2 11 0v-4.5M21.5 9.5v5"/>' },
    { id: 'book', label: 'Book', kw: 'reading library course textbook', path: '<path d="M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13c-3-.5-6 0-8 1.5zM12 6v13"/>' },
    { id: 'notebook', label: 'Notebook', kw: 'notes journal page', path: '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M9 3.5v17M12 8h4M12 11.5h4"/>' },
    { id: 'exam', label: 'Document', kw: 'assignment paper syllabus pdf', path: '<path d="M6 3.5h9l3.5 3.5v13.5H6z"/><path d="M9 11h6M9 14.5h6M9 18h3"/>' },
    { id: 'calendar', label: 'Calendar', kw: 'schedule timetable dates', path: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>' },
    { id: 'check', label: 'Tasks', kw: 'todo checklist done', path: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M8 12.5l3 3 5-6"/>' },
    { id: 'mail', label: 'Mail', kw: 'email outlook inbox message', path: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>' },
    { id: 'chat', label: 'Messages', kw: 'chat discord slack teams', path: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>' },
    { id: 'people', label: 'People', kw: 'group team class forum', path: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.7-3.5 3.3-5.5 6.5-5.5s5.8 2 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18.5 14.8c1.6.8 2.7 2.6 3 5.2"/>' },
    { id: 'building', label: 'Building', kw: 'campus registration office admin', path: '<path d="M4 21V5l8-3 8 3v16M9 21v-4h6v4M9 9h.01M15 9h.01M9 13h.01M15 13h.01"/>' },
    { id: 'library', label: 'Library', kw: 'books archive shelf', path: '<path d="M4 19V5a2 2 0 0 1 2-2h2v18H6a2 2 0 0 1-2-2ZM10 3h4v18h-4zM16 5l4 1v13l-4 2z"/>' },
    { id: 'code', label: 'Code', kw: 'github gitlab dev programming', path: '<path d="m8 9-4 3 4 3M16 9l4 3-4 3M14 5l-4 14"/>' },
    { id: 'terminal', label: 'Terminal', kw: 'shell cli console server', path: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m7 9 3 3-3 3M12 15h5"/>' },
    { id: 'cloud', label: 'Cloud', kw: 'drive onedrive storage sync', path: '<path d="M17.5 19H7a4 4 0 0 1-.8-7.9A5.5 5.5 0 0 1 17 9.5a3.5 3.5 0 0 1 .5 9.5Z"/>' },
    { id: 'folder', label: 'Folder', kw: 'files directory resources', path: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>' },
    { id: 'chart', label: 'Grades', kw: 'analytics stats gpa progress', path: '<path d="M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6"/>' },
    { id: 'search', label: 'Search', kw: 'research lookup scholar', path: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 4.5 4.5"/>' },
    { id: 'compass', label: 'Compass', kw: 'explore guide map', path: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>' },
    { id: 'video', label: 'Video', kw: 'youtube lecture recording stream', path: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3z"/>' },
    { id: 'music', label: 'Music', kw: 'spotify playlist lofi focus', path: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>' },
    { id: 'headphones', label: 'Audio', kw: 'podcast study focus sound', path: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4" height="6" rx="1.5"/><rect x="17" y="14" width="4" height="6" rx="1.5"/>' },
    { id: 'bell', label: 'Alerts', kw: 'announcements notifications news', path: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>' },
    { id: 'bookmark', label: 'Bookmark', kw: 'save favorite read later', path: '<path d="M6 4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18l-6-4-6 4Z"/>' },
    { id: 'star', label: 'Star', kw: 'favorite pinned important', path: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9Z"/>' },
    { id: 'heart', label: 'Heart', kw: 'like health wellness', path: '<path d="M20.4 4.6a5.5 5.5 0 0 0-7.8 0L12 5.2l-.6-.6a5.5 5.5 0 0 0-7.8 7.8l8.4 8.4 8.4-8.4a5.5 5.5 0 0 0 0-7.8Z"/>' },
    { id: 'bolt', label: 'Quick', kw: 'fast power ai energy', path: '<path d="M13 2 4 14h7l-1 8 9-12h-7Z"/>' },
    { id: 'spark', label: 'AI / Spark', kw: 'assistant magic gemini chatgpt', path: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>' },
    { id: 'shield', label: 'Security', kw: 'sso auth privacy password', path: '<path d="M12 3l7.5 3v6c0 4.5-3.2 7.8-7.5 9-4.3-1.2-7.5-4.5-7.5-9V6z"/><path d="m8.5 12 2.5 2.5 4.5-5"/>' },
    { id: 'key', label: 'Key', kw: 'token login account access', path: '<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M16 7l3 3M14 9l2 2"/>' },
  ];
  const ICON_BY_ID = new Map(SIDEBAR_ICONS.map((i) => [i.id, i]));

  const EMOJI_CATEGORIES = [
    { id: 'all', label: 'All' },
    { id: 'study', label: 'Study' },
    { id: 'campus', label: 'Campus' },
    { id: 'tech', label: 'Tech' },
    { id: 'tools', label: 'Tools' },
    { id: 'people', label: 'People' },
    { id: 'symbols', label: 'Symbols' },
  ];
  const EMOJI_CATALOG = [
    // Study (16)
    { ch: '📚', n: 'Books', c: 'study', k: 'library read course' },
    { ch: '📖', n: 'Open book', c: 'study', k: 'textbook study' },
    { ch: '📘', n: 'Blue book', c: 'study', k: 'notes manual' },
    { ch: '📗', n: 'Green book', c: 'study', k: 'science' },
    { ch: '📙', n: 'Orange book', c: 'study', k: 'reading' },
    { ch: '📓', n: 'Notebook', c: 'study', k: 'journal' },
    { ch: '📝', n: 'Memo', c: 'study', k: 'write notes essay' },
    { ch: '✏️', n: 'Pencil', c: 'study', k: 'edit draft' },
    { ch: '🖊️', n: 'Pen', c: 'study', k: 'write' },
    { ch: '📐', n: 'Ruler', c: 'study', k: 'math geometry' },
    { ch: '🧮', n: 'Abacus', c: 'study', k: 'math calc' },
    { ch: '🔬', n: 'Microscope', c: 'study', k: 'lab biology science' },
    { ch: '🧪', n: 'Test tube', c: 'study', k: 'chemistry lab' },
    { ch: '🧠', n: 'Brain', c: 'study', k: 'learn memory quiz' },
    { ch: '💡', n: 'Idea', c: 'study', k: 'tip light' },
    { ch: '🎯', n: 'Target', c: 'study', k: 'goal focus exam' },
    // Campus (16)
    { ch: '🎓', n: 'Graduation cap', c: 'campus', k: 'university degree lms' },
    { ch: '🏛️', n: 'University', c: 'campus', k: 'campus portal hall' },
    { ch: '🏫', n: 'School', c: 'campus', k: 'class' },
    { ch: '🗓️', n: 'Calendar', c: 'campus', k: 'schedule timetable' },
    { ch: '📅', n: 'Date', c: 'campus', k: 'deadline event' },
    { ch: '⏰', n: 'Alarm clock', c: 'campus', k: 'timer reminder' },
    { ch: '📍', n: 'Pin', c: 'campus', k: 'map location room' },
    { ch: '🗺️', n: 'Map', c: 'campus', k: 'campus directions' },
    { ch: '🧾', n: 'Receipt', c: 'campus', k: 'finance fees tuition' },
    { ch: '🪪', n: 'ID card', c: 'campus', k: 'student registration badge' },
    { ch: '📋', n: 'Clipboard', c: 'campus', k: 'attendance form syllabus' },
    { ch: '📊', n: 'Bar chart', c: 'campus', k: 'grades gpa analytics' },
    { ch: '📈', n: 'Growth chart', c: 'campus', k: 'progress score' },
    { ch: '🏆', n: 'Trophy', c: 'campus', k: 'award honor' },
    { ch: '🚌', n: 'Bus', c: 'campus', k: 'commute transport' },
    { ch: '☕', n: 'Coffee', c: 'campus', k: 'cafe break' },
    // Tech (16)
    { ch: '💻', n: 'Laptop', c: 'tech', k: 'code computer dev' },
    { ch: '🖥️', n: 'Desktop', c: 'tech', k: 'monitor workstation' },
    { ch: '🌐', n: 'Globe', c: 'tech', k: 'web browser site' },
    { ch: '🔗', n: 'Link', c: 'tech', k: 'url chain' },
    { ch: '☁️', n: 'Cloud', c: 'tech', k: 'drive storage sync' },
    { ch: '📁', n: 'Folder', c: 'tech', k: 'files archive' },
    { ch: '🗄️', n: 'Cabinet', c: 'tech', k: 'database backup' },
    { ch: '⚙️', n: 'Gear', c: 'tech', k: 'settings admin config' },
    { ch: '🔐', n: 'Locked key', c: 'tech', k: 'sso security login' },
    { ch: '🔑', n: 'Key', c: 'tech', k: 'token password' },
    { ch: '🤖', n: 'Robot', c: 'tech', k: 'ai assistant bot' },
    { ch: '✨', n: 'Sparkles', c: 'tech', k: 'ai magic new' },
    { ch: '📡', n: 'Satellite', c: 'tech', k: 'api network server' },
    { ch: '🧩', n: 'Puzzle', c: 'tech', k: 'addon plugin extension' },
    { ch: '🎧', n: 'Headphones', c: 'tech', k: 'audio music podcast' },
    { ch: '🎬', n: 'Video', c: 'tech', k: 'youtube lecture stream' },
    // Tools & Media (12)
    { ch: '📧', n: 'Email', c: 'tools', k: 'outlook inbox mail' },
    { ch: '📬', n: 'Mailbox', c: 'tools', k: 'messages mail' },
    { ch: '💬', n: 'Chat', c: 'tools', k: 'discord slack teams forum' },
    { ch: '📢', n: 'Announcement', c: 'tools', k: 'news updates' },
    { ch: '🔍', n: 'Search', c: 'tools', k: 'lookup research' },
    { ch: '📌', n: 'Pushpin', c: 'tools', k: 'saved pinned' },
    { ch: '🔖', n: 'Bookmark', c: 'tools', k: 'favorite read' },
    { ch: '🛠️', n: 'Tools', c: 'tools', k: 'utilities fix' },
    { ch: '🎨', n: 'Palette', c: 'tools', k: 'design figma canva' },
    { ch: '🎵', n: 'Music', c: 'tools', k: 'spotify playlist lofi' },
    { ch: '📸', n: 'Camera', c: 'tools', k: 'photos media' },
    { ch: '🗂️', n: 'Dividers', c: 'tools', k: 'organize tabs' },
    // People (8)
    { ch: '👥', n: 'Group', c: 'people', k: 'team class cohort' },
    { ch: '🧑‍🏫', n: 'Instructor', c: 'people', k: 'teacher professor' },
    { ch: '🧑‍💻', n: 'Developer', c: 'people', k: 'coding student' },
    { ch: '🤝', n: 'Handshake', c: 'people', k: 'support advising' },
    { ch: '🙋', n: 'Help', c: 'people', k: 'faq question' },
    { ch: '🎉', n: 'Party', c: 'people', k: 'clubs events' },
    { ch: '🏆', n: 'Medal', c: 'people', k: 'sports club' },
    { ch: '💬', n: 'Discuss', c: 'people', k: 'community' },
    // Symbols (12)
    { ch: '⭐', n: 'Star', c: 'symbols', k: 'favorite top' },
    { ch: '🌟', n: 'Glowing star', c: 'symbols', k: 'featured' },
    { ch: '🔥', n: 'Fire', c: 'symbols', k: 'hot streak urgent' },
    { ch: '⚡', n: 'Lightning', c: 'symbols', k: 'fast quick' },
    { ch: '❤️', n: 'Heart', c: 'symbols', k: 'love health' },
    { ch: '✅', n: 'Check', c: 'symbols', k: 'done complete' },
    { ch: '🚀', n: 'Rocket', c: 'symbols', k: 'launch project' },
    { ch: '🧭', n: 'Compass', c: 'symbols', k: 'explore guide' },
    { ch: '🔔', n: 'Bell', c: 'symbols', k: 'notify alert' },
    { ch: '🛡️', n: 'Shield', c: 'symbols', k: 'safe privacy' },
    { ch: '💎', n: 'Gem', c: 'symbols', k: 'resource premium' },
    { ch: '🌙', n: 'Moon', c: 'symbols', k: 'night dark' },
  ];

  const cleanText = (v, max = 40) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);
  const slugify = (v) => String(v || 'link').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'link';

  function safeUrl(raw) {
    let s = String(raw || '').trim();
    if (!s || /\s/.test(s)) return '';
    const isHostPort = /^(?:localhost|[a-z0-9-]+(?:\.[a-z0-9-]+)+):\d+(?:[/?#]|$)/i.test(s);
    const hasScheme = !isHostPort && /^[a-z][a-z0-9+.-]*:/i.test(s);
    if (!hasScheme) {
      if (s.startsWith('//')) s = `https:${s}`;
      else if (/^localhost(?::\d+)?(?:[/?#]|$)/i.test(s)) s = `http://${s}`;
      else s = `https://${s}`;
    }
    try {
      const u = new URL(s);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
      const host = u.hostname || '';
      const validHost =
        host === 'localhost' ||
        (host.includes('.') && !host.startsWith('.') && !host.endsWith('.')) ||
        /^\[[0-9a-f:]+\]$/i.test(host);
      return validHost ? u.href : '';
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
      pkRoot.PolyKitPagePreferences?.changed(STORAGE_KEY);
    } catch {
      /* storage unavailable */
    }
  }

  const instances = new WeakMap();

  const START_PX = 4;
  const GLIDE_MS = 200;
  const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
  const EDGE_PX = 36;

  function createController(doc) {
    let state = loadState();
    let arranging = false;
    let dragging = null;
    const addonLinks = new Map(); // id -> { id, addonId, label, url, title, removed }
    const reducedMotion = () => Boolean(pkRoot.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);

    const sectionEl = () => doc.getElementById('sidebar-web-links-section');
    const slotEl = () => doc.getElementById('addon-links-slot');
    const addBtnEl = () => doc.getElementById('btn-sidebar-add-link');

    const ensureIconNode = (iconStr, size = 14) => {
      const wrap = doc.createElement('span');
      wrap.className = 'nav-icon';
      const clean = String(iconStr || '').trim();
      if (!clean || clean === 'icon:external') {
        wrap.innerHTML = renderIconSvg(DEFAULT_ICON_PATH, size);
      } else if (clean.startsWith('icon:')) {
        const iconObj = ICON_BY_ID.get(clean.slice(5));
        wrap.innerHTML = renderIconSvg(iconObj ? iconObj.path : DEFAULT_ICON_PATH, size);
      } else {
        const em = doc.createElement('span');
        em.className = 'sidebar-link-emoji';
        em.textContent = clean.slice(0, 4);
        wrap.appendChild(em);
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
      const rawInit = String(initialIcon || '').trim();
      let chosenIcon = rawInit === 'icon:external' ? '' : rawInit;
      let pickerTab = chosenIcon && !chosenIcon.startsWith('icon:') ? 'emojis' : 'icons';
      let emojiCat = 'all';
      let search = '';

      const wrap = doc.createElement('div');
      wrap.className = 'sidebar-link-form';
      wrap.innerHTML = `
        <div class="sidebar-link-preview-row">
          <div class="sidebar-link-preview" data-sl="preview">
            <span data-sl="preview-icon"></span>
            <span class="nav-label" data-sl="preview-label">Student Portal</span>
          </div>
          <button type="button" class="btn btn-xs" data-sl="reset-icon" title="Reset to default link icon">Reset icon</button>
        </div>
        <label class="sidebar-link-field">
          <span>Title</span>
          <input type="text" class="input" data-sl="label" maxlength="40" placeholder="e.g. Student Portal" />
        </label>
        <label class="sidebar-link-field">
          <span>URL</span>
          <input type="text" inputmode="url" class="input" data-sl="url" placeholder="google.com or https://example.edu" />
        </label>
        <div class="sidebar-link-field">
          <span>Icon or Emoji</span>
          <div class="sidebar-link-picker">
            <div class="sidebar-link-picker-bar">
              <div class="segmented sidebar-link-picker-tabs" role="tablist" aria-label="Icon or Emoji">
                <button type="button" data-sl-ptab="icons">Icons</button>
                <button type="button" data-sl-ptab="emojis">Emojis</button>
              </div>
              <input type="search" class="input sidebar-link-picker-search" data-sl="search" placeholder="Search icons…" aria-label="Search icons or emojis" />
            </div>
            <div class="sidebar-link-cat-bar hidden" data-sl="cats"></div>
            <div class="sidebar-link-picker-grid" data-sl="grid"></div>
          </div>
        </div>
        <div class="sidebar-link-error hidden" data-sl="error"></div>`;

      const labelEl = wrap.querySelector('[data-sl="label"]');
      const urlEl = wrap.querySelector('[data-sl="url"]');
      const searchEl = wrap.querySelector('[data-sl="search"]');
      const catsEl = wrap.querySelector('[data-sl="cats"]');
      const gridEl = wrap.querySelector('[data-sl="grid"]');
      const previewIconHost = wrap.querySelector('[data-sl="preview-icon"]');
      const previewLabelEl = wrap.querySelector('[data-sl="preview-label"]');
      const resetIconBtn = wrap.querySelector('[data-sl="reset-icon"]');
      const errEl = wrap.querySelector('[data-sl="error"]');

      labelEl.value = initialLabel;
      urlEl.value = initialUrl;

      const updatePreview = () => {
        previewIconHost.innerHTML = '';
        previewIconHost.appendChild(ensureIconNode(chosenIcon, 15));
        previewLabelEl.textContent = cleanText(labelEl.value, 40) || 'Student Portal';
        resetIconBtn.disabled = !chosenIcon;
      };

      const renderCats = () => {
        catsEl.classList.toggle('hidden', pickerTab !== 'emojis');
        if (pickerTab !== 'emojis') return;
        catsEl.innerHTML = '';
        for (const cat of EMOJI_CATEGORIES) {
          const btn = doc.createElement('button');
          btn.type = 'button';
          btn.className = `sidebar-link-cat${emojiCat === cat.id ? ' active' : ''}`;
          btn.textContent = cat.label;
          btn.addEventListener('click', () => {
            emojiCat = cat.id;
            renderCats();
            renderGrid();
          });
          catsEl.appendChild(btn);
        }
      };

      const renderGrid = () => {
        wrap.querySelectorAll('[data-sl-ptab]').forEach((b) => {
          b.classList.toggle('active', b.dataset.slPtab === pickerTab);
        });
        searchEl.placeholder = pickerTab === 'icons' ? 'Search icons…' : 'Search emojis…';
        const q = search.trim().toLowerCase();
        gridEl.innerHTML = '';

        if (pickerTab === 'icons') {
          const list = SIDEBAR_ICONS.filter((ic) => !q || `${ic.label} ${ic.id} ${ic.kw}`.toLowerCase().includes(q));
          if (!list.length) {
            const empty = doc.createElement('div');
            empty.className = 'sidebar-link-picker-empty';
            empty.textContent = 'No matching icons.';
            gridEl.appendChild(empty);
            return;
          }
          for (const ic of list) {
            const val = ic.id === 'external' ? '' : `icon:${ic.id}`;
            const b = doc.createElement('button');
            b.type = 'button';
            b.className = `sidebar-link-icon-opt${chosenIcon === val ? ' active' : ''}`;
            b.title = ic.label;
            b.setAttribute('aria-label', ic.label);
            b.innerHTML = renderIconSvg(ic.path, 15);
            b.addEventListener('click', () => {
              chosenIcon = val;
              updatePreview();
              renderGrid();
            });
            gridEl.appendChild(b);
          }
        } else {
          const list = EMOJI_CATALOG.filter((em) => {
            if (emojiCat !== 'all' && em.c !== emojiCat) return false;
            return !q || `${em.n} ${em.k} ${em.ch}`.toLowerCase().includes(q);
          });
          if (!list.length) {
            const empty = doc.createElement('div');
            empty.className = 'sidebar-link-picker-empty';
            empty.textContent = 'No matching emojis.';
            gridEl.appendChild(empty);
            return;
          }
          for (const em of list) {
            const b = doc.createElement('button');
            b.type = 'button';
            b.className = `sidebar-link-icon-opt is-emoji${chosenIcon === em.ch ? ' active' : ''}`;
            b.title = em.n;
            b.setAttribute('aria-label', em.n);
            b.textContent = em.ch;
            b.addEventListener('click', () => {
              chosenIcon = em.ch;
              updatePreview();
              renderGrid();
            });
            gridEl.appendChild(b);
          }
        }
      };

      wrap.querySelectorAll('[data-sl-ptab]').forEach((b) => {
        b.addEventListener('click', () => {
          pickerTab = b.dataset.slPtab;
          search = '';
          searchEl.value = '';
          renderCats();
          renderGrid();
        });
      });
      searchEl.addEventListener('input', () => {
        search = searchEl.value;
        renderGrid();
      });
      labelEl.addEventListener('input', updatePreview);
      resetIconBtn.addEventListener('click', () => {
        chosenIcon = '';
        updatePreview();
        renderGrid();
      });

      updatePreview();
      renderCats();
      renderGrid();

      return {
        el: wrap,
        read() {
          const label = cleanText(labelEl.value, 40);
          const url = safeUrl(urlEl.value);
          if (!label) {
            errEl.textContent = 'Enter a link title.';
            errEl.classList.remove('hidden');
            return null;
          }
          if (!url) {
            errEl.textContent = 'Enter a valid website address (e.g. google.com or https://example.edu).';
            errEl.classList.remove('hidden');
            return null;
          }
          errEl.classList.add('hidden');
          return { label, url, icon: chosenIcon };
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
            label: 'Add link',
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

    const rowElements = (slot) => [...slot.querySelectorAll('.sidebar-link-row')];
    const scroller = (slot) => slot.closest('.sidebar-nav') || slot.parentElement;

    const glideIn = (el, from) => {
      if (!el || !from || reducedMotion()) return;
      const to = el.getBoundingClientRect();
      const dx = from.left - to.left;
      const dy = from.top - to.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      el.animate?.([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: GLIDE_MS, easing: EASE });
    };

    const snapshot = (slot) => new Map(rowElements(slot).map((r) => [r.dataset.linkId, r.getBoundingClientRect()]));

    const glideAll = (slot, before) => {
      for (const r of rowElements(slot)) glideIn(r, before.get(r.dataset.linkId));
    };

    const edgeScroll = (slot, getY, onScroll) => {
      let frame = 0;
      const box = scroller(slot);
      const tick = () => {
        if (box && box.scrollHeight > box.clientHeight) {
          const r = box.getBoundingClientRect();
          const y = getY();
          const delta = y < r.top + EDGE_PX ? -8 : y > r.bottom - EDGE_PX && y < r.bottom ? 8 : 0;
          const was = box.scrollTop;
          if (delta) box.scrollTop += delta;
          if (box.scrollTop !== was) onScroll?.();
        }
        frame = pkRoot.requestAnimationFrame?.(tick) || 0;
      };
      if (pkRoot.requestAnimationFrame) frame = pkRoot.requestAnimationFrame(tick);
      return () => {
        if (frame && pkRoot.cancelAnimationFrame) pkRoot.cancelAnimationFrame(frame);
      };
    };

    const layoutSession = (slot, draggedRow) => {
      const shown = rowElements(slot);
      const others = shown.filter((r) => r !== draggedRow);
      const box = scroller(slot);
      const scroll0 = box?.scrollTop || 0;
      const rects = others.map((r) => r.getBoundingClientRect());
      const from = shown.indexOf(draggedRow);
      const h = draggedRow.getBoundingClientRect().height || 32;
      const rowGap = parseFloat(pkRoot.getComputedStyle?.(slot)?.rowGap) || 0;
      const marginBottom = parseFloat(pkRoot.getComputedStyle?.(draggedRow)?.marginBottom) || 0;
      const measuredStep = shown.length > 1 ? shown[1].getBoundingClientRect().top - shown[0].getBoundingClientRect().top : h + rowGap + marginBottom;
      const step = measuredStep > 0 ? measuredStep : h + rowGap + marginBottom;
      const gap = Math.max(0, step - h);
      const top0 = slot.getBoundingClientRect().top;

      const landing = doc.createElement('div');
      landing.className = 'sidebar-page-landing';
      landing.setAttribute('aria-hidden', 'true');
      landing.style.height = `${h}px`;
      slot.appendChild(landing);

      for (const r of others) r.style.transition = reducedMotion() ? 'none' : `transform ${GLIDE_MS}ms ${EASE}`;
      let target = from >= 0 ? from : others.length;

      const baseTop = (i) => rects[i].top - (i >= from ? step : 0);

      const place = () => {
        others.forEach((r, i) => {
          const shift = (i >= target ? step : 0) - (i >= from ? step : 0);
          r.style.transform = shift ? `translateY(${shift}px)` : '';
        });
        const n = others.length;
        const top = target < n ? baseTop(target) : n ? baseTop(n - 1) + rects[n - 1].height + gap : top0;
        landing.style.transform = `translateY(${top - top0}px)`;
      };

      const update = (clientY) => {
        const scrolled = (box?.scrollTop || 0) - scroll0;
        const at = clientY + scrolled;
        let t = 0;
        others.forEach((r, i) => {
          if (at > baseTop(i) + rects[i].height / 2) t = i + 1;
        });
        target = t;
        place();
      };

      const order = (id) => {
        const ids = others.map((r) => r.dataset.linkId);
        ids.splice(target, 0, id);
        return ids.filter(Boolean);
      };

      const clear = () => {
        landing.remove();
        for (const r of others) {
          r.style.transition = '';
          r.style.transform = '';
        }
      };

      place();
      return { update, order, clear };
    };

    const ensureDragBound = (slot) => {
      if (slot.dataset.pkLinkDragBound === '1') return;
      slot.dataset.pkLinkDragBound = '1';
      slot.addEventListener('pointerdown', (e) => {
        if (!arranging || e.button !== 0 || dragging) return;
        if (e.target.closest?.('.sidebar-link-actions')) return;
        const row = e.target.closest?.('.sidebar-link-row');
        if (!row || row.parentNode !== slot) return;
        const id = row.dataset.linkId;
        if (!id) return;

        const pointerId = e.pointerId;
        const startX = e.clientX;
        const startY = e.clientY;
        const box = scroller(slot);
        const scroll0 = box?.scrollTop || 0;
        let x = startX;
        let y = startY;
        let session = null;
        let stopScroll = null;

        const end = () => {
          row.removeEventListener('pointermove', onMove);
          row.removeEventListener('pointerup', onUp);
          row.removeEventListener('pointercancel', onCancel);
          doc.removeEventListener('keydown', onKey, true);
          stopScroll?.();
          dragging = null;
        };

        const follow = () => {
          const scrolled = (box?.scrollTop || 0) - scroll0;
          row.style.transform = `translateY(${y - startY + scrolled}px)`;
          session.update(y);
        };

        const settle = (change) => {
          const before = snapshot(slot);
          row.classList.remove('is-dragging');
          slot.classList.remove('is-dragging-link');
          row.style.transform = '';
          const keep = session;
          session = null;
          keep.clear();
          change();
          glideAll(slot, before);
        };

        function onMove(ev) {
          if (ev.pointerId !== pointerId) return;
          x = ev.clientX;
          y = ev.clientY;
          if (!session) {
            if (Math.hypot(x - startX, y - startY) < START_PX) return;
            pkRoot.PolyKitTooltips?.hide?.();
            session = layoutSession(slot, row);
            row.classList.add('is-dragging');
            slot.classList.add('is-dragging-link');
            stopScroll = edgeScroll(slot, () => y, follow);
          }
          follow();
        }

        function onUp(ev) {
          if (ev.pointerId !== pointerId) return;
          end();
          if (!session) return;
          const nextIds = session.order(id);
          settle(() => {
            const curMap = new Map(orderedVisibleItems().map((it) => [it.id, it]));
            const nextItems = nextIds.map((nid) => curMap.get(nid)).filter(Boolean);
            for (const [cid, it] of curMap) {
              if (!nextIds.includes(cid)) nextItems.push(it);
            }
            syncOrderFromList(nextItems);
            render();
          });
        }

        function onCancel() {
          end();
          if (!session) return;
          settle(() => render());
        }

        function onKey(ev) {
          if (ev.key !== 'Escape') return;
          ev.preventDefault();
          ev.stopPropagation();
          onCancel();
        }

        try {
          row.setPointerCapture?.(pointerId);
        } catch {
          // Pointer already gone; element events still complete cleanup.
        }
        row.addEventListener('pointermove', onMove);
        row.addEventListener('pointerup', onUp);
        row.addEventListener('pointercancel', onCancel);
        doc.addEventListener('keydown', onKey, true);
        dragging = { cancel: onCancel };
      });
    };

    const render = () => {
      const section = sectionEl();
      const slot = slotEl();
      if (!slot) return;
      ensureDragBound(slot);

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

      items.forEach((item) => {
        const row = doc.createElement('div');
        row.className = 'sidebar-link-row';
        row.dataset.linkId = item.id;
        if (item.addonId) row.dataset.addon = item.addonId;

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
        btn.addEventListener('keydown', (e) => {
          if (!arranging) return;
          if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
            e.preventDefault();
            moveItem(item.id, e.key === 'ArrowUp' ? -1 : 1);
            const movedBtn = [...slot.querySelectorAll('.sidebar-link-row')].find((r) => r.dataset.linkId === item.id)?.querySelector('.nav-btn');
            movedBtn?.focus?.();
          }
        });
        row.appendChild(btn);

        if (arranging) {
          const actions = doc.createElement('div');
          actions.className = 'sidebar-link-actions';
          const mkAct = (label, title, extraClass, onClick) => {
            const ab = doc.createElement('button');
            ab.type = 'button';
            ab.className = `sidebar-link-act${extraClass ? ` ${extraClass}` : ''}`;
            ab.textContent = label;
            ab.title = title;
            ab.setAttribute('aria-label', title);
            ab.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
            return ab;
          };
          actions.append(
            mkAct('✎', 'Edit link', '', () => openEditModal(item)),
            mkAct('×', 'Remove link', 'sidebar-link-act-remove', () => removeItem(item.id)),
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
      const next = Boolean(on);
      if (!next) dragging?.cancel?.();
      arranging = next;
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
    pkRoot.PolyKitPagePreferences?.onTake('sidebar.links', () => {
      state = loadState();
      render();
    });

    return { registerAddonLink, setArranging, reset, render, openAddModal, getState: () => ({ ...state }) };
  }

  function get(doc = pkRoot.document) {
    if (!doc) return null;
    if (!instances.has(doc)) instances.set(doc, createController(doc));
    return instances.get(doc);
  }

  pkRoot.PolyKitSidebarLinks = { get, safeUrl };
  if (typeof module !== 'undefined' && module.exports) module.exports = { get, safeUrl };
})(typeof window !== 'undefined' ? window : globalThis);
