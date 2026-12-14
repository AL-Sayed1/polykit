// PolyKit renderer feature: another note drawn inside the one on screen — an embedded page or a
// journal section. It is the block editor itself, read-only until asked, so Markdown never becomes
// HTML any other way.
(function attachPolyKitFeatureNotebookPreview(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const ANCHOR_RE = /[ \t]\^b-[0-9a-z]{6,12}[ \t]*$/;

  const factory = pkRegistry.define('notebookPreview', function createNotebookPreviewFeature(appCtx) {
    const features = () => appCtx.features;

    /** Card anchors stay in the text (an edit must keep them) and out of sight. */
    function anchors() {
      const Kit = pkRoot.PolyKitEditorKit;
      return Kit.Extension.create({
        name: 'pkHiddenAnchors',
        addProseMirrorPlugins() {
          return [new Kit.Plugin({
            props: {
              decorations(state) {
                const out = [];
                for (const line of pkRoot.PolyKitNotebookLines.documentLines(state.doc)) {
                  const hit = ANCHOR_RE.exec(line.text);
                  if (hit) out.push(Kit.Decoration.inline(line.from + hit.index, line.to, { class: 'pk-anchor' }));
                }
                return Kit.DecorationSet.create(state.doc, out);
              },
            },
          })];
        },
      });
    }

    /** The editor adapter showing `markdown` in `host`, read-only. */
    async function mount(host, markdown, { extensions = [], onChange, onBlur, label = 'Note preview' } = {}) {
      await features().notebookPage.ready();
      const view = features().notebookEditor.create(host, {
        extensions: [features().notebookMath.extension(), anchors(), ...extensions],
        onChange,
        onBlur,
        label,
        hint: false,
      });
      view.load(markdown);
      view.editor.setEditable(false, false);
      return view;
    }

    return { mount };
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookPreview', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);
