'use strict';

// Daily journal, quick capture, promotion into notebooks and linked references.
// These are NotebookStore methods (mixed into its prototype); quick capture needs no folder choice
// and does not touch index.json.
const crypto = require('crypto');
const path = require('path');
const noteRefs = require('../../shared/noteRefs');
const { tagKey } = require('../tagIndex');
const noteSections = require('../../shared/noteSections');
const files = require('./files');

const MAX_CAPTURE_CHARS = 20000;
const MAX_REFERENCES = 200;
const MAX_CAPTURES = 20;
const BULLET_RE = /^[-*+] /;
const TIME_RE = /^(\[[ xX]\] )?(\d{2}:\d{2})(?: |$)/;

const pad = (n) => String(n).padStart(2, '0');
const localDate = (at) => `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
const entryKey = (block) => crypto.createHash('sha1').update(block, 'utf8').digest('hex').slice(0, 12);

function assertDate(date) {
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(String(date)) && new Date(`${date}T00:00:00Z`).toISOString().startsWith(date);
  if (!ok) throw new Error('Invalid journal date (YYYY-MM-DD)');
  return date;
}

/** Top-level list items of a journal body, as { start, end } line ranges. */
function entryRanges(lines) {
  const ranges = [];
  let open = null;
  lines.forEach((line, i) => {
    if (BULLET_RE.test(line)) {
      open = { start: i, end: i + 1 };
      ranges.push(open);
    } else if (open && /^\s+\S/.test(line)) {
      open.end = i + 1;
    } else if (line.trim()) {
      open = null;
    }
  });
  return ranges;
}

const dedent = (block) => block.split('\n').map((line, i) => (i ? line.replace(/^ {1,2}/, '') : line.replace(BULLET_RE, ''))).join('\n');

function titleFrom(text) {
  const first = text.split('\n').find((line) => line.trim()) || '';
  const plain = first
    .replace(TIME_RE, '')
    .replace(/^\s*(?:#{1,6} |[-*+] |> |\[[ xX]\] )+/, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(^|\s)#[^\s#[]+/g, '$1')
    .replace(/[*`~<>&\\[\]|]+/g, '');
  return files.cleanTitle(plain).slice(0, 80).trim();
}

module.exports = {
  today() {
    return localDate(new Date(this.now()));
  },

  _journalFile(date) {
    return path.join(this.journalDir, `${assertDate(date)}.md`);
  },

  listJournals() {
    return files.listDir(this.journalDir)
      .map((e) => /^(\d{4}-\d{2}-\d{2})\.md$/.exec(e.name)?.[1])
      .filter(Boolean)
      .sort()
      .reverse();
  },

  readJournal({ date = this.today() } = {}) {
    const doc = this._doc(this._journalFile(date));
    return {
      date,
      markdown: doc ? doc.body : '',
      revision: doc ? crypto.createHash('sha1').update(doc.body, 'utf8').digest('hex') : null,
    };
  },

  writeJournal({ date = this.today(), markdown, expectedRevision } = {}) {
    const file = this._journalFile(date);
    return this._locked(() => this._saveBody(file, markdown, expectedRevision, { title: date, journal: date }));
  },

  /** Appends a quick note to a day's journal (today by default). Never conflicts. */
  capture({ text, date } = {}) {
    let note = String(text ?? '').replace(/\r\n?/g, '\n').trim();
    if (!note) throw new Error('Nothing to capture');
    if (note.length > MAX_CAPTURE_CHARS) throw new Error(`A quick note holds at most ${MAX_CAPTURE_CHARS} characters`);
    if (!note.includes('```')) note = note.replace(/\n\s*\n/g, '\n');
    const at = new Date(this.now());
    const day = date || localDate(at);
    const task = /^(?:[-*+] )?(\[[ xX]\]) /.exec(note);
    note = note.replace(/^(?:[-*+] )?(?:\[[ xX]\] )?/, '');
    const [first, ...rest] = note.split('\n');
    const entry = [`- ${task ? `${task[1]} ` : ''}${pad(at.getHours())}:${pad(at.getMinutes())} ${first}`, ...rest.map((line) => `  ${line}`)].join('\n');
    const file = this._journalFile(day);
    return this._locked(() => {
      let body = this._doc(file)?.body || '';
      const fence = files.openFence(body);
      if (fence) body = `${body}\n${fence}`;
      const last = body.split('\n').pop();
      const separator = !body ? '' : BULLET_RE.test(last) || /^\s+\S/.test(last) ? '\n' : '\n\n';
      const { revision } = this._saveBody(file, `${body}${separator}${entry}`, undefined, { title: day, journal: day });
      return { date: day, revision, key: entryKey(entry) };
    });
  },

  journalEntries({ date = this.today() } = {}) {
    const lines = this.readJournal({ date }).markdown.split('\n');
    return entryRanges(lines).map(({ start, end }) => {
      const block = lines.slice(start, end).join('\n');
      const text = dedent(block);
      return { key: entryKey(block), time: TIME_RE.exec(text)?.[2] || null, markdown: text };
    });
  },

  /**
   * Turns one quick note (`key`) or a whole journal day into a page, in a notebook or unfiled.
   * The journal keeps a `Moved to [[link]]` where the text was, so the day still shows it.
   */
  promoteEntry({ date, key = null, notebookId = null, title = '' } = {}) {
    const file = this._journalFile(date);
    return this._transaction((index) => {
      const body = this._doc(file)?.body || '';
      const lines = body.split('\n');
      let range = null;
      if (key) {
        range = entryRanges(lines).find((r) => entryKey(lines.slice(r.start, r.end).join('\n')) === key);
        if (!range) throw new Error('That quick note changed; reload the journal');
      }
      let content = range ? dedent(lines.slice(range.start, range.end).join('\n')) : body;
      if (!content.trim()) throw new Error('Nothing to promote');
      const time = range ? TIME_RE.exec(content)?.[2] : null;
      if (range) content = content.replace(TIME_RE, (_, box) => (box ? `- ${box}` : ''));

      const taken = new Set(Object.values(index.nodes).map((n) => noteRefs.fold(n.title)));
      const wanted = files.cleanTitle(title) || titleFrom(content) || `Note ${date}`;
      let unique = wanted;
      for (let n = 2; taken.has(noteRefs.fold(unique)); n += 1) unique = `${wanted} (${n})`;

      // The page is written first: an interruption can leave a copy, never a loss.
      const page = this._create(index, { kind: 'page', parentId: notebookId, title: unique, markdown: content, extra: { source: `journals/${date}` } });
      const link = `- ${time ? `${time} ` : ''}Moved to [[${page.title}]]`;
      if (range) lines.splice(range.start, range.end - range.start, link);
      this._saveBody(file, range ? lines.join('\n') : link, undefined, { title: date, journal: date });
      // A whole day takes its linked materials with it.
      const materials = range ? [] : this.materials({ date });
      if (materials.length) {
        const target = this._pathOf(index, index.nodes[page.id]);
        const written = this._doc(target);
        this._writeFile(target, { materials }, written.body, written.entries);
        const day = this._doc(file);
        this._writeFile(file, { materials: [] }, day.body, day.entries);
      }
      return page;
    });
  },

  /** Every note and notebook that has a tag: [{ kind, id, title, tags }]. */
  taggedNotes() {
    const out = this._allDocs().filter((d) => d.doc).map(({ kind, id, title, doc }) => ({
      kind, id, title, tags: [...doc.refs.tags.map((t) => t.tag), ...[].concat(doc.data.tags || []).map(String)],
    }));
    for (const node of Object.values(this._loadIndex().index.nodes)) {
      if (node.kind !== 'notebook' || node.deletedAt) continue;
      out.push({ kind: 'notebook', id: node.id, title: node.title, tags: [...[].concat(node.tags || []), ...[node.courseCode].filter(Boolean)] });
    }
    return out.filter((n) => n.tags.length);
  },

  /**
   * Ids of every note and notebook with a tag holding `text` (`#exam`, `#[[big idea]]`); all tagged ones for a
   * bare `#`. Unlike the tag index this has no limit, so a search misses nothing.
   */
  taggedIds(text) {
    const wanted = tagKey(String(text || '').trim().replace(/^#+(\[\[)?/, '').replace(/\]\]$/, ''));
    return this.taggedNotes().filter((n) => n.tags.some((tag) => tagKey(tag).includes(wanted))).map((n) => n.id);
  },

  /** Journal lines tagged `@Notebook`, newest day first. */
  _captures(notebook) {
    const wanted = noteRefs.fold(String(notebook).replace(/^@/, ''));
    const out = [];
    for (const date of this.listJournals()) {
      const doc = this._doc(this._journalFile(date));
      if (!doc) continue;
      const lines = doc.body.split('\n');
      const hits = [...new Set(doc.refs.notebooks.filter((n) => noteRefs.fold(n.name) === wanted).map((n) => n.line))];
      for (const line of hits.reverse()) {
        out.push({ kind: 'journal', id: date, title: date, line, text: noteSections.bare(lines[line - 1]).slice(0, 300) });
      }
      if (out.length >= MAX_CAPTURES) break;
    }
    return out.slice(0, MAX_CAPTURES);
  },

  /**
   * Lines in other notes that point at a page (`id`, `[[title]]` or `#title`) or mention a tag such
   * as a course code. Newest journal days come first, then pages.
   */
  references({ id = null, title = null, tag = null, notebook = null } = {}) {
    if (notebook) return this._captures(notebook);
    const names = new Set();
    if (id) {
      const page = this.readPage({ id });
      const { index } = this._loadIndex();
      const doc = this._doc(this._pathOf(index, index.nodes[id]));
      for (const name of [page.title, ...[].concat(doc?.data.aliases || [])]) names.add(noteRefs.fold(name));
    }
    if (title) names.add(noteRefs.fold(title));
    if (tag) names.add(noteRefs.fold(String(tag).replace(/^#/, '')));
    names.delete('');
    if (!names.size) return [];

    const out = [];
    const docs = this._allDocs()
      .filter((d) => d.doc && d.id !== id)
      .sort((a, b) => (a.kind === b.kind ? (a.kind === 'journal' ? b.id.localeCompare(a.id) : b.doc.mtimeMs - a.doc.mtimeMs) : a.kind === 'journal' ? -1 : 1));
    for (const { kind, id: sourceId, title: sourceTitle, doc } of docs) {
      const hits = new Set([
        ...doc.refs.links.filter((l) => names.has(noteRefs.fold(l.target))).map((l) => l.line),
        ...doc.refs.tags.filter((t) => names.has(noteRefs.fold(t.tag))).map((t) => t.line),
      ]);
      const lines = doc.body.split('\n');
      const source = { kind, id: sourceId, title: sourceTitle };
      // A journal day also brings what is written under a link to this page.
      const grouped = new Map();
      const covered = new Set();
      if (kind === 'journal' && hits.size) {
        for (const section of noteSections.sections(doc.body)) {
          if (!section.blocks.length || !names.has(noteRefs.fold(section.target))) continue;
          grouped.set(section.line, { line: section.line, blocks: section.blocks.map((b) => b.markdown) });
          for (const b of section.blocks) for (let n = b.start; n <= b.end; n += 1) covered.add(n);
        }
      }
      for (const line of [...hits].sort((a, b) => a - b)) {
        if (covered.has(line)) continue;
        const section = grouped.get(line);
        out.push({ ...source, line, text: lines[line - 1].trim().slice(0, 300), ...(section ? { section } : {}) });
      }
      // A page tagged in its frontmatter counts even without an inline mention.
      if (!hits.size && [].concat(doc.data.tags || []).some((t) => names.has(noteRefs.fold(t)))) out.push({ ...source, line: null, text: '' });
      if (out.length >= MAX_REFERENCES) break;
    }
    return out.slice(0, MAX_REFERENCES);
  },
};
