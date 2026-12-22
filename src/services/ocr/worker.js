'use strict';

// Reads the text in one picture at a time, in a thread of its own. Tesseract runs as bundled WebAssembly and its
// language models are read from vendor/: nothing is downloaded and no picture leaves this computer.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { parentPort, workerData } = require('worker_threads');
const { linesFromTsv } = require('./layout');

const VENDOR = path.join(__dirname, 'vendor');
const LSTM_ONLY = 1;
const PAGE_LAYOUT_AUTO = 3;
let engine = null;

async function start() {
  const Core = require('./vendor/tesseract-core-simd-lstm.wasm.js');
  const module_ = await Core({ print() {}, printErr() {} });
  for (const lang of workerData.languages) {
    module_.FS.writeFile(`${lang}.traineddata`, zlib.gunzipSync(fs.readFileSync(path.join(VENDOR, `${lang}.traineddata.gz`))));
  }
  const api = new module_.TessBaseAPI();
  if (api.Init(null, workerData.languages.join('+'), LSTM_ONLY)) throw new Error('Text recognition could not start.');
  api.SetPageSegMode(PAGE_LAYOUT_AUTO);
  return { module_, api };
}

async function recognize({ image, dpi }) {
  engine ||= start();
  const { module_, api } = await engine;
  module_.FS.writeFile('/input', image);
  try {
    if (api.SetImageFile(1, 0)) throw new Error('This page could not be read as a picture.');
    api.SetVariable('user_defined_dpi', String(Math.round(dpi)));
    api.Recognize(null);
    return linesFromTsv(api.GetTSVText(0));
  } finally {
    api.Clear();
    module_.FS.unlink('/input');
  }
}

parentPort.on('message', async ({ id, ...job }) => {
  try {
    parentPort.postMessage({ id, lines: await recognize(job) });
  } catch (err) {
    parentPort.postMessage({ id, error: err?.message || String(err) });
  }
});
