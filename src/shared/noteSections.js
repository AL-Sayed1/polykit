(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./noteRefs'));
  else root.PolyKitNoteSections = factory(root.PolyKitNoteRefs);
})(typeof self !== 'undefined' ? self : this, function (noteRefs) {
  'use strict';

  // The shape of a note's Markdown: its top-level blocks, the sections that follow a standalone
  // `[[Page]]` link (or a heading holding one), and `![[Page]]` embeds.

  const ITEM_RE = /^(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$)/;
  const HEADING_RE = /^#{1,6}(?:[ \t]|$)/;
  const RULE_RE = /^(?:-{3,}|\*{3,}|_{3,})[ \t]*$/;
  const FENCE_RE = /^[ \t]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)?(`{3,}|~{3,}|\$\$[ \t]*$)/;
  const LAYOUT_RE = /^<!--[ \t]*pk:(?:align|dir)\b[^\n]*-->[ \t]*$/;
  const QUESTION_RE = /^<!--[ \t]*pk:q\b[^\n]*-->[ \t]*$/;
  const PREFIX_RE = /^[ \t]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)?(?:\[[ xX]\][ \t]+)?(?:\d{2}:\d{2}(?:[ \t]+|$))?/;
  const ANCHOR_RE = /(?:^|[ \t])\^b-[0-9a-z]{6,12}[ \t]*$/;

  /** A line's own words: no list marker, checkbox, capture time or card anchor. */
  const bare = (line) => noteRefs.unescapeLinks(String(line || '').replace(PREFIX_RE, '').replace(ANCHOR_RE, '').replace(/\\$/, '').trim());

  const targetOf = (re, line) => {
    const match = re.exec(bare(line));
    return match ? match[1].split('|')[0].trim() || null : null;
  };

  /** The page a line links to when the link is all it says. */
  const standaloneTarget = (line) => targetOf(/^\[\[([^[\]\n]+)\]\]$/, line);

  /** The page a line embeds, when `![[Page]]` is all it says. */
  const embedTarget = (line) => targetOf(/^!\[\[([^[\]\n]+)\]\]$/, line);

  /** False for a page already on the way down (`A → B → A`) and past `maxDepth` embeds. */
  const embedAllowed = (chain, targetId, maxDepth = 3) => !chain.includes(targetId) && chain.length <= maxDepth;

  /** [{ type, start, end, at }] with 1-based inclusive lines (`at` skips layout comments). Each top-level list item is a block. */
  function topBlocks(markdown) {
    const lines = String(markdown ?? '').split('\n');
    const out = [];
    let open = null;
    let layout = null;
    let fence = null;

    const push = (type, i) => {
      open = { type, start: (layout ?? i) + 1, end: i + 1, at: i + 1 };
      layout = null;
      out.push(open);
    };
    const fenceStep = (line) => {
      const mark = FENCE_RE.exec(line)?.[1]?.trim();
      if (!mark) return;
      if (!fence) fence = mark;
      else if (mark[0] === fence[0] && mark.length >= fence.length) fence = null;
    };

    lines.forEach((line, i) => {
      if (fence) {
        open.end = i + 1;
        fenceStep(line);
        return;
      }
      if (!line.trim()) {
        // A list item goes on after a blank line when what follows is indented.
        if (open?.type !== 'item') open = null;
        return;
      }
      if (open?.type === 'item' && /^[ \t]/.test(line)) {
        open.end = i + 1;
        fenceStep(line);
        return;
      }
      if (LAYOUT_RE.test(line)) {
        layout ??= i;
        open = null;
        return;
      }
      let type = 'paragraph';
      if (ITEM_RE.test(line) && !RULE_RE.test(line)) type = 'item';
      else if (HEADING_RE.test(line)) type = 'heading';
      else if (RULE_RE.test(line)) type = 'rule';
      else if (QUESTION_RE.test(line)) type = 'question';
      else if (FENCE_RE.test(line)) type = 'code';
      else if (line.startsWith('>')) type = 'quote';
      else if (line.startsWith('|')) type = 'table';
      else if (standaloneTarget(line)) type = 'link';

      const continues = open && open.type === type && ['paragraph', 'quote', 'table'].includes(type) && open.end === i;
      if (continues) open.end = i + 1;
      else push(type, i);
      fenceStep(line);
    });
    return out;
  }

  /**
   * [{ target, line, heading, blocks: [{ start, end, markdown }] }]: what is written under each link,
   * up to the next standalone link, heading, rule or the end of the note.
   */
  function sections(markdown) {
    const lines = String(markdown ?? '').split('\n');
    const blocks = topBlocks(markdown);
    const text = (start, end) => lines.slice(start - 1, end).join('\n');
    const linkOf = (block) => (['link', 'item', 'paragraph'].includes(block.type) ? standaloneTarget(lines[block.at - 1]) : null);
    const stops = (block) => block.type === 'heading' || block.type === 'rule' || Boolean(linkOf(block));

    const out = [];
    blocks.forEach((block, at) => {
      const heading = block.type === 'heading';
      const targets = heading
        ? [...new Set(noteRefs.extract(text(block.at, block.end)).links.filter((l) => !l.embed).map((l) => l.target))]
        : [linkOf(block)].filter(Boolean);
      if (!targets.length) return;
      const body = [];
      // What is indented under a link item belongs to it.
      if (!heading && block.type === 'item' && block.end > block.at) {
        const children = lines.slice(block.at, block.end);
        const indent = Math.min(...children.filter((l) => l.trim()).map((l) => l.length - l.trimStart().length));
        body.push({ start: block.at + 1, end: block.end, markdown: children.map((l) => l.slice(indent)).join('\n').trim() });
      }
      for (const next of blocks.slice(at + 1)) {
        if (stops(next)) break;
        body.push({ start: next.start, end: next.end, markdown: text(next.start, next.end).trimEnd() });
      }
      for (const target of targets) out.push({ target, line: block.at, heading, blocks: body });
    });
    return out;
  }

  return { topBlocks, sections, standaloneTarget, embedTarget, embedAllowed, bare };
});
