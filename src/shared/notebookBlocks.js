(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./noteRefs'));
  else root.PolyKitNotebookBlocks = factory(root.PolyKitNoteRefs);
})(typeof self !== 'undefined' ? self : this, function (noteRefs) {
  'use strict';

  // Active-recall blocks in a note, one per line:
  //   front :: back          flashcard (front >> back means the same, and :: is what PolyKit writes)
  //   text {{answer}} text   cloze ({{c1::answer}} is accepted too)
  //   <!-- pk:q id=b-x -->   embedded question (the card lives in the deck)
  // A block's identity is the trailing `^b-<base36>` anchor, so it survives edits, reordering and
  // moves between notes. Code, comments and link destinations are ignored.

  const ANCHOR_RE = /(^|[ \t])\^(b-[0-9a-z]{6,12})[ \t]*$/;
  const EMBED_RE = /^<!--[ \t]*pk:q[ \t]+id=(b-[0-9a-z]{6,12})[ \t]*-->$/;
  const PREFIX_RE = /^(?:[ \t]*(?:>[ \t]?|(?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?(?:\d{2}:\d{2}[ \t]+)?))*[ \t]*/;
  const CLOZE_RE = /\{\{(?:c\d+::)?([^{}]+?)\}\}/g;
  const SEPARATOR_RE = /[ \t](::|>>)[ \t]/;
  // A card made in the document reader ends with a link to its page. It stays on the line, never in the card.
  const CITATION_RE = /(?:[ \t]+\[p\. ?\d+\]\(polykit:\/\/open\/source\/[^)\s]*\))+$/;

  const fill = (text) => text.replace(/[^\n]/g, 'x');

  /** Same length as the line, with code spans, comments and link destinations made inert. */
  function mask(line) {
    return line
      .replace(/(`+)[\s\S]*?\1/g, fill)
      .replace(/<!--[\s\S]*?-->/g, fill)
      .replace(/\]\([^)\n]*\)/g, (m) => `]${fill(m.slice(1))}`);
  }

  /** Splits a line into the parts that stay when its content is rewritten. */
  function splitLine(line) {
    // A hard line break (trailing `\` or two spaces) stays at the very end.
    const tail = /(\\|[ \t]{2,}|\r)?$/.exec(line)[0];
    let rest = line.slice(0, line.length - tail.length);
    const anchor = ANCHOR_RE.exec(rest);
    const id = anchor ? anchor[2] : null;
    if (anchor) rest = rest.slice(0, anchor.index);
    const prefix = PREFIX_RE.exec(rest)[0];
    const whole = rest.slice(prefix.length).trimEnd();
    const citation = CITATION_RE.exec(whole)?.[0] || '';
    return { prefix, content: whole.slice(0, whole.length - citation.length), citation, id, tail };
  }

  function classify(content) {
    if (!content || /^(?:#{1,6}[ \t]|\||\[![a-z]+\])/i.test(content)) return null;
    const masked = mask(content);
    const noCloze = masked.replace(CLOZE_RE, fill);
    const split = SEPARATOR_RE.exec(noCloze);
    if (split) {
      const front = content.slice(0, split.index).trim();
      const back = content.slice(split.index + split[0].length).trim();
      return front && back ? { kind: 'flashcard', front, back } : null;
    }
    const clozes = [];
    const re = new RegExp(CLOZE_RE.source, 'g');
    let template = '';
    let last = 0;
    for (let m = re.exec(masked); m; m = re.exec(masked)) {
      const raw = content.slice(m.index, m.index + m[0].length);
      const answer = raw.slice(2, -2).replace(/^c\d+::/, '').trim();
      if (!answer) continue;
      clozes.push(answer);
      template += `${content.slice(last, m.index)}{{${clozes.length}}}`;
      last = m.index + m[0].length;
    }
    if (!clozes.length) return null;
    return { kind: 'cloze', template: `${template}${content.slice(last)}`, clozes };
  }

  /** Block per line (0-based `index`), skipping fenced code and multi-line comments. */
  function scan(markdown) {
    const text = String(markdown ?? '');
    const lines = text.split('\n');
    // Embeds are comments, so they are read from the raw line before comments are hidden.
    const withoutEmbeds = text.replace(/<!--[ \t]*pk:q[^\n]*?-->/g, (m) => `.${fill(m.slice(1))}`);
    const visible = noteRefs.visibleLines(withoutEmbeds);
    const out = [];
    lines.forEach((line, index) => {
      if (!visible[index] || !visible[index].trim()) return;
      const parts = splitLine(line);
      const embed = EMBED_RE.exec(parts.content);
      if (embed) {
        out.push({ index, parts, block: { kind: 'question', id: embed[1] } });
        return;
      }
      const block = classify(parts.content);
      if (block) out.push({ index, parts, block: { ...block, id: parts.id } });
    });
    return { lines, found: out };
  }

  /** { blocks: [{ id, kind, front, back, template, clozes, text, line }] } with 1-based lines. */
  function parse(markdown) {
    return {
      blocks: scan(markdown).found.map(({ index, parts, block }) => ({ ...block, text: parts.content, line: index + 1 })),
    };
  }

  function makeId(rng = Math.random) {
    let id = '';
    while (id.length < 6) id += Math.floor(rng() * 36).toString(36);
    return `b-${id}`;
  }

  const join = ({ prefix, content, citation = '', id, tail }) => `${prefix}${content}${citation}${id ? ` ^${id}` : ''}${tail}`;

  /**
   * Gives every card line an anchor. A line copied with its anchor gets a new one, as do ids in
   * `taken`. `skipLine` (1-based) is the line still being typed: it is left alone.
   */
  function ensureIds(markdown, { rng = Math.random, skipLine = null, taken = null } = {}) {
    const { lines, found } = scan(markdown);
    const used = new Set(found.map((f) => f.block.id).filter(Boolean));
    const seen = new Set(taken || []);
    let changed = false;
    for (const { index, parts, block } of found) {
      if (block.kind === 'question') continue;
      if (parts.id && !seen.has(parts.id)) {
        seen.add(parts.id);
        continue;
      }
      if (!parts.id && index + 1 === skipLine) continue;
      let id = makeId(rng);
      while (used.has(id) || seen.has(id)) id = makeId(rng);
      used.add(id);
      seen.add(id);
      lines[index] = join({ ...parts, id });
      changed = true;
    }
    return changed ? lines.join('\n') : String(markdown ?? '');
  }

  const oneLine = (value) => String(value ?? '').replace(/\s*\r?\n\s*/g, ' ').trim();

  /** Card fields for a card block (not for embedded questions). */
  function toCard(block) {
    if (block.kind === 'flashcard') {
      return { type: 'flashcard', prompt: block.front, answerText: block.back };
    }
    if (block.kind !== 'cloze') return null;
    return {
      type: 'cloze',
      prompt: block.template.replace(/\{\{\d+\}\}/g, '[___]'),
      template: block.template,
      answerText: block.clozes.join(', '),
      blanks: block.clozes.map((answer, i) => ({ index: i + 1, kind: 'shortanswer', answer, acceptedAnswers: [answer] })),
    };
  }

  /** The line content that stands for an edited card. Throws when the card no longer fits a line. */
  function contentFromCard(card, kind) {
    const fail = (message) => {
      throw new Error(`This card lives in a note. ${message}`);
    };
    if (kind === 'cloze') {
      if (card.type !== 'cloze') fail('Its type is set by the note.');
      const blanks = new Map((card.blanks || []).map((b, i) => [Number(b.index ?? i + 1), oneLine(b.answer || b.acceptedAnswers?.[0])]));
      const content = oneLine(card.template).replace(/\{\{(\d+)\}\}/g, (_, n) => {
        const answer = blanks.get(Number(n));
        if (!answer || /[{}]/.test(answer)) fail('Every blank needs an answer without braces.');
        return `{{${answer}}}`;
      });
      if (classify(content)?.kind !== 'cloze') fail('Keep at least one blank and no :: or >> separator.');
      return content;
    }
    if (kind !== 'flashcard' || card.type !== 'flashcard') fail('Its type is set by the note.');
    const front = oneLine(card.prompt ?? card.front);
    const back = oneLine(card.answerText ?? card.back);
    const content = `${front} :: ${back}`;
    const check = classify(content);
    if (!front || !back || check?.kind !== kind || check.front !== front) {
      fail(`Both sides are needed, and the front cannot contain " :: " or " >> ".`);
    }
    return content;
  }

  /** Replaces one block's content; its prefix, anchor and every other line stay as they are. */
  function rewriteBlock(markdown, blockId, content) {
    const { lines, found } = scan(markdown);
    const hit = found.find((f) => f.block.id === blockId && f.block.kind !== 'question');
    if (!hit) throw new Error('That block is no longer in the note');
    lines[hit.index] = join({ ...hit.parts, content: oneLine(content) });
    return lines.join('\n');
  }

  /** The line with this anchor in place of any it had. */
  const withId = (line, id) => join({ ...splitLine(line), id });

  const embedLine = (blockId) => `<!-- pk:q id=${blockId} -->`;

  /**
   * Puts the anchors a save added (`sent` → `saved`, same lines) into text the user has since
   * changed (`current`), so a block never loses its identity to a later save.
   */
  function adoptIds(current, sent, saved) {
    if (current === sent) return saved;
    const lines = current.split('\n');
    const before = sent.split('\n');
    saved.split('\n').forEach((line, i) => {
      if (line === before[i]) return;
      const at = lines[i] === before[i] ? i : lines.indexOf(before[i]);
      if (at >= 0) {
        lines[at] = line;
        return;
      }
      // The line was typed on further: keep the new text and give it the anchor.
      const { id } = splitLine(line);
      const parts = lines[i] === undefined ? null : splitLine(lines[i]);
      if (id && parts && !parts.id && classify(parts.content)) lines[i] = join({ ...parts, id });
    });
    return lines.join('\n');
  }

  /**
   * When the other side only added to the end (a quick capture while the note was open), both are
   * kept. Returns the merged text, or null when it is a real conflict.
   */
  function mergeAppend(base, mine, theirs) {
    const trim = (text) => String(text ?? '').replace(/\n+$/, '');
    const [from, ours, other] = [trim(base), trim(mine), trim(theirs)];
    if (other === from) return ours;
    if (!other.startsWith(from) || (from && other[from.length] !== '\n')) return null;
    const added = from ? other.slice(from.length) : `${ours ? '\n' : ''}${other}`;
    return `${ours}${added}`;
  }

  /**
   * Text changed here (`mine`) and elsewhere (`theirs`) since `base`: both are kept when the two changed different
   * places, with at least one unchanged line between them. Null when they touch.
   */
  function mergeChanges(base, mine, theirs) {
    const appended = mergeAppend(base, mine, theirs);
    if (appended !== null) return appended;
    const [from, ours, other] = [base, mine, theirs].map((t) => String(t ?? '').replace(/\n+$/, '').split('\n'));
    const span = (lines) => {
      let start = 0;
      while (start < from.length && start < lines.length && from[start] === lines[start]) start += 1;
      let tail = 0;
      while (tail < from.length - start && tail < lines.length - start && from[from.length - 1 - tail] === lines[lines.length - 1 - tail]) tail += 1;
      return { start, end: from.length - tail, lines: lines.slice(start, lines.length - tail) };
    };
    const [first, second] = [span(ours), span(other)].sort((a, b) => a.start - b.start || a.end - b.end);
    if (first.end >= second.start) return null;
    return [...from.slice(0, first.start), ...first.lines, ...from.slice(first.end, second.start), ...second.lines, ...from.slice(second.end)].join('\n');
  }

  return { parse, ensureIds, withId, mergeChanges, rewriteBlock, toCard, contentFromCard, makeId, embedLine, adoptIds, mergeAppend };
});
