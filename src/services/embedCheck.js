'use strict';

// Before a Web page widget is saved: does the site allow being shown inside another app? Reads the
// response headers of one GET (the body is not read) and follows redirects. A network problem answers
// "unknown", never "refused", so the form only warns when the site itself said no.
const { validateFrameUrl } = require('../shared/frameUrl');
const { frameRefusal } = require('../shared/webEmbed');

const TIMEOUT_MS = 6000;

function createEmbedChecker({ fetch, timeoutMs = TIMEOUT_MS } = {}) {
  if (typeof fetch !== 'function') throw new Error('createEmbedChecker: fetch required');

  /** { embeddable: true | false | null, reason?, finalUrl? } */
  return async function checkEmbed(url) {
    const checked = validateFrameUrl(url);
    if (!checked.ok) return { embeddable: null, message: checked.message };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(checked.url, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: { Accept: 'text/html,application/xhtml+xml' },
      });
      const finalUrl = res.url || checked.url;
      try {
        res.body?.cancel?.();
      } catch {
        // the body is not needed
      }
      if (!validateFrameUrl(finalUrl).ok) return { embeddable: null, finalUrl };
      const reason = frameRefusal(res.headers);
      return reason ? { embeddable: false, reason, finalUrl } : { embeddable: true, finalUrl, status: res.status };
    } catch {
      return { embeddable: null };
    } finally {
      clearTimeout(timer);
    }
  };
}

module.exports = { createEmbedChecker };
