'use strict';

// Quiet stand-ins for the parts of a browser that the small DOM in dom.js does not model: sound, drawing, speech,
// selections, files, workers. They let good code run in `pkaddon test` and do nothing: a canvas stays empty, a sound
// makes no noise. They never prove that a drawing or a sound is right; look and listen with `pkaddon dev`.

const { Element } = require('./dom');

/** A value that can be called, constructed, read, set, awaited, looped over and used as a number (0) or text (''). */
function quiet() {
  const own = Object.create(null);
  const self = new Proxy(function standIn() {}, {
    get(_t, prop) {
      if (prop === Symbol.toPrimitive) return (hint) => (hint === 'string' ? '' : 0);
      if (prop === Symbol.iterator) return function* none() {};
      if (typeof prop === 'symbol' || prop === 'then' || prop === 'prototype') return undefined;
      if (prop === 'toString' || prop === 'toJSON') return () => '';
      if (!(prop in own)) own[prop] = quiet();
      return own[prop];
    },
    set(_t, prop, value) { own[prop] = value; return true; },
    has: () => true,
    deleteProperty(_t, prop) { delete own[prop]; return true; },
    apply: () => quiet(),
    construct: () => quiet(),
  });
  return self;
}

const QUIET = `AudioContext OfflineAudioContext webkitAudioContext AudioWorkletNode AudioBuffer GainNode OscillatorNode
  BiquadFilterNode AudioBufferSourceNode MediaRecorder MediaStream MediaMetadata OffscreenCanvas Path2D ImageData DOMMatrix DOMPoint DOMRect
  createImageBitmap SpeechSynthesisUtterance speechSynthesis FontFace Worker SharedWorker XMLSerializer Range StaticRange Highlight
  PerformanceObserver ReportingObserver Animation KeyframeEffect DocumentTimeline CSSStyleSheet DataTransfer VideoFrame VideoDecoder
  VideoEncoder ImageDecoder EyeDropper Notification caches navigation screen visualViewport customElements`.split(/\s+/);

const tagged = (...tags) => class { static [Symbol.hasInstance](x) { return x instanceof Element && tags.includes(x.localName); } };
const HEADINGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];
const ELEMENTS = {
  Anchor: ['a'], Audio: ['audio'], Button: ['button'], Canvas: ['canvas'], Details: ['details'], Dialog: ['dialog'], Div: ['div'], Form: ['form'],
  Heading: HEADINGS, Image: ['img'], Input: ['input'], LI: ['li'], Label: ['label'], Media: ['audio', 'video'], Option: ['option'], Paragraph: ['p'],
  Select: ['select'], Span: ['span'], Table: ['table'], Template: ['template'], TextArea: ['textarea'], Video: ['video'],
};

/** What <form>.elements gives: a list that also answers to each field's name or id. */
function formElements(form) {
  const list = form.querySelectorAll('input, select, textarea, button, output, fieldset');
  for (const el of [...list].reverse()) for (const key of [el.id, el.name]) if (key && !(key in list)) list[key] = el;
  list.namedItem = (key) => (Object.prototype.hasOwnProperty.call(list, key) ? list[key] : null);
  return list;
}

class PageFormData extends FormData {
  constructor(form) {
    super();
    for (const el of form ? formElements(form) : []) {
      if (!el.name || el.disabled || el.localName === 'button' || (['checkbox', 'radio'].includes(el.type) && !el.checked)) continue;
      this.append(el.name, el.value || (el.type === 'checkbox' ? 'on' : ''));
    }
  }
}

function fillElements() {
  const add = (name, value) => { if (!(name in Element.prototype)) Object.defineProperty(Element.prototype, name, { value, writable: true, configurable: true }); };
  const nothing = () => undefined;
  for (const name of `scroll scrollBy scrollIntoViewIfNeeded setPointerCapture releasePointerCapture hasPointerCapture pause load normalize
    setCustomValidity showPicker setRangeText stepUp stepDown exitPointerLock requestPointerLock`.split(/\s+/)) add(name, nothing);
  for (const name of ['requestFullscreen', 'play', 'decode', 'requestPictureInPicture', 'setSinkId']) add(name, () => Promise.resolve());
  for (const name of ['checkValidity', 'reportValidity', 'checkVisibility']) add(name, () => true);
  add('getClientRects', function rects() { return [this.getBoundingClientRect()]; });
  add('getAnimations', () => []);
  add('getRootNode', function root() { let n = this; while (n.parentNode) n = n.parentNode; return n; });
  add('insertAdjacentText', function text(pos, s) { this.insertAdjacentHTML(pos, String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')); });
  add('getContext', function context() {
    if (this.localName !== 'canvas') throw new TypeError('getContext is not a function: this element is no <canvas>');
    if (!this._context) { this._context = quiet(); this._context.canvas = this; }
    return this._context;
  });
  add('toDataURL', () => 'data:image/png;base64,');
  add('toBlob', (done, type = 'image/png') => { setTimeout(() => done(new Blob([], { type })), 0); });
  add('captureStream', quiet);
  for (const [name, open] of [['show', true], ['showModal', true], ['close', false], ['showPopover', true], ['hidePopover', false]]) {
    add(name, function toggle() { this.toggleAttribute('open', open); });
  }
  add('submit', nothing);
  add('requestSubmit', function submit() { this.dispatchEvent(Object.assign(new (this.ownerDocument.Event)('submit', { bubbles: true }))); });
  add('reset', function reset() {
    for (const el of formElements(this)) { el.value = el.getAttribute('value') || ''; el.checked = el.hasAttribute('checked'); }
    this.dispatchEvent(new (this.ownerDocument.Event)('reset', { bubbles: true }));
  });
  Object.defineProperty(Element.prototype, 'elements', { configurable: true, get() { return this.localName === 'form' ? formElements(this) : undefined; } });
  Object.defineProperty(Element.prototype, 'form', { configurable: true, get() { return this.closest('form'); } });
  Object.defineProperty(Element.prototype, 'files', { configurable: true, get() { return this.type === 'file' ? [] : undefined; } });
  Object.defineProperty(Element.prototype, 'content', { configurable: true, get() { return this.localName === 'template' ? this : undefined; } });
}

/** The page's globals beyond the ones the harness models itself. `warn(name)` runs the first time one that waits is read. */
function standIns(doc, Event, warn) {
  fillElements();
  doc.Event = Event;
  const emptySelection = { rangeCount: 0, isCollapsed: true, type: 'None', anchorNode: null, focusNode: null, toString: () => '', removeAllRanges() {}, addRange() {}, empty() {}, collapse() {}, selectAllChildren() {}, getRangeAt() { throw new Error('getRangeAt(0): nothing is selected (check rangeCount first)'); } };
  const g = {
    Element, HTMLElement: Element, SVGElement: tagged('svg', 'path', 'g', 'circle', 'rect', 'line'),
    Node: Object.assign(class { static [Symbol.hasInstance](x) { return Boolean(x && x.nodeType); } }, { ELEMENT_NODE: 1, TEXT_NODE: 3, COMMENT_NODE: 8, DOCUMENT_NODE: 9, DOCUMENT_FRAGMENT_NODE: 11 }),
    NodeFilter: { SHOW_ALL: 0xffffffff, SHOW_ELEMENT: 1, SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3 },
    EventTarget, DOMException, Blob, File, FormData: PageFormData, BroadcastChannel: quiet(), MessageChannel: quiet(),
    FileReader: class {
      _read(blob, how) { how.call(blob).then((v) => { this.result = v; if (typeof this.onload === 'function') this.onload({ target: this }); }); }
      readAsText(b) { this._read(b, b.text); }
      readAsArrayBuffer(b) { this._read(b, b.arrayBuffer); }
      readAsDataURL(b) { this._read(b, async () => `data:${b.type};base64,${Buffer.from(await b.arrayBuffer()).toString('base64')}`); }
    },
    DOMParser: class { parseFromString(html) { const d = doc.createElement('html'); d.innerHTML = String(html); d.body = d.querySelector('body') || d; d.documentElement = d; return d; } },
    Image: function Image() { return doc.createElement('img'); },
    Audio: function Audio(src) { const el = doc.createElement('audio'); if (src) el.src = src; return el; },
    Option: function Option(text, value) { const el = doc.createElement('option'); el.textContent = text ?? ''; el.value = value ?? text ?? ''; return el; },
    CSS: { escape: (s) => String(s).replace(/[^\w-]/g, '\\$&'), supports: () => true, highlights: new Map() },
    getSelection: () => emptySelection,
    atob, btoa, history: { pushState() {}, replaceState() {}, back() {}, state: null, length: 1 },
    isSecureContext: true, origin: 'polykit://app', print() {}, scrollTo() {}, scrollBy() {}, focus() {}, blur() {}, scrollX: 0, scrollY: 0,
  };
  for (const type of ['UI', 'Pointer', 'Wheel', 'Input', 'Focus', 'Drag', 'Clipboard', 'Touch', 'Composition', 'Animation', 'Transition', 'Submit', 'Message', 'Storage', 'Progress', 'Error']) g[`${type}Event`] = Event;
  for (const [name, tags] of Object.entries(ELEMENTS)) g[`HTML${name}Element`] = tagged(...tags);
  for (const name of QUIET) g[name] = quiet();
  const db = quiet();
  Object.defineProperty(g, 'indexedDB', { configurable: true, enumerable: true, get() { warn('indexedDB'); return db; } });
  doc.getSelection = g.getSelection;
  doc.execCommand = () => false;
  doc.elementFromPoint = () => null;
  doc.elementsFromPoint = () => [];
  doc.importNode = (node, deep) => node.cloneNode(deep);
  doc.exitFullscreen = () => Promise.resolve();
  doc.startViewTransition = (fn) => { if (fn) fn(); return { ready: Promise.resolve(), finished: Promise.resolve(), updateCallbackDone: Promise.resolve(), skipTransition() {} }; };
  doc.createTreeWalker = (root, show = 0xffffffff) => {
    const nodes = [];
    const visit = (n) => { for (const c of n.childNodes || []) { if (show & (c.nodeType === 3 ? 4 : 1)) nodes.push(c); visit(c); } };
    visit(root);
    let i = -1;
    return { root, currentNode: root, nextNode() { i += 1; if (i < nodes.length) { this.currentNode = nodes[i]; return nodes[i]; } return null; } };
  };
  doc.fonts = { ready: Promise.resolve(), load: async () => [], check: () => true, add() {}, delete() {} };
  return g;
}

module.exports = { standIns, quiet };
