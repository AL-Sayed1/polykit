'use strict';

// A small fake DOM for the addon test harness: enough HTML parsing and selectors to run addon scripts outside
// PolyKit and catch real bugs (a querySelector that finds nothing, a listener on null, a missing data-role).
// It does no layout or styling. For how things look, run the addon in PolyKit with `pkaddon dev`.

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

class Event {
  constructor(type, init = {}) {
    this.type = type;
    this.bubbles = Boolean(init.bubbles);
    this.detail = init.detail;
    this.defaultPrevented = false;
    this.target = null;
    this.currentTarget = null;
    this.key = init.key;
    this._stop = false;
  }
  preventDefault() { this.defaultPrevented = true; }
  stopPropagation() { this._stop = true; }
  stopImmediatePropagation() { this._stop = true; }
}
class CustomEvent extends Event {}

class Node {
  constructor(doc) {
    this.ownerDocument = doc;
    this.parentNode = null;
    this.childNodes = [];
    this._listeners = new Map();
  }
  get parentElement() { return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null; }
  get firstChild() { return this.childNodes[0] || null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  get nextSibling() { const p = this.parentNode; return p ? p.childNodes[p.childNodes.indexOf(this) + 1] || null : null; }
  get previousSibling() { const p = this.parentNode; return p ? p.childNodes[p.childNodes.indexOf(this) - 1] || null : null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument; }
  addEventListener(type, fn, opts) {
    if (typeof fn !== 'function' && !(fn && typeof fn.handleEvent === 'function')) return;
    if (!this._listeners.has(type)) this._listeners.set(type, []);
    const entry = { fn, once: Boolean(opts && opts.once) };
    this._listeners.get(type).push(entry);
    const signal = opts && opts.signal;
    if (signal && typeof signal.addEventListener === 'function') signal.addEventListener('abort', () => this.removeEventListener(type, fn));
  }
  removeEventListener(type, fn) {
    const list = this._listeners.get(type);
    if (list) this._listeners.set(type, list.filter((e) => e.fn !== fn));
  }
  dispatchEvent(evt) {
    evt.target = evt.target || this;
    let node = this;
    while (node) {
      evt.currentTarget = node;
      for (const e of [...(node._listeners.get(evt.type) || [])]) {
        if (e.once) node.removeEventListener(evt.type, e.fn);
        // As in a browser, a listener that throws (or rejects) is reported, and the others still run.
        const report = (err) => (this.ownerDocument && this.ownerDocument.onListenerError ? this.ownerDocument.onListenerError(evt.type, err) : console.error(err));
        try {
          const r = typeof e.fn === 'function' ? e.fn.call(node, evt) : e.fn.handleEvent(evt);
          if (r && typeof r.then === 'function') {
            const p = Promise.resolve(r).catch(report);
            if (this.ownerDocument && this.ownerDocument.onListenerPromise) this.ownerDocument.onListenerPromise(p);
          }
        } catch (err) {
          report(err);
        }
      }
      if (!evt.bubbles || evt._stop) break;
      node = node.parentNode;
    }
    return !evt.defaultPrevented;
  }
  appendChild(child) {
    if (child instanceof Fragment) { for (const c of [...child.childNodes]) this.appendChild(c); return child; }
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }
  insertBefore(child, ref) {
    if (!ref) return this.appendChild(child);
    if (child instanceof Fragment) { for (const c of [...child.childNodes]) this.insertBefore(c, ref); return child; }
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    const i = this.childNodes.indexOf(ref);
    this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, child);
    return child;
  }
  removeChild(child) {
    const i = this.childNodes.indexOf(child);
    if (i >= 0) this.childNodes.splice(i, 1);
    child.parentNode = null;
    return child;
  }
  replaceChild(next, old) { this.insertBefore(next, old); return this.removeChild(old); }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  contains(n) { while (n) { if (n === this) return true; n = n.parentNode; } return false; }
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(v) { this.childNodes.forEach((c) => { c.parentNode = null; }); this.childNodes = []; if (v !== '' && v != null) this.appendChild(this.ownerDocument.createTextNode(String(v))); }
  cloneNode(deep) {
    const c = this.nodeType === 3 ? this.ownerDocument.createTextNode(this.data) : this.nodeType === 11 ? this.ownerDocument.createDocumentFragment() : this.ownerDocument.createElement(this.tagName);
    if (this.nodeType === 1) { for (const [k, v] of this._attrs) c.setAttribute(k, v); }
    if (deep) for (const ch of this.childNodes) c.appendChild(ch.cloneNode(true));
    return c;
  }
}

class Text extends Node {
  constructor(doc, data) { super(doc); this.nodeType = 3; this.data = String(data); this.nodeName = '#text'; }
  get textContent() { return this.data; }
  set textContent(v) { this.data = String(v); }
  get nodeValue() { return this.data; }
}

class Fragment extends Node {
  constructor(doc) { super(doc); this.nodeType = 11; this.nodeName = '#document-fragment'; }
}
Object.assign(Fragment.prototype, {});

const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const kebab = (s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const escText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s) => escText(s).replace(/"/g, '&quot;');
const decode = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');

class Element extends Node {
  constructor(doc, tag) {
    super(doc);
    this.nodeType = 1;
    this.tagName = String(tag).toUpperCase();
    this.nodeName = this.tagName;
    this.localName = String(tag).toLowerCase();
    this._attrs = new Map();
    this.style = new Proxy({ setProperty(k, v) { this[k] = v; }, removeProperty(k) { delete this[k]; }, getPropertyValue(k) { return this[k] || ''; } }, {});
    this.value = '';
    this.checked = false;
    this.disabled = false;
    this.hidden = false;
    const el = this;
    this.dataset = new Proxy({}, {
      get: (_, k) => (typeof k === 'string' ? el.getAttribute(`data-${kebab(k)}`) ?? undefined : undefined),
      set: (_, k, v) => { el.setAttribute(`data-${kebab(String(k))}`, String(v)); return true; },
      deleteProperty: (_, k) => { el.removeAttribute(`data-${kebab(String(k))}`); return true; },
      has: (_, k) => el.hasAttribute(`data-${kebab(String(k))}`),
      ownKeys: () => [...el._attrs.keys()].filter((a) => a.startsWith('data-')).map((a) => camel(a.slice(5))),
      getOwnPropertyDescriptor: (_, k) => (el.hasAttribute(`data-${kebab(String(k))}`) ? { enumerable: true, configurable: true, value: el.getAttribute(`data-${kebab(String(k))}`) } : undefined),
    });
    this.classList = {
      add: (...c) => { const s = new Set(this.className.split(/\s+/).filter(Boolean)); c.forEach((x) => s.add(x)); this.className = [...s].join(' '); },
      remove: (...c) => { this.className = this.className.split(/\s+/).filter((x) => x && !c.includes(x)).join(' '); },
      toggle: (c, force) => { const has = this.classList.contains(c); const want = force === undefined ? !has : Boolean(force); if (want) this.classList.add(c); else this.classList.remove(c); return want; },
      contains: (c) => this.className.split(/\s+/).includes(c),
      replace: (a, b) => { if (this.classList.contains(a)) { this.classList.remove(a); this.classList.add(b); } },
      get length() { return el.className.split(/\s+/).filter(Boolean).length; },
    };
  }
  get id() { return this.getAttribute('id') || ''; }
  set id(v) { this.setAttribute('id', v); }
  get className() { return this.getAttribute('class') || ''; }
  set className(v) { this.setAttribute('class', v); }
  get title() { return this.getAttribute('title') || ''; }
  set title(v) { this.setAttribute('title', v); }
  get type() { return this.getAttribute('type') || (this.localName === 'button' ? 'submit' : this.localName === 'input' ? 'text' : ''); }
  set type(v) { this.setAttribute('type', v); }
  get href() { return this.getAttribute('href') || ''; }
  set href(v) { this.setAttribute('href', v); }
  get src() { return this.getAttribute('src') || ''; }
  set src(v) { this.setAttribute('src', v); }
  get name() { return this.getAttribute('name') || ''; }
  set name(v) { this.setAttribute('name', v); }
  get placeholder() { return this.getAttribute('placeholder') || ''; }
  set placeholder(v) { this.setAttribute('placeholder', v); }
  get children() { return this.childNodes.filter((c) => c.nodeType === 1); }
  get firstElementChild() { return this.children[0] || null; }
  get lastElementChild() { const c = this.children; return c[c.length - 1] || null; }
  get childElementCount() { return this.children.length; }
  get nextElementSibling() { const p = this.parentNode; if (!p) return null; const s = p.childNodes.filter((c) => c.nodeType === 1); return s[s.indexOf(this) + 1] || null; }
  get previousElementSibling() { const p = this.parentNode; if (!p) return null; const s = p.childNodes.filter((c) => c.nodeType === 1); return s[s.indexOf(this) - 1] || null; }
  get options() { return this.querySelectorAll('option'); }
  get selectedIndex() { return Math.max(0, this.options.findIndex((o) => o.value === this.value)); }
  setAttribute(k, v) {
    const key = String(k).toLowerCase();
    this._attrs.set(key, String(v));
    if (key === 'value') this.value = String(v);
    if (key === 'checked') this.checked = true;
    if (key === 'disabled') this.disabled = true;
    if (key === 'hidden') this.hidden = true;
  }
  getAttribute(k) { const v = this._attrs.get(String(k).toLowerCase()); return v === undefined ? null : v; }
  hasAttribute(k) { return this._attrs.has(String(k).toLowerCase()); }
  removeAttribute(k) { this._attrs.delete(String(k).toLowerCase()); if (k === 'hidden') this.hidden = false; }
  toggleAttribute(k, force) { const has = this.hasAttribute(k); const want = force === undefined ? !has : Boolean(force); if (want) this.setAttribute(k, ''); else this.removeAttribute(k); return want; }
  getAttributeNames() { return [...this._attrs.keys()]; }
  get attributes() { return [...this._attrs].map(([name, value]) => ({ name, value })); }
  append(...nodes) { for (const n of nodes) this.appendChild(typeof n === 'string' ? this.ownerDocument.createTextNode(n) : n); }
  prepend(...nodes) { const first = this.firstChild; for (const n of nodes) this.insertBefore(typeof n === 'string' ? this.ownerDocument.createTextNode(n) : n, first); }
  before(...nodes) { for (const n of nodes) this.parentNode && this.parentNode.insertBefore(typeof n === 'string' ? this.ownerDocument.createTextNode(n) : n, this); }
  after(...nodes) { const next = this.nextSibling; for (const n of nodes) this.parentNode && this.parentNode.insertBefore(typeof n === 'string' ? this.ownerDocument.createTextNode(n) : n, next); }
  replaceWith(...nodes) { const p = this.parentNode; if (!p) return; for (const n of nodes) p.insertBefore(typeof n === 'string' ? this.ownerDocument.createTextNode(n) : n, this); p.removeChild(this); }
  replaceChildren(...nodes) { this.textContent = ''; this.append(...nodes); }
  get innerHTML() { return this.childNodes.map(serialize).join(''); }
  set innerHTML(html) { this.textContent = ''; for (const n of parseHtml(this.ownerDocument, String(html ?? ''))) this.appendChild(n); }
  get outerHTML() { return serialize(this); }
  get innerText() { return this.textContent; }
  set innerText(v) { this.textContent = v; }
  insertAdjacentHTML(pos, html) {
    const nodes = parseHtml(this.ownerDocument, String(html));
    const p = String(pos).toLowerCase();
    if (p === 'beforeend') nodes.forEach((n) => this.appendChild(n));
    else if (p === 'afterbegin') { const f = this.firstChild; nodes.forEach((n) => this.insertBefore(n, f)); }
    else if (p === 'beforebegin') nodes.forEach((n) => this.before(n));
    else if (p === 'afterend') nodes.reverse().forEach((n) => this.after(n));
  }
  insertAdjacentElement(pos, el) { this.insertAdjacentHTML(pos, ''); const p = String(pos).toLowerCase(); if (p === 'beforeend') this.appendChild(el); else if (p === 'afterbegin') this.prepend(el); else if (p === 'beforebegin') this.before(el); else this.after(el); return el; }
  matches(sel) { return matches(this, sel); }
  closest(sel) { let n = this; while (n && n.nodeType === 1) { if (matches(n, sel)) return n; n = n.parentNode; } return null; }
  querySelectorAll(sel) { const out = []; walk(this, (n) => { if (n !== this && matches(n, sel, this)) out.push(n); }); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  getElementsByClassName(c) { return this.querySelectorAll(`.${c}`); }
  getElementsByTagName(t) { return this.querySelectorAll(t); }
  click() { if (!this.disabled) this.dispatchEvent(new Event('click', { bubbles: true })); }
  focus() { this.ownerDocument.activeElement = this; }
  blur() {}
  select() {}
  setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; }
  scrollIntoView() {}
  scrollTo() {}
  getBoundingClientRect() { return { x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 40, width: 100, height: 40 }; }
  get offsetWidth() { return 100; }
  get offsetHeight() { return 40; }
  get clientWidth() { return 100; }
  get clientHeight() { return 40; }
  animate() { return { finished: Promise.resolve(), cancel() {}, onfinish: null }; }
  attachShadow() { const f = new Fragment(this.ownerDocument); f.innerHTML = ''; return f; }
}
// Fragments share the element's query and HTML helpers.
for (const k of ['querySelector', 'querySelectorAll', 'append', 'prepend', 'replaceChildren', 'getElementsByClassName']) Fragment.prototype[k] = Element.prototype[k];
Object.defineProperty(Fragment.prototype, 'innerHTML', Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML'));
Object.defineProperty(Fragment.prototype, 'children', Object.getOwnPropertyDescriptor(Element.prototype, 'children'));
Object.defineProperty(Fragment.prototype, 'firstElementChild', Object.getOwnPropertyDescriptor(Element.prototype, 'firstElementChild'));

function walk(node, fn) {
  for (const c of node.childNodes) {
    if (c.nodeType === 1) { fn(c); walk(c, fn); }
    else if (c.nodeType === 11) walk(c, fn);
  }
}

function serialize(n) {
  if (n.nodeType === 3) return escText(n.data);
  if (n.nodeType === 11) return n.childNodes.map(serialize).join('');
  const attrs = [...n._attrs].map(([k, v]) => (v === '' ? ` ${k}` : ` ${k}="${escAttr(v)}"`)).join('');
  if (VOID.has(n.localName)) return `<${n.localName}${attrs}>`;
  return `<${n.localName}${attrs}>${n.childNodes.map(serialize).join('')}</${n.localName}>`;
}

function parseHtml(doc, html) {
  const root = new Fragment(doc);
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+|<)/g;
  let m;
  const top = () => stack[stack.length - 1];
  while ((m = re.exec(html))) {
    if (m[0].startsWith('<!--')) continue;
    if (m[1]) {
      const tag = m[1].toLowerCase();
      for (let i = stack.length - 1; i > 0; i -= 1) {
        if (stack[i].localName === tag) { stack.length = i; break; }
      }
      continue;
    }
    if (m[2]) {
      const el = doc.createElement(m[2]);
      for (const a of (m[3] || '').matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
        el.setAttribute(a[1], decode(a[2] ?? a[3] ?? a[4] ?? ''));
      }
      top().appendChild(el);
      if (!VOID.has(el.localName) && !m[4]) stack.push(el);
      if (/^(script|style|textarea|title)$/.test(el.localName)) {
        const end = html.indexOf(`</${el.localName}`, re.lastIndex);
        const raw = html.slice(re.lastIndex, end < 0 ? html.length : end);
        if (raw) el.appendChild(doc.createTextNode(el.localName === 'textarea' || el.localName === 'title' ? decode(raw) : raw));
        if (el.localName === 'textarea') el.value = decode(raw);
        re.lastIndex = end < 0 ? html.length : end;
      }
      continue;
    }
    if (m[5]) top().appendChild(doc.createTextNode(decode(m[5])));
  }
  return [...root.childNodes];
}

// ---------------------------------------------------------------- selectors

function splitTop(sel, ch) {
  const out = [];
  let depth = 0; let quote = ''; let cur = '';
  for (const c of sel) {
    if (quote) { cur += c; if (c === quote) quote = ''; continue; }
    if (c === '"' || c === '\'') { quote = c; cur += c; continue; }
    if (c === '[' || c === '(') depth += 1;
    if (c === ']' || c === ')') depth -= 1;
    if (depth === 0 && c === ch) { out.push(cur); cur = ''; continue; }
    cur += c;
  }
  out.push(cur);
  return out;
}

function parseCompound(s) {
  const parts = [];
  const re = /^(\*|[a-zA-Z][\w-]*)|\.((?:\\.|[\w-])+)|#((?:\\.|[\w-])+)|\[\s*([\w:-]+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]+)))?\s*\]|:([\w-]+)(?:\(([^)]*)\))?/g;
  let m;
  let pos = 0;
  while ((m = re.exec(s))) {
    if (m.index !== pos) return null;
    pos = re.lastIndex;
    if (m[1]) parts.push({ t: 'tag', v: m[1].toLowerCase() });
    else if (m[2]) parts.push({ t: 'class', v: m[2].replace(/\\/g, '') });
    else if (m[3]) parts.push({ t: 'id', v: m[3].replace(/\\/g, '') });
    else if (m[4]) parts.push({ t: 'attr', k: m[4].toLowerCase(), op: m[5], v: m[6] ?? m[7] ?? m[8] });
    else if (m[9]) parts.push({ t: 'pseudo', v: m[9], arg: m[10] });
    re.lastIndex = pos;
    if (pos >= s.length) break;
  }
  return pos === s.length ? parts : null;
}

function matchCompound(el, parts) {
  for (const p of parts) {
    if (p.t === 'tag' && p.v !== '*' && el.localName !== p.v) return false;
    if (p.t === 'class' && !el.classList.contains(p.v)) return false;
    if (p.t === 'id' && el.id !== p.v) return false;
    if (p.t === 'attr') {
      const v = el.getAttribute(p.k);
      if (v === null) return false;
      if (p.op === '=' && v !== p.v) return false;
      if (p.op === '~=' && !v.split(/\s+/).includes(p.v)) return false;
      if (p.op === '^=' && !v.startsWith(p.v)) return false;
      if (p.op === '$=' && !v.endsWith(p.v)) return false;
      if (p.op === '*=' && !v.includes(p.v)) return false;
      if (p.op === '|=' && v !== p.v && !v.startsWith(`${p.v}-`)) return false;
    }
    if (p.t === 'pseudo') {
      if (p.v === 'not' && matches(el, p.arg)) return false;
      if (p.v === 'checked' && !el.checked) return false;
      if (p.v === 'disabled' && !el.disabled) return false;
      if (p.v === 'first-child' && el.parentNode && el.parentNode.children && el.parentNode.children[0] !== el) return false;
      if (p.v === 'last-child' && el.parentNode && el.parentNode.children && el.parentNode.children[el.parentNode.children.length - 1] !== el) return false;
    }
  }
  return true;
}

/** Splits a selector into compounds and combinators, leaving quoted values, [..] and (..) whole. */
function tokenize(sel) {
  const out = [];
  let cur = '';
  let depth = 0;
  let quote = '';
  const flush = () => { if (cur) out.push(cur); cur = ''; };
  for (const c of sel) {
    if (quote) { cur += c; if (c === quote) quote = ''; continue; }
    if (c === '"' || c === '\'') { quote = c; cur += c; continue; }
    if (c === '[' || c === '(') depth += 1;
    if (c === ']' || c === ')') depth -= 1;
    if (depth === 0 && /\s/.test(c)) { flush(); continue; }
    if (depth === 0 && (c === '>' || c === '+' || c === '~')) { flush(); out.push(c); continue; }
    cur += c;
  }
  flush();
  return out;
}

const selectorCache = new Map();
function compile(sel) {
  if (selectorCache.has(sel)) return selectorCache.get(sel);
  const list = splitTop(String(sel), ',').map((one) => {
    const steps = tokenize(one.trim());
    const chain = [];
    let comb = ' ';
    for (const s of steps) {
      if (['>', '+', '~'].includes(s)) { comb = s; continue; }
      const parts = parseCompound(s);
      if (!parts) throw Object.assign(new SyntaxError(`'${sel}' is not a valid selector`), { name: 'SyntaxError' });
      chain.push({ comb, parts });
      comb = ' ';
    }
    return chain;
  });
  selectorCache.set(sel, list);
  return list;
}

function matchChain(el, chain, i, scope) {
  if (!matchCompound(el, chain[i].parts)) return false;
  if (i === 0) return true;
  const comb = chain[i].comb;
  if (comb === '>') { const p = el.parentElement; return Boolean(p && matchChain(p, chain, i - 1, scope)); }
  if (comb === '+') { const p = el.previousElementSibling; return Boolean(p && matchChain(p, chain, i - 1, scope)); }
  if (comb === '~') { let p = el.previousElementSibling; while (p) { if (matchChain(p, chain, i - 1, scope)) return true; p = p.previousElementSibling; } return false; }
  let p = el.parentNode;
  while (p && p.nodeType === 1) { if (matchChain(p, chain, i - 1, scope)) return true; p = p.parentNode; }
  return false;
}

function matches(el, sel, scope = null) {
  if (!el || el.nodeType !== 1) return false;
  return compile(sel).some((chain) => matchChain(el, chain, chain.length - 1, scope));
}

// ---------------------------------------------------------------- document

function createDocument() {
  const doc = new Fragment(null);
  doc.ownerDocument = doc;
  doc.nodeType = 9;
  doc.nodeName = '#document';
  doc.createElement = (tag) => new Element(doc, tag);
  doc.createElementNS = (_ns, tag) => new Element(doc, tag);
  doc.createTextNode = (t) => new Text(doc, t);
  doc.createDocumentFragment = () => new Fragment(doc);
  doc.createComment = () => new Text(doc, '');
  const html = doc.createElement('html');
  doc.appendChild(html);
  doc.documentElement = html;
  doc.head = doc.createElement('head');
  doc.body = doc.createElement('body');
  html.append(doc.head, doc.body);
  doc.getElementById = (id) => doc.querySelector(`#${String(id).replace(/([^\w-])/g, '\\$1')}`);
  doc.activeElement = doc.body;
  doc.readyState = 'complete';
  doc.visibilityState = 'visible';
  doc.hidden = false;
  doc.hasFocus = () => true;
  doc.createRange = () => ({ createContextualFragment: (h) => { const f = new Fragment(doc); f.innerHTML = h; return f; }, selectNodeContents() {}, setStart() {}, setEnd() {} });
  return doc;
}

module.exports = { createDocument, parseHtml, matches, Event, CustomEvent, Element, Fragment, Text };
