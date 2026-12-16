'use strict';

// PolyNotebooks over MCP: create freely, read and edit by id. An AI may make a new notebook or page and gets its
// id back; anything that already exists is reachable only by an id the user copied from the app. There is
// deliberately no tool that lists the notebook tree, searches notes, reads the journal, moves or deletes.
// Anything that is not a live page or notebook gives the same "not found".
const { z } = require('zod');
const { READ_ONLY_ANNOTATIONS } = require('../annotations');
const { registerTool, describeActions } = require('../lib/actionTool');
const blocks = require('../../shared/notebookBlocks');

const TOOL_NAMES = Object.freeze(['polykit_notes_read', 'polykit_notes_write']);

const MAX_MARKDOWN = 500000;
const PAGE_ID_RE = /^pg_[a-f0-9]{16}$/;
const NOTEBOOK_ID_RE = /^nb_[a-f0-9]{16}$/;

const ACTIONS = {
  update_page: { required: ['page_id', 'markdown', 'expected_revision'], note: 'replaces the page body' },
  append: { required: ['page_id', 'markdown', 'expected_revision'], note: 'adds to the end of the page' },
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

  function readNote({ page_id }) {
    liveNode(page_id, 'page');
    const store = stores.notebookStore();
    const page = store.readPage({ id: page_id });
    const inDeck = new Set(stores.studyDeckStore().notebookCardsForPage(page_id).map((c) => c.blockId));
    return {
      success: true,
      page: {
        id: page.id,
        title: page.title,
        revision: page.revision,
        updatedAt: page.updatedAt,
        tags: page.tags,
        materials: store.materials({ pageId: page_id }).map((m) => ({ name: m.name, kind: m.kind })),
        cards: blocks.parse(page.markdown).blocks.map((b) => ({
          blockId: b.id,
          kind: b.kind,
          line: b.line,
          text: b.text,
          inDeck: Boolean(b.id && inDeck.has(b.id)),
        })),
        markdown: page.markdown,
      },
    };
  }

  /** Card counts only: the sync result also names the notebook's deck, whose id the user did not share. */
  const cardCounts = ({ deckId, deckTitle, ...counts }) => counts;

  async function saveBody(page, markdown, expectedRevision) {
    const warnings = [];
    try {
      const draft = await checkSave(deps, 'page', { id: page.id, markdown }, warnings);
      const saved = stores.cardSync().save({ pageId: page.id, markdown: draft.markdown, expectedRevision });
      notify({ kind: 'content', id: page.id }, saved.sync);
      return {
        success: true,
        page: { id: page.id, title: page.title, revision: saved.revision },
        cards: cardCounts(saved.sync),
        ...(warnings.length ? { warnings } : {}),
      };
    } catch (err) {
      if (err.code !== 'REVISION_CONFLICT') throw err;
      return {
        success: false,
        code: 'REVISION_CONFLICT',
        current_revision: err.actualRevision,
        error: 'The page changed since you read it. Nothing was written.',
        hint: 'Call polykit_notes_read again, merge your change into the new markdown, and send its revision as expected_revision.',
      };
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
    if (args.action === 'update_page') return saveBody(page, args.markdown, args.expected_revision);
    const current = store.readPage({ id: page.id }).markdown;
    // The revision check in `save` rejects the append if the page changed since the AI read it.
    return saveBody(page, current ? `${current}\n\n${args.markdown}` : args.markdown, args.expected_revision);
  }

  registerTool(server, {
    name: 'polykit_notes_read',
    description:
      `Read ONE PolyNotebooks page the user has shared by id (read-only). Input: \`page_id\` (string, required, \`pg_...\`). There is no way to list or search notes; ${HOW_TO_GET_ID} Returns \`{ success, page: { id, title, revision, updatedAt, tags, materials: [{ name, kind }], cards: [{ blockId, kind, line, text, inDeck }], markdown } }\`. Keep \`revision\` for polykit_notes_write.`,
    shape: { page_id: z.string().max(40).describe('Page id copied by the user from PolyKit.') },
    annotations: READ_ONLY_ANNOTATIONS,
    run: readNote,
  });

  registerTool(server, {
    name: 'polykit_notes_write',
    description:
      `Create new PolyNotebooks notebooks and pages, or edit a page by id (local data only; cannot delete or move anything). Creating needs no id and returns the new one; editing an existing page needs its \`page_id\`, and there is no way to list or search notes. Inputs (snake_case): \`action\` (required), \`page_id\` (update_page, append), \`notebook_id\` (create_page, optional), \`title\` (create_notebook, create_page), \`course_code\` (create_notebook, optional), \`markdown\` (string), \`expected_revision\` (the \`revision\` from polykit_notes_read or create_page). A stale revision returns \`{ success: false, code: "REVISION_CONFLICT", current_revision, hint }\` and writes nothing. Card lines (\`::\`, \`>>\`, \`{{cloze}}\`) sync to Study Hub: keep their \`^b-...\` anchors (see polykit_schema_guide topic "polynotes"). Returns \`{ success, notebook: { id, title } }\` for create_notebook; otherwise \`{ success, page: { id, title, revision }, cards }\` (create_page also gives \`page.notebook_id\`, null when unfiled). Actions: ${describeActions(ACTIONS)}.`,
    actions: ACTIONS,
    shape: {
      page_id: z.string().max(40).optional().describe('Page id copied by the user (update_page, append).'),
      notebook_id: z.string().max(40).optional().describe('Notebook to put the new page in: an id the user copied or one create_notebook returned. Omit for an unfiled page (create_page).'),
      title: z.string().min(1).max(200).optional().describe('Title of the new notebook or page (create_notebook, create_page).'),
      course_code: z.string().min(1).max(40).optional().describe('Course code of the new notebook, e.g. IT6011 (create_notebook).'),
      markdown: z.string().max(MAX_MARKDOWN).optional().describe('Markdown to write: the whole body (update_page), the addition (append) or the first content (create_page).'),
      expected_revision: z.string().max(64).optional().describe('Revision returned by polykit_notes_read or create_page (update_page, append).'),
    },
    annotations: downloadAnnotations,
    run: writeNote,
  });
}

module.exports = { register, TOOL_NAMES };
