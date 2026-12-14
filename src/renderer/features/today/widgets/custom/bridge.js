// Host side of the AI widget bridge. The caller has already checked that the message came from the
// widget's own frame; this checks the channel, the shape, the rate and the user's approval.
// (pk.fetch is checked again in the main process, which makes the request.)
(function attachPolyKitWidgetBridge(global) {
  'use strict';

  const RATE_LIMIT = 20; // requests per second
  const FLOOD_LIMIT = 200; // messages of any kind per second before the widget is stopped
  const MAX_FETCHES = 6; // requests in progress at once
  const TYPES = new Set(['ready', 'heartbeat', 'get', 'subscribe', 'action', 'fetch']);
  const packageRules = () => global.PolyKitWidgetPackage || require('../../../../../shared/widgetPackage');

  function isValid(msg, channel) {
    if (!msg || typeof msg !== 'object' || msg.pk !== 1 || msg.c !== channel || !TYPES.has(msg.type)) return false;
    if (msg.type === 'ready' || msg.type === 'heartbeat') return true;
    if (!Number.isInteger(msg.id) || msg.id < 0) return false;
    if (msg.type === 'fetch') return typeof msg.url === 'string' && msg.url.length <= 2048;
    if (msg.type === 'action') {
      const argOk = msg.arg === undefined || msg.arg === null || typeof msg.arg === 'number'
        || (typeof msg.arg === 'string' && msg.arg.length <= 2000);
      return typeof msg.name === 'string' && msg.name.length <= 2100 && argOk;
    }
    return typeof msg.scope === 'string' && msg.scope.length <= 40;
  }

  function createBridge({
    channel, scopes = [], actions = [], domains = [], getData, runAction, fetchUrl, post, onReady, onBeat, onFlood, now = Date.now,
  } = {}) {
    let fetching = 0;
    const subscriptions = new Map(); // scope -> last JSON sent
    let windowStart = 0;
    let count = 0;
    let floodStart = 0;
    let floodCount = 0;
    let flooded = false;

    // A widget spamming messages would starve the app, and forged heartbeats would hide it.
    function isFlooding() {
      if (flooded) return true;
      const t = now();
      if (t - floodStart >= 1000) {
        floodStart = t;
        floodCount = 0;
      }
      floodCount += 1;
      if (floodCount <= FLOOD_LIMIT) return false;
      flooded = true;
      onFlood?.();
      return true;
    }

    const send = (message) => post({ pk: 1, c: channel, ...message });
    const reply = (id, ok, value, error) => send({ type: 'response', id, ok, value, error });

    function overLimit() {
      const t = now();
      if (t - windowStart >= 1000) {
        windowStart = t;
        count = 0;
      }
      count += 1;
      return count > RATE_LIMIT;
    }

    async function read(scope) {
      if (!scopes.includes(scope)) throw new Error(`Scope "${scope}" was not approved for this widget`);
      return getData(scope);
    }

    async function proxyFetch(msg) {
      if (msg.method !== 'GET' || msg.body !== undefined || msg.headers !== undefined) {
        throw new Error('pk.fetch only sends GET requests, without a body or headers');
      }
      const checked = packageRules().checkFetchUrl(msg.url, domains);
      if (!checked.ok) throw new Error(checked.message);
      if (fetching >= MAX_FETCHES) throw new Error('Too many requests at once');
      fetching += 1;
      try {
        return await fetchUrl(checked.url);
      } finally {
        fetching -= 1;
      }
    }

    /** Resolves to false for messages that are not for this bridge. */
    async function handle(msg) {
      if (isFlooding() || !isValid(msg, channel)) return false;
      onBeat?.();
      if (msg.type === 'heartbeat') return true;
      if (msg.type === 'ready') {
        onReady?.();
        return true;
      }
      if (overLimit()) {
        reply(msg.id, false, null, 'Too many requests');
        return true;
      }
      try {
        if (msg.type === 'fetch') {
          reply(msg.id, true, await proxyFetch(msg));
        } else if (msg.type === 'action') {
          let name = msg.name;
          let arg = msg.arg;
          const colon = name.indexOf(':');
          if (colon > 0) {
            arg = name.slice(colon + 1);
            name = name.slice(0, colon);
          }
          if (!actions.includes(name)) throw new Error(`Action "${name}" was not approved for this widget`);
          reply(msg.id, true, await runAction(name, arg));
        } else {
          const value = await read(msg.scope);
          if (msg.type === 'subscribe') {
            subscriptions.set(msg.scope, JSON.stringify(value));
            send({ type: 'data', scope: msg.scope, value });
            reply(msg.id, true, null);
          } else reply(msg.id, true, value);
        }
      } catch (err) {
        reply(msg.id, false, null, err.message);
      }
      return true;
    }

    /** Sends subscribed scopes that changed (all of them when `force`). */
    async function push(force = false) {
      for (const [scope, last] of subscriptions) {
        let value;
        try {
          value = await getData(scope);
        } catch {
          continue;
        }
        const json = JSON.stringify(value);
        if (!force && json === last) continue;
        subscriptions.set(scope, json);
        send({ type: 'data', scope, value });
      }
    }

    return { handle, push, send, subscribedScopes: () => [...subscriptions.keys()] };
  }

  const api = { createBridge, RATE_LIMIT, FLOOD_LIMIT };
  global.PolyKitWidgetBridge = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
