// Question types that addons add (api.study.registerQuestionType in src/renderer/core/addons.js).
// One registration covers the card's look, the question editor, Exam Mode grading and the type list, so an addon
// type works everywhere a built-in type does. Types are named "<addon id>:<name>".
(function attachStudyAddonQuestionTypes(global) {
  'use strict';

  // type → { isAnswered(card, answer), grade(card, answer, selfGrade) }
  const EXAM_HOOKS = new Map();
  // Types whose editor keeps the plain Answer box.
  const ANSWER_BOX_TYPES = new Set();
  // type → print(card), and its name
  const PRINT_HOOKS = new Map();
  const GRADE_KINDS = ['correct', 'wrong', 'ungraded'];

  /** Adds a type to the editor's "Question Type" list, under "From addons". */
  function addEditorTypeOption(type, label) {
    const select = typeof document !== 'undefined' ? document.getElementById('scard-type') : null;
    if (!select || [...select.options].some((o) => o.value === type)) return;
    let group = select.querySelector('optgroup[data-addon-types]');
    if (!group) {
      group = document.createElement('optgroup');
      group.label = 'From addons';
      group.dataset.addonTypes = '1';
      select.appendChild(group);
    }
    const opt = document.createElement('option');
    opt.value = type;
    opt.textContent = label;
    group.appendChild(opt);
  }

  /**
   * def: { type, label, render(q, deps), isAnswered?, grade?, editor?: { populate, render, collect }, answerBox?, print?(card) }.
   * widgets: the study widgets' own registerQuestionType, registerModalExtras and labels.
   */
  function register(def, widgets) {
    const type = String(def.type);
    widgets.labels[type] = String(def.label || type);
    if (typeof def.render === 'function') widgets.registerQuestionType(type, def.render);
    if (typeof def.isAnswered === 'function' || typeof def.grade === 'function') EXAM_HOOKS.set(type, { isAnswered: def.isAnswered, grade: def.grade });
    if (def.editor && typeof def.editor.render === 'function' && typeof def.editor.collect === 'function') widgets.registerModalExtras(type, def.editor);
    if (def.answerBox) ANSWER_BOX_TYPES.add(type);
    if (typeof def.print === 'function') PRINT_HOOKS.set(type, { print: def.print, label: widgets.labels[type] });
    addEditorTypeOption(type, widgets.labels[type]);
  }

  /** true/false from the addon, or undefined when the type has no hook (PolyKit then decides). */
  function isAnswered(card, answer) {
    const fn = EXAM_HOOKS.get(card?.type)?.isAnswered;
    if (typeof fn !== 'function') return undefined;
    try {
      return Boolean(fn(card, answer));
    } catch {
      return false;
    }
  }

  /** The Exam Mode result from the addon, or null when the type has no hook. A failing hook leaves it ungraded. */
  function grade(card, answer, selfGrade) {
    const fn = EXAM_HOOKS.get(card?.type)?.grade;
    if (typeof fn !== 'function') return null;
    const correctText = card.answerText || '—';
    try {
      const res = fn(card, answer, selfGrade) || {};
      return {
        kind: GRADE_KINDS.includes(res.kind) ? res.kind : 'ungraded',
        userText: String(res.userText ?? (answer ?? '')),
        correctText: String(res.correctText ?? correctText),
      };
    } catch {
      return { kind: 'ungraded', userText: String(answer ?? ''), correctText };
    }
  }

  /** What the addon puts on paper for a card, or null to print it as a flashcard. */
  function print(card) {
    const hook = PRINT_HOOKS.get(card?.type);
    if (!hook) return null;
    try {
      const out = hook.print(card);
      return out && Array.isArray(out.blocks) ? { label: hook.label, blocks: out.blocks, answer: Array.isArray(out.answer) ? out.answer : [] } : null;
    } catch {
      return null;
    }
  }

  const api = {
    register,
    print,
    isAnswered,
    grade,
    showsAnswerBox: (type) => ANSWER_BOX_TYPES.has(String(type)),
    isAddonType: (type) => /^[a-z][a-z0-9-]{1,39}:[a-z][a-z0-9-]{0,39}$/.test(String(type || '')),
  };
  global.PolyKitAddonQuestionTypes = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
