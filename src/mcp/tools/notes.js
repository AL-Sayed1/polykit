'use strict';

// PolyNotebooks over MCP: create freely, read and edit by id. An AI may make a new notebook or page and gets its
// id back; anything that already exists is reachable only by an id the user copied from the app. There is
// deliberately no tool that lists the notebook tree, searches notes, reads the journal, moves or deletes.
// Anything that is not a live page or notebook gives the same "not found".
const { z } = require('zod');
const { READ_ONLY_ANNOTATIONS } = require('../annotations');
const { registerTool, describeActions } = require('../lib/actionTool');
const blocks = require('../../shared/notebookBlocks');
const { applyEdits, keepAnchors, changedPart } = require('../../services/notes/textEdits');

const TOOL_NAMES = Object.freeze(['polykit_notes_read', 'polykit_notes_write']);

const MAX_MARKDOWN = 500000;
const MAX_EDITS = 50;
const MAX_MATCHES = 50;
const TRIES = 4; // when the page is being typed on while an edit is saved
const PAGE_ID_RE = /^pg_[a-f0-9]{16}$/;
const NOTEBOOK_ID_RE = /^nb_[a-f0-9]{16}$/;

const ACTIONS = {
  edit_page: { required: ['page_id', 'edits'], optional: ['expected_revision'], note: 'replaces, inserts or removes parts in place; the usual way to change a page' },
  append: { required: ['page_id', 'markdown'], optional: ['expected_revision'], note: 'adds to the end of the page' },
  update_page: { required: ['page_id', 'markdown', 'expected_revision'], note: 'replaces the whole page body; only for a full rewrite' },
  create_notebook: { required: ['title'], optional: ['course_code'], note: 'makes a new notebook and returns its id' },
  create_page: { required: ['title'], optional: ['notebook_id', 'markdown'], note: 'in that notebook, or unfiled at the top level without `notebook_id`' },
};

const HOW_TO_GET_ID = 'Ask the user to open it in PolyKit and press Copy ID (page: Notebooks ribbon; notebook: right-click it in the sidebar).';

const { checkSave } = require('../addonContent');

function register(server, ctx) {
  const { deps, stores, downloadAnnotations } = ctx;

  const notify = (change, sync) => {
    try {
      deps.onNotebookChanged?.(change, sync);
    } catch {
      // best-effort push; never fail the tool call
    }
  };

  /** The live node of the asked kind, or a not-found error that says nothing about what exists. */
  function liveNode(id, kind) {
    const label = kind === 'page' ? 'Page' : 'Notebook';
    const pattern = kind === 'page' ? PAGE_ID_RE : NOTEBOOK_ID_RE;
    if (pattern.test(String(id))) {
      try {
        const { node } = stores.notebookStore().context({ id });
        if (node.kind === kind && !node.deletedAt) return node;
      } catch {
        // unknown id
      }
    }
    throw new Error(`${label} not found. ${HOW_TO_GET_ID}`);
  }

  function readNote({ page_id, start_line, end_line, find }) {
    liveNode(page_id, 'page');
    const store = stores.notebookStore();
    const page = store.readPage({ id: page_id });
    const lines = page.markdown.split('\n');
    const base = { id: page.id, title: page.title, revision: page.revision, totalLines: lines.length };
    if (find !== undefined) {
      if (start_line || end_line) throw new Error('Use either `find` or `start_line`/`end_line`, not both.');
      const wanted = find.toLowerCase();
      const hits = lines.flatMap((text, i) => (text.toLowerCase().includes(wanted) ? [{ line: i + 1, text: text.slice(0, 500) }] : []));
      return { success: true, page: { ...base, matchCount: hits.length, matches: hits.slice(0, MAX_MATCHES) } };
    }
    const from = start_line || 1;
    const to = Math.min(end_line || lines.length, lines.length);
    if (from > to) throw new Error(`There are no lines ${from} to ${end_line || lines.length}: the page has ${lines.length}.`);
    const inDeck = new Set(stores.studyDeckStore().notebookCardsForPage(page_id).map((c) => c.blockId));
    return {
      success: true,
      page: {
        ...base,
        ...(start_line || end_line ? { startLine: from, endLine: to } : {}),
        updatedAt: page.updatedAt,
        tags: page.tags,
        materials: store.materials({ pageId: page_id }).map((m) => ({ name: m.name, kind: m.kind })),
        cards: blocks.parse(page.markdown).blocks.filter((b) => b.line >= from && b.line <= to).map((b) => ({
          blockId: b.id,
          kind: b.kind,
          line: b.line,
          text: b.text,
          inDeck: Boolean(b.id && inDeck.has(b.id)),
        })),
        markdown: lines.slice(from - 1, to).join('\n'),
      },
    };
  }

  /** Card counts only: the sync result also names the notebook's deck, whose id the user did not share. */
  const cardCounts = ({ deckId, deckTitle, ...counts }) => counts;

  const conflict = (revision) => ({
    success: false,
    code: 'REVISION_CONFLICT',
    current_revision: revision,
    error: 'The page changed since you read it. Nothing was written.',
    hint: 'Call polykit_notes_read again, make your change on what it says now, and send its revision as expected_revision.',
  });

  /** `before`: the text this change was made from, to show what is different now. */
  async function saveBody(page, markdown, expectedRevision, before = null) {
    const warnings = [];
    try {
      const draft = await checkSave(deps, 'page', { id: page.id, markdown }, warnings);
      const saved = stores.cardSync().save({ pageId: page.id, markdown: draft.markdown, expectedRevision });
      notify({ kind: 'content', id: page.id }, saved.sync);
      return {
        success: true,
        page: { id: page.id, title: page.title, revision: saved.revision },
        cards: cardCounts(saved.sync),
        ...(before === null ? {} : { changed: changedPart(before, saved.markdown) }),
        ...(warnings.length ? { warnings } : {}),
      };
    } catch (err) {
      if (err.code !== 'REVISION_CONFLICT') throw err;
      return conflict(err.actualRevision);
    }
  }

  async function writeNote(args) {
    const store = stores.notebookStore();
    if (args.action === 'create_notebook') {
      const node = store.createNode({ kind: 'notebook', title: args.title, courseCode: args.course_code || null });
      notify({ kind: 'tree', id: node.id });
      return { success: true, notebook: { id: node.id, title: node.title } };
    }
    if (args.action === 'create_page') {
      // A notebook that was named must be a live one: a bad id never falls back to an unfiled page.
      const parentId = args.notebook_id === undefined ? null : liveNode(args.notebook_id, 'notebook').id;
      const warnings = [];
      const draft = await checkSave(deps, 'page', { title: args.title, markdown: args.markdown || '' }, warnings);
      const node = store.createNode({ kind: 'page', parentId, title: draft.title, markdown: draft.markdown });
      const sync = stores.cardSync().sync(node.id);
      notify({ kind: 'tree', id: node.id }, sync);
      return {
        success: true,
        page: { id: node.id, title: node.title, notebook_id: parentId, revision: store.readPage({ id: node.id }).revision },
        cards: cardCounts(sync),
        ...(warnings.length ? { warnings } : {}),
      };
    }
    const page = liveNode(args.page_id, 'page');
    if (args.action === 'update_page') {
      const { markdown } = store.readPage({ id: page.id });
      return saveBody(page, keepAnchors(markdown, args.markdown.replace(/\r\n?/g, '\n')), args.expected_revision);
    }
    // Made on the text as it is now. Without `expected_revision`, typing that lands meanwhile only means another try.
    for (let left = TRIES; ; left -= 1) {
      const { markdown, revision } = store.readPage({ id: page.id });
      if (args.expected_revision && args.expected_revision !== revision) return conflict(revision);
      const next = args.action === 'edit_page' ? applyEdits(markdown, args.edits) : markdown ? `${markdown}\n\n${args.markdown}` : args.markdown;
      if (next.length > MAX_MARKDOWN) throw new Error(`The page would be too long (${MAX_MARKDOWN} characters at most). Nothing was written.`);
      const res = await saveBody(page, next, revision, markdown);
      if (res.success || args.expected_revision || left <= 1) return res;
    }
  }

  registerTool(server, {
    name: 'polykit_notes_read',
    description:
      `Read ONE PolyNotebooks page the user has shared by id (read-only). Inputs: \`page_id\` (string, required, \`pg_...\`); for a long page, either \`start_line\` and \`end_line\` (1-based, inclusive) to read a part, or \`find\` (text, any case) to get only the matching lines as \`page: { id, title, revision, totalLines, matchCount, matches: [{ line, text }] }\`. There is no way to list or search notes; ${HOW_TO_GET_ID} Returns \`{ success, page: { id, title, revision, totalLines, updatedAt, tags, materials: [{ name, kind }], cards: [{ blockId, kind, line, text, inDeck }], markdown } }\` (with \`startLine\` and \`endLine\` for a part). Change a page with polykit_notes_write action "edit_page".`,
    shape: {
      page_id: z.string().max(40).describe('Page id copied by the user from PolyKit.'),
      start_line: z.number().int().min(1).optional().describe('First line to return, from 1. Omit to start at the top.'),
      end_line: z.number().int().min(1).optional().describe('Last line to return, included. Omit to read to the end.'),
      find: z.string().min(1).max(200).optional().describe('Return only the lines holding this text (any case), with their line numbers. Not with start_line or end_line.'),
    },
    annotations: READ_ONLY_ANNOTATIONS,
    run: readNote,
  });

  registerTool(server, {
    name: 'polykit_notes_write',
    description:
      `Create new PolyNotebooks notebooks and pages, or change a page by id the way you edit a file (local data only; cannot delete or move anything). Creating needs no id and returns the new one; editing an existing page needs its \`page_id\`, and there is no way to list or search notes. To change an existing page, use "edit_page" with \`edits: [{ old_text, new_text, replace_all? }]\`: \`old_text\` is copied exactly from polykit_notes_read and must be on the page once (add surrounding text, or set \`replace_all\`). To insert, put the neighbouring text in both; to remove, send an empty \`new_text\`. Edits apply in order, all or none, and nothing else on the page changes. Do not resend a whole page to change a part. Inputs (snake_case): \`action\` (required), \`page_id\` (edit_page, append, update_page), \`edits\` (edit_page), \`notebook_id\` (create_page, optional), \`title\` (create_notebook, create_page), \`course_code\` (create_notebook, optional), \`markdown\` (append, update_page, create_page), \`expected_revision\` (the \`revision\` from polykit_notes_read or a write; required for update_page, otherwise only to refuse the change if the page is different by now). A stale revision returns \`{ success: false, code: "REVISION_CONFLICT", current_revision, hint }\` and writes nothing. Card lines (\`::\`, \`>>\`, \`{{cloze}}\`) sync to Study Hub: leave their \`^b-...\` anchors alone (see polykit_schema_guide topic "polynotes"). Returns \`{ success, notebook: { id, title } }\` for create_notebook; otherwise \`{ success, page: { id, title, revision }, cards }\`, with \`changed: { startLine, endLine, markdown }\` (the new text there) for edit_page and append (create_page also gives \`page.notebook_id\`, null when unfiled). Actions: ${describeActions(ACTIONS)}.`,
    actions: ACTIONS,
    shape: {
      page_id: z.string().max(40).optional().describe('Page id copied by the user (edit_page, append, update_page).'),
      notebook_id: z.string().max(40).optional().describe('Notebook to put the new page in: an id the user copied or one create_notebook returned. Omit for an unfiled page (create_page).'),
      title: z.string().min(1).max(200).optional().describe('Title of the new notebook or page (create_notebook, create_page).'),
      course_code: z.string().min(1).max(40).optional().describe('Course code of the new notebook, e.g. IT6011 (create_notebook).'),
      markdown: z.string().max(MAX_MARKDOWN).optional().describe('Markdown to write: the whole body (update_page), the addition (append) or the first content (create_page).'),
      edits: z.array(z.object({
        old_text: z.string().min(1).max(MAX_MARKDOWN).describe('Text on the page to replace, copied exactly, line breaks included. Enough of it to appear only once.'),
        new_text: z.string().max(MAX_MARKDOWN).describe('What to put there. Empty removes old_text.'),
        replace_all: z.boolean().optional().describe('Replace every place old_text appears (default false).'),
      }).strict()).min(1).max(MAX_EDITS).optional().describe('Changes to make in place, in order; all or none (edit_page).'),
      expected_revision: z.string().max(64).optional().describe('Revision returned by polykit_notes_read or a write. Required for update_page; optional for edit_page and append, where a different revision then refuses the change.'),
    },
    annotations: downloadAnnotations,
    run: writeNote,
  });
}

module.exports = { register, TOOL_NAMES };
