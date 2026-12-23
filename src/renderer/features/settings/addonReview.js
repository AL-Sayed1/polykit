// The question PolyKit asks before installing any addon, whichever way it arrives (a file picked in Settings, a file
// opened from the computer, or an official addon): what it is, what its addon.json says it adds, and a warning.
// Takes the summary made by src/services/addonSummary.js. Also asks before updates that reach more than the installed
// version, and draws an addon's logo for other lists.
(function attachPolyKitAddonReview(pkRoot) {
  'use strict';

  const WARNING = 'Only install addons you trust. An addon runs with the same access as PolyKit.';
  const PUZZLE = 'M9 4a2 2 0 1 1 4 0h4v4a2 2 0 1 1 0 4v6h-4a2 2 0 1 0-4 0H5v-4a2 2 0 1 0 0-4V8h4z';

  const make = (tag, className, text) => {
    const node = pkRoot.document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };

  /** The logo as an <img>, or a plain puzzle piece for an addon without one. */
  function logo(src) {
    if (src && /^data:image\/png;base64,/.test(src)) {
      const img = make('img', 'pk-addon-logo');
      img.src = src;
      img.alt = '';
      return img;
    }
    const box = make('span', 'pk-addon-logo pk-addon-logo-none');
    box.setAttribute('aria-hidden', 'true');
    box.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="${PUZZLE}"/></svg>`;
    return box;
  }

  function factList(facts) {
    const list = make('ul', 'pk-addon-facts');
    for (const fact of facts || []) {
      const item = make('li');
      if (fact.tone) item.dataset.tone = fact.tone;
      item.appendChild(make('strong', '', fact.title));
      if (fact.detail) item.appendChild(make('span', '', fact.detail));
      list.appendChild(item);
    }
    return list;
  }

  function body(addon) {
    const root = make('div', 'pk-addon-review');
    const head = make('div', 'pk-addon-review-head');
    const who = make('div', 'pk-addon-review-who');
    who.appendChild(make('strong', '', addon.name));
    who.appendChild(make('span', 'pk-addon-by', addon.author ? `By ${addon.author} · ${addon.id}` : addon.id));
    head.append(logo(addon.logo), who);
    root.appendChild(head);
    if (addon.description) root.appendChild(make('p', 'pk-addon-review-desc', addon.description));
    root.appendChild(make('h3', 'pk-addon-review-label', 'What it adds and can reach'));
    root.appendChild(factList(addon.facts));
    root.appendChild(make('p', 'pk-addon-trust', WARNING));
    root.appendChild(make('p', 'pk-addon-by', 'It starts the next time PolyKit opens.'));
    return root;
  }

  /** Resolves true only when the person chooses Install. */
  function open(addon) {
    if (!pkRoot.PolyKitSheet) return Promise.resolve(false);
    return pkRoot.PolyKitSheet.open({
      title: `Install ${[addon.name, addon.version].filter(Boolean).join(' ')}?`,
      body: body(addon),
      buttons: [
        { label: 'Cancel', value: false },
        { label: 'Install', value: true, primary: true },
      ],
    }).then(Boolean);
  }

  /** Asks once about updates ([{ addon, added }]) that add or reach something new. Resolves true to install them. */
  function openUpdates(updates) {
    if (!pkRoot.PolyKitSheet) return Promise.resolve(false);
    const root = make('div', 'pk-addon-review');
    for (const { addon, added } of updates) {
      const head = make('div', 'pk-addon-review-head');
      const who = make('div', 'pk-addon-review-who');
      who.appendChild(make('strong', '', `${addon.name} ${addon.version}`));
      who.appendChild(make('span', 'pk-addon-by', 'New in this version'));
      head.append(logo(addon.logo), who);
      root.append(head, factList(added));
    }
    root.appendChild(make('p', 'pk-addon-trust', WARNING));
    const one = updates.length === 1;
    return pkRoot.PolyKitSheet.open({
      title: one ? `${updates[0].addon.name} can do more than before` : 'These updates can do more than before',
      body: root,
      buttons: [
        { label: one ? 'Skip This Update' : 'Skip These', value: false },
        { label: one ? 'Update' : 'Update These', value: true, primary: true },
      ],
    }).then(Boolean);
  }

  const api = { open, openUpdates, logo, WARNING };
  pkRoot.PolyKitAddonReview = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
