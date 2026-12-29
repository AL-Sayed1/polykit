// Bento layout model (UMD, pure): validation, collision resolution, compaction and breakpoint mapping.
// Used by the main-process layout store and by the renderer grid.
(function attachPolyKitBentoGrid(global) {
  'use strict';

  // 2: rows have a fixed height (before, rows grew with their content).
  const VERSION = 2;
  const COLS = Object.freeze({ lg: 12, md: 6, sm: 1 });
  const MAX_ITEMS = 60;
  const MAX_H = 30;
  const MAX_Y = 600;
  const MAX_CONFIG_BYTES = 4096;
  const ITEM_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
  const WIDGET_RE = /^(custom:)?[a-z][a-z0-9_-]{0,63}$/;

  // Today widgets that stay outside the grid: the page header, the sign-in prompts, and the
  // milestone row (part of Kip's card).
  const FIXED_WIDGETS = Object.freeze(['greeting', 'connect-banners', 'milestones']);

  // Today as a new person gets it: the week of classes first, and no card that needs an addon. Rows are 40 px plus a 16 px gap.
  const DEFAULT_ITEMS = [
    ['timetable', 0, 0, 8, 8],
    ['kip-companion', 8, 0, 4, 8],
    ['my-day', 0, 8, 4, 8],
    ['quick-tasks', 4, 8, 4, 8],
    ['next-exam', 8, 8, 4, 4],
    ['recent-notes', 8, 12, 4, 4],
  ];
  // Cards only courses can fill. They join an untouched page, below the rest, when an addon brings courses.
  const COURSE_ITEMS = [
    ['deadlines', 0, 0, 4, 8],
    ['coursework-updates', 4, 0, 4, 8],
    ['announcements', 8, 0, 4, 8],
  ];
  const COURSE_WIDGETS = Object.freeze(COURSE_ITEMS.map(([widget]) => widget));

  // Today until 4.4.0. It drew no card that had nothing to show, and the card beside it took the space.
  // People who never arranged their page keep this one, drawn the same way (`before`).
  const FORMER_DEFAULT_ITEMS = [
    ['spotlight-hero', 0, 0, 12, 3],
    ['pinned-strip', 0, 3, 12, 2],
    ['timetable', 0, 5, 8, 13],
    ['quick-tasks', 8, 5, 4, 13],
    ['coursework-updates', 0, 18, 6, 10],
    ['kip-companion', 6, 18, 6, 10],
    ['deadlines', 0, 28, 6, 9],
    ['announcements', 6, 28, 6, 9],
  ];
  // `base` of a page nobody arranged: which of PolyKit's own arrangements it is.
  const BASE = Object.freeze({ former: 1, current: 2 });

  // Layouts saved while rows still grew with their content: each card was really at least this tall.
  const LEGACY_HEIGHTS = Object.freeze({
    'spotlight-hero': 3, timetable: 13, 'coursework-updates': 6, 'kip-companion': 10, 'quick-tasks': 4,
    deadlines: 9, announcements: 6, 'calendar-full': 10, starred: 4, 'course-links': 4,
  });

  /** Version 1 to 2: grows saved cards to the height they were shown at, so nothing suddenly scrolls. */
  function migrateToFixedRows(data) {
    const breakpoints = {};
    for (const [bp, items] of Object.entries(data?.breakpoints || {})) {
      if (!COLS[bp] || !Array.isArray(items)) {
        breakpoints[bp] = items;
        continue;
      }
      const grown = items.map((it) => (it && Number.isFinite(it.h) && LEGACY_HEIGHTS[it.widget] > it.h ? { ...it, h: LEGACY_HEIGHTS[it.widget] } : it));
      breakpoints[bp] = grown.every((it) => it && [it.x, it.y, it.w, it.h].every(Number.isFinite)) ? compact(grown, COLS[bp]) : grown;
    }
    return { ...data, breakpoints };
  }

  /** Whether two arrangements place every item identically. */
  function sameLayout(a, b) {
    if (a === b) return true;
    if (a.length !== b.length) return false;
    const byId = new Map(b.map((it) => [it.i, it]));
    return a.every((it) => {
      const o = byId.get(it.i);
      return o && o.x === it.x && o.y === it.y && o.w === it.w && o.h === it.h;
    });
  }

  /**
   * A page from before every card kept its exact size, without the cards that were not drawn: a card takes over the
   * space of a hidden one that stood right beside it (same row, same height).
   */
  function withoutHidden(items, isHidden) {
    const shown = items.filter((it) => !isHidden(it)).map((it) => ({ ...it }));
    for (const gone of items.filter(isHidden)) {
      const beside = shown.find((it) => it.y === gone.y && it.h === gone.h && (it.x + it.w === gone.x || gone.x + gone.w === it.x));
      if (!beside) continue;
      beside.x = Math.min(beside.x, gone.x);
      beside.w += gone.w;
    }
    return shown;
  }

  const itemsOf = (rows, top = 0) => rows.map(([widget, x, y, w, h]) => ({ i: widget, widget, x, y: y + top, w, h }));
  const bottomOf = (items) => items.reduce((max, it) => Math.max(max, it.y + it.h), 0);

  function defaultLayout() {
    return { version: VERSION, breakpoints: { lg: itemsOf(DEFAULT_ITEMS) }, customWidgets: [], exact: true, base: BASE.current };
  }

  /** The page of somebody who used PolyKit before and never arranged it. Today settles it at its next start. */
  function formerDefaultLayout() {
    return { version: VERSION, breakpoints: { lg: itemsOf(FORMER_DEFAULT_ITEMS) }, customWidgets: [], base: BASE.former };
  }

  /* ---------------------------------------------------------------- what a layout says about itself, on this computer
   *
   *   exact   true once every card is drawn exactly where and as large as saved. A layout without it was last saved by a
   *           PolyKit that did not draw some cards (4.4.0 and before).
   *   away    cards such a page did not draw, by instance id. They stay in the saved layout, below everything else once
   *           the person arranges the page, because the same page may be on a computer where they have something to show.
   *   before  true while such a page is still drawn as 4.4.0 did it, until the person arranges it: the card beside a
   *           hidden one has its space, and narrow windows level cards side by side.
   *   base    PolyKit's own arrangement (BASE) while nobody has changed it.
   */

  const isAway = (layout, id) => Boolean(layout.away?.includes(id));

  /** Makes a layout exact: `hidden(item)` says which cards were not on show until now. Nothing on screen changes. */
  function settle(layout, hidden) {
    if (layout.exact) return layout;
    return { ...layout, exact: true, before: true, away: layout.breakpoints.lg.filter(hidden).map((it) => it.i) };
  }

  /** Whether the page is still one of PolyKit's own arrangements, card by card. */
  function isUntouched(layout) {
    if (!layout.base || Object.keys(layout.breakpoints).length !== 1) return false;
    const { lg } = layout.breakpoints;
    if (layout.base === BASE.former) return sameLayout(lg, itemsOf(FORMER_DEFAULT_ITEMS));
    const own = itemsOf(DEFAULT_ITEMS);
    return sameLayout(lg, own) || sameLayout(lg, [...own, ...itemsOf(COURSE_ITEMS, bottomOf(own))]);
  }

  const lacksCourseCards = (layout) => COURSE_WIDGETS.some((id) => isAway(layout, id) || !layout.breakpoints.lg.some((it) => it.widget === id));

  /** Course cards for the page: those put away come back to their places, the others go below everything else. */
  function addCourseCards(layout) {
    const { base, away } = layout;
    const back = away?.filter((id) => !COURSE_WIDGETS.includes(id));
    // On a page the person arranged, those put away have no place of their own any more.
    const kept = layout.before ? layout.breakpoints.lg : layout.breakpoints.lg.filter((it) => !(COURSE_WIDGETS.includes(it.widget) && isAway(layout, it.i)));
    const missing = COURSE_ITEMS.filter(([widget]) => !kept.some((it) => it.widget === widget));
    let x = 0;
    const row = missing.map(([widget, , y, w, h]) => {
      const placed = [widget, x, y, w, h];
      x += w;
      return placed;
    });
    const next = { ...layout, ...(away ? { away: back } : {}) };
    if (!row.length) return next;
    const breakpoints = {};
    for (const [bp, items] of Object.entries(layout.breakpoints)) {
      breakpoints[bp] = bp === 'lg' ? [...kept, ...itemsOf(row, bottomOf(kept))] : items;
    }
    return { ...next, breakpoints, ...(base ? { base } : {}) };
  }

  /** An untouched page without its course cards, when the courses are gone. */
  function dropCourseCards(layout) {
    if (!layout.base) return layout;
    if (layout.away) {
      const gone = layout.breakpoints.lg.filter((it) => COURSE_WIDGETS.includes(it.widget)).map((it) => it.i);
      return { ...layout, away: [...new Set([...layout.away, ...gone])] };
    }
    const lg = layout.breakpoints.lg.filter((it) => !COURSE_WIDGETS.includes(it.widget));
    return { ...layout, breakpoints: { ...layout.breakpoints, lg: compact(lg, COLS.lg) } };
  }

  /** The layout as the person's own, before they change it: what is on screen is what is saved from here on. */
  function takeOver(layout) {
    const { base, before, ...rest } = layout;
    if (!before) return rest;
    const breakpoints = {};
    for (const bp of Object.keys(layout.breakpoints)) breakpoints[bp] = layoutForBreakpoint(layout, bp);
    let y = bottomOf(breakpoints.lg);
    for (const it of layout.breakpoints.lg.filter((x) => isAway(layout, x.i))) {
      breakpoints.lg.push({ ...it, x: 0, y });
      y += it.h;
    }
    return { ...rest, breakpoints };
  }

  const clampInt = (v, min, max) => Math.min(max, Math.max(min, Math.round(Number(v) || 0)));

  function collides(a, b) {
    return a.i !== b.i && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  const byPosition = (a, b) => a.y - b.y || a.x - b.x;

  function fit(item, cols) {
    const w = clampInt(item.w, 1, cols);
    return { ...item, w, h: clampInt(item.h, 1, MAX_H), x: clampInt(item.x, 0, cols - w), y: clampInt(item.y, 0, MAX_Y) };
  }

  /**
   * Removes overlaps and floats every item as high as it can go. `priorityId` (the item the user is
   * moving) is placed first, so everything else makes room for it.
   */
  function compact(items, cols, priorityId = null) {
    const list = items.map((it) => fit(it, cols));
    const priority = list.find((it) => it.i === priorityId);
    const order = list.filter((it) => it !== priority).sort(byPosition);
    const placed = [];
    if (priority) placed.push(priority);
    for (const item of order) {
      const next = { ...item, y: 0 };
      // Fall to the first free slot at or below the top, never jumping above where collisions allow.
      let blocker = placed.find((p) => collides(next, p));
      while (blocker) {
        next.y = blocker.y + blocker.h;
        blocker = placed.find((p) => collides(next, p));
      }
      placed.push(next);
    }
    if (priority) {
      // The moved item floats up too, as long as it does not overlap anything.
      const others = placed.filter((p) => p.i !== priority.i);
      while (priority.y > 0 && !others.some((p) => collides({ ...priority, y: priority.y - 1 }, p))) priority.y -= 1;
    }
    return placed.sort(byPosition);
  }

  function moveItem(items, id, { x, y }, cols) {
    const next = items.map((it) => (it.i === id ? fit({ ...it, x: x ?? it.x, y: y ?? it.y }, cols) : it));
    return compact(next, cols, id);
  }

  function resizeItem(items, id, { w, h }, cols, minSize = {}) {
    const minW = Math.min(cols, minSize.w || 1);
    const next = items.map((it) => {
      if (it.i !== id) return it;
      // A card against the right edge still gets its minimum width: `fit` shifts it left.
      const width = clampInt(w ?? it.w, minW, Math.max(minW, cols - it.x));
      return fit({ ...it, w: width, h: clampInt(h ?? it.h, minSize.h || 1, MAX_H) }, cols);
    });
    return compact(next, cols, id);
  }

  /** Places a new item at a grid position; everything else makes room for it. */
  function insertItem(items, item, { x, y }, cols) {
    return compact([...items, fit({ ...item, x, y }, cols)], cols, item.i);
  }

  /** `item` in the first free spot, reading left to right then top to bottom, so small cards fill gaps. */
  function atFreeSpot(items, item, cols) {
    const bottom = bottomOf(items);
    for (let y = 0; y < bottom; y += 1) {
      for (let x = 0; x + item.w <= cols; x += 1) {
        const spot = { ...item, x, y };
        if (!items.some((it) => collides(spot, it))) return spot;
      }
    }
    return { ...item, x: 0, y: bottom };
  }

  /**
   * Places a new item at a grid position by taking the top of `shareWith`'s space: that card starts below the new
   * one and gets shorter by as much, when it covers the same columns and stays at least `minH` rows tall. With no room
   * to share, the new item goes to the first free spot, and with no such card on the page to the position itself.
   */
  function shareItem(items, item, { x, y }, shareWith, cols, minH = 3) {
    const host = items.find((it) => it.i === shareWith);
    // The new card takes the top of the host's space, wherever the host sits now (y is only a fallback).
    const placed = fit({ ...item, x, y: host ? host.y : y }, cols);
    const fitsIn = host && host.x <= placed.x && host.x + host.w >= placed.x + placed.w && host.y === placed.y && host.h - placed.h >= minH;
    if (!host) return insertItem(items, item, { x, y }, cols);
    if (!fitsIn) return compact([...items, atFreeSpot(items, placed, cols)], cols);
    const rest = items.map((it) => (it.i === shareWith ? { ...it, y: it.y + placed.h, h: it.h - placed.h } : it));
    return compact([...rest, placed], cols, item.i);
  }

  /**
   * A widget's smallest size on one breakpoint. Minimums are declared in wide (12-column) units; the
   * 6-column layout has roughly twice the column width, and the 1-column layout is always full width.
   */
  function minForBreakpoint(min, bp) {
    const w = Math.max(1, min?.w || 1);
    const h = Math.max(1, min?.h || 1);
    if (bp === 'sm') return { w: 1, h };
    if (bp === 'md') return { w: w <= 2 ? w : w <= 6 ? 3 : COLS.md, h };
    return { w: Math.min(w, COLS.lg), h };
  }

  /** Grows items saved (or derived) below their minimum. Returns `items` itself when all fit. */
  function enforceMinimums(items, minOf, bp) {
    const cols = COLS[bp];
    let grew = false;
    const next = items.map((it) => {
      const min = minForBreakpoint(minOf(it), bp);
      const w = Math.min(cols, Math.max(it.w, min.w));
      const h = Math.max(it.h, min.h);
      if (w === it.w && h === it.h) return it;
      grew = true;
      return { ...it, w, h };
    });
    return grew ? compact(next, cols) : items;
  }

  function breakpointForWidth(width) {
    if (width >= 900) return 'lg';
    if (width >= 580) return 'md';
    return 'sm';
  }

  /** Derives a narrower layout from `lg`, keeping reading order and every card's height. */
  function deriveBreakpoint(lgItems, bp) {
    const cols = COLS[bp];
    if (bp === 'md') return compact(halves([...lgItems].sort(byPosition)), cols);
    return deriveLevelled(lgItems, bp);
  }

  /**
   * Two columns: a card much wider than half the page takes both, any other goes where the page is shortest. Before a wide
   * card, the next cards that fit fill what would stay open beside a tall one.
   */
  const HALF = 7; // the widest that still takes one: 7 beside 5 stay side by side
  function halves(ordered) {
    const queue = [...ordered];
    const bottom = [0, 0];
    const out = [];
    const beside = (it) => {
      const side = bottom[1] < bottom[0] ? 1 : 0;
      out.push({ ...it, x: side * 3, y: bottom[side], w: 3 });
      bottom[side] += it.h;
    };
    while (queue.length) {
      const it = queue.shift();
      if (it.w <= HALF) {
        beside(it);
        continue;
      }
      for (let at = 0; at < queue.length;) {
        const open = Math.abs(bottom[0] - bottom[1]);
        if (queue[at].w <= HALF && queue[at].h <= open) beside(queue.splice(at, 1)[0]);
        else at += 1;
      }
      const y = Math.max(...bottom);
      out.push({ ...it, x: 0, y, w: 6 });
      bottom.fill(y + it.h);
    }
    return out;
  }

  /** The same as PolyKit 4.4.0 did it, which made cards side by side equally tall and a card left alone wide. */
  function deriveLevelled(lgItems, bp) {
    const cols = COLS[bp];
    const ordered = [...lgItems].sort(byPosition);
    if (bp === 'lg') return compact(ordered, cols);
    if (bp === 'sm') {
      let y = 0;
      return ordered.map((it) => {
        const next = { ...it, x: 0, y, w: 1 };
        y += it.h;
        return next;
      });
    }
    const out = [];
    let y = 0;
    let open = null; // a half-width item waiting for a neighbour
    for (const it of ordered) {
      if (it.w > 6) {
        if (open) { open.w = cols; y += open.h; open = null; }
        out.push({ ...it, x: 0, y, w: cols });
        y += it.h;
      } else if (!open) {
        open = { ...it, x: 0, y, w: 3 };
        out.push(open);
      } else {
        const h = Math.max(open.h, it.h);
        open.h = h;
        out.push({ ...it, x: 3, y, w: 3, h });
        y += h;
        open = null;
      }
    }
    if (open) open.w = cols;
    return compact(out, cols);
  }

  /** Items for one breakpoint: the stored arrangement reconciled with `lg`, or derived from it. */
  function layoutForBreakpoint(layout, bp) {
    const away = (it) => isAway(layout, it.i);
    if (layout.before) return compact(withoutHidden(arrangedFor(layout, bp, deriveLevelled), away), COLS[bp]);
    if (!layout.away?.length) return arrangedFor(layout, bp, deriveBreakpoint);
    const lg = layout.breakpoints.lg.filter((it) => !away(it));
    return arrangedFor({ ...layout, breakpoints: { ...layout.breakpoints, lg } }, bp, deriveBreakpoint);
  }

  function arrangedFor(layout, bp, derive) {
    const lg = layout.breakpoints.lg;
    if (bp === 'lg') return compact(lg, COLS.lg);
    const stored = layout.breakpoints[bp];
    if (!stored || !stored.length) return derive(lg, bp);
    const ids = new Set(lg.map((it) => it.i));
    const kept = stored.filter((it) => ids.has(it.i));
    const known = new Set(kept.map((it) => it.i));
    let bottom = kept.reduce((max, it) => Math.max(max, it.y + it.h), 0);
    for (const it of lg.filter((x) => !known.has(x.i)).sort(byPosition)) {
      kept.push({ ...it, x: 0, y: bottom, w: Math.min(it.w, COLS[bp]) });
      bottom += it.h;
    }
    return compact(kept, COLS[bp]);
  }

  // Every change to a page goes through these three, and makes it the person's own (takeOver).
  function withBreakpoint(layout, bp, items) {
    const own = takeOver(layout);
    const put = bp === 'lg' ? items.concat(own.breakpoints.lg.filter((it) => isAway(own, it.i) && !items.some((x) => x.i === it.i))) : items;
    const given = own.away ? { ...own, away: own.away.filter((id) => !items.some((it) => it.i === id)) } : own;
    return { ...given, breakpoints: { ...own.breakpoints, [bp]: put } };
  }

  function addItem(layout, item) {
    const lg = layoutForBreakpoint(layout, 'lg'); // a card put away is not in the way of adding it
    if (lg.length >= MAX_ITEMS || lg.some((it) => it.i === item.i)) return layout;
    const sized = fit({ x: 0, y: bottomOf(lg), ...item }, COLS.lg);
    const placed = item.x === undefined && item.y === undefined ? atFreeSpot(lg, sized, COLS.lg) : sized;
    return withBreakpoint(layout, 'lg', [...lg, placed]);
  }

  function removeItem(layout, id) {
    const own = takeOver(layout);
    const breakpoints = {};
    for (const [bp, items] of Object.entries(own.breakpoints)) breakpoints[bp] = items.filter((it) => it.i !== id);
    return { ...own, breakpoints };
  }

  function nextInstanceId(layout, widget, random = Math.random) {
    const used = new Set(layout.breakpoints.lg.map((it) => it.i));
    const base = widget.replace(/[^a-z0-9_-]/g, '_');
    let id = base;
    while (used.has(id)) id = `${base}-${Math.floor(random() * 1e8).toString(36)}`;
    return id.slice(0, 64);
  }

  /** Strict validation of a layout received over IPC or read from disk. */
  function validateLayout(raw) {
    const fail = (message) => ({ ok: false, message });
    if (!raw || typeof raw !== 'object' || !raw.breakpoints || typeof raw.breakpoints !== 'object') {
      return fail('layout.breakpoints is required');
    }
    const breakpoints = {};
    for (const bp of Object.keys(raw.breakpoints)) {
      if (!COLS[bp]) return fail(`unknown breakpoint "${bp}"`);
      const items = raw.breakpoints[bp];
      if (!Array.isArray(items) || items.length > MAX_ITEMS) return fail(`breakpoints.${bp} must be an array of at most ${MAX_ITEMS} items`);
      const seen = new Set();
      breakpoints[bp] = [];
      for (const it of items) {
        if (!it || !ITEM_ID_RE.test(String(it.i)) || !WIDGET_RE.test(String(it.widget))) return fail(`breakpoints.${bp} has an item with an invalid i or widget`);
        if (seen.has(it.i)) return fail(`breakpoints.${bp} repeats the instance id "${it.i}"`);
        if (![it.x, it.y, it.w, it.h].every(Number.isFinite)) return fail(`item "${it.i}" needs numeric x, y, w and h`);
        seen.add(it.i);
        const clean = fit({ i: it.i, widget: it.widget, x: it.x, y: it.y, w: it.w, h: it.h }, COLS[bp]);
        if (it.config !== undefined) {
          if (!it.config || typeof it.config !== 'object' || Array.isArray(it.config) || JSON.stringify(it.config).length > MAX_CONFIG_BYTES) {
            return fail(`item "${it.i}" config must be a small object`);
          }
          clean.config = it.config;
        }
        breakpoints[bp].push(clean);
      }
    }
    if (!breakpoints.lg) return fail('layout.breakpoints.lg is required');
    const customWidgets = Array.isArray(raw.customWidgets)
      ? [...new Set(raw.customWidgets.filter((id) => typeof id === 'string' && ITEM_ID_RE.test(id)))].slice(0, 200)
      : [];
    const layout = { version: VERSION, breakpoints, customWidgets };
    if (raw.exact === true) layout.exact = true;
    if (Object.values(BASE).includes(raw.base)) layout.base = raw.base;
    if (raw.exact === true && raw.before === true) layout.before = true;
    if (raw.exact === true && Array.isArray(raw.away)) layout.away = raw.away.filter((id) => breakpoints.lg.some((it) => it.i === id));
    return { ok: true, layout };
  }

  const api = {
    VERSION, COLS, MAX_ITEMS, FIXED_WIDGETS, COURSE_WIDGETS, BASE, LEGACY_HEIGHTS, migrateToFixedRows, sameLayout,
    defaultLayout, formerDefaultLayout, settle, isUntouched, isAway, lacksCourseCards, addCourseCards, dropCourseCards, takeOver, withoutHidden, collides, compact, moveItem, resizeItem, insertItem, minForBreakpoint, enforceMinimums,
    breakpointForWidth, deriveBreakpoint,
    layoutForBreakpoint, withBreakpoint, addItem, shareItem, removeItem, nextInstanceId, validateLayout,
  };

  global.PolyKitBentoGrid = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
