// PolyKit renderer feature: makes the text of scanned pages selectable. Pages are drawn here and read on this computer
// (services/ocr); the PDF keeps its own pictures and text and only gains an invisible layer over them.
(function attachPolyKitFeatureReaderOcr(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const PREF = 'polykit_reader_ocr_languages';
  const LANGUAGES = { eng: 'English', ara: 'Arabic', fra: 'French', deu: 'German', spa: 'Spanish' };
  const LOCALES = { en: 'eng', ar: 'ara', fr: 'fra', de: 'deu', es: 'spa' };
  const MAX_LANGUAGES = 3;
  const DPI = 300;
  const MAX_PIXELS = 18e6;
  // A page with fewer characters than this has no text of its own; up to the second number, one with a picture on it is
  // still a scan (scanning apps add a line of text).
  const NO_TEXT = 20;
  const LITTLE_TEXT = 200;
  const SAMPLE = 5;

  /** Which pages to look at to tell whether a document is a scan: a few, spread over it. */
  function samplePages(count, size = SAMPLE) {
    if (count <= size) return Array.from({ length: count }, (_, i) => i + 1);
    return Array.from({ length: size }, (_, i) => 1 + Math.round((i * (count - 1)) / (size - 1)));
  }
  const needsReading = (items, hasPicture) => {
    const count = items.reduce((sum, item) => sum + item.str.replace(/\s/g, '').length, 0);
    return count < NO_TEXT || (count < LITTLE_TEXT && hasPicture());
  };

  const factory = pkRegistry.define('readerOcr', function createReaderOcrFeature(appCtx) {
    const { polykit, prefs, toast } = appCtx;
    let running = null; // { sourceId, stop, status }

    /** The page when its text has to be read from its picture, else null: { page, items }. */
    async function unread({ pdf, pdfjs }, n) {
      const page = await pdf.getPage(n);
      const { items } = await page.getTextContent();
      const { fnArray } = await page.getOperatorList();
      const { paintImageXObject, paintInlineImageXObject, paintImageMaskXObject } = pdfjs.OPS;
      const hasPicture = () => fnArray.some((fn) => fn === paintImageXObject || fn === paintInlineImageXObject || fn === paintImageMaskXObject);
      return needsReading(items, hasPicture) ? { page, items } : null;
    }

    /** Whether a document's pages seem to be pictures of text. */
    async function looksScanned(session) {
      for (const n of samplePages(session.pdf.numPages)) if (!(await unread(session, n))) return false;
      return true;
    }

    function chosen() {
      const saved = String(prefs?.get(PREF) || '').split('+').filter((l) => LANGUAGES[l]);
      return saved.length ? saved : [LOCALES[String(navigator.language).slice(0, 2)] || 'eng'];
    }

    /** Asks for the languages. Resolves with their codes, or null. */
    async function ask() {
      const before = chosen();
      const body = document.createElement('div');
      body.className = 'pk-rd-ocr-form';
      body.append(Object.assign(document.createElement('p'), { textContent: 'PolyKit reads the scanned pages on this computer and puts their text over them, so you can select, highlight and search it. The pages keep their look and quality.' }));
      const group = document.createElement('fieldset');
      group.append(Object.assign(document.createElement('legend'), { textContent: 'Language of the text' }));
      const boxes = Object.entries(LANGUAGES).map(([code, label]) => {
        const wrap = document.createElement('label');
        const box = Object.assign(document.createElement('input'), { type: 'checkbox', value: code, checked: before.includes(code) });
        wrap.append(box, Object.assign(document.createElement('span'), { textContent: label }));
        group.append(wrap);
        return box;
      });
      group.addEventListener('change', () => {
        const full = boxes.filter((b) => b.checked).length >= MAX_LANGUAGES;
        for (const b of boxes) b.disabled = full && !b.checked;
      });
      body.append(group, Object.assign(document.createElement('p'), { className: 'pk-rd-ocr-hint', textContent: `Choose only the languages it uses, ${MAX_LANGUAGES} at most: fewer is faster and more accurate.` }));
      const languages = await pkRoot.PolyKitSheet.open({
        title: 'Make text selectable',
        body,
        buttons: [
          { label: 'Cancel', value: null },
          { label: 'Start', primary: true, value: () => { const on = boxes.filter((b) => b.checked).map((b) => b.value); return on.length ? on : undefined; } },
        ],
      });
      if (languages) prefs?.set(PREF, languages.join('+'));
      return languages;
    }

    /** A page as a picture sharp enough to read, and where its points are in it. */
    async function picture({ page, items }, { Util }) {
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(DPI / 72, Math.sqrt(MAX_PIXELS / (base.width * base.height)));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      // Drawn as for a printer: drawing for the screen stops while the window is minimised.
      await page.render({ canvas, viewport, background: 'white', intent: 'print' }).promise;
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      canvas.width = 0;
      const own = items.filter((item) => item.str.trim()).map((item) => {
        const at = Util.transform(viewport.transform, item.transform);
        return [at[4], at[5] - item.height * scale, item.width * scale, item.height * scale * 1.3];
      });
      return { image: new Uint8Array(await blob.arrayBuffer()), dpi: scale * 72, toPicture: [...viewport.transform], own };
    }

    const must = (res) => {
      if (!res.success) throw new Error(res.message);
      return res;
    };

    /**
     * Reads a document in the background; the person can go on reading or open another one. `onStatus(text)` follows
     * it. Resolves with the changed document, or null when it was stopped or there was nothing to read.
     */
    async function run(source, languages, onStatus) {
      if (running) {
        toast('PolyKit is still reading the text of another document.');
        return null;
      }
      let job = null;
      let session = null;
      let stopped = false;
      const status = (text) => {
        running.status = text;
        onStatus?.(text);
      };
      running = {
        sourceId: source.id,
        status: '',
        stop() {
          stopped = true;
          if (job) polykit.reader.ocrCancel({ job });
        },
      };
      try {
        status('Getting ready to read the text…');
        const started = must(await polykit.reader.ocrStart({ sourceId: source.id, languages }));
        ({ job } = started);
        session = await appCtx.features.readerEngine.open(started.data);
        const { pdf } = session;
        const todo = [];
        for (let n = 1; n <= pdf.numPages && !stopped; n += 1) if (await unread(session, n)) todo.push(n);
        if (stopped) return null;
        if (!todo.length) {
          toast('Every page already has text you can select.');
          return null;
        }
        const total = todo.length;
        let read = 0;
        const progress = () => status(`Reading text: ${read} of ${total} page${total === 1 ? '' : 's'}`);
        progress();
        const next = async () => {
          while (todo.length && !stopped) {
            const n = todo.shift();
            const found = await unread(session, n);
            const drawn = await picture(found, session.pdfjs);
            found.page.cleanup();
            if (stopped) return;
            must(await polykit.reader.ocrPage({ job, page: n, ...drawn }));
            read += 1;
            progress();
          }
        };
        await Promise.all(Array.from({ length: started.threads }, next));
        if (stopped) return null;
        status('Adding the text to the document…');
        const done = must(await polykit.reader.ocrFinish({ job }));
        job = null;
        if (!done.words) {
          toast('No new text was found on these pages.');
          return null;
        }
        return done.source;
      } catch (err) {
        if (!stopped) toast(err.message || 'The text could not be read');
        return null;
      } finally {
        if (job) polykit.reader.ocrCancel({ job });
        session?.close();
        running = null;
        onStatus?.('');
      }
    }

    return { ask, run, looksScanned, running: () => running };
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'readerOcr', factory, samplePages, needsReading, LANGUAGES };
})(typeof window !== 'undefined' ? window : globalThis);
