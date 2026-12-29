'use strict';

// api.addons: what an addon may know of the addons beside it, for one that sets up another computer the same way. It
// can look, open the store, and hand over saved data. Getting, switching and removing addons stays with the person.
const ID_RE = /^[a-z][a-z0-9-]{1,39}$/;

/** `list` is addonHost.list; `side()` is the store's part (addonStore.js, `side`), or null before there is one. */
function installedAddonsApi({ list, side, listeners, cleanups, putData = null, loadData = null, newcomers = null }) {
  return {
    installed: () => list().filter((a) => a.version && !a.pendingInstall && !a.pendingRemoval).map((a) => ({
      id: a.id,
      name: a.name,
      version: a.version,
      on: a.enabled !== false,
      error: a.status === 'error' ? String(a.error || 'It could not start.') : '',
      repository: side()?.repositoryOf(a.source) || '',
    })),
    async find(id, repository = 'official') {
      if (!ID_RE.test(String(id))) throw new Error('addons.find needs an addon id');
      return (await side()?.find(String(id), String(repository))) || null;
    },
    show(id, repository = 'official') {
      if (!ID_RE.test(String(id))) throw new Error('addons.show needs an addon id');
      return Boolean(side()?.show(String(id), String(repository)));
    },
    /** Puts saved data in place of an addon's, at a moment it does not write its own (addonArrivals.js). */
    async putData(id, change) {
      if (!ID_RE.test(String(id))) throw new Error('addons.putData needs an addon id');
      return putData(String(id), change);
    },
    /** Loads the window again when data waits for that; the person comes back to where they were. */
    loadData: () => Boolean(loadData()),
    /** Runs fn(id) after an addon was installed and before it starts for the first time; PolyKit waits for it a while. */
    beforeFirstStart(fn) {
      if (typeof fn !== 'function') throw new Error('addons.beforeFirstStart needs a function');
      newcomers.add(fn);
      const off = () => newcomers.delete(fn);
      cleanups.push(off);
      return off;
    },
    onChange(fn) {
      if (typeof fn !== 'function') throw new Error('addons.onChange needs a function');
      listeners.add(fn);
      const off = () => listeners.delete(fn);
      cleanups.push(off);
      return off;
    },
  };
}

module.exports = { installedAddonsApi };
