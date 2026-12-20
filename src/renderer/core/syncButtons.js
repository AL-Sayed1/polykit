// A button marked data-offline-sync="<course id>" shows that course's offline sync: it fills with green as the files
// arrive and is put back when the sync ends. The sync itself runs in the main process, so a page drawn again (after
// navigating away and back) picks the progress up. Addons use the attribute too.
(function attachPolyKitSyncButtons(root) {
  'use strict';
  const vault = root.polykit?.vault;
  const doc = root.document;
  if (!vault?.onProgress || !doc) return;

  const SELECTOR = '[data-offline-sync]';
  const jobs = new Map();
  const idle = new WeakMap(); // button -> what it showed before

  function paint(button) {
    const job = jobs.get(button.dataset.offlineSync);
    if (!job) {
      const before = idle.get(button);
      if (!before) return;
      idle.delete(button);
      button.replaceChildren(...before.nodes);
      button.disabled = false;
      button.style.minWidth = '';
      button.style.removeProperty('--pk-progress');
      button.classList.remove('is-syncing');
      button.removeAttribute('aria-busy');
      return;
    }
    if (!idle.has(button)) {
      if (button.offsetWidth) button.style.minWidth = `${button.offsetWidth}px`;
      idle.set(button, { nodes: [...button.childNodes] });
      button.classList.add('is-syncing');
      button.setAttribute('aria-busy', 'true');
    }
    button.disabled = true;
    button.style.setProperty('--pk-progress', `${job.percent}%`);
    const label = job.total ? `Syncing ${job.percent}%` : 'Preparing…';
    if (button.textContent !== label) button.textContent = label;
    button.title = job.total ? `${job.done} of ${job.total} files` : '';
  }

  const paintAll = (within) => {
    if (within.matches?.(SELECTOR)) paint(within);
    within.querySelectorAll?.(SELECTOR).forEach(paint);
  };

  vault.onProgress((job) => {
    if (job.finished) jobs.delete(job.courseId);
    else jobs.set(job.courseId, job);
    paintAll(doc);
  });

  // Buttons drawn while a sync runs.
  new root.MutationObserver((records) => {
    if (!jobs.size) return;
    for (const record of records) for (const node of record.addedNodes) if (node.nodeType === 1) paintAll(node);
  }).observe(doc.documentElement, { childList: true, subtree: true });

  // Syncs already running when the window loads.
  vault.status().then((status) => {
    for (const job of Object.values(status?.syncing || {})) if (!jobs.has(job.courseId)) jobs.set(job.courseId, job);
    paintAll(doc);
  }, (err) => console.warn('[sync] could not read the running syncs', err));
})(typeof window !== 'undefined' ? window : globalThis);
