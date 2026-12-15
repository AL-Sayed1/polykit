// Approval card shown inside an unapproved AI widget's own slot: what it asks for, its code on demand,
// Approve and Remove. No widget code runs until Approve is pressed.
(function attachPolyKitWidgetConsent(global) {
  'use strict';

  const SCOPE_LABELS = {
    deadlines: 'Deadlines',
    assignments: 'Assignments',
    timetable: 'Timetable',
    tasks: 'Tasks',
    'decks.stats': 'Study deck stats',
    'study.today': 'Study progress',
    pomodoro: 'Pomodoro timer',
    kip: 'Kip’s level',
    courses: 'Course list',
    grades: 'Grades',
  };
  const ACTION_LABELS = {
    navigate: 'Open PolyKit pages',
    'open-deck': 'Open study decks',
    'open-task': 'Open tasks',
    'open-course': 'Open courses',
    'start-pomodoro': 'Start a timer (asks first)',
    'open-url': 'Open web links (asks first)',
  };

  const el = (doc, tag, className, text) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  function pillRow(doc, heading, items) {
    if (!items.length) return null;
    const row = el(doc, 'div', 'pk-consent-row');
    row.appendChild(el(doc, 'span', 'pk-consent-heading', heading));
    for (const { text, sensitive } of items) row.appendChild(el(doc, 'span', sensitive ? 'pk-consent-pill is-sensitive' : 'pk-consent-pill', text));
    return row;
  }

  const joinWords = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

  /** { signal, onAllow(shareData), onDelete(), loadSource() -> Promise<string|null> } */
  function render(container, record, { onAllow, onDelete, loadSource, signal }) {
    const doc = container.ownerDocument;
    const card = el(doc, 'div', 'pk-consent');

    // Shown while installing or re-approving only; a running widget carries no label.
    const head = el(doc, 'div', 'pk-consent-head');
    head.append(el(doc, 'span', 'pk-consent-title', record.title), el(doc, 'span', 'pk-ai-badge', record.source === 'shared' ? 'Shared widget' : 'AI widget'));
    card.appendChild(head);
    card.appendChild(el(doc, 'p', 'pk-consent-intro', record.description || 'It runs only after you approve it.'));

    const domains = record.allowedDomains || [];
    const shared = global.PolyKitWidgetPackage.sharedScopes(record);
    const labelFor = (s) => SCOPE_LABELS[s] || global.PolyKitAddonSlots?.widgetScope?.(s)?.label || s;
    const isSensitive = (s) => s === 'grades' || Boolean(global.PolyKitAddonSlots?.widgetScope?.(s)?.sensitive) || shared.includes(s);
    const rows = [
      pillRow(doc, 'Reads', (record.scopes || []).map((s) => ({ text: labelFor(s), sensitive: isSensitive(s) }))),
      pillRow(doc, 'Connects to', domains.map((d) => ({ text: d }))),
      pillRow(doc, 'Can', (record.actions || []).map((a) => ({ text: ACTION_LABELS[a] || a }))),
    ].filter(Boolean);
    if (rows.length) card.append(...rows);
    else card.appendChild(el(doc, 'p', 'pk-consent-intro', 'It asks for no data, websites or actions.'));

    const allow = el(doc, 'button', 'btn btn-primary btn-sm pk-consent-allow', 'Approve');
    allow.type = 'button';

    // Personal data and the internet together: a separate, explicit tick.
    let share = null;
    if (shared.length) {
      const label = el(doc, 'label', 'pk-consent-share');
      share = el(doc, 'input');
      share.type = 'checkbox';
      const what = joinWords(shared.map((s) => labelFor(s).toLowerCase()));
      label.append(share, el(doc, 'span', '', `This widget can send your ${what} to ${joinWords(domains)}. I allow that.`));
      card.appendChild(label);
      allow.disabled = true;
      share.addEventListener('change', () => { allow.disabled = !share.checked; }, { signal });
    }

    const details = el(doc, 'details', 'pk-consent-code');
    const pre = el(doc, 'pre', 'mono');
    details.append(el(doc, 'summary', '', 'View code'), pre);
    details.addEventListener('toggle', async () => {
      if (!details.open || pre.textContent) return;
      pre.textContent = (await loadSource?.()) || 'The code could not be loaded.';
    }, { signal });
    card.appendChild(details);

    const row = el(doc, 'div', 'pk-consent-actions');
    const remove = el(doc, 'button', 'btn btn-ghost btn-sm pk-consent-remove', 'Remove');
    remove.type = 'button';
    allow.addEventListener('click', () => onAllow(Boolean(share?.checked)), { signal });
    remove.addEventListener('click', onDelete, { signal });
    row.append(allow, remove);
    card.appendChild(row);
    container.replaceChildren(card);
  }

  const api = { render, SCOPE_LABELS, ACTION_LABELS };
  global.PolyKitWidgetConsent = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
