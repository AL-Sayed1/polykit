'use strict';

// Text recognition for scanned pages: a few threads that each hold the engine (worker.js).
const os = require('os');
const path = require('path');
const { Worker } = require('worker_threads');

// Threads read files as plain Node does, so the packaged app uses the copy outside its archive.
const WORKER = path.join(__dirname.replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked'), 'worker.js');
// What ships in vendor/. Each one is a separate model, so only the chosen ones are loaded.
const LANGUAGES = Object.freeze({ eng: 'English', ara: 'Arabic', fra: 'French', deu: 'German', spa: 'Spanish' });
const MAX_LANGUAGES = 3;
const MAX_THREADS = 3;

/** Leaves most of the computer to the person: a quarter of its cores, at least one thread. */
const threadCount = (cores = os.cpus().length) => Math.max(1, Math.min(MAX_THREADS, Math.floor(cores / 4)));

function checkLanguages(list) {
  const chosen = [...new Set(Array.isArray(list) ? list : [])];
  if (!chosen.length || chosen.length > MAX_LANGUAGES || chosen.some((l) => !Object.hasOwn(LANGUAGES, l))) {
    throw new Error(`Choose 1 to ${MAX_LANGUAGES} of: ${Object.keys(LANGUAGES).join(', ')}.`);
  }
  return chosen;
}

function createRecognizer({ languages, threads = threadCount() }) {
  const chosen = checkLanguages(languages);
  const waiting = new Map();
  let nextId = 1;
  let closed = false;

  const pool = Array.from({ length: threads }, () => {
    const worker = new Worker(WORKER, { workerData: { languages: chosen } });
    const entry = { worker, load: 0 };
    const settle = (id, fn) => {
      const job = waiting.get(id);
      if (!job) return;
      waiting.delete(id);
      entry.load -= 1;
      if (!entry.load) worker.unref();
      fn(job);
    };
    worker.on('message', ({ id, lines, error }) => settle(id, (job) => (error ? job.reject(new Error(error)) : job.resolve(lines))));
    worker.on('error', (err) => { for (const [id, job] of [...waiting]) if (job.entry === entry) settle(id, (j) => j.reject(err)); });
    // An idle thread does not keep the program running.
    worker.unref();
    return entry;
  });

  /** The lines of text in a PNG or JPEG picture (layout.js). */
  function recognize(image, { dpi = 300 } = {}) {
    if (closed) return Promise.reject(new Error('Text recognition was stopped.'));
    const entry = pool.reduce((a, b) => (b.load < a.load ? b : a));
    entry.load += 1;
    entry.worker.ref();
    return new Promise((resolve, reject) => {
      const id = nextId++;
      waiting.set(id, { resolve, reject, entry });
      entry.worker.postMessage({ id, image, dpi });
    });
  }

  async function close() {
    if (closed) return;
    closed = true;
    for (const { reject } of waiting.values()) reject(new Error('Text recognition was stopped.'));
    waiting.clear();
    await Promise.all(pool.map(({ worker }) => worker.terminate()));
  }

  return { recognize, close, threads };
}

module.exports = { LANGUAGES, createRecognizer, checkLanguages, threadCount };
