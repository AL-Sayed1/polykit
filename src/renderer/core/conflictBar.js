// "Changed elsewhere": shown in a form whose item an AI tool or an addon changed while it was being edited, so the
// person chooses which version to keep. Nothing typed is touched until they do.
(function (root) {
  'use strict';

  /** Adds the bar at the top of `host` (one per host). Returns it. onLoad / onKeep run after it is removed. */
  function show(host, { message = 'Changed elsewhere while you were editing.', loadLabel = 'Load theirs', keepLabel = 'Keep mine', onLoad, onKeep } = {}) {
    const doc = host.ownerDocument;
    hide(host);
    const bar = doc.createElement('div');
    bar.className = 'pk-conflict-bar';
    bar.setAttribute('role', 'alert');
    const text = doc.createElement('span');
    text.textContent = message;
    bar.append(text);
    for (const [label, run] of [[loadLabel, onLoad], [keepLabel, onKeep]]) {
      if (!label) continue;
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'btn btn-sm';
      button.textContent = label;
      button.addEventListener('click', () => {
        bar.remove();
        run?.();
      });
      bar.append(button);
    }
    host.prepend(bar);
    return bar;
  }

  function hide(host) {
    host?.querySelector?.('.pk-conflict-bar')?.remove();
  }

  root.PolyKitConflictBar = { show, hide };
})(typeof window !== 'undefined' ? window : globalThis);
