// Which web pages may be embedded as a Today widget (UMD, pure). Used by the main process (approval and
// request guard) and by the renderer (form errors).
(function attachPolyKitFrameUrl(global) {
  'use strict';

  const MAX_URL = 2000;

  // Loopback, private, link-local and carrier-grade NAT ranges, in any IPv4 or IPv6 literal form.
  function isLocalHost(hostname) {
    const host = hostname.toLowerCase().replace(/\.$/, '');
    if (!host.includes('.') && !host.includes(':')) return true; // localhost, intranet names
    if (/\.(localhost|local|internal|lan|home|corp)$/.test(host)) return true;
    if (host.startsWith('[')) return true; // IPv6 literals are never needed for a widget
    return /^\d{1,3}(\.\d{1,3}){3}$/.test(host);
  }

  /** { ok: true, url, origin } or { ok: false, message }. */
  function validateFrameUrl(input) {
    const raw = String(input ?? '').trim();
    const fail = (message) => ({ ok: false, message });
    if (!raw || raw.length > MAX_URL) return fail('Enter a web address.');
    let url;
    try {
      url = new URL(raw);
    } catch {
      return fail('That is not a valid web address.');
    }
    if (url.protocol !== 'https:') return fail('Only https:// addresses can be embedded.');
    if (url.username || url.password) return fail('Addresses containing a username or password are not allowed.');
    if (isLocalHost(url.hostname)) return fail('Local network and IP addresses cannot be embedded.');
    return { ok: true, url: url.href, origin: url.origin };
  }

  const api = { validateFrameUrl };
  global.PolyKitFrameUrl = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
