'use strict';

// `pk.fetch` for AI widgets: the only network access a widget has, made here on its behalf. Public
// https GET requests to the domains the user approved for that widget, with no cookies, credentials,
// custom headers or bodies. The address is resolved and checked first and the connection is pinned to
// it, so a hostname cannot be pointed at this computer or the local network.
const https = require('node:https');
const dns = require('node:dns');
const net = require('node:net');
const zlib = require('node:zlib');
const widgetPackage = require('../shared/widgetPackage');

const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 10000;
const MAX_REDIRECTS = 3;
const CACHE_MS = 60 * 1000; // identical requests inside a minute are answered from memory
const STALE_MS = 24 * 60 * 60 * 1000; // an older copy is better than nothing when a request fails
const CACHE_MAX_BYTES = 16 * 1024 * 1024;
// Network requests only (cache hits are free). A widget refreshing a few URLs every minute stays well inside.
const LIMITS = Object.freeze({ perMinute: 30, perHour: 600, totalPerMinute: 90 });

const IMAGE_TYPE_RE = /^image\/(png|jpeg|gif|webp)$/;
const TEXT_TYPE_RE = /^(text\/[\w.+-]+|application\/([\w.-]+\+)?(json|xml)|application\/(javascript|x-ndjson|csv)|image\/svg\+xml)$/;

// Everything that is not the public internet.
const blocked4 = new net.BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) blocked4.addSubnet(address, prefix, 'ipv4');
// For IPv6 only global unicast (2000::/3) is allowed, minus documentation and tunnelling ranges.
const global6 = new net.BlockList();
global6.addSubnet('2000::', 3, 'ipv6');
const blocked6 = new net.BlockList();
for (const [address, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) blocked6.addSubnet(address, prefix, 'ipv6');

function isPublicAddress(address) {
  const family = net.isIP(address);
  if (family === 4) return !blocked4.check(address, 'ipv4');
  if (family === 6) return global6.check(address, 'ipv6') && !blocked6.check(address, 'ipv6');
  return false;
}

// Replaceable by the test harness; production always uses the system resolver and Node's https.
const defaults = {
  resolve: (host) => dns.promises.lookup(host, { all: true, verbatim: true }),
  request: (url, options, onResponse) => https.request(url, options, onResponse),
};

class Refused extends Error {}

function decode(buffer, encoding) {
  const options = { maxOutputLength: MAX_BYTES };
  if (!encoding || encoding === 'identity') return buffer;
  if (encoding === 'gzip') return zlib.gunzipSync(buffer, options);
  if (encoding === 'deflate') return zlib.inflateSync(buffer, options);
  if (encoding === 'br') return zlib.brotliDecompressSync(buffer, options);
  throw new Refused('The server used an unsupported compression');
}

class WidgetFetcher {
  constructor({ widgetStore, resolve, request, now = Date.now, timeoutMs = TIMEOUT_MS } = {}) {
    if (!widgetStore) throw new Error('WidgetFetcher: widgetStore required');
    this.widgetStore = widgetStore;
    this.resolve = resolve || ((host) => defaults.resolve(host));
    this.request = request || ((...args) => defaults.request(...args));
    this.now = now;
    this.timeoutMs = timeoutMs;
    this.cache = new Map(); // widget id + URL -> { at, bytes, result }
    this.inFlight = new Map();
    this.history = []; // { at, widgetId } of recent network requests
  }

  /** { success: true, status, ok, url, contentType, encoding, body, cached, stale } or { success: false, message }. */
  async fetch(widgetId, url) {
    try {
      // Read from disk on every call, so removing a widget or changing it takes effect at once.
      const record = this.widgetStore.get(widgetId);
      if (!record?.approved) throw new Refused('This widget is not approved');
      const domains = (record.approvedDomains || []).filter((d) => (record.allowedDomains || []).includes(d));
      const checked = widgetPackage.checkFetchUrl(url, domains);
      if (!checked.ok) throw new Refused(checked.message);

      const key = `${widgetId}\n${checked.url}`;
      const hit = this.cache.get(key);
      if (hit && this.now() - hit.at < CACHE_MS) return { ...hit.result, cached: true };
      if (!this.inFlight.has(key)) {
        this.inFlight.set(key, this._fresh(widgetId, key, checked.url, domains, hit).finally(() => this.inFlight.delete(key)));
      }
      return await this.inFlight.get(key);
    } catch (err) {
      return { success: false, message: err instanceof Refused ? err.message : 'The request failed' };
    }
  }

  async _fresh(widgetId, key, url, domains, old) {
    const fallback = () => (old && this.now() - old.at < STALE_MS ? { ...old.result, cached: true, stale: true } : null);
    try {
      this._countRequest(widgetId);
      const result = await this._get(url, domains, 0);
      this._remember(key, result);
      return result;
    } catch (err) {
      const copy = fallback();
      if (copy) return copy;
      throw err;
    }
  }

  _countRequest(widgetId) {
    const t = this.now();
    this.history = this.history.filter((h) => t - h.at < 60 * 60 * 1000);
    const mine = this.history.filter((h) => h.widgetId === widgetId);
    const lastMinute = (list) => list.filter((h) => t - h.at < 60 * 1000).length;
    if (lastMinute(mine) >= LIMITS.perMinute || mine.length >= LIMITS.perHour || lastMinute(this.history) >= LIMITS.totalPerMinute) {
      throw new Refused('Too many requests; try again in a minute');
    }
    this.history.push({ at: t, widgetId });
  }

  _remember(key, result) {
    this.cache.delete(key);
    this.cache.set(key, { at: this.now(), bytes: result.body.length, result });
    let total = [...this.cache.values()].reduce((sum, e) => sum + e.bytes, 0);
    for (const [oldKey, entry] of this.cache) {
      if (total <= CACHE_MAX_BYTES && this.cache.size <= 100) break;
      this.cache.delete(oldKey);
      total -= entry.bytes;
    }
  }

  /** One GET; each redirect is checked exactly like the first URL. */
  async _get(url, domains, redirects) {
    const checked = widgetPackage.checkFetchUrl(url, domains);
    if (!checked.ok) throw new Refused(checked.message);
    const addresses = await this.resolve(checked.host);
    if (!addresses?.length || !addresses.every((a) => isPublicAddress(a.address))) {
      throw new Refused(`"${checked.host}" points to a local or private address`);
    }
    const response = await this._send(checked.url, addresses);
    const { status, headers } = response;
    if ([301, 302, 303, 307, 308].includes(status) && headers.location) {
      if (redirects >= MAX_REDIRECTS) throw new Refused('Too many redirects');
      return this._get(new URL(headers.location, checked.url).href, domains, redirects + 1);
    }
    const contentType = String(headers['content-type'] || 'text/plain').split(';')[0].trim().toLowerCase();
    const image = IMAGE_TYPE_RE.test(contentType);
    if (!image && !TEXT_TYPE_RE.test(contentType)) throw new Refused(`pk.fetch cannot return "${contentType}" content`);
    const bytes = decode(response.body, String(headers['content-encoding'] || '').trim().toLowerCase());
    return {
      success: true,
      status,
      ok: status >= 200 && status < 300,
      url: checked.url,
      contentType,
      encoding: image ? 'dataUrl' : 'text',
      body: image ? `data:${contentType};base64,${bytes.toString('base64')}` : bytes.toString('utf8'),
      cached: false,
      stale: false,
    };
  }

  _send(url, addresses) {
    return new Promise((resolve, reject) => {
      let timer = null;
      const done = (fn, value) => {
        clearTimeout(timer);
        fn(value);
      };
      const req = this.request(url, {
        method: 'GET',
        agent: false,
        // Connect to the address that was just checked, whatever DNS says a moment later.
        lookup: (_host, options, callback) => (options?.all
          ? callback(null, addresses)
          : callback(null, addresses[0].address, addresses[0].family)),
        headers: {
          'user-agent': 'PolyKit-Widget',
          accept: 'application/json, text/*;q=0.9, image/*;q=0.8, */*;q=0.5',
          'accept-encoding': 'gzip, deflate, br',
        },
      }, (res) => {
        const chunks = [];
        let size = 0;
        res.on('data', (chunk) => {
          size += chunk.length;
          if (size > MAX_BYTES) {
            done(reject, new Refused('The response is larger than 2 MB'));
            req.destroy();
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => done(resolve, { status: res.statusCode, headers: res.headers || {}, body: Buffer.concat(chunks) }));
        res.on('error', (err) => done(reject, err));
      });
      timer = setTimeout(() => {
        done(reject, new Refused('The request timed out'));
        req.destroy();
      }, this.timeoutMs);
      req.on('error', (err) => done(reject, err));
      req.end();
    });
  }
}

module.exports = { WidgetFetcher, isPublicAddress, defaults, MAX_BYTES, LIMITS, CACHE_MS };
