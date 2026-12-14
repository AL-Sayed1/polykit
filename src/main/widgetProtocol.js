'use strict';

// Serves AI widgets from polykit-widget://w-<id>/. The page CSP forbids inline scripts, so widgets
// cannot use srcdoc; this scheme gives each document its own, stricter policy. Each widget is its own
// origin so Chromium runs it in its own process: one frozen widget cannot stall the others. It serves
// nothing but stored widgets the user approved. Electron objects are injected.
const fs = require('fs');
const path = require('path');
const { buildWidgetDocument, WIDGET_CSP } = require('./widgetDocument');

const SCHEME = 'polykit-widget';

// Registered by assetProtocol.registerAppSchemes (Electron accepts one registration call).
const WIDGET_PRIVILEGE = Object.freeze({ scheme: SCHEME, privileges: { standard: true, secure: true } });

function loadFonts(rootDir) {
  const faces = [
    ['Plus Jakarta Sans', 400, 'plus-jakarta-sans-400.woff2'],
    ['Plus Jakarta Sans', 600, 'plus-jakarta-sans-600.woff2'],
    ['JetBrains Mono', 500, 'jetbrains-mono-500.woff2'],
  ];
  return faces.map(([family, weight, file]) => {
    try {
      const data = fs.readFileSync(path.join(rootDir, 'assets', 'fonts', file)).toString('base64');
      return `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${data}) format('woff2');}`;
    } catch {
      return ''; // system fallback
    }
  }).join('');
}

function createWidgetResponder({ widgetStore, rootDir }) {
  let fontCss = null;
  const deny = (status, message) => new Response(message, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });

  return async function respond(request) {
    let url;
    try {
      url = new URL(request.url);
    } catch {
      return deny(400, 'Bad request');
    }
    const id = /^w-([a-z0-9][a-z0-9_-]{0,47})$/.exec(url.hostname)?.[1];
    if (!id || (url.pathname !== '/' && url.pathname !== '')) return deny(404, 'Not found');
    let record = null;
    try {
      record = widgetStore.get(id);
    } catch {
      record = null;
    }
    if (!record) return deny(404, 'Not found');
    if (!record.approved) return deny(403, 'Widget is waiting for approval');
    if (fontCss === null) fontCss = loadFonts(rootDir);
    const theme = url.searchParams.get('theme') === 'light' ? 'light' : 'dark';
    return new Response(buildWidgetDocument({ html: record.html, title: record.title, theme, fontCss }), {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': `${WIDGET_CSP}; sandbox allow-scripts`,
        'x-dns-prefetch-control': 'off',
        'referrer-policy': 'no-referrer',
        'cache-control': 'no-store',
      },
    });
  };
}

function handleWidgetProtocol({ protocol, widgetStore, rootDir }) {
  protocol?.handle?.(SCHEME, createWidgetResponder({ widgetStore, rootDir }));
}

module.exports = { SCHEME, WIDGET_PRIVILEGE, handleWidgetProtocol, createWidgetResponder };
