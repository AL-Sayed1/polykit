'use strict';

// Scoped webRequest header rules registered by addons (for embedded video players that require a portal Referer).
// Restricted to https URL patterns and the Referer header only, so addons cannot alter app security or auth headers.
const ALLOWED_HEADERS = new Set(['referer']);

function validReferer(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.protocol === 'http:' ? `${u.origin}/` : '';
  } catch {
    return '';
  }
}

function validHttpsPattern(pattern) {
  const p = String(pattern || '').trim();
  return /^https:\/\/[a-z0-9.*-]+\//i.test(p) ? p : '';
}

function createNetHeaderRules() {
  const rules = []; // { addonId, urls, setHeaders }

  function addRule(addonId, def = {}) {
    const urls = (Array.isArray(def.urls) ? def.urls : []).map(validHttpsPattern).filter(Boolean).slice(0, 20);
    if (!urls.length) throw new Error('net.addHeaderRule needs one or more https:// url patterns');
    const setHeaders = def.setHeaders;
    if (!setHeaders || typeof setHeaders !== 'function' && typeof setHeaders !== 'object') {
      throw new Error('net.addHeaderRule needs setHeaders (object or function)');
    }
    const isActive = typeof def.isActive === 'function' ? def.isActive : null;
    const entry = { addonId, urls, setHeaders, isActive };
    rules.push(entry);
    onChanged();
    return () => {
      const at = rules.indexOf(entry);
      if (at >= 0) {
        rules.splice(at, 1);
        onChanged();
      }
    };
  }

  function matchPattern(pattern, url) {
    const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    return new RegExp(`^${escaped}$`, 'i').test(url);
  }

  const listeners = new Set();
  const onChanged = () => {
    for (const fn of listeners) {
      try { fn(allPatterns()); } catch {}
    }
  };

  function apply(url, headers = {}) {
    const out = { ...headers };
    const target = String(url || '');
    // Prefer rules that explicitly report active (e.g. currently authenticated LMS addon).
    const ordered = [...rules].sort((a, b) => {
      const activeA = a.isActive ? (Boolean(safeCall(a.isActive)) ? 0 : 2) : 1;
      const activeB = b.isActive ? (Boolean(safeCall(b.isActive)) ? 0 : 2) : 1;
      return activeA - activeB;
    });
    for (const rule of ordered) {
      if (!rule.urls.some((p) => matchPattern(p, target))) continue;
      let patch = null;
      try {
        patch = typeof rule.setHeaders === 'function' ? rule.setHeaders({ url: target, headers: { ...out } }) : rule.setHeaders;
      } catch {
        continue;
      }
      if (!patch || typeof patch !== 'object') continue;
      for (const [key, val] of Object.entries(patch)) {
        if (!ALLOWED_HEADERS.has(key.toLowerCase())) continue;
        if (key.toLowerCase() === 'referer') {
          if (out.Referer || out.referer) continue;
          const clean = validReferer(val);
          if (clean) out.Referer = clean;
        }
      }
    }
    return out;
  }

  function safeCall(fn) {
    try { return fn(); } catch { return false; }
  }

  function allPatterns() {
    return [...new Set(rules.flatMap((r) => r.urls))];
  }

  function removeByAddon(addonId) {
    let changed = false;
    for (let i = rules.length - 1; i >= 0; i -= 1) {
      if (rules[i].addonId === addonId) {
        rules.splice(i, 1);
        changed = true;
      }
    }
    if (changed) onChanged();
  }

  function onChange(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  return { addRule, apply, allPatterns, removeByAddon, onChange, hasRules: () => rules.length > 0 };
}

module.exports = { createNetHeaderRules, ALLOWED_HEADERS };
