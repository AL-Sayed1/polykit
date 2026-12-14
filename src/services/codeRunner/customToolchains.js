'use strict';

// Custom CodeRunner toolchains (Stage K4): validation and argv templating only. No process APIs here, so the
// MCP server can load this (via settingsStore) to accept custom language ids without touching execution code.

const L = require('../../shared/codeLanguages');

const MAX_CUSTOM_TOOLCHAINS = 20;
const MAX_COMMAND_CHARS = 1000;
const MAX_TEMPLATE_CHARS = 8000;
const FILE_NAME_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}$/;
const PLACEHOLDERS = new Set(['file', 'dir', 'exe', 'stem', 'class']);

// ---- argv templates ---------------------------------------------------------------------------------------

// Quote-aware split into argv (double or single quotes group; no escapes beyond quotes). Throws on shell
// operators outside quotes because commands run without a shell and those characters would only confuse.
function splitCommand(cmd) {
  const s = String(cmd || '');
  const out = [];
  let cur = '';
  let quote = null;
  let has = false;
  for (const ch of s) {
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      has = true;
    } else if (/\s/.test(ch)) {
      if (has || cur) out.push(cur);
      cur = '';
      has = false;
    } else if ('|&;<>`'.includes(ch)) {
      throw new Error(`"${ch}" is not allowed: commands run directly without a shell (use a script file if you need pipes or redirects)`);
    } else {
      cur += ch;
      has = true;
    }
  }
  if (quote) throw new Error('unbalanced quotes');
  if (has || cur) out.push(cur);
  return out;
}

function checkPlaceholders(argv) {
  for (const a of argv) {
    for (const m of a.matchAll(/\{([A-Za-z_]+)\}/g)) {
      if (!PLACEHOLDERS.has(m[1])) throw new Error(`unknown placeholder {${m[1]}} — use {file}, {dir}, {exe}, {stem} or {class}`);
    }
  }
}

function fillArgv(argv, ctx) {
  return argv.map((a) => a.replace(/\{(file|dir|exe|stem|class)\}/g, (_, k) => ctx[k === 'class' ? 'cls' : k]));
}

// ---- custom toolchain validation --------------------------------------------------------------------------

function validateCustomToolchains(list) {
  if (!Array.isArray(list)) return { ok: false, message: 'Custom toolchains must be a list.' };
  if (list.length > MAX_CUSTOM_TOOLCHAINS) return { ok: false, message: `At most ${MAX_CUSTOM_TOOLCHAINS} custom toolchains are allowed.` };
  const seen = new Set();
  const out = [];
  for (let i = 0; i < list.length; i += 1) {
    const raw = list[i];
    const where = `Toolchain ${i + 1}`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, message: `${where}: expected an object with id, label, fileName, run (and optional compile, highlight, functionTemplate).` };
    const id = String(raw.id || '').trim().toLowerCase();
    if (!L.ID_RE.test(id)) return { ok: false, message: `${where}: id "${id}" must start with a letter and use only a-z, 0-9, _ + # - (max 32 characters).` };
    if (seen.has(id)) return { ok: false, message: `${where}: duplicate id "${id}".` };
    seen.add(id);
    const label = String(raw.label || id).trim().slice(0, 60);
    const fileName = String(raw.fileName || '').trim();
    if (!FILE_NAME_RE.test(fileName) || fileName.includes('..')) {
      return { ok: false, message: `${where}: source file name "${fileName}" must be a plain file name like main.pas (no folders).` };
    }
    const highlight = String(raw.highlight || 'plain').trim().toLowerCase();
    const compile = String(raw.compile || '').trim();
    const run = String(raw.run || '').trim();
    const functionTemplate = String(raw.functionTemplate || '');
    if (!run) return { ok: false, message: `${where}: a run command is required (for example {exe} or python3 {file}).` };
    for (const [name, value] of [['compile', compile], ['run', run]]) {
      if (value.length > MAX_COMMAND_CHARS) return { ok: false, message: `${where}: the ${name} command is too long.` };
      if (/[\u0000-\u001f]/.test(value)) return { ok: false, message: `${where}: the ${name} command must be a single line.` };
      if (!value) continue;
      try {
        const argv = splitCommand(value);
        if (!argv.length) throw new Error('empty command');
        checkPlaceholders(argv);
        if (/\{(file|dir|stem|class)\}/.test(argv[0])) throw new Error('the program must be a command or path, or {exe}');
      } catch (err) {
        return { ok: false, message: `${where}: ${name} command — ${err.message}.` };
      }
    }
    if (functionTemplate.length > MAX_TEMPLATE_CHARS) return { ok: false, message: `${where}: the function template is too long.` };
    if (functionTemplate && !functionTemplate.includes('{{ANSWER}}')) {
      return { ok: false, message: `${where}: the function template must contain {{ANSWER}} (and usually {{TEST}}).` };
    }
    out.push({ id, label, highlight: L.ID_RE.test(highlight) ? highlight : 'plain', fileName, compile, run, functionTemplate });
  }
  return { ok: true, toolchains: out };
}

module.exports = { MAX_CUSTOM_TOOLCHAINS, PLACEHOLDERS, splitCommand, fillArgv, validateCustomToolchains };
