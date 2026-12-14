'use strict';

// The document a widget frame loads: strict CSP, optional pk-* classes, the `window.pk` bridge shim,
// then the widget's own HTML.

const { NESTED_FRAME_RE } = require('../shared/widgetPackage');

const WIDGET_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  'img-src data: blob:',
  'font-src data:',
  "connect-src 'none'",
  "frame-src 'none'",
  "child-src 'none'",
  "worker-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
  "require-trusted-types-for 'script'",
  'trusted-types default',
].join('; ');

const BASE_CSS = `
*,*::before,*::after{box-sizing:border-box}
/* Must match the app's scheme, or Chromium paints an opaque white backdrop behind the frame. */
:root{color-scheme:dark}
:root[data-theme="light"]{color-scheme:light}
html,body{margin:0;padding:0;height:100%;background:transparent;color:var(--text-primary);font-family:var(--font-sans,system-ui,sans-serif);font-size:13px;line-height:1.5}
body{overflow:auto}
.pk-card{background:var(--bg-card-subtle);border:1px solid var(--border-hairline);border-radius:10px;padding:12px}
body>.pk-card:only-of-type{min-height:100%;background:transparent;border:0;border-radius:0;padding:14px}
.pk-stat{display:flex;flex-direction:column;gap:2px}
.pk-stat-value{font-family:var(--font-mono,monospace);font-size:28px;font-weight:600;font-variant-numeric:tabular-nums}
.pk-muted{color:var(--text-secondary);font-size:12px}
.pk-table{width:100%;border-collapse:collapse}
.pk-table th,.pk-table td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--border-hairline)}
.pk-table th{color:var(--text-secondary);font-weight:600;font-size:11px;text-transform:uppercase}
.pk-btn{font:inherit;color:var(--text-primary);background:var(--bg-elevated);border:1px solid var(--border-strong);border-radius:8px;padding:6px 12px;cursor:pointer}
.pk-btn-primary{background:var(--accent);border-color:var(--accent);color:var(--accent-on);font-weight:600}
.pk-bar{height:6px;border-radius:3px;background:var(--border-strong);overflow:hidden}
.pk-bar>*{display:block;height:100%;background:var(--accent)}
`;

// Runs before any widget code. Talks only to the parent window, tagged with a per-mount channel id.
function shimSource() {
  const query = new URLSearchParams(location.search);
  const channel = query.get('c') || '';
  const root = document.documentElement;
  const host = window.parent;
  const post = host.postMessage.bind(host);

  // CSP cannot block WebRTC, so the constructors are removed here, and nested frames (which would get
  // fresh ones) are refused at every HTML sink by the only Trusted Types policy the CSP permits.
  // Built-ins are captured first so widget code cannot patch the checks.
  const apply = Reflect.apply;
  const exec = RegExp.prototype.exec;
  const nested = /<(?:[\w.-]+:)?(?:iframe|frame|frameset|object|embed|portal|fencedframe)(?![a-z0-9-])/i;
  // srcdoc is the only HTML-typed attribute, so every setAttribute* sink that reaches here is srcdoc.
  const srcdocSink = /srcdoc|setAttribute/i;
  window.trustedTypes?.createPolicy('default', {
    createHTML: (input, _type, sink) => (apply(exec, srcdocSink, [sink]) || apply(exec, nested, [input]) ? null : input),
    createScript: () => null,
    createScriptURL: () => null,
  });
  for (const name of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'RTCDataChannel', 'WebTransport']) {
    try { Object.defineProperty(window, name, { value: undefined, writable: false, configurable: false }); } catch { /* absent */ }
  }

  // Only PolyKit may talk to a widget: otherwise one widget could hand its data to another and get
  // round what the user approved. This listener is registered first, so no widget code sees a foreign
  // message. document.open()/write() would remove it, so they are disabled.
  const stop = Event.prototype.stopImmediatePropagation;
  const sourceOf = Object.getOwnPropertyDescriptor(MessageEvent.prototype, 'source').get;
  const self = window;
  window.addEventListener('message', (event) => {
    const source = apply(sourceOf, event, []);
    if (source !== host && source !== self) apply(stop, event, []);
  }, true);
  for (const name of ['open', 'write', 'writeln']) {
    Object.defineProperty(Document.prototype, name, { value: () => undefined, writable: false, configurable: false });
  }

  let seq = 0;
  let theme = root.dataset.theme || 'dark';
  const pending = new Map();
  const subscribers = new Map();
  const themeListeners = new Set();
  const refreshListeners = new Set();
  const send = (message) => post({ pk: 1, c: channel, ...message }, '*');

  function request(type, payload) {
    return new Promise((resolve, reject) => {
      seq += 1;
      pending.set(seq, { resolve, reject });
      send({ type, id: seq, ...payload });
    });
  }

  function call(fn, value) {
    try { fn(value); } catch (err) { console.error(err); }
  }

  window.addEventListener('message', (event) => {
    const m = event.data;
    if (event.source !== host || !m || m.pk !== 1 || m.c !== channel) return;
    if (m.type === 'response') {
      const entry = pending.get(m.id);
      if (!entry) return;
      pending.delete(m.id);
      if (m.ok) entry.resolve(m.value);
      else entry.reject(new Error(m.error || 'Request failed'));
    } else if (m.type === 'data') {
      for (const fn of subscribers.get(m.scope) || []) call(fn, m.value);
    } else if (m.type === 'theme') {
      for (const [name, value] of Object.entries(m.tokens || {})) root.style.setProperty(name, value);
      const changed = theme !== m.theme;
      theme = m.theme;
      root.dataset.theme = theme;
      if (changed) for (const fn of themeListeners) call(fn, theme);
    } else if (m.type === 'refresh') {
      for (const fn of refreshListeners) call(fn);
    } else if (m.type === 'ping') {
      send({ type: 'heartbeat' });
    }
  });

  // The parts of a fetch Response a widget needs.
  const toResponse = (value) => Object.freeze({
    ok: value.ok,
    status: value.status,
    url: value.url,
    contentType: value.contentType,
    cached: value.cached,
    stale: value.stale,
    dataUrl: value.encoding === 'dataUrl' ? value.body : null,
    text: () => Promise.resolve(value.body),
    json: () => new Promise((resolve) => resolve(JSON.parse(value.body))),
  });

  window.pk = Object.freeze({
    get: (scope) => request('get', { scope }),
    subscribe(scope, callback) {
      if (typeof callback !== 'function') return () => {};
      let set = subscribers.get(scope);
      if (!set) subscribers.set(scope, (set = new Set()));
      set.add(callback);
      request('subscribe', { scope }).catch((err) => console.error(err));
      return () => set.delete(callback);
    },
    action: (name, arg) => request('action', { name, arg }),
    // Made by PolyKit, not by this frame: https GET to approved domains only.
    fetch(url, options) {
      const method = String(options?.method || 'GET').toUpperCase();
      if (method !== 'GET' || options?.body !== undefined || options?.headers !== undefined) {
        return Promise.reject(new TypeError('pk.fetch only sends GET requests, without a body or headers'));
      }
      return request('fetch', { url: String(url), method }).then(toResponse);
    },
    onRefresh(callback) {
      refreshListeners.add(callback);
      return () => refreshListeners.delete(callback);
    },
    onThemeChange(callback) {
      themeListeners.add(callback);
      return () => themeListeners.delete(callback);
    },
    get theme() { return theme; },
    get size() { return { width: window.innerWidth, height: window.innerHeight }; },
  });

  send({ type: 'ready' });
  setInterval(() => send({ type: 'heartbeat' }), 1000);
}

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function buildWidgetDocument({ html, title = 'Widget', theme = 'dark', fontCss = '' }) {
  return [
    '<!DOCTYPE html>',
    `<html lang="en" data-theme="${theme === 'light' ? 'light' : 'dark'}">`,
    '<head>',
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${WIDGET_CSP}">`,
    `<title>${escapeHtml(title)}</title>`,
    `<style>${fontCss}${BASE_CSS}</style>`,
    `<script>(${shimSource.toString()})();</script>`,
    '</head>',
    '<body>',
    // Checked again here in case a stored package was edited outside the validator.
    NESTED_FRAME_RE.test(String(html || '')) ? '<p class="pk-muted">This widget uses frames, which are not allowed.</p>' : String(html || ''),
    '</body>',
    '</html>',
  ].join('\n');
}

module.exports = { buildWidgetDocument, WIDGET_CSP };
