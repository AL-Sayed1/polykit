// PolyKit renderer feature: cropping a picture in a note. The cropped picture is a new file, so undo brings the
// whole one back and other notes that use it do not change. PolyKit remembers which picture it was cut from, so
// cropping it again starts from the whole one with the frame where it was.
(function attachPolyKitFeatureNotebookCrop(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../core/features.js');
  const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  const MIN_PX = 16;
  const NUDGE = 0.01;
  const JPEG_QUALITY = 0.92;
  const WHOLE = Object.freeze({ x: 0, y: 0, w: 1, h: 1 });

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  /** `rect` (shares of the picture) after dragging `handle`, or the whole frame for 'move', by dx and dy. */
  function reshape(rect, handle, dx, dy, min = { w: 0.02, h: 0.02 }) {
    if (handle === 'move') return { ...rect, x: clamp(rect.x + dx, 0, 1 - rect.w), y: clamp(rect.y + dy, 0, 1 - rect.h) };
    let { x, y } = rect;
    let right = rect.x + rect.w;
    let bottom = rect.y + rect.h;
    if (handle.includes('w')) x = clamp(x + dx, 0, right - min.w);
    if (handle.includes('e')) right = clamp(right + dx, x + min.w, 1);
    if (handle.includes('n')) y = clamp(y + dy, 0, bottom - min.h);
    if (handle.includes('s')) bottom = clamp(bottom + dy, y + min.h, 1);
    return { x, y, w: right - x, h: bottom - y };
  }

  const sameRect = (a, b) => ['x', 'y', 'w', 'h'].every((side) => Math.abs(a[side] - b[side]) < 0.002);

  const factory = pkRegistry.define('notebookCrop', function createNotebookCropFeature(appCtx) {
    const { polykit, toast } = appCtx;
    let active = null;

    /** The part of a stored picture, stored as a picture of its own. Resolves with its `assets/…` name. */
    async function cut(attachmentId, rect, name) {
      const res = await polykit.notebook.readAsset({ attachmentId });
      if (!res.success) throw new Error(res.message);
      const bitmap = await createImageBitmap(new Blob([res.bytes], { type: res.mime }));
      const width = Math.max(1, Math.round(rect.w * bitmap.width));
      const height = Math.max(1, Math.round(rect.h * bitmap.height));
      const canvas = document.createElement('canvas');
      Object.assign(canvas, { width, height });
      canvas.getContext('2d').drawImage(bitmap, Math.round(rect.x * bitmap.width), Math.round(rect.y * bitmap.height), width, height, 0, 0, width, height);
      bitmap.close();
      const mime = res.mime === 'image/jpeg' ? 'image/jpeg' : 'image/png';
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, mime, JPEG_QUALITY));
      const saved = await polykit.notebook.attachData({ name, mime, bytes: new Uint8Array(await blob.arrayBuffer()), crop: { from: attachmentId, rect } });
      if (!saved.success) throw new Error(saved.message);
      return saved.ref;
    }

    /** Shows the whole picture in the place of its cropped part, at the same scale. Returns what puts the part back. */
    async function showWhole({ host, img, source }) {
      const whole = new Image();
      whole.src = source.url;
      await whole.decode();
      const { src } = img;
      const { width } = host.style;
      if (width) host.style.width = `${Math.min(100, parseFloat(width) / source.rect.w)}%`;
      img.src = source.url;
      await img.decode();
      return () => {
        img.src = src;
        host.style.width = width;
      };
    }

    /**
     * Puts a frame over `img`, inside `host`. `onDone(ref, share)` gets the new picture and how wide it is compared
     * with the one that was there.
     */
    async function start({ host, img, attachmentId, name = 'picture', onDone }) {
      active?.();
      if (host.classList.contains('is-cropping')) return;
      host.classList.add('is-cropping');
      let source = null;
      let putBack = null;
      try {
        const res = await polykit.notebook.cropSource({ attachmentId });
        if (!res.success) throw new Error(res.message);
        source = res.source;
        if (source) putBack = await showWhole({ host, img, source });
      } catch (err) {
        host.classList.remove('is-cropping');
        toast(err.message || 'This picture could not be opened for cropping');
        return;
      }
      if (!host.isConnected) return;
      active?.();
      const before = source?.rect || WHOLE;
      let rect = { ...before };
      const layer = document.createElement('span');
      layer.className = 'pk-crop';
      layer.innerHTML = `<span class="pk-crop-shade"><span class="pk-crop-frame" tabindex="0" role="group" aria-label="Part to keep. Arrow keys move it, Shift and arrow keys resize it.">${HANDLES.map((h) => `<i data-handle="${h}"></i>`).join('')}</span></span>
        <span class="pk-crop-bar"><button type="button" data-crop="cancel">Cancel</button><button type="button" data-crop="done" class="is-primary">Crop</button></span>`;
      const frame = layer.querySelector('.pk-crop-frame');
      const draw = () => {
        for (const [side, value] of [['left', rect.x], ['top', rect.y], ['width', rect.w], ['height', rect.h]]) frame.style[side] = `${value * 100}%`;
      };
      const least = () => ({ w: Math.min(1, MIN_PX / img.offsetWidth), h: Math.min(1, MIN_PX / img.offsetHeight) });

      function stop() {
        if (active !== stop) return;
        active = null;
        document.removeEventListener('pointerdown', outside, true);
        host.classList.remove('is-cropping');
        layer.remove();
        putBack?.();
      }
      async function done() {
        const kept = rect;
        stop();
        if (sameRect(kept, before)) return;
        const from = source?.attachmentId || attachmentId;
        try {
          onDone(sameRect(kept, WHOLE) ? `assets/${from}` : await cut(from, kept, name), kept.w / before.w);
        } catch (err) {
          toast(err.message || 'This picture could not be cropped');
        }
      }
      const outside = (e) => { if (!host.contains(e.target)) stop(); };

      frame.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        frame.focus({ preventScroll: true });
        const handle = e.target.dataset.handle || 'move';
        const from = rect;
        const at = { x: e.clientX, y: e.clientY };
        const box = img.getBoundingClientRect();
        const move = (m) => {
          rect = reshape(from, handle, (m.clientX - at.x) / box.width, (m.clientY - at.y) / box.height, least());
          draw();
        };
        const end = () => {
          document.removeEventListener('pointermove', move);
          document.removeEventListener('pointerup', end);
          document.removeEventListener('pointercancel', end);
        };
        document.addEventListener('pointermove', move);
        document.addEventListener('pointerup', end);
        document.addEventListener('pointercancel', end);
      });
      layer.addEventListener('keydown', (e) => {
        const step = { ArrowLeft: [-NUDGE, 0], ArrowRight: [NUDGE, 0], ArrowUp: [0, -NUDGE], ArrowDown: [0, NUDGE] }[e.key];
        if (e.key === 'Escape') stop();
        else if (e.key === 'Enter' && e.target === frame) done();
        else if (step) {
          rect = reshape(rect, e.shiftKey ? 'se' : 'move', ...step, least());
          draw();
        } else return;
        e.preventDefault();
        e.stopPropagation();
      });
      layer.addEventListener('click', (e) => {
        const act = e.target.closest('[data-crop]')?.dataset.crop;
        if (act === 'cancel') stop();
        if (act === 'done') done();
      });
      active = stop;
      document.addEventListener('pointerdown', outside, true);
      host.append(layer);
      draw();
      frame.focus({ preventScroll: true });
    }

    return { start, cut };
  });

  if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'notebookCrop', factory, reshape };
})(typeof window !== 'undefined' ? window : globalThis);
