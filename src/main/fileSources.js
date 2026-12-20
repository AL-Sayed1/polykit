'use strict';

// Registry of remote course-file sources supplied by addons (e.g. Moodle, Canvas, Blackboard).
// Core OfflineVault, DownloadManager and note materials route through these providers without assuming a portal.
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');

const PROVIDER_ID_RE = /^[a-z][a-z0-9-]{0,39}$/;
const MAX_REDIRECTS = 5;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function originOf(rawUrl) {
  try {
    const u = new URL(String(rawUrl || ''));
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : '';
  } catch {
    return '';
  }
}

function createFileSources() {
  const sources = new Map(); // id -> entry

  function register(addonId, def = {}) {
    const id = String(def.id || addonId || '').trim();
    if (!PROVIDER_ID_RE.test(id)) throw new Error(`fileSources.register: invalid id "${id}"`);
    if (sources.has(id)) {
      const prev = sources.get(id);
      throw new Error(`File source "${id}" is already registered by "${prev.addonId}"`);
    }
    if (typeof def.buildDownloadRequest !== 'function') {
      throw new Error('fileSources.register needs buildDownloadRequest(fileRef)');
    }
    const stripSensitiveHeaders = (hdrs = {}) => {
      const out = {};
      for (const [k, v] of Object.entries(hdrs || {})) {
        if (/^(authorization|cookie|proxy-authorization)$/i.test(k)) continue;
        out[k] = v;
      }
      return out;
    };

    const defaultDownloadFile = async (fileUrl, destPath, opts = {}) => {
      const req = await def.buildDownloadRequest({ fileurl: fileUrl, url: fileUrl });
      let currentUrl = String(req?.url || fileUrl || '').trim();
      if (!currentUrl) throw new Error('Missing download URL');
      let currentHeaders = sameAllowedOrigin(entry, currentUrl) ? { ...(req?.headers || {}) } : stripSensitiveHeaders(req?.headers);
      const stallMs = Number(opts.stallTimeoutMs) || 45000;
      const fetchImpl = typeof opts.fetchImpl === 'function' ? opts.fetchImpl : globalThis.fetch;

      let res = null;
      for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
        if (opts.signal?.aborted) throw new Error('Download aborted');
        res = await fetchImpl(currentUrl, {
          method: 'GET',
          headers: currentHeaders,
          redirect: 'manual',
          signal: opts.signal || undefined,
        });
        if (!REDIRECT_STATUSES.has(res.status)) break;
        const loc = res.headers.get('location');
        if (!loc) break;
        if (hop === MAX_REDIRECTS) throw new Error('Too many redirects while downloading file');
        const nextUrl = new URL(loc, currentUrl).href;
        // Strip Authorization/Cookie whenever leaving the provider's allowed origin (e.g. Canvas S3 pre-signed URLs).
        if (!sameAllowedOrigin(entry, nextUrl)) {
          currentHeaders = stripSensitiveHeaders(currentHeaders);
        }
        currentUrl = nextUrl;
      }

      if (!res || !res.ok) {
        throw new Error(`HTTP ${res ? res.status : 'error'} downloading ${currentUrl}`);
      }
      const totalBytes = Number(res.headers.get('content-length') || 0);
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      const partPath = `${destPath}.part-${process.pid}-${Date.now()}`;
      let downloadedBytes = 0;
      let stallTimer = null;
      const resetStall = (ws) => {
        if (stallTimer) clearTimeout(stallTimer);
        stallTimer = setTimeout(() => ws.destroy(new Error(`Download stalled after ${stallMs}ms`)), stallMs);
      };
      try {
        await new Promise((resolve, reject) => {
          const ws = fs.createWriteStream(partPath);
          const bodyStream = res.body ? Readable.fromWeb(res.body) : Readable.from([]);
          resetStall(ws);
          bodyStream.on('data', (chunk) => {
            downloadedBytes += chunk.length;
            resetStall(ws);
            if (typeof opts.onProgress === 'function') opts.onProgress({ downloadedBytes, totalBytes });
          });
          bodyStream.on('error', (err) => { ws.destroy(err); });
          ws.on('error', reject);
          ws.on('finish', resolve);
          bodyStream.pipe(ws);
        });
        if (stallTimer) clearTimeout(stallTimer);
        fs.renameSync(partPath, destPath);
        return { localPath: destPath, bytes: downloadedBytes };
      } catch (err) {
        if (stallTimer) clearTimeout(stallTimer);
        try { fs.unlinkSync(partPath); } catch {}
        throw err;
      }
    };

    const entry = {
      id,
      addonId,
      label: String(def.label || id).slice(0, 60),
      isAuthenticated: typeof def.isAuthenticated === 'function' ? def.isAuthenticated : () => false,
      matchesUrl: typeof def.matchesUrl === 'function' ? def.matchesUrl : () => false,
      normalizeUrl: typeof def.normalizeUrl === 'function' ? def.normalizeUrl : (u) => String(u || ''),
      allowedOrigin: typeof def.allowedOrigin === 'function' ? def.allowedOrigin : () => '',
      listCourses: typeof def.listCourses === 'function' ? def.listCourses : async () => [],
      listCourseFiles: typeof def.listCourseFiles === 'function' ? def.listCourseFiles : async () => [],
      getCourses: (forceRefresh) => (typeof def.listCourses === 'function' ? def.listCourses(forceRefresh) : Promise.resolve([])),
      getCourseContents: (courseId, forceRefresh) => (typeof def.listCourseFiles === 'function' ? def.listCourseFiles(courseId, forceRefresh) : Promise.resolve([])),
      buildDownloadRequest: def.buildDownloadRequest,
      downloadFile: typeof def.downloadFile === 'function' ? def.downloadFile : defaultDownloadFile,
      fetchDataUrl: typeof def.fetchDataUrl === 'function' ? def.fetchDataUrl : null,
    };
    sources.set(id, entry);
    return () => {
      if (sources.get(id) === entry) sources.delete(id);
    };
  }

  function sameAllowedOrigin(source, rawUrl) {
    const target = originOf(rawUrl);
    const allowed = originOf(source?.allowedOrigin?.());
    return Boolean(target && allowed && target === allowed);
  }

  function findForUrl(rawUrl) {
    const url = String(rawUrl || '');
    for (const source of sources.values()) {
      try {
        if (source.matchesUrl(url)) return source;
      } catch {
        // skip broken matcher
      }
    }
    return null;
  }

  function removeByAddon(addonId) {
    for (const [id, entry] of sources.entries()) {
      if (entry.addonId === addonId) sources.delete(id);
    }
  }

  return {
    register,
    get: (id) => sources.get(String(id || '')) || null,
    findForUrl,
    sameAllowedOrigin,
    list: () => [...sources.values()].map(({ id, addonId, label }) => ({ id, addonId, label })),
    removeByAddon,
  };
}

module.exports = { createFileSources, originOf };
