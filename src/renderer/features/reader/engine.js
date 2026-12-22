// PolyKit renderer feature: loads the bundled pdf.js on first use and opens documents in its worker. Everything comes
// from vendor/pdfjs: no eval, no WebAssembly and no network.
(function attachPolyKitFeatureReaderEngine(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const factory = pkRegistry.define('readerEngine', function createReaderEngineFeature() {
    let loading = null;

    function load() {
      loading ||= (async () => {
        const base = new URL('./vendor/pdfjs/', document.baseURI).href;
        const pdfjs = await import(`${base}pdf.min.mjs`);
        const port = new Worker(`${base}pdf.worker.min.mjs`, { type: 'module' });
        return { pdfjs, base, worker: new pdfjs.PDFWorker({ port }) };
      })().catch((err) => {
        loading = null;
        throw err;
      });
      return loading;
    }

    /** Opens a PDF. Resolves with { pdf, pdfjs, close }. */
    async function open(data) {
      const { pdfjs, base, worker } = await load();
      const task = pdfjs.getDocument({
        data,
        worker,
        isEvalSupported: false,
        useWasm: false,
        enableXfa: false,
        wasmUrl: `${base}wasm/`,
        cMapUrl: `${base}cmaps/`,
        standardFontDataUrl: `${base}standard_fonts/`,
      });
      try {
        return { pdf: await task.promise, pdfjs, close: () => task.destroy() };
      } catch (err) {
        task.destroy();
        if (err?.name === 'PasswordException') throw new Error('This PDF is locked with a password. Open it in your default app instead.');
        throw new Error('This PDF is damaged and could not be read.');
      }
    }

    return { open };
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'readerEngine', factory };
})(typeof window !== 'undefined' ? window : globalThis);
