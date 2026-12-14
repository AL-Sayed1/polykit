// What a student types into the Web page widget, turned into something that can actually be shown
// (UMD, pure). Adds https:// to bare addresses, turns share links into players, and reads the headers
// a site uses to refuse being shown inside other apps. Safety checks stay in frameUrl.js.
(function attachPolyKitWebEmbed(global) {
  'use strict';

  const SCHEME_RE = /^[a-z][a-z0-9+.-]*:\/\//i;
  const YT_ID_RE = /^[A-Za-z0-9_-]{6,20}$/;
  const SPOTIFY_TYPES = ['track', 'album', 'playlist', 'episode', 'show', 'artist'];

  /** "90", "90s", "1m30s", "1h2m3s" -> seconds, or 0. */
  function parseStart(value) {
    const raw = String(value || '').trim();
    if (/^\d+$/.test(raw)) return Number(raw);
    const m = raw.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
    if (!m || !raw) return 0;
    return (Number(m[1]) || 0) * 3600 + (Number(m[2]) || 0) * 60 + (Number(m[3]) || 0);
  }

  function youtube(url, host, parts) {
    let id = '';
    if (host === 'youtu.be') id = parts[0] || '';
    else if (url.pathname === '/watch') id = url.searchParams.get('v') || '';
    else if (['embed', 'shorts', 'live', 'v'].includes(parts[0])) id = parts[1] || '';
    const list = (url.searchParams.get('list') || '').replace(/[^A-Za-z0-9_-]/g, '');
    if (!YT_ID_RE.test(id)) {
      if (url.pathname === '/playlist' && list) {
        return { provider: 'YouTube', url: `https://www.youtube-nocookie.com/embed/videoseries?list=${list}` };
      }
      return null;
    }
    const params = new URLSearchParams({ rel: '0' });
    const start = parseStart(url.searchParams.get('t') || url.searchParams.get('start'));
    if (start) params.set('start', String(start));
    if (list) params.set('list', list);
    return { provider: 'YouTube', url: `https://www.youtube-nocookie.com/embed/${id}?${params}` };
  }

  function vimeo(url, host, parts) {
    if (host === 'player.vimeo.com') return null; // already a player
    const at = parts.findIndex((p) => /^\d{6,}$/.test(p));
    if (at < 0) return null;
    const next = parts[at + 1] || '';
    const hash = /^[a-f0-9]{6,}$/i.test(next) ? next : (url.searchParams.get('h') || '').replace(/[^a-f0-9]/gi, '');
    return { provider: 'Vimeo', url: `https://player.vimeo.com/video/${parts[at]}?${hash ? `h=${hash}&` : ''}dnt=1` };
  }

  function spotify(parts) {
    const rest = /^intl-[a-z]{2}/i.test(parts[0] || '') ? parts.slice(1) : parts;
    if (rest[0] === 'embed') return null;
    if (!SPOTIFY_TYPES.includes(rest[0]) || !/^[A-Za-z0-9]{10,40}$/.test(rest[1] || '')) return null;
    return { provider: 'Spotify', url: `https://open.spotify.com/embed/${rest[0]}/${rest[1]}` };
  }

  function google(url, parts) {
    const kind = parts[0];
    if (['document', 'spreadsheets', 'presentation'].includes(kind) && parts[1] === 'd' && parts[2]) {
      if (parts[2] === 'e') return null; // "Publish to the web" links already embed
      const label = { document: 'Google Docs', spreadsheets: 'Google Sheets', presentation: 'Google Slides' }[kind];
      return { provider: label, url: `https://docs.google.com/${kind}/d/${parts[2]}/preview` };
    }
    if (kind === 'forms' && parts.includes('viewform') && url.searchParams.get('embedded') !== 'true') {
      url.searchParams.set('embedded', 'true');
      return { provider: 'Google Forms', url: url.href };
    }
    return null;
  }

  /** A share link turned into the site's own embeddable player, or null. */
  function toEmbed(input) {
    let url;
    try {
      url = new URL(input);
    } catch {
      return null;
    }
    const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
    const parts = url.pathname.split('/').filter(Boolean);
    if (host === 'youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com') {
      if (host === 'youtube-nocookie.com' && parts[0] === 'embed') return null;
      return youtube(url, host, parts);
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') return vimeo(url, host, parts);
    if (host === 'open.spotify.com') return spotify(parts);
    if (host === 'docs.google.com') return google(url, parts);
    return null;
  }

  /**
   * What was typed -> { url (to show), link (the page itself, for Open in browser), changed, notes[], provider }.
   * Never validates; pass both to validateFrameUrl.
   * notes are short sentences for the form ("Added https://", "Turned the YouTube link into a player").
   */
  function prepare(input) {
    let raw = String(input ?? '').trim();
    const notes = [];
    if (!raw) return { url: '', link: '', changed: false, notes, provider: null };
    if (!SCHEME_RE.test(raw)) {
      raw = `https://${raw.replace(/^\/+/, '')}`;
      notes.push('Added https:// to the address.');
    } else if (/^http:\/\//i.test(raw)) {
      raw = `https://${raw.slice(7)}`;
      notes.push('Switched to the secure https:// address.');
    }
    const link = raw;
    const embed = toEmbed(raw);
    if (embed) {
      raw = embed.url;
      notes.push(`Turned the ${embed.provider} link into its player.`);
    }
    return { url: raw, link, changed: raw !== String(input ?? '').trim(), notes, provider: embed?.provider || null };
  }

  function headerValues(headers, name) {
    if (!headers) return [];
    const out = [];
    const want = name.toLowerCase();
    const entries = typeof headers.forEach === 'function' && typeof headers.get === 'function'
      ? (() => { const list = []; headers.forEach((v, k) => list.push([k, v])); return list; })()
      : Object.entries(headers);
    for (const [key, value] of entries) {
      if (String(key).toLowerCase() !== want) continue;
      for (const v of Array.isArray(value) ? value : [value]) if (v != null) out.push(String(v));
    }
    return out;
  }

  /**
   * Whether response headers forbid showing the page inside PolyKit:
   * 'csp' (Content-Security-Policy frame-ancestors), 'x-frame-options', or null.
   * PolyKit's own page is never one of a site's named ancestors, so only `*` lets it in.
   */
  function frameRefusal(headers) {
    let sawAncestors = false;
    for (const header of headerValues(headers, 'content-security-policy')) {
      for (const policy of header.split(',')) {
        const directive = policy.split(';').map((d) => d.trim()).find((d) => /^frame-ancestors(\s|$)/i.test(d));
        if (!directive) continue;
        sawAncestors = true;
        const sources = directive.split(/\s+/).slice(1).map((s) => s.toLowerCase());
        if (!sources.includes('*')) return 'csp';
      }
    }
    if (sawAncestors) return null; // frame-ancestors wins over X-Frame-Options
    const xfo = headerValues(headers, 'x-frame-options').join(',').toLowerCase();
    if (/\b(deny|sameorigin)\b/.test(xfo)) return 'x-frame-options';
    return null;
  }

  // Chromium's net errors that mean "the site refused to be framed".
  const REFUSED_ERRORS = Object.freeze([-27, -30]); // ERR_BLOCKED_BY_RESPONSE, ERR_BLOCKED_BY_CSP

  /** Same site for matching a failed frame load to a widget: hosts without www., m. */
  function sameSite(a, b) {
    const host = (u) => {
      try {
        return new URL(u).hostname.toLowerCase().replace(/^(www|m)\./, '');
      } catch {
        return '';
      }
    };
    const ha = host(a);
    return Boolean(ha) && ha === host(b);
  }

  const api = { prepare, toEmbed, parseStart, frameRefusal, sameSite, REFUSED_ERRORS };
  global.PolyKitWebEmbed = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
