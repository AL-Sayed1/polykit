// Edit mode for the Today bento: pointer drag and resize, and the keyboard equivalents.
// Arrows move, Shift+arrows resize, Delete removes, Esc undoes the move in progress.
(function attachPolyKitBentoEdit(global) {
  'use strict';

  // `board` is the bento controller: items(), commit(items), remove(i), configure(i), titleOf(item),
  // minSizeOf(item), canConfigure(item), cols() and drag (bento/drag.js).
  function createEditMode(board) {
    const grid = () => global.PolyKitBentoGrid;
    let focusSnapshot = null;

    function decorate(cell, item) {
      let overlay = cell.querySelector(':scope > .pk-bento-edit');
      if (!overlay) {
        const doc = cell.ownerDocument;
        overlay = doc.createElement('div');
        overlay.className = 'pk-bento-edit';
        overlay.tabIndex = 0;
        overlay.setAttribute('role', 'group');
        const title = doc.createElement('span');
        title.className = 'pk-bento-edit-title';
        const actions = doc.createElement('span');
        actions.className = 'pk-bento-edit-actions';
        if (board.canConfigure(item)) actions.appendChild(button(doc, 'Settings', 'pk-bento-config'));
        if (board.canShare?.(item)) {
          const share = button(doc, 'Share', 'pk-bento-share');
          share.title = 'Save as a file to send to a classmate';
          actions.appendChild(share);
        }
        actions.appendChild(button(doc, 'Remove', 'pk-bento-remove'));
        const handle = doc.createElement('span');
        handle.className = 'pk-bento-resize';
        handle.title = 'Drag to resize';
        const bar = doc.createElement('div');
        bar.className = 'pk-bento-edit-bar';
        bar.append(title, actions);
        overlay.append(bar, handle);
        cell.appendChild(overlay);
        bind(overlay, cell);
      }
      const name = board.titleOf(item);
      overlay.querySelector('.pk-bento-edit-title').textContent = name;
      overlay.setAttribute('aria-label', `${name}. Arrow keys move, Shift and arrow keys resize, Delete removes.`);
    }

    function button(doc, label, cls) {
      const b = doc.createElement('button');
      b.type = 'button';
      b.className = `btn btn-xs ${cls}`;
      b.textContent = label;
      return b;
    }

    function undecorate(cell) {
      cell.querySelector(':scope > .pk-bento-edit')?.remove();
    }

    // Move or resize with the pointer. A moved card follows the pointer; everything else stays put and
    // the landing highlight shows the result until release.
    function startDrag(e, overlay, cell) {
      const id = cell.dataset.i;
      const items = board.items();
      const item = items.find((it) => it.i === id);
      if (!item) return;
      const { drag } = board;
      const resize = Boolean(e.target.closest('.pk-bento-resize'));
      const at = drag.pointToCell(e.clientX, e.clientY);
      const offset = { x: at.col - item.x, y: at.row - item.y };
      let next = items;
      let target = '';
      const reset = () => {
        cell.classList.remove('is-dragging');
        cell.style.transform = '';
      };
      drag.track(overlay, e, {
        start: () => cell.classList.add('is-dragging'),
        move(x, y, scrolled) {
          if (!resize) cell.style.transform = `translate(${x - e.clientX}px, ${y - e.clientY + scrolled}px)`;
          const to = drag.pointToCell(x, y);
          // The landing only changes when the pointer reaches another grid cell.
          const key = `${to.col},${to.row}`;
          if (key === target) return;
          target = key;
          next = resize
            ? grid().resizeItem(items, id, { w: to.col - item.x + 1, h: to.row - item.y + 1 }, board.cols(), board.minSizeOf(item))
            : grid().moveItem(items, id, { x: to.col - offset.x, y: Math.max(0, to.row - offset.y) }, board.cols());
          drag.showLanding(next.find((it) => it.i === id));
        },
        drop() {
          // The card keeps its dragged position until the commit measures it, then glides into place.
          cell.classList.remove('is-dragging');
          board.commit(next);
          cell.style.transform = '';
        },
        cancel() {
          cell.classList.remove('is-dragging');
          board.commit(items); // glides back to where it started
          reset();
        },
      });
    }

    function bind(overlay, cell) {
      const id = cell.dataset.i;
      overlay.addEventListener('click', (e) => {
        if (e.target.closest('.pk-bento-remove')) board.remove(id);
        else if (e.target.closest('.pk-bento-config')) board.configure(id);
        else if (e.target.closest('.pk-bento-share')) board.share(id);
      });
      overlay.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('button')) return;
        overlay.focus();
        e.preventDefault();
        startDrag(e, overlay, cell);
      });
      overlay.addEventListener('focus', () => { focusSnapshot = { id, items: board.items() }; });
      overlay.addEventListener('keydown', (e) => onKey(e, id, overlay));
    }

    function onKey(e, id, overlay) {
      if (e.key === 'Escape') {
        // A pointer drag in progress handles Escape itself (bento/drag.js).
        e.preventDefault();
        e.stopPropagation();
        if (focusSnapshot?.id === id) board.commit(focusSnapshot.items);
        overlay.blur();
        return;
      }
      if (e.target !== overlay) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        board.remove(id);
        return;
      }
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!step || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      e.stopPropagation();
      const items = board.items();
      const item = items.find((it) => it.i === id);
      if (!item) return;
      const cols = board.cols();
      let next;
      if (e.shiftKey) {
        next = grid().resizeItem(items, id, { w: item.w + step[0], h: item.h + step[1] }, cols, board.minSizeOf(item));
      } else if (step[1]) {
        // Vertical moves jump past the neighbour, otherwise compaction would undo a one-row step.
        const column = items.filter((it) => it.i !== id && it.x < item.x + item.w && it.x + it.w > item.x);
        const target = step[1] < 0
          ? column.filter((it) => it.y < item.y).sort((a, b) => b.y - a.y)[0]
          : column.filter((it) => it.y > item.y).sort((a, b) => a.y - b.y)[0];
        if (!target) return;
        next = grid().moveItem(items, id, { y: step[1] < 0 ? target.y : target.y + target.h - item.h + 1 }, cols);
      } else {
        next = grid().moveItem(items, id, { x: item.x + step[0] }, cols);
      }
      board.commit(next);
    }

    return { decorate, undecorate };
  }

  const api = { createEditMode };
  global.PolyKitBentoEdit = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
