// Pointer dragging over the Today bento. Nothing on the page reflows while dragging: a highlight shows
// where the card will land, and the layout changes only when the pointer is released.
(function attachPolyKitBentoDrag(global) {
  'use strict';

  const FALLBACK_ROW = 56;
  const START_PX = 4; // a smaller movement is a click, not a drag
  const SCROLL_EDGE = 70;
  const SCROLL_STEP = 14;

  /** `gridEl` and `cols()` describe the grid; `bottomInset()` is the height covered by the dock. */
  function createDragLayer({ gridEl, cols, bottomInset = () => 0 }) {
    let landing = null;
    let active = null;

    // Grid position under the pointer, from the browser's resolved row tracks.
    function pointToCell(x, y) {
      const rect = gridEl.getBoundingClientRect();
      const style = global.getComputedStyle(gridEl);
      const gap = parseFloat(style.rowGap) || 0;
      const count = cols();
      const colWidth = (rect.width - gap * (count - 1)) / count;
      const col = Math.max(0, Math.min(count - 1, Math.floor((x - rect.left + gap / 2) / (colWidth + gap))));
      const tracks = style.gridTemplateRows.split(' ').map(parseFloat).filter(Number.isFinite);
      let top = rect.top;
      let row = 0;
      for (; row < tracks.length; row += 1) {
        if (y < top + tracks[row] + gap) return { col, row };
        top += tracks[row] + gap;
      }
      return { col, row: row + Math.max(0, Math.floor((y - top) / (FALLBACK_ROW + gap))) };
    }

    function isOverGrid(x, y) {
      const rect = gridEl.getBoundingClientRect();
      return x >= rect.left - 8 && x <= rect.right + 8 && y >= rect.top - 24;
    }

    function showLanding(pos) {
      if (!pos) {
        landing?.remove();
        landing = null;
        return;
      }
      if (!landing) {
        landing = gridEl.ownerDocument.createElement('div');
        landing.className = 'pk-bento-landing';
        landing.setAttribute('aria-hidden', 'true');
        gridEl.appendChild(landing);
      }
      landing.style.gridColumn = `${pos.x + 1} / span ${pos.w}`;
      landing.style.gridRow = `${pos.y + 1} / span ${pos.h}`;
    }

    const scroller = () => gridEl.closest('#workspace-scroll') || gridEl.ownerDocument.scrollingElement;

    /**
     * Follows one pointer from `down` until release. `move(x, y, scrolled)` runs while dragging,
     * `drop(x, y)` on release after a real drag, `cancel()` on Escape or a lost pointer.
     */
    function track(handle, down, { start, move, drop, cancel }) {
      active?.cancel();
      const doc = handle.ownerDocument;
      const pointerId = down.pointerId;
      const box = scroller();
      const startTop = box.scrollTop;
      let x = down.clientX;
      let y = down.clientY;
      let dragging = false;
      let frame = 0;
      const report = () => move(x, y, box.scrollTop - startTop);

      // Scroll while the pointer rests near the top or bottom of the page.
      function autoScroll() {
        const rect = box.getBoundingClientRect();
        const bottom = rect.bottom - bottomInset();
        const step = y < rect.top + SCROLL_EDGE ? -SCROLL_STEP : y > bottom - SCROLL_EDGE && y < bottom ? SCROLL_STEP : 0;
        if (step) {
          const before = box.scrollTop;
          box.scrollTop += step;
          if (box.scrollTop !== before) report();
        }
        frame = global.requestAnimationFrame(autoScroll);
      }

      function end() {
        handle.removeEventListener('pointermove', onMove);
        handle.removeEventListener('pointerup', onUp);
        handle.removeEventListener('pointercancel', onCancel);
        doc.removeEventListener('keydown', onKey, true);
        global.cancelAnimationFrame(frame);
        showLanding(null);
        active = null;
      }
      function onMove(e) {
        if (e.pointerId !== pointerId) return;
        x = e.clientX;
        y = e.clientY;
        if (!dragging) {
          if (Math.hypot(x - down.clientX, y - down.clientY) < START_PX) return;
          dragging = true;
          start?.();
          frame = global.requestAnimationFrame(autoScroll);
        }
        report();
      }
      function onUp(e) {
        if (e.pointerId !== pointerId) return;
        end();
        if (dragging) drop(e.clientX, e.clientY);
        else cancel();
      }
      function onCancel() {
        end();
        cancel();
      }
      function onKey(e) {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }

      try {
        handle.setPointerCapture?.(pointerId);
      } catch {
        // The pointer is already gone; the events on the handle still end the drag.
      }
      handle.addEventListener('pointermove', onMove);
      handle.addEventListener('pointerup', onUp);
      handle.addEventListener('pointercancel', onCancel);
      doc.addEventListener('keydown', onKey, true);
      active = { cancel: onCancel };
    }

    return { pointToCell, isOverGrid, showLanding, track, cancel: () => active?.cancel() };
  }

  const api = { createDragLayer };
  global.PolyKitBentoDrag = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
