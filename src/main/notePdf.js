'use strict';

// Turns one note or study deck into a PDF in a hidden window with no preload, no Node and no network: only files
// shipped with the app may load. Electron objects are injected.
const path = require('path');
const { pathToFileURL } = require('url');

const APP_DIR = path.join(__dirname, '..', '..');
const PAGE = path.join(APP_DIR, 'src', 'renderer', 'print', 'note.html');
const DECK_PAGE = path.join(APP_DIR, 'src', 'renderer', 'print', 'deck.html');
const ALLOWED = [path.join(APP_DIR, 'src', 'renderer'), path.join(APP_DIR, 'src', 'shared'), path.join(APP_DIR, 'assets', 'fonts')]
  .map((dir) => `${pathToFileURL(dir).href}/`);

const isBundledUrl = (url) => url.startsWith('data:') || ALLOWED.some((base) => url.startsWith(base));

function createPrintPdf({ BrowserWindow, page, extra = {} }) {
  return async function renderPdf(payload) {
    const win = new BrowserWindow({
      show: false,
      width: 820,
      height: 1100,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, partition: 'pk-print' },
    });
    try {
      const { webContents } = win;
      webContents.session.webRequest.onBeforeRequest((details, done) => done({ cancel: !isBundledUrl(details.url) }));
      webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      await win.loadFile(page);
      webContents.on('will-navigate', (event) => event.preventDefault());
      // The content travels as one JSON literal; nothing from it is ever read as code.
      await webContents.executeJavaScript(`window.PolyKitPrint.render(${JSON.stringify(payload)})`);
      return await webContents.printToPDF({
        printBackground: true,
        pageSize: 'A4',
        margins: { top: 0.7, bottom: 0.7, left: 0.65, right: 0.65 },
        ...extra,
      });
    } finally {
      win.destroy();
    }
  };
}

/** Takes { title, markdown, images: { id: dataUrl }, cards: { blockId: { prompt, answer, options } } }. */
const createNotePdf = ({ BrowserWindow }) => createPrintPdf({ BrowserWindow, page: PAGE });

/** Takes { deck (from studyDeckStore.exportDeck), media: { ref: dataUrl } }. Pages are numbered. */
const createDeckPdf = ({ BrowserWindow }) =>
  createPrintPdf({
    BrowserWindow,
    page: DECK_PAGE,
    extra: {
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate:
        '<div style="width:100%;text-align:center;font-size:8px;color:#5b6472"><span class="pageNumber"></span> / <span class="totalPages"></span></div>',
    },
  });

module.exports = { createPrintPdf, createNotePdf, createDeckPdf, isBundledUrl, PAGE, DECK_PAGE };
