'use strict';

// Registry of remote course-file sources supplied by addons (e.g. Moodle, Canvas, Blackboard).
// Core OfflineVault, DownloadManager and note materials route through these providers without assuming a portal.
const PROVIDER_ID_RE = /^[a-z][a-z0-9-]{0,39}$/;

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
      buildDownloadRequest: def.buildDownloadRequest,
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
