'use strict';

/** Course syncs running in this process, and who wants to hear how far they are. */
class SyncJobs {
  constructor() {
    this._running = new Map();
    this._listeners = new Set();
  }

  /** { [courseId]: { courseId, percent, done, total } } for the courses being synced now. */
  list() {
    return Object.fromEntries([...this._running].map(([key, entry]) => [key, { ...entry.job }]));
  }

  /** Runs listener(job) as a sync moves on; the last call has finished: true. Returns a function that stops it. */
  listen(listener) {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  /** Runs work(report) for a course. Asking again while it runs gives the same run, not a second one. */
  run(courseId, work) {
    const key = String(courseId ?? '').trim();
    const running = this._running.get(key);
    if (running) return running.promise;
    const entry = { job: { courseId: key, percent: 0, done: 0, total: 0 } };
    const emit = (extra) => this._listeners.forEach((listener) => listener({ ...entry.job, ...extra }));
    this._running.set(key, entry);
    emit();
    entry.promise = work((patch) => {
      Object.assign(entry.job, patch);
      emit();
    }).finally(() => {
      this._running.delete(key);
      emit({ finished: true });
    });
    return entry.promise;
  }
}

/** Progress through a course's files: by size when every file says how big it is, by file count otherwise. */
function fileProgress(files, report) {
  const bySize = files.every((file) => file.filesize > 0);
  const weights = files.map((file) => (bySize ? file.filesize : 1));
  const total = weights.reduce((sum, weight) => sum + weight, 0) || 1;
  const at = (position, part = 0) => {
    const reached = weights.slice(0, position).reduce((sum, weight) => sum + weight, 0) + part * (weights[position] || 0);
    report({ done: position, total: files.length, percent: Math.min(100, Math.floor((reached / total) * 100)) });
  };
  return {
    at,
    /** The download's own progress callback for the file at this position. */
    bytes(position) {
      let shown = 0;
      return ({ downloadedBytes, totalBytes }) => {
        const part = totalBytes > 0 ? Math.min(1, downloadedBytes / totalBytes) : 0;
        if (part - shown < 0.05) return; // a few steps per file is enough for a button
        shown = part;
        at(position, part);
      };
    },
  };
}

module.exports = { SyncJobs, fileProgress };
