// Source of the vendored editor bundle (dev-only, built by scripts/vendor/build-editor.js).
// The bundle exposes window.PolyKitEditorKit. Markdown is the storage format, so the codec below
// must never drop user content: parse → serialize has to be stable after one pass (m41).
//
// Centred, right and justified text is kept as a `<!-- pk:align X -->` line above the block.
// Known limits of the Markdown format: table column widths and alignment, merged cells
// and multiple blocks inside one table cell are not stored. Bold+italic text that stops mid-word
// inside a longer italic or bold run can reload with literal asterisks (no text is lost).
import { Editor, Extension, Node, Mark, mergeAttributes, markInputRule, getSchema, InputRule } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Code from '@tiptap/extension-code';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import { Table, TableRow, TableCell, TableHeader } from '@tiptap/extension-table';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Suggestion from '@tiptap/suggestion';
import { EditorState, NodeSelection, Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import MarkdownIt from 'markdown-it';
import { MarkdownParser, MarkdownSerializer, defaultMarkdownSerializer } from 'prosemirror-markdown';

const version = process.env.PK_TIPTAP_VERSION;

/** Links: web, mail, app assets, or relative. Never javascript:, file:, data:text… */
function isSafeLink(url) {
  const value = String(url || '').trim();
  if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) return true;
  // polykit://open/… only goes to something in PolyKit; an addon link asks first, so a note may not carry one.
  return /^(?:(?:https?|mailto|polykit-asset):|polykit:\/\/open\/)/i.test(value) || /^data:image\/(png|jpe?g|gif|webp);/i.test(value);
}

/** Only these image sources are ever loaded; anything else keeps its URL but fetches nothing. */
function isLocalImageSrc(src) {
  return /^(polykit-asset:|data:image\/)/i.test(String(src || '').trim());
}

// `![alt|50%](src)`: the width as a share of the text column.
const IMAGE_WIDTH_RE = /^([\s\S]*)\|(\d{1,3})%$/;
const imageWidth = (value) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 10 && n <= 100 ? n : null;
};

function imageAlt(alt) {
  const match = IMAGE_WIDTH_RE.exec(String(alt || ''));
  const width = match && imageWidth(match[2]);
  return width ? { alt: match[1] || null, width } : { alt: alt || null, width: null };
}

const Image = Node.create({
  name: 'image',
  group: 'inline',
  inline: true,
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      src: { default: '' },
      alt: { default: null },
      title: { default: null },
      width: { default: null, renderHTML: ({ width }) => (width ? { 'data-width': String(width) } : {}) },
    };
  },
  parseHTML() {
    return [{
      tag: 'img',
      getAttrs: (el) => ({ src: el.getAttribute('data-src') || el.getAttribute('src') || '', alt: el.getAttribute('alt'), title: el.getAttribute('title'), width: imageWidth(el.getAttribute('data-width')) }),
    }];
  },
  renderHTML({ HTMLAttributes }) {
    const { src, ...rest } = HTMLAttributes;
    return ['img', mergeAttributes(rest, isLocalImageSrc(src) ? { src } : { 'data-src': src })];
  },
});

// An embedded question: the card lives in the deck, and the note holds only its id, written as
// `<!-- pk:q id=… -->`. One atomic block, so the comment is never text a caret can reach.
const QUESTION_ID_RE = /^b-[0-9a-z]{6,12}$/;
const QUESTION_LINE_RE = /^<!--[ \t]*pk:q[ \t]+id=(b-[0-9a-z]{6,12})[ \t]*-->$/;

const Question = Node.create({
  name: 'pkQuestion',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes() {
    return { id: { default: null, renderHTML: ({ id }) => ({ 'data-pk-question': id }) } };
  },
  parseHTML() {
    return [{
      tag: 'div[data-pk-question]',
      getAttrs: (el) => (QUESTION_ID_RE.test(el.getAttribute('data-pk-question')) ? { id: el.getAttribute('data-pk-question') } : false),
    }];
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', HTMLAttributes];
  },
});

// Inline code may carry a link ([`x`](url)); the stock mark excludes it and would drop the URL.
const LinkableCode = Code.extend({ excludes: 'bold italic strike underline' });

// Marked text, written ==like this==. `a==b` and `x == y` stay plain text.
const Marked = Mark.create({
  name: 'highlight',
  priority: 200, // outside bold and italic, so ==**both**== is saved the way it was typed
  parseHTML: () => [{ tag: 'mark' }],
  renderHTML: ({ HTMLAttributes }) => ['mark', HTMLAttributes, 0],
  addInputRules() {
    return [markInputRule({ find: /(?<![\w=])(==(?!\s|=)((?:(?!==)[^\n])+)(?<!\s)==)$/, type: this.type })];
  },
});

function buildExtensions({ placeholder = '' } = {}) {
  return [
    StarterKit.configure({
      code: false,
      link: { openOnClick: false, autolink: true, isAllowedUri: (url) => isSafeLink(url) },
      trailingNode: false,
    }),
    LinkableCode,
    Marked,
    Image,
    Question,
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
    TaskList,
    TaskItem.configure({ nested: true }),
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    ...(placeholder ? [Placeholder.configure({ placeholder })] : []),
  ];
}

// Source that is stored exactly as written. Math and callouts are not rendered yet: the document
// holds their source text, so nothing here may escape or reinterpret it.
const MATH_SOURCES = [
  '\\$\\$(?!\\$)[^`]+?\\$\\$', // $$display$$
  // $inline$: no space inside the dollars and no digit after, so "$5 and $10" stays plain text.
  // Neither form crosses a backtick, so shell variables near `code` do not swallow it.
  '\\$(?![\\s$])(?:\\\\[^`\\n]|[^$\\\\\\n`])*?(?<!\\s)\\$(?!\\d)',
  String.raw`\\\$`, // an escaped dollar
];
const MATH_AT_RE = new RegExp(MATH_SOURCES.join('|'), 'y');

/* ---------------------------------------------------------------- Markdown → document */

function mathInlineRule(state, silent) {
  MATH_AT_RE.lastIndex = state.pos;
  const match = MATH_AT_RE.exec(state.src);
  if (!match || state.pos + match[0].length > state.posMax) return false;
  if (!silent) state.pending += match[0];
  state.pos += match[0].length;
  return true;
}

// A block fenced by "$$" lines; held as a code block whose language is "$$".
function mathBlockRule(state, startLine, endLine, silent) {
  const line = (n) => state.src.slice(state.bMarks[n] + state.tShift[n], state.eMarks[n]).trimEnd();
  if (state.sCount[startLine] - state.blkIndent >= 4 || line(startLine) !== '$$') return false;
  let end = startLine + 1;
  while (end < endLine && line(end) !== '$$') {
    if (line(end) && state.sCount[end] < state.blkIndent) return false;
    end += 1;
  }
  if (end >= endLine) return false;
  if (!silent) {
    const token = state.push('pk_math_block', 'code', 0);
    token.content = state.getLines(startLine + 1, end, state.sCount[startLine], false);
    state.line = end + 1;
  }
  return true;
}


function questionRule(state, startLine, endLine, silent) {
  const match = QUESTION_LINE_RE.exec(state.src.slice(state.bMarks[startLine] + state.tShift[startLine], state.eMarks[startLine]).trimEnd());
  if (!match || state.sCount[startLine] - state.blkIndent >= 4) return false;
  if (!silent) {
    state.push('pk_question', '', 0).meta = { id: match[1] };
    state.line = startLine + 1;
  }
  return true;
}

// `<!-- pk:align center -->` or `<!-- pk:dir rtl -->` above a paragraph or heading.
const BLOCK_ATTR_RE = /^<!--[ \t]*pk:(?:(align)[ \t]+(center|right|justify)|(dir)[ \t]+(rtl|ltr))[ \t]*-->$/;

function alignRule(state, startLine, endLine, silent) {
  const match = BLOCK_ATTR_RE.exec(state.src.slice(state.bMarks[startLine] + state.tShift[startLine], state.eMarks[startLine]).trimEnd());
  if (!match || state.sCount[startLine] - state.blkIndent >= 4) return false;
  if (!silent) {
    state.push('pk_align', '', 0).meta = match[1] ? { textAlign: match[2] } : { dir: match[4] };
    state.line = startLine + 1;
  }
  return true;
}

// Moves the marked attributes onto the block that follows and drops the markers.
function applyAlignRule(state) {
  const out = [];
  let pending = null;
  for (const token of state.tokens) {
    if (token.type === 'pk_align') {
      pending = { ...pending, ...token.meta };
      continue;
    }
    if (pending && (token.type === 'paragraph_open' || token.type === 'heading_open')) token.meta = { ...token.meta, ...pending };
    pending = null;
    out.push(token);
  }
  state.tokens = out;
}

const alignAttrs = (token) => ({
  ...(token.meta?.textAlign ? { textAlign: token.meta.textAlign } : {}),
  ...(token.meta?.dir ? { dir: token.meta.dir } : {}),
});

const TASK_RE = /^\[([ xX])\](?:[ \t]+|$)/;

// `- [ ] item` entries become task lists.
function taskListRule(state) {
  const { tokens } = state;
  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i].type !== 'bullet_list_open') continue;
    const { level } = tokens[i];
    const items = [];
    let end = i + 1;
    for (; end < tokens.length; end += 1) {
      const t = tokens[end];
      if (t.type === 'bullet_list_close' && t.level === level) break;
      if (t.level !== level + 1) continue;
      if (t.type === 'list_item_open') {
        const inline = tokens[end + 1]?.type === 'paragraph_open' ? tokens[end + 2] : null;
        items.push({ open: end, inline, match: inline && TASK_RE.exec(inline.content) });
      } else if (t.type === 'list_item_close') {
        items[items.length - 1].close = end;
      }
    }
    if (!items.some((item) => item.match)) continue;
    // Checkbox and plain items in one list become separate lists, so neither loses its meaning.
    const kind = (item) => (item.match ? 'task_list' : 'bullet_list');
    tokens[i].type = `${kind(items[0])}_open`;
    tokens[end].type = `${kind(items[items.length - 1])}_close`;
    for (let k = items.length - 1; k >= 0; k -= 1) {
      const item = items[k];
      if (item.match) {
        tokens[item.open].type = 'task_item_open';
        tokens[item.open].meta = { checked: item.match[1] !== ' ' };
        tokens[item.close].type = 'task_item_close';
        item.inline.content = item.inline.content.slice(item.match[0].length);
      }
      if (k && kind(items[k - 1]) !== kind(item)) {
        const close = new state.Token(`${kind(items[k - 1])}_close`, 'ul', -1);
        const open = new state.Token(`${kind(item)}_open`, 'ul', 1);
        close.level = level;
        open.level = level;
        tokens.splice(item.open, 0, close, open);
      }
    }
  }
}

// Table cells hold blocks in the editor schema but bare inline text in Markdown.
function tableParagraphRule(state) {
  const out = [];
  for (const token of state.tokens) {
    if (token.type === 'th_close' || token.type === 'td_close') out.push(new state.Token('paragraph_close', 'p', -1));
    out.push(token);
    if (token.type === 'th_open' || token.type === 'td_open') out.push(new state.Token('paragraph_open', 'p', 1));
  }
  state.tokens = out;
}

// The only HTML understood is a balanced <u>…</u> pair.
function underlineRule(state, silent) {
  if (!state.src.startsWith('<u>', state.pos)) return false;
  const end = state.src.indexOf('</u>', state.pos + 3);
  if (end < 0 || end + 4 > state.posMax) return false;
  if (!silent) {
    const max = state.posMax;
    state.push('u_open', 'u', 1);
    state.pos += 3;
    state.posMax = end;
    state.md.inline.tokenize(state);
    state.posMax = max;
    state.push('u_close', 'u', -1);
  }
  state.pos = end + 4;
  return true;
}

function highlightRule(state, silent) {
  const { src, pos } = state;
  if (!src.startsWith('==', pos) || /[\w=]/.test(src[pos - 1] || '') || /[\s=]/.test(src[pos + 2] || ' ')) return false;
  let end = src.indexOf('==', pos + 3);
  while (end > 0 && (/\s/.test(src[end - 1]) || src[end - 1] === '\\')) end = src.indexOf('==', end + 1);
  if (end < 0 || end + 2 > state.posMax || /[\w=]/.test(src[end + 2] || '') || src.slice(pos, end).includes('\n')) return false;
  if (!silent) {
    const max = state.posMax;
    state.push('mark_open', 'mark', 1);
    state.pos += 2;
    state.posMax = end;
    state.md.inline.tokenize(state);
    state.posMax = max;
    state.push('mark_close', 'mark', -1);
  }
  state.pos = end + 2;
  return true;
}

function createTokenizer() {
  const md = new MarkdownIt('commonmark', { html: false }).enable(['table', 'strikethrough']);
  md.validateLink = isSafeLink;
  md.block.ruler.before('fence', 'pk_align', alignRule, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });
  md.block.ruler.before('fence', 'pk_question', questionRule, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });
  md.core.ruler.after('block', 'pk_align', applyAlignRule);
  md.core.ruler.after('block', 'pk_task_list', taskListRule);
  md.core.ruler.after('block', 'pk_table_cells', tableParagraphRule);
  md.inline.ruler.before('autolink', 'pk_underline', underlineRule);
  md.inline.ruler.before('autolink', 'pk_highlight', highlightRule);
  md.inline.ruler.before('escape', 'pk_math', mathInlineRule);
  md.block.ruler.before('fence', 'pk_math_block', mathBlockRule, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });
  return md;
}

const TOKEN_SPEC = {
  paragraph: { block: 'paragraph', getAttrs: alignAttrs },
  blockquote: { block: 'blockquote' },
  list_item: { block: 'listItem' },
  bullet_list: { block: 'bulletList' },
  ordered_list: { block: 'orderedList', getAttrs: (t) => ({ start: Number(t.attrGet('start') || 1) }) },
  task_list: { block: 'taskList' },
  task_item: { block: 'taskItem', getAttrs: (t) => ({ checked: Boolean(t.meta?.checked) }) },
  heading: { block: 'heading', getAttrs: (t) => ({ level: Number(t.tag.slice(1)), ...alignAttrs(t) }) },
  code_block: { block: 'codeBlock', noCloseToken: true },
  fence: { block: 'codeBlock', getAttrs: (t) => ({ language: t.info.trim() || null }), noCloseToken: true },
  pk_math_block: { block: 'codeBlock', getAttrs: () => ({ language: '$$' }), noCloseToken: true },
  hr: { node: 'horizontalRule' },
  pk_question: { node: 'pkQuestion', getAttrs: (t) => ({ id: t.meta.id }) },
  image: { node: 'image', getAttrs: (t) => ({ src: t.attrGet('src') || '', title: t.attrGet('title') || null, ...imageAlt(t.content) }) },
  hardbreak: { node: 'hardBreak' },
  // A single newline is kept as a line break, so one-card-per-line notes stay on their lines.
  softbreak: { node: 'hardBreak' },
  table: { block: 'table' },
  thead: { ignore: true },
  tbody: { ignore: true },
  tr: { block: 'tableRow' },
  th: { block: 'tableHeader' },
  td: { block: 'tableCell' },
  em: { mark: 'italic' },
  strong: { mark: 'bold' },
  s: { mark: 'strike' },
  mark: { mark: 'highlight' },
  u: { mark: 'underline' },
  link: { mark: 'link', getAttrs: (t) => ({ href: t.attrGet('href'), title: t.attrGet('title') || null }) },
  code_inline: { mark: 'code', noCloseToken: true },
};

/* ---------------------------------------------------------------- document → Markdown */

// Stored as typed: [[Page Link]] and #[[tag]] (titles with Markdown syntax are escaped as usual),
// math, and the "[!note]" marker that starts a callout.
const WIKI_LINK_RE = /\[\[(?:(?![*`~<&\\\[\]]|(?<!\w)_|_(?!\w))[^\n])+\]\]/;
const CALLOUT_RE = /\[![A-Za-z-]+\][+-]?(?![([])/;
const RAW_RE = new RegExp(`(${[WIKI_LINK_RE.source, ...MATH_SOURCES, CALLOUT_RE.source].join('|')})`);

const BULLET_LISTS = new Set(['bulletList', 'taskList']);
const SERIALIZE_OPTIONS = { tightLists: true, hardBreakNodeName: 'hardBreak' };

// A bullet list directly after a task list (or the reverse) needs another marker or they merge.
function bulletFor(parent, index) {
  let marker = '-';
  for (let i = index; i > 0; i -= 1) {
    const here = parent.child(i).type.name;
    const before = parent.child(i - 1).type.name;
    if (!BULLET_LISTS.has(before) || before === here) break;
    marker = marker === '-' ? '*' : '-';
  }
  return marker;
}

// Without a blank line, an empty first item ("-") turns the line above it into a heading.
function separateEmptyList(state, node) {
  const first = node.firstChild;
  if (first.childCount === 1 && !first.firstChild.childCount) state.flushClose(2);
}

function serializeCell(serializer, cell) {
  const parts = [];
  cell.forEach((block) => {
    // A cell is one line, so alignment cannot be stored in it.
    const plain = () => block.type.create({ ...block.attrs, textAlign: null, dir: null }, block.content);
    // A question has no content of its own, so the block itself is written.
    const whole = block.type.name === 'pkQuestion' ? block : block.content;
    const doc = block.type.schema.topNodeType.create(null, block.isTextblock ? plain() : whole);
    parts.push(serializer.serialize(doc, SERIALIZE_OPTIONS));
  });
  return parts.join(' ').replace(/\n+/g, ' ').replace(/\|/g, '\\|').trim();
}

// Left and automatic direction are the defaults, so only the other choices are written.
function writeAlign(state, node) {
  if (!node.childCount) return;
  const { textAlign, dir } = node.attrs;
  for (const [name, value, kept] of [['align', textAlign, ['center', 'right', 'justify']], ['dir', dir, ['rtl', 'ltr']]]) {
    if (!kept.includes(value)) continue;
    state.write(`<!-- pk:${name} ${value} -->`);
    state.ensureNewLine();
  }
}

function createSerializer() {
  const base = defaultMarkdownSerializer;
  let serializer;
  const nodes = {
    paragraph(state, node, parent, index) {
      writeAlign(state, node);
      base.nodes.paragraph(state, node, parent, index);
    },
    blockquote: base.nodes.blockquote,
    pkQuestion(state, node) {
      state.write(`<!-- pk:q id=${node.attrs.id} -->`);
      state.closeBlock(node);
    },
    heading(state, node) {
      writeAlign(state, node);
      state.write(`${'#'.repeat(node.attrs.level)} `);
      state.renderInline(node, false);
      state.closeBlock(node);
    },
    horizontalRule(state, node, parent) {
      // Inside a list, "---" would underline the line above or swallow the list marker.
      state.write(parent.type.name === 'doc' ? '---' : '___');
      state.closeBlock(node);
    },
    codeBlock(state, node) {
      if (node.attrs.language === '$$') {
        state.write('$$\n');
        state.text(node.textContent, false);
        state.write('\n');
        state.write('$$');
        state.closeBlock(node);
        return;
      }
      const runs = node.textContent.match(/`{3,}/g);
      const fence = runs ? `${runs.sort().slice(-1)[0]}\`` : '```';
      state.write(`${fence}${node.attrs.language || ''}\n`);
      state.text(node.textContent, false);
      state.write('\n');
      state.write(fence);
      state.closeBlock(node);
    },
    bulletList(state, node, parent, index) {
      separateEmptyList(state, node);
      const marker = bulletFor(parent, index);
      state.renderList(node, '  ', () => `${marker} `);
    },
    taskList(state, node, parent, index) {
      separateEmptyList(state, node);
      const marker = bulletFor(parent, index);
      state.renderList(node, '  ', (i) => `${marker} [${node.child(i).attrs.checked ? 'x' : ' '}] `);
    },
    orderedList(state, node) {
      separateEmptyList(state, node);
      const start = node.attrs.start ?? 1;
      const width = String(start + node.childCount - 1).length;
      state.renderList(node, ' '.repeat(width + 2), (i) => `${String(start + i).padStart(width)}. `);
    },
    // A list item that starts with a quote or code block has an empty paragraph the schema added;
    // writing it would push the block out of the list.
    listItem(state, node) {
      const skipFirst = node.childCount > 1 && node.firstChild.type.name === 'paragraph' && !node.firstChild.childCount;
      node.forEach((child, _, i) => {
        if (i || !skipFirst) state.render(child, node, i);
      });
    },
    taskItem: base.nodes.list_item,
    // A line break is a plain newline. Inline output is buffered, so it goes into that buffer.
    hardBreak(state, node, parent, index) {
      for (let i = index + 1; i < parent.childCount; i += 1) {
        if (parent.child(i).type !== node.type) {
          state.inlineContext.text += parent.type.name === 'heading' ? ' ' : '\n';
          return;
        }
      }
    },
    // The stock image writer flushes the pending block break in the middle of the line.
    image(state, node) {
      const { src, alt, title, width } = node.attrs;
      const suffix = title ? ` "${title.replace(/"/g, '\\"')}"` : '';
      state.text(`![${state.esc(alt || '')}${width ? `|${width}%` : ''}](${src.replace(/[()]/g, '\\$&')}${suffix})`, false);
    },
    text(state, node, parent, index) {
      if (state.inAutolink) {
        state.text(node.text, false);
        return;
      }
      const inline = state.inlineContext;
      const afterBreak = Boolean(inline) && inline.text.endsWith('\n');
      const atBlockStart = Boolean(inline) && inline.start && !inline.text;
      let text = node.text
        .split(RAW_RE)
        .map((part, i) => (i % 2 ? part : state.esc(part, i === 0 && (afterBreak || atBlockStart))
          .replace(/<(\/?u>)/g, '\\<$1')
          .replace(/(?<![\w=])==(?=[^\s=])/g, '\\==')
          .replace(/&(?=#?\w+;)/g, '\\&')))
        .join('');
      // A bare "+" or "1." would start an empty list.
      if (afterBreak || atBlockStart) text = text.replace(/^\+(?=\s|$)/, '\\+').replace(/^(\s*\d+)([.)])(?=\s|$)/, '$1\\$2');
      // A heading ending in " #" would lose it as a closing marker.
      if (parent.type.name === 'heading' && index === parent.childCount - 1) text = text.replace(/(^|\s)(#+)$/, '$1\\$2');
      // On a later line these would turn the lines into a heading or a table.
      if (afterBreak) text = text.replace(/^[=|:]/, '\\$&');
      state.text(text, false);
    },
    table(state, node) {
      const rows = [];
      node.forEach((row) => {
        const cells = [];
        row.forEach((cell) => cells.push(serializeCell(serializer, cell)));
        rows.push(cells);
      });
      const columns = Math.max(1, ...rows.map((r) => r.length));
      const line = (cells) => `| ${Array.from({ length: columns }, (_, i) => cells[i] || '').join(' | ')} |`;
      const lines = [line(rows[0] || []), line(Array.from({ length: columns }, () => '---')), ...rows.slice(1).map(line)];
      lines.forEach((text, i) => {
        if (i) state.ensureNewLine();
        state.write(text);
      });
      state.closeBlock(node);
    },
  };
  const marks = {
    bold: base.marks.strong,
    italic: base.marks.em,
    strike: { open: '~~', close: '~~', mixable: true, expelEnclosingWhitespace: true },
    underline: { open: '<u>', close: '</u>', mixable: true, expelEnclosingWhitespace: true },
    highlight: { open: '==', close: '==', mixable: true, expelEnclosingWhitespace: true },
    code: base.marks.code,
    link: base.marks.link,
  };
  serializer = new MarkdownSerializer(nodes, marks);
  return serializer;
}

function createMarkdownCodec(schema) {
  const parser = new MarkdownParser(schema, createTokenizer(), TOKEN_SPEC);
  const serializer = createSerializer();
  return {
    parse: (markdown) => parser.parse(String(markdown || '')) || schema.topNodeType.createAndFill(),
    serialize: (doc) => serializer.serialize(doc, SERIALIZE_OPTIONS),
  };
}

/** Editor that reads and writes Markdown and never injects styles (CSP). */
function createEditor({ markdown, placeholder, extensions, ...options } = {}) {
  const list = extensions || buildExtensions({ placeholder });
  const codec = createMarkdownCodec(getSchema(list));
  const editor = new Editor({
    ...options,
    extensions: list,
    ...(markdown === undefined ? {} : { content: codec.parse(markdown).toJSON() }),
    injectCSS: false,
  });
  editor.getMarkdown = () => codec.serialize(editor.state.doc);
  return editor;
}

export {
  version,
  Editor, Extension, Node, Mark, mergeAttributes, getSchema, InputRule,
  StarterKit, Link, Placeholder, Table, TableRow, TableCell, TableHeader, TaskList, TaskItem, Underline, TextAlign, Suggestion,
  EditorState, NodeSelection, Plugin, PluginKey, TextSelection, Decoration, DecorationSet,
  buildExtensions, createEditor, createMarkdownCodec, isSafeLink, isLocalImageSrc,
};
