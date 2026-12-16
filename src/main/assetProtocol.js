'use strict';

// Serves local files to the app page as polykit-asset://<root>/<path>, so the page CSP needs no `file:`.
// Only files inside the roots of fileConfinement.js with an allowed type are served; there is no
// directory listing. Electron objects are injected.
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const { ASSET_SCHEME } = require('./fileConfinement');
const { WIDGET_PRIVILEGE } = require('./widgetProtocol');

const ASSET_PRIVILEGE = Object.freeze({
  scheme: ASSET_SCHEME,
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
});

// Addon renderer files (src/main/addonHost.js serves them).
const ADDON_PRIVILEGE = Object.freeze({
  scheme: 'polykit-addon',
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true },
});

const MIME = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

/** Must run before app `ready`, and Electron allows only one call: every app scheme is listed here. */
function registerAppSchemes(protocol) {
  protocol?.registerSchemesAsPrivileged?.([WIDGET_PRIVILEGE, ASSET_PRIVILEGE, ADDON_PRIVILEGE]);
}

/** `bytes=a-b` as an inclusive [start, end], null for no range, false when it cannot be satisfied. */
function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header || ''));
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start <= end && start < size ? [start, end] : false;
}

function createAssetResponder({ confinement }) {
  const deny = (status) => new Response('Not found', { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });

  return async function respond(request) {
    // Embedded web pages have no business with local files.
    const from = request.headers?.get?.('origin') || request.headers?.get?.('referer') || '';
    if (/^https?:/i.test(from)) return deny(403);
    const method = request.method || 'GET';
    if (method !== 'GET' && method !== 'HEAD') return deny(405);
    const hit = confinement.resolveAssetUrl(request.url);
    const type = hit && MIME[path.extname(hit.file).toLowerCase()];
    if (!type) return deny(404);
    let size;
    try {
      const stat = fs.statSync(hit.file);
      if (!stat.isFile()) return deny(404);
      size = stat.size;
    } catch {
      return deny(404);
    }

    const range = parseRange(request.headers?.get?.('range'), size);
    if (range === false) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
    const [start, end] = range || [0, size - 1];
    const headers = {
      'content-type': type,
      'content-length': String(size ? end - start + 1 : 0),
      'accept-ranges': 'bytes',
      'x-content-type-options': 'nosniff',
      // Note attachments are named after their content; cached course files can change.
      'cache-control': hit.root === 'notes' ? 'private, max-age=31536000, immutable' : 'no-store',
      ...(range ? { 'content-range': `bytes ${start}-${end}/${size}` } : {}),
      // An SVG opened as a document must not run anything. (PDF keeps the built-in viewer.)
      ...(type === 'image/svg+xml' ? { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" } : {}),
    };
    const body = method === 'HEAD' || !size ? null : Readable.toWeb(fs.createReadStream(hit.file, { start, end }));
    return new Response(body, { status: range ? 206 : 200, headers });
  };
}

function handleAssetProtocol({ protocol, confinement }) {
  protocol?.handle?.(ASSET_SCHEME, createAssetResponder({ confinement }));
}

module.exports = { ASSET_PRIVILEGE, ADDON_PRIVILEGE, registerAppSchemes, handleAssetProtocol, createAssetResponder, parseRange };
