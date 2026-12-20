// The Decks sidebar's course and tag filters, tucked behind the button beside the search box. hub.js reads the two
// selects as before; this file fills them, opens and closes their panel and counts the filters that are on.
(function attachPolyKitDeckFilters(root) {
  'use strict';
  const $ = (id) => root.document.getElementById(id);
  const selects = () => [$('study-course-filter'), $('study-tag-filter')].filter(Boolean);

  /** Shows on the button how many filters are on, so a hidden filter is never a surprise. */
  function sync() {
    const on = selects().filter((s) => s.value).length;
    const button = $('btn-study-filters');
    const badge = $('study-filter-count');
    if (!button || !badge) return;
    button.classList.toggle('is-active', on > 0);
    button.setAttribute('aria-label', on ? `Filter decks (${on} on)` : 'Filter decks by course or tag');
    badge.textContent = on ? String(on) : '';
    badge.classList.toggle('hidden', !on);
    $('btn-study-filters-reset')?.classList.toggle('hidden', !on);
  }

  function fill(select, first, values, label) {
    if (!select) return;
    const previous = select.value;
    const option = (value, text) => Object.assign(root.document.createElement('option'), { value, textContent: text });
    select.replaceChildren(option('', first), ...values.map((value) => option(value, label(value))));
    select.value = values.includes(previous) ? previous : '';
  }

  /** Offers the courses and tags the decks have now, keeping what is picked. */
  function populate(decks, stats) {
    const codes = [...new Set(decks.map((d) => String(d.courseCode || 'GENERAL').toUpperCase()))].sort();
    fill($('study-course-filter'), `All Courses (${decks.length})`, codes, (code) => code);
    const tags = [...(stats?.tags?.length ? stats.tags : new Set(decks.flatMap((d) => (Array.isArray(d.tags) ? d.tags : []))))].sort();
    fill($('study-tag-filter'), 'All Tags', tags, (tag) => `#${tag}`);
    sync();
  }

  function setOpen(open) {
    const panel = $('study-deck-filters');
    const button = $('btn-study-filters');
    if (!panel || !button) return;
    panel.classList.toggle('hidden', !open);
    button.setAttribute('aria-expanded', String(open));
    if (open) selects()[0]?.focus();
  }

  /** `onChange` redraws the deck list. */
  function bind(onChange) {
    const button = $('btn-study-filters');
    const panel = $('study-deck-filters');
    if (!button || !panel) return;
    const changed = () => {
      sync();
      onChange();
    };
    button.addEventListener('click', () => setOpen(panel.classList.contains('hidden')));
    for (const select of selects()) select.addEventListener('change', changed);
    $('btn-study-filters-reset')?.addEventListener('click', () => {
      for (const select of selects()) select.value = '';
      changed();
      button.focus();
    });
    const inside = (node) => panel.contains(node) || button.contains(node);
    root.document.addEventListener('pointerdown', (e) => {
      if (!panel.classList.contains('hidden') && !inside(e.target)) setOpen(false);
    });
    root.document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || panel.classList.contains('hidden') || !inside(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      button.focus();
    }, true);
  }

  root.PolyKitDeckFilters = { bind, populate, sync };
})(typeof window !== 'undefined' ? window : globalThis);
