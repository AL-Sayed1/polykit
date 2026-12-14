// Study Hub CodeRunner: lightweight IDE-style code editor (Stage K2).
// A transparent <textarea> sits over a syntax-highlighted <pre> (src/shared/codeHighlight.js). All edits go
// through src/shared/codeEditKit.js and an editor-owned undo/redo history, so auto-closed pairs, indentation and
// comment toggles are undoable with the platform shortcuts (Ctrl+Z / Ctrl+Y on Windows, ⌘Z / ⇧⌘Z on macOS).
// No CDN, no injected <style>/<script>; styles live in styles/23-coderunner.css.
(function attachPolyKitCodeEditor(global) {
  'use strict';

  const hl = global.PolyKitCodeHighlight;
  const kit = global.PolyKitCodeEditKit;
  const langs = global.PolyKitCodeLanguages;
  const platform = global.PolyKitPlatform;
  if (!hl || !kit || !langs || !platform) return;

  const INDENT_UNIT = '    ';

  function escapeHtml(v) {
    return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // Highlighted HTML with the matching bracket pair wrapped in .pk-code-bracket (all text escaped).
  function renderHtml(value, language, marks) {
    const tokens = hl.tokenize(value, language);
    if (!marks || !marks.length) {
      return tokens.map((t) => (t.t === 'text' ? escapeHtml(t.v) : `<span class="pk-tok-${t.t}">${escapeHtml(t.v)}</span>`)).join('');
    }
    const markSet = new Set(marks);
    let offset = 0;
    let html = '';
    for (const t of tokens) {
      let chunk = '';
      for (let i = 0; i < t.v.length; i++) {
        const ch = escapeHtml(t.v[i]);
        chunk += markSet.has(offset + i) ? `<span class="pk-code-bracket">${ch}</span>` : ch;
      }
      offset += t.v.length;
      html += t.t === 'text' ? chunk : `<span class="pk-tok-${t.t}">${chunk}</span>`;
    }
    return html;
  }

  function create(host, opts = {}) {
    if (!host) throw new Error('PolyKitCodeEditor.create needs a host element');
    let language = langs.normalizeLanguageId(opts.language) || 'plain';
    const readOnly = Boolean(opts.readOnly);
    const onChange = typeof opts.onChange === 'function' ? opts.onChange : null;
    const onRunShortcut = typeof opts.onRunShortcut === 'function' ? opts.onRunShortcut : null;
    const history = kit.createHistory();
    let tabMovesFocus = false;

    const root = document.createElement('div');
    root.className = 'pk-code-editor' + (readOnly ? ' is-readonly' : '');
    root.dataset.lang = language;
    const gutter = document.createElement('pre');
    gutter.className = 'pk-code-gutter';
    gutter.setAttribute('aria-hidden', 'true');
    const body = document.createElement('div');
    body.className = 'pk-code-body';
    const pre = document.createElement('pre');
    pre.className = 'pk-code-highlight';
    pre.setAttribute('aria-hidden', 'true');
    const code = document.createElement('code');
    pre.appendChild(code);
    const ta = document.createElement('textarea');
    ta.className = 'pk-code-input';
    ta.spellcheck = false;
    ta.setAttribute('autocapitalize', 'off');
    ta.setAttribute('autocomplete', 'off');
    ta.setAttribute('autocorrect', 'off');
    ta.setAttribute('wrap', 'off');
    ta.setAttribute('aria-label', opts.ariaLabel || `${langs.languageLabel(language)} code editor`);
    ta.readOnly = readOnly;
    ta.value = String(opts.value ?? '');
    body.append(pre, ta);
    root.append(gutter, body);
    host.replaceChildren(root);

    const minLines = Math.max(3, Number(opts.minLines) || 8);
    const maxLines = Math.max(minLines, Number(opts.maxLines) || 28);

    function state() {
      return { value: ta.value, start: ta.selectionStart, end: ta.selectionEnd };
    }

    function render() {
      const value = ta.value;
      const marks = document.activeElement === ta && ta.selectionStart === ta.selectionEnd ? kit.matchBracket(value, ta.selectionStart) : null;
      code.innerHTML = renderHtml(value, language, marks) + '\n';
      const lineCount = value.split('\n').length;
      gutter.textContent = Array.from({ length: lineCount }, (_, i) => String(i + 1)).join('\n');
      root.style.setProperty('--pk-code-lines', String(Math.min(maxLines, Math.max(minLines, lineCount))));
      syncScroll();
    }

    function syncScroll() {
      pre.style.transform = `translate(${-ta.scrollLeft}px, ${-ta.scrollTop}px)`;
      gutter.scrollTop = ta.scrollTop;
    }

    function emit() {
      if (onChange) onChange(ta.value);
    }

    function apply(next, kind = 'other', boundary = false) {
      if (!next) return false;
      history.record(state(), kind, boundary);
      ta.value = next.value;
      ta.setSelectionRange(next.start, next.end ?? next.start);
      render();
      emit();
      return true;
    }

    function restore(snap) {
      if (!snap) return;
      ta.value = snap.value;
      ta.setSelectionRange(snap.start, snap.end);
      render();
      emit();
    }

    function onKeyDown(ev) {
      if (readOnly || ev.isComposing) return;
      const mod = platform.isModKey(ev);
      const key = ev.key;
      if (key === 'Escape') {
        tabMovesFocus = true;
        return;
      }
      if (mod && !ev.altKey) {
        const k = key.toLowerCase();
        if (k === 'z' && !ev.shiftKey) {
          ev.preventDefault();
          restore(history.undo(state()));
          return;
        }
        if ((k === 'z' && ev.shiftKey) || (k === 'y' && !platform.isMac())) {
          ev.preventDefault();
          restore(history.redo(state()));
          return;
        }
        if (key === '/') {
          ev.preventDefault();
          const lang = langs.getLanguage(language);
          apply(kit.toggleComment(state(), lang ? lang.comment : '//'));
          return;
        }
        if (key === 'Enter' && onRunShortcut) {
          ev.preventDefault();
          onRunShortcut();
          return;
        }
        return;
      }
      if (key === 'Tab') {
        if (tabMovesFocus) {
          tabMovesFocus = false;
          return;
        }
        ev.preventDefault();
        apply(ev.shiftKey ? kit.outdent(state(), { indentUnit: INDENT_UNIT }) : kit.indent(state(), { indentUnit: INDENT_UNIT }));
        return;
      }
      tabMovesFocus = false;
      if (key === 'Enter' && !ev.altKey) {
        ev.preventDefault();
        apply(kit.enter(state(), { indentUnit: INDENT_UNIT, language }), 'other', true);
        return;
      }
      if (key === 'Backspace' && !ev.altKey) {
        const next = kit.backspace(state(), { indentUnit: INDENT_UNIT });
        if (next) {
          ev.preventDefault();
          apply(next, 'delete');
        }
        return;
      }
      if (key.length === 1 && !ev.altKey) {
        const next = kit.typeChar(state(), key, { indentUnit: INDENT_UNIT, language });
        if (next) {
          ev.preventDefault();
          apply(next, 'type');
        }
      }
    }

    // Native edits (plain typing, paste, cut, drop, delete) are recorded before the browser applies them;
    // native history commands (context menu Undo/Redo) are redirected to the editor history.
    function onBeforeInput(ev) {
      if (readOnly) return;
      const t = ev.inputType || '';
      if (t === 'historyUndo') {
        ev.preventDefault();
        restore(history.undo(state()));
        return;
      }
      if (t === 'historyRedo') {
        ev.preventDefault();
        restore(history.redo(state()));
        return;
      }
      const isType = t === 'insertText';
      const isDelete = t.startsWith('delete') && t !== 'deleteByCut';
      const boundary = isType && /\s/.test(ev.data || '');
      history.record(state(), isType ? 'type' : isDelete ? 'delete' : 'other', boundary);
    }

    ta.addEventListener('keydown', onKeyDown);
    ta.addEventListener('beforeinput', onBeforeInput);
    ta.addEventListener('input', () => {
      render();
      emit();
    });
    ta.addEventListener('scroll', syncScroll);
    const rerender = () => render();
    ta.addEventListener('keyup', rerender);
    ta.addEventListener('click', () => {
      history.breakCoalescing();
      render();
    });
    ta.addEventListener('focus', rerender);
    ta.addEventListener('blur', rerender);
    render();

    return {
      el: root,
      textarea: ta,
      getValue: () => ta.value,
      setValue(v, { resetHistory = false } = {}) {
        if (resetHistory) history.clear();
        else history.record(state(), 'other', true);
        ta.value = String(v ?? '');
        render();
        emit();
      },
      setLanguage(id) {
        language = langs.normalizeLanguageId(id) || 'plain';
        root.dataset.lang = language;
        ta.setAttribute('aria-label', `${langs.languageLabel(language)} code editor`);
        render();
      },
      focus: () => ta.focus(),
      undo: () => restore(history.undo(state())),
      redo: () => restore(history.redo(state())),
      destroy() {
        ta.removeEventListener('keydown', onKeyDown);
        ta.removeEventListener('beforeinput', onBeforeInput);
        root.remove();
      },
    };
  }

  // Static, read-only highlighted block (sample answers, review code, example tables).
  function highlightBlockHtml(value, language) {
    return `<pre class="pk-code-static" data-lang="${escapeHtml(langs.normalizeLanguageId(language) || 'plain')}"><code>${renderHtml(String(value ?? ''), language, null)}</code></pre>`;
  }

  const api = { create, highlightBlockHtml };
  global.PolyKitCodeEditor = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
