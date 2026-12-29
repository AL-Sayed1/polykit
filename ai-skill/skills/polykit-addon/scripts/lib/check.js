'use strict';

// `pkaddon check`: finds real mistakes in an addon folder before it is packed, with exact places and fixes.
// Errors are things that break the addon or that PolyKit refuses. Warnings are risks worth a look; they never
// block packing. Style and structure are not checked: organise the addon however you like.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { builtinModules } = require('module');

const Pkg = require('./addonPackage');
const Catalog = require('./catalog');
const { parseWithPositions } = require('./jsonPos');
const Src = require('./source');
const Paths = require('./paths');

const SKILL_DIR = path.resolve(__dirname, '..', '..');
const BUILTINS = require(path.join(SKILL_DIR, 'references', 'builtins.json'));
const MANIFEST_SCHEMA = require(path.join(SKILL_DIR, 'references', 'manifest.schema.json'));
const POLYKIT_VERSION = Catalog.API.polykit;

// Every check, with a stable code. references/checks.md is generated from this table.
const CHECKS = {
  PK001: { severity: 'error', title: 'addon.json is missing', docs: 'references/guide/addon-manifest.md' },
  PK002: { severity: 'error', title: 'addon.json is not valid JSON', docs: 'references/guide/addon-manifest.md' },
  PK003: { severity: 'error', title: 'A manifest field has a wrong value', docs: 'references/manifest.md' },
  PK004: { severity: 'warning', title: 'Unknown manifest field (PolyKit ignores it)', docs: 'references/manifest.md' },
  PK005: { severity: 'error', title: 'A file named in addon.json does not exist', docs: 'references/manifest.md' },
  PK006: { severity: 'warning', title: 'The addon has no code (no main, mcp, renderer or windows)', docs: 'references/manifest.md' },
  PK007: { severity: 'warning', title: 'No "polykit" version range', docs: 'references/manifest.md' },
  PK008: { severity: 'error', title: 'The addon needs a newer PolyKit than this skill describes', docs: 'references/manifest.md' },
  PK010: { severity: 'error', title: 'JavaScript syntax error', docs: 'SKILL.md' },
  PK011: { severity: 'error', title: 'The main module does not export activate(api)', docs: 'references/api-main.md' },
  PK012: { severity: 'error', title: 'The MCP module does not export register(opts)', docs: 'references/api-mcp.md' },
  PK013: { severity: 'error', title: 'App scripts must call PolyKitAddons.register once with the manifest id', docs: 'references/api-app.md' },
  PK014: { severity: 'error', title: 'Window scripts must call PolyKitAddonWindow.register with the manifest id', docs: 'references/api-window.md' },
  PK015: { severity: 'error', title: 'import, export or require in a window script', docs: 'references/api-app.md' },
  PK016: { severity: 'error', title: 'A required file does not exist', docs: 'SKILL.md' },
  PK017: { severity: 'error', title: 'An npm package is required but not installed in the addon', docs: 'SKILL.md#dependencies' },
  PK018: { severity: 'error', title: 'require(\'electron\') outside the main module', docs: 'references/api-main.md' },
  PK019: { severity: 'warning', title: 'require(\'electron\') in the main module (use api.electron)', docs: 'references/api-main.md' },
  PK020: { severity: 'error', title: 'This API member does not exist', docs: 'references/api-<context>.md' },
  PK021: { severity: 'error', title: 'api.invoke calls a name the main module never handles', docs: 'references/api-main.md' },
  PK022: { severity: 'warning', title: 'An api.ipc.handle name nothing invokes', docs: 'references/api-main.md' },
  PK023: { severity: 'error', title: 'A handler or event name has characters PolyKit refuses', docs: 'references/api-main.md' },
  PK024: { severity: 'warning', title: 'api.on listens for an event the main module never emits', docs: 'references/api-main.md' },
  PK025: { severity: 'error', title: 'api.shortcuts.on names a shortcut addon.json does not list', docs: 'references/shortcuts.md' },
  PK026: { severity: 'warning', title: 'A shortcut without "view" that no script handles', docs: 'references/shortcuts.md' },
  PK029: { severity: 'error', title: 'api.study.registerQuestionType names a question type addon.json does not declare', docs: 'references/manifest.md' },
  PK033: { severity: 'warning', title: 'addon.json declares a question type that no app script registers', docs: 'references/manifest.md' },
  PK028: { severity: 'error', title: 'Uses PolyKit internals that addons cannot reach (api.app, api.state, api.polykit, api.$)', docs: 'references/api-app.md' },
  PK030: { severity: 'warning', title: 'A shortcut\'s default keys are taken, so it will start without keys', docs: 'references/shortcuts.md' },
  PK031: { severity: 'error', title: 'A shortcut\'s keys can never be used', docs: 'references/shortcuts.md' },
  PK032: { severity: 'error', title: 'A shortcut points at a built-in id that does not exist', docs: 'references/shortcuts.md' },
  PK040: { severity: 'error', title: 'An id clashes with a built-in PolyKit id', docs: 'SKILL.md' },
  PK041: { severity: 'warning', title: 'A view, Today card or Help page id without your addon id as prefix', docs: 'SKILL.md' },
  PK042: { severity: 'error', title: 'Unknown Settings section', docs: 'references/api-app.md' },
  PK043: { severity: 'warning', title: 'Unknown spot in Settings (before, after)', docs: 'references/guide/addon-fit.md' },
  PK044: { severity: 'error', title: 'The same id is registered twice', docs: 'SKILL.md' },
  PK050: { severity: 'error', title: 'Inline event handler or <script> in HTML (they never run)', docs: 'references/api-app.md' },
  PK051: { severity: 'warning', title: 'Network access from a window script (blocked; use your main module)', docs: 'references/api-app.md' },
  PK052: { severity: 'warning', title: 'eval or new Function (blocked in PolyKit windows)', docs: 'references/api-app.md' },
  PK053: { severity: 'error', title: 'q.examAnswers used like a plain object (it is a Map)', docs: 'references/api-app.md' },
  PK060: { severity: 'warning', title: 'An MCP tool name without your addon id at the start', docs: 'references/guide/addon-mcp.md' },
  PK061: { severity: 'error', title: 'An MCP tool name with characters AI apps refuse', docs: 'references/guide/addon-mcp.md' },
  PK070: { severity: 'error', title: 'The addon is larger than PolyKit accepts', docs: 'references/manifest.md' },
  PK071: { severity: 'warning', title: 'A large file in the addon', docs: 'SKILL.md' },
  PK072: { severity: 'warning', title: 'A file in the folder that will not be packed', docs: 'SKILL.md' },
  PK081: { severity: 'warning', title: 'A capability no addon here says it provides', docs: 'references/guide/addon-extend.md' },
  PK080: { severity: 'error', title: 'PolyKit refused the manifest', docs: 'references/manifest.md' },
  PK090: { severity: 'warning', title: 'An unstable API member: a later PolyKit may change it', docs: 'references/api-<context>.md' },
  PK091: { severity: 'error', title: 'An API member newer than the addon.json "polykit" range', docs: 'references/manifest.md' },
};

/** PolyKit before 4.3.1 took smaller addons, so a larger one has to ask for 4.3.1. */
const OLD_LIMITS = Object.freeze({ until: '4.3.1', packageMb: 20, unpackedMb: 60 });
const allowsOldLimits = (polykit) => {
  const min = /^>=\s*(\d+\.\d+\.\d+)/.exec(String(polykit || ''))?.[1];
  return !min || Pkg.compareVersions(min, OLD_LIMITS.until) < 0;
};

const KNOWN_FIELDS = Object.keys(MANIFEST_SCHEMA.properties);
const SHORTCUT_FIELDS = Object.keys(MANIFEST_SCHEMA.properties.shortcuts.items.properties);
const HANDLER_RE = /^[a-zA-Z][a-zA-Z0-9:._-]{0,63}$/;
const MCP_NAME_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const PLATFORMS = [['win32', 'Windows'], ['darwin', 'macOS'], ['linux', 'Linux']];
const PACK_SKIP_DIRS = new Set(['dist', 'store', 'test', 'tests', 'node_modules']);
// addons.json, listing.json and the pictures in store/ are for the addon store (scripts/addon-list), not the addon.
const PACK_SKIP_FILES = new Set(['addons.json', 'jsconfig.json', 'listing.json', 'package-lock.json', 'tsconfig.json']);

function walkAll(dir, base = dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) walkAll(abs, base, out);
    else if (ent.isFile()) out.push(path.relative(base, abs).split(path.sep).join('/'));
  }
  return out;
}

/** The files `pkaddon pack` puts in the .pkaddon, plus production npm dependencies. */
function packFiles(dir) {
  const files = walkAll(dir).filter((rel) => {
    const parts = rel.split('/');
    if (parts.some((p) => p.startsWith('.'))) return false;
    if (PACK_SKIP_DIRS.has(parts[0])) return false;
    if (parts.length === 1 && (PACK_SKIP_FILES.has(rel) || rel.endsWith('.pkaddon'))) return false;
    return true;
  });
  return files.concat(prodDependencyFiles(dir));
}

/** Files of installed production dependencies (dependencies in package.json and theirs), as node_modules/... paths. */
function prodDependencyFiles(dir) {
  const pkgPath = path.join(dir, 'package.json');
  if (!fs.existsSync(pkgPath)) return [];
  let pkg;
  try { pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')); } catch { return []; }
  const seen = new Set();
  const queue = Object.keys(pkg.dependencies || {});
  const out = [];
  while (queue.length) {
    const name = queue.shift();
    if (seen.has(name)) continue;
    seen.add(name);
    const modDir = path.join(dir, 'node_modules', ...name.split('/'));
    if (!fs.existsSync(modDir)) continue;
    for (const rel of walkAll(modDir)) {
      if (rel.split('/').some((p) => p === 'node_modules' || p.startsWith('.'))) continue;
      out.push(`node_modules/${name}/${rel}`);
    }
    try {
      const sub = JSON.parse(fs.readFileSync(path.join(modDir, 'package.json'), 'utf8'));
      queue.push(...Object.keys(sub.dependencies || {}));
    } catch { /* no package.json */ }
  }
  return out;
}

function createReport(dir) {
  const issues = [];
  const add = (code, { file = null, line = null, column = null, message, fix = '', docs = null }) => {
    const def = CHECKS[code];
    issues.push({ code, severity: def.severity, file, line, column, message, fix, docs: docs || def.docs });
  };
  return { dir, issues, add, capabilityUses: [] };
}

function readText(abs) {
  try { return fs.readFileSync(abs, 'utf8'); } catch { return null; }
}

// ------------------------------------------------------------------ manifest

function checkManifest(r) {
  const file = 'addon.json';
  const abs = path.join(r.dir, file);
  const text = readText(abs);
  if (text == null) {
    r.add('PK001', { message: `${r.dir} has no addon.json.`, fix: 'Run: node <skill>/scripts/pkaddon.js new <id> to start an addon, or add addon.json here.' });
    return null;
  }
  let parsed;
  try {
    parsed = parseWithPositions(text);
  } catch (err) {
    r.add('PK002', { file, line: err.line, column: err.column, message: err.message, fix: 'Use double quotes, no trailing commas and no comments in addon.json.' });
    return null;
  }
  const m = parsed.data;
  const at = (p) => ({ file, ...(parsed.pos(p) || {}) });
  if (!m || typeof m !== 'object' || Array.isArray(m)) {
    r.add('PK003', { file, line: 1, column: 1, message: 'addon.json must be one JSON object.', fix: 'Start from: { "id": "my-addon", "name": "My addon", "version": "1.0.0" }' });
    return null;
  }
  for (const k of Object.keys(m)) {
    if (!KNOWN_FIELDS.includes(k)) {
      const s = Catalog.suggest(k, KNOWN_FIELDS);
      r.add('PK004', { ...at(k), message: `"${k}" is not a manifest field, so PolyKit ignores it.`, fix: s.length ? `Did you mean "${s[0]}"?` : `Manifest fields: ${KNOWN_FIELDS.filter((f) => f !== '$schema').join(', ')}.` });
    }
  }
  const bad = (p, message, fix) => r.add('PK003', { ...at(p), message, fix });
  if (!Pkg.ADDON_ID_RE.test(String(m.id || ''))) bad('id', `id ${JSON.stringify(m.id ?? null)} is not valid: 2 to 40 lower-case letters, digits or dashes, starting with a letter.`, 'Example: "id": "study-timer"');
  if (!String(m.name || '').trim() || String(m.name).trim().length > 60) bad('name', 'name is required, 60 characters at most.', 'Example: "name": "Study timer"');
  if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(String(m.version || ''))) bad('version', `version ${JSON.stringify(m.version ?? null)} must look like 1.0.0.`, 'Example: "version": "1.0.0"');
  if (m.homepage !== undefined && !/^https:\/\//i.test(String(m.homepage))) bad('homepage', 'homepage must start with https://, or PolyKit drops it.', 'Use an https:// address or remove the field.');
  if (m.description !== undefined && String(m.description).length > 300) bad('description', 'description is longer than 300 characters; PolyKit cuts it.', 'Shorten it.');
  if (m.polykit === undefined) r.add('PK007', { file, line: 1, column: 1, message: 'addon.json has no "polykit" range, so older PolyKit versions will try to load it.', fix: `Add "polykit": ">=${POLYKIT_VERSION}"` });
  else if (!/^>=\s*\d+\.\d+\.\d+/.test(String(m.polykit))) bad('polykit', `polykit ${JSON.stringify(m.polykit)} must look like ">=${POLYKIT_VERSION}".`, `Use ">=${POLYKIT_VERSION}"`);
  else if (Pkg.compareVersions(String(m.polykit).replace(/^>=\s*/, ''), POLYKIT_VERSION) > 0) r.add('PK008', { ...at('polykit'), message: `polykit ${m.polykit} is newer than the PolyKit ${POLYKIT_VERSION} this skill describes, so the API listed here may not match.`, fix: `Use ">=${POLYKIT_VERSION}", or update the skill (pkaddon doctor).` });

  const fileField = (p, value, kind) => {
    if (typeof value !== 'string' || !value) { bad(p, `${p} must be a file path.`, `Example: "${kind === 'css' ? 'app/style.css' : 'main.js'}"`); return null; }
    const rel = Pkg.safeRelPath(value);
    if (!rel) { bad(p, `${p} "${value}" is not a safe relative path (no .., no leading /, letters, digits, . _ - / and spaces).`, 'Use a path inside the addon folder, like "app/view.js".'); return null; }
    if (kind === 'js' && !/\.c?js$/.test(rel)) bad(p, `${p} "${value}" must be a .js file.`, 'Rename the file to .js (CommonJS for main and mcp, a classic script for the window).');
    if (kind === 'css' && !rel.endsWith('.css')) bad(p, `${p} "${value}" must be a .css file.`, 'Rename the file to .css.');
    if (!fs.existsSync(path.join(r.dir, rel))) r.add('PK005', { ...at(p), message: `${p} names ${rel}, which does not exist.`, fix: `Create ${rel}, or fix the path.` });
    return rel;
  };
  const list = (p, value, kind) => {
    if (value === undefined) return [];
    if (!Array.isArray(value)) { bad(p, `${p} must be a list of file paths.`, `Example: "${p}": ["app/view.${kind}"]`); return []; }
    return value.map((v, i) => fileField(`${p}.${i}`, v, kind)).filter(Boolean);
  };
  const files = { main: null, mcp: null, scripts: [], styles: [], windows: {} };
  if (m.main !== undefined) files.main = fileField('main', m.main, 'js');
  if (m.mcp !== undefined) files.mcp = fileField('mcp', m.mcp, 'js');
  if (m.renderer !== undefined) {
    if (!m.renderer || typeof m.renderer !== 'object' || Array.isArray(m.renderer)) bad('renderer', 'renderer must be an object: { "scripts": [...], "styles": [...] }.', 'Example: "renderer": { "scripts": ["app/view.js"], "styles": ["app/view.css"] }');
    else {
      for (const k of Object.keys(m.renderer)) if (!['scripts', 'styles'].includes(k)) r.add('PK004', { ...at(`renderer.${k}`), message: `renderer.${k} is not a field; PolyKit ignores it.`, fix: 'renderer takes "scripts" and "styles".' });
      files.scripts = list('renderer.scripts', m.renderer.scripts, 'js');
      files.styles = list('renderer.styles', m.renderer.styles, 'css');
    }
  }
  if (m.windows !== undefined) {
    if (!m.windows || typeof m.windows !== 'object' || Array.isArray(m.windows)) bad('windows', 'windows must be an object keyed by window name.', `Window names: ${Pkg.ADDON_WINDOWS.join(', ')}.`);
    else {
      for (const w of Object.keys(m.windows)) {
        if (!Pkg.ADDON_WINDOWS.includes(w)) {
          const s = Catalog.suggest(w, Pkg.ADDON_WINDOWS);
          bad(`windows.${w}`, `"${w}" is not a PolyKit window.`, s.length ? `Did you mean "${s[0]}"? Windows: ${Pkg.ADDON_WINDOWS.join(', ')}.` : `Windows: ${Pkg.ADDON_WINDOWS.join(', ')}.`);
          continue;
        }
        files.windows[w] = { scripts: list(`windows.${w}.scripts`, m.windows[w]?.scripts, 'js'), styles: list(`windows.${w}.styles`, m.windows[w]?.styles, 'css') };
      }
    }
  }
  if (m.logo !== undefined && m.logo !== '') {
    const rel = typeof m.logo === 'string' ? Pkg.safeRelPath(m.logo) : null;
    if (!rel || !/\.png$/i.test(rel)) bad('logo', 'logo must be the path of a .png file inside the addon folder.', 'Example: "logo": "logo.png" (a square PNG, 256×256).');
    else if (!fs.existsSync(path.join(r.dir, rel))) r.add('PK005', { ...at('logo'), message: `logo names ${rel}, which does not exist.`, fix: `Create ${rel}, or fix the path.` });
    else {
      files.logo = rel;
      const problem = Pkg.logoProblem(fs.readFileSync(path.join(r.dir, rel)));
      if (problem) bad('logo', `${rel} ${problem}.`, 'Save a square 8-bit RGB or RGBA PNG, 256×256, without interlacing.');
    }
  }
  checkManifestShortcuts(r, m, at, bad);
  checkManifestQuestionTypes(r, m, at, bad);
  if (!files.main && !files.mcp && !files.scripts.length && !files.styles.length && !Object.keys(files.windows).length) {
    r.add('PK006', { file, line: 1, column: 1, message: 'addon.json names no main, mcp, renderer or windows files, so the addon does nothing.', fix: 'Add at least one, for example "renderer": { "scripts": ["app/view.js"] }.' });
  }
  // Last word: PolyKit's own check, in case anything above missed a rule.
  let normalized = null;
  try {
    normalized = Pkg.normalizeManifest(m);
  } catch (err) {
    if (!r.issues.some((i) => i.code === 'PK003')) r.add('PK080', { file, line: 1, column: 1, message: err.message, fix: 'Fix the field it names.' });
  }
  return { raw: m, normalized, files, pos: parsed.pos };
}

function checkManifestShortcuts(r, m, at, bad) {
  if (m.shortcuts !== undefined) {
    if (!Array.isArray(m.shortcuts)) bad('shortcuts', 'shortcuts must be a list.', 'Example: "shortcuts": [{ "name": "open", "label": "Open My addon", "keys": "Mod+Alt+M", "view": "my-addon" }]');
    else {
      if (m.shortcuts.length > 30) bad('shortcuts', 'shortcuts can list 30 at most.', 'Remove some.');
      const names = new Set();
      m.shortcuts.forEach((s, i) => {
        const p = `shortcuts.${i}`;
        if (!s || typeof s !== 'object') { bad(p, `${p} must be an object.`, '{ "name": "open", "label": "Open My addon" }'); return; }
        for (const k of Object.keys(s)) if (!SHORTCUT_FIELDS.includes(k)) {
          const sg = Catalog.suggest(k, SHORTCUT_FIELDS);
          r.add('PK004', { ...at(`${p}.${k}`), message: `${p}.${k} is not a shortcut field; PolyKit ignores it.`, fix: sg.length ? `Did you mean "${sg[0]}"?` : `Shortcut fields: ${SHORTCUT_FIELDS.join(', ')}.` });
        }
        if (!/^[a-z][a-z0-9-]{0,39}$/.test(String(s.name || ''))) bad(`${p}.name`, `${p}.name must be lower-case letters, digits and dashes.`, '"name": "open-timer"');
        else if (names.has(s.name)) bad(`${p}.name`, `The shortcut "${s.name}" is listed twice.`, 'Give each shortcut its own name.');
        names.add(s.name);
        if (!String(s.label || '').trim() || String(s.label).length > 80) bad(`${p}.label`, `${p}.label is required (80 characters at most). It shows in Settings > Shortcuts.`, '"label": "Open Study timer"');
        if (s.view !== undefined && !/^[a-z][a-z0-9-]{0,40}$/.test(String(s.view))) bad(`${p}.view`, `${p}.view must be a view id.`, 'Use the id you pass to api.views.add, or a built-in view.');
        if (s.after !== undefined) {
          if (s.view === undefined) bad(`${p}.after`, `${p}.after only works together with "view".`, 'Add "view", or remove "after".');
          else if (!BUILTINS.shortcuts.includes(s.after) || !String(s.after).startsWith('view.') && !String(s.after).startsWith('nav.')) {
            const sg = Catalog.suggest(String(s.after), BUILTINS.shortcuts.filter((x) => x.startsWith('view.') || x.startsWith('nav.')));
            r.add('PK032', { ...at(`${p}.after`), message: `${p}.after "${s.after}" is not a built-in navigation shortcut.`, fix: sg.length ? `Did you mean "${sg[0]}"?` : 'Use a built-in id like "view.calendar" (see shortcuts.md).' });
          }
        }
        checkKeysValue(r, at(`${p}.keys`), s.keys, `${p}.keys`, bad);
      });
    }
  }
}

function checkKeysValue(r, where, keys, label, bad) {
  if (keys === undefined || keys === '' || keys === null) return;
  const S = Paths.shortcuts();
  const values = typeof keys === 'string' ? [['win32', keys], ['darwin', keys], ['linux', keys]] : (keys && typeof keys === 'object' && !Array.isArray(keys) ? [['win32', keys.win], ['linux', keys.win], ['darwin', keys.mac]] : null);
  if (!values) { r.add('PK003', { ...where, message: `${label} must be "Mod+Shift+K" or { "win": "...", "mac": "..." }.`, fix: '"keys": "Mod+Alt+T"' }); return; }
  for (const [platform, raw] of values) {
    if (raw === undefined || raw === '') continue;
    if (!/^[A-Za-z0-9+[\]\\,./;'`=-]{0,40}$/.test(String(raw))) { r.add('PK003', { ...where, message: `${label} "${raw}" must look like "Mod+Shift+K" (Mod is Ctrl on Windows and Linux, Cmd on Mac).`, fix: '"keys": "Mod+Alt+T"' }); return; }
    const v = S.validate(String(raw), platform);
    if (!v.ok) {
      r.add('PK031', { ...where, message: `${label} "${raw}" cannot be used on ${PLATFORMS.find((p) => p[0] === platform)[1]}: ${v.reason}`, fix: 'Use Mod or Alt with another key, for example "Mod+Alt+T".' });
      return;
    }
  }
}

// ------------------------------------------------------------------ shortcut clashes

function installedAddonManifests(exceptId) {
  const out = [];
  const addonsDir = path.join(Paths.userDataDir(), 'addons');
  if (!fs.existsSync(addonsDir)) return out;
  for (const ent of fs.readdirSync(addonsDir, { withFileTypes: true })) {
    if (!ent.isDirectory() || ent.name.startsWith('.') || ent.name === exceptId) continue;
    try { out.push(JSON.parse(fs.readFileSync(path.join(addonsDir, ent.name, 'addon.json'), 'utf8'))); } catch { /* skip */ }
  }
  return out;
}

function checkShortcutClashes(r, man) {
  const m = man.normalized;
  if (!m || !m.shortcuts.length) return;
  const S = Paths.shortcuts();
  const others = installedAddonManifests(m.id);
  S.setAddonActions([...others, m]);
  const grouped = new Map();
  const note = (key, platform, payload) => {
    if (!grouped.has(key)) grouped.set(key, { platforms: [], payload });
    grouped.get(key).platforms.push(platform);
  };
  try {
    for (const [platform, label] of PLATFORMS) {
      const bindings = S.resolveBindings({}, platform);
      const used = new Set(Object.values(bindings).filter(Boolean));
      const free = (base) => {
        const key = (S.normalize(base, platform) || 'Mod+K').split('+').pop();
        const letters = [key, ...'KJLPYUIOGHBNM'.split('')];
        for (const k of letters) {
          for (const mods of ['Mod+Alt', 'Mod+Shift', 'Alt+Shift', 'Mod+Alt+Shift']) {
            const c = S.normalize(`${mods}+${k}`, platform);
            if (c && !used.has(c) && S.validate(c, platform).ok && !S.commonAppConflict(c, platform)) return `"${mods}+${k}"`;
          }
        }
        return '';
      };
      for (const [i, s] of m.shortcuts.entries()) {
        const blocked = S.blockedDefault(S.addonActionId(m.id, s.name), {}, platform);
        if (blocked) {
          const who = blocked.by ? (blocked.by.addonId && blocked.by.addonId !== m.id ? `the "${blocked.by.addonId}" addon's "${blocked.by.label}"` : `PolyKit's "${blocked.by.label}"`) : 'another shortcut';
          note(`s:${s.name}:${blocked.by?.id || ''}`, label, { pos: `shortcuts.${i}.keys`, msg: (on) => `On ${on}, ${s.keys ? JSON.stringify(typeof s.keys === 'string' ? s.keys : s.keys) : 'its keys'} is already ${who}, so "${s.label}" starts with no keys there.`, fix: `A free choice: ${free(blocked.accelerator)}. Use { "win": "...", "mac": "..." } to pick per platform.` });
        }
      }
    }
    for (const { platforms, payload } of grouped.values()) {
      const on = platforms.length === 3 ? 'Windows, macOS and Linux' : platforms.join(' and ');
      r.add('PK030', { file: 'addon.json', ...(man.pos(payload.pos) || {}), message: payload.msg(on), fix: payload.fix });
    }
  } finally {
    S.setAddonActions([]);
  }
}

// ------------------------------------------------------------------ code

function syntaxCheck(r, rel, src, { module = false } = {}) {
  try {
    // Wrap CommonJS so top-level return and await in functions parse the way Node runs them.
    new vm.Script(module ? `(function (exports, require, module, __filename, __dirname) {${src}\n})` : src, { filename: rel });
    return true;
  } catch (err) {
    const m = String(err.stack || '').match(new RegExp(`${rel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:(\\d+)`));
    r.add('PK010', { file: rel, line: m ? Number(m[1]) : null, message: `${err.name}: ${err.message}`, fix: 'Fix the syntax at that line. Window scripts are classic scripts: no import/export.' });
    return false;
  }
}

function resolveLocal(fromAbs, spec) {
  const base = path.resolve(path.dirname(fromAbs), spec);
  for (const cand of [base, `${base}.js`, `${base}.cjs`, `${base}.json`, path.join(base, 'index.js')]) {
    if (fs.existsSync(cand) && fs.statSync(cand).isFile()) return cand;
  }
  return null;
}

/** Follows require() from the main or MCP module through local files; checks each target exists. */
function collectNodeFiles(r, entryRel, ctx, out) {
  const queue = [entryRel];
  const pkgPath = path.join(r.dir, 'package.json');
  let deps = {};
  let devDeps = {};
  try { const p = JSON.parse(fs.readFileSync(pkgPath, 'utf8')); deps = p.dependencies || {}; devDeps = p.devDependencies || {}; } catch { /* none */ }
  while (queue.length) {
    const rel = queue.shift();
    if (out.has(rel)) continue;
    const abs = path.join(r.dir, rel);
    const src = readText(abs);
    if (src == null) continue;
    out.set(rel, ctx);
    if (!rel.endsWith('.json') && !syntaxCheck(r, rel, src, { module: true })) continue;
    if (rel.endsWith('.json')) continue;
    const code = Src.blank(src);
    const loc = Src.locator(src);
    for (const m of code.matchAll(/(?<![\w$.])require\s*\(/g)) {
      const spec = Src.stringAt(src, m.index + m[0].length);
      if (spec == null) continue;
      const where = { file: rel, ...loc(m.index) };
      if (spec.startsWith('.')) {
        const target = resolveLocal(abs, spec);
        if (!target) r.add('PK016', { ...where, message: `require('${spec}') points at a file that does not exist.`, fix: 'Fix the path. It is relative to this file.' });
        else {
          const trel = path.relative(r.dir, target).split(path.sep).join('/');
          if (trel.startsWith('..')) r.add('PK016', { ...where, message: `require('${spec}') leaves the addon folder, so it will not be packed.`, fix: 'Copy the file into the addon folder.' });
          else queue.push(trel);
        }
        continue;
      }
      const name = spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0];
      if (name === 'electron') {
        r.add(ctx === 'main' ? 'PK019' : 'PK018', { ...where, message: ctx === 'main' ? 'require(\'electron\') works in the main module, but api.electron is the supported way.' : 'The MCP module can run outside Electron, so require(\'electron\') fails there.', fix: ctx === 'main' ? 'Use const { shell } = api.electron;' : 'Do Electron work in the main module and share results through api.sharedData or files.' });
        continue;
      }
      if (builtinModules.includes(name) || builtinModules.includes(name.replace(/^node:/, '')) || name.startsWith('node:')) continue;
      const installed = fs.existsSync(path.join(r.dir, 'node_modules', ...name.split('/')));
      if (!deps[name] || !installed) {
        r.add('PK017', {
          ...where,
          message: !deps[name] && devDeps[name] ? `"${name}" is only a devDependency, so it is not packed.` : !deps[name] ? `"${name}" is not in package.json "dependencies", so it is not packed and PolyKit cannot load it.` : `"${name}" is in package.json but not installed in node_modules.`,
          fix: `Run in the addon folder: npm install ${name}   (or copy the code into the addon). pkaddon pack includes production dependencies.`,
        });
      }
    }
  }
}

/** Members every PolyKit since 3.0 addons have had; only newer ones need a higher "polykit" range. */
const BASELINE = '3.0.0';

function checkMemberAge(r, where, ctx, chain) {
  const member = Catalog.find(ctx, chain);
  if (!member) return;
  if (member.stability === 'unstable') {
    r.add('PK090', { ...where, message: `${member.path} is unstable: a later PolyKit may change or remove it.`, fix: 'Keep its use small and guarded (if (api…)), or use a stable member.', docs: `references/api-${ctx}.md` });
  }
  if (r.minPolykit && Pkg.compareVersions(member.since, BASELINE) > 0 && Pkg.compareVersions(member.since, r.minPolykit) > 0) {
    r.add('PK091', { ...where, message: `${member.path} is new in PolyKit ${member.since}, but addon.json allows ${r.minPolykit}, where it does not exist.`, fix: `In addon.json: "polykit": ">=${member.since}"` });
  }
}

function lintChains(r, rel, ctx, src, code) {
  const roots = Src.findRoots(code, ctx);
  const chains = Src.memberChains(code, roots);
  const loc = Src.locator(src);
  const seen = new Set();
  for (const c of chains) {
    const res = Catalog.lookup(ctx, c.chain);
    const key = `${c.chain}@${c.index}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const where = { file: rel, ...loc(c.index) };
    if (ctx === 'app') {
      const dep = c.chain.match(/^api\.(app|state|polykit|\$)(?:\.|$)/);
      if (dep) {
        const root = dep[1];
        const tip = root === 'polykit'
          ? 'Do OS and network work in your main module and call it with api.invoke.'
          : root === 'state'
            ? 'Keep your own state and read PolyKit data with api.schedule.get() or api.tasks.list().'
            : root === '$'
              ? 'Use root.querySelector inside your own markup (or document.getElementById for your own ids).'
              : 'Use the typed helpers on api (views, ui, widgets, help, settings).';
        r.add('PK028', { ...where, message: `api.${root} is not part of the addon API (removed in PolyKit 3.0.3).`, fix: tip });
        continue;
      }
    }
    if (!res) {
      checkMemberAge(r, where, ctx, c.chain);
      continue;
    }
    const parts = [res.message + '.'];
    const fix = [];
    if (res.removed) fix.push(res.removed);
    if (res.suggestions?.length) fix.push(`Did you mean ${res.suggestions.map((s) => s.replace(/^(api|opts)/, c.chain.split('.')[0] === 'opts' ? 'opts' : 'api')).join(' or ')}?`);
    if (res.otherContext?.length) fix.push(`It exists only in ${res.otherContext.map((o) => Catalog.CONTEXT_FILE[o]).join(' and ')}: ${res.otherContext.includes('main') && ctx !== 'main' ? 'do that work in your main module and call it with api.invoke.' : 'move this code there.'}`);
    if (!fix.length) {
      // No close name: list what the parent object does have (api.themes.active → current, onChange, register…).
      const sub = res.message.split(' ')[0];
      const parent = sub.split('.').slice(0, -1).join('.');
      const depth = sub.split('.').length;
      const kids = [...new Set(Catalog.paths(ctx).filter((p) => p.startsWith(`${parent}.`)).map((p) => p.split('.')[depth - 1]))];
      if (parent.includes('.') && kids.length) fix.push(`${parent} has: ${kids.join(', ')}.`);
      fix.push(`Run: pkaddon api ${ctx} to list every member.`);
    }
    r.add('PK020', { ...where, message: parts.join(' '), fix: fix.join(' '), docs: `references/api-${ctx}.md` });
  }
  return chains;
}

function checkHtmlStrings(r, rel, src) {
  const loc = Src.locator(src);
  const { mask } = Src.blankWithMask(src);
  // Only matches inside strings and templates count.
  for (const m of src.matchAll(/<[a-zA-Z][^<>]*\son[a-z]+\s*=\s*["'{]/g)) {
    if (mask[m.index + 1] !== 1) continue;
    r.add('PK050', { file: rel, ...loc(m.index), message: 'An inline on…="…" handler in HTML never runs: PolyKit\'s security policy blocks inline code.', fix: 'Give the element a class or data-action and attach a listener in code: root.querySelector(\'.x\').addEventListener(\'click\', …).' });
  }
  for (const m of src.matchAll(/<script[\s>]/gi)) {
    if (mask[m.index + 1] !== 1) continue;
    r.add('PK050', { file: rel, ...loc(m.index), message: 'A <script> tag inside HTML you add never runs.', fix: 'Put the code in your app script, or add another file to renderer.scripts.' });
  }
}

function checkWindowScript(r, rel, ctx, src, code) {
  const loc = Src.locator(src);
  for (const m of code.matchAll(/(?:^|[\n;])\s*(import\s+[\w{*'"]|export\s+(?:default|const|function|class|\{))/g)) {
    r.add('PK015', { file: rel, ...loc(m.index + m[0].indexOf(m[1])), message: `${ctx === 'app' ? 'App' : 'Window'} scripts load as classic <script> tags, so import and export are syntax errors.`, fix: 'Write plain script code. Share code between files through a global you name after your addon, or keep it in one file.' });
  }
  for (const m of code.matchAll(/(?<![\w$.])require\s*\(/g)) {
    r.add('PK015', { file: rel, ...loc(m.index), message: `require() does not exist in ${ctx === 'app' ? 'app' : 'window'} scripts.`, fix: 'Do Node work in your main module and call it with api.invoke(name, ...args).' });
  }
  for (const m of code.matchAll(/(?<![\w$.])(fetch|XMLHttpRequest|WebSocket|EventSource)\s*\(|new\s+(XMLHttpRequest|WebSocket|EventSource)\b/g)) {
    r.add('PK051', { file: rel, ...loc(m.index), message: `${m[1] || m[2]} from a PolyKit window is blocked by its security policy.`, fix: 'Make the request in your main module (Node has fetch) inside api.ipc.handle, and call it with api.invoke.' });
  }
  for (const m of code.matchAll(/(?<![\w$.])eval\s*\(|new\s+Function\s*\(/g)) {
    r.add('PK052', { file: rel, ...loc(m.index), message: 'eval and new Function are blocked in PolyKit windows.', fix: 'Write the code directly.' });
  }
  for (const m of code.matchAll(/\bexamAnswers\s*(?:\?\.\s*)?\[/g)) {
    r.add('PK053', { file: rel, ...loc(m.index), message: 'q.examAnswers is a Map, so a value set with [ ] never reaches PolyKit\'s Exam Mode.', fix: 'Use q.examAnswers.set(q.card.id, value) and q.examAnswers.get(q.card.id), then call q.updateExamProgress().' });
  }
  checkHtmlStrings(r, rel, src);
}

function checkManifestQuestionTypes(r, m, at, bad) {
  if (m.questionTypes === undefined) return;
  if (!Array.isArray(m.questionTypes)) {
    bad('questionTypes', 'questionTypes must be a list.', 'Example: "questionTypes": [{ "name": "piano", "label": "Piano", "description": "Play notes on MIDI piano.", "fields": { "notes": { "type": "array", "items": "string", "required": true, "description": "Target MIDI notes." } } }]');
    return;
  }
  const names = new Set();
  m.questionTypes.forEach((q, i) => {
    const p = `questionTypes.${i}`;
    if (!q || typeof q !== 'object' || Array.isArray(q)) { bad(p, `${p} must be an object.`, '{ "name": "piano", "label": "Piano", "description": "...", "fields": { ... } }'); return; }
    if (!/^[a-z][a-z0-9-]{0,39}$/.test(String(q.name || ''))) bad(`${p}.name`, `${p}.name must be lower-case letters, digits and dashes.`, '"name": "piano"');
    else if (names.has(q.name)) bad(`${p}.name`, `Question type "${q.name}" is listed twice in questionTypes.`, 'Give each question type its own name.');
    names.add(q.name);
    if (!String(q.label || '').trim()) bad(`${p}.label`, `${p}.label is required.`, '"label": "Piano Exercise"');
    if (!String(q.description || '').trim()) bad(`${p}.description`, `${p}.description is required so MCP tells AI assistants how to use it.`, '"description": "Interactive chord or melody exercise."');
    if (!q.fields || typeof q.fields !== 'object' || Array.isArray(q.fields) || !Object.keys(q.fields).length) {
      bad(`${p}.fields`, `${p}.fields must declare at least 1 card.data field so AI assistants can generate valid cards.`, '"fields": { "notes": { "type": "array", "items": "string", "required": true, "description": "Expected notes" } }');
      return;
    }
    for (const [fk, fv] of Object.entries(q.fields)) {
      if (!Pkg.QUESTION_FIELD_NAME_RE.test(fk)) bad(`${p}.fields.${fk}`, `Field name "${fk}" must be snake_case.`, 'Use lower-case letters, digits and underscores.');
      if (!fv || typeof fv !== 'object' || Array.isArray(fv)) { bad(`${p}.fields.${fk}`, `${p}.fields.${fk} must be an object.`, '{ "type": "string", "required": true, "description": "..." }'); continue; }
      if (!Pkg.QUESTION_FIELD_TYPES.includes(fv.type)) bad(`${p}.fields.${fk}.type`, `Invalid field type ${JSON.stringify(fv.type)}.`, `One of: ${Pkg.QUESTION_FIELD_TYPES.join(', ')}.`);
      if (!String(fv.description || '').trim()) bad(`${p}.fields.${fk}.description`, `${p}.fields.${fk}.description is required.`, '"description": "Explain what value to pass"');
      if (fv.type === 'enum' && (!Array.isArray(fv.values) || !fv.values.length)) bad(`${p}.fields.${fk}.values`, `${p}.fields.${fk}.values must list allowed enum options.`, '"values": ["chord", "melody"]');
    }
    if (q.example !== undefined && q.example !== null) {
      const dataIssues = Pkg.validateAddonCardData({ type: `${m.id || 'addon'}:${q.name}`, fields: q.fields }, q.example?.data);
      if (dataIssues.length) bad(`${p}.example.data`, `Example data does not match declared fields: ${dataIssues[0].message}`, 'Update example.data or fields so they match.');
    }
  });
}

function idsPassedTo(src, code, chains, wanted, prop = 'id') {
  // { <prop>: '...' } in the first argument of calls to `wanted`.
  const out = [];
  const propRe = new RegExp(`\\b${prop}\\s*:`);
  for (const c of chains) {
    if (!wanted.includes(c.chain)) continue;
    const after = c.index + c.length;
    const seg = code.slice(after, after + 1500);
    const open = seg.match(/^\s*\(/);
    if (!open) continue;
    const idx = seg.search(propRe);
    if (idx < 0) continue;
    // Only accept `<prop>:` before the first closing of the first argument level (rough but effective).
    const before = seg.slice(0, idx);
    if ((before.match(/\(/g) || []).length - (before.match(/\)/g) || []).length > 1) continue;
    const val = Src.stringAt(src, after + idx + seg.slice(idx).indexOf(':') + 1);
    if (val != null) out.push({ chain: c.chain, id: val, index: c.index });
  }
  return out;
}

function checkIds(r, rel, src, code, chains, addonId, seenIds) {
  const loc = Src.locator(src);
  const kinds = [
    { chains: ['api.views.add'], label: 'view', builtin: BUILTINS.views, prefix: true },
    { chains: ['api.widgets.register'], label: 'Today card', builtin: BUILTINS.widgets, prefix: true },
  ];
  for (const k of kinds) {
    for (const hit of idsPassedTo(src, code, chains, k.chains)) {
      const where = { file: rel, ...loc(hit.index) };
      if (k.builtin.includes(hit.id)) r.add('PK040', { ...where, message: `The ${k.label} id "${hit.id}" is already PolyKit's own ${k.label}, so registering it throws.`, fix: `Use "${addonId}-${hit.id}".` });
      else if (addonId && !hit.id.startsWith(addonId)) r.add('PK041', { ...where, message: `The ${k.label} id "${hit.id}" does not start with "${addonId}", so another addon could take it.`, fix: `Use "${addonId}" or "${addonId}-${hit.id}".` });
      const key = `${k.label}:${hit.id}`;
      if (seenIds.has(key)) r.add('PK044', { ...where, message: `The ${k.label} "${hit.id}" is registered twice; the second call throws.`, fix: 'Register it once, or give it another id.' });
      seenIds.add(key);
    }
  }
  // Help pages: the id of each page object in api.help.addPages([{ id: ... }, ...]).
  for (const c of chains.filter((x) => x.chain === 'api.help.addPages')) {
    let depth = 0;
    for (let i = c.index + c.length; i < code.length; i += 1) {
      const ch = code[i];
      if ('([{'.includes(ch)) depth += 1;
      else if (')]}'.includes(ch)) { depth -= 1; if (depth <= 0) break; }
      else if (depth === 3 && code.startsWith('id', i) && !/[\w$]/.test(code[i - 1]) && /^id\s*:/.test(code.slice(i, i + 10))) {
        const val = Src.stringAt(src, i + code.slice(i).indexOf(':') + 1);
        if (val == null) continue;
        const where = { file: rel, ...loc(i) };
        if (BUILTINS.helpPages.includes(val)) r.add('PK040', { ...where, message: `The Help page id "${val}" is one of PolyKit's own pages.`, fix: `Use "${addonId}-${val}".` });
        else if (addonId && !val.startsWith(addonId)) r.add('PK041', { ...where, message: `The Help page id "${val}" does not start with "${addonId}".`, fix: `Use "${addonId}-${val}".` });
      }
    }
  }
  for (const c of chains.filter((x) => /^api\.capabilities\.(get|when|list)$/.test(x.chain))) {
    const after = code.slice(c.index + c.length);
    const paren = after.match(/^\s*(\?\.)?\s*\(/);
    const name = paren && Src.stringAt(src, c.index + c.length + paren[0].length);
    if (!name) continue;
    // A member used straight off get('name'): api.capabilities.get('x')?.register(...)
    const member = c.chain.endsWith('.get') ? after.match(/^\s*(?:\?\.)?\s*\([^()]*\)\s*(?:\?\.|\.)\s*([A-Za-z_$][\w$]*)/)?.[1] : null;
    r.capabilityUses.push({ name, member, optional: c.chain.endsWith('.when'), file: rel, ...loc(c.index) });
  }
  for (const c of chains.filter((x) => x.chain === 'api.settings.addRow' || x.chain === 'api.settings.addSection')) {
    const seg = code.slice(c.index + c.length, c.index + c.length + 2000);
    const call = seg.slice(0, /;\s*(\n|$)/.exec(seg)?.index);
    for (const at of call.matchAll(/\b(?:before|after)\s*:/g)) {
      const name = Src.stringAt(src, c.index + c.length + at.index + at[0].length);
      if (name == null || BUILTINS.settingsPlaces.includes(name)) continue;
      const sg = Catalog.suggest(name, BUILTINS.settingsPlaces);
      r.add('PK043', { file: rel, ...loc(c.index), message: `Settings has nothing called "${name}", so this goes to the end of its section.`, fix: `${sg.length ? `Did you mean "${sg[0]}"? ` : ''}Names: ${BUILTINS.settingsPlaces.join(', ')}.` });
    }
    const s = seg.search(/\bsection\s*:/);
    if (s < 0) continue;
    const val = Src.stringAt(src, c.index + c.length + s + seg.slice(s).indexOf(':') + 1);
    if (val != null && val !== 'own' && !BUILTINS.settingsSections.includes(val)) {
      const sg = Catalog.suggest(val, BUILTINS.settingsSections);
      r.add('PK042', { file: rel, ...loc(c.index), message: `"${val}" is not a Settings section.`, fix: `${sg.length ? `Did you mean "${sg[0]}"? ` : ''}Sections: ${BUILTINS.settingsSections.join(', ')}.` });
    }
  }
}

// Capabilities PolyKit itself asks for: an LMS addon provides them, and any addon may use them.
const CORE_CAPABILITIES = ['coursework-hub'];

/**
 * Capability names (and members) used but declared by neither this addon nor one on this computer. when() is
 * for a provider that may not be installed, so only get() and list() are told about a missing one.
 */
function checkCapabilities(r, manifest) {
  const uses = r.capabilityUses.filter((u) => !CORE_CAPABILITIES.includes(u.name));
  if (!uses.length) return;
  const declared = new Map();
  const others = require('./installed').installedAddons().flatMap((a) => a.provides);
  for (const p of [...(manifest?.provides || []), ...others]) {
    const members = declared.get(p.name) || new Set();
    for (const key of Object.keys(p.members)) members.add(key.split('(')[0]);
    declared.set(p.name, members);
  }
  for (const { name, member, optional, file, line, column } of uses) {
    const members = declared.get(name);
    if (!members) {
      if (!optional) r.add('PK081', { file, line, column, message: `No addon on this computer says it provides "${name}".`, fix: 'Check the name with pkaddon installed. If it comes from an addon you do not have installed, this is expected.' });
    } else if (member && !members.has(member)) {
      r.add('PK081', { file, line, column, message: `"${name}" does not declare a member "${member}".`, fix: `It declares: ${[...members].join(', ')}.` });
    }
  }
}

function checkMcp(r, rel, src, code, chains, addonId) {
  const loc = Src.locator(src);
  const roots = Src.findRoots(code, 'mcp');
  chains = chains.slice();
  for (const [name, prefix] of roots) {
    if (prefix !== 'opts.registerTool') continue;
    for (const m of code.matchAll(new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}(?=\\s*\\()`, 'g'))) chains.push({ chain: 'opts.registerTool', index: m.index, length: name.length });
  }
  const prefix = (addonId || '').replace(/-/g, '_');
  const names = [];
  for (const c of chains.filter((x) => x.chain === 'opts.registerTool')) {
    const seg = code.slice(c.index, c.index + 3000);
    const s = seg.search(/\bname\s*:/);
    if (s < 0) continue;
    const val = Src.stringAt(src, c.index + s + seg.slice(s).indexOf(':') + 1);
    if (val != null) names.push({ val, index: c.index + s });
  }
  for (const c of chains.filter((x) => /^opts\.server\.(registerTool|tool)$/.test(x.chain))) {
    const val = Src.stringAt(src, c.index + c.length + (code.slice(c.index + c.length).match(/^\s*\(/) || [''])[0].length);
    if (val != null) names.push({ val, index: c.index });
  }
  for (const n of names) {
    const where = { file: rel, ...loc(n.index) };
    if (!MCP_NAME_RE.test(n.val)) r.add('PK061', { ...where, message: `MCP tool name "${n.val}" has characters AI apps refuse (allowed: letters, digits, _ and -; 64 at most).`, fix: `Use "${prefix}_${n.val.replace(/[^a-zA-Z0-9_]/g, '_')}".` });
    else if (prefix && !n.val.replace(/^polykit_/, '').startsWith(prefix)) r.add('PK060', { ...where, message: `MCP tool name "${n.val}" does not start with "${prefix}" or "polykit_${prefix}", so it may clash with PolyKit's or another addon's tools.`, fix: `Use "${prefix}_${n.val}".` });
  }
}

// ------------------------------------------------------------------ main entry

function check(dir) {
  const r = createReport(path.resolve(dir));
  const man = checkManifest(r);
  const result = { dir: r.dir, manifest: man ? man.raw : null, issues: r.issues };
  if (!man) return finish(result);
  const id = String(man.raw.id || '');
  r.minPolykit = /^>=\s*(\d+\.\d+\.\d+)/.exec(String(man.raw.polykit || ''))?.[1] || null;
  checkShortcutClashes(r, man);

  // Node side: main and mcp plus what they require.
  const nodeFiles = new Map();
  if (man.files.main && fs.existsSync(path.join(r.dir, man.files.main))) collectNodeFiles(r, man.files.main, 'main', nodeFiles);
  if (man.files.mcp && fs.existsSync(path.join(r.dir, man.files.mcp))) collectNodeFiles(r, man.files.mcp, 'mcp', nodeFiles);

  const handles = []; const emits = []; const invokes = []; const ons = []; const shortcutOns = []; const registeredQuestions = [];
  const seenIds = new Set();
  for (const [rel, ctx] of nodeFiles) {
    if (rel.endsWith('.json')) continue;
    const src = readText(path.join(r.dir, rel));
    const code = Src.blank(src);
    const chains = lintChains(r, rel, ctx, src, code);
    if (ctx === 'main') {
      for (const h of Src.stringCalls(src, code, chains, 'api.ipc.handle')) handles.push({ ...h, rel, src });
      for (const e of Src.stringCalls(src, code, chains, 'api.emit')) emits.push({ ...e, rel, src });
    }
    if (ctx === 'mcp') checkMcp(r, rel, src, code, chains, id);
  }
  if (man.files.main) {
    const src = readText(path.join(r.dir, man.files.main));
    if (src != null && !/exports\.activate\s*=|activate\s*[:(]|\bactivate\s*,|exports\s*=\s*\{[^}]*\bactivate\b/.test(Src.blank(src))) {
      r.add('PK011', { file: man.files.main, line: 1, column: 1, message: `${man.files.main} does not export activate(api).`, fix: 'Add: exports.activate = async (api) => { ... };' });
    }
  }
  if (man.files.mcp) {
    const src = readText(path.join(r.dir, man.files.mcp));
    if (src != null && !/exports\.register\s*=|register\s*[:(]|\bregister\s*,|exports\s*=\s*\{[^}]*\bregister\b/.test(Src.blank(src))) {
      r.add('PK012', { file: man.files.mcp, line: 1, column: 1, message: `${man.files.mcp} does not export register(opts).`, fix: 'Add: exports.register = ({ server, z, addon, sharedData, registerTool, describeActions, annotations }) => { ... };' });
    }
  }

  // Window side.
  const scriptGroups = [['app', man.files.scripts, 'PolyKitAddons']];
  for (const [w, v] of Object.entries(man.files.windows)) scriptGroups.push(['window', v.scripts, 'PolyKitAddonWindow', w]);
  for (const [ctx, list, global, winName] of scriptGroups) {
    const registers = [];
    for (const rel of list) {
      const src = readText(path.join(r.dir, rel));
      if (src == null) continue;
      if (!syntaxCheck(r, rel, src)) continue;
      const code = Src.blank(src);
      checkWindowScript(r, rel, ctx, src, code);
      const chains = lintChains(r, rel, ctx, src, code);
      for (const m of code.matchAll(new RegExp(`${global}\\s*\\??\\.\\s*register\\s*\\(`, 'g'))) {
        registers.push({ rel, src, index: m.index, id: Src.stringAt(src, m.index + m[0].length) });
      }
      for (const iv of Src.stringCalls(src, code, chains, 'api.invoke')) invokes.push({ ...iv, rel, src });
      for (const on of Src.stringCalls(src, code, chains, 'api.on')) ons.push({ ...on, rel, src });
      if (ctx === 'app') {
        for (const s of Src.stringCalls(src, code, chains, 'api.shortcuts.on')) shortcutOns.push({ ...s, rel, src });
        for (const q of idsPassedTo(src, code, chains, ['api.study.registerQuestionType'], 'name')) {
          registeredQuestions.push({ name: q.id, rel, src, index: q.index });
        }
        checkIds(r, rel, src, code, chains, id, seenIds);
      }
    }
    if (!list.length) continue;
    const code = ctx === 'app' ? 'PK013' : 'PK014';
    const label = ctx === 'app' ? 'renderer.scripts' : `windows.${winName}.scripts`;
    if (!registers.length) {
      r.add(code, { file: list[0], line: 1, column: 1, message: `None of ${label} calls ${global}.register('${id}', ...), so PolyKit never runs them.`, fix: `Add: ${global}.register('${id}', ${ctx === 'app' ? 'async ' : ''}(api) => { ... });` });
    }
    for (const reg of registers) {
      if (reg.id !== id) {
        r.add(code, { file: reg.rel, ...Src.locator(reg.src)(reg.index), message: `${global}.register is called with ${reg.id == null ? 'an id that is not a plain string' : `"${reg.id}"`}, but addon.json says "${id}".`, fix: `Use ${global}.register('${id}', ...).` });
      }
    }
    if (ctx === 'app' && registers.length > 1) {
      const second = registers[1];
      r.add(code, { file: second.rel, ...Src.locator(second.src)(second.index), message: `${global}.register is called ${registers.length} times; PolyKit uses one call per addon.`, fix: 'Keep one register call and set everything up inside it. Other files can put helpers on a global named after your addon.' });
    }
  }

  // Wiring between the sides.
  const at = (x) => ({ file: x.rel, ...Src.locator(x.src)(x.index) });
  for (const h of [...handles, ...emits, ...invokes, ...ons]) {
    if (h.name != null && !HANDLER_RE.test(h.name)) r.add('PK023', { ...at(h), message: `"${h.name}" is not a valid name: letters, digits and : . _ - (64 at most), starting with a letter.`, fix: 'Use "area:verb", like "files:list".' });
  }
  const handled = new Set(handles.map((h) => h.name).filter((n) => n != null));
  const handlesDynamic = handles.some((h) => h.name == null);
  for (const iv of invokes) {
    if (iv.name == null || handlesDynamic) continue;
    if (!man.files.main) r.add('PK021', { ...at(iv), message: `api.invoke('${iv.name}') needs a main module, but addon.json has no "main".`, fix: 'Add "main": "main.js" and in it: api.ipc.handle(\'' + iv.name + '\', async (...args) => { ... });' });
    else if (!handled.has(iv.name)) {
      const sg = Catalog.suggest(iv.name, [...handled]);
      r.add('PK021', { ...at(iv), message: `api.invoke('${iv.name}') has no api.ipc.handle('${iv.name}', ...) in the main module.`, fix: sg.length ? `Did you mean '${sg[0]}'? Or add the handler in ${man.files.main}.` : `Add to activate in ${man.files.main}: api.ipc.handle('${iv.name}', async (...args) => { ... });` });
    }
  }
  const invoked = new Set(invokes.map((i) => i.name));
  if (!invokes.some((i) => i.name == null)) {
    for (const h of handles) if (h.name != null && !invoked.has(h.name)) r.add('PK022', { ...at(h), message: `Nothing in the addon calls api.invoke('${h.name}').`, fix: 'Remove it if unused (fine to keep for later).' });
  }
  const emitted = new Set(emits.map((e) => e.name));
  if (!emits.some((e) => e.name == null)) {
    for (const on of ons) if (on.name != null && !emitted.has(on.name)) {
      const sg = Catalog.suggest(on.name, [...emitted]);
      r.add('PK024', { ...at(on), message: `api.on('${on.name}') listens, but the main module never calls api.emit('${on.name}', ...).`, fix: sg.length ? `Did you mean '${sg[0]}'?` : `Add api.emit('${on.name}', payload) in ${man.files.main || 'your main module'} where it happens.` });
    }
  }
  const listed = new Map((man.normalized?.shortcuts || []).map((s) => [s.name, s]));
  for (const s of shortcutOns) {
    if (s.name != null && !listed.has(s.name)) {
      const sg = Catalog.suggest(s.name, [...listed.keys()]);
      r.add('PK025', { ...at(s), message: `api.shortcuts.on('${s.name}') names a shortcut addon.json does not list.`, fix: sg.length ? `Did you mean '${sg[0]}'?` : `Add to addon.json "shortcuts": { "name": "${s.name}", "label": "...", "keys": "Mod+Alt+..." }` });
    }
  }
  const handledShortcuts = new Set(shortcutOns.map((s) => s.name));
  if (!shortcutOns.some((s) => s.name == null)) {
    (man.normalized?.shortcuts || []).forEach((s, i) => {
      if (!s.view && !handledShortcuts.has(s.name)) r.add('PK026', { file: 'addon.json', ...(man.pos(`shortcuts.${i}`) || {}), message: `The shortcut "${s.name}" has no "view" and no api.shortcuts.on('${s.name}', ...), so pressing it does nothing.`, fix: `Add "view": "<view id>" or call api.shortcuts.on('${s.name}', () => { ... }) in an app script.` });
    });
  }
  const declaredQuestions = new Map((man.normalized?.questionTypes || []).map((q) => [q.name, q]));
  for (const rq of registeredQuestions) {
    if (!declaredQuestions.has(rq.name)) {
      const sg = Catalog.suggest(rq.name, [...declaredQuestions.keys()]);
      r.add('PK029', {
        ...at(rq),
        message: `api.study.registerQuestionType({ name: '${rq.name}' }) is not declared in addon.json "questionTypes", so PolyKit's MCP server cannot expose its card.data schema to AI assistants.`,
        fix: sg.length
          ? `Did you mean '${sg[0]}'? Or declare "${rq.name}" under "questionTypes" in addon.json with its label, description, fields, and example.`
          : `Declare "${rq.name}" under "questionTypes" in addon.json with { name, label, description, fields: { ... }, example: { prompt, data } }.`,
      });
    }
  }
  const registeredQuestionNames = new Set(registeredQuestions.map((q) => q.name));
  (man.normalized?.questionTypes || []).forEach((q, i) => {
    if (!registeredQuestionNames.has(q.name)) {
      r.add('PK033', {
        file: 'addon.json',
        ...(man.pos(`questionTypes.${i}`) || {}),
        message: `addon.json declares questionTypes["${q.name}"], but no app script calls api.study.registerQuestionType({ name: "${q.name}" }).`,
        fix: `Register "${q.name}" with api.study.registerQuestionType({ name: "${q.name}", ... }) in an app script, or remove it from addon.json.`,
      });
    }
  });

  // Size and packing.
  const files = packFiles(r.dir);
  let total = 0;
  for (const rel of files) {
    const size = fs.statSync(path.join(r.dir, rel)).size;
    total += size;
    if (size > 5 * 1024 * 1024) r.add('PK071', { file: rel, message: `${rel} is ${(size / 1048576).toFixed(1)} MB.`, fix: 'Large files slow every install. Compress it or load it from the web in your main module.' });
  }
  if (files.length > Pkg.MAX_FILES) r.add('PK070', { message: `The addon has ${files.length} files; PolyKit accepts ${Pkg.MAX_FILES}.`, fix: 'Bundle npm dependencies (for example with esbuild) or drop unused files.' });
  const mb = total / 1048576;
  if (total > Pkg.MAX_UNPACKED_BYTES) r.add('PK070', { message: `The addon is ${mb.toFixed(1)} MB unpacked; PolyKit accepts ${Pkg.MANIFEST_LIMITS.maxUnpackedMb} MB.`, fix: 'Remove large files or bundle dependencies.' });
  else if (mb > OLD_LIMITS.unpackedMb && allowsOldLimits(man.raw.polykit)) r.add('PK070', { message: `The addon is ${mb.toFixed(1)} MB unpacked; PolyKit before ${OLD_LIMITS.until} accepts ${OLD_LIMITS.unpackedMb} MB.`, fix: `In addon.json: "polykit": ">=${OLD_LIMITS.until}", or make it smaller.` });
  const named = [man.files.logo, man.files.main, man.files.mcp, ...man.files.scripts, ...man.files.styles, ...Object.values(man.files.windows).flatMap((w) => [...w.scripts, ...w.styles])].filter(Boolean);
  const packed = new Set(files);
  for (const rel of named) {
    if (fs.existsSync(path.join(r.dir, rel)) && !packed.has(rel)) r.add('PK072', { file: rel, message: `${rel} is named in addon.json but sits in a folder pack leaves out (dot folders, dist, test, tests, node_modules).`, fix: 'Move it, for example into app/ or src/.' });
  }
  for (const rel of nodeFiles.keys()) {
    if (!packed.has(rel)) r.add('PK072', { file: rel, message: `${rel} is required by your code but pack leaves it out.`, fix: 'Move it out of dist, test, tests or dot folders.' });
  }
  checkCapabilities(r, man.normalized);
  result.files = files;
  result.handlers = [...handled];
  return finish(result);
}

function finish(result) {
  const order = { error: 0, warning: 1 };
  result.issues.sort((a, b) => order[a.severity] - order[b.severity] || String(a.file).localeCompare(String(b.file)) || (a.line || 0) - (b.line || 0));
  result.errors = result.issues.filter((i) => i.severity === 'error').length;
  result.warnings = result.issues.filter((i) => i.severity === 'warning').length;
  result.ok = result.errors === 0;
  return result;
}

function format(result, { color = false } = {}) {
  const red = (s) => (color ? `\x1b[31m${s}\x1b[0m` : s);
  const yellow = (s) => (color ? `\x1b[33m${s}\x1b[0m` : s);
  const lines = [];
  for (const i of result.issues) {
    const where = i.file ? `${i.file}${i.line ? `:${i.line}${i.column ? `:${i.column}` : ''}` : ''}` : result.dir;
    lines.push(`${where}  ${i.severity === 'error' ? red('error') : yellow('warning')} ${i.code}  ${i.message}`);
    if (i.fix) lines.push(`    Fix: ${i.fix}`);
    lines.push(`    Docs: ${i.docs}`);
  }
  lines.push('');
  lines.push(result.ok
    ? `OK: ${result.manifest?.id || 'addon'} has no errors${result.warnings ? ` and ${result.warnings} warning(s) to look at` : ''}.`
    : `${result.errors} error(s), ${result.warnings} warning(s). Fix the errors, then run check again.`);
  return lines.join('\n');
}

module.exports = { CHECKS, check, format, packFiles, KNOWN_FIELDS, OLD_LIMITS, allowsOldLimits };
