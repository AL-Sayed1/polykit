// AI widget package format and permissions (UMD, pure). The validator gives actionable errors; it
// does NOT try to make code safe: isolation comes from the sandboxed frame (features/today/widgets/custom).
(function attachPolyKitWidgetPackage(global) {
  'use strict';

  const MAX_HTML_BYTES = 256 * 1024;
  const MAX_TITLE = 80;
  const MAX_DESCRIPTION = 400;
  const ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/;

  const SCOPES = Object.freeze({
    deadlines: '[{ id, title, course, dueAt (ISO), type }]',
    assignments: '[{ id, title, course, courseId, dueAt, status }]',
    timetable: '[{ course, title, day ("SUN".."SAT"), start ("HH:MM"), end, location, instructor }]',
    tasks: '[{ id, title, dueDate, dueTime ("HH:MM"), planDate (the day to do it), course, completed, priority, isExam }]',
    'decks.stats': '[{ id, title, courseCode, cardCount, dueCount, newCount, learningCount, masteredCount }]',
    'study.today': '{ reviewedToday, streakDays, dueCount, newCount, totalCards }',
    pomodoro: '{ active, paused, phase, remainingSec, totalSec, completedToday }',
    kip: '{ level, xp, title }',
    courses: '[{ id, code, name, progress, starred }]',
    grades: '[{ courseId, course, total, items: [{ name, grade, percentage }] }] (sensitive)',
  });
  const ADDON_SCOPE_RE = /^[a-z][a-z0-9-]{1,39}:[a-z][a-z0-9._-]{0,39}$/;
  const isAddonScope = (name) => ADDON_SCOPE_RE.test(String(name || ''));
  const SENSITIVE_SCOPES = Object.freeze(['grades']);
  // Personal data that may only be combined with external domains when the user explicitly agrees.
  const PERSONAL_SCOPES = Object.freeze(['grades', 'timetable', 'assignments', 'deadlines', 'tasks']);

  const MAX_DOMAINS = 8;
  const MAX_FETCH_URL = 2048;
  const DOMAIN_RE = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/;
  const LOCAL_SUFFIX_RE = /\.(?:localhost|local|internal|intranet|lan|home|corp|arpa|onion)$/;

  /** A public DNS name: no IP addresses, ports, wildcards, single-label or local-network names. */
  const isPublicDomain = (host) => typeof host === 'string' && DOMAIN_RE.test(host) && !LOCAL_SUFFIX_RE.test(host);

  /** Whether `pk.fetch` may request `input`: { ok: true, url, host } or { ok: false, message }. */
  function checkFetchUrl(input, domains = []) {
    const fail = (message) => ({ ok: false, message });
    const raw = typeof input === 'string' ? input : '';
    if (!raw || raw.length > MAX_FETCH_URL) return fail('pk.fetch needs an https URL of at most 2048 characters');
    let url;
    try {
      url = new URL(raw);
    } catch {
      return fail('pk.fetch needs a full https URL');
    }
    if (url.protocol !== 'https:') return fail('pk.fetch only requests https URLs');
    if (url.username || url.password) return fail('pk.fetch URLs cannot contain a username or password');
    if (url.port) return fail('pk.fetch only uses the standard https port');
    const host = url.hostname.toLowerCase();
    if (!isPublicDomain(host)) return fail('Local, private and IP addresses cannot be requested');
    if (!domains.includes(host)) return fail(`"${host}" is not one of this widget's approved domains`);
    url.hash = '';
    return { ok: true, url: url.href, host };
  }

  /** Whether a scope holds personal data (addon scopes default to personal unless registered with personal: false). */
  function isPersonalScope(scope) {
    if (PERSONAL_SCOPES.includes(scope)) return true;
    if (!isAddonScope(scope)) return false;
    const def = global.PolyKitAddonSlots?.widgetScope?.(scope);
    return def ? def.personal !== false : true;
  }

  /** The personal scopes a widget could send out, or none when it has no domains. */
  const sharedScopes = (record) => ((record?.allowedDomains || []).length
    ? (record.scopes || []).filter((s) => isPersonalScope(s))
    : []);

  // Executed by PolyKit, never by the widget. Value = what the argument must be.
  const ACTIONS = Object.freeze({
    navigate: 'view id (dashboard, tasks, calendar, study)',
    'open-deck': 'deck id from decks.stats',
    'open-task': 'task id from tasks',
    'open-course': 'course id from courses',
    'start-pomodoro': 'no argument (asks the user the first time)',
    'open-url': 'https URL (the user confirms)',
  });
  const NAVIGABLE_VIEWS = Object.freeze(['dashboard', 'tasks', 'calendar', 'study']);
  const ACTIONS_NEEDING_CONFIRMATION = Object.freeze(['start-pomodoro', 'open-url']);

  const FIELDS = Object.freeze(['version', 'title', 'description', 'html', 'scopes', 'actions', 'allowedDomains', 'shareDataWithDomains', 'defaultSize', 'minSize', 'refreshSeconds']);

  // A nested frame would get a fresh script realm with WebRTC, which no CSP directive blocks.
  const NESTED_FRAME_RE = /<(?:[\w.-]+:)?(?:iframe|frame|frameset|object|embed|portal|fencedframe)(?![a-z0-9-])/i;

  const EXTERNAL_PATTERNS = [
    [NESTED_FRAME_RE, '<iframe>, <frame>, <object> and <embed> are not allowed in widgets'],
    [/<script\b[^>]*\ssrc\s*=/i, 'external <script src> is not allowed; inline the script'],
    [/<link\b[^>]*\shref\s*=/i, '<link href> is not allowed; inline the CSS in <style>'],
    [/@import\b/i, '@import is not allowed; inline the CSS'],
    [/\s(?:src|srcset|poster|data|action)\s*=\s*["']?\s*(?:https?:)?\/\//i, 'remote resource URLs are not allowed; use data: URLs or draw with CSS/SVG/canvas'],
    [/url\(\s*["']?\s*(?:https?:)?\/\//i, 'remote url() resources are not allowed; use data: URLs'],
  ];

  const utf8Bytes = (text) => new TextEncoder().encode(text).length;
  const actionKind = (action) => String(action || '').split(':')[0];

  function validateSize(value, path, errors) {
    if (value === undefined) return undefined;
    const ok = value && typeof value === 'object' && Number.isInteger(value.w) && Number.isInteger(value.h)
      && value.w >= 1 && value.w <= 12 && value.h >= 1 && value.h <= 20;
    if (!ok) {
      errors.push({ path, problem: 'invalid size', expected: '{ w: integer 1-12 (grid columns), h: integer 1-20 (rows of about 56px) }' });
      return undefined;
    }
    return { w: value.w, h: value.h };
  }

  function validateList(value, path, allowed, kindOf, errors) {
    if (value === undefined) return [];
    if (!Array.isArray(value)) {
      errors.push({ path, problem: 'must be an array', expected: `array of: ${allowed.join(', ')}` });
      return [];
    }
    const out = [];
    value.forEach((entry, i) => {
      const kind = kindOf(entry);
      if (typeof entry !== 'string' || !allowed.includes(kind)) {
        errors.push({ path: `${path}[${i}]`, problem: `unknown value "${String(entry).slice(0, 40)}"`, expected: `one of: ${allowed.join(', ')}` });
      } else if (!out.includes(kind)) out.push(kind);
    });
    return out;
  }

  function validateDomains(value, errors) {
    if (value === undefined) return [];
    const expected = `array of at most ${MAX_DOMAINS} public hostnames such as "api.github.com" (no scheme, path, port or wildcard)`;
    if (!Array.isArray(value) || value.length > MAX_DOMAINS) {
      errors.push({ path: 'allowedDomains', problem: 'must be a short array', expected });
      return [];
    }
    const out = [];
    value.forEach((entry, i) => {
      const host = typeof entry === 'string' ? entry.trim().toLowerCase() : '';
      if (!isPublicDomain(host)) errors.push({ path: `allowedDomains[${i}]`, problem: `not a public hostname "${String(entry).slice(0, 60)}"`, expected });
      else if (!out.includes(host)) out.push(host);
    });
    return out;
  }

  /** { ok: true, value } or { ok: false, errors: [{ path, problem, expected }] }. */
  function validatePackage(raw) {
    const errors = [];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, errors: [{ path: 'package', problem: 'must be an object', expected: FIELDS.join(', ') }] };
    }
    for (const key of Object.keys(raw)) {
      if (!FIELDS.includes(key)) errors.push({ path: key, problem: 'unknown field', expected: FIELDS.join(', ') });
    }
    if (raw.version !== undefined && raw.version !== 1) errors.push({ path: 'version', problem: 'unsupported version', expected: '1' });

    const title = typeof raw.title === 'string' ? raw.title.trim() : '';
    if (!title || title.length > MAX_TITLE) errors.push({ path: 'title', problem: 'required', expected: `string, 1-${MAX_TITLE} characters` });
    const description = typeof raw.description === 'string' ? raw.description.trim() : '';
    if (description.length > MAX_DESCRIPTION) errors.push({ path: 'description', problem: 'too long', expected: `at most ${MAX_DESCRIPTION} characters` });

    const html = typeof raw.html === 'string' ? raw.html : '';
    if (!html.trim()) {
      errors.push({ path: 'html', problem: 'required', expected: 'one self-contained HTML document with inline <style> and <script>' });
    } else if (utf8Bytes(html) > MAX_HTML_BYTES) {
      errors.push({ path: 'html', problem: 'too large', expected: `at most ${MAX_HTML_BYTES / 1024} KB` });
    } else {
      for (const [re, problem] of EXTERNAL_PATTERNS) {
        const hit = html.match(re);
        if (hit) errors.push({ path: 'html', problem: `${problem} (found "${hit[0].slice(0, 60)}")`, expected: 'a self-contained document; the widget has no network access' });
      }
    }

    const allowedScopes = [...Object.keys(SCOPES), ...(global.PolyKitAddonSlots?.widgetScopes?.() || []).map((s) => s.name)];
    const scopes = [];
    if (raw.scopes !== undefined) {
      if (!Array.isArray(raw.scopes)) {
        errors.push({ path: 'scopes', problem: 'must be an array', expected: allowedScopes.join(', ') });
      } else {
        raw.scopes.forEach((entry, i) => {
          const val = String(entry ?? '');
          if (!allowedScopes.includes(val) && !isAddonScope(val)) {
            errors.push({ path: `scopes[${i}]`, problem: `unknown scope "${val.slice(0, 60)}"`, expected: allowedScopes.join(', ') });
          } else if (!scopes.includes(val)) {
            scopes.push(val);
          }
        });
      }
    }
    const actions = validateList(raw.actions, 'actions', Object.keys(ACTIONS), actionKind, errors);
    const allowedDomains = validateDomains(raw.allowedDomains, errors);
    const personal = sharedScopes({ scopes, allowedDomains });
    if (personal.length && raw.shareDataWithDomains !== true) {
      errors.push({
        path: 'shareDataWithDomains',
        problem: `scopes ${personal.join(', ')} are personal data and this widget also requests external domains`,
        expected: 'remove those scopes or the domains; only if the widget really must use both, set true and the user is warned before approving',
      });
    }
    const shareDataWithDomains = personal.length > 0;
    const defaultSize = validateSize(raw.defaultSize, 'defaultSize', errors) || { w: 4, h: 4 };
    const minSize = validateSize(raw.minSize, 'minSize', errors) || { w: 2, h: 2 };

    let refreshSeconds = 0;
    if (raw.refreshSeconds !== undefined) {
      if (!Number.isInteger(raw.refreshSeconds) || raw.refreshSeconds < 0 || raw.refreshSeconds > 86400) {
        errors.push({ path: 'refreshSeconds', problem: 'invalid', expected: 'integer 0 (off) to 86400' });
      } else refreshSeconds = raw.refreshSeconds === 0 ? 0 : Math.max(10, raw.refreshSeconds);
    }

    if (errors.length) return { ok: false, errors };
    return {
      ok: true,
      value: { version: 1, title, description, html, scopes, actions, allowedDomains, shareDataWithDomains, defaultSize, minSize, refreshSeconds },
    };
  }

  /** A record is runnable only when the user approved everything it asks for. */
  function approvalState(record) {
    const missing = (field, approvedField) => (record?.[field] || [])
      .filter((v) => !record.approvedAt || !(record[approvedField] || []).includes(v));
    const newScopes = missing('scopes', 'approvedScopes');
    const newActions = missing('actions', 'approvedActions');
    const newDomains = missing('allowedDomains', 'approvedDomains');
    const sharingPending = sharedScopes(record).length > 0 && record.approvedDataSharing !== true;
    const approved = Boolean(record?.approvedAt) && !newScopes.length && !newActions.length && !newDomains.length && !sharingPending;
    return { approved, newScopes, newActions, newDomains };
  }

  const api = {
    NESTED_FRAME_RE,
    MAX_HTML_BYTES, ID_RE, SCOPES, ADDON_SCOPE_RE, isAddonScope, isPersonalScope, SENSITIVE_SCOPES, PERSONAL_SCOPES, MAX_DOMAINS, ACTIONS, ACTIONS_NEEDING_CONFIRMATION, NAVIGABLE_VIEWS, FIELDS,
    validatePackage, approvalState, actionKind, isPublicDomain, checkFetchUrl, sharedScopes,
  };

  global.PolyKitWidgetPackage = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
