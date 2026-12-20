(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PolyKitNotebookTree = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // The PolyNotebooks sidebar as plain data: what is shown, in which order, where a dragged row may land
  // and what the arrow keys do. No DOM.

  /** How many notebooks can sit one inside another; the store enforces it. */
  const MAX_DEPTH = 8;
  const byOrder = (a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0);
  const COURSE_RE = /(?:^|[^A-Za-z0-9])([A-Za-z]{2,4}[ -]?\d{3,4})(?![A-Za-z0-9])/;

  /** A course code such as IT6011 mentioned in a notebook's name, or null. */
  const courseCodeOf = (title) => COURSE_RE.exec(String(title || ''))?.[1].replace(/[ -]/, '').toUpperCase() || null;

  function build(nodes) {
    const byId = new Map();
    const children = new Map();
    for (const node of nodes || []) if (!node.deletedAt) byId.set(node.id, node);
    for (const node of byId.values()) {
      const parent = node.parentId && byId.has(node.parentId) ? node.parentId : null;
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent).push(node);
    }
    for (const list of children.values()) list.sort(byOrder);
    // Restorable roots only: what was trashed along with a notebook comes back with it.
    const trash = (nodes || []).filter((n) => n.deletedAt && n.trashRoot === n.id);
    return { byId, children, trash, childrenOf: (id) => children.get(id) || [] };
  }

  /** Visible rows: notebooks (with their open contents) first, then unfiled pages. */
  function rows(model, expanded) {
    const out = [];
    const walk = (node, depth, section) => {
      const kids = node.kind === 'notebook' ? model.childrenOf(node.id) : [];
      const open = node.kind === 'notebook' && expanded.has(node.id);
      out.push({ id: node.id, node, depth, section, hasChildren: kids.length > 0, expanded: open });
      if (open) for (const kid of kids) walk(kid, depth + 1, section);
    };
    const top = model.childrenOf(null);
    for (const node of top.filter((n) => n.kind === 'notebook')) walk(node, 0, 'notebooks');
    for (const node of top.filter((n) => n.kind === 'page')) walk(node, 0, 'unfiled');
    return out;
  }

  const fold = (text) => String(text || '').normalize('NFKC').toLowerCase().trim();

  /**
   * Which notes the search box's text picks out, or null when it is empty. Titles and course codes always count;
   * text starting with `#` also picks the notes in `tagged`, the ids carrying that tag.
   */
  function matcher(query, tagged = new Set()) {
    const text = fold(query);
    if (!text) return null;
    const byTag = text.startsWith('#');
    return (node) => fold(`${node.title || ''} ${node.courseCode || ''}`).includes(text) || (byTag && tagged.has(node.id));
  }

  /**
   * A search's rows: every match under the notebooks above it, however deep, whatever was open before. A row
   * that is only there to show where a match sits is `context`; all are `locked`, so none can be folded.
   */
  function searchRows(model, matches) {
    const walk = (node, depth, section) => {
      const kids = node.kind === 'notebook' ? model.childrenOf(node.id) : [];
      const below = kids.flatMap((kid) => walk(kid, depth + 1, section));
      const hit = matches(node);
      if (!hit && !below.length) return [];
      const open = below.length > 0;
      return [{ id: node.id, node, depth, section, hasChildren: open, expanded: open, locked: true, context: !hit }, ...below];
    };
    const top = model.childrenOf(null);
    return [
      ...top.filter((n) => n.kind === 'notebook').flatMap((n) => walk(n, 0, 'notebooks')),
      ...top.filter((n) => n.kind === 'page').flatMap((n) => walk(n, 0, 'unfiled')),
    ];
  }

  /** `before`, `inside` or `after`, from how far down the target row the pointer is (0..1). */
  function dropPosition(ratio, targetKind) {
    if (targetKind !== 'notebook') return ratio < 0.5 ? 'before' : 'after';
    return ratio < 0.25 ? 'before' : ratio > 0.75 ? 'after' : 'inside';
  }

  function isInside(model, id, ancestorId) {
    for (let node = model.byId.get(id); node; node = model.byId.get(node.parentId)) {
      if (node.id === ancestorId) return true;
    }
    return false;
  }

  /** moveNode arguments for a drop, or null when it is not allowed or would change nothing. */
  function dropMove(model, dragId, targetId, position) {
    const drag = model.byId.get(dragId);
    const target = targetId === null ? null : model.byId.get(targetId);
    if (!drag || (targetId !== null && !target) || dragId === targetId) return null;
    if (target && drag.kind === 'notebook' && isInside(model, target.id, dragId)) return null;
    if (!target || position === 'inside') {
      if (target && target.kind !== 'notebook') return null;
      const parentId = target ? target.id : null;
      return drag.parentId === parentId ? null : { id: dragId, parentId };
    }
    const parentId = target.parentId || null;
    const siblings = model.childrenOf(parentId);
    const from = siblings.findIndex((n) => n.id === dragId);
    const to = siblings.findIndex((n) => n.id === targetId) + (position === 'after' ? 1 : 0);
    if (from >= 0 && (to === from || to === from + 1)) return null;
    return { id: dragId, parentId, [position === 'before' ? 'beforeId' : 'afterId']: targetId };
  }

  /** What an arrow key does from `currentId`: { focus } and/or { expand | collapse }. */
  function keyMove(list, currentId, key) {
    const at = list.findIndex((r) => r.id === currentId);
    if (at < 0) return list.length ? { focus: list[0].id } : null;
    const row = list[at];
    if (key === 'ArrowDown') return list[at + 1] ? { focus: list[at + 1].id } : null;
    if (key === 'ArrowUp') return list[at - 1] ? { focus: list[at - 1].id } : null;
    if (key === 'Home') return { focus: list[0].id };
    if (key === 'End') return { focus: list[list.length - 1].id };
    if (key === 'ArrowRight' && row.node.kind === 'notebook') {
      if (!row.expanded) return { expand: row.id };
      return row.hasChildren ? { focus: list[at + 1].id } : null;
    }
    if (key === 'ArrowLeft') {
      if (row.expanded && !row.locked) return { collapse: row.id };
      return row.node.parentId ? { focus: row.node.parentId } : null;
    }
    return null;
  }

  /** The ids in sidebar order, without any that sit inside another of them. */
  function topmost(model, ids) {
    const wanted = new Set(ids);
    const out = [];
    const walk = (parentId) => {
      for (const node of model.childrenOf(parentId)) {
        if (wanted.has(node.id)) out.push(node.id);
        else walk(node.id);
      }
    };
    walk(null);
    return out;
  }

  /** Every id from one visible row to another, whichever comes first. */
  function range(ids, from, to) {
    const a = ids.indexOf(from);
    const b = ids.indexOf(to);
    if (a < 0 || b < 0) return b < 0 ? [] : [to];
    return ids.slice(Math.min(a, b), Math.max(a, b) + 1);
  }

  /** The moveNode calls that drop several rows together, keeping their order, or null. */
  function dropMoves(model, dragIds, targetId, position) {
    if (dragIds.length === 1) {
      const move = dropMove(model, dragIds[0], targetId, position);
      return move && [move];
    }
    const target = targetId === null ? null : model.byId.get(targetId);
    if (targetId !== null && (!target || dragIds.some((id) => isInside(model, targetId, id)))) return null;
    if (!target || position === 'inside') {
      if (target && target.kind !== 'notebook') return null;
      return dragIds.map((id) => ({ id, parentId: target ? target.id : null }));
    }
    const parentId = target.parentId || null;
    return dragIds.map((id, i) => {
      if (i) return { id, parentId, afterId: dragIds[i - 1] };
      return { id, parentId, [position === 'before' ? 'beforeId' : 'afterId']: targetId };
    });
  }

  return { MAX_DEPTH, build, rows, matcher, searchRows, dropPosition, dropMove, dropMoves, topmost, range, keyMove, courseCodeOf };
});
