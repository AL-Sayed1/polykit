'use strict';

// PolyKit addon package format (.pkaddon).
//
// A .pkaddon file is gzip-compressed JSON:
//   { "format": "polykit-addon", "formatVersion": 1,
//     "manifest": { …addon.json… },
//     "files": { "<relative/path>": { "encoding": "utf8" | "base64", "data": "…" } } }
//
// buildPackage() makes one from a folder (scripts/pack-addon.js), parsePackage() checks one before
// PolyKit stages it, and extractPackage() writes it into <userData>/addons/<id>/ on the next start.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

let renameWithRetry;
try {
  ({ renameWithRetry } = require('./storage/atomicJson'));
} catch {
  // Standalone skill copy (ai-skill/skills/polykit-addon/scripts/lib/addonPackage.js): inline retry for Windows EPERM/EBUSY.
  renameWithRetry = (from, to, maxAttempts = 6) => {
    for (let i = 0; i < maxAttempts; i += 1) {
      try {
        fs.renameSync(from, to);
        return;
      } catch (err) {
        if (!['EPERM', 'EBUSY', 'EACCES'].includes(err?.code) || i === maxAttempts - 1) throw err;
        const waitUntil = Date.now() + 25 * (i + 1);
        while (Date.now() < waitUntil) { /* brief sync backoff */ }
      }
    }
  };
}

const FORMAT = 'polykit-addon';
const FORMAT_VERSION = 1;
const ADDON_ID_RE = /^[a-z][a-z0-9-]{1,39}$/;
const FILE_PATH_RE = /^(?!.*\.\.)(?!\/)[A-Za-z0-9._\-/ ]{1,200}$/;
const MAX_PACKAGE_BYTES = 50 * 1024 * 1024; // compressed
const MAX_UNPACKED_BYTES = 150 * 1024 * 1024;
const MAX_FILES = 2000;
const TEXT_EXT = new Set(['.js', '.cjs', '.mjs', '.json', '.css', '.html', '.md', '.txt', '.svg']);
const VERSION_RE = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
const MANIFEST_LIMITS = Object.freeze({
  maxPackageMb: MAX_PACKAGE_BYTES / (1024 * 1024),
  maxUnpackedMb: MAX_UNPACKED_BYTES / (1024 * 1024),
  maxFiles: MAX_FILES,
  maxNameLen: 60,
  maxDescLen: 300,
  maxAuthorLen: 100,
  maxShortcuts: 30,
  maxShortcutLabelLen: 80,
  maxShortcutDescLen: 200,
  maxViewIdLen: 40,
  maxProvides: 10,
  maxProvidedMembers: 20,
  maxProvidesTextLen: 300,
  maxNotifications: 10,
  maxNotifyLabelLen: 60,
  maxNotifyDescLen: 140,
  maxQuestionTypes: 20,
  maxQuestionFields: 30,
  maxQuestionDescLen: 240,
  maxFieldDescLen: 200,
  maxEnumValues: 50,
  maxLogoKb: 256,
  minLogoPx: 128,
  maxLogoPx: 512,
});
const KNOWN_FIELDS = Object.freeze(['id', 'name', 'version', 'description', 'author', 'homepage', 'polykit', 'main', 'mcp', 'renderer', 'windows', 'shortcuts', 'notifications', 'questionTypes', 'provides', 'logo', '$schema']);
const SHORTCUT_FIELDS = Object.freeze(['name', 'label', 'description', 'keys', 'view', 'after']);
const QUESTION_FIELD_TYPES = Object.freeze(['string', 'number', 'boolean', 'array', 'object', 'enum']);
const QUESTION_ARRAY_ITEM_TYPES = Object.freeze(['string', 'number', 'boolean', 'object']);
const QUESTION_FIELD_NAME_RE = /^[a-z][a-z0-9_]{0,39}$/;

function fail(message) {
  const err = new Error(message);
  err.code = 'ADDON_INVALID';
  throw err;
}

function compareVersions(a, b) {
  const pa = String(a || '0').split(/[-+]/)[0].split('.').map((n) => Number(n) || 0);
  const pb = String(b || '0').split(/[-+]/)[0].split('.').map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i += 1) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
  }
  return 0;
}

/** `polykit` in the manifest is a minimum version: ">=3.0.0" or "3.0.0". */
function satisfiesPolykitVersion(range, appVersion) {
  if (!range) return true;
  const min = String(range).replace(/^>=\s*/, '').trim();
  if (!VERSION_RE.test(min)) return false;
  return compareVersions(appVersion, min) >= 0;
}

const OS_NAMES = Object.freeze({ win32: 'Windows', darwin: 'macOS', linux: 'Linux' });

/** manifest `requires`: what the computer must be. A key this PolyKit does not know refuses the addon. */
function requiresField(raw) {
  if (raw === undefined) return undefined;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('manifest.requires must be an object, like { "os": ["win32"] }.');
  for (const key of Object.keys(raw)) {
    if (key !== 'os') fail(`manifest.requires.${key} is not something this PolyKit knows. A newer PolyKit may be needed.`);
  }
  if (raw.os === undefined) return {};
  const names = Object.keys(OS_NAMES);
  if (!Array.isArray(raw.os) || !raw.os.length || raw.os.some((os) => !names.includes(os))) fail(`manifest.requires.os must list some of ${names.join(', ')}.`);
  return { os: [...new Set(raw.os)] };
}

/** Why this PolyKit on this computer cannot run the addon, or ''. Without `platform` the system is not checked. */
function unmetRequirement(manifest, { appVersion, platform = null }) {
  if (!satisfiesPolykitVersion(manifest.polykit, appVersion)) return `Needs PolyKit ${manifest.polykit.replace(/^>=\s*/, '')} or newer.`;
  const os = manifest.requires?.os;
  if (platform && os && !os.includes(platform)) return `Works only on ${os.map((name) => OS_NAMES[name]).join(' and ')}.`;
  return '';
}

function safeRelPath(p) {
  const rel = String(p || '').replace(/\\/g, '/');
  if (!FILE_PATH_RE.test(rel) || rel.split('/').some((seg) => !seg || seg === '.' || seg === '..')) return null;
  return rel;
}

/** PolyKit's separate windows an addon can bring scripts and styles to (manifest `windows`). */
const ADDON_WINDOWS = ['kipPet', 'kipPanel'];

function stringList(value, field) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) fail(`manifest.${field} must be a list of file paths`);
  return value.map((v) => {
    const rel = safeRelPath(v);
    if (!rel) fail(`manifest.${field} has an unsafe path: ${v}`);
    return rel;
  });
}

const SHORTCUT_NAME_RE = /^[a-z][a-z0-9-]{0,39}$/;
const ACCEL_RE = /^[A-Za-z0-9+[\]\\,./;'`=-]{0,40}$/;

function keysField(keys, where) {
  if (keys === undefined || keys === null || keys === '') return '';
  if (typeof keys === 'string') {
    if (!ACCEL_RE.test(keys)) fail(`${where} must look like "Mod+Shift+K".`);
    return keys;
  }
  if (typeof keys === 'object' && !Array.isArray(keys)) {
    const win = keys.win === undefined ? '' : String(keys.win);
    const mac = keys.mac === undefined ? '' : String(keys.mac);
    if (!ACCEL_RE.test(win) || !ACCEL_RE.test(mac)) fail(`${where} must look like "Mod+Shift+K".`);
    return { win, mac };
  }
  return fail(`${where} must be keys like "Mod+Shift+K" or { "win": …, "mac": … }.`);
}

/** manifest.shortcuts: [{ name, label, description?, keys?, view?, after?, when? }] — actions listed in Settings → Shortcuts. */
function shortcutList(raw) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) fail('manifest.shortcuts must be a list.');
  if (raw.length > 30) fail('manifest.shortcuts can list 30 shortcuts at most.');
  const names = new Set();
  return raw.map((s, i) => {
    const name = String(s?.name || '');
    if (!SHORTCUT_NAME_RE.test(name)) fail(`manifest.shortcuts[${i}].name must be lower-case letters, digits and dashes.`);
    if (names.has(name)) fail(`manifest.shortcuts lists "${name}" twice.`);
    names.add(name);
    const label = String(s.label || '').trim();
    if (!label || label.length > 80) fail(`manifest.shortcuts[${i}].label is required (80 characters at most).`);
    const view = s.view === undefined ? '' : String(s.view);
    if (view && !/^[a-z][a-z0-9-]{0,40}$/.test(view)) fail(`manifest.shortcuts[${i}].view is not a view id.`);
    const after = String(s.after || '');
    if (after && (!view || !/^[a-z]+\.[a-zA-Z0-9.]+$/.test(after))) fail(`manifest.shortcuts[${i}].after needs a view and a built-in shortcut id such as "view.calendar".`);
    const when = s.when === undefined ? '' : String(s.when);
    if (when && (view || !/^[a-z][a-z0-9-]{0,40}$/.test(when))) fail(`manifest.shortcuts[${i}].when is the id of the one page the shortcut works on, without "view".`);
    return { name, label, description: String(s.description || '').slice(0, 200), keys: keysField(s.keys, `manifest.shortcuts[${i}].keys`), view, ...(after ? { after } : {}), ...(when ? { when } : {}) };
  });
}

/**
 * manifest.notifications: [{ id, label, description?, default? }] — the addon's own alert types. Each gets a switch in
 * Settings → Notifications (on unless default is false), and api.notify(title, body, { category: id }) follows it.
 */
function notificationList(raw) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) fail('manifest.notifications must be a list.');
  if (raw.length > 10) fail('manifest.notifications can list 10 alert types at most.');
  const ids = new Set();
  return raw.map((n, i) => {
    const id = String(n?.id || '');
    if (!SHORTCUT_NAME_RE.test(id)) fail(`manifest.notifications[${i}].id must be lower-case letters, digits and dashes.`);
    if (ids.has(id)) fail(`manifest.notifications lists "${id}" twice.`);
    ids.add(id);
    const label = String(n.label || '').trim();
    if (!label || label.length > 60) fail(`manifest.notifications[${i}].label is required (60 characters at most).`);
    return { id, label, description: String(n.description || '').trim().slice(0, 140), default: n.default !== false };
  });
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function matchesItemType(val, itemType) {
  if (itemType === 'string') return typeof val === 'string';
  if (itemType === 'number') return typeof val === 'number' && Number.isFinite(val);
  if (itemType === 'boolean') return typeof val === 'boolean';
  if (itemType === 'object') return isPlainObject(val);
  return true;
}

/**
 * Validates `card.data` against a normalized `manifest.questionTypes[i]` definition.
 * Returns `{ field, message }[]` (empty array when valid).
 */
function validateAddonCardData(qtDef, data) {
  const issues = [];
  if (!isPlainObject(data)) {
    issues.push({ field: '', message: `"${qtDef?.type || 'addon'}" requires \`data\` to be an object.` });
    return issues;
  }
  const fields = isPlainObject(qtDef?.fields) ? qtDef.fields : {};
  const allowed = Object.keys(fields);
  for (const k of Object.keys(data)) {
    if (!Object.prototype.hasOwnProperty.call(fields, k)) {
      issues.push({ field: k, message: `Unknown field "data.${k}". Allowed data fields: ${allowed.join(', ')}.` });
    }
  }
  for (const [k, def] of Object.entries(fields)) {
    const val = data[k];
    if (val === undefined || val === null) {
      if (def.required) issues.push({ field: k, message: `Missing required field "data.${k}" (${def.type}): ${def.description}` });
      continue;
    }
    if (def.type === 'string') {
      if (typeof val !== 'string' || (def.required && !val.trim())) {
        issues.push({ field: k, message: `"data.${k}" must be a ${def.required ? 'non-empty ' : ''}string.` });
      }
    } else if (def.type === 'number') {
      if (typeof val !== 'number' || !Number.isFinite(val)) {
        issues.push({ field: k, message: `"data.${k}" must be a finite number.` });
      }
    } else if (def.type === 'boolean') {
      if (typeof val !== 'boolean') {
        issues.push({ field: k, message: `"data.${k}" must be a boolean.` });
      }
    } else if (def.type === 'object') {
      if (!isPlainObject(val)) {
        issues.push({ field: k, message: `"data.${k}" must be a JSON object.` });
      }
    } else if (def.type === 'array') {
      if (!Array.isArray(val) || (def.required && val.length === 0)) {
        issues.push({ field: k, message: `"data.${k}" must be a${def.required ? ' non-empty' : 'n'} array${def.items ? ` of ${def.items}s` : ''}.` });
      } else if (def.items && val.some((el) => !matchesItemType(el, def.items))) {
        issues.push({ field: k, message: `Every item in "data.${k}" must be of type ${def.items}.` });
      }
    } else if (def.type === 'enum') {
      if (!Array.isArray(def.values) || !def.values.includes(val)) {
        issues.push({ field: k, message: `"data.${k}" must be one of: ${(def.values || []).map((v) => JSON.stringify(v)).join(', ')}.` });
      }
    }
  }
  return issues;
}

/**
 * manifest.questionTypes: [{ name, label, description, fields: { ... }, example? }] — declares Study Hub question
 * types added by this addon so PolyKit's MCP server accepts and documents them natively.
 */
function questionTypeList(raw, addonId) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) fail('manifest.questionTypes must be a list.');
  if (raw.length > MANIFEST_LIMITS.maxQuestionTypes) fail(`manifest.questionTypes can list ${MANIFEST_LIMITS.maxQuestionTypes} question types at most.`);
  const names = new Set();
  return raw.map((q, i) => {
    if (!isPlainObject(q)) fail(`manifest.questionTypes[${i}] must be an object.`);
    const name = String(q.name || '');
    if (!SHORTCUT_NAME_RE.test(name)) fail(`manifest.questionTypes[${i}].name must be lower-case letters, digits and dashes.`);
    if (names.has(name)) fail(`manifest.questionTypes lists "${name}" twice.`);
    names.add(name);
    const label = String(q.label || '').trim();
    if (!label || label.length > MANIFEST_LIMITS.maxShortcutLabelLen) fail(`manifest.questionTypes[${i}].label is required.`);
    const description = String(q.description || '').trim();
    if (!description || description.length > MANIFEST_LIMITS.maxQuestionDescLen) {
      fail(`manifest.questionTypes[${i}].description is required (${MANIFEST_LIMITS.maxQuestionDescLen} characters at most).`);
    }
    if (!isPlainObject(q.fields) || !Object.keys(q.fields).length) {
      fail(`manifest.questionTypes[${i}].fields must declare at least 1 field in card.data.`);
    }
    const fieldEntries = Object.entries(q.fields);
    if (fieldEntries.length > MANIFEST_LIMITS.maxQuestionFields) {
      fail(`manifest.questionTypes[${i}].fields can declare ${MANIFEST_LIMITS.maxQuestionFields} fields at most.`);
    }
    const fields = {};
    for (const [fk, fv] of fieldEntries) {
      if (!QUESTION_FIELD_NAME_RE.test(fk)) fail(`manifest.questionTypes[${i}].fields.${fk} must be snake_case (lower-case letters, digits, _).`);
      if (!isPlainObject(fv)) fail(`manifest.questionTypes[${i}].fields.${fk} must be an object.`);
      if (!QUESTION_FIELD_TYPES.includes(fv.type)) {
        fail(`manifest.questionTypes[${i}].fields.${fk}.type must be one of ${QUESTION_FIELD_TYPES.join(', ')}.`);
      }
      const fdesc = String(fv.description || '').trim();
      if (!fdesc || fdesc.length > MANIFEST_LIMITS.maxFieldDescLen) {
        fail(`manifest.questionTypes[${i}].fields.${fk}.description is required (${MANIFEST_LIMITS.maxFieldDescLen} characters at most).`);
      }
      const normalizedField = {
        type: fv.type,
        required: Boolean(fv.required),
        description: fdesc,
      };
      if (fv.type === 'array' && fv.items !== undefined) {
        if (!QUESTION_ARRAY_ITEM_TYPES.includes(fv.items)) {
          fail(`manifest.questionTypes[${i}].fields.${fk}.items must be one of ${QUESTION_ARRAY_ITEM_TYPES.join(', ')}.`);
        }
        normalizedField.items = fv.items;
      } else if (fv.items !== undefined) {
        fail(`manifest.questionTypes[${i}].fields.${fk}.items is only valid when type is "array".`);
      }
      if (fv.type === 'enum') {
        if (!Array.isArray(fv.values) || !fv.values.length || fv.values.length > MANIFEST_LIMITS.maxEnumValues || fv.values.some((v) => typeof v !== 'string' && !(typeof v === 'number' && Number.isFinite(v)))) {
          fail(`manifest.questionTypes[${i}].fields.${fk}.values must be a non-empty list of strings or numbers.`);
        }
        normalizedField.values = fv.values;
      } else if (fv.values !== undefined) {
        fail(`manifest.questionTypes[${i}].fields.${fk}.values is only valid when type is "enum".`);
      }
      fields[fk] = normalizedField;
    }

    const type = `${addonId}:${name}`;
    let example = null;
    if (q.example !== undefined && q.example !== null) {
      if (!isPlainObject(q.example)) fail(`manifest.questionTypes[${i}].example must be an object.`);
      const prompt = String(q.example.prompt || '').trim();
      if (!prompt) fail(`manifest.questionTypes[${i}].example.prompt is required.`);
      const dataIssues = validateAddonCardData({ type, fields }, q.example.data);
      if (dataIssues.length) {
        fail(`manifest.questionTypes[${i}].example.data is invalid: ${dataIssues[0].message}`);
      }
      example = {
        prompt,
        data: JSON.parse(JSON.stringify(q.example.data)),
        ...(typeof q.example.answer_text === 'string' && q.example.answer_text ? { answer_text: q.example.answer_text } : {}),
        ...(typeof q.example.explanation === 'string' && q.example.explanation ? { explanation: q.example.explanation } : {}),
      };
    }

    return { name, type, label, description, fields, ...(example ? { example } : {}) };
  });
}

/**
 * Why `buf` cannot be an addon's logo, or '' when it can. A square 8-bit RGB or RGBA PNG without interlacing: the only
 * form PolyKit's file-manager thumbnailers draw.
 */
function logoProblem(buf) {
  const { maxLogoKb, minLogoPx, maxLogoPx } = MANIFEST_LIMITS;
  if (!Buffer.isBuffer(buf) || buf.length < 33 || buf.toString('hex', 0, 8) !== '89504e470d0a1a0a' || buf.toString('latin1', 12, 16) !== 'IHDR') return 'is not a PNG picture';
  if (buf.length > maxLogoKb * 1024) return `is larger than ${maxLogoKb} KB`;
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  if (width !== height) return `is ${width}×${height}, not square`;
  if (width < minLogoPx || width > maxLogoPx) return `is ${width} px wide: use ${minLogoPx} to ${maxLogoPx}`;
  if (buf[24] !== 8 || (buf[25] !== 2 && buf[25] !== 6) || buf[28] !== 0) return 'must be 8-bit RGB or RGBA without interlacing';
  return '';
}

/** Validates and normalizes an addon manifest (addon.json). Throws ADDON_INVALID with a readable message. */
const CAPABILITY_NAME_RE = /^[a-z][a-zA-Z0-9._-]{1,63}$/;
/** A member as it is written: "register(provider)" or "client". Its name is what comes before "(". */
const PROVIDED_MEMBER_RE = /^[A-Za-z_$][\w$]*(\([^()\n]{0,120}\))?$/;

/**
 * manifest.provides: what other addons can use, so their authors (and AI tools) can find out without the code:
 * [{ name, in: 'app' | 'main', version, summary, members: { 'register(provider)': 'what it does' } }]. The text
 * is the author's own and is only ever shown as such.
 */
function providesList(raw) {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) fail('manifest.provides must be a list.');
  if (raw.length > MANIFEST_LIMITS.maxProvides) fail(`manifest.provides can list ${MANIFEST_LIMITS.maxProvides} capabilities at most.`);
  const max = MANIFEST_LIMITS.maxProvidesTextLen;
  const seen = new Set();
  return raw.map((p, i) => {
    const at = `manifest.provides[${i}]`;
    if (!isPlainObject(p)) fail(`${at} must be an object.`);
    const unknown = Object.keys(p).find((k) => !['name', 'in', 'version', 'summary', 'members'].includes(k));
    if (unknown) fail(`${at}.${unknown} is not a field of "provides".`);
    const name = String(p.name || '');
    if (!CAPABILITY_NAME_RE.test(name)) fail(`${at}.name must be a capability name, like "myuni.records".`);
    if (p.in !== 'app' && p.in !== 'main') fail(`${at}.in must be "app" or "main".`);
    if (seen.has(`${p.in} ${name}`)) fail(`manifest.provides lists "${name}" twice for "${p.in}".`);
    seen.add(`${p.in} ${name}`);
    const version = String(p.version === undefined ? '1' : p.version);
    if (!/^\d{1,4}(\.\d{1,4}){0,2}$/.test(version)) fail(`${at}.version must look like 1 or 1.2.0.`);
    const summary = String(p.summary || '').trim();
    if (!summary || summary.length > max) fail(`${at}.summary is required (${max} characters at most).`);
    const entries = isPlainObject(p.members) ? Object.entries(p.members) : [];
    if (!entries.length || entries.length > MANIFEST_LIMITS.maxProvidedMembers) {
      fail(`${at}.members must list 1 to ${MANIFEST_LIMITS.maxProvidedMembers} members, like { "register(provider)": "what it does" }.`);
    }
    const members = {};
    for (const [key, text] of entries) {
      if (!PROVIDED_MEMBER_RE.test(key)) fail(`${at}.members: "${key.slice(0, 80)}" must look like "name" or "name(args)".`);
      const about = typeof text === 'string' ? text.trim() : '';
      if (!about || about.length > max) fail(`${at}.members.${key} needs a description (${max} characters at most).`);
      members[key] = about;
    }
    return { name, in: p.in, version, summary, members };
  });
}

function normalizeManifest(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('The addon has no manifest.');
  const id = String(raw.id || '');
  if (!ADDON_ID_RE.test(id)) fail('manifest.id must be 2–40 lowercase letters, digits or dashes, starting with a letter.');
  const name = String(raw.name || '').trim();
  if (!name || name.length > 60) fail('manifest.name is required (60 characters at most).');
  const version = String(raw.version || '');
  if (!VERSION_RE.test(version)) fail('manifest.version must look like 1.0.0.');
  const out = {
    id,
    name,
    version,
    description: String(raw.description || '').slice(0, 300),
    author: String(raw.author || '').slice(0, 100),
    homepage: /^https:\/\//i.test(String(raw.homepage || '')) ? String(raw.homepage) : '',
    polykit: raw.polykit ? String(raw.polykit) : '',
    main: raw.main ? safeRelPath(raw.main) || fail('manifest.main has an unsafe path.') : '',
    mcp: raw.mcp ? safeRelPath(raw.mcp) || fail('manifest.mcp has an unsafe path.') : '',
    renderer: {
      scripts: stringList(raw.renderer?.scripts, 'renderer.scripts'),
      styles: stringList(raw.renderer?.styles, 'renderer.styles'),
    },
  };
  const requires = requiresField(raw.requires);
  if (requires) out.requires = requires;
  // Scripts and styles for PolyKit's own separate windows (the desktop Kip and the Kip panel).
  out.windows = {};
  const rawWindows = raw.windows && typeof raw.windows === 'object' ? raw.windows : {};
  for (const name of Object.keys(rawWindows)) {
    if (!ADDON_WINDOWS.includes(name)) fail(`manifest.windows: "${name}" is not a PolyKit window (${ADDON_WINDOWS.join(', ')}).`);
    out.windows[name] = {
      scripts: stringList(rawWindows[name]?.scripts, `windows.${name}.scripts`),
      styles: stringList(rawWindows[name]?.styles, `windows.${name}.styles`),
    };
  }
  out.shortcuts = shortcutList(raw.shortcuts);
  out.notifications = notificationList(raw.notifications);
  out.questionTypes = questionTypeList(raw.questionTypes, id);
  const provides = providesList(raw.provides);
  if (provides.length) out.provides = provides;
  if (raw.logo !== undefined && raw.logo !== '') {
    out.logo = safeRelPath(raw.logo) || fail('manifest.logo has an unsafe path.');
    if (!/\.png$/i.test(out.logo)) fail('manifest.logo must be a .png file.');
  }
  const windowFiles = (kind) => Object.values(out.windows).flatMap((w) => w[kind]);
  for (const rel of [out.main, out.mcp, ...out.renderer.scripts, ...windowFiles('scripts')]) {
    if (rel && !/\.(c?js)$/.test(rel)) fail(`${rel} must be a .js file.`);
  }
  for (const rel of [...out.renderer.styles, ...windowFiles('styles')]) {
    if (!rel.endsWith('.css')) fail(`${rel} must be a .css file.`);
  }
  return out;
}

/** Reads a .pkaddon buffer → { manifest, files: Map<rel, Buffer> }. */
function parsePackage(buffer, { appVersion = '0.0.0', platform = null } = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) fail('The file is empty.');
  if (buffer.length > MAX_PACKAGE_BYTES) fail(`The addon file is larger than ${MANIFEST_LIMITS.maxPackageMb} MB.`);
  let json;
  try {
    json = JSON.parse(zlib.gunzipSync(buffer, { maxOutputLength: MAX_UNPACKED_BYTES * 2 }).toString('utf8'));
  } catch {
    fail('This is not a PolyKit addon file (.pkaddon).');
  }
  if (!json || json.format !== FORMAT) fail('This is not a PolyKit addon file (.pkaddon).');
  if (Number(json.formatVersion) !== FORMAT_VERSION) fail('This addon was made for a different version of PolyKit.');
  const manifest = normalizeManifest(json.manifest);
  const unmet = unmetRequirement(manifest, { appVersion, platform });
  if (unmet) fail(`${manifest.name}: ${unmet}`);
  const entries = json.files && typeof json.files === 'object' ? Object.entries(json.files) : [];
  if (entries.length > MAX_FILES) fail('The addon has too many files.');
  const files = new Map();
  let total = 0;
  for (const [p, entry] of entries) {
    const rel = safeRelPath(p);
    if (!rel) fail(`The addon has an unsafe file path: ${p}`);
    if (rel === 'addon.json') continue; // written from the checked manifest
    if (!entry || typeof entry.data !== 'string') fail(`${rel} has no content.`);
    const buf = entry.encoding === 'base64' ? Buffer.from(entry.data, 'base64') : Buffer.from(entry.data, 'utf8');
    total += buf.length;
    if (total > MAX_UNPACKED_BYTES) fail(`The addon is larger than ${MANIFEST_LIMITS.maxUnpackedMb} MB unpacked.`);
    files.set(rel, buf);
  }
  const windowFiles = Object.values(manifest.windows || {}).flatMap((w) => [...w.scripts, ...w.styles]);
  for (const rel of [manifest.main, manifest.mcp, ...manifest.renderer.scripts, ...manifest.renderer.styles, ...windowFiles]) {
    if (rel && !files.has(rel)) fail(`The manifest names ${rel}, but the addon does not include it.`);
  }
  if (manifest.logo) {
    if (!files.has(manifest.logo)) fail(`The manifest names ${manifest.logo}, but the addon does not include it.`);
    const problem = logoProblem(files.get(manifest.logo));
    if (problem) fail(`${manifest.logo} ${problem}.`);
  }
  return { manifest, files };
}

function walk(dir, base = dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name.startsWith('.') || ent.name === 'node_modules') continue;
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(abs, base, out);
    else if (ent.isFile()) out.push(path.relative(base, abs).split(path.sep).join('/'));
  }
  return out;
}

/** Builds a .pkaddon buffer from a folder that holds addon.json. `include` limits the files (default: all). */
function buildPackage(folder, { include = null } = {}) {
  const manifestPath = path.join(folder, 'addon.json');
  if (!fs.existsSync(manifestPath)) fail(`${folder} has no addon.json.`);
  const manifest = normalizeManifest(JSON.parse(fs.readFileSync(manifestPath, 'utf8')));
  const rels = (include || walk(folder)).map((p) => safeRelPath(p) || fail(`Unsafe path: ${p}`));
  const files = {};
  for (const rel of rels.sort()) {
    if (rel === 'addon.json') continue;
    const buf = fs.readFileSync(path.join(folder, rel));
    files[rel] = TEXT_EXT.has(path.extname(rel).toLowerCase())
      ? { encoding: 'utf8', data: buf.toString('utf8') }
      : { encoding: 'base64', data: buf.toString('base64') };
  }
  const payload = { format: FORMAT, formatVersion: FORMAT_VERSION, manifest, files };
  return zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'), { level: 9 });
}

/** Writes a parsed package into `targetDir` (replacing it safely). */
function extractPackage({ manifest, files }, targetDir) {
  const tmp = `${targetDir}.installing`;
  const backup = `${targetDir}.replacing`;
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(backup, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  for (const [rel, buf] of files) {
    const abs = path.join(tmp, ...rel.split('/'));
    if (!abs.startsWith(tmp + path.sep)) fail(`Unsafe path: ${rel}`);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, buf);
  }
  fs.writeFileSync(path.join(tmp, 'addon.json'), JSON.stringify(manifest, null, 2));
  const hadOld = fs.existsSync(targetDir);
  if (hadOld) renameWithRetry(targetDir, backup);
  try {
    renameWithRetry(tmp, targetDir);
  } catch (err) {
    if (hadOld && fs.existsSync(backup) && !fs.existsSync(targetDir)) {
      try { renameWithRetry(backup, targetDir); } catch { /* best-effort restore */ }
    }
    throw err;
  }
  if (hadOld) fs.rmSync(backup, { recursive: true, force: true });
}

module.exports = {
  ADDON_WINDOWS,
  FORMAT,
  FORMAT_VERSION,
  ADDON_ID_RE,
  FILE_PATH_RE,
  VERSION_RE,
  SHORTCUT_NAME_RE,
  ACCEL_RE,
  MAX_PACKAGE_BYTES,
  MAX_UNPACKED_BYTES,
  MAX_FILES,
  MANIFEST_LIMITS,
  KNOWN_FIELDS,
  SHORTCUT_FIELDS,
  QUESTION_FIELD_TYPES,
  QUESTION_ARRAY_ITEM_TYPES,
  QUESTION_FIELD_NAME_RE,
  validateAddonCardData,
  logoProblem,
  normalizeManifest,
  parsePackage,
  buildPackage,
  extractPackage,
  safeRelPath,
  compareVersions,
  satisfiesPolykitVersion,
  unmetRequirement,
};
