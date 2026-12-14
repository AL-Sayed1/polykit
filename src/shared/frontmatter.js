(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PolyKitFrontmatter = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // The small YAML subset PolyNotebooks writes (`key: value` and string lists). Keys and layouts we do
  // not understand are kept line for line, so a file edited in another app loses nothing.
  const KEY_RE = /^([A-Za-z0-9_-]+):(?:[ \t]+(.*))?$/;

  function unquote(text) {
    const value = text.trim();
    if (value.startsWith('"')) {
      try { return JSON.parse(value); } catch { return value; }
    }
    if (value.length > 1 && value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replace(/''/g, "'");
    return value;
  }

  function parseValue(inline, rest) {
    if (!inline && rest.length) {
      return rest.every((line) => /^\s*- /.test(line)) ? rest.map((line) => unquote(line.replace(/^\s*- /, ''))) : null;
    }
    if (inline.startsWith('[') && inline.endsWith(']')) {
      try { return JSON.parse(inline); } catch { /* unquoted flow list */ }
      return inline.slice(1, -1).split(',').map(unquote).filter(Boolean);
    }
    return unquote(inline);
  }

  /** { data, entries, body }. Without a well-formed block, the whole text is the body. */
  function parse(text) {
    const source = String(text || '').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    const none = { data: {}, entries: [], body: source.replace(/\n+$/, '') };
    if (!source.startsWith('---\n')) return none;
    const close = /\n---(?:\n|$)/.exec(source.slice(3));
    if (!close) return none;
    const block = source.slice(4, 3 + close.index);
    const entries = [];
    for (const line of block ? block.split('\n') : []) {
      const match = KEY_RE.exec(line);
      if (match) entries.push({ key: match[1], inline: (match[2] || '').trim(), lines: [line] });
      else if (entries.length && /^(\s|- |#|$)/.test(line)) entries[entries.length - 1].lines.push(line);
      else return none;
    }
    if (!entries.length) return none;
    const data = {};
    for (const entry of entries) data[entry.key] = parseValue(entry.inline, entry.lines.slice(1).filter((l) => l.trim()));
    const body = source.slice(3 + close.index + close[0].length).replace(/^\n/, '').replace(/\n+$/, '');
    return { data, entries, body };
  }

  function formatScalar(value) {
    // A list of records (linked materials) stays valid JSON.
    if (value && typeof value === 'object') return JSON.stringify(value);
    const text = String(value);
    const plain = /^[A-Za-z_][A-Za-z0-9_./+-]*$/.test(text) || /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?$/.test(text);
    return plain && !/^(true|false|null|yes|no|on|off)$/i.test(text) ? text : JSON.stringify(text);
  }

  const formatValue = (value) => (Array.isArray(value) ? `[${value.map(formatScalar).join(', ')}]` : formatScalar(value));
  const isEmpty = (value) => value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length);

  /** File text for `body`, applying `patch` to the existing entries (empty values remove a key). */
  function stringify(patch, body, entries = []) {
    const lines = [];
    const written = new Set();
    for (const entry of entries) {
      if (!(entry.key in patch)) lines.push(...entry.lines);
      else if (!isEmpty(patch[entry.key]) && !written.has(entry.key)) lines.push(`${entry.key}: ${formatValue(patch[entry.key])}`);
      written.add(entry.key);
    }
    for (const [key, value] of Object.entries(patch)) {
      if (!written.has(key) && !isEmpty(value)) lines.push(`${key}: ${formatValue(value)}`);
    }
    const text = String(body || '').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
    return `---\n${lines.join('\n')}\n---\n${text ? `\n${text}\n` : ''}`;
  }

  return { parse, stringify };
});
