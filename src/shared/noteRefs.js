(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PolyKitNoteRefs = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // `[[Page Links]]`, `![[Embeds]]`, `#tags`, `#[[multi word tags]]`, `@Notebook` and
  // `@[[Two Words]]` in a note's Markdown. Code, comments and link destinations are ignored.
  const LINK_RE = /(?<!\\)([#!@]?)\[\[([^[\]\n]+)\]\]/g;
  const TAG_RE = /(?<=^|[\s([{,;>"'])#([\p{L}\p{M}\p{N}_/-]+)/gu;
  const NOTEBOOK_RE = /(?<=^|[\s([{,;>"'])@([\p{L}\p{M}\p{N}_-]+)/gu;
  const ONE_WORD_RE = /^[\p{L}\p{M}\p{N}_-]+$/u;
  // The editor saves a link whose title holds Markdown syntax ("A & B") with its brackets escaped.
  const ESCAPED_LINK_RE = /\\\[\\\[((?:\\.|[^\\[\]\n])+?)\\\]\\\]/g;

  const fold = (text) => String(text || '').normalize('NFKC').toLowerCase().trim();

  const unescapeLinks = (line) => line.replace(ESCAPED_LINK_RE, (whole, inner) => {
    const title = inner.replace(/\\(.)/g, '$1');
    return /[*`~<&_\\[\]]/.test(title) ? `[[${title}]]` : whole;
  });

  /** How a notebook is tagged, or null when its name cannot be written as a tag. */
  function notebookTag(name) {
    const text = String(name || '').trim();
    if (!text || /[[\]|\n]/.test(text)) return null;
    return ONE_WORD_RE.test(text) ? `@${text}` : `@[[${text}]]`;
  }

  /** Same number of lines as the input, with everything that cannot hold a reference blanked. */
  function visibleLines(markdown) {
    let fence = null;
    return String(markdown || '')
      .replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, ' '))
      .split('\n')
      .map((line) => {
        const mark = /^\s*(?:[-*+]\s+|>\s*)*(`{3,}|~{3,})(.*)$/.exec(line);
        if (fence) {
          if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2].trim()) fence = null;
          return '';
        }
        if (mark) {
          fence = mark[1];
          return '';
        }
        return unescapeLinks(line.replace(/(`+)[\s\S]*?\1/g, ' ')).replace(/\]\([^)\n]*\)/g, '] ').replace(/<https?:[^>\n]*>/g, ' ');
      });
  }

  /**
   * { links: [{ target, line, embed? }], tags: [{ tag, line }], notebooks: [{ name, line }] } with
   * 1-based line numbers.
   */
  function extract(markdown) {
    const links = [];
    const tags = [];
    const notebooks = [];
    visibleLines(markdown).forEach((text, index) => {
      const line = index + 1;
      const rest = text.replace(LINK_RE, (_, mark, inner) => {
        const target = inner.split('|')[0].trim();
        if (!target) return ' ';
        if (mark === '#') tags.push({ tag: target, line });
        else if (mark === '@') notebooks.push({ name: target, line });
        else links.push(mark === '!' ? { target, line, embed: true } : { target, line });
        return ' ';
      });
      for (const match of rest.matchAll(TAG_RE)) {
        // "#1" is a number, not a tag.
        if (/\p{L}/u.test(match[1])) tags.push({ tag: match[1], line });
      }
      for (const match of rest.matchAll(NOTEBOOK_RE)) {
        if (/\p{L}/u.test(match[1])) notebooks.push({ name: match[1], line });
      }
    });
    return { links, tags, notebooks };
  }

  return { extract, fold, visibleLines, unescapeLinks, notebookTag };
});
