// Pure editing operations for the CodeRunner code editor (UMD, no DOM). Every operation takes an editor state
// { value, start, end } (selection offsets) and returns the next state, or null when the browser default
// should apply. The renderer (features/study/questionTypes/codeEditor.js) wires these to key events and keeps
// its own undo/redo history (createHistory) so programmatic edits stay undoable with Ctrl+Z / Ctrl+Y.
(function attachPolyKitCodeEditKit(global) {
  'use strict';

  const OPEN_TO_CLOSE = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'", '`': '`' };
  const CLOSERS = new Set([')', ']', '}']);
  const QUOTES = new Set(['"', "'", '`']);

  function st(value, start, end = start) {
    return { value, start, end };
  }

  function lineStartOf(value, pos) {
    return value.lastIndexOf('\n', pos - 1) + 1;
  }

  function lineEndOf(value, pos) {
    const e = value.indexOf('\n', pos);
    return e < 0 ? value.length : e;
  }

  function leadingWs(line) {
    return (line.match(/^[ \t]*/) || [''])[0];
  }

  function replaceRange(s, from, to, text, caretFromInsertStart) {
    const value = s.value.slice(0, from) + text + s.value.slice(to);
    const caret = from + (caretFromInsertStart ?? text.length);
    return st(value, caret);
  }

  // Typing a printable character: auto-close pairs, wrap selections, overtype closers, dedent on `}`.
  function typeChar(s, ch, opts = {}) {
    const { value, start, end } = s;
    const next = value[end] || '';
    const prev = value[start - 1] || '';
    const hasSel = end > start;
    const unit = opts.indentUnit || '    ';

    if (!hasSel && (CLOSERS.has(ch) || QUOTES.has(ch)) && next === ch) {
      // Overtype a closer / closing quote that we (or the user) already have.
      if (QUOTES.has(ch)) {
        const before = value.slice(lineStartOf(value, start), start);
        const count = before.split(ch).length - 1;
        if (count % 2 === 1) return st(value, start + 1);
      } else {
        return st(value, start + 1);
      }
    }

    if (OPEN_TO_CLOSE[ch]) {
      const close = OPEN_TO_CLOSE[ch];
      if (hasSel) {
        const inner = value.slice(start, end);
        const v = value.slice(0, start) + ch + inner + close + value.slice(end);
        return { value: v, start: start + 1, end: end + 1 };
      }
      const nextOk = next === '' || /[\s)\]};,:]/.test(next);
      if (QUOTES.has(ch)) {
        if (/[A-Za-z0-9_\\]/.test(prev) || !nextOk) return null;
        if (ch === "'" && opts.language && /^(?:rust|haskell)$/.test(opts.language)) return null;
      } else if (!nextOk) {
        return null;
      }
      return replaceRange(s, start, end, ch + close, 1);
    }

    if (ch === '}' && !hasSel) {
      const ls = lineStartOf(value, start);
      const before = value.slice(ls, start);
      if (/^[ \t]+$/.test(before)) {
        const trimmed = before.endsWith(unit) ? before.slice(0, -unit.length) : before.replace(/[ \t]$/, '');
        const v = value.slice(0, ls) + trimmed + '}' + value.slice(start);
        return st(v, ls + trimmed.length + 1);
      }
    }
    return null;
  }

  // Backspace: delete an empty auto-closed pair, or a whole indent unit inside leading whitespace.
  function backspace(s, opts = {}) {
    const { value, start, end } = s;
    if (end > start || start === 0) return null;
    const prev = value[start - 1];
    const next = value[start];
    if (OPEN_TO_CLOSE[prev] && OPEN_TO_CLOSE[prev] === next) {
      return st(value.slice(0, start - 1) + value.slice(start + 1), start - 1);
    }
    const unit = opts.indentUnit || '    ';
    const ls = lineStartOf(value, start);
    const before = value.slice(ls, start);
    if (before.length >= 2 && /^ +$/.test(before)) {
      const remove = before.length % unit.length || unit.length;
      return st(value.slice(0, start - remove) + value.slice(start), start - remove);
    }
    return null;
  }

  function opensBlock(textBefore, language) {
    const t = textBefore.replace(/\s+$/, '');
    if (/[{[(]$/.test(t)) return true;
    if (/^(?:python3|python)$/.test(String(language || '')) && /:$/.test(t) && !/^\s*#/.test(t)) return true;
    if (/^(?:ruby|lua|pascal|octave|bash)$/.test(String(language || '')) && /\b(?:do|then|begin|function)\s*$/.test(t)) return true;
    return false;
  }

  // Enter: keep indentation, indent after an opening bracket / Python colon, split `{|}` onto three lines.
  function enter(s, opts = {}) {
    const { value, start, end } = s;
    const unit = opts.indentUnit || '    ';
    const ls = lineStartOf(value, start);
    const line = value.slice(ls, start);
    const indent = leadingWs(line);
    const prev = value.slice(0, start).replace(/[ \t]+$/, '').slice(-1);
    const next = value[end] || '';
    if (OPEN_TO_CLOSE[prev] && OPEN_TO_CLOSE[prev] === next && !QUOTES.has(prev)) {
      const text = '\n' + indent + unit + '\n' + indent;
      return replaceRange(s, start, end, text, 1 + indent.length + unit.length);
    }
    const extra = opensBlock(line, opts.language) ? unit : '';
    return replaceRange(s, start, end, '\n' + indent + extra);
  }

  function selectedLineRange(s) {
    const from = lineStartOf(s.value, s.start);
    let toPos = s.end > s.start && s.value[s.end - 1] === '\n' ? s.end - 1 : s.end;
    const to = lineEndOf(s.value, Math.max(toPos, from));
    return { from, to };
  }

  // Tab: insert an indent unit, or indent every selected line when the selection spans lines.
  function indent(s, opts = {}) {
    const unit = opts.indentUnit || '    ';
    const { value, start, end } = s;
    if (!value.slice(start, end).includes('\n')) return replaceRange(s, start, end, unit);
    const { from, to } = selectedLineRange(s);
    const lines = value.slice(from, to).split('\n');
    const out = lines.map((l) => (l.length ? unit + l : l)).join('\n');
    const added = out.length - (to - from);
    return { value: value.slice(0, from) + out + value.slice(to), start: start + (lines[0].length ? unit.length : 0), end: end + added };
  }

  // Shift+Tab: remove up to one indent unit from every selected line.
  function outdent(s, opts = {}) {
    const unit = opts.indentUnit || '    ';
    const { value, start, end } = s;
    const { from, to } = selectedLineRange(s);
    const lines = value.slice(from, to).split('\n');
    let firstRemoved = 0;
    const out = lines
      .map((l, i) => {
        const n = l.startsWith('\t') ? 1 : Math.min(unit.length, (l.match(/^ */) || [''])[0].length);
        if (i === 0) firstRemoved = n;
        return l.slice(n);
      })
      .join('\n');
    const removed = to - from - out.length;
    const nextStart = Math.max(from, start - firstRemoved);
    return { value: value.slice(0, from) + out + value.slice(to), start: nextStart, end: Math.max(nextStart, end - removed) };
  }

  // Ctrl+/ (⌘/ on macOS): toggle a line comment on the selected lines.
  function toggleComment(s, token) {
    const tok = String(token || '//');
    const { value, start, end } = s;
    const { from, to } = selectedLineRange(s);
    const lines = value.slice(from, to).split('\n');
    const nonEmpty = lines.filter((l) => l.trim());
    if (!nonEmpty.length) return null;
    const allCommented = nonEmpty.every((l) => l.trimStart().startsWith(tok));
    let out;
    if (allCommented) {
      out = lines.map((l) => {
        const ws = leadingWs(l);
        const rest = l.slice(ws.length);
        if (!rest.startsWith(tok)) return l;
        const after = rest.slice(tok.length);
        return ws + (after.startsWith(' ') ? after.slice(1) : after);
      });
    } else {
      const minIndent = Math.min(...nonEmpty.map((l) => leadingWs(l).length));
      out = lines.map((l) => (l.trim() ? l.slice(0, minIndent) + tok + ' ' + l.slice(minIndent) : l));
    }
    const joined = out.join('\n');
    const delta = joined.length - (to - from);
    const firstDelta = out[0].length - lines[0].length;
    return {
      value: value.slice(0, from) + joined + value.slice(to),
      start: Math.max(from, start + firstDelta),
      end: Math.max(from, end + delta),
    };
  }

  // Finds the bracket matching the one before/at the caret. Returns [a, b] offsets or null.
  function matchBracket(value, pos) {
    const pairs = { '(': ')', '[': ']', '{': '}' };
    const rev = { ')': '(', ']': '[', '}': '{' };
    const candidates = [pos - 1, pos];
    for (const p of candidates) {
      const ch = value[p];
      if (pairs[ch]) {
        let depth = 0;
        for (let i = p; i < value.length; i++) {
          if (value[i] === ch) depth++;
          else if (value[i] === pairs[ch] && --depth === 0) return [p, i];
        }
      } else if (rev[ch]) {
        let depth = 0;
        for (let i = p; i >= 0; i--) {
          if (value[i] === ch) depth++;
          else if (value[i] === rev[ch] && --depth === 0) return [i, p];
        }
      }
    }
    return null;
  }

  // Undo/redo history of editor states. `record(prev, kind)` is called with the state BEFORE an edit;
  // consecutive typing/deleting within `coalesceMs` and without a word boundary collapses into one step.
  function createHistory({ limit = 500, coalesceMs = 600, now = () => Date.now() } = {}) {
    const undoStack = [];
    const redoStack = [];
    let lastKind = '';
    let lastAt = 0;
    return {
      record(prev, kind = 'other', boundary = false) {
        const t = now();
        const coalesce = (kind === 'type' || kind === 'delete') && kind === lastKind && t - lastAt < coalesceMs && undoStack.length;
        if (!coalesce) {
          undoStack.push({ value: prev.value, start: prev.start, end: prev.end });
          if (undoStack.length > limit) undoStack.shift();
        }
        redoStack.length = 0;
        lastKind = boundary ? '' : kind;
        lastAt = t;
      },
      undo(current) {
        if (!undoStack.length) return null;
        redoStack.push({ ...current });
        lastKind = '';
        return undoStack.pop();
      },
      redo(current) {
        if (!redoStack.length) return null;
        undoStack.push({ ...current });
        lastKind = '';
        return redoStack.pop();
      },
      breakCoalescing() {
        lastKind = '';
      },
      canUndo: () => undoStack.length > 0,
      canRedo: () => redoStack.length > 0,
      clear() {
        undoStack.length = 0;
        redoStack.length = 0;
        lastKind = '';
      },
    };
  }

  const api = { typeChar, backspace, enter, indent, outdent, toggleComment, matchBracket, createHistory, OPEN_TO_CLOSE };
  global.PolyKitCodeEditKit = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
