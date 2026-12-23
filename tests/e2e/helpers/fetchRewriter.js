'use strict';

/**
 * Transparent globalThis.fetch URL rewriter for PolyKit E2E tests.
 * Rewrites https://*.example.edu origins to local ephemeral http://127.0.0.1:<port>
 * mock servers and blocks any unexpected external network requests.
 */

const ACTIVE_SYMBOL = Symbol.for('polykit.fetchRewriter.active');

function normalizeRewriteMap(rewriteMap = {}) {
  const map = new Map();
  for (const [fromOrigin, toOrigin] of Object.entries(rewriteMap || {})) {
    if (!fromOrigin || !toOrigin) continue;
    const f = new URL(fromOrigin);
    const t = new URL(toOrigin);
    map.set(f.origin.toLowerCase(), t.origin);
  }
  return map;
}

function isLoopbackHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  return h === '127.0.0.1' || h === 'localhost' || h === '::1' || h === '[::1]';
}

function rewriteUrlWithMap(urlStr, rewriteMap, { blockExternal = true } = {}) {
  const map = rewriteMap instanceof Map ? rewriteMap : normalizeRewriteMap(rewriteMap);
  const parsed = new URL(String(urlStr));

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { rewritten: parsed.toString(), logicalUrl: parsed.toString(), wasRewritten: false };
  }

  const originKey = parsed.origin.toLowerCase();
  if (map.has(originKey)) {
    const targetOrigin = map.get(originKey);
    const rewritten = `${targetOrigin}${parsed.pathname}${parsed.search}${parsed.hash}`;
    return {
      rewritten,
      logicalUrl: parsed.toString(),
      logicalOrigin: parsed.origin,
      logicalHost: parsed.host,
      logicalProto: parsed.protocol.replace(':', ''),
      wasRewritten: true,
    };
  }

  if (isLoopbackHost(parsed.hostname)) {
    return {
      rewritten: parsed.toString(),
      logicalUrl: parsed.toString(),
      logicalHost: parsed.host,
      logicalProto: parsed.protocol.replace(':', ''),
      wasRewritten: false,
    };
  }

  if (blockExternal) {
    throw new Error(`Blocked unmocked outbound request: ${parsed.toString()}`);
  }

  return { rewritten: parsed.toString(), logicalUrl: parsed.toString(), wasRewritten: false };
}

function installFetchRewriter(rewriteMap = {}, options = {}) {
  const blockExternal = options.blockExternal !== false;
  const map = normalizeRewriteMap(rewriteMap);
  const previousFetch = globalThis.fetch;

  if (typeof previousFetch !== 'function') {
    throw new Error('globalThis.fetch is unavailable in this runtime.');
  }

  async function performFetch(rawUrl, init = {}) {
    const redirectMode = init.redirect || 'follow';
    let currentUrl = String(rawUrl);
    let currentMethod = (init.method || 'GET').toUpperCase();
    let currentBody = init.body;
    const baseHeaders = new Headers(init.headers || {});

    const maxRedirects = 20;
    for (let hop = 0; hop <= maxRedirects; hop++) {
      const info = rewriteUrlWithMap(currentUrl, map, { blockExternal });
      const headers = new Headers(baseHeaders);
      if (info.wasRewritten) {
        headers.set('X-Forwarded-Host', info.logicalHost);
        headers.set('X-Forwarded-Proto', info.logicalProto);
      }

      const fetchOpts = {
        ...init,
        method: currentMethod,
        headers,
        redirect: 'manual',
      };
      if (currentBody !== undefined && currentMethod !== 'GET' && currentMethod !== 'HEAD') {
        fetchOpts.body = currentBody;
      } else {
        delete fetchOpts.body;
      }

      const res = await previousFetch(info.rewritten, fetchOpts);
      // The app sees the address it asked for, so its https checks work as they do for real.
      if (info.wasRewritten) Object.defineProperty(res, 'url', { value: info.logicalUrl });

      const isRedirect = res.status >= 300 && res.status < 400 && res.headers.has('location');
      if (!isRedirect) {
        return res;
      }

      if (redirectMode === 'manual') {
        return res;
      }
      if (redirectMode === 'error') {
        throw new TypeError(`Fetch redirect error for ${currentUrl}`);
      }

      // Follow redirect safely through rewriteUrlWithMap so logical https:// Location never escapes
      const loc = res.headers.get('location');
      // Drain body to prevent socket leaks
      try {
        await res.arrayBuffer();
      } catch {
        // ignore drain error
      }
      currentUrl = new URL(loc, info.logicalUrl).toString();
      if (res.status === 301 || res.status === 302 || res.status === 303) {
        if (currentMethod !== 'GET' && currentMethod !== 'HEAD') {
          currentMethod = 'GET';
          currentBody = undefined;
        }
      }
    }

    throw new TypeError(`Too many redirects while fetching ${rawUrl}`);
  }

  const wrappedFetch = async function polykitRewrittenFetch(input, init = {}) {
    if (input instanceof Request) {
      const mergedHeaders = new Headers(input.headers);
      if (init && init.headers) {
        new Headers(init.headers).forEach((v, k) => mergedHeaders.set(k, v));
      }
      let body = init && init.body !== undefined ? init.body : undefined;
      if (body === undefined && input.method !== 'GET' && input.method !== 'HEAD' && input.body) {
        body = await input.clone().arrayBuffer();
      }
      return performFetch(input.url, {
        method: (init && init.method) || input.method,
        headers: mergedHeaders,
        body,
        redirect: (init && init.redirect) || input.redirect,
        signal: (init && init.signal) || input.signal,
      });
    }

    const urlStr = input instanceof URL ? input.toString() : String(input);
    return performFetch(urlStr, init || {});
  };

  wrappedFetch[ACTIVE_SYMBOL] = true;
  globalThis.fetch = wrappedFetch;

  let restored = false;
  return function restoreFetchRewriter() {
    if (restored) return;
    restored = true;
    if (globalThis.fetch === wrappedFetch) {
      globalThis.fetch = previousFetch;
    }
  };
}

function isFetchRewriterInstalled() {
  return Boolean(globalThis.fetch && globalThis.fetch[ACTIVE_SYMBOL]);
}

module.exports = {
  installFetchRewriter,
  rewriteUrlWithMap,
  isFetchRewriterInstalled,
};
