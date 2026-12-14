'use strict';

// Light JavaScript reading for the checker: blank out comments and strings (keeping positions), find the
// addon's API roots, and list every member chain used on them. No parser dependency, on purpose.

/**
 * Returns `code` with comments and string/template/regex contents replaced by spaces (newlines kept), so
 * that searches only see real code. Template `${ … }` expressions stay as code.
 */
function blank(src) {
  return blankWithMask(src).code;
}

/** blank() plus a mask: mask[i] is 1 inside string or template text, 2 inside comments, 0 in code. */
function blankWithMask(src) {
  const out = src.split('');
  const mask = new Uint8Array(src.length);
  const n = src.length;
  let i = 0;
  const stack = []; // template nesting: brace depth per open `${`
  let braceDepth = 0;
  let lastSig = ''; // last significant code character (for regex detection)
  let lastWord = '';
  let kind = 1;
  const clear = (from, to) => {
    for (let k = from; k < to; k += 1) {
      mask[k] = kind;
      if (out[k] !== '\n' && out[k] !== '\r') out[k] = ' ';
    }
  };
  const regexAllowed = () => !lastSig || '(,=:[!&|?{};+-*%<>~^'.includes(lastSig) || ['return', 'typeof', 'case', 'in', 'of', 'delete', 'void', 'throw', 'new', 'yield', 'await'].includes(lastWord);

  function readTemplate(start) {
    // start: index just after the opening backtick (or after a closing `}` of an expression)
    let k = start;
    while (k < n) {
      const c = src[k];
      if (c === '\\') { k += 2; continue; }
      if (c === '`') { clear(start, k); return { end: k + 1, open: false }; }
      if (c === '$' && src[k + 1] === '{') { clear(start, k); return { end: k + 2, open: true }; }
      k += 1;
    }
    clear(start, n);
    return { end: n, open: false };
  }

  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (c === '/' && d === '/') {
      const e = src.indexOf('\n', i);
      const end = e === -1 ? n : e;
      kind = 2;
      clear(i, end);
      kind = 1;
      i = end;
      continue;
    }
    if (c === '/' && d === '*') {
      const e = src.indexOf('*/', i + 2);
      const end = e === -1 ? n : e + 2;
      kind = 2;
      clear(i, end);
      kind = 1;
      i = end;
      continue;
    }
    if (c === '\'' || c === '"') {
      let k = i + 1;
      while (k < n && src[k] !== c && src[k] !== '\n') k += src[k] === '\\' ? 2 : 1;
      clear(i + 1, k);
      i = k + 1;
      lastSig = c;
      lastWord = '';
      continue;
    }
    if (c === '`') {
      const r = readTemplate(i + 1);
      if (r.open) stack.push(braceDepth);
      i = r.end;
      lastSig = r.open ? '{' : '`';
      lastWord = '';
      continue;
    }
    if (c === '}' && stack.length && stack[stack.length - 1] === braceDepth) {
      stack.pop();
      const r = readTemplate(i + 1);
      if (r.open) stack.push(braceDepth);
      i = r.end;
      lastSig = r.open ? '{' : '`';
      continue;
    }
    if (c === '/' && regexAllowed()) {
      let k = i + 1;
      let inClass = false;
      while (k < n && src[k] !== '\n') {
        if (src[k] === '\\') { k += 2; continue; }
        if (src[k] === '[') inClass = true;
        else if (src[k] === ']') inClass = false;
        else if (src[k] === '/' && !inClass) break;
        k += 1;
      }
      if (src[k] === '/') {
        clear(i + 1, k);
        i = k + 1;
        while (/[a-z]/i.test(src[i] || '')) i += 1;
        lastSig = '/';
        lastWord = '';
        continue;
      }
    }
    if (c === '{') braceDepth += 1;
    if (c === '}') braceDepth -= 1;
    if (/[A-Za-z_$]/.test(c)) {
      let k = i;
      while (k < n && /[\w$]/.test(src[k])) k += 1;
      lastWord = src.slice(i, k);
      lastSig = 'a';
      i = k;
      continue;
    }
    if (!/\s/.test(c)) {
      lastSig = c;
      lastWord = '';
    }
    i += 1;
  }
  return { code: out.join(''), mask };
}

/** index → { line, column } (1-based). */
function locator(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i += 1) if (text[i] === '\n') starts.push(i + 1);
  return (index) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid] <= index) lo = mid;
      else hi = mid - 1;
    }
    return { line: lo + 1, column: index - starts[lo] + 1 };
  };
}

const IDENT = '[A-Za-z_$][\\w$]*';

/** Names bound by a parameter list text: "api", "{ ipc, moodle: m }", "(api, x)". Returns [{ name, member }]. */
function paramNames(text) {
  const t = String(text || '').trim().replace(/^\(|\)$/g, '').trim();
  if (!t) return [];
  if (t.startsWith('{')) {
    const inner = t.replace(/^\{|\}[\s\S]*$/g, '');
    return inner.split(',').map((p) => p.trim()).filter(Boolean).map((p) => {
      const m = p.match(new RegExp(`^(${IDENT})\\s*(?::\\s*(${IDENT}))?`));
      return m ? { name: m[2] || m[1], member: m[1] } : null;
    }).filter(Boolean);
  }
  const first = t.split(',')[0].trim().replace(/=.*$/, '').trim();
  return new RegExp(`^${IDENT}$`).test(first) ? [{ name: first, member: null }] : [];
}

/** Finds the parameter text of the function passed or assigned at `index` (the text right after it). */
function functionParamsAt(code, index) {
  const rest = code.slice(index, index + 300);
  let m = rest.match(/^\s*(?:async\s+)?function\s*[\w$]*\s*\(([^)]*)\)/);
  if (m) return m[1];
  m = rest.match(/^\s*(?:async\s*)?\(([^)]*)\)\s*=>/);
  if (m) return m[1];
  m = rest.match(new RegExp(`^\\s*(?:async\\s+)?(${IDENT})\\s*=>`));
  if (m) return m[1];
  return null;
}

/**
 * The addon's API roots in a file, by context: { roots: Map<name, prefix> } where prefix is "api" (or
 * "opts" in the MCP module) or a deeper path for destructured members.
 */
function findRoots(code, ctx) {
  const base = ctx === 'mcp' ? 'opts' : 'api';
  const roots = new Map();
  const add = (params) => {
    for (const p of paramNames(params)) roots.set(p.name, p.member ? `${base}.${p.member}` : base);
  };
  const patterns = {
    main: [/exports\.activate\s*=/g, /\bactivate\s*:/g, /(?:^|[\s{,;])(?:async\s+)?activate\s*(?=\()/g, /function\s+activate\s*(?=\()/g],
    app: [/PolyKitAddons\s*\.\s*register\s*\(\s*['"`][^'"`]*['"`]\s*,/g],
    window: [/PolyKitAddonWindow\s*\.\s*register\s*\(\s*['"`][^'"`]*['"`]\s*,/g],
    mcp: [/exports\.register\s*=/g, /\bregister\s*:/g, /(?:^|[\s{,;])register\s*(?=\()/g, /function\s+register\s*(?=\()/g],
  }[ctx] || [];
  for (const re of patterns) {
    for (const m of code.matchAll(re)) {
      const at = m.index + m[0].length;
      const params = functionParamsAt(code, at) ?? (code.slice(at).match(/^\s*\(([^)]*)\)/) || [])[1];
      if (params != null) add(params);
    }
  }
  if (ctx !== 'mcp' && !roots.size) roots.set('api', base);
  if (ctx !== 'mcp' && !roots.has('api')) roots.set('api', base); // helpers that take `api` as a parameter
  // Aliases: const { views, toast } = api;  const v = api.views;
  for (let pass = 0; pass < 2; pass += 1) {
    for (const [name, prefix] of [...roots]) {
      const esc = name.replace(/\$/g, '\\$');
      for (const m of code.matchAll(new RegExp(`(?:const|let|var)\\s*\\{([^}=]*)\\}\\s*=\\s*${esc}((?:\\s*\\??\\.\\s*${IDENT})*)\\s*[;\\n]`, 'g'))) {
        const deeper = `${prefix}${m[2].replace(/[\s?]/g, '')}`;
        for (const p of paramNames(`{${m[1]}}`)) if (!roots.has(p.name)) roots.set(p.name, `${deeper}.${p.member}`);
      }
      for (const m of code.matchAll(new RegExp(`(?:const|let|var)\\s+(${IDENT})\\s*=\\s*${esc}((?:\\s*\\??\\.\\s*${IDENT})+)\\s*[;\\n]`, 'g'))) {
        if (!roots.has(m[1])) roots.set(m[1], `${prefix}${m[2].replace(/[\s?]/g, '')}`);
      }
    }
  }
  return roots;
}

/** Every member chain used on a root: [{ chain: "api.views.add", index }]. */
function memberChains(code, roots) {
  const out = [];
  for (const [name, prefix] of roots) {
    const esc = name.replace(/\$/g, '\\$');
    const re = new RegExp(`(?<![\\w$.])${esc}((?:\\s*\\??\\.\\s*${IDENT})+)`, 'g');
    for (const m of code.matchAll(re)) {
      // Skip declarations like `const api = …` shadowing? Accept: rare.
      out.push({ chain: `${prefix}${m[1].replace(/[\s?]/g, '')}`, index: m.index, length: m[0].length });
    }
  }
  return out;
}

/** String literal (single, double or plain template) at `index` in the original source, after optional spaces. */
function stringAt(src, index) {
  const m = src.slice(index, index + 400).match(/^\s*(['"`])((?:\\.|(?!\1)[^\\$])*)\1/);
  return m ? m[2] : null;
}

/** Calls of a member chain (e.g. "api.ipc.handle") whose first argument is a string: [{ name, index }]. */
function stringCalls(src, code, chains, wanted) {
  const out = [];
  for (const c of chains) {
    if (c.chain !== wanted) continue;
    const after = c.index + c.length;
    const paren = code.slice(after).match(/^\s*\(/);
    if (!paren) continue;
    const name = stringAt(src, after + paren[0].length);
    out.push({ name, index: c.index });
  }
  return out;
}

module.exports = { blank, blankWithMask, locator, findRoots, memberChains, stringAt, stringCalls, paramNames, functionParamsAt };
