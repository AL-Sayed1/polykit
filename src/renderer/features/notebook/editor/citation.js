// PolyKit renderer feature: citations of documents in a note. They are ordinary Markdown links
// (polykit://open/source/…); a click opens the document at the cited place (hover.js shows what is there).
(function attachPolyKitFeatureNotebookCitation(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../../core/features.js');
  const LINK = 'a[href^="polykit://open/source/"]';

  const factory = pkRegistry.define('notebookCitation', function createNotebookCitationFeature(appCtx) {
    const linkOf = (target) => (target?.nodeType === 1 ? target : target?.parentElement)?.closest?.(LINK) || null;

    function extension() {
      const Kit = pkRoot.PolyKitEditorKit;
      return Kit.Extension.create({
        name: 'pkCitation',
        addProseMirrorPlugins() {
          return [new Kit.Plugin({
            props: {
              handleDOMEvents: {
                // The picture of a figure is still selected with a click, to resize it; its page number opens the document.
                mousedown(_view, event) {
                  if (event.button !== 0 || event.altKey || !linkOf(event.target) || event.target.closest('img, .pk-img')) return false;
                  event.preventDefault();
                  return true;
                },
                click(_view, event) {
                  const link = linkOf(event.target);
                  if (event.button !== 0 || event.altKey || !link || event.target.closest('img, .pk-img')) return false;
                  event.preventDefault();
                  return appCtx.features.reader.openLink(link.getAttribute('href'));
                },
                dblclick(_view, event) {
                  const link = linkOf(event.target);
                  if (!link || !event.target.closest('img, .pk-img')) return false;
                  event.preventDefault();
                  return appCtx.features.reader.openLink(link.getAttribute('href'));
                },
              },
            },
          })];
        },
      });
    }

    return { extension };
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'notebookCitation', factory };
})(typeof window !== 'undefined' ? window : globalThis);
