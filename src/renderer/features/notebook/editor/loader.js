// PolyKit renderer feature: loads the vendored editor and KaTeX on first use.
// The only place the renderer adds a <script>: a fixed list of bundled files, nothing computed.
(function attachPolyKitFeatureNotebookVendor(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../core/features.js');

  const BUNDLES = Object.freeze({
    editor: Object.freeze({ script: './vendor/editor/polykit-editor.js', style: './vendor/editor/editor.css', global: 'PolyKitEditorKit' }),
    katex: Object.freeze({ script: './vendor/katex/katex.min.js', style: './vendor/katex/katex.min.css', global: 'katex' }),
  });

  const factory = pkRegistry.define('notebookVendor', function createNotebookVendorFeature() {
    const loading = new Map();

    function inject(tag, attrs) {
      return new Promise((resolve, reject) => {
        const el = document.createElement(tag);
        el.onload = () => resolve();
        el.onerror = () => {
          el.remove();
          reject(new Error('A bundled file could not be loaded'));
        };
        Object.assign(el, attrs);
        document.head.append(el);
      });
    }

    /** Resolves to the bundle's global; a failure can be retried. */
    function load(name) {
      const bundle = BUNDLES[name];
      if (!bundle) return Promise.reject(new Error(`Unknown bundle: ${name}`));
      if (!loading.has(name)) {
        // Before the app stylesheets, so PolyNotebooks styles override the library's.
        const style = inject('link', { rel: 'stylesheet', href: bundle.style });
        const script = pkRoot[bundle.global] ? Promise.resolve() : inject('script', { src: bundle.script });
        loading.set(name, Promise.all([style, script]).then(() => pkRoot[bundle.global]).catch((err) => {
          loading.delete(name);
          throw err;
        }));
      }
      return loading.get(name);
    }

    return { load, loaded: (name) => Boolean(pkRoot[BUNDLES[name]?.global]) };
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookVendor', factory, BUNDLES };
  }
})(typeof window !== 'undefined' ? window : globalThis);
