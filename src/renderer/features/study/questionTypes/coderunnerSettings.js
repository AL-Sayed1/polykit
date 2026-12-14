// Settings → Code Runner panel (Stage K4). Self-mounting plugin (no app.js wiring): a collapsed
// <details> in #settings-coderunner-root that renders when first expanded, so toolchain detection
// (which runs `<tool> --version` in the main process) only happens when the user asks for it.
// Lists detected compilers/interpreters with OS-specific install help and edits custom toolchains
// (command templates are validated and stored by the main process; nothing runs from here).
(function attachCoderunnerSettings(global) {
  'use strict';
  if (typeof document === 'undefined') return;

  const esc = (v) => (global.PolyKitEscape ? global.PolyKitEscape.esc(v) : String(v ?? ''));
  const api = () => (global.polykit && global.polykit.coderunner) || null;
  const pf = () => global.PolyKitPlatform;

  let panel = null; // <details>, collapsed until the user expands it
  let root = null; // body inside the panel
  let mounted = false;
  let customs = [];
  let editing = null; // index into customs, or -1 for new

  const blankCustom = () => ({ id: '', label: '', highlight: 'plain', fileName: 'main.txt', compile: '', run: '', functionTemplate: '' });

  function exampleRun() {
    return pf() && pf().isMac() ? '/opt/homebrew/bin/fpc {file} -o{exe}' : 'C:\\FPC\\bin\\i386-win32\\fpc.exe {file} -o{exe}';
  }

  let lastDetected = null;

  function render(detected, message = '') {
    if (!root) return;
    lastDetected = detected;
    const L = global.PolyKitCodeLanguages;
    const rows = (detected?.languages || [])
      .map(
        (l) => `<tr>
          <td>${esc(l.label)}${l.custom ? ' <span class="pk-cr-tag">custom</span>' : ''}</td>
          <td>${l.available ? `<span class="pk-cr-badge is-ok">✓</span> ${esc(l.version || 'installed')}` : '<span class="pk-cr-badge is-bad">✗</span> Not installed'}</td>
          <td>${l.available ? `<code class="pk-cr-cmd">${esc(l.command || '')}</code>` : `<button type="button" class="btn btn-xs" data-cr-help="${esc(l.id)}">How to install</button>`}</td>
        </tr>`
      )
      .join('');
    const famOptions = (sel) =>
      [['plain', 'Plain text'], ...(L ? L.LANGUAGES.map((x) => [x.id, x.label]) : [])]
        .map(([v, label]) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(label)}</option>`)
        .join('');
    const form = editing === null ? '' : (() => {
      const c = editing >= 0 ? customs[editing] : blankCustom();
      return `
        <div class="pk-cr-custom-form" data-cr-form>
          <div class="pk-cr-ed-row">
            <label><span class="field-label">Language id</span><input class="input mono" data-k="id" value="${esc(c.id)}" placeholder="pascal" /></label>
            <label><span class="field-label">Name</span><input class="input" data-k="label" value="${esc(c.label)}" placeholder="Free Pascal" /></label>
            <label><span class="field-label">Syntax colouring</span><select class="input" data-k="highlight">${famOptions(c.highlight)}</select></label>
            <label><span class="field-label">Source file name</span><input class="input mono" data-k="fileName" value="${esc(c.fileName)}" placeholder="main.pas" /></label>
          </div>
          <label><span class="field-label">Compile command (optional)</span><input class="input mono" data-k="compile" value="${esc(c.compile)}" placeholder="${esc(exampleRun())}" /></label>
          <label><span class="field-label">Run command</span><input class="input mono" data-k="run" value="${esc(c.run)}" placeholder="{exe}" /></label>
          <label><span class="field-label">Function template (optional — {{ANSWER}} and {{TEST}} placeholders)</span><textarea class="input mono" rows="3" data-k="functionTemplate" spellcheck="false">${esc(c.functionTemplate)}</textarea></label>
          <div class="pk-cr-hint-body">Placeholders: <code>{file}</code> source path, <code>{dir}</code> temp folder, <code>{exe}</code> output program, <code>{stem}</code> file name without extension, <code>{class}</code> Java-style class name. Commands run directly (no shell), with arguments split on spaces; wrap arguments containing spaces in double quotes.</div>
          <div class="wrap-flex"><button type="button" class="btn btn-sm btn-primary" data-cr-save>Save toolchain</button><button type="button" class="btn btn-sm" data-cr-cancel>Cancel</button></div>
        </div>`;
    })();
    root.innerHTML = `
      <div class="pk-cr-hint-body">CodeRunner questions are checked on this computer with the compilers and interpreters you have installed. Code runs with your user account's permissions in a temporary folder with a time limit.</div>
      <div class="wrap-flex"><button type="button" class="btn btn-sm" data-cr-detect>${detected ? 'Check again' : 'Detect installed compilers'}</button></div>
      ${message ? `<div class="pk-cr-status" aria-live="polite">${esc(message)}</div>` : ''}
      ${detected ? `<table class="pk-cr-table"><thead><tr><th>Language</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table>` : ''}
      <div class="pk-cr-help-host hidden"></div>
      <div class="pk-cr-ed-tests-head"><span class="field-label">Custom toolchains</span><button type="button" class="btn btn-sm" data-cr-new>+ Add toolchain</button></div>
      <div class="pk-cr-custom-list">
        ${customs.length ? customs.map((c, i) => `<div class="pk-cr-custom-item"><span><strong>${esc(c.label || c.id)}</strong> <code>${esc(c.id)}</code></span><span class="wrap-flex"><button type="button" class="btn btn-xs" data-cr-edit="${i}">Edit</button><button type="button" class="btn btn-xs btn-danger" data-cr-del="${i}">Remove</button></span></div>`).join('') : '<div class="pk-cr-empty">No custom toolchains. Add one to grade a language PolyKit doesn\'t know, or to use a specific compiler.</div>'}
      </div>
      ${form}`;
    wire(detected);
  }

  async function persist(next, detected) {
    const res = await api()?.saveToolchains?.(next).catch((e) => ({ success: false, message: String(e?.message || e) }));
    if (res?.success) {
      customs = res.toolchains || next;
      editing = null;
      render(detected, 'Custom toolchains saved.');
    } else {
      render(detected, res?.message || 'Could not save the toolchain.');
    }
  }

  function wire(detected) {
    root.querySelector('[data-cr-detect]')?.addEventListener('click', () => detect(true));
    root.querySelector('[data-cr-new]')?.addEventListener('click', () => {
      editing = -1;
      render(detected);
    });
    root.querySelectorAll('[data-cr-edit]').forEach((b) =>
      b.addEventListener('click', () => {
        editing = Number(b.dataset.crEdit);
        render(detected);
      })
    );
    root.querySelectorAll('[data-cr-del]').forEach((b) =>
      b.addEventListener('click', () => persist(customs.filter((_, i) => i !== Number(b.dataset.crDel)), detected))
    );
    root.querySelector('[data-cr-cancel]')?.addEventListener('click', () => {
      editing = null;
      render(detected);
    });
    root.querySelector('[data-cr-save]')?.addEventListener('click', () => {
      const form = root.querySelector('[data-cr-form]');
      const item = blankCustom();
      form.querySelectorAll('[data-k]').forEach((el) => (item[el.dataset.k] = el.value));
      const next = customs.slice();
      if (editing >= 0) next[editing] = item;
      else next.push(item);
      persist(next, detected);
    });
    root.querySelectorAll('[data-cr-help]').forEach((b) =>
      b.addEventListener('click', () => {
        const info = (detected?.languages || []).find((l) => l.id === b.dataset.crHelp);
        const host = root.querySelector('.pk-cr-help-host');
        if (info && host && global.PolyKitCoderunnerUi) {
          global.PolyKitCoderunnerUi.renderToolchainHint(host, { languageId: info.id, label: info.label, hint: info.hint }, esc, {
            onRecheck: () => detect(true),
            onCustom: () => {
              editing = -1;
              render(detected);
            },
          });
        }
      })
    );
  }

  async function detect(refresh) {
    render(null, 'Checking installed compilers…');
    const res = await api()?.detect?.({ refresh }).catch(() => null);
    render(res?.success ? res : null, res?.success ? '' : res?.message || 'Detection failed.');
  }

  async function mount() {
    if (mounted || !root) return;
    mounted = true;
    const tc = await api()?.getToolchains?.().catch(() => null);
    customs = Array.isArray(tc?.toolchains) ? tc.toolchains : [];
    detect(false);
  }

  function init() {
    const card = document.getElementById('settings-coderunner-root');
    if (!card) return;
    card.innerHTML = `<details class="pk-cr-panel">
        <summary class="pk-cr-summary"><span>Code Runner (local grading)</span><span class="pk-cr-summary-sub">Compilers and custom toolchains</span></summary>
        <div class="pk-cr-panel-body"></div>
      </details>`;
    panel = card.querySelector('details');
    root = card.querySelector('.pk-cr-panel-body');
    // Toolchain detection only runs once the panel is expanded.
    panel.addEventListener('toggle', () => {
      if (panel.open) mount();
    });
    global.addEventListener('polykit:open-coderunner-settings', () => {
      document.querySelector('.nav-btn[data-nav="settings"]')?.click();
      editing = -1;
      panel.open = true;
      if (mounted) render(lastDetected);
      else mount();
      card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(typeof window !== 'undefined' ? window : globalThis);
