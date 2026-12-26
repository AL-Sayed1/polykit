// Spotlight's `+note`: a line for today's journal. Course codes become `#IT6011` tags, which is how a
// course notebook finds its mentions, and `@Notebook` ties the line to a notebook.
(function attachSpotlightNoteCommand(global) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const Refs = () => global.PolyKitNoteRefs || require('../../../shared/noteRefs');
  const Blocks = () => global.PolyKitNotebookBlocks || require('../../../shared/notebookBlocks');

  // Text that must reach the journal exactly as typed: cloze answers, code, links and [[page names]].
  const KEEP = /(\{\{[\s\S]*?\}\}|`[^`]*`|\[\[[^\]]*\]\]|\S+:\/\/\S+)/;
  // An optional "#", two to four letters, an optional space and four digits.
  const CODE = /(?<![\p{L}\p{N}_/@-])(#?)([A-Za-z]{2,4})( ?)(\d{4})(?![\p{L}\p{N}_/-])/gu;

  const codeKey = (value) => String(value || '').replace(/\s+/g, '').toUpperCase();

  /** Codes and names of the courses PolyKit already knows, from coursework addons, the timetable and decks. */
  function knownCourses({ courses = [], classSchedule = null, studyDecks = [] } = {}) {
    const known = new Map();
    const add = (code, name) => {
      const key = /[A-Z]{2,4}\d{4}/.exec(codeKey(code))?.[0];
      if (key && !known.has(key)) known.set(key, String(name || '').trim());
    };
    for (const c of courses || []) add(c?.code, c?.title);
    for (const c of classSchedule?.courses || []) add(`${c?.subject || ''}${c?.courseNumber || ''}`, c?.title);
    for (const d of studyDecks || []) add(d?.courseCode, d?.title);
    return known;
  }

  /** `@Two Words` is written `@[[Two Words]]` when a notebook has that name, longest name first. */
  function bracketNotebooks(text, notebooks) {
    const spaced = notebooks.filter((n) => Refs().notebookTag(n)?.startsWith('@[[')).sort((a, b) => b.length - a.length);
    return spaced.reduce((out, name) => {
      const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return out.replace(new RegExp(`(?<=^|\\s)@${escaped}(?![\\p{L}\\p{N}_-])`, 'giu'), () => `@[[${name}]]`);
    }, text);
  }

  /** { text (what is saved), courses: [{ code, name }], tags, notebooks, isCard } */
  function parse(body, known = new Map(), notebooks = []) {
    const found = new Map();
    const text = bracketNotebooks(String(body || '').trim(), notebooks)
      .split(KEEP)
      .map((part, i) => (i % 2 ? part : part.replace(CODE, (match, hash, letters, space, digits) => {
        const code = `${letters}${digits}`.toUpperCase();
        // A code nobody has heard of counts only when written like one ("IT6011", not "May 2026").
        const looksRight = !space && letters === letters.toUpperCase();
        if (!known.has(code) && !looksRight) return match;
        found.set(code, known.get(code) || '');
        return `#${code}`;
      })))
      .join('');
    const tags = [...new Set(Refs().extract(text).tags.map((t) => t.tag))].filter((t) => !found.has(t.toUpperCase()));
    const named = new Map(notebooks.map((n) => [Refs().fold(n), n]));
    return {
      text,
      notebooks: [...new Set(Refs().extract(text).notebooks.map((n) => named.get(Refs().fold(n.name))).filter(Boolean))],
      courses: [...found].map(([code, name]) => ({ code, name })),
      tags,
      isCard: Blocks().parse(text).blocks.length > 0,
    };
  }

  /** The preview row. With nothing typed, Enter opens today's journal. */
  function previewItem(body, { state, capture, openJournal, openSheet, notebooks = [] }) {
    const note = parse(body, knownCourses({ ...state, courses: global.PolyKitAddonSlots?.courseworkData?.('courses') }), notebooks);
    const base = { kind: 'cmd-preview', badge: 'NOTE', badgeClass: 'pill-accent', subBadge: "Today's Journal" };
    if (!note.text) {
      return {
        ...base,
        enterHint: "Enter ↵ to Open Today's Journal",
        title: 'Type a note, or press Enter to open the journal',
        label: "Today's Journal",
        chips: [],
        footer: 'Examples: "+note IT6011 ask about the rubric #exam" or "+note RTO :: time to restore"',
        action: openJournal,
      };
    }
    const named = note.courses.find((c) => c.name);
    return {
      ...base,
      quiet: true,
      enterHint: 'Enter ↵ to Save',
      title: note.text,
      label: note.text,
      chips: [
        ...note.notebooks.map((n) => ({ text: `@${n}`, cls: 'pill-submitted' })),
        ...note.courses.map((c) => ({ text: c.code, cls: 'pill-accent' })),
        ...note.tags.map((t) => ({ text: `#${t}`, cls: 'pill-neutral' })),
        ...(note.isCard ? [{ text: 'Becomes a flashcard', cls: 'pill-submitted' }] : []),
      ],
      footer: note.notebooks.length
        ? `Tagged to notebook ${note.notebooks.join(', ')}`
        : named ? `Linked to ${named.name}` : "Added to today's journal",
      edit: () => openSheet(note.text),
      action: () => capture(note.text),
    };
  }

  const api = { parse, knownCourses, previewItem };
  global.PolyKitSpotlightNote = api;
  if (node) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
