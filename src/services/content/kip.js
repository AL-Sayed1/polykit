'use strict';

// The content API's `kip` (desktop app only): what Kip has earned and how he looks, for carrying him to another copy
// of PolyKit. Part of createContentApi (api.js), with the same rules.
const LOOK_FIELDS = Object.freeze(['phosphorTheme', 'shell', 'place', 'tape', 'windowScene', 'accessories', 'away', 'secrets', 'seen', 'at']);

const plain = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);

function createKipApi({ stores, prepare, read, write }) {
  return {
    /**
     * { earned, look }. `earned` is a table (src/shared/kipXp.js) of everything Kip earned, here and elsewhere, or null
     * while there is none. `look` is what the person picked for him, with `at`, when; null when they never did.
     */
    read() {
      read();
      const { custom, art, earned } = stores.companion().shared();
      const look = Object.fromEntries(LOOK_FIELDS.filter((f) => custom?.[f] !== undefined).map((f) => [f, structuredClone(custom[f])]));
      if (art) look.art = art;
      return { earned, look: Object.keys(look).length ? look : null };
    },
    /**
     * Adds what was earned elsewhere (a table), which never takes any XP away or counts it twice, and puts on a look.
     * With `replace` the table takes the place of everything earned here.
     */
    async write({ earned, look } = {}, { replace = false } = {}) {
      await prepare('write');
      if (earned !== undefined && !plain(earned)) throw new Error('earned must be a table from kip.read()');
      if (look !== undefined && !plain(look)) throw new Error('look must be an object');
      const { art, ...custom } = look || {};
      return write(() => {
        stores.companion().bring({
          earned,
          replace,
          custom: look && Object.fromEntries(LOOK_FIELDS.filter((f) => custom[f] !== undefined).map((f) => [f, custom[f]])),
          art: look && String(art || ''),
        });
        return { success: true };
      });
    },
    /** For a copy of a data folder that goes on beside the one it came from: what each earns from now on adds up. */
    async renew() {
      await prepare('write');
      return write(() => { stores.companion().renew(); return { success: true }; });
    },
  };
}

module.exports = { createKipApi, LOOK_FIELDS };
