// PolyKit renderer feature: a picture in a note. Selected, it offers width presets and a drag handle;
// the width is a share of the text column and is stored as `![alt|50%](assets/<id>)`.
(function attachPolyKitFeatureNotebookImage(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../core/features.js');

  const ASSET_RE = /^assets\/([\w.-]+)$/;
  const CROPPABLE_RE = /\.(?:png|jpe?g|webp)$/i; // not GIF, which could be moving
  const PRESETS = [35, 50, 75, 100];
  const MIN = 10;

  /** The width, in whole percent, after dragging the end edge `dx` pixels. */
  const dragged = (startPx, dx, columnPx) => Math.round(Math.min(100, Math.max(MIN, ((startPx + dx) / (columnPx || 1)) * 100)));

  const factory = pkRegistry.define('notebookImage', function createNotebookImageFeature(appCtx) {
    const { polykit } = appCtx;

    function view(initial, editorView, getPos) {
      let node = initial;
      const dom = document.createElement('span');
      dom.className = 'pk-img';
      const img = document.createElement('img');
      const bar = document.createElement('span');
      bar.className = 'pk-img-sizes';
      bar.setAttribute('role', 'group');
      bar.setAttribute('aria-label', 'Picture');
      for (const size of PRESETS) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.width = String(size);
        button.textContent = `${size}%`;
        bar.appendChild(button);
      }
      const crop = document.createElement('button');
      crop.type = 'button';
      crop.className = 'pk-img-crop';
      crop.title = 'Crop this picture';
      crop.innerHTML = `${pkRoot.PolyKitIcons.svg('crop', 14)} Crop`;
      bar.appendChild(crop);
      const handle = document.createElement('span');
      handle.className = 'pk-img-handle';
      handle.title = 'Drag to resize';
      handle.setAttribute('aria-hidden', 'true');
      dom.append(img, bar, handle);

      function show() {
        const { src, alt, title, width } = node.attrs;
        dom.style.width = width ? `${width}%` : '';
        dom.classList.toggle('is-sized', Boolean(width));
        crop.hidden = !ASSET_RE.test(src) || !CROPPABLE_RE.test(src);
        bar.querySelectorAll('[data-width]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.width) === width)));
        img.alt = alt || '';
        img.title = title || '';
        if (img.dataset.src === src) return;
        img.dataset.src = src;
        img.removeAttribute('src');
        const asset = ASSET_RE.exec(src);
        if (asset) {
          polykit.notebook.assetUrl({ attachmentId: asset[1] }).then((res) => {
            if (res?.success && img.dataset.src === src) img.src = res.url;
          });
        } else if (pkRoot.PolyKitEditorKit.isLocalImageSrc(src)) img.src = src;
      }

      const resize = (width) => change({ width });

      function change(attrs) {
        const pos = getPos();
        if (typeof pos !== 'number') return;
        const { NodeSelection } = pkRoot.PolyKitEditorKit;
        const tr = editorView.state.tr.setNodeMarkup(pos, null, { ...node.attrs, ...attrs });
        if (NodeSelection) tr.setSelection(NodeSelection.create(tr.doc, pos));
        editorView.dispatch(tr);
      }

      bar.addEventListener('mousedown', (e) => e.preventDefault());
      bar.addEventListener('click', (e) => {
        const size = Number(e.target.closest('[data-width]')?.dataset.width);
        if (size) resize(size);
        if (!e.target.closest('.pk-img-crop')) return;
        appCtx.features.notebookCrop.start({
          host: dom,
          img,
          attachmentId: ASSET_RE.exec(node.attrs.src)[1],
          name: node.attrs.alt || 'picture',
          // What is left keeps the size it had on the page.
          onDone: (ref, share) => change({ src: ref, width: node.attrs.width && Math.min(100, Math.max(MIN, Math.round(node.attrs.width * share))) }),
        });
      });
      handle.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        // A cited picture sits in a link, which has no width of its own.
        const column = dom.closest('p, li, td, th')?.clientWidth || dom.parentElement?.clientWidth || dom.offsetWidth;
        const startPx = dom.offsetWidth;
        const startX = e.clientX;
        const sign = pkRoot.getComputedStyle(dom).direction === 'rtl' ? -1 : 1;
        let width = null;
        const move = (m) => {
          width = dragged(startPx, (m.clientX - startX) * sign, column);
          dom.style.width = `${width}%`;
          dom.classList.add('is-sized');
        };
        const up = () => {
          document.removeEventListener('pointermove', move);
          document.removeEventListener('pointerup', up);
          document.removeEventListener('pointercancel', up);
          if (width) resize(width);
        };
        document.addEventListener('pointermove', move);
        document.addEventListener('pointerup', up);
        document.addEventListener('pointercancel', up);
      });

      show();
      return {
        dom,
        update(next) {
          if (next.type !== node.type) return false;
          node = next;
          show();
          return true;
        },
        selectNode: () => dom.classList.add('ProseMirror-selectednode'),
        deselectNode: () => dom.classList.remove('ProseMirror-selectednode'),
        // The controls are not editing events; the picture itself still selects and drags.
        stopEvent: (e) => bar.contains(e.target) || handle.contains(e.target) || Boolean(e.target.closest?.('.pk-crop')),
        ignoreMutation: () => true,
      };
    }

    return { view };
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookImage', factory, dragged, PRESETS };
  }
})(typeof window !== 'undefined' ? window : globalThis);
