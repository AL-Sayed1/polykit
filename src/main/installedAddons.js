'use strict';

// api.addons: what an addon may know of the addons beside it, for one that sets up another computer the same way. It
// can look, open the store, and hand over saved data. Getting, switching and removing addons stays with the person.
const ID_RE = /^[a-z][a-z0-9-]{1,39}$/;

/** `list` is addonHost.list; `side()` is the store's part (addonStore.js, `side`), or null before there is one. */
function installedAddonsApi({ list, side, listeners, cleanups, putData = null, placed = null, loadData = null, joinData = null, newcomers = null, use = null }) {
  const listen = (name, group, fn) => {
    if (typeof fn !== 'function') throw new Error(`addons.${name} needs a function`);
    group.add(fn);
    const off = () => group.delete(fn);
    cleanups.push(off);
    return off;
  };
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
    /** What putData has put in place since this was last asked, also at PolyKit's start: fn([{ id, part, name, mark }]). */
    placed(fn) {
      if (typeof fn !== 'function') throw new Error('addons.placed needs a function');
      placed(fn);
    },
    /** Two versions of an addon's saved data as one, the way that addon says (its join.js, addonJoin.js). */
    async joinData(id, items) {
      if (!ID_RE.test(String(id))) throw new Error('addons.joinData needs an addon id');
      return joinData(String(id), items);
    },
    /** Whether something of the addon fills the window now (api.stage), and when that begins and ends. */
    inUse: (id) => use.open.has(String(id)),
    onUse: (fn) => listen('onUse', use.listeners, fn),
    /** Runs fn(id) when an addon is about to read its saved data and wants the newest there is (api.data.newest). */
    onWanted: (fn) => listen('onWanted', use.wanted, fn),
    /** Loads the window again when data waits for that; the person comes back to where they were. */
    loadData: () => Boolean(loadData()),
    /** Runs fn(id) after an addon was installed and before it starts for the first time; PolyKit waits for it a while. */
    beforeFirstStart(fn) {
      return listen('beforeFirstStart', newcomers, fn);
    },
    onChange(fn) {
      return listen('onChange', listeners, fn);
    },
  };
}

module.exports = { installedAddonsApi };
