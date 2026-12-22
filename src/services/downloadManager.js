const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { getUserDataDir } = require('./configStore');
const { normalizeFileUrl } = require('./offlineVault');
const { writeJsonAtomic, atomicCopyFile } = require('./storage/atomicJson');

const DEFAULT_READ_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_GLOBAL_CONCURRENCY = 2;
const DEFAULT_MIN_SPACING_MS = 450;
const THROTTLE_COOLDOWN_MS = 60 * 1000;
const MAX_STORED_JOBS = 40;

function sleep(ms) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

function sanitizeSegment(value, fallback = 'item') {
  const base = path.basename(String(value || '').trim());
  const cleaned = base.replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').replace(/^\.+/, '').trim();
  return cleaned || fallback;
}

function isTransientDownloadError(err) {
  const code = String(err?.code || err?.cause?.code || '');
  const msg = `${code} ${err?.message || err || ''}`;
  if (/HTTP 401|HTTP 403|HTTP 404|Not authenticated/i.test(msg)) return false;
  if (/timed?\s*out|stalled|abort|HTTP 429|HTTP 5\d\d|ECONNRESET|ETIMEDOUT|EAI_AGAIN|UND_ERR_|fetch failed|socket hang up/i.test(msg)) {
    return true;
  }
  return true;
}

// Shared atomic copy helper from services/storage/atomicJson.js.

/**
 * Shared polite Moodle download coordinator, unified local cache resolver
 * (offline_vault -> read_cache -> preview_cache), and background job engine.
 */
class DownloadManager {
  constructor({
    dataDir = null,
    offlineVault = null,
    maxConcurrent = DEFAULT_GLOBAL_CONCURRENCY,
    minSpacingMs = DEFAULT_MIN_SPACING_MS,
    readCacheTtlMs = DEFAULT_READ_CACHE_TTL_MS,
  } = {}) {
    this.dataDir = path.resolve(dataDir || getUserDataDir());
    this.readCacheDir = path.join(this.dataDir, 'read_cache');
    this.manifestPath = path.join(this.readCacheDir, 'manifest.json');
    this.previewCacheDir = path.join(this.dataDir, 'preview_cache');
    this.offlineVault = offlineVault || null;

    this.baseMaxConcurrent = Math.max(1, Number(maxConcurrent) || DEFAULT_GLOBAL_CONCURRENCY);
    this.minSpacingMs = Math.max(0, Number(minSpacingMs ?? DEFAULT_MIN_SPACING_MS));
    this.readCacheTtlMs = Math.max(60 * 1000, Number(readCacheTtlMs) || DEFAULT_READ_CACHE_TTL_MS);

    this.activeCount = 0;
    this.waitQueue = [];
    this.lastNetworkAt = 0;
    this.throttledUntil = 0;
    this.inFlightByKey = new Map();
    this.jobs = new Map();

    this._cleanupStaleParts(this.readCacheDir);
  }

  _cleanupStaleParts(dirPath) {
    try {
      if (!fs.existsSync(dirPath)) return;
      for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
        if (entry.isFile() && /\.part-\d+/.test(entry.name)) {
          try {
            fs.unlinkSync(path.join(dirPath, entry.name));
          } catch {
            // ignore
          }
        }
      }
    } catch {
      // ignore
    }
  }

  _effectiveLimit() {
    if (Date.now() < this.throttledUntil) return 1;
    return this.baseMaxConcurrent;
  }

  _noteThrottle() {
    this.throttledUntil = Date.now() + THROTTLE_COOLDOWN_MS;
  }

  async _acquireSlot() {
    if (this.activeCount < this._effectiveLimit()) {
      this.activeCount += 1;
    } else {
      await new Promise((resolve) => this.waitQueue.push(resolve));
    }

    const now = Date.now();
    const effectiveSpacing = Date.now() < this.throttledUntil ? Math.max(900, this.minSpacingMs * 2) : this.minSpacingMs;
    const elapsed = now - this.lastNetworkAt;
    if (effectiveSpacing > 0 && elapsed < effectiveSpacing) {
      const jitter = Math.floor(Math.random() * 180);
      await sleep(effectiveSpacing - elapsed + jitter);
    }
    this.lastNetworkAt = Date.now();
  }

  _releaseSlot() {
    this.activeCount = Math.max(0, this.activeCount - 1);
    if (this.waitQueue.length > 0 && this.activeCount < this._effectiveLimit()) {
      const next = this.waitQueue.shift();
      this.activeCount += 1;
      next();
    }
  }

  _loadManifest() {
    try {
      if (fs.existsSync(this.manifestPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.manifestPath, 'utf8'));
        if (parsed && typeof parsed.entries === 'object') return parsed;
      }
    } catch {
      // recover cleanly
    }
    return { version: 1, entries: {} };
  }

  _saveManifest(manifest) {
    writeJsonAtomic(this.manifestPath, { version: 1, entries: manifest.entries || {} }, { mode: 0o600, pretty: true });
  }

  _cacheKey(rawUrl) {
    const canon = normalizeFileUrl(rawUrl) || String(rawUrl || '');
    return crypto.createHash('sha1').update(canon).digest('hex');
  }

  resolveCachedFile({ fileurl = '', filename = '', courseId = null, timemodified = 0, filesize = 0 } = {}) {
    const cleanUrl = String(fileurl || '').trim();
    const cleanName = String(filename || '').trim();

    // 1. Offline Vault (persistent local course downloads)
    if (this.offlineVault && typeof this.offlineVault.findLocalFile === 'function') {
      const vaultHit = this.offlineVault.findLocalFile({
        fileurl: cleanUrl,
        filename: cleanName,
        courseId,
        timemodified,
        filesize,
      });
      if (vaultHit) {
        return {
          localPath: vaultHit.localPath,
          source: 'offline_vault',
          filename: vaultHit.filename || cleanName,
          bytes: vaultHit.filesize || 0,
        };
      }
    }

    if (!cleanUrl) return null;
    const key = this._cacheKey(cleanUrl);
    const ext = path.extname(sanitizeSegment(cleanName, 'file'));

    // 2. read_cache manifest / legacy file
    const manifest = this._loadManifest();
    const entry = manifest.entries?.[key];
    const candidatePaths = [];
    // Always this data folder's own copy: the saved path is out of date once the folder is copied or moved.
    if (entry?.localPath) candidatePaths.push(path.join(this.readCacheDir, path.basename(entry.localPath)));
    if (ext) candidatePaths.push(path.join(this.readCacheDir, `${key}${ext}`));
    try {
      if (fs.existsSync(this.readCacheDir)) {
        for (const fn of fs.readdirSync(this.readCacheDir)) {
          if (fn.startsWith(key) && !/\.part-/.test(fn)) {
            candidatePaths.push(path.join(this.readCacheDir, fn));
          }
        }
      }
    } catch {
      // ignore
    }

    for (const p of candidatePaths) {
      try {
        if (!p || !fs.existsSync(p)) continue;
        const st = fs.statSync(p);
        if (!st.isFile() || st.size <= 0) continue;
        if (Date.now() - st.mtimeMs >= this.readCacheTtlMs) continue;

        const reqMtime = Number(timemodified || 0);
        const recMtime = Number(entry?.timemodified || 0);
        if (reqMtime > 0 && recMtime > 0 && reqMtime > recMtime) continue;

        const reqSize = Number(filesize || 0);
        const recSize = Number(entry?.filesize || 0);
        if (reqSize > 0 && recSize > 0 && reqSize !== recSize) continue;

        return {
          localPath: p,
          source: 'read_cache',
          filename: entry?.filename || cleanName || path.basename(p),
          bytes: st.size,
        };
      } catch {
        // try next candidate
      }
    }

    // 3. preview_cache (12-char sha1 prefix)
    try {
      if (fs.existsSync(this.previewCacheDir)) {
        const prefix12 = crypto.createHash('sha1').update(cleanUrl).digest('hex').slice(0, 12);
        const canonPrefix12 = key.slice(0, 12);
        for (const fn of fs.readdirSync(this.previewCacheDir)) {
          if ((fn.startsWith(`${prefix12}_`) || fn.startsWith(`${canonPrefix12}_`)) && !/\.part-/.test(fn)) {
            const p = path.join(this.previewCacheDir, fn);
            const st = fs.statSync(p);
            if (st.isFile() && st.size > 0 && Date.now() - st.mtimeMs < this.readCacheTtlMs) {
              return {
                localPath: p,
                source: 'preview_cache',
                filename: cleanName || fn.slice(13),
                bytes: st.size,
              };
            }
          }
        }
      }
    } catch {
      // ignore
    }

    return null;
  }

  async downloadToPath(client, fileUrl, destPath, { timeoutMs = 0, stallTimeoutMs = 45000, onProgress = null, signal = null } = {}) {
    await this._acquireSlot();
    try {
      return await client.downloadFile(fileUrl, destPath, {
        timeoutMs,
        stallTimeoutMs,
        onProgress,
        signal,
      });
    } catch (err) {
      if (isTransientDownloadError(err)) this._noteThrottle();
      throw err;
    } finally {
      this._releaseSlot();
    }
  }

  async fetchToCache(
    client,
    {
      fileurl,
      filename = 'file',
      courseId = null,
      timemodified = 0,
      filesize = 0,
      timeoutMs = 0,
      stallTimeoutMs = 45000,
      onProgress = null,
      signal = null,
      bypassCache = false,
    } = {}
  ) {
    if (!bypassCache) {
      const hit = this.resolveCachedFile({ fileurl, filename, courseId, timemodified, filesize });
      if (hit) return hit;
    }

    const key = this._cacheKey(fileurl);
    const safeName = sanitizeSegment(filename, 'file');
    const ext = path.extname(safeName);
    const cachePath = path.join(this.readCacheDir, `${key}${ext}`);

    if (this.inFlightByKey.has(key)) {
      return this.inFlightByKey.get(key);
    }

    const run = (async () => {
      fs.mkdirSync(this.readCacheDir, { recursive: true });
      await this.downloadToPath(client, fileurl, cachePath, {
        timeoutMs,
        stallTimeoutMs,
        onProgress,
        signal,
      });
      const st = fs.statSync(cachePath);
      const manifest = this._loadManifest();
      manifest.entries[key] = {
        url: normalizeFileUrl(fileurl),
        filename: safeName,
        filesize: Number(filesize || st.size),
        timemodified: Number(timemodified || 0),
        localPath: cachePath,
        cachedAt: new Date().toISOString(),
      };
      this._saveManifest(manifest);
      return {
        localPath: cachePath,
        source: 'remote_live',
        filename: safeName,
        bytes: st.size,
      };
    })().finally(() => {
      this.inFlightByKey.delete(key);
    });

    this.inFlightByKey.set(key, run);
    return run;
  }

  async materializeToDest(
    client,
    task,
    { skipExisting = true, timeoutMs = 0, stallTimeoutMs = 45000, onProgress = null, signal = null } = {}
  ) {
    const destPath = path.resolve(task.destPath);
    if (skipExisting) {
      try {
        if (fs.existsSync(destPath) && fs.statSync(destPath).size > 0) {
          return {
            localPath: destPath,
            source: 'dest_existing',
            bytes: fs.statSync(destPath).size,
            skipped: true,
          };
        }
      } catch {
        // proceed
      }
    }

    const hit = this.resolveCachedFile({
      fileurl: task.fileurl,
      filename: task.filename,
      courseId: task.courseId ?? task.meta?.course_id ?? null,
      timemodified: task.timemodified || 0,
      filesize: task.filesize || 0,
    });
    if (hit) {
      atomicCopyFile(hit.localPath, destPath);
      const bytes = fs.statSync(destPath).size;
      return {
        localPath: destPath,
        source: hit.source,
        bytes,
        skipped: false,
      };
    }

    // Download to read_cache first (so read_material / future downloads reuse it too), then copy atomically
    const fetched = await this.fetchToCache(client, {
      fileurl: task.fileurl,
      filename: task.filename,
      courseId: task.courseId ?? task.meta?.course_id ?? null,
      timemodified: task.timemodified || 0,
      filesize: task.filesize || 0,
      timeoutMs,
      stallTimeoutMs,
      onProgress,
      signal,
    });
    atomicCopyFile(fetched.localPath, destPath);
    return {
      localPath: destPath,
      source: fetched.source,
      bytes: fetched.bytes,
      skipped: false,
    };
  }

  _trimJobs() {
    if (this.jobs.size <= MAX_STORED_JOBS) return;
    const finished = [...this.jobs.values()]
      .filter((j) => j.status !== 'running')
      .sort((a, b) => a.startedAt - b.startedAt);
    while (this.jobs.size > MAX_STORED_JOBS && finished.length) {
      const oldest = finished.shift();
      this.jobs.delete(oldest.id);
    }
  }

  _serializeJob(job) {
    const done = job.downloaded.length + job.skipped_existing.length + job.skipped_too_large.length + job.failed.length;
    const total = job.totalFiles;
    const remaining = Math.max(0, total - done);
    const percent = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 100;
    return {
      job_id: job.id,
      kind: job.kind,
      status: job.status,
      dest_root: job.destRoot,
      total_files: total,
      completed_files: done,
      remaining_count: remaining,
      percent,
      downloaded_count: job.downloaded.length,
      cache_hits_count: job.cacheHitsCount,
      skipped_existing_count: job.skipped_existing.length,
      skipped_too_large_count: job.skipped_too_large.length,
      failed_count: job.failed.length,
      retries_used: job.retriesUsed || 0,
      final_concurrency: this._effectiveLimit(),
      total_mb_downloaded: Math.round((job.totalBytes / (1024 * 1024)) * 100) / 100,
      elapsed_ms: (job.finishedAt || Date.now()) - job.startedAt,
      current_file: job.currentFile ? { ...job.currentFile } : null,
      downloaded: [...job.downloaded],
      skipped_existing: [...job.skipped_existing],
      skipped_too_large: [...job.skipped_too_large],
      failed: [...job.failed],
      error: job.error || null,
    };
  }

  startJob(
    client,
    tasks,
    {
      kind = 'download',
      destRoot = '',
      skipExisting = true,
      maxFileSizeMb = 0,
      maxRetries = 3,
      stallTimeoutMs = 45000,
      fileTimeoutMs = 0,
      delayMs = 450,
      baseBackoffMs = 1500,
      cacheOnlyToReadCache = false,
    } = {}
  ) {
    this._trimJobs();
    const id = `dl_${crypto.randomBytes(5).toString('hex')}`;
    const controller = new AbortController();
    const waiters = new Set();

    const job = {
      id,
      kind,
      status: 'running',
      destRoot,
      totalFiles: tasks.length,
      startedAt: Date.now(),
      finishedAt: null,
      downloaded: [],
      skipped_existing: [],
      skipped_too_large: [],
      failed: [],
      cacheHitsCount: 0,
      retriesUsed: 0,
      totalBytes: 0,
      currentFile: null,
      error: null,
      controller,
      waiters,
      promise: null,
    };
    this.jobs.set(id, job);

    const notifyWaiters = () => {
      for (const resolve of waiters) resolve();
      waiters.clear();
    };

    const run = async () => {
      const maxBytes = maxFileSizeMb > 0 ? maxFileSizeMb * 1024 * 1024 : 0;
      const usedPaths = new Set();

      const reservePath = (dir, filename) => {
        const safeName = sanitizeSegment(filename, 'file');
        const ext = path.extname(safeName);
        const stem = ext ? safeName.slice(0, -ext.length) : safeName;
        let candidate = path.join(dir, safeName);
        let n = 2;
        while (usedPaths.has(candidate)) {
          candidate = path.join(dir, `${stem}_${n++}${ext}`);
        }
        usedPaths.add(candidate);
        return candidate;
      };

      let netCount = 0;
      for (let i = 0; i < tasks.length; i += 1) {
        if (controller.signal.aborted) {
          job.status = 'cancelled';
          break;
        }

        const t = tasks[i];
        const destPath = cacheOnlyToReadCache
          ? ''
          : t.destPath
            ? path.resolve(t.destPath)
            : reservePath(t.dir || destRoot, t.filename);
        const filesize = Number(t.filesize || 0);

        if (maxBytes > 0 && filesize > maxBytes) {
          job.skipped_too_large.push({
            ...(t.meta || {}),
            filename: sanitizeSegment(t.filename, 'file'),
            file_url: t.fileurl,
            size_mb: Math.round((filesize / (1024 * 1024)) * 10) / 10,
            reason: `Exceeds max_file_size_mb (${maxFileSizeMb} MB).`,
          });
          continue;
        }

        if (!cacheOnlyToReadCache && skipExisting && destPath) {
          try {
            if (fs.existsSync(destPath) && fs.statSync(destPath).size > 0) {
              job.skipped_existing.push({
                ...(t.meta || {}),
                filename: path.basename(destPath),
                local_path: destPath,
              });
              continue;
            }
          } catch {
            // proceed
          }
        }

        const cached = this.resolveCachedFile({
          fileurl: t.fileurl,
          filename: t.filename,
          courseId: t.courseId ?? t.meta?.course_id ?? null,
          timemodified: t.timemodified || 0,
          filesize,
        });

        if (cached) {
          try {
            let finalPath = cached.localPath;
            if (!cacheOnlyToReadCache && destPath) {
              finalPath = atomicCopyFile(cached.localPath, destPath);
            }
            const bytes = fs.statSync(finalPath).size;
            job.cacheHitsCount += 1;
            job.totalBytes += bytes;
            job.downloaded.push({
              ...(t.meta || {}),
              filename: path.basename(finalPath),
              local_path: finalPath,
              source: cached.source,
              size_mb: bytes ? Math.round((bytes / (1024 * 1024)) * 100) / 100 : 0,
            });
            continue;
          } catch {
            // fall through to live download if copy failed
          }
        }

        if (netCount > 0 && delayMs > 0) {
          await sleep(delayMs);
        }

        let attempt = 0;
        let done = false;
        while (!done && !controller.signal.aborted) {
          attempt += 1;
          job.currentFile = {
            filename: sanitizeSegment(t.filename, 'file'),
            downloaded_bytes: 0,
            total_bytes: filesize,
            percent: 0,
            attempt,
          };

          try {
            netCount += 1;
            const onProgress = ({ downloadedBytes, totalBytes }) => {
              const tot = totalBytes || filesize || 0;
              job.currentFile = {
                filename: sanitizeSegment(t.filename, 'file'),
                downloaded_bytes: downloadedBytes,
                total_bytes: tot,
                percent: tot > 0 ? Math.min(100, Math.round((downloadedBytes / tot) * 100)) : 0,
                attempt,
              };
            };

            const res = cacheOnlyToReadCache
              ? await this.fetchToCache(client, {
                  fileurl: t.fileurl,
                  filename: t.filename,
                  courseId: t.courseId ?? t.meta?.course_id ?? null,
                  timemodified: t.timemodified || 0,
                  filesize,
                  timeoutMs: fileTimeoutMs,
                  stallTimeoutMs,
                  onProgress,
                  signal: controller.signal,
                })
              : await this.materializeToDest(
                  client,
                  { ...t, destPath },
                  {
                    skipExisting: false,
                    timeoutMs: fileTimeoutMs,
                    stallTimeoutMs,
                    onProgress,
                    signal: controller.signal,
                  }
                );

            job.totalBytes += res.bytes || 0;
            job.downloaded.push({
              ...(t.meta || {}),
              filename: path.basename(res.localPath),
              local_path: res.localPath,
              source: res.source,
              size_mb: res.bytes ? Math.round((res.bytes / (1024 * 1024)) * 100) / 100 : 0,
            });
            done = true;
          } catch (err) {
            if (controller.signal.aborted) break;
            if (isTransientDownloadError(err) && attempt <= maxRetries) {
              job.retriesUsed += 1;
              const backoff = Math.min(15000, baseBackoffMs * Math.pow(2, attempt - 1));
              await sleep(backoff);
              continue;
            }
            job.failed.push({
              ...(t.meta || {}),
              filename: sanitizeSegment(t.filename, 'file'),
              file_url: t.fileurl,
              attempts: attempt,
              error: err?.message || String(err),
            });
            done = true;
          } finally {
            job.currentFile = null;
          }
        }
      }

      if (job.status === 'running') {
        if (job.downloaded.length === 0 && job.skipped_existing.length === 0 && job.failed.length > 0) {
          job.status = 'failed';
          job.error = `All ${job.failed.length} download(s) failed (last error: ${job.failed[job.failed.length - 1].error}).`;
        } else {
          job.status = 'completed';
        }
      }
      job.finishedAt = Date.now();
      notifyWaiters();
    };

    job.promise = run().catch((err) => {
      job.status = 'failed';
      job.error = err?.message || String(err);
      job.finishedAt = Date.now();
      notifyWaiters();
    });

    return this._serializeJob(job);
  }

  getJob(jobId) {
    const job = this.jobs.get(String(jobId || ''));
    return job ? this._serializeJob(job) : null;
  }

  listJobs() {
    return [...this.jobs.values()]
      .sort((a, b) => b.startedAt - a.startedAt)
      .map((j) => this._serializeJob(j));
  }

  cancelJob(jobId) {
    const job = this.jobs.get(String(jobId || ''));
    if (!job) return null;
    if (job.status === 'running') {
      job.status = 'cancelled';
      job.controller.abort(new Error('Cancelled by user'));
    }
    return this._serializeJob(job);
  }

  async waitForJob(jobId, maxWaitMs = 15000) {
    const job = this.jobs.get(String(jobId || ''));
    if (!job) return null;
    if (job.status !== 'running' || !(maxWaitMs > 0)) {
      return this._serializeJob(job);
    }
    await new Promise((resolve) => {
      let timer = null;
      const done = () => {
        if (timer) clearTimeout(timer);
        job.waiters.delete(done);
        resolve();
      };
      job.waiters.add(done);
      timer = setTimeout(done, Math.min(18000, Math.max(100, Number(maxWaitMs))));
    });
    return this._serializeJob(job);
  }
}

module.exports = {
  DownloadManager,
  atomicCopyFile,
  sanitizeSegment,
};
