// Topbar buttons (UMD): buttons that addons add to the top bar beside Search, Pomodoro and Sync (api.topbar.addButton,
// core/addons.js). Each one is laid out like the built-in controls: a 30 px button with an icon and an optional short
// text, and the same hover card (title, keys, description). The addon decides when its button shows; core never
// shows, hides or places one on its own. Removing the addon removes its buttons (they carry data-addon).
(function attachPolyKitTopbarButtons(global) {
  'use strict';

  // The built-in controls a button can follow, by the name addons use for them.
  const ANCHORS = Object.freeze({ search: 'toolbar-search-wrap', pomodoro: 'toolbar-pomo-wrap', sync: 'toolbar-sync-wrap' });
  const TONES = Object.freeze(['neutral', 'accent', 'green']);
  // A small mark on the corner of a button, told apart by its shape: a turning ring, or an exclamation mark.
  const BADGES = Object.freeze(['busy', 'attention']);

  const doc = () => global.document;

  function cleanText(v, max) {
    return String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  }

  /** An svg from addon markup, without event handler attributes; null when it is not an svg. */
  function iconNode(markup) {
    if (typeof markup !== 'string' || !/^\s*<svg[\s>]/i.test(markup) || markup.length > 4000) return null;
    const tpl = doc().createElement('template');
    tpl.innerHTML = markup;
    const svg = tpl.content.querySelector('svg');
    if (!svg) return null;
    for (const node of [svg, ...svg.querySelectorAll('*')]) {
      for (const attr of [...node.attributes]) if (/^on/i.test(attr.name) || /^(href|xlink:href)$/i.test(attr.name)) node.removeAttribute(attr.name);
    }
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    return svg;
  }

  function shortcutLabel(actionId) {
    try {
      return global.PolyKitShortcutState?.label?.(actionId) || '';
    } catch {
      return '';
    }
  }

  function el(tag, className, text) {
    const node = doc().createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /** The last node a new button for `anchor` goes after: the anchor, or the addon buttons already after it. */
  function insertPoint(right, anchor) {
    const anchorEl = doc().getElementById(ANCHORS[anchor]);
    let at = anchorEl && anchorEl.parentNode === right ? anchorEl : null;
    if (!at) {
      // No such control on the page: before the window buttons, at the end of the bar's controls.
      const win = doc().getElementById('win-controls');
      return { parent: right, before: win && win.parentNode === right ? win : null };
    }
    while (at.nextElementSibling && at.nextElementSibling.dataset?.topbarAnchor === anchor) at = at.nextElementSibling;
    return { parent: right, before: at.nextElementSibling };
  }

  /**
   * Adds a button. def: { key, addonId, label, text?, title?, description?, icon?, tone?, badge?, after?, hidden?, shortcutId?,
   * onClick }. Returns a handle { key, element, setHidden(on), isHidden(), update(next), remove() }.
   */
  function add(def) {
    const right = doc()?.querySelector?.('.toolbar .toolbar-right');
    if (!right) throw new Error('This window has no top bar');
    if (right.querySelector(`[data-topbar-button="${def.key}"]`)) throw new Error(`The top bar already has a button called "${def.key}"`);
    const anchor = Object.prototype.hasOwnProperty.call(ANCHORS, def.after) ? def.after : 'sync';

    const wrap = el('div', 'toolbar-addon-wrap');
    wrap.dataset.addon = def.addonId;
    wrap.dataset.topbarButton = def.key;
    wrap.dataset.topbarAnchor = anchor;
    const btn = el('button', 'btn-toolbar-addon');
    btn.type = 'button';
    const card = el('div', 'toolbar-hover-card');
    card.setAttribute('role', 'tooltip');
    const head = el('div', 'toolbar-hover-head');
    const title = el('span', 'toolbar-hover-title');
    head.appendChild(title);
    const desc = el('div', 'toolbar-hover-desc');
    desc.id = `topbar-hint-${def.key.replace(':', '-')}`;
    btn.setAttribute('aria-describedby', desc.id);
    card.append(head, desc);
    wrap.append(btn, card);

    let current = {};
    function draw(next) {
      current = { ...current, ...next };
      const tone = TONES.includes(current.tone) ? current.tone : 'neutral';
      btn.className = `btn-toolbar-addon tone-${tone}`;
      const icon = iconNode(current.icon);
      const text = cleanText(current.text, 12);
      btn.replaceChildren();
      if (icon) btn.appendChild(icon);
      if (text) btn.appendChild(el('span', 'btn-toolbar-addon-text', text));
      if (!icon && !text) btn.appendChild(el('span', 'btn-toolbar-addon-text', current.label.slice(0, 12)));
      btn.classList.toggle('is-icon-only', Boolean(icon) && !text);
      // Only an icon, in the quiet tone: the same as the Sync button beside it, also for a theme that styles that one.
      btn.classList.toggle('btn-toolbar-icon', Boolean(icon) && !text && tone === 'neutral');
      if (BADGES.includes(current.badge)) {
        const badge = el('span', `btn-toolbar-badge is-${current.badge}`, current.badge === 'attention' ? '!' : '');
        badge.setAttribute('aria-hidden', 'true');
        btn.appendChild(badge);
      }
      btn.setAttribute('aria-label', current.label);
      title.textContent = current.title || current.label;
      const description = cleanText(current.description, 200);
      desc.textContent = description;
      desc.classList.toggle('hidden', !description);
      head.querySelector('kbd')?.remove();
      if (current.shortcutId && global.PolyKitShortcuts?.getAction?.(current.shortcutId)) {
        const kbd = el('kbd', 'kbd', shortcutLabel(current.shortcutId));
        kbd.dataset.shortcut = current.shortcutId; // kept current when the keys change (app.js)
        head.appendChild(kbd);
      }
    }
    draw({
      label: def.label,
      text: def.text,
      title: def.title,
      description: def.description,
      icon: def.icon,
      tone: def.tone,
      badge: def.badge,
      shortcutId: def.shortcutId,
    });
    wrap.classList.toggle('hidden', Boolean(def.hidden));
    btn.addEventListener('click', () => {
      Promise.resolve()
        .then(() => def.onClick())
        .catch((err) => console.error(`[addons] ${def.addonId} topbar button:`, err));
    });

    const at = insertPoint(right, anchor);
    at.parent.insertBefore(wrap, at.before);

    return {
      key: def.key,
      element: btn,
      setHidden(on) {
        wrap.classList.toggle('hidden', Boolean(on));
      },
      isHidden: () => wrap.classList.contains('hidden'),
      /** Changes what the button shows: { label?, text?, title?, description?, icon?, tone?, badge? ('' for none) }. */
      update(next = {}) {
        const patch = {};
        if (next.label !== undefined) {
          const label = cleanText(next.label, 40);
          if (label) patch.label = label;
        }
        if (next.text !== undefined) patch.text = next.text;
        if (next.title !== undefined) patch.title = cleanText(next.title, 60);
        if (next.description !== undefined) patch.description = next.description;
        if (next.icon !== undefined) patch.icon = next.icon;
        if (next.tone !== undefined) patch.tone = next.tone;
        if (next.badge !== undefined) patch.badge = next.badge;
        draw(patch);
      },
      remove() {
        wrap.remove();
      },
    };
  }

  const api = { ANCHORS, TONES, BADGES, add, iconNode };
  global.PolyKitTopbarButtons = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
