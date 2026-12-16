'use strict';

// Downloads an official addon from its latest GitHub release, for one-click install. The file must match the SHA-256
// digest GitHub reports for it; src/main/addonHost.js then stages it like a file the user picked.
const crypto = require('crypto');
const Official = require('../shared/officialAddons');

const MAX_BYTES = 20 * 1024 * 1024;
const HEADERS = { 'User-Agent': 'PolyKit' };

async function downloadOfficialAddon(id, { fetchImpl = (...args) => globalThis.fetch(...args), timeoutMs = 60000 } = {}) {
  const addon = Official.find(String(id));
  if (!addon) throw new Error('That is not an official addon.');
  const get = async (url, headers = {}) => {
    const res = await fetchImpl(url, { headers: { ...HEADERS, ...headers }, signal: AbortSignal.timeout(timeoutMs) })
      .catch(() => null);
    if (!res?.ok) throw new Error(`Could not download ${addon.name}. Check your connection and try again.`);
    return res;
  };
  const release = await (await get(`https://api.github.com/repos/${addon.repo}/releases/latest`, { Accept: 'application/vnd.github+json' })).json();
  const asset = (release?.assets || []).find((a) => a?.name === addon.file);
  const url = String(asset?.browser_download_url || '');
  const digest = /^sha256:([0-9a-f]{64})$/i.exec(String(asset?.digest || ''));
  if (!url.startsWith(`https://github.com/${addon.repo}/releases/download/`) || !digest) {
    throw new Error(`The latest release of ${addon.name} has no file PolyKit can check.`);
  }
  if (Number(asset.size) > MAX_BYTES) throw new Error(`${addon.name} is larger than 20 MB.`);
  const bytes = Buffer.from(await (await get(url)).arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new Error(`${addon.name} is larger than 20 MB.`);
  if (crypto.createHash('sha256').update(bytes).digest('hex') !== digest[1].toLowerCase()) {
    throw new Error(`The download of ${addon.name} was damaged. Try again.`);
  }
  return bytes;
}

module.exports = { downloadOfficialAddon };
