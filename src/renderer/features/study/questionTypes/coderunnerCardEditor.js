// Study Hub card editor fields for CodeRunner questions (Stage K2).
// Registered through PolyKitStudyWidgets.registerModalExtras('coderunner', { populate, render, collect }).
// Language list = built-in registry + custom toolchains configured in Settings → Code Runner.
(function attachStudyCardEditor_coderunner(global) {
  'use strict';
  const widgets = global.PolyKitStudyWidgets || (typeof require === 'function' ? require('../../../studyQuestionWidgets.js') : null);
  if (!widgets || typeof widgets.registerModalExtras !== 'function') return;

  const blankTest = () => ({ id: '', code: '', stdin: '', expected: '', hidden: false, useAsExample: false, mark: 1 });

  let st = null;
  let customLangs = [];

  function reset(card) {
    const isCr = card && card.type === 'coderunner';
    st = {
      language: (isCr && card.language) || 'python3',
      codeTemplate: (isCr && card.codeTemplate) || 'function',
      answerPreload: (isCr && card.answerPreload) || '',
      sampleAnswer: (isCr && card.sampleAnswer) || '',
      timeLimitSec: (isCr && card.timeLimitSec) || 5,
      compareMode: (isCr && card.compareMode) || 'trim',
      tests: isCr && Array.isArray(card.testCases) && card.testCases.length ? card.testCases.map((t) => ({ ...blankTest(), ...t })) : [{ ...blankTest(), useAsExample: true }],
    };
  }

  async function loadCustomLanguages() {
    try {
      const res = await global.polykit?.coderunner?.getToolchains?.();
      customLangs = Array.isArray(res?.toolchains) ? res.toolchains.map((t) => ({ id: t.id, label: t.label || t.id })) : [];
    } catch {
      customLangs = [];
    }
  }

  function languageOptions(esc) {
    const L = global.PolyKitCodeLanguages;
    const builtIn = L ? L.LANGUAGES.map((l) => ({ id: l.id, label: l.label })) : [{ id: 'python3', label: 'Python 3' }];
    const all = [...builtIn, ...customLangs.filter((c) => !builtIn.some((b) => b.id === c.id)).map((c) => ({ ...c, label: `${c.label} (custom)` }))];
    if (!all.some((o) => o.id === st.language)) all.push({ id: st.language, label: `${st.language} (not configured)` });
    return all.map((o) => `<option value="${esc(o.id)}" ${o.id === st.language ? 'selected' : ''}>${esc(o.label)}</option>`).join('');
  }

  // Example "test code" per language, shown as a placeholder so authors see what a test looks like.
  const CALL_EXAMPLES = {
    python3: 'print(add(2, 3))',
    nodejs: 'console.log(add(2, 3))',
    typescript: 'console.log(add(2, 3))',
    java: 'System.out.println(add(2, 3));',
    c: 'printf("%d\\n", add(2, 3));',
    cpp: 'std::cout << add(2, 3);',
  };

  const STYLE_HINTS = {
    function: 'The student writes a function. Each test runs after it, and what the test prints is compared with the expected output.',
    program: 'The student writes a whole program. Each test feeds it standard input and compares what it prints.',
  };

  const rowsFor = (v) => Math.min(8, Math.max(2, String(v || '').split('\n').length));

  // The field each answer style always needs; the other one appears only on request or when it has content.
  const primaryField = () => (st.codeTemplate === 'function' ? 'code' : 'stdin');
  const extraField = () => (st.codeTemplate === 'function' ? 'stdin' : 'code');

  function testField(t, f, esc) {
    const meta = {
      code: { label: 'Test code', placeholder: CALL_EXAMPLES[st.language] || 'Code that calls the answer and prints the result' },
      stdin: { label: 'Standard input', placeholder: 'Text the program reads' },
      expected: { label: 'Expected output', placeholder: '5' },
    }[f];
    return `<label class="pk-cr-ed-field${f === extraField() ? ' is-extra' : ''}"><span class="field-label">${meta.label}</span><textarea class="input mono" rows="${rowsFor(t[f])}" data-f="${f}" spellcheck="false" placeholder="${esc(meta.placeholder)}">${esc(t[f])}</textarea></label>`;
  }

  function renderTests(host, esc) {
    const list = host.querySelector('.pk-cr-ed-tests');
    if (!list) return;
    const count = host.querySelector('[data-cr-count]');
    if (count) count.textContent = `Test cases (${st.tests.length})`;
    list.innerHTML = st.tests
      .map((t, i) => {
        const extra = extraField();
        const showExtra = t.showExtra || String(t[extra] || '') !== '';
        return `
        <div class="pk-cr-ed-test" data-idx="${i}">
          <div class="pk-cr-ed-test-head">
            <strong>Test ${i + 1}</strong>
            <span class="pk-cr-ed-actions">
              <button type="button" class="btn btn-xs btn-ghost" data-dup-test="${i}">Duplicate</button>
              <button type="button" class="btn btn-xs btn-ghost" data-del-test="${i}" ${st.tests.length <= 1 ? 'disabled' : ''}>Remove</button>
            </span>
          </div>
          <div class="pk-cr-ed-grid">
            ${testField(t, primaryField(), esc)}
            ${testField(t, 'expected', esc)}
            ${showExtra ? testField(t, extra, esc) : ''}
          </div>
          <div class="pk-cr-ed-test-foot">
            <label class="pk-cr-ed-check"><input type="checkbox" data-f="useAsExample" ${t.useAsExample ? 'checked' : ''}/> Show as example</label>
            <label class="pk-cr-ed-check"><input type="checkbox" data-f="hidden" ${t.hidden ? 'checked' : ''}/> Hidden from student</label>
            <label class="pk-cr-ed-check">Marks <input type="number" class="input pk-cr-ed-mark" min="0.1" step="0.1" data-f="mark" value="${esc(t.mark ?? 1)}"/></label>
            ${showExtra ? '' : `<button type="button" class="btn btn-xs btn-ghost pk-cr-ed-more" data-more-test="${i}">+ ${extra === 'stdin' ? 'Standard input' : 'Test code'}</button>`}
          </div>
        </div>`;
      })
      .join('');
    list.querySelectorAll('.pk-cr-ed-test').forEach((row) => {
      const i = Number(row.dataset.idx);
      row.querySelectorAll('[data-f]').forEach((inp) => {
        inp.addEventListener(inp.type === 'checkbox' ? 'change' : 'input', () => {
          const f = inp.dataset.f;
          st.tests[i][f] = inp.type === 'checkbox' ? inp.checked : f === 'mark' ? Number(inp.value) || 1 : inp.value;
          if (inp.tagName === 'TEXTAREA') inp.rows = rowsFor(inp.value);
          // A hidden test is never shown as an example, so the two boxes exclude each other.
          if (inp.type === 'checkbox' && inp.checked) {
            const other = f === 'hidden' ? 'useAsExample' : 'hidden';
            st.tests[i][other] = false;
            row.querySelector(`[data-f="${other}"]`).checked = false;
          }
        });
      });
    });
    const onClick = (attr, fn) =>
      list.querySelectorAll(`[${attr}]`).forEach((b) =>
        b.addEventListener('click', () => {
          fn(Number(b.getAttribute(attr)));
          renderTests(host, esc);
        })
      );
    onClick('data-del-test', (i) => st.tests.splice(i, 1));
    onClick('data-dup-test', (i) => st.tests.splice(i + 1, 0, { ...st.tests[i], id: '' }));
    onClick('data-more-test', (i) => (st.tests[i].showExtra = true));
  }

  function render(host, deps) {
    const { esc } = deps;
    if (!st) reset(null);
    host.innerHTML = `
      <div class="pk-cr-editor-form">
        <div class="pk-cr-ed-row">
          <label><span class="field-label">Language</span><select class="select" data-cr-lang>${languageOptions(esc)}</select></label>
          <label><span class="field-label">Answer style</span>
            <select class="select" data-cr-template>
              <option value="function" ${st.codeTemplate === 'function' ? 'selected' : ''}>Write a function</option>
              <option value="program" ${st.codeTemplate === 'program' ? 'selected' : ''}>Write a full program</option>
            </select></label>
          <label><span class="field-label">Time limit (seconds)</span><input type="number" class="input" min="1" max="20" data-cr-time value="${esc(st.timeLimitSec)}"/></label>
          <label><span class="field-label">Output check</span>
            <select class="select" data-cr-compare>
              <option value="trim" ${st.compareMode === 'trim' ? 'selected' : ''}>Ignore trailing spaces</option>
              <option value="exact" ${st.compareMode === 'exact' ? 'selected' : ''}>Exact match</option>
            </select></label>
        </div>
        <div class="pk-cr-ed-hint" data-cr-style-hint>${esc(STYLE_HINTS[st.codeTemplate])}</div>
        <div>
          <span class="field-label">Starter code (optional)</span>
          <div class="pk-cr-ed-hint">What the student sees when the question opens.</div>
          <div class="pk-cr-ed-code" data-cr-preload></div>
        </div>
        <div>
          <span class="field-label">Sample answer (optional)</span>
          <div class="pk-cr-ed-hint">Revealed after checking.</div>
          <div class="pk-cr-ed-code" data-cr-sample></div>
        </div>
        <span class="field-label" data-cr-count>Test cases</span>
        <div class="pk-cr-ed-tests"></div>
        <button type="button" class="btn btn-sm pk-cr-ed-add" data-cr-add-test>+ Add test</button>
      </div>`;

    const ed = global.PolyKitCodeEditor;
    const mountCode = (sel, key) => {
      const h = host.querySelector(sel);
      if (ed) return ed.create(h, { value: st[key], language: st.language, minLines: 4, maxLines: 16, onChange: (v) => (st[key] = v) });
      h.innerHTML = `<textarea class="input mono" rows="6" spellcheck="false">${esc(st[key])}</textarea>`;
      h.querySelector('textarea').addEventListener('input', (e) => (st[key] = e.target.value));
      return null;
    };
    const editors = [mountCode('[data-cr-preload]', 'answerPreload'), mountCode('[data-cr-sample]', 'sampleAnswer')].filter(Boolean);

    host.querySelector('[data-cr-lang]').addEventListener('change', (e) => {
      st.language = e.target.value;
      editors.forEach((x) => x.setLanguage(st.language));
      renderTests(host, esc);
    });
    host.querySelector('[data-cr-template]').addEventListener('change', (e) => {
      st.codeTemplate = e.target.value;
      st.tests.forEach((t) => delete t.showExtra);
      host.querySelector('[data-cr-style-hint]').textContent = STYLE_HINTS[st.codeTemplate];
      renderTests(host, esc);
    });
    host.querySelector('[data-cr-time]').addEventListener('input', (e) => (st.timeLimitSec = Number(e.target.value) || 5));
    host.querySelector('[data-cr-compare]').addEventListener('change', (e) => (st.compareMode = e.target.value));
    host.querySelector('[data-cr-add-test]').addEventListener('click', () => {
      st.tests.push(blankTest());
      renderTests(host, esc);
    });
    renderTests(host, esc);

    // Custom toolchains load asynchronously; refresh the language list once they arrive.
    loadCustomLanguages().then(() => {
      const sel = host.querySelector('[data-cr-lang]');
      if (sel) sel.innerHTML = languageOptions(esc);
    });
  }

  function collect(out) {
    // Blank rows are dropped; error messages keep the numbering shown in the editor.
    const rows = st.tests
      .map(({ showExtra, ...t }, i) => ({ n: i + 1, t: { ...t, code: String(t.code || ''), stdin: String(t.stdin || ''), expected: String(t.expected || '') } }))
      .filter(({ t }) => t.code.trim() || t.stdin.trim() || t.expected.trim());
    const tests = rows.map((r) => r.t);
    if (!tests.length) return { error: 'Add at least one test case' };
    const bad = rows.find(({ t }) => !t.expected.trim());
    if (bad) return { error: `Test ${bad.n} needs an expected output` };
    if (st.codeTemplate === 'function' && !tests.some((t) => t.code.trim())) {
      return { error: 'Function-style questions need test code that calls the answer (or switch to a full program)' };
    }
    return {
      ...out,
      language: st.language,
      codeTemplate: st.codeTemplate,
      answerPreload: st.answerPreload,
      sampleAnswer: st.sampleAnswer,
      timeLimitSec: st.timeLimitSec,
      compareMode: st.compareMode,
      testCases: tests,
      answerText: st.sampleAnswer || '',
    };
  }

  widgets.registerModalExtras('coderunner', { populate: reset, render, collect });
})(typeof window !== 'undefined' ? window : globalThis);
