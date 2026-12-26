/* eslint-disable no-use-before-define */
// Interactive Practice, Exam, Review, Zoom & Creator Widgets for all built-in Question Types.
(function attachPolyKitStudyWidgets(global) {
  'use strict';

  const QuestionTypes = global.PolyKitQuestionTypes || (typeof module !== 'undefined' && module.exports ? require('../shared/questionTypes') : null);
  // Cloned so addon question types can append labels without mutating the shared registry.
  const QTYPE_LABELS = { ...(QuestionTypes?.QTYPE_LABELS || {}) };

  const GROUP_COLORS = [
    '#e07a3d',
    '#4c9a8b',
    '#5e82d4',
    '#b87ad6',
    '#c89c3b',
    '#d95f76',
    '#669e49',
    '#7a869a',
  ];

  const SAFE_STYLE_PROPS = new Set([
    'color',
    'background',
    'background-color',
    'border',
    'border-top',
    'border-right',
    'border-bottom',
    'border-left',
    'border-color',
    'border-width',
    'border-style',
    'border-radius',
    'padding',
    'padding-top',
    'padding-right',
    'padding-bottom',
    'padding-left',
    'margin',
    'margin-top',
    'margin-right',
    'margin-bottom',
    'margin-left',
    'display',
    'flex',
    'flex-direction',
    'flex-wrap',
    'flex-grow',
    'flex-shrink',
    'flex-basis',
    'align-items',
    'justify-content',
    'gap',
    'row-gap',
    'column-gap',
    'grid-template-columns',
    'font-weight',
    'font-style',
    'font-size',
    'text-align',
    'text-decoration',
    'text-transform',
    'letter-spacing',
    'line-height',
    'white-space',
    'vertical-align',
    'width',
    'min-width',
    'max-width',
    'opacity',
    'box-sizing',
    'list-style',
    'list-style-type',
    'border-collapse',
    'border-spacing',
  ]);

  const MEDIA_ID_RE = /^[a-f0-9]{16,40}\.(?:png|jpe?g|gif|webp|svg)$/i;
  const mediaCache = new Map();
  const pendingMedia = new Map();

  // Single source: src/shared/escape.js (window.PolyKitEscape in the renderer, require() in Node).
  const { esc } =
    global.PolyKitEscape ||
    (typeof module !== 'undefined' && module.exports && typeof require === 'function'
      ? require('../shared/escape.js')
      : {});

  function clampPct(n, min = 4, max = 96) {
    const val = Number(n);
    if (!Number.isFinite(val)) return 50;
    return Math.max(min, Math.min(max, val));
  }

  // =========================================================================
  // RICH HTML SANITIZER & PROMPT RENDERERS
  // =========================================================================
  function isDarkCssColor(rawColor) {
    const c = String(rawColor || '').trim().toLowerCase();
    if (!c) return false;
    if (c === 'black') return true;
    const hex3 = c.match(/^#([0-9a-f]{3})$/i);
    if (hex3) {
      const r = parseInt(hex3[1][0] + hex3[1][0], 16);
      const g = parseInt(hex3[1][1] + hex3[1][1], 16);
      const b = parseInt(hex3[1][2] + hex3[1][2], 16);
      return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.28;
    }
    const hex6 = c.match(/^#([0-9a-f]{6})$/i);
    if (hex6) {
      const r = parseInt(hex6[1].slice(0, 2), 16);
      const g = parseInt(hex6[1].slice(2, 4), 16);
      const b = parseInt(hex6[1].slice(4, 6), 16);
      return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.28;
    }
    const rgb = c.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (rgb) {
      const r = Number(rgb[1]), g = Number(rgb[2]), b = Number(rgb[3]);
      return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.28;
    }
    return false;
  }

  function hasExplicitBg(el, docBody) {
    let cur = el;
    while (cur && cur !== docBody) {
      if (cur.dataset?.hasExplicitBg === '1' || cur.hasAttribute?.('bgcolor')) return true;
      cur = cur.parentElement;
    }
    return false;
  }

  function sanitizeStudyHtml(rawHtml) {
    const source = String(rawHtml || '')
      .replace(/\/\/<!\[CDATA\[[\s\S]*?\/\/\]\]>/gi, '')
      .replace(/<!\[CDATA\[[\s\S]*?\]\]>/gi, '')
      .replace(/&lt;span\b[^>]*data-mce-type=["']?bookmark["']?[\s\S]*?&lt;\/span&gt;/gi, '');
    if (!source.trim()) return '';
    if (typeof DOMParser === 'undefined') {
      return esc(source).replace(/\n/g, '<br>');
    }
    const parser = new DOMParser();
    const doc = parser.parseFromString(source, 'text/html');
    if (!doc || !doc.body) return '';

    doc.body
      .querySelectorAll(
        'script, style, noscript, iframe, object, embed, form, input, select, textarea, button, meta, link, base, span[data-mce-type="bookmark"]'
      )
      .forEach((n) => n.remove());

    doc.body.querySelectorAll('span').forEach((sp) => {
      const st = sp.getAttribute('style') || '';
      if (/line-height\s*:\s*0/i.test(st) && !sp.textContent.trim() && !sp.querySelector('img')) {
        sp.remove();
      }
    });

    // First pass: sanitize attributes & mark explicit backgrounds
    const allEls = Array.from(doc.body.querySelectorAll('*'));
    for (const el of allEls) {
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const val = String(attr.value || '').trim();
        if (name.startsWith('on') || name === 'srcdoc') {
          el.removeAttribute(attr.name);
        } else if ((name === 'href' || name === 'src') && /^javascript:/i.test(val)) {
          el.removeAttribute(attr.name);
        } else if (name === 'bgcolor') {
          if (val && !/url\(|expression\(|javascript:/i.test(val)) {
            el.dataset.hasExplicitBg = '1';
            const existing = el.getAttribute('style') || '';
            el.setAttribute('style', `${existing}${existing && !existing.trim().endsWith(';') ? '; ' : ''}background-color: ${val};`);
          }
          el.removeAttribute('bgcolor');
        }
      }

      if (el.hasAttribute('style')) {
        const rawStyle = el.getAttribute('style') || '';
        const decls = rawStyle.split(';');
        const kept = [];
        for (const decl of decls) {
          const colonIdx = decl.indexOf(':');
          if (colonIdx <= 0) continue;
          const prop = decl.slice(0, colonIdx).trim().toLowerCase();
          const val = decl.slice(colonIdx + 1).trim();
          if (!prop || !val || !SAFE_STYLE_PROPS.has(prop)) continue;
          if (/url\(|expression\(|javascript:/i.test(val)) continue;
          if (prop === 'background' || prop === 'background-color') {
            if (val.toLowerCase() !== 'transparent' && val.toLowerCase() !== 'none') {
              el.dataset.hasExplicitBg = '1';
            }
          }
          kept.push(`${prop}: ${val}`);
        }
        if (kept.length) el.setAttribute('style', kept.join('; '));
        else el.removeAttribute('style');
      }

      if (el.tagName === 'A' && el.getAttribute('href')) {
        el.dataset.extHref = el.getAttribute('href');
        el.setAttribute('href', '#');
      }
      if (el.tagName === 'IMG') {
        const src = (el.getAttribute('src') || '').trim();
        if (!src || /^blobid\d+\./i.test(src) || /\/theme\/image\.php\//i.test(src)) {
          el.remove();
          continue;
        }
        el.classList.add('study-prompt-img', 'is-zoomable');
        if (src.includes('pluginfile.php') || src.includes('/webservice/') || MEDIA_ID_RE.test(src)) {
          el.dataset.studyMedia = src;
          el.removeAttribute('src');
        }
      }
    }

    // Second pass: drop unreadable dark text color if there is no explicit background on self/ancestors
    for (const el of allEls) {
      if (!el.isConnected) continue;
      const st = el.getAttribute('style');
      if (st) {
        const hasBg = hasExplicitBg(el, doc.body);
        if (!hasBg) {
          const filtered = st
            .split(';')
            .map((d) => d.trim())
            .filter((d) => {
              if (!d) return false;
              const idx = d.indexOf(':');
              if (idx <= 0) return false;
              const p = d.slice(0, idx).trim().toLowerCase();
              const v = d.slice(idx + 1).trim();
              if (p === 'color' && isDarkCssColor(v)) return false;
              return true;
            });
          if (filtered.length) el.setAttribute('style', filtered.join('; '));
          else el.removeAttribute('style');
        }
      }
      delete el.dataset.hasExplicitBg;
    }

    // Wrap tables in responsive horizontal scroller
    doc.body.querySelectorAll('table').forEach((tbl) => {
      if (tbl.parentElement?.classList.contains('study-rich-table-wrap')) return;
      const wrap = doc.createElement('div');
      wrap.className = 'study-rich-table-wrap';
      tbl.parentNode.insertBefore(wrap, tbl);
      wrap.appendChild(tbl);
    });

    return doc.body.innerHTML;
  }

  function substituteCalcVars(text, varMap = null) {
    let out = String(text ?? '');
    if (!out || !varMap || typeof varMap !== 'object') return out;
    const lowerLookup = {};
    for (const [k, v] of Object.entries(varMap)) {
      const cleanKey = String(k || '').replace(/^\{|\}$/g, '').trim();
      if (!cleanKey) continue;
      lowerLookup[cleanKey.toLowerCase()] = v;
    }
    if (!Object.keys(lowerLookup).length) return out;
    return out.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (full, name) => {
      const lower = String(name).toLowerCase();
      return Object.prototype.hasOwnProperty.call(lowerLookup, lower) ? String(lowerLookup[lower]) : full;
    });
  }

  function renderCardPromptHtml(card, { overrideText = '', calcVars = null } = {}) {
    if (overrideText) {
      return `<div class="study-prompt-text">${esc(substituteCalcVars(overrideText, calcVars))}</div>`;
    }
    if (card?.promptHtml && String(card.promptHtml).trim()) {
      const sanitized = sanitizeStudyHtml(card.promptHtml);
      if (sanitized.trim()) {
        return `<div class="study-prompt-rich">${substituteCalcVars(sanitized, calcVars)}</div>`;
      }
    }
    return `<div class="study-prompt-text">${esc(substituteCalcVars(card?.prompt || '', calcVars))}</div>`;
  }

  function normalizeWs(s) {
    return String(s || '').replace(/\s+/g, ' ').trim();
  }

  function shouldShowSeparatePrompt(card) {
    if (!card) return false;
    const t = card.type;
    if (t === 'cloze' || t === 'gapselect' || t === 'ddwtos') {
      if (!card.template && !card.templateHtml) return true;
      const pNorm = normalizeWs(card.prompt);
      if (!pNorm) return false;
      const tNormBlank = normalizeWs(String(card.template || '').replace(/\{\{(\d+)\}\}/g, '[Blank $1]'));
      const tNormUnder = normalizeWs(String(card.template || '').replace(/\{\{(\d+)\}\}/g, '[___]'));
      if (pNorm === tNormBlank || pNorm === tNormUnder) return false;
    }
    return true;
  }

  function renderRichTemplateWithSlots(card, slotRenderer) {
    const rawHtml = String(card?.templateHtml || '').trim();
    if (rawHtml) {
      const sanitized = sanitizeStudyHtml(rawHtml);
      if (sanitized.trim()) {
        return sanitized.replace(/\{\{(\d+)\}\}/g, (_, idx) => slotRenderer(Number(idx)));
      }
    }
    const tokens = splitTemplateTokens(card?.template || '');
    return tokens
      .map((tok) => {
        if (tok.kind === 'text') return esc(tok.value).replace(/\n/g, '<br>');
        return slotRenderer(tok.index);
      })
      .join('');
  }

  // =========================================================================
  // SAFE CALCULATED FORMULA EVALUATOR & CHECKERS
  // =========================================================================
  function evaluateFormula(expr, varMap = {}) {
    let raw = String(expr ?? '').trim();
    if (!raw) return NaN;
    if (/^\s*-?\d+(?:\.\d+)?\s*$/.test(raw)) return Number(raw);
    const normalizedVars = {};
    for (const [k, v] of Object.entries(varMap || {})) {
      const cleanKey = String(k || '').replace(/^\{|\}$/g, '').trim().toLowerCase();
      if (cleanKey && Number.isFinite(Number(v))) normalizedVars[cleanKey] = Number(v);
    }
    raw = raw.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, name) => {
      const lower = String(name).toLowerCase();
      const val = Object.prototype.hasOwnProperty.call(normalizedVars, lower) ? normalizedVars[lower] : NaN;
      return Number.isFinite(val) ? `(${val})` : 'NaN';
    });
    const tokens = [];
    let i = 0;
    while (i < raw.length) {
      const ch = raw[i];
      if (/\s/.test(ch)) { i += 1; continue; }
      if (/[0-9.]/.test(ch)) {
        let num = '';
        while (i < raw.length && /[0-9.eE+-]/.test(raw[i])) {
          if ((raw[i] === '+' || raw[i] === '-') && !/[eE]/.test(raw[i - 1] || '')) break;
          num += raw[i];
          i += 1;
        }
        tokens.push({ t: 'num', v: Number(num) });
        continue;
      }
      if (/[A-Za-z_]/.test(ch)) {
        let id = '';
        while (i < raw.length && /[A-Za-z0-9_]/.test(raw[i])) { id += raw[i]; i += 1; }
        tokens.push({ t: 'id', v: id.toLowerCase() });
        continue;
      }
      if ('+-*/^(),'.includes(ch)) {
        tokens.push({ t: ch, v: ch });
        i += 1;
        continue;
      }
      return NaN;
    }

    let pos = 0;
    const peek = () => tokens[pos] || null;
    const consume = () => tokens[pos++];
    const FNS = {
      abs: Math.abs, sqrt: Math.sqrt, round: Math.round, floor: Math.floor, ceil: Math.ceil,
      sin: Math.sin, cos: Math.cos, tan: Math.tan, log: Math.log10 || Math.log, ln: Math.log,
      exp: Math.exp, pow: Math.pow, min: Math.min, max: Math.max,
    };

    function parseExpr() {
      let left = parseTerm();
      while (peek() && (peek().t === '+' || peek().t === '-')) {
        const op = consume().t;
        const right = parseTerm();
        left = op === '+' ? left + right : left - right;
      }
      return left;
    }
    function parseTerm() {
      let left = parsePow();
      while (peek() && (peek().t === '*' || peek().t === '/')) {
        const op = consume().t;
        const right = parsePow();
        left = op === '*' ? left * right : (right === 0 ? NaN : left / right);
      }
      return left;
    }
    function parsePow() {
      const base = parseUnary();
      if (peek() && peek().t === '^') {
        consume();
        return Math.pow(base, parsePow());
      }
      return base;
    }
    function parseUnary() {
      if (peek() && (peek().t === '+' || peek().t === '-')) {
        const op = consume().t;
        const v = parseUnary();
        return op === '-' ? -v : v;
      }
      return parsePrimary();
    }
    function parsePrimary() {
      const tok = peek();
      if (!tok) return NaN;
      if (tok.t === 'num') { consume(); return tok.v; }
      if (tok.t === 'id') {
        consume();
        if (tok.v === 'pi') return Math.PI;
        if (tok.v === 'e') return Math.E;
        if (tok.v === 'nan') return NaN;
        if (Object.prototype.hasOwnProperty.call(normalizedVars, tok.v)) return normalizedVars[tok.v];
        if (peek() && peek().t === '(' && FNS[tok.v]) {
          consume();
          const args = [];
          if (peek() && peek().t !== ')') {
            args.push(parseExpr());
            while (peek() && peek().t === ',') { consume(); args.push(parseExpr()); }
          }
          if (!peek() || peek().t !== ')') return NaN;
          consume();
          return FNS[tok.v](...args);
        }
        return NaN;
      }
      if (tok.t === '(') {
        consume();
        const val = parseExpr();
        if (!peek() || peek().t !== ')') return NaN;
        consume();
        return val;
      }
      return NaN;
    }

    const out = parseExpr();
    return pos === tokens.length ? out : NaN;
  }

  function instantiateCalculated(card, forceNew = false, existingInst = null) {
    if (!forceNew && existingInst && typeof existingInst === 'object' && existingInst.vars) {
      card._calcInstance = existingInst;
      return existingInst;
    }
    if (!forceNew && card._calcInstance) return card._calcInstance;
    const vars = Array.isArray(card.variables) ? card.variables : [];
    const varMap = {};
    for (const v of vars) {
      if (!v || !v.name) continue;
      const cleanName = String(v.name).replace(/^\{|\}$/g, '').trim();
      if (!cleanName) continue;
      const min = Number.isFinite(Number(v.min)) ? Number(v.min) : 1;
      const max = Number.isFinite(Number(v.max)) ? Number(v.max) : Math.max(min + 9, 10);
      const dec = Math.max(0, Math.min(6, Number(v.decimals ?? 0)));
      const raw = min + Math.random() * Math.max(0.0001, max - min);
      varMap[cleanName] = Number(raw.toFixed(dec));
    }
    const renderedPrompt = substituteCalcVars(String(card.prompt || ''), varMap);
    let expected = NaN;
    if (card.formula && vars.length) {
      expected = evaluateFormula(card.formula, varMap);
    } else if (Number.isFinite(Number(card.numericAnswer))) {
      expected = Number(card.numericAnswer);
    } else if (card.formula) {
      expected = evaluateFormula(card.formula, varMap);
    }
    const tol = Number.isFinite(Number(card.tolerance)) ? Math.abs(Number(card.tolerance)) : 0.01;
    const inst = {
      vars: varMap,
      renderedPrompt,
      expected,
      tolerance: tol,
      unit: card.unit || '',
      formula: card.formula || (Number.isFinite(expected) ? String(expected) : ''),
    };
    card._calcInstance = inst;
    return inst;
  }

  function checkNumericInput(rawInput, expected, tolerance = 0.01, expectedUnit = '') {
    const str = String(rawInput ?? '').trim();
    if (!str || !Number.isFinite(Number(expected))) return { ok: false, parsed: NaN, unitOk: true };
    const m = str.match(/^(-?\d+(?:\.\d+)?)\s*(.*)$/);
    if (!m) return { ok: false, parsed: NaN, unitOk: true };
    const val = Number(m[1]);
    const typedUnit = (m[2] || '').trim().toLowerCase();
    const reqUnit = String(expectedUnit || '').trim().toLowerCase();
    const unitOk = !reqUnit || !typedUnit || typedUnit === reqUnit;
    const tol = Math.max(0, Number.isFinite(Number(tolerance)) ? Number(tolerance) : 0.01);
    const numOk = Math.abs(val - Number(expected)) <= tol + 1e-9;
    return { ok: numOk && unitOk, parsed: val, unitOk };
  }

  function checkTextMatch(rawInput, acceptedList, caseSensitive = false) {
    const raw = String(rawInput ?? '').trim();
    if (!raw) return false;
    const val = caseSensitive ? raw : raw.toLowerCase();
    return (acceptedList || []).some((k) => {
      const target = String(k ?? '').trim();
      if (!target) return false;
      return (caseSensitive ? target : target.toLowerCase()) === val;
    });
  }

  // Canonical dropzone geometry parser supporting `coords` strings + `x`/`y` % fields
  function parseZoneGeometry(zone) {
    if (!zone) return { shape: 'circle', cx: 50, cy: 50, r: 7 };
    const rawShape = String(zone.shape || 'circle').toLowerCase();
    const shape = rawShape === 'rectangle' ? 'rect' : rawShape;
    const rawC = String(zone.coords || '').trim();
    const fallbackX = Number.isFinite(Number(zone.x)) ? Number(zone.x) : 50;
    const fallbackY = Number.isFinite(Number(zone.y)) ? Number(zone.y) : 50;

    if (shape === 'rect') {
      if (rawC.includes(';')) {
        const [p0, p1] = rawC.split(';');
        const [x, y] = (p0 || '').split(',').map(Number);
        const [w, h] = (p1 || '').split(',').map(Number);
        if ([x, y, w, h].every(Number.isFinite)) return { shape: 'rect', x, y, w, h };
      }
      return { shape: 'rect', x: fallbackX, y: fallbackY, w: Number(zone.w ?? 14), h: Number(zone.h ?? 10) };
    }

    if (shape === 'polygon') {
      const pts = rawC.split(';').map((pair) => {
        const [px, py] = pair.split(',').map(Number);
        return Number.isFinite(px) && Number.isFinite(py) ? [px, py] : null;
      }).filter(Boolean);
      if (pts.length >= 3) return { shape: 'polygon', points: pts };
    }

    if (rawC.includes(';')) {
      const [p0, rStr] = rawC.split(';');
      const [cx, cy] = (p0 || '').split(',').map(Number);
      const r = Number(rStr);
      if (Number.isFinite(cx) && Number.isFinite(cy)) {
        return { shape: 'circle', cx, cy, r: Number.isFinite(r) && r > 0 ? r : 7 };
      }
    } else if (rawC) {
      const nums = rawC.split(',').map(Number).filter(Number.isFinite);
      if (nums.length >= 2) {
        return { shape: 'circle', cx: nums[0], cy: nums[1], r: nums[2] && nums[2] > 0 ? nums[2] : 7 };
      }
    }
    return { shape: 'circle', cx: fallbackX, cy: fallbackY, r: Number(zone.r ?? 7) };
  }

  function pointInPolygon(px, py, pts) {
    if (!Array.isArray(pts) || pts.length < 3) return false;
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = Number(pts[i][0]), yi = Number(pts[i][1]);
      const xj = Number(pts[j][0]), yj = Number(pts[j][1]);
      const intersect = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function hitTestZone(px, py, zone) {
    const geom = parseZoneGeometry(zone);
    if (geom.shape === 'rect') {
      return px >= geom.x && px <= geom.x + geom.w && py >= geom.y && py <= geom.y + geom.h;
    }
    if (geom.shape === 'polygon') {
      return pointInPolygon(px, py, geom.points);
    }
    return Math.hypot(px - geom.cx, py - geom.cy) <= geom.r;
  }

  function renderZonesSvg(zones, highlightIdx = -1) {
    if (!Array.isArray(zones) || !zones.length) return '';
    return `
      <svg class="study-canvas-svg" viewBox="0 0 100 100" preserveAspectRatio="none">
        ${zones.map((z, idx) => {
          const g = parseZoneGeometry(z);
          const cls = `study-svg-zone ${idx === highlightIdx ? 'is-selected' : ''}`;
          if (g.shape === 'rect') {
            return `<rect x="${g.x}" y="${g.y}" width="${g.w}" height="${g.h}" class="${cls}" />`;
          }
          if (g.shape === 'polygon') {
            return `<polygon points="${g.points.map((pt) => `${pt[0]},${pt[1]}`).join(' ')}" class="${cls}" />`;
          }
          return `<circle cx="${g.cx}" cy="${g.cy}" r="${g.r}" class="${cls}" />`;
        }).join('')}
      </svg>
    `;
  }

  // =========================================================================
  // IMAGE ZOOM LIGHTBOX
  // =========================================================================
  let zoomEscHandler = null;

  function closeImageZoomLightbox() {
    const modal = document.getElementById('study-image-zoom-modal');
    if (modal) modal.remove();
    if (zoomEscHandler) {
      document.removeEventListener('keydown', zoomEscHandler, true);
      zoomEscHandler = null;
    }
  }

  function openImageZoomLightbox({ src, alt = 'Diagram', overlayZones = null, items = [], placements = null, graded = false } = {}) {
    if (!src) return;
    closeImageZoomLightbox();

    let zoomScale = 1; // 1 = Fit to stage (upscales small diagrams up to 4.5x), 1.25, 1.75, 2.5
    let natW = 0;
    let natH = 0;
    const modal = document.createElement('div');
    modal.id = 'study-image-zoom-modal';
    modal.className = 'study-zoom-backdrop';

    const zonesMarkup = Array.isArray(overlayZones) && overlayZones.length
      ? overlayZones.map((z, i) => {
          const pId = placements instanceof Map ? placements.get(z.id) : (placements && placements[z.id]);
          const placedItem = items.find((x) => x.id === pId);
          const corrItem = items.find((x) => x.id === z.correctItemId);
          let cls = 'study-canvas-zone is-zoom-overlay';
          if (placedItem) cls += ' is-filled';
          if (graded && z.correctItemId) {
            cls += pId === z.correctItemId ? ' is-correct' : ' is-wrong';
          }
          const showIt = placedItem || (graded ? corrItem : null);
          const zx = clampPct(z.x);
          const zy = clampPct(z.y);
          return `
            <span class="${cls}" style="left:${zx}%; top:${zy}%; cursor:default;">
              <span class="study-zone-num">${i + 1}</span>
              ${showIt ? `<span class="study-zone-text">${esc(showIt.text || `Item ${i + 1}`)}</span>` : ''}
            </span>
          `;
        }).join('')
      : '';

    modal.innerHTML = `
      <div class="study-zoom-panel" role="dialog" aria-modal="true" aria-label="${esc(alt)}">
        <div class="study-zoom-toolbar">
          <span class="study-zoom-title">${esc(alt)}</span>
          <div class="wrap-flex" style="gap:6px; align-items:center;">
            <button type="button" class="btn btn-xs" id="btn-study-zoom-out" title="Zoom out">−</button>
            <button type="button" class="btn btn-xs btn-primary" data-zscale="1">Fit</button>
            <button type="button" class="btn btn-xs" data-zscale="1.35">135%</button>
            <button type="button" class="btn btn-xs" data-zscale="1.85">185%</button>
            <button type="button" class="btn btn-xs" data-zscale="2.5">250%</button>
            <button type="button" class="btn btn-xs" id="btn-study-zoom-in" title="Zoom in">+</button>
            <span class="mono" id="study-zoom-pct" style="font-size:11px; color:var(--text-secondary); min-width:44px; text-align:center;">100%</span>
            <button type="button" class="btn btn-ghost btn-xs" id="btn-study-zoom-close" title="Close (Esc)">✕ Close</button>
          </div>
        </div>
        <div class="study-zoom-stage" id="study-zoom-stage">
          <div class="study-zoom-canvas" id="study-zoom-canvas">
            <img src="${esc(src)}" alt="${esc(alt)}" class="study-zoom-img" id="study-zoom-img" />
            ${zonesMarkup}
          </div>
        </div>
      </div>
    `;

    const stageEl = modal.querySelector('#study-zoom-stage');
    const canvasEl = modal.querySelector('#study-zoom-canvas');
    const imgEl = modal.querySelector('#study-zoom-img');
    const pctLabel = modal.querySelector('#study-zoom-pct');

    const applyScale = () => {
      if (!canvasEl || !imgEl) return;
      const nw = natW || imgEl.naturalWidth || 800;
      const nh = natH || imgEl.naturalHeight || 500;
      const availW = Math.max(360, (stageEl?.clientWidth || Math.round(window.innerWidth * 0.9)) - 44);
      const availH = Math.max(280, (stageEl?.clientHeight || Math.round(window.innerHeight * 0.78)) - 44);
      const fitMult = Math.min(4.5, Math.max(0.25, Math.min((availW * 0.92) / nw, (availH * 0.92) / nh)));
      const targetW = Math.max(200, Math.round(nw * fitMult * zoomScale));
      canvasEl.style.width = `${targetW}px`;
      imgEl.style.width = '100%';
      imgEl.style.height = 'auto';
      if (pctLabel) pctLabel.textContent = `${Math.round(zoomScale * 100)}%`;
      modal.querySelectorAll('[data-zscale]').forEach((b) => {
        const s = Number(b.dataset.zscale);
        b.classList.toggle('btn-primary', Math.abs(zoomScale - s) < 0.04);
      });
    };

    const onResize = () => applyScale();
    imgEl?.addEventListener('load', () => {
      natW = imgEl.naturalWidth || 800;
      natH = imgEl.naturalHeight || 500;
      applyScale();
    });

    modal.querySelector('#btn-study-zoom-close')?.addEventListener('click', closeImageZoomLightbox);
    modal.querySelectorAll('[data-zscale]').forEach((b) => {
      b.addEventListener('click', () => {
        zoomScale = Math.max(0.5, Math.min(4, Number(b.dataset.zscale) || 1));
        applyScale();
      });
    });
    modal.querySelector('#btn-study-zoom-in')?.addEventListener('click', () => {
      zoomScale = Math.min(4, Number((zoomScale + 0.3).toFixed(2)));
      applyScale();
    });
    modal.querySelector('#btn-study-zoom-out')?.addEventListener('click', () => {
      zoomScale = Math.max(0.5, Number((zoomScale - 0.3).toFixed(2)));
      applyScale();
    });
    stageEl?.addEventListener('wheel', (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomScale = Math.max(0.5, Math.min(4, Number((zoomScale + (e.deltaY < 0 ? 0.2 : -0.2)).toFixed(2))));
      applyScale();
    }, { passive: false });

    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeImageZoomLightbox();
    });

    zoomEscHandler = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeImageZoomLightbox();
      }
    };
    window.addEventListener('resize', onResize);
    const origRemove = modal.remove.bind(modal);
    modal.remove = () => {
      window.removeEventListener('resize', onResize);
      origRemove();
    };
    document.addEventListener('keydown', zoomEscHandler, true);

    document.body.appendChild(modal);
    requestAnimationFrame(applyScale);
  }

  // =========================================================================
  // LOCAL MEDIA CACHE & HYDRATION
  // =========================================================================
  async function resolveMediaUrl(ref) {
    const val = String(ref || '').trim();
    if (!val) return '';
    if (val.startsWith('data:image/')) return val;
    if (mediaCache.has(val)) return mediaCache.get(val);
    if (pendingMedia.has(val)) return pendingMedia.get(val);
    const studyApi = global.polykit?.study;
    const p = (async () => {
      try {
        if (/^https?:\/\//i.test(val)) return val;
        if (studyApi?.loadMedia) {
          const res = await studyApi.loadMedia(val);
          const url = res?.success && res.dataUrl ? res.dataUrl : '';
          if (url) {
            mediaCache.set(val, url);
            return url;
          }
        }
      } catch {
        // fallback below
      } finally {
        pendingMedia.delete(val);
      }
      return '';
    })();
    pendingMedia.set(val, p);
    return p;
  }

  function hydrateMedia(rootEl) {
    if (!rootEl) return;
    rootEl.querySelectorAll('[data-ext-href]').forEach((a) => {
      if (a.dataset.boundExt === '1') return;
      a.dataset.boundExt = '1';
      a.addEventListener('click', (e) => {
        e.preventDefault();
        const href = a.dataset.extHref;
        if (href && /^https?:\/\//i.test(href)) {
          global.polykit?.window?.openExternal?.(href);
        }
      });
    });

    rootEl.querySelectorAll('img.study-prompt-img.is-zoomable').forEach((img) => {
      if (img.dataset.boundZoom === '1' || !img.getAttribute('src')) return;
      img.dataset.boundZoom = '1';
      img.title = 'Click to zoom';
      img.addEventListener('click', () => {
        if (img.src) openImageZoomLightbox({ src: img.src, alt: img.alt || 'Question image' });
      });
    });

    rootEl.querySelectorAll('[data-study-media]').forEach(async (el) => {
      const ref = el.getAttribute('data-study-media');
      if (!ref) return;
      const url = await resolveMediaUrl(ref);
      if (!url) {
        if (el.classList.contains('study-canvas-img') && el.parentElement) {
          el.classList.add('hidden');
          if (!el.parentElement.querySelector('.study-canvas-placeholder')) {
            const ph = document.createElement('div');
            ph.className = 'study-canvas-placeholder';
            ph.textContent = 'Diagram image unavailable offline';
            el.parentElement.prepend(ph);
          }
        }
        return;
      }
      if (el.tagName === 'IMG') {
        el.src = url;
        el.onerror = () => {
          el.classList.add('hidden');
          if (el.classList.contains('study-canvas-img') && el.parentElement && !el.parentElement.querySelector('.study-canvas-placeholder')) {
            const ph = document.createElement('div');
            ph.className = 'study-canvas-placeholder';
            ph.textContent = 'Could not load diagram image';
            el.parentElement.prepend(ph);
          }
        };
        el.classList.remove('hidden');
        if (el.classList.contains('study-prompt-img') && el.dataset.boundZoom !== '1') {
          el.dataset.boundZoom = '1';
          el.classList.add('is-zoomable');
          el.title = 'Click to zoom';
          el.addEventListener('click', () => {
            openImageZoomLightbox({ src: url, alt: el.alt || 'Question image' });
          });
        }
      } else {
        el.classList.remove('hidden');
        const alt = el.getAttribute('data-study-alt') || 'Question image';
        const compact = el.getAttribute('data-compact') === '1';
        el.innerHTML = `<img src="${esc(url)}" alt="${esc(alt)}" class="${compact ? 'study-thumb-img' : 'study-prompt-img is-zoomable'}" title="${compact ? '' : 'Click to zoom'}" />`;
        if (!compact) {
          el.querySelector('img')?.addEventListener('click', () => {
            openImageZoomLightbox({ src: url, alt });
          });
        }
      }
    });
  }

  function mediaTag(imgRef, alt, compact = false) {
    if (!imgRef) return '';
    return `<div class="${compact ? 'study-prompt-media is-compact' : 'study-prompt-media'} hidden" data-study-media="${esc(imgRef)}" data-study-alt="${esc(alt)}" data-compact="${compact ? '1' : '0'}"></div>`;
  }
  const renderPromptMediaTag = (card, compact = false) => mediaTag(card?.promptImage || card?.promptImageUrl || '', card?.promptImageAlt || 'Question image', compact);
  const renderAnswerMediaTag = (card) => mediaTag(card?.answerImage || '', card?.answerImageAlt || 'Answer image');

  function fileToDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('Failed to read image'));
      reader.readAsDataURL(file);
    });
  }

  async function saveImageFile(file) {
    if (!file || !file.type?.startsWith('image/')) return null;
    const dataUrl = await fileToDataUrl(file);
    const res = await global.polykit?.study?.saveMedia?.({ dataUrl, filename: file.name || 'pasted.png', mime: file.type });
    if (res?.success && res.mediaId) {
      if (res.dataUrl) mediaCache.set(res.mediaId, res.dataUrl);
      return res;
    }
    return null;
  }

  function createImagePicker({ label = 'Image', mediaId = '', hint = 'Click Upload, drag an image file, or paste (Ctrl+V)', compact = false, hidePreview = false, onChange }) {
    let currentId = mediaId || '';
    const wrap = document.createElement('div');
    wrap.className = `study-img-picker ${compact ? 'is-compact' : ''}`;
    wrap.tabIndex = 0;

    const render = async () => {
      const url = currentId && !hidePreview ? await resolveMediaUrl(currentId) : '';
      wrap.innerHTML = `
        <div class="study-img-picker-bar">
          <div style="min-width:0;">
            <span class="field-label" style="margin:0;">${esc(label)}</span>
            ${!currentId ? `<div style="font-size:11px; color:var(--text-tertiary); margin-top:2px;">${esc(hint)}</div>` : ''}
          </div>
          <div class="wrap-flex" style="gap:6px; flex-shrink:0;">
            <button type="button" class="btn btn-xs study-ip-pick">${currentId ? 'Replace Image' : '+ Upload Image'}</button>
            ${currentId ? `<button type="button" class="btn btn-ghost btn-xs study-ip-clear" style="color:var(--red);">Remove</button>` : ''}
          </div>
        </div>
        ${url ? `
          <div class="study-img-picker-preview">
            <img src="${esc(url)}" alt="${esc(label)}" />
          </div>
        ` : ''}
      `;
      wrap.querySelector('.study-ip-pick')?.addEventListener('click', async () => {
        const res = await global.polykit?.study?.pickImage?.().catch(() => null);
        if (res?.success && res.mediaId) {
          if (res.dataUrl) mediaCache.set(res.mediaId, res.dataUrl);
          currentId = res.mediaId;
          onChange?.(currentId, res);
          render();
        }
      });
      wrap.querySelector('.study-ip-clear')?.addEventListener('click', () => {
        currentId = '';
        onChange?.('', null);
        render();
      });
    };

    wrap.addEventListener('dragover', (e) => {
      e.preventDefault();
      wrap.classList.add('is-drag-over');
    });
    wrap.addEventListener('dragleave', () => wrap.classList.remove('is-drag-over'));
    wrap.addEventListener('drop', async (e) => {
      e.preventDefault();
      wrap.classList.remove('is-drag-over');
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      const saved = await saveImageFile(file);
      if (saved) {
        currentId = saved.mediaId;
        onChange?.(currentId, saved);
        render();
      }
    });
    wrap.addEventListener('paste', async (e) => {
      const items = Array.from(e.clipboardData?.items || []);
      const imgItem = items.find((it) => it.type && it.type.startsWith('image/'));
      if (!imgItem) return;
      e.preventDefault();
      const file = imgItem.getAsFile();
      const saved = await saveImageFile(file);
      if (saved) {
        currentId = saved.mediaId;
        onChange?.(currentId, saved);
        render();
      }
    });

    render();
    return {
      el: wrap,
      setValue(nextId) {
        currentId = nextId || '';
        render();
      },
      getValue() {
        return currentId;
      },
    };
  }

  // =========================================================================
  // CANONICAL NORMALIZERS & TEMPLATE HELPERS
  // =========================================================================
  function getClozeBlankOptions(b) {
    if (Array.isArray(b?.options) && b.options.length) return b.options;
    if (Array.isArray(b?.choices) && b.choices.length) return b.choices;
    return [];
  }

  function getCanonicalDragItems(card) {
    return (Array.isArray(card?.dragItems) ? card.dragItems : []).map((it, idx) => ({
      id: String(it?.id || `item_${idx + 1}`),
      text: String(it?.text ?? it?.label ?? `Item ${idx + 1}`).trim(),
      group: Number(it?.group || 1),
      infinite: Boolean(it?.infinite),
      image: it?.image || '',
    }));
  }

  function getCanonicalImageZones(card) {
    return (Array.isArray(card?.dropzones) ? card.dropzones : []).map((z, idx) => ({
      id: String(z?.id || `zone_${idx + 1}`),
      label: String(z?.label || `Zone ${idx + 1}`).trim(),
      x: Number.isFinite(Number(z?.x)) ? Number(z.x) : 50,
      y: Number.isFinite(Number(z?.y)) ? Number(z.y) : 50,
      group: Number(z?.group || 1),
      correctItemId: String(z?.correctItemId ?? '').trim(),
    }));
  }

  function getCanonicalMarkers(card) {
    return (Array.isArray(card?.markers) ? card.markers : []).map((m, idx) => ({
      id: String(m?.id || `marker_${idx + 1}`),
      label: String(m?.label ?? `Marker ${idx + 1}`).trim(),
      count: Number.isFinite(Number(m?.count)) ? Number(m.count) : 0,
    }));
  }

  function getCanonicalMarkerZones(card) {
    return (Array.isArray(card?.dropzones) ? card.dropzones : []).map((z, idx) => ({
      id: String(z?.id || `zone_${idx + 1}`),
      label: String(z?.label || `Zone ${idx + 1}`).trim(),
      x: Number.isFinite(Number(z?.x)) ? Number(z.x) : 50,
      y: Number.isFinite(Number(z?.y)) ? Number(z.y) : 50,
      markerId: String(z?.markerId ?? '').trim(),
      shape: z?.shape || 'circle',
      coords: String(z?.coords || ''),
    }));
  }

  function splitTemplateTokens(templateStr) {
    const str = String(templateStr || '');
    const parts = [];
    const re = /\{\{(\d+)\}\}/g;
    let last = 0;
    let m;
    while ((m = re.exec(str)) !== null) {
      if (m.index > last) parts.push({ kind: 'text', value: str.slice(last, m.index) });
      parts.push({ kind: 'blank', index: Number(m[1]) });
      last = re.lastIndex;
    }
    if (last < str.length) parts.push({ kind: 'text', value: str.slice(last) });
    return parts;
  }

  function shuffleArray(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  function renderZoneBreakdownGrid(zones, items, placementsMap, { showExpected = true } = {}) {
    if (!Array.isArray(zones) || !zones.length) return '';
    return `
      <div class="study-zone-key-grid">
        ${zones.map((z, idx) => {
          const pickedId = placementsMap instanceof Map ? placementsMap.get(z.id) : (placementsMap && placementsMap[z.id]);
          const pickedItem = items.find((x) => x.id === pickedId);
          const corrItem = items.find((x) => x.id === z.correctItemId);
          const hasKey = Boolean(z.correctItemId);
          const ok = hasKey && pickedId === z.correctItemId;
          const cls = hasKey ? (ok ? 'is-correct' : 'is-wrong') : '';
          return `
            <div class="study-zone-key-row ${cls}">
              <span class="study-zone-num mono">#${idx + 1}</span>
              <span class="mono" style="font-weight:700;">${hasKey ? (ok ? '✓' : '✗') : '•'}</span>
              <span class="study-zone-key-placed">${esc(pickedItem?.text || '—')}</span>
              ${showExpected && hasKey && !ok && corrItem ? `<span class="study-zone-key-corr">→ ${esc(corrItem.text)}</span>` : ''}
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  // =========================================================================
  // UNIFIED QUESTION WIDGET (PRACTICE + EXAM + REVIEW)
  // =========================================================================
  // Question-type registry (Stage R4): new types add a file under features/study/questionTypes/ and call
  // PolyKitStudyWidgets.registerQuestionType(types, (q, deps) => boolean) instead of growing renderQuestionWidget.
  const QUESTION_TYPE_HANDLERS = new Map();
  function registerQuestionType(types, handler) {
    if (typeof handler !== 'function') throw new TypeError('registerQuestionType needs a handler function');
    for (const t of [].concat(types)) QUESTION_TYPE_HANDLERS.set(String(t), handler);
  }
  const QUESTION_TYPE_DEPS = Object.freeze({ esc, hydrateMedia, checkTextMatch, checkNumericInput, evaluateFormula });
  // Card-editor extras per plugin type (K2): { populate(card|null), render(host, deps), collect(out) -> card | { error } }.
  const MODAL_EXTRAS = new Map();
  const registerModalExtras = (type, ext) => MODAL_EXTRAS.set(String(type), ext);
  const addonTypes = () => global.PolyKitAddonQuestionTypes || null;

  /** The picture in the answer appears when the answer does, whatever the question type. */
  function withAnswerPicture({ stage, card, helpers = {} }) {
    const revealPracticeCard = (...args) => {
      const host = stage.querySelector('.study-flashcard-box') || stage;
      if (!stage.querySelector('.is-answer-picture')) {
        host.insertAdjacentHTML('beforeend', `<div class="is-answer-picture">${renderAnswerMediaTag(card)}</div>`);
        hydrateMedia(host);
      }
      return helpers.revealPracticeCard?.(...args);
    };
    return { ...helpers, revealPracticeCard };
  }

  /** A question drawn, with whatever addons add under PolyKit's types (api.study.extendType). */
  function renderQuestionWidget(options) {
    const drawn = renderQuestionBody(options.card?.answerImage ? { ...options, helpers: withAnswerPicture(options) } : options);
    if (drawn) addonTypes()?.extend?.(options);
    return drawn;
  }

  function renderQuestionBody({
    stage,
    card,
    mode = 'practice', // 'practice' | 'exam' | 'review'
    headerHtml = '',
    examAnswers = null,
    userAns = undefined,
    updateExamProgress = null,
    calcInstance = null,
    calcInstances = null,
    helpers = {},
  }) {
    if (!stage || !card) return false;
    const type = card.type;
    const isPractice = mode === 'practice';
    const isExam = mode === 'exam';
    const isReview = mode === 'review';
    const { recordSessionAccuracy, revealPracticeCard } = helpers || {};

    // Per-type renderers (Stage R4 seam) come first; an addon type whose addon is off shows as a flashcard.
    const registered = QUESTION_TYPE_HANDLERS.get(type)
      || (String(type || '').includes(':') ? QUESTION_TYPE_HANDLERS.get('flashcard') : null);
    if (registered) {
      return registered(
        { stage, card, type, mode, isPractice, isExam, isReview, headerHtml, examAnswers, userAns, updateExamProgress, calcInstance, calcInstances, helpers },
        QUESTION_TYPE_DEPS
      );
    }

    // 2. MCQ & TRUE/FALSE
    if (type === 'mcq' || type === 'truefalse') {
      const opts = type === 'truefalse' && !(card.options || []).length ? ['True', 'False'] : (card.options || []);
      const multi = Boolean(card.multiSelect) || (card.correctIndices || []).length > 1;
      if (isReview) {
        let corrSet = new Set(card.correctIndices || []);
        if (!corrSet.size && card.answerText) {
          const low = card.answerText.toLowerCase();
          opts.forEach((o, i) => { if (low.includes(String(o).toLowerCase())) corrSet.add(i); });
        }
        const userSet = new Set(Array.isArray(userAns) ? userAns : []);
        stage.innerHTML = `
          ${headerHtml}
          <div style="display:flex; flex-direction:column; gap:7px;">
            ${opts.map((opt, idx) => {
              const isCorr = corrSet.has(idx);
              const isPicked = userSet.has(idx);
              const cls = isCorr ? 'is-correct' : isPicked ? 'is-wrong' : '';
              const marker = isCorr && isPicked ? '✓ Your pick' : isCorr ? '✓ Correct' : isPicked ? '✗ Your pick' : '';
              return `
                <div class="study-mcq-opt ${cls}" style="cursor:default; justify-content:space-between;">
                  <div class="row-flex" style="gap:10px;"><span class="mono" style="font-weight:700; min-width:22px;">${String.fromCharCode(65 + idx)}.</span><span>${esc(opt)}</span></div>
                  ${marker ? `<span class="mono" style="font-size:11px; flex-shrink:0;">${esc(marker)}</span>` : ''}
                </div>
              `;
            }).join('')}
          </div>
        `;
        hydrateMedia(stage);
        return true;
      }

      const saved = isExam
        ? new Set(Array.isArray(examAnswers?.get(card.id)) ? examAnswers.get(card.id) : [])
        : new Set();

      stage.innerHTML = `
        ${headerHtml}
        <div style="font-size:11.5px; color:var(--text-tertiary);">
          ${isExam
            ? (multi ? 'Select all that apply.' : 'Select one answer.')
            : (multi ? 'Select all matching options, then check answer.' : 'Pick an option to check and rate recall.')}
        </div>
        <div id="study-mcq-list" style="display:flex; flex-direction:column; gap:8px;">
          ${opts.map((opt, idx) => `
            <button type="button" class="study-mcq-opt ${saved.has(idx) ? 'is-selected' : ''}" data-opt-idx="${idx}">
              <span class="mono" style="font-weight:700; min-width:22px;">${String.fromCharCode(65 + idx)}.</span>
              <span>${esc(opt)}</span>
            </button>
          `).join('')}
        </div>
        ${isPractice ? `
          <div id="study-q-feedback" class="hidden study-feedback-box"></div>
          <div class="wrap-flex" id="study-practice-reveal-wrap">
            ${multi ? `<button type="button" class="btn btn-primary btn-sm" id="btn-study-check-mcq">Check Answer</button>` : ''}
            <button type="button" class="btn btn-sm" id="btn-practice-reveal">Show Answer [Space]</button>
          </div>
        ` : ''}
      `;
      hydrateMedia(stage);

      if (isExam) {
        stage.querySelectorAll('.study-mcq-opt').forEach((btn) => {
          btn.addEventListener('click', () => {
            const i = Number(btn.dataset.optIdx);
            if (!multi) {
              saved.clear();
              saved.add(i);
            } else {
              if (saved.has(i)) saved.delete(i);
              else saved.add(i);
            }
            examAnswers?.set(card.id, [...saved]);
            stage.querySelectorAll('.study-mcq-opt').forEach((b) => {
              b.classList.toggle('is-selected', saved.has(Number(b.dataset.optIdx)));
            });
            updateExamProgress?.();
          });
        });
        return true;
      }

      const evaluateMcq = () => {
        let correctSet = new Set(card.correctIndices || []);
        if (!correctSet.size && card.answerText) {
          const lowerAns = card.answerText.toLowerCase();
          opts.forEach((o, i) => {
            if (lowerAns.includes(String(o).toLowerCase())) correctSet.add(i);
          });
        }
        const fb = stage.querySelector('#study-q-feedback');
        fb?.classList.remove('hidden');
        stage.querySelector('#study-practice-reveal-wrap')?.classList.add('hidden');
        if (!correctSet.size) {
          stage.querySelectorAll('.study-mcq-opt').forEach((b) => b.classList.remove('is-correct', 'is-wrong'));
          if (fb) fb.innerHTML = `<strong>The answer key is not out yet (ungraded attempt).</strong>${card.explanation ? `<div style="margin-top:4px; color:var(--text-secondary);">${esc(card.explanation)}</div>` : ''}`;
          revealPracticeCard?.(card, 3);
          return;
        }
        stage.querySelectorAll('.study-mcq-opt').forEach((b) => {
          const idx = Number(b.dataset.optIdx);
          b.classList.remove('is-correct', 'is-wrong');
          if (correctSet.has(idx)) b.classList.add('is-correct');
          else if (saved.has(idx)) b.classList.add('is-wrong');
        });
        const isCorrect = saved.size > 0 && saved.size === correctSet.size && [...saved].every((x) => correctSet.has(x));
        if (fb) {
          const ansStr = card.answerText || [...correctSet].map((i) => opts[i]).join(', ');
          fb.innerHTML = `<strong>${saved.size ? (isCorrect ? '✓ Correct!' : '✗ Incorrect — Answer:') : 'Answer Key:'}</strong> ${esc(ansStr)}${card.explanation ? `<div style="margin-top:4px; color:var(--text-secondary);">${esc(card.explanation)}</div>` : ''}`;
        }
        if (saved.size > 0) recordSessionAccuracy?.(isCorrect);
        revealPracticeCard?.(card, saved.size > 0 ? (isCorrect ? 3 : 1) : 3);
      };

      stage.querySelectorAll('.study-mcq-opt').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = Number(btn.dataset.optIdx);
          if (!multi) {
            saved.clear();
            stage.querySelectorAll('.study-mcq-opt').forEach((b) => b.classList.remove('is-selected'));
            saved.add(i);
            btn.classList.add('is-selected');
            evaluateMcq();
          } else {
            if (saved.has(i)) {
              saved.delete(i);
              btn.classList.remove('is-selected');
            } else {
              saved.add(i);
              btn.classList.add('is-selected');
            }
          }
        });
      });
      stage.querySelector('#btn-study-check-mcq')?.addEventListener('click', evaluateMcq);
      stage.querySelector('#btn-practice-reveal')?.addEventListener('click', evaluateMcq);
      return true;
    }

    // 3. MATCHING
    if (type === 'match') {
      const pairs = card.pairs || [];
      const choices = [...new Set([
        ...pairs.map((p) => p.match).filter(Boolean),
        ...(Array.isArray(card.options) ? card.options : []).filter(Boolean),
      ])].sort((a, b) => a.localeCompare(b));
      const hasMatchKey = pairs.some((p) => Boolean(p.match));
      const savedMap = isReview ? (userAns && typeof userAns === 'object' ? userAns : {}) : (isExam ? (examAnswers?.get(card.id) || {}) : {});

      stage.innerHTML = `
        ${headerHtml}
        ${!isReview ? `<div style="font-size:11.5px; color:var(--text-tertiary);">${isExam ? 'Match each row with its corresponding option.' : 'Match every row — feedback and rating intervals appear once checked.'}</div>` : ''}
        <div style="display:flex; flex-direction:column; gap:8px;" id="study-match-rows">
          ${pairs.map((p, idx) => {
            const val = savedMap[idx] || '';
            const ok = isReview && hasMatchKey && val === p.match;
            const rowCls = isReview && hasMatchKey ? (ok ? 'is-correct' : 'is-wrong') : '';
            return `
              <div class="study-match-row ${rowCls}" data-pair-idx="${idx}">
                <div style="font-size:13px; font-weight:600;">${esc(p.prompt)}</div>
                <select class="select study-match-select" data-pair-idx="${idx}" ${isReview ? 'disabled' : ''}>
                  <option value="">Choose match...</option>
                  ${choices.map((ch) => `<option value="${esc(ch)}" ${val === ch ? 'selected' : ''}>${esc(ch)}</option>`).join('')}
                </select>
              </div>
            `;
          }).join('')}
        </div>
        ${isPractice ? `
          <div id="study-q-feedback" class="hidden study-feedback-box"></div>
          <div class="wrap-flex" id="study-practice-reveal-wrap">
            <button type="button" class="btn btn-primary btn-sm" id="btn-practice-reveal">Check Matches [Space]</button>
          </div>
        ` : ''}
      `;
      hydrateMedia(stage);

      if (isReview) return true;
      if (isExam) {
        stage.querySelectorAll('.study-match-select').forEach((sel) => {
          sel.addEventListener('change', () => {
            const cur = { ...(examAnswers?.get(card.id) || {}) };
            cur[Number(sel.dataset.pairIdx)] = sel.value;
            examAnswers?.set(card.id, cur);
            updateExamProgress?.();
          });
        });
        return true;
      }

      const evaluateMatches = () => {
        const fb = stage.querySelector('#study-q-feedback');
        fb?.classList.remove('hidden');
        stage.querySelector('#study-practice-reveal-wrap')?.classList.add('hidden');
        if (!hasMatchKey) {
          if (fb) fb.innerHTML = `<strong>The answer key is not out yet (ungraded attempt).</strong>${card.explanation ? `<div style="margin-top:4px; color:var(--text-secondary);">${esc(card.explanation)}</div>` : ''}`;
          revealPracticeCard?.(card, 3);
          return;
        }
        let right = 0;
        stage.querySelectorAll('.study-match-row').forEach((row) => {
          const idx = Number(row.dataset.pairIdx);
          const sel = row.querySelector('select')?.value || '';
          const ok = pairs[idx] && sel === pairs[idx].match;
          if (ok) right += 1;
          row.classList.remove('is-correct', 'is-wrong');
          row.classList.add(ok ? 'is-correct' : 'is-wrong');
        });
        const allRight = pairs.length > 0 && right === pairs.length;
        if (fb) {
          fb.innerHTML = `<strong>${right} / ${pairs.length} matched correctly.</strong>` +
            `<div style="margin-top:4px; color:var(--text-secondary); white-space:pre-wrap;">${esc(pairs.map((p) => `${p.prompt} → ${p.match}`).join('\n'))}</div>`;
        }
        recordSessionAccuracy?.(allRight);
        revealPracticeCard?.(card, allRight ? 3 : 1);
      };
      stage.querySelectorAll('.study-match-select').forEach((sel) => {
        sel.addEventListener('change', () => {
          const allChosen = Array.from(stage.querySelectorAll('.study-match-select')).every((s) => Boolean(s.value));
          if (allChosen) evaluateMatches();
        });
      });
      stage.querySelector('#btn-practice-reveal')?.addEventListener('click', evaluateMatches);
      return true;
    }

    // 6. CALCULATED
    if (type === 'calculated') {
      if (isReview || isExam) {
        const storedInst = calcInstance || (calcInstances && typeof calcInstances.get === 'function' ? calcInstances.get(card.id) : null);
        const inst = instantiateCalculated(card, false, storedInst);
        if (isExam && calcInstances && typeof calcInstances.set === 'function' && !calcInstances.has(card.id)) {
          calcInstances.set(card.id, inst);
        }
        const varEntries = Object.entries(inst.vars || {});
        const unit = inst.unit || card.unit || '';
        const substitutedHeader = substituteCalcVars(headerHtml, inst.vars);
        const dynHeader = (card.prompt && inst.renderedPrompt && inst.renderedPrompt !== card.prompt && !substitutedHeader.includes(inst.renderedPrompt)
          ? substitutedHeader.replace(esc(card.prompt), esc(inst.renderedPrompt))
          : substitutedHeader) +
          (varEntries.length ? `<div class="wrap-flex" style="gap:6px;">${varEntries.map(([k, v]) => `<span class="pill pill-accent mono">${esc(k)} = ${v}</span>`).join('')}</div>` : '');
        if (isReview) {
          const val = String(userAns ?? '').trim();
          const ok = Number.isFinite(inst.expected) && checkNumericInput(val, inst.expected, inst.tolerance, unit).ok;
          const cls = Number.isFinite(inst.expected) ? (ok ? 'is-correct' : 'is-wrong') : '';
          stage.innerHTML = `
            ${dynHeader}
            <div class="row-flex" style="gap:8px; align-items:center;">
              <input type="text" class="input study-inline-review-input ${cls}" style="max-width:240px;" disabled value="${esc(val)}" placeholder="No answer entered" />
              ${unit ? `<span class="mono pill pill-neutral">Unit: ${esc(unit)}</span>` : ''}
            </div>
          `;
          hydrateMedia(stage);
          return true;
        }
        const cur = String(examAnswers?.get(card.id) ?? '');
        stage.innerHTML = `
          ${dynHeader}
          <div class="row-flex" style="gap:8px; align-items:center;">
            <input type="number" step="any" id="study-exam-num" class="input" style="max-width:240px;" value="${esc(cur)}" placeholder="Enter calculated value..." />
            ${unit ? `<span class="mono pill pill-neutral">Unit: ${esc(unit)}</span>` : ''}
          </div>
        `;
        hydrateMedia(stage);
        stage.querySelector('#study-exam-num')?.addEventListener('input', (e) => {
          examAnswers?.set(card.id, e.target.value);
          updateExamProgress?.();
        });
        return true;
      }

      const renderCalc = (regen = false) => {
        const inst = instantiateCalculated(card, regen);
        const varEntries = Object.entries(inst.vars || {});
        const dynPrompt = inst.renderedPrompt || card.prompt || '';
        const fullHeader = card.prompt && dynPrompt !== card.prompt
          ? headerHtml.replace(esc(card.prompt), esc(dynPrompt))
          : headerHtml;
        const unitHint = inst.unit ? `<span class="mono pill pill-neutral">Unit: ${esc(inst.unit)}</span>` : '';
        stage.innerHTML = `
          ${fullHeader}
          ${varEntries.length ? `
            <div class="wrap-flex" style="gap:6px; align-items:center;">
              ${varEntries.map(([k, v]) => `<span class="pill pill-accent mono">${esc(k)} = ${v}</span>`).join('')}
              <button type="button" class="btn btn-ghost btn-xs" id="btn-calc-regen">↻ New Values</button>
            </div>
          ` : ''}
          <div class="row-flex" style="gap:8px; align-items:center;">
            <input type="number" step="any" id="study-calc-input" class="input" style="max-width:240px;" placeholder="Enter calculated value..." />
            ${unitHint}
          </div>
          <div id="study-q-feedback" class="hidden study-feedback-box"></div>
          <div class="wrap-flex" id="study-practice-reveal-wrap">
            <button type="button" class="btn btn-primary btn-sm" id="btn-study-check-calc">Check Answer</button>
            <button type="button" class="btn btn-sm" id="btn-practice-reveal">Show Formula &amp; Answer [Space]</button>
          </div>
        `;
        hydrateMedia(stage);
        stage.querySelector('#btn-calc-regen')?.addEventListener('click', () => renderCalc(true));
        const evalCalc = (checked) => {
          const val = stage.querySelector('#study-calc-input')?.value || '';
          const fb = stage.querySelector('#study-q-feedback');
          fb?.classList.remove('hidden');
          stage.querySelector('#study-practice-reveal-wrap')?.classList.add('hidden');
          const res = checkNumericInput(val, inst.expected, inst.tolerance, inst.unit);
          const expectedStr = Number.isFinite(inst.expected) ? `${Number(inst.expected.toFixed(4))}${inst.unit ? ` ${inst.unit}` : ''}` : (card.answerText || '—');
          const formulaNote = inst.formula && inst.formula !== String(inst.expected) ? ` <span class="mono" style="opacity:0.75;">[${esc(inst.formula)}]</span>` : '';
          if (fb) {
            fb.innerHTML = `<strong>${checked && val ? (res.ok ? '✓ Correct!' : '✗ Expected:') : 'Answer:'}</strong> ${esc(expectedStr)}${formulaNote}${card.explanation ? `<div style="margin-top:4px; color:var(--text-secondary);">${esc(card.explanation)}</div>` : ''}`;
          }
          if (checked && val) recordSessionAccuracy?.(res.ok);
          revealPracticeCard?.(card, checked && val ? (res.ok ? 3 : 1) : 3);
        };
        stage.querySelector('#study-calc-input')?.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); evalCalc(true); }
        });
        stage.querySelector('#btn-study-check-calc')?.addEventListener('click', () => evalCalc(true));
        stage.querySelector('#btn-practice-reveal')?.addEventListener('click', () => evalCalc(false));
      };
      renderCalc(false);
      return true;
    }

    // 7. CLOZE & GAPSELECT (Rich HTML template + inline blanks)
    if (type === 'cloze' || type === 'gapselect') {
      const list = type === 'cloze' ? (card.blanks || []) : (card.gaps || []);
      const byIdx = new Map(list.map((b, i) => [Number(b.index ?? i + 1), b]));
      const choices = Array.isArray(card.choices) ? card.choices : [];
      const saved = isReview
        ? { ...(userAns && typeof userAns === 'object' ? userAns : {}) }
        : isExam
          ? { ...(examAnswers?.get(card.id) || {}) }
          : {};

      const hasTemplate = Boolean(card.templateHtml || card.template);
      const bodyHtml = hasTemplate
        ? renderRichTemplateWithSlots(card, (idx) => {
            const item = byIdx.get(idx) || { index: idx, group: 1 };
            const curVal = String(saved[idx] || '');
            let statusCls = '';
            if (isReview && item.answer) {
              const ok = type === 'cloze' && item.kind === 'numerical'
                ? checkNumericInput(curVal, Number(item.answer), item.tolerance ?? 0.01).ok
                : checkTextMatch(curVal, Array.isArray(item.acceptedAnswers) && item.acceptedAnswers.length ? item.acceptedAnswers : [item.answer], Boolean(item.caseSensitive));
              statusCls = ok ? 'is-correct' : 'is-wrong';
            }
            const disabledAttr = isReview ? 'disabled' : '';
            if (type === 'cloze' && item.kind !== 'mcq' && item.kind !== 'multichoice') {
              return `<input type="text" class="study-cloze-input ${statusCls}" data-blank-idx="${idx}" value="${esc(curVal)}" placeholder="Blank ${idx}" ${disabledAttr} />`;
            }
            const rawPool = type === 'cloze'
              ? getClozeBlankOptions(item)
              : choices.filter((c) => !c.group || !item.group || Number(c.group) === Number(item.group)).map((c) => c.text);
            const opts = (rawPool.length ? rawPool : choices.map((c) => c.text)).filter(Boolean);
            return `<select class="study-cloze-select ${statusCls}" data-blank-idx="${idx}" ${disabledAttr}><option value="">[${idx}] Choose...</option>${opts.map((o) => `<option value="${esc(o)}" ${curVal === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
          })
        : list.map((b, i) => {
            const idx = Number(b.index ?? i + 1);
            const curVal = String(saved[idx] || '');
            const opts = type === 'cloze'
              ? getClozeBlankOptions(b)
              : choices.filter((c) => !c.group || !b.group || Number(c.group) === Number(b.group)).map((c) => c.text);
            const disabledAttr = isReview ? 'disabled' : '';
            let statusCls = '';
            if (isReview && b.answer) {
              const ok = type === 'cloze' && b.kind === 'numerical'
                ? checkNumericInput(curVal, Number(b.answer), b.tolerance ?? 0.01).ok
                : checkTextMatch(curVal, Array.isArray(b.acceptedAnswers) && b.acceptedAnswers.length ? b.acceptedAnswers : [b.answer], Boolean(b.caseSensitive));
              statusCls = ok ? 'is-correct' : 'is-wrong';
            }
            if (type === 'cloze' && b.kind !== 'mcq' && b.kind !== 'multichoice') {
              return `<div class="row-flex" style="gap:8px; margin:6px 0;"><span class="mono pill pill-neutral">[${idx}]</span><input type="text" class="input study-cloze-input ${statusCls}" style="max-width:260px;" data-blank-idx="${idx}" value="${esc(curVal)}" placeholder="Answer for blank ${idx}" ${disabledAttr} /></div>`;
            }
            return `<div class="row-flex" style="gap:8px; margin:6px 0;"><span class="mono pill pill-neutral">[${idx}]</span><select class="select study-cloze-select ${statusCls}" style="max-width:280px;" data-blank-idx="${idx}" ${disabledAttr}><option value="">Choose...</option>${opts.map((ch) => `<option value="${esc(ch)}" ${curVal === ch ? 'selected' : ''}>${esc(ch)}</option>`).join('')}</select></div>`;
          }).join('');

      stage.innerHTML = `
        ${headerHtml}
        <div class="study-cloze-body">${bodyHtml || esc(card.prompt)}</div>
        ${isPractice ? `
          <div id="study-q-feedback" class="hidden study-feedback-box"></div>
          <div class="wrap-flex" id="study-practice-reveal-wrap">
            <button type="button" class="btn btn-primary btn-sm" id="btn-study-check-cloze">${type === 'cloze' ? 'Check Blanks' : 'Check Answers'}</button>
            <button type="button" class="btn btn-sm" id="btn-practice-reveal">Show Answers [Space]</button>
          </div>
        ` : ''}
      `;
      hydrateMedia(stage);

      if (isReview) return true;
      if (isExam) {
        stage.querySelectorAll('[data-blank-idx]').forEach((el) => {
          const ev = el.tagName === 'SELECT' ? 'change' : 'input';
          el.addEventListener(ev, () => {
            const cur = { ...(examAnswers?.get(card.id) || {}) };
            cur[Number(el.dataset.blankIdx)] = el.value;
            examAnswers?.set(card.id, cur);
            updateExamProgress?.();
          });
        });
        return true;
      }

      const evalBlanks = () => {
        let right = 0;
        const summary = [];
        stage.querySelectorAll('[data-blank-idx]').forEach((el) => {
          const idx = Number(el.dataset.blankIdx);
          const item = byIdx.get(idx);
          const ans = String(el.value || '').trim();
          let ok = false;
          if (item && item.answer) {
            if (type === 'cloze' && item.kind === 'numerical') {
              ok = checkNumericInput(ans, Number(item.answer), item.tolerance ?? 0.01).ok;
            } else if (type === 'cloze') {
              const keys = Array.isArray(item.acceptedAnswers) && item.acceptedAnswers.length ? item.acceptedAnswers : [item.answer];
              ok = checkTextMatch(ans, keys, Boolean(item.caseSensitive));
            } else {
              ok = ans === item.answer;
            }
          }
          el.classList.remove('is-correct', 'is-wrong');
          if (item && item.answer) {
            el.classList.add(ok ? 'is-correct' : 'is-wrong');
            if (ok) right += 1;
            summary.push(`[${idx}] ${item.answer}`);
          }
        });
        const totalB = list.filter((b) => b.answer).length;
        const allOk = totalB > 0 && right === totalB;
        const fb = stage.querySelector('#study-q-feedback');
        fb?.classList.remove('hidden');
        stage.querySelector('#study-practice-reveal-wrap')?.classList.add('hidden');
        if (fb) {
          fb.innerHTML = `<strong>${totalB ? `${right} / ${totalB} correct.` : 'Answers:'}</strong><div style="margin-top:4px; color:var(--text-secondary);">${esc(summary.join(' · ') || card.answerText)}</div>${card.explanation ? `<div style="margin-top:4px; color:var(--text-secondary);">${esc(card.explanation)}</div>` : ''}`;
        }
        if (totalB > 0) recordSessionAccuracy?.(allOk);
        revealPracticeCard?.(card, totalB > 0 ? (allOk ? 3 : 1) : 3);
      };
      stage.querySelector('#btn-study-check-cloze')?.addEventListener('click', evalBlanks);
      stage.querySelector('#btn-practice-reveal')?.addEventListener('click', evalBlanks);
      return true;
    }

    // 8. DDWTOS (Drag Words into Text — UNIFIED across Practice, Exam & Review + Click-to-Select + Rich HTML)
    if (type === 'ddwtos') {
      const gaps = Array.isArray(card.gaps) ? card.gaps : [];
      const rawChoices = Array.isArray(card.choices) && card.choices.length
        ? card.choices
        : gaps.map((g) => ({ text: g.answer, group: g.group || 1, infinite: false })).filter((c) => c.text);
      const choices = rawChoices.map((c, i) => ({ id: i, text: c.text, group: Number(c.group || 1), infinite: Boolean(c.infinite) }));
      const byIdx = new Map(gaps.map((g, i) => [Number(g.index ?? i + 1), g]));
      const placed = new Map();

      // Hydrate saved state in Exam or Review mode
      const savedMap = isReview
        ? (userAns && typeof userAns === 'object' ? userAns : null)
        : isExam
          ? (examAnswers?.get(card.id) && typeof examAnswers.get(card.id) === 'object' ? examAnswers.get(card.id) : null)
          : null;
      if (savedMap) {
        const takenIds = new Set();
        for (const g of gaps) {
          const gIdx = Number(g.index);
          const txt = String(savedMap[gIdx] || '').trim();
          if (!txt) continue;
          const match = choices.find((c) => c.text === txt && (!g.group || !c.group || Number(g.group) === Number(c.group)) && (c.infinite || !takenIds.has(c.id)))
            || choices.find((c) => c.text === txt && (c.infinite || !takenIds.has(c.id)))
            || choices.find((c) => c.text === txt);
          if (match) {
            placed.set(gIdx, match);
            if (!match.infinite) takenIds.add(match.id);
          }
        }
      }

      let selectedChoiceId = null;
      let selectedGapIdx = null;
      let graded = isReview;

      const syncExamMap = () => {
        if (!isExam) return;
        const out = {};
        for (const [gIdx, ch] of placed.entries()) out[gIdx] = ch.text;
        examAnswers?.set(card.id, out);
        updateExamProgress?.();
      };

      const renderDdwtos = () => {
        const usedIds = new Set([...placed.values()].filter((c) => !c.infinite).map((c) => c.id));
        const activeChip = selectedChoiceId !== null ? choices.find((c) => c.id === selectedChoiceId) : null;

        const bodyHtml = renderRichTemplateWithSlots(card, (slotIdx) => {
          const g = byIdx.get(slotIdx) || { index: slotIdx, group: 1 };
          const cur = placed.get(slotIdx);
          const color = GROUP_COLORS[(Math.max(1, Number(g.group || 1)) - 1) % GROUP_COLORS.length];
          const isGroupReady = activeChip && (!g.group || !activeChip.group || Number(g.group) === Number(activeChip.group));
          let cls = 'study-drop-slot';
          if (cur) cls += ' is-filled';
          if (!graded && selectedGapIdx === slotIdx) cls += ' is-active';
          if (!graded && isGroupReady) cls += ' is-target-ready';
          if (graded && g.answer) cls += cur && cur.text === g.answer ? ' is-correct' : ' is-wrong';
          return `<button type="button" class="${cls}" data-slot-idx="${slotIdx}" style="--slot-color:${color};" ${isReview ? 'disabled' : ''}>${cur ? esc(cur.text) : `[${slotIdx}]`}</button>`;
        });

        const avail = choices.filter((c) => !usedIds.has(c.id));
        stage.innerHTML = `
          ${headerHtml}
          ${!isReview ? `<div style="font-size:11.5px; color:var(--text-tertiary);">Drag an option onto a blank, or click an option to highlight it then click a target blank. Click a filled blank to remove.</div>` : ''}
          <div class="study-cloze-body">${bodyHtml}</div>
          ${!isReview ? `
            <div class="study-dd-tray" id="study-dd-tray">
              ${avail.length ? avail.map((c) => {
                const col = GROUP_COLORS[(Math.max(1, c.group) - 1) % GROUP_COLORS.length];
                const isSel = selectedChoiceId === c.id;
                return `<button type="button" class="study-dd-chip ${isSel ? 'is-selected' : ''}" draggable="${!graded}" data-chip-id="${c.id}" style="--chip-color:${col};"><span class="study-dd-dot"></span>${esc(c.text)}${c.infinite ? ' <span class="mono" style="opacity:0.6;">∞</span>' : ''}</button>`;
              }).join('') : `<span style="font-size:11.5px; color:var(--text-tertiary);">All non-reusable words placed — click a filled blank to return its word.</span>`}
            </div>
          ` : ''}
          ${isPractice ? `
            <div id="study-q-feedback" class="hidden study-feedback-box"></div>
            <div class="wrap-flex" id="study-practice-reveal-wrap">
              <button type="button" class="btn btn-primary btn-sm" id="btn-study-check-ddwtos">Check Words</button>
              <button type="button" class="btn btn-sm" id="btn-practice-reveal">Show Answers [Space]</button>
            </div>
          ` : ''}
        `;
        hydrateMedia(stage);

        if (isReview) return;

        const placeInSlot = (slotIdx, choiceId) => {
          const ch = choices.find((x) => x.id === choiceId);
          const g = byIdx.get(slotIdx);
          if (!ch) return false;
          if (g && g.group && ch.group && Number(g.group) !== Number(ch.group)) return false;
          placed.set(slotIdx, ch);
          selectedChoiceId = null;
          selectedGapIdx = null;
          syncExamMap();
          renderDdwtos();
          return true;
        };

        stage.querySelectorAll('[data-slot-idx]').forEach((btn) => {
          const idx = Number(btn.dataset.slotIdx);
          btn.addEventListener('click', () => {
            if (graded) return;
            if (selectedChoiceId !== null) {
              if (placeInSlot(idx, selectedChoiceId)) return;
            }
            if (placed.has(idx)) {
              placed.delete(idx);
              selectedGapIdx = null;
              syncExamMap();
            } else {
              selectedGapIdx = selectedGapIdx === idx ? null : idx;
            }
            renderDdwtos();
          });
          btn.addEventListener('dragover', (e) => { e.preventDefault(); btn.classList.add('is-drag-over'); });
          btn.addEventListener('dragleave', () => btn.classList.remove('is-drag-over'));
          btn.addEventListener('drop', (e) => {
            e.preventDefault();
            btn.classList.remove('is-drag-over');
            if (graded) return;
            const cid = Number(e.dataTransfer?.getData('text/plain'));
            if (Number.isFinite(cid)) placeInSlot(idx, cid);
          });
        });

        stage.querySelectorAll('[data-chip-id]').forEach((chip) => {
          const cid = Number(chip.dataset.chipId);
          chip.addEventListener('dragstart', (e) => e.dataTransfer?.setData('text/plain', String(cid)));
          chip.addEventListener('click', () => {
            if (graded) return;
            if (selectedGapIdx !== null) {
              if (placeInSlot(selectedGapIdx, cid)) return;
            }
            selectedChoiceId = selectedChoiceId === cid ? null : cid;
            renderDdwtos();
          });
        });

        if (isPractice) {
          const showResult = () => {
            graded = true;
            selectedChoiceId = null;
            selectedGapIdx = null;
            renderDdwtos();
            const totalG = gaps.filter((g) => g.answer).length;
            let right = 0;
            const summary = gaps.map((g) => {
              const p = placed.get(Number(g.index));
              if (g.answer && p && p.text === g.answer) right += 1;
              return `[${g.index}] ${g.answer || '—'}`;
            });
            const allOk = totalG > 0 && right === totalG;
            const fb = stage.querySelector('#study-q-feedback');
            fb?.classList.remove('hidden');
            stage.querySelector('#study-practice-reveal-wrap')?.classList.add('hidden');
            if (fb) fb.innerHTML = `<strong>${totalG ? `${right} / ${totalG} placed correctly.` : 'Answers:'}</strong><div style="margin-top:4px; color:var(--text-secondary);">${esc(summary.join(' · '))}</div>`;
            if (totalG > 0) recordSessionAccuracy?.(allOk);
            revealPracticeCard?.(card, totalG > 0 ? (allOk ? 3 : 1) : 3);
          };
          stage.querySelector('#btn-study-check-ddwtos')?.addEventListener('click', showResult);
          stage.querySelector('#btn-practice-reveal')?.addEventListener('click', showResult);
        }
      };
      renderDdwtos();
      return true;
    }

    // 9. ORDERING (UNIFIED across Practice, Exam & Review)
    if (type === 'ordering') {
      const targetOrder = Array.isArray(card.items) ? card.items.slice() : [];
      let current;
      if (isReview) {
        current = Array.isArray(userAns) && userAns.length ? userAns.slice() : targetOrder.slice();
      } else if (isExam) {
        if (!Array.isArray(examAnswers?.get(card.id))) {
          let init = shuffleArray(targetOrder);
          if (targetOrder.length > 1 && init.every((v, i) => v === targetOrder[i])) init = [...targetOrder.slice(1), targetOrder[0]];
          examAnswers?.set(card.id, init);
        }
        current = examAnswers.get(card.id).slice();
      } else {
        current = shuffleArray(targetOrder);
        if (targetOrder.length > 1 && current.every((v, i) => v === targetOrder[i])) {
          current = [...targetOrder.slice(1), targetOrder[0]];
        }
      }
      let graded = isReview;
      let dragIdx = null;

      const renderOrder = () => {
        stage.innerHTML = `
          ${headerHtml}
          ${!isReview ? `<div style="font-size:11.5px; color:var(--text-tertiary);">Drag items or use ↑ / ↓ arrows to put them in the right sequence (top to bottom).</div>` : ''}
          <div id="study-order-list" style="display:flex; flex-direction:column; gap:7px;">
            ${current.map((item, idx) => {
              const ok = graded && targetOrder[idx] === item;
              const cls = graded && card.answerKnown !== false ? (ok ? 'is-correct' : 'is-wrong') : '';
              return `
                <div class="study-order-row ${cls}" draggable="${!graded}" data-ord-idx="${idx}" style="${isReview ? 'cursor:default;' : ''}">
                  <span class="study-order-num mono">${idx + 1}</span>
                  <span style="flex:1; font-size:13px; font-weight:600;">${esc(item)}</span>
                  ${!graded ? `
                    <div class="row-flex" style="gap:4px;">
                      <button type="button" class="btn btn-ghost btn-xs" data-move-up="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
                      <button type="button" class="btn btn-ghost btn-xs" data-move-dn="${idx}" ${idx === current.length - 1 ? 'disabled' : ''}>↓</button>
                    </div>
                  ` : card.answerKnown !== false ? `<span class="mono" style="font-size:11px; color:${ok ? 'var(--green)' : 'var(--red)'};">${ok ? '✓' : `#${targetOrder.indexOf(item) + 1}`}</span>` : ''}
                </div>
              `;
            }).join('')}
          </div>
          ${isPractice ? `
            <div id="study-q-feedback" class="hidden study-feedback-box"></div>
            <div class="wrap-flex" id="study-practice-reveal-wrap">
              <button type="button" class="btn btn-primary btn-sm" id="btn-study-check-order">Check Order</button>
              <button type="button" class="btn btn-sm" id="btn-practice-reveal">Show Correct Order [Space]</button>
            </div>
          ` : ''}
        `;
        hydrateMedia(stage);
        if (isReview) return;

        const saveOrder = () => {
          if (isExam) {
            examAnswers?.set(card.id, current.slice());
            updateExamProgress?.();
          }
          renderOrder();
        };

        stage.querySelectorAll('[data-move-up]').forEach((b) => b.addEventListener('click', () => {
          const i = Number(b.dataset.moveUp);
          if (i > 0) { [current[i - 1], current[i]] = [current[i], current[i - 1]]; saveOrder(); }
        }));
        stage.querySelectorAll('[data-move-dn]').forEach((b) => b.addEventListener('click', () => {
          const i = Number(b.dataset.moveDn);
          if (i < current.length - 1) { [current[i + 1], current[i]] = [current[i], current[i + 1]]; saveOrder(); }
        }));
        stage.querySelectorAll('.study-order-row').forEach((row) => {
          const idx = Number(row.dataset.ordIdx);
          row.addEventListener('dragstart', () => { dragIdx = idx; row.classList.add('is-dragging'); });
          row.addEventListener('dragend', () => row.classList.remove('is-dragging'));
          row.addEventListener('dragover', (e) => e.preventDefault());
          row.addEventListener('drop', (e) => {
            e.preventDefault();
            if (dragIdx === null || dragIdx === idx || graded) return;
            const moved = current.splice(dragIdx, 1)[0];
            current.splice(idx, 0, moved);
            dragIdx = null;
            saveOrder();
          });
        });

        if (isPractice) {
          const showOrderResult = () => {
            graded = true;
            renderOrder();
            const right = current.filter((item, i) => item === targetOrder[i]).length;
            const allOk = targetOrder.length > 0 && right === targetOrder.length;
            const fb = stage.querySelector('#study-q-feedback');
            fb?.classList.remove('hidden');
            stage.querySelector('#study-practice-reveal-wrap')?.classList.add('hidden');
            if (fb) {
              fb.innerHTML = `<strong>${card.answerKnown !== false ? `${right} / ${targetOrder.length} positions exact.` : 'Order Key:'}</strong><ol style="margin:6px 0 0 18px; padding:0; color:var(--text-secondary);">${targetOrder.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>`;
            }
            if (card.answerKnown !== false) recordSessionAccuracy?.(allOk);
            revealPracticeCard?.(card, card.answerKnown !== false ? (allOk ? 3 : 1) : 3);
          };
          stage.querySelector('#btn-study-check-order')?.addEventListener('click', showOrderResult);
          stage.querySelector('#btn-practice-reveal')?.addEventListener('click', showOrderResult);
        }
      };
      renderOrder();
      return true;
    }

    // 10. DDIMAGEORTEXT (UNIFIED across Practice, Exam & Review + Zoom + Click-to-Select + Clean Dropzones)
    if (type === 'ddimageortext') {
      const items = getCanonicalDragItems(card);
      const zones = getCanonicalImageZones(card);
      const bgRef = card.backgroundImage || card.backgroundImageUrl || '';
      const placements = new Map();

      const savedMap = isReview
        ? (userAns && typeof userAns === 'object' ? userAns : null)
        : isExam
          ? (examAnswers?.get(card.id) && typeof examAnswers.get(card.id) === 'object' ? examAnswers.get(card.id) : null)
          : null;
      if (savedMap) {
        for (const z of zones) {
          if (savedMap[z.id]) placements.set(z.id, String(savedMap[z.id]));
        }
      }

      let selectedItemId = null;
      let selectedZoneId = null;
      let graded = isReview;

      const syncExamMap = () => {
        if (!isExam) return;
        const out = {};
        for (const [zId, itemId] of placements.entries()) out[zId] = itemId;
        examAnswers?.set(card.id, out);
        updateExamProgress?.();
      };

      const renderDdImage = () => {
        const usedIds = new Set([...placements.values()].filter((id) => {
          const it = items.find((x) => x.id === id);
          return it && !it.infinite;
        }));
        const activeItem = selectedItemId ? items.find((x) => x.id === selectedItemId) : null;

        stage.innerHTML = `
          ${headerHtml}
          ${!isReview ? `<div style="font-size:11.5px; color:var(--text-tertiary);">Drag items onto image zones, or click an option to highlight it then click a target zone.</div>` : ''}
          <div class="study-diagram-frame">
            <div class="study-diagram-topbar">
              <span class="study-diagram-meta mono">${placements.size} / ${zones.length} zones filled</span>
              <div class="wrap-flex" style="gap:6px; align-items:center;">
                ${!isReview && !graded ? `<button type="button" class="btn btn-xs study-canvas-reset-btn" ${placements.size === 0 ? 'disabled' : ''} title="Reset placed items back to tray">↺ Reset Items</button>` : ''}
                ${bgRef ? `<button type="button" class="btn btn-xs study-canvas-zoom-btn" title="Zoom diagram">🔍 Zoom</button>` : ''}
              </div>
            </div>
            <div class="study-diagram-body">
              <div class="study-canvas-outer">
                <div class="study-canvas-wrap ${isReview ? 'is-review' : ''}">
                  ${bgRef
                    ? `<img src="" data-study-media="${esc(bgRef)}" alt="Diagram" class="study-canvas-img hidden" />`
                    : `<div class="study-canvas-placeholder">No background image set</div>`}
                  ${zones.map((z, i) => {
                    const itemId = placements.get(z.id);
                    const item = items.find((x) => x.id === itemId);
                    const corrItem = items.find((x) => x.id === z.correctItemId);
                    const isGroupReady = activeItem && (!z.group || !activeItem.group || Number(z.group) === Number(activeItem.group));
                    let cls = 'study-canvas-zone';
                    if (item) cls += ' is-filled';
                    if (!graded && selectedZoneId === z.id) cls += ' is-active';
                    if (!graded && isGroupReady) cls += ' is-target-ready';
                    if (graded && z.correctItemId) cls += itemId === z.correctItemId ? ' is-correct' : ' is-wrong';
                    const displayItem = item || (graded && !isPractice ? corrItem : null);
                    const zx = clampPct(z.x);
                    const zy = clampPct(z.y);
                    const fullTitle = item
                      ? `Zone ${i + 1}: ${item.text}${graded && z.correctItemId && itemId !== z.correctItemId && corrItem ? ` (Correct: ${corrItem.text})` : ''}`
                      : `Zone ${i + 1}${z.label && z.label !== `Zone ${i + 1}` ? ` (${z.label})` : ''}`;
                    return `
                      <button type="button" class="${cls}" data-zid="${esc(z.id)}" style="left:${zx}%; top:${zy}%; ${isReview ? 'cursor:default;' : ''}" title="${esc(fullTitle)}" ${isReview ? 'disabled' : ''}>
                        <span class="study-zone-num">${i + 1}</span>
                        ${displayItem
                          ? (displayItem.image
                              ? `<img src="" data-study-media="${esc(displayItem.image)}" alt="${esc(displayItem.text)}" class="study-zone-img hidden" />`
                              : `<span class="study-zone-text">${esc(displayItem.text)}</span>`)
                          : ''}
                      </button>
                    `;
                  }).join('')}
                </div>
              </div>
            </div>
          </div>
          ${graded ? renderZoneBreakdownGrid(zones, items, placements, { showExpected: true }) : ''}
          ${!isReview ? `
            <div class="study-dd-tray">
              ${items.filter((it) => !usedIds.has(it.id)).map((it) => {
                const col = GROUP_COLORS[(Math.max(1, it.group) - 1) % GROUP_COLORS.length];
                const isSel = selectedItemId === it.id;
                return `
                  <button type="button" class="study-dd-chip ${isSel ? 'is-selected' : ''}" draggable="${!graded}" data-item-id="${esc(it.id)}" style="--chip-color:${col};">
                    <span class="study-dd-dot"></span>
                    ${it.image ? `<img src="" data-study-media="${esc(it.image)}" alt="${esc(it.text)}" class="study-chip-img hidden" />` : ''}
                    ${it.text ? `<span>${esc(it.text)}</span>` : ''}
                  </button>
                `;
              }).join('') || `<span style="font-size:11.5px; color:var(--text-tertiary);">All items placed — click any filled zone on the image to return its item.</span>`}
            </div>
          ` : ''}
          ${isPractice ? `
            <div id="study-q-feedback" class="hidden study-feedback-box"></div>
            <div class="wrap-flex" id="study-practice-reveal-wrap">
              <button type="button" class="btn btn-primary btn-sm" id="btn-study-check-ddimg">Check Image Dropzones</button>
              <button type="button" class="btn btn-sm" id="btn-practice-reveal">Show Answer [Space]</button>
            </div>
          ` : ''}
        `;
        hydrateMedia(stage);

        const triggerZoom = (e) => {
          e?.stopPropagation?.();
          const imgEl = stage.querySelector('.study-canvas-img');
          const resolvedSrc = imgEl?.src || '';
          if (resolvedSrc) {
            openImageZoomLightbox({
              src: resolvedSrc,
              alt: card.prompt || 'Diagram',
              overlayZones: zones,
              items,
              placements,
              graded,
            });
          }
        };
        stage.querySelector('.study-canvas-zoom-btn')?.addEventListener('click', triggerZoom);
        stage.querySelector('.study-canvas-reset-btn')?.addEventListener('click', (e) => {
          e.stopPropagation();
          if (graded) return;
          placements.clear();
          selectedItemId = null;
          selectedZoneId = null;
          syncExamMap();
          renderDdImage();
        });

        if (isReview) return;

        const placeInZone = (zId, iid) => {
          const targetZ = zones.find((x) => x.id === zId);
          const item = items.find((x) => x.id === iid);
          if (!item || !targetZ) return false;
          if (targetZ.group && item.group && Number(targetZ.group) !== Number(item.group)) return false;
          placements.set(zId, iid);
          selectedItemId = null;
          selectedZoneId = null;
          syncExamMap();
          renderDdImage();
          return true;
        };

        stage.querySelectorAll('[data-zid]').forEach((btn) => {
          const zId = btn.dataset.zid;
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (graded) return;
            if (selectedItemId !== null) {
              if (placeInZone(zId, selectedItemId)) return;
            }
            if (placements.has(zId)) {
              placements.delete(zId);
              selectedZoneId = null;
              syncExamMap();
            } else {
              selectedZoneId = selectedZoneId === zId ? null : zId;
            }
            renderDdImage();
          });
          btn.addEventListener('dragover', (e) => { e.preventDefault(); btn.classList.add('is-drag-over'); });
          btn.addEventListener('dragleave', () => btn.classList.remove('is-drag-over'));
          btn.addEventListener('drop', (e) => {
            e.preventDefault();
            btn.classList.remove('is-drag-over');
            if (graded) return;
            const iid = e.dataTransfer?.getData('text/plain');
            if (iid) placeInZone(zId, iid);
          });
        });

        stage.querySelectorAll('[data-item-id]').forEach((chip) => {
          const iid = chip.dataset.itemId;
          chip.addEventListener('dragstart', (e) => e.dataTransfer?.setData('text/plain', iid));
          chip.addEventListener('click', () => {
            if (graded) return;
            if (selectedZoneId !== null) {
              if (placeInZone(selectedZoneId, iid)) return;
            }
            selectedItemId = selectedItemId === iid ? null : iid;
            renderDdImage();
          });
        });

        if (isPractice) {
          const showResult = () => {
            graded = true;
            selectedItemId = null;
            selectedZoneId = null;
            renderDdImage();
            const keyZones = zones.filter((z) => z.correctItemId);
            let right = 0;
            keyZones.forEach((z) => {
              if (placements.get(z.id) === z.correctItemId) right += 1;
            });
            const allOk = keyZones.length > 0 && right === keyZones.length;
            const fb = stage.querySelector('#study-q-feedback');
            fb?.classList.remove('hidden');
            stage.querySelector('#study-practice-reveal-wrap')?.classList.add('hidden');
            if (fb) fb.innerHTML = `<strong>${keyZones.length ? `${right} / ${keyZones.length} zones matched.` : 'Answer Key:'}</strong>`;
            if (keyZones.length > 0) recordSessionAccuracy?.(allOk);
            revealPracticeCard?.(card, keyZones.length > 0 ? (allOk ? 3 : 1) : 3);
          };
          stage.querySelector('#btn-study-check-ddimg')?.addEventListener('click', showResult);
          stage.querySelector('#btn-practice-reveal')?.addEventListener('click', showResult);
        }
      };
      renderDdImage();
      return true;
    }

    // 11. DDMARKER (UNIFIED across Practice, Exam & Review + Zoom)
    if (type === 'ddmarker') {
      const markers = getCanonicalMarkers(card);
      const zones = getCanonicalMarkerZones(card);
      const bgRef = card.backgroundImage || card.backgroundImageUrl || '';
      const placedPins = isReview
        ? (Array.isArray(userAns) ? userAns.slice() : [])
        : isExam
          ? (Array.isArray(examAnswers?.get(card.id)) ? examAnswers.get(card.id).map((p, idx) => ({ id: idx + 1, ...p })) : [])
          : [];
      let activeMarkerId = markers[0]?.id || '';
      let graded = isReview;
      let pinSeq = placedPins.length + 1;

      const syncExamPins = () => {
        if (!isExam) return;
        examAnswers?.set(card.id, placedPins.map((p) => ({ markerId: p.markerId, label: p.label, x: p.x, y: p.y })));
        updateExamProgress?.();
      };

      const renderDdMarker = () => {
        const countsUsed = new Map();
        for (const p of placedPins) countsUsed.set(p.markerId, (countsUsed.get(p.markerId) || 0) + 1);
        const svgOverlay = graded && zones.length ? renderZonesSvg(zones) : '';

        stage.innerHTML = `
          ${headerHtml}
          ${!isReview ? `<div style="font-size:11.5px; color:var(--text-tertiary);">Select a marker chip below, then click anywhere on the image to place a pin. Click a placed pin to remove it.</div>` : ''}
          <div class="study-diagram-frame">
            <div class="study-diagram-topbar">
              <span class="study-diagram-meta mono">${placedPins.length} marker${placedPins.length === 1 ? '' : 's'} placed</span>
              <div class="wrap-flex" style="gap:6px; align-items:center;">
                ${!isReview && !graded ? `<button type="button" class="btn btn-xs study-canvas-reset-btn" ${placedPins.length === 0 ? 'disabled' : ''} title="Reset all placed markers">↺ Reset Items</button>` : ''}
                ${bgRef ? `<button type="button" class="btn btn-xs study-canvas-zoom-btn" title="Zoom diagram">🔍 Zoom</button>` : ''}
              </div>
            </div>
            <div class="study-diagram-body">
              <div class="study-canvas-outer"><div class="study-canvas-wrap ${isReview ? 'is-review' : 'is-clickable'}" id="study-marker-canvas">
                ${bgRef
                  ? `<img src="" data-study-media="${esc(bgRef)}" alt="Marker canvas" class="study-canvas-img hidden" />`
                  : `<div class="study-canvas-placeholder">No background image set</div>`}
                ${svgOverlay}
                ${placedPins.map((p, idx) => {
                  let pinCls = 'study-canvas-pin';
                  if (graded && zones.length) {
                    const hit = zones.some((z) => (!z.markerId || z.markerId === p.markerId) && hitTestZone(p.x, p.y, z));
                    pinCls += hit ? ' is-correct' : ' is-wrong';
                  }
                  return `<button type="button" class="${pinCls}" data-pin-id="${p.id ?? idx}" style="left:${p.x}%; top:${p.y}%; ${isReview ? 'cursor:default;' : ''}" ${isReview ? 'disabled' : ''}>⌖ ${esc(p.label)}</button>`;
                }).join('')}
              </div></div>
            </div>
          </div>
          ${!isReview ? `
            <div class="study-dd-tray">
              ${markers.map((m) => {
                const used = countsUsed.get(m.id) || 0;
                const rem = m.count > 0 ? Math.max(0, m.count - used) : '∞';
                const disabled = m.count > 0 && used >= m.count;
                return `<button type="button" class="study-dd-chip ${activeMarkerId === m.id ? 'is-selected' : ''}" data-marker-id="${esc(m.id)}" ${disabled ? 'disabled' : ''}>⌖ ${esc(m.label)} <span class="mono" style="opacity:0.7;">(${rem})</span></button>`;
              }).join('')}
            </div>
          ` : ''}
          ${isPractice ? `
            <div id="study-q-feedback" class="hidden study-feedback-box"></div>
            <div class="wrap-flex" id="study-practice-reveal-wrap">
              <button type="button" class="btn btn-primary btn-sm" id="btn-study-check-marker">Check Markers</button>
              <button type="button" class="btn btn-sm" id="btn-practice-reveal">Show Targets [Space]</button>
            </div>
          ` : ''}
        `;
        hydrateMedia(stage);

        stage.querySelector('.study-canvas-zoom-btn')?.addEventListener('click', (e) => {
          e.stopPropagation();
          const imgEl = stage.querySelector('.study-canvas-img');
          if (imgEl?.src) {
            openImageZoomLightbox({ src: imgEl.src, alt: card.prompt || 'Marker diagram' });
          }
        });
        stage.querySelector('.study-canvas-reset-btn')?.addEventListener('click', (e) => {
          e.stopPropagation();
          if (graded) return;
          placedPins.length = 0;
          syncExamPins();
          renderDdMarker();
        });

        if (isReview) return;

        stage.querySelectorAll('[data-marker-id]').forEach((b) => {
          b.addEventListener('click', () => { activeMarkerId = b.dataset.markerId; renderDdMarker(); });
        });
        stage.querySelectorAll('[data-pin-id]').forEach((b) => {
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            if (graded) return;
            const pid = Number(b.dataset.pinId);
            const idx = placedPins.findIndex((p, i) => (p.id ?? i) === pid);
            if (idx >= 0) placedPins.splice(idx, 1);
            syncExamPins();
            renderDdMarker();
          });
        });
        stage.querySelector('#study-marker-canvas')?.addEventListener('click', (e) => {
          if (graded) return;
          if (e.target.closest('.study-canvas-zoom-btn')) return;
          const m = markers.find((x) => x.id === activeMarkerId) || markers[0];
          if (!m) return;
          const used = placedPins.filter((p) => p.markerId === m.id).length;
          if (m.count > 0 && used >= m.count) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const x = Number((((e.clientX - rect.left) / rect.width) * 100).toFixed(1));
          const y = Number((((e.clientY - rect.top) / rect.height) * 100).toFixed(1));
          placedPins.push({ id: pinSeq++, markerId: m.id, label: m.label, x, y });
          syncExamPins();
          renderDdMarker();
        });

        if (isPractice) {
          const showResult = () => {
            graded = true;
            renderDdMarker();
            const fb = stage.querySelector('#study-q-feedback');
            fb?.classList.remove('hidden');
            stage.querySelector('#study-practice-reveal-wrap')?.classList.add('hidden');
            if (!zones.length) {
              if (fb) fb.innerHTML = `<strong>Self-check marker placement (${placedPins.length} pins placed).</strong><div style="margin-top:4px; color:var(--text-secondary);">${esc(card.answerText || card.explanation || 'Compare your pin locations against the study notes.')}</div>`;
              revealPracticeCard?.(card, 3);
              return;
            }
            const matchedZones = zones.filter((z) => placedPins.some((p) => (!z.markerId || z.markerId === p.markerId) && hitTestZone(p.x, p.y, z))).length;
            const allOk = matchedZones === zones.length;
            if (fb) fb.innerHTML = `<strong>${matchedZones} / ${zones.length} target zones hit.</strong><div style="margin-top:4px; color:var(--text-secondary); white-space:pre-wrap;">${esc(card.answerText || '')}</div>`;
            recordSessionAccuracy?.(allOk);
            revealPracticeCard?.(card, allOk ? 3 : 1);
          };
          stage.querySelector('#btn-study-check-marker')?.addEventListener('click', showResult);
          stage.querySelector('#btn-practice-reveal')?.addEventListener('click', showResult);
        }
      };
      renderDdMarker();
      return true;
    }

    return false;
  }

  function renderPracticeType({ stage, card, deckId, headerHtml, helpers }) {
    return renderQuestionWidget({ stage, card, deckId, mode: 'practice', headerHtml, helpers });
  }

  function isExamAnswered(card, examAnswers) {
    const ans = examAnswers.get(card.id);
    if (ans === undefined || ans === null) return false;
    const hooked = addonTypes()?.isAnswered(card, ans);
    if (hooked !== undefined) return hooked;
    if (card.type === 'mcq' || card.type === 'truefalse') return Array.isArray(ans) && ans.length > 0;
    if (card.type === 'match' || card.type === 'cloze' || card.type === 'gapselect' || card.type === 'ddwtos' || card.type === 'ddimageortext') {
      return typeof ans === 'object' && Object.values(ans).some((v) => v !== '' && v !== null && v !== undefined);
    }
    if (card.type === 'ordering' || card.type === 'ddmarker') return Array.isArray(ans) && ans.length > 0;
    return String(ans).trim().length > 0;
  }

  function renderExamType({ stage, card, headerHtml, examAnswers, updateExamProgress, calcInstances = null }) {
    return renderQuestionWidget({ stage, card, mode: 'exam', headerHtml, examAnswers, updateExamProgress, calcInstances });
  }

  function gradeExamType(card, examAnswers, examSelfGrades, calcInstances = null) {
    const userAns = examAnswers.get(card.id);
    const t = card.type;
    const hooked = addonTypes()?.grade(card, userAns, examSelfGrades.get(card.id));
    if (hooked) return hooked;
    if (t === 'numerical') {
      const expected = Number.isFinite(Number(card.numericAnswer)) ? Number(card.numericAnswer) : evaluateFormula(card.answerText || '');
      const userText = String(userAns ?? '').trim() || 'No answer entered';
      const correctText = Number.isFinite(expected) ? `${expected}${card.unit ? ` ${card.unit}` : ''} (±${card.tolerance ?? 0.01})` : (card.answerText || '—');
      if (!Number.isFinite(expected)) {
        const manual = examSelfGrades.get(card.id);
        return { kind: manual === undefined ? 'ungraded' : manual ? 'correct' : 'wrong', userText, correctText };
      }
      const res = checkNumericInput(userAns, expected, card.tolerance ?? 0.01, card.unit);
      return { kind: res.ok ? 'correct' : 'wrong', userText, correctText };
    }
    if (t === 'calculated') {
      const storedInst = calcInstances && typeof calcInstances.get === 'function' ? calcInstances.get(card.id) : null;
      const inst = instantiateCalculated(card, false, storedInst);
      const userText = String(userAns ?? '').trim() || 'No answer entered';
      const varSummary = Object.entries(inst.vars || {}).map(([k, v]) => `${k}=${v}`).join(', ');
      const correctText = Number.isFinite(inst.expected)
        ? `${Number(inst.expected.toFixed(4))}${inst.unit ? ` ${inst.unit}` : ''}${inst.formula ? ` [${inst.formula}]` : ''}${varSummary ? ` (${varSummary})` : ''}`
        : (card.answerText || '—');
      const res = checkNumericInput(userAns, inst.expected, inst.tolerance, inst.unit);
      return { kind: res.ok ? 'correct' : 'wrong', userText, correctText, calcInstance: inst };
    }
    if (t === 'cloze') {
      const blanks = Array.isArray(card.blanks) ? card.blanks : [];
      const userMap = userAns && typeof userAns === 'object' ? userAns : {};
      const keyed = blanks.filter((b) => b.answer);
      const userText = blanks.map((b, i) => `[${b.index ?? i + 1}] ${userMap[b.index ?? i + 1] || '—'}`).join(' · ');
      const correctText = blanks.map((b, i) => `[${b.index ?? i + 1}] ${b.answer || '—'}`).join(' · ');
      if (!keyed.length) {
        const manual = examSelfGrades.get(card.id);
        return { kind: manual === undefined ? 'ungraded' : manual ? 'correct' : 'wrong', userText, correctText };
      }
      const ok = keyed.every((b) => {
        const val = String(userMap[b.index] || '').trim();
        if (b.kind === 'numerical') return checkNumericInput(val, Number(b.answer), b.tolerance ?? 0.01).ok;
        const keys = Array.isArray(b.acceptedAnswers) && b.acceptedAnswers.length ? b.acceptedAnswers : [b.answer];
        return checkTextMatch(val, keys, Boolean(b.caseSensitive));
      });
      return { kind: ok ? 'correct' : 'wrong', userText, correctText };
    }
    if (t === 'gapselect' || t === 'ddwtos') {
      const gaps = Array.isArray(card.gaps) ? card.gaps : [];
      const userMap = userAns && typeof userAns === 'object' ? userAns : {};
      const keyed = gaps.filter((g) => g.answer);
      const userText = gaps.map((g, i) => `[${g.index ?? i + 1}] ${userMap[g.index ?? i + 1] || '—'}`).join(' · ');
      const correctText = gaps.map((g, i) => `[${g.index ?? i + 1}] ${g.answer || '—'}`).join(' · ');
      if (!keyed.length) {
        const manual = examSelfGrades.get(card.id);
        return { kind: manual === undefined ? 'ungraded' : manual ? 'correct' : 'wrong', userText, correctText };
      }
      const ok = keyed.every((g) => String(userMap[g.index] || '').trim() === g.answer);
      return { kind: ok ? 'correct' : 'wrong', userText, correctText };
    }
    if (t === 'ordering') {
      const orig = Array.isArray(card.items) ? card.items : [];
      const cur = Array.isArray(userAns) ? userAns : [];
      const userText = cur.length ? cur.map((x, i) => `${i + 1}. ${x}`).join('\n') : 'No order submitted';
      const correctText = orig.map((x, i) => `${i + 1}. ${x}`).join('\n');
      if (card.answerKnown === false || !orig.length) {
        const manual = examSelfGrades.get(card.id);
        return { kind: manual === undefined ? 'ungraded' : manual ? 'correct' : 'wrong', userText, correctText };
      }
      const ok = cur.length === orig.length && cur.every((x, i) => x === orig[i]);
      return { kind: ok ? 'correct' : 'wrong', userText, correctText };
    }
    if (t === 'ddimageortext') {
      const zones = getCanonicalImageZones(card);
      const items = getCanonicalDragItems(card);
      const userMap = userAns && typeof userAns === 'object' ? userAns : {};
      const findLbl = (id) => items.find((x) => x.id === id)?.text || id || '—';
      const userText = zones.map((z, i) => `Zone ${i + 1}: ${findLbl(userMap[z.id])}`).join(' · ') || 'No zones placed';
      const correctText = zones.map((z, i) => `Zone ${i + 1}: ${findLbl(z.correctItemId)}`).join(' · ');
      const keyed = zones.filter((z) => z.correctItemId);
      if (!keyed.length) {
        const manual = examSelfGrades.get(card.id);
        return { kind: manual === undefined ? 'ungraded' : manual ? 'correct' : 'wrong', userText, correctText };
      }
      const ok = keyed.every((z) => userMap[z.id] === z.correctItemId);
      return { kind: ok ? 'correct' : 'wrong', userText, correctText };
    }
    if (t === 'ddmarker') {
      const zones = getCanonicalMarkerZones(card);
      const pins = Array.isArray(userAns) ? userAns : [];
      const userText = pins.length ? pins.map((p) => `${p.label} (${p.x}%, ${p.y}%)`).join('\n') : 'No markers placed';
      const correctText = card.answerText || `${zones.length} target zones`;
      if (!zones.length) {
        const manual = examSelfGrades.get(card.id);
        return { kind: manual === undefined ? 'self' : manual ? 'correct' : 'wrong', userText, correctText };
      }
      const ok = zones.every((z) => pins.some((p) => (!z.markerId || z.markerId === p.markerId) && hitTestZone(p.x, p.y, z)));
      return { kind: ok ? 'correct' : 'wrong', userText, correctText };
    }
    return null;
  }

  function renderExamReviewBody(card, userAns, calcInstance = null) {
    const tmp = document.createElement('div');
    const rendered = renderQuestionWidget({
      stage: tmp,
      card,
      mode: 'review',
      headerHtml: '',
      userAns,
      calcInstance,
    });
    return rendered ? tmp.innerHTML : '';
  }

  function mountExamReviewCard(containerEl, card, userAns, calcInstance = null) {
    if (!containerEl || !card) return;
    renderQuestionWidget({
      stage: containerEl,
      card,
      mode: 'review',
      headerHtml: '',
      userAns,
      calcInstance,
    });
  }

  function renderCorrectAnswerBlock(card, gradeResult) {
    const correctText = String(gradeResult?.correctText || card?.answerText || '').trim();
    const expl = String(card?.explanation || '').trim();
    const picture = renderAnswerMediaTag(card);
    if (!correctText && !expl && !picture) return '';
    return `
      <div class="study-review-correct-box">
        ${correctText ? `
          <div class="field-label" style="margin-bottom:3px;">Correct Answer</div>
          <div style="white-space:pre-wrap; font-size:12.5px; line-height:1.5;">${esc(correctText)}</div>
        ` : ''}
        ${picture}
        ${expl && expl !== correctText ? `
          <div style="font-size:11.5px; color:var(--text-secondary); margin-top:${correctText ? '6px' : '0'}; white-space:pre-wrap;">${esc(expl)}</div>
        ` : ''}
      </div>
    `;
  }

  // =========================================================================
  // VISUAL QUESTION CREATOR & EDITOR FOR #study-card-sheet
  // =========================================================================
  let modalState = {
    type: 'flashcard',
    promptImage: '',
    promptImageAlt: '',
    caseSensitive: false,
    numericAnswer: '',
    tolerance: '0.01',
    unit: '',
    formula: '',
    variables: [],
    items: ['Step 1', 'Step 2', 'Step 3'],
    gradingMode: 'absolute',
    template: '',
    blanks: [],
    gaps: [],
    choices: [],
    backgroundImage: '',
    dragItems: [],
    markers: [],
    dropzones: [],
    selectedZoneIdx: 0,
  };
  let promptImgPicker = null;
  let extraHostEl = null;

  function initModal({ promptImageHost, extraBuilderHost }) {
    extraHostEl = extraBuilderHost;
    if (promptImageHost && !promptImgPicker) {
      promptImgPicker = createImagePicker({
        label: 'Prompt Image (optional)',
        hint: 'Drop an image, paste (Ctrl+V), or click Upload Image',
        compact: true,
        onChange: (mediaId) => { modalState.promptImage = mediaId || ''; },
      });
      promptImageHost.innerHTML = '';
      promptImageHost.appendChild(promptImgPicker.el);
    }
  }

  function populateModal(card = null, type = 'flashcard') {
    const t = type || card?.type || 'flashcard';
    const rawBlanks = Array.isArray(card?.blanks)
      ? card.blanks.map((b, i) => ({
          index: Number(b.index ?? i + 1),
          kind: b.kind || 'shortanswer',
          answer: b.answer || '',
          options: getClozeBlankOptions(b),
        }))
      : [];
    const rawDrag = card ? getCanonicalDragItems(card) : [];
    const rawMarkers = card ? getCanonicalMarkers(card) : [];
    const rawZones = Array.isArray(card?.dropzones) ? card.dropzones.map((z, i) => ({
      id: String(z.id || `zone_${i + 1}`),
      label: String(z.label || `Zone ${i + 1}`),
      x: Number.isFinite(Number(z.x)) ? Number(z.x) : 50,
      y: Number.isFinite(Number(z.y)) ? Number(z.y) : 50,
      group: Number(z.group || 1),
      correctItemId: String(z.correctItemId || ''),
      markerId: String(z.markerId || ''),
      shape: z.shape || 'circle',
      coords: String(z.coords || ''),
    })) : [];

    modalState = {
      type: t,
      promptImage: card?.promptImage || '',
      promptImageAlt: card?.promptImageAlt || '',
      caseSensitive: Boolean(card?.caseSensitive),
      numericAnswer: card?.numericAnswer !== null && card?.numericAnswer !== undefined ? String(card.numericAnswer) : '',
      tolerance: card?.tolerance !== undefined && card?.tolerance !== null ? String(card.tolerance) : '0.01',
      unit: card?.unit || '',
      formula: card?.formula || '',
      variables: Array.isArray(card?.variables) && card.variables.length ? card.variables.map((v) => ({ ...v })) : [],
      items: Array.isArray(card?.items) && card.items.length ? card.items.slice() : ['Step 1', 'Step 2', 'Step 3'],
      gradingMode: card?.gradingMode || 'absolute',
      template: card?.template || '',
      blanks: rawBlanks,
      gaps: Array.isArray(card?.gaps) ? card.gaps.map((g) => ({ ...g })) : [],
      choices: Array.isArray(card?.choices) ? card.choices.map((c) => ({ ...c })) : [],
      backgroundImage: card?.backgroundImage || '',
      dragItems: rawDrag.length ? rawDrag : [
        { id: 'item_1', text: 'Label 1', group: 1, infinite: false, image: '' },
        { id: 'item_2', text: 'Label 2', group: 1, infinite: false, image: '' },
      ],
      markers: rawMarkers.length ? rawMarkers : [
        { id: 'marker_1', label: 'Pin A', count: 1 },
        { id: 'marker_2', label: 'Pin B', count: 1 },
      ],
      dropzones: rawZones,
      selectedZoneIdx: 0,
    };
    if (promptImgPicker) promptImgPicker.setValue(modalState.promptImage);
    for (const ext of MODAL_EXTRAS.values()) ext.populate?.(card);
    renderModalExtras(t);
  }

  function renderModalExtras(type) {
    modalState.type = type;
    if (!extraHostEl) return;
    extraHostEl.innerHTML = '';
    if (MODAL_EXTRAS.has(type)) return void MODAL_EXTRAS.get(type).render(extraHostEl, QUESTION_TYPE_DEPS);

    if (type === 'shortanswer') {
      extraHostEl.innerHTML = `
        <label class="row-flex" style="gap:8px; font-size:12px; cursor:pointer;">
          <input type="checkbox" id="scard-case-sensitive" ${modalState.caseSensitive ? 'checked' : ''} />
          <span>Case-sensitive matching</span>
        </label>
      `;
      extraHostEl.querySelector('#scard-case-sensitive')?.addEventListener('change', (e) => {
        modalState.caseSensitive = Boolean(e.target.checked);
      });
      return;
    }

    if (type === 'numerical') {
      extraHostEl.innerHTML = `
        <div class="study-builder-grid">
          <div><span class="field-label">Exact Number</span><input type="number" step="any" id="scard-num-val" class="input" value="${esc(modalState.numericAnswer)}" placeholder="e.g. 42" /></div>
          <div><span class="field-label">± Tolerance</span><input type="number" step="any" id="scard-num-tol" class="input" value="${esc(modalState.tolerance)}" placeholder="0.01" /></div>
          <div><span class="field-label">Unit (optional)</span><input type="text" id="scard-num-unit" class="input" value="${esc(modalState.unit)}" placeholder="e.g. m/s" /></div>
        </div>
      `;
      extraHostEl.querySelector('#scard-num-val')?.addEventListener('input', (e) => { modalState.numericAnswer = e.target.value; });
      extraHostEl.querySelector('#scard-num-tol')?.addEventListener('input', (e) => { modalState.tolerance = e.target.value; });
      extraHostEl.querySelector('#scard-num-unit')?.addEventListener('input', (e) => { modalState.unit = e.target.value; });
      return;
    }

    if (type === 'calculated') {
      const renderCalcBuilder = () => {
        const sampleVars = {};
        for (const v of modalState.variables) {
          if (v.name) sampleVars[v.name] = Number(((Number(v.min || 1) + Number(v.max || 10)) / 2).toFixed(Number(v.decimals || 0)));
        }
        const previewVal = evaluateFormula(modalState.formula, sampleVars);
        extraHostEl.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:10px;">
            <div class="study-builder-grid">
              <div style="grid-column:span 2;"><span class="field-label">Formula (use {var} placeholders)</span><input type="text" id="scard-calc-formula" class="input mono" value="${esc(modalState.formula)}" placeholder="e.g. {width} * {height}" /></div>
              <div><span class="field-label">± Tolerance</span><input type="number" step="any" id="scard-calc-tol" class="input" value="${esc(modalState.tolerance)}" /></div>
            </div>
            <div class="row-flex" style="justify-content:space-between; gap:8px;">
              <div style="flex:1;"><span class="field-label">Unit (optional)</span><input type="text" id="scard-calc-unit" class="input" value="${esc(modalState.unit)}" placeholder="e.g. cm^2" /></div>
              <div class="pill ${Number.isFinite(previewVal) ? 'pill-submitted' : 'pill-neutral'} mono" id="scard-calc-preview">Test Result: ${Number.isFinite(previewVal) ? previewVal : 'Enter formula'}</div>
            </div>
            <div>
              <div class="row-flex" style="justify-content:space-between; margin-bottom:6px;">
                <span class="field-label" style="margin:0;">Wildcard Variables</span>
                <button type="button" class="btn btn-xs" id="btn-scard-add-var">+ Add Variable</button>
              </div>
              <div style="display:flex; flex-direction:column; gap:6px;">
                ${modalState.variables.map((v, idx) => `
                  <div class="study-builder-var-row">
                    <input type="text" class="input mono" data-var-f="name" data-vidx="${idx}" value="${esc(v.name || '')}" placeholder="name" />
                    <input type="number" step="any" class="input" data-var-f="min" data-vidx="${idx}" value="${esc(v.min ?? 1)}" placeholder="min" />
                    <input type="number" step="any" class="input" data-var-f="max" data-vidx="${idx}" value="${esc(v.max ?? 10)}" placeholder="max" />
                    <input type="number" min="0" max="6" class="input" data-var-f="decimals" data-vidx="${idx}" value="${esc(v.decimals ?? 0)}" placeholder="dec" />
                    <button type="button" class="btn btn-ghost btn-xs" data-del-var="${idx}" style="color:var(--red);">✕</button>
                  </div>
                `).join('')}
              </div>
            </div>
          </div>
        `;
        extraHostEl.querySelector('#scard-calc-formula')?.addEventListener('input', (e) => {
          modalState.formula = e.target.value;
          const pv = evaluateFormula(modalState.formula, sampleVars);
          const badge = extraHostEl.querySelector('#scard-calc-preview');
          if (badge) badge.textContent = `Test Result: ${Number.isFinite(pv) ? pv : '—'}`;
        });
        extraHostEl.querySelector('#scard-calc-tol')?.addEventListener('input', (e) => { modalState.tolerance = e.target.value; });
        extraHostEl.querySelector('#scard-calc-unit')?.addEventListener('input', (e) => { modalState.unit = e.target.value; });
        extraHostEl.querySelector('#btn-scard-add-var')?.addEventListener('click', () => {
          modalState.variables.push({ name: `x${modalState.variables.length + 1}`, min: 1, max: 10, decimals: 0 });
          renderCalcBuilder();
        });
        extraHostEl.querySelectorAll('[data-var-f]').forEach((inp) => inp.addEventListener('input', () => {
          const i = Number(inp.dataset.vidx);
          const f = inp.dataset.varF;
          modalState.variables[i][f] = f === 'name' ? inp.value.replace(/[^A-Za-z0-9_]/g, '') : Number(inp.value);
        }));
        extraHostEl.querySelectorAll('[data-del-var]').forEach((b) => b.addEventListener('click', () => {
          modalState.variables.splice(Number(b.dataset.delVar), 1);
          renderCalcBuilder();
        }));
      };
      renderCalcBuilder();
      return;
    }

    if (type === 'ordering') {
      const renderOrderBuilder = () => {
        extraHostEl.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:8px;">
            <div class="row-flex" style="justify-content:space-between;">
              <span class="field-label" style="margin:0;">Correct Sequence (Step 1 → N)</span>
              <div class="row-flex" style="gap:6px;">
                <select id="scard-order-mode" class="select" style="width:auto; padding:4px 8px; font-size:11.5px;">
                  <option value="absolute" ${modalState.gradingMode !== 'relative' ? 'selected' : ''}>Exact positions</option>
                  <option value="relative" ${modalState.gradingMode === 'relative' ? 'selected' : ''}>Relative order</option>
                </select>
                <button type="button" class="btn btn-xs" id="btn-scard-add-step">+ Add Step</button>
              </div>
            </div>
            ${modalState.items.map((txt, idx) => `
              <div class="row-flex" style="gap:6px;">
                <span class="mono" style="min-width:22px; color:var(--text-tertiary);">${idx + 1}.</span>
                <input type="text" class="input" data-step-idx="${idx}" value="${esc(txt)}" placeholder="Step ${idx + 1}" />
                <button type="button" class="btn btn-ghost btn-xs" data-step-up="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
                <button type="button" class="btn btn-ghost btn-xs" data-step-dn="${idx}" ${idx === modalState.items.length - 1 ? 'disabled' : ''}>↓</button>
                <button type="button" class="btn btn-ghost btn-xs" data-step-del="${idx}" style="color:var(--red);">✕</button>
              </div>
            `).join('')}
          </div>
        `;
        extraHostEl.querySelector('#scard-order-mode')?.addEventListener('change', (e) => { modalState.gradingMode = e.target.value; });
        extraHostEl.querySelector('#btn-scard-add-step')?.addEventListener('click', () => {
          modalState.items.push('');
          renderOrderBuilder();
        });
        extraHostEl.querySelectorAll('[data-step-idx]').forEach((inp) => inp.addEventListener('input', () => {
          modalState.items[Number(inp.dataset.stepIdx)] = inp.value;
        }));
        extraHostEl.querySelectorAll('[data-step-up]').forEach((b) => b.addEventListener('click', () => {
          const i = Number(b.dataset.stepUp);
          [modalState.items[i - 1], modalState.items[i]] = [modalState.items[i], modalState.items[i - 1]];
          renderOrderBuilder();
        }));
        extraHostEl.querySelectorAll('[data-step-dn]').forEach((b) => b.addEventListener('click', () => {
          const i = Number(b.dataset.stepDn);
          [modalState.items[i + 1], modalState.items[i]] = [modalState.items[i], modalState.items[i + 1]];
          renderOrderBuilder();
        }));
        extraHostEl.querySelectorAll('[data-step-del]').forEach((b) => b.addEventListener('click', () => {
          modalState.items.splice(Number(b.dataset.stepDel), 1);
          renderOrderBuilder();
        }));
      };
      renderOrderBuilder();
      return;
    }

    if (type === 'cloze' || type === 'gapselect' || type === 'ddwtos') {
      const isCloze = type === 'cloze';
      const renderTemplateBuilder = () => {
        const list = isCloze ? modalState.blanks : modalState.gaps;
        extraHostEl.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:10px;">
            <div class="row-flex" style="justify-content:space-between; flex-wrap:wrap; gap:6px;">
              <span class="field-label" style="margin:0;">Template Text (use {{1}}, {{2}}, ... for blanks)</span>
              <div class="wrap-flex" style="gap:4px;">
                ${isCloze ? `
                  <button type="button" class="btn btn-xs" data-ins-blank="shortanswer">+ Text Blank</button>
                  <button type="button" class="btn btn-xs" data-ins-blank="mcq">+ Dropdown Blank</button>
                  <button type="button" class="btn btn-xs" data-ins-blank="numerical">+ Number Blank</button>
                ` : `<button type="button" class="btn btn-xs" data-ins-blank="gap">+ Insert Blank {{N}}</button>`}
              </div>
            </div>
            <textarea id="scard-tpl-text" class="textarea" rows="3" placeholder="e.g. Water boils at {{1}} degrees Celsius and freezes at {{2}}.">${esc(modalState.template)}</textarea>
            <div style="display:flex; flex-direction:column; gap:6px;">
              ${list.map((b, idx) => `
                <div class="study-builder-row">
                  <span class="mono pill pill-neutral">[${b.index ?? idx + 1}]</span>
                  ${isCloze ? `
                    <select class="select" style="width:120px;" data-blk-kind="${idx}">
                      <option value="shortanswer" ${b.kind !== 'mcq' && b.kind !== 'numerical' ? 'selected' : ''}>Text</option>
                      <option value="mcq" ${b.kind === 'mcq' ? 'selected' : ''}>Dropdown</option>
                      <option value="numerical" ${b.kind === 'numerical' ? 'selected' : ''}>Number</option>
                    </select>
                  ` : `<input type="number" min="1" max="8" class="input" style="width:68px;" data-gap-grp="${idx}" value="${Number(b.group || 1)}" title="Group #" />`}
                  <input type="text" class="input" style="flex:1;" data-blk-ans="${idx}" value="${esc(b.answer || '')}" placeholder="Correct answer" />
                  ${isCloze && b.kind === 'mcq' ? `<input type="text" class="input" style="flex:1;" data-blk-choices="${idx}" value="${esc(getClozeBlankOptions(b).join(', '))}" placeholder="Dropdown options (comma-separated)" />` : ''}
                  <button type="button" class="btn btn-ghost btn-xs" data-del-blk="${idx}" style="color:var(--red);">✕</button>
                </div>
              `).join('')}
            </div>
            ${!isCloze ? `
              <div>
                <div class="row-flex" style="justify-content:space-between; margin-bottom:4px;">
                  <span class="field-label" style="margin:0;">Extra Distractors (optional)</span>
                  <button type="button" class="btn btn-xs" id="btn-scard-add-choice">+ Add Distractor</button>
                </div>
                <div style="display:flex; flex-direction:column; gap:5px;">
                  ${modalState.choices.map((c, idx) => `
                    <div class="row-flex" style="gap:6px;">
                      <input type="text" class="input" data-ch-txt="${idx}" value="${esc(c.text || '')}" placeholder="Distractor word" />
                      <input type="number" min="1" max="8" class="input" style="width:68px;" data-ch-grp="${idx}" value="${Number(c.group || 1)}" title="Group #" />
                      <button type="button" class="btn btn-ghost btn-xs" data-ch-del="${idx}" style="color:var(--red);">✕</button>
                    </div>
                  `).join('')}
                </div>
              </div>
            ` : ''}
          </div>
        `;
        const tplEl = extraHostEl.querySelector('#scard-tpl-text');
        tplEl?.addEventListener('input', (e) => { modalState.template = e.target.value; });
        extraHostEl.querySelectorAll('[data-ins-blank]').forEach((b) => b.addEventListener('click', () => {
          const nextIdx = list.length + 1;
          const marker = `{{${nextIdx}}}`;
          const pos = tplEl?.selectionStart ?? modalState.template.length;
          modalState.template = `${modalState.template.slice(0, pos)}${marker}${modalState.template.slice(pos)}`;
          if (isCloze) list.push({ index: nextIdx, kind: b.dataset.insBlank, answer: '', options: [] });
          else list.push({ index: nextIdx, answer: '', group: 1 });
          renderTemplateBuilder();
        }));
        extraHostEl.querySelectorAll('[data-blk-kind]').forEach((s) => s.addEventListener('change', () => {
          list[Number(s.dataset.blkKind)].kind = s.value;
          renderTemplateBuilder();
        }));
        extraHostEl.querySelectorAll('[data-gap-grp]').forEach((inp) => inp.addEventListener('input', () => {
          list[Number(inp.dataset.gapGrp)].group = Number(inp.value) || 1;
        }));
        extraHostEl.querySelectorAll('[data-blk-ans]').forEach((inp) => inp.addEventListener('input', () => {
          list[Number(inp.dataset.blkAns)].answer = inp.value;
        }));
        extraHostEl.querySelectorAll('[data-blk-choices]').forEach((inp) => inp.addEventListener('input', () => {
          list[Number(inp.dataset.blkChoices)].options = inp.value.split(',').map((s) => s.trim()).filter(Boolean);
        }));
        extraHostEl.querySelectorAll('[data-del-blk]').forEach((b) => b.addEventListener('click', () => {
          list.splice(Number(b.dataset.delBlk), 1);
          renderTemplateBuilder();
        }));
        extraHostEl.querySelector('#btn-scard-add-choice')?.addEventListener('click', () => {
          modalState.choices.push({ text: '', group: 1, infinite: false });
          renderTemplateBuilder();
        });
        extraHostEl.querySelectorAll('[data-ch-txt]').forEach((inp) => inp.addEventListener('input', () => { modalState.choices[Number(inp.dataset.chTxt)].text = inp.value; }));
        extraHostEl.querySelectorAll('[data-ch-grp]').forEach((inp) => inp.addEventListener('input', () => { modalState.choices[Number(inp.dataset.chGrp)].group = Number(inp.value) || 1; }));
        extraHostEl.querySelectorAll('[data-ch-del]').forEach((b) => b.addEventListener('click', () => { modalState.choices.splice(Number(b.dataset.chDel), 1); renderTemplateBuilder(); }));
      };
      renderTemplateBuilder();
      return;
    }

    if (type === 'ddimageortext' || type === 'ddmarker') {
      const isMarker = type === 'ddmarker';
      const renderVisualCanvasEditor = () => {
        const itemsList = isMarker ? modalState.markers : modalState.dragItems;
        const selZ = modalState.dropzones[modalState.selectedZoneIdx] || null;
        const selGeom = selZ ? parseZoneGeometry(selZ) : null;
        extraHostEl.innerHTML = `
          <div style="display:flex; flex-direction:column; gap:10px;">
            <div id="scard-bg-picker-host"></div>
            <div>
              <div class="row-flex" style="justify-content:space-between; margin-bottom:4px;">
                <span class="field-label" style="margin:0;">Interactive Drop-Zone Canvas (Click image to place target zone)</span>
                <button type="button" class="btn btn-xs" id="btn-scard-clear-zones">Clear Zones</button>
              </div>
              <div class="study-canvas-outer"><div class="study-canvas-wrap is-clickable" id="scard-editor-canvas">
                ${modalState.backgroundImage
                  ? `<img src="" data-study-media="${esc(modalState.backgroundImage)}" alt="Background canvas" class="study-canvas-img hidden" />`
                  : `<div class="study-canvas-placeholder">Upload, drop, or paste a background image above first</div>`}
                ${isMarker && modalState.dropzones.length ? renderZonesSvg(modalState.dropzones, modalState.selectedZoneIdx) : ''}
                ${modalState.dropzones.map((z, idx) => {
                  const sel = idx === modalState.selectedZoneIdx ? 'is-active' : '';
                  return `<button type="button" class="study-canvas-zone ${sel}" data-ed-zidx="${idx}" style="left:${clampPct(z.x ?? 50)}%; top:${clampPct(z.y ?? 50)}%;"><span class="study-zone-num">${idx + 1}</span></button>`;
                }).join('')}
              </div></div>
            </div>
            ${selZ ? `
              <div class="study-builder-row" style="flex-wrap:wrap;">
                <span class="mono pill pill-accent">Zone ${modalState.selectedZoneIdx + 1}</span>
                <select class="select" style="flex:1; min-width:140px;" id="scard-zone-bind">
                  ${itemsList.map((it) => {
                    const curBind = isMarker ? selZ.markerId : selZ.correctItemId;
                    const lbl = isMarker ? it.label : it.text;
                    return `<option value="${esc(it.id)}" ${curBind === it.id ? 'selected' : ''}>Match: ${esc(lbl || it.id)}</option>`;
                  }).join('')}
                </select>
                ${isMarker ? `<input type="number" min="2" max="40" class="input" style="width:88px;" id="scard-zone-radius" value="${Number(selGeom?.r ?? 7)}" title="Radius %" />` : ''}
                <button type="button" class="btn btn-ghost btn-xs" id="btn-scard-del-zone" style="color:var(--red);">Delete Zone</button>
              </div>
            ` : ''}
            <div>
              <div class="row-flex" style="justify-content:space-between; margin-bottom:4px;">
                <span class="field-label" style="margin:0;">${isMarker ? 'Markers (Pins)' : 'Draggable Items (Text or Image)'}</span>
                <button type="button" class="btn btn-xs" id="btn-scard-add-dditem">+ Add ${isMarker ? 'Marker' : 'Item'}</button>
              </div>
              <div id="scard-dditems-host" style="display:flex; flex-direction:column; gap:6px;"></div>
            </div>
          </div>
        `;
        hydrateMedia(extraHostEl);

        const bgHost = extraHostEl.querySelector('#scard-bg-picker-host');
        if (bgHost) {
          const bgPicker = createImagePicker({
            label: 'Background Diagram / Image',
            mediaId: modalState.backgroundImage,
            hint: 'Drag-and-drop image, paste (Ctrl+V), or click Upload Image',
            compact: true,
            hidePreview: true,
            onChange: (id) => { modalState.backgroundImage = id || ''; renderVisualCanvasEditor(); },
          });
          bgHost.appendChild(bgPicker.el);
        }

        const itemsHost = extraHostEl.querySelector('#scard-dditems-host');
        if (itemsHost) {
          itemsList.forEach((it, idx) => {
            const row = document.createElement('div');
            row.className = 'study-builder-row';
            row.style.flexWrap = 'wrap';
            row.innerHTML = `
              <span class="mono pill pill-neutral">#${idx + 1}</span>
              <input type="text" class="input" style="flex:1; min-width:130px;" data-it-lbl="${idx}" value="${esc(isMarker ? it.label : it.text)}" placeholder="Label" />
              ${isMarker ? `<input type="number" min="0" max="99" class="input" style="width:76px;" data-it-cnt="${idx}" value="${Number(it.count ?? 1)}" title="0 = infinite" />` : `<span data-it-img-slot="${idx}"></span>`}
              <button type="button" class="btn btn-ghost btn-xs" data-it-del="${idx}" style="color:var(--red);">✕</button>
            `;
            itemsHost.appendChild(row);
            if (!isMarker) {
              const slot = row.querySelector(`[data-it-img-slot="${idx}"]`);
              if (slot) {
                const miniPicker = createImagePicker({
                  label: 'Item Image',
                  mediaId: it.image || '',
                  hint: 'Optional',
                  compact: true,
                  onChange: (id) => { it.image = id || ''; },
                });
                slot.appendChild(miniPicker.el);
              }
            }
          });
          itemsHost.querySelectorAll('[data-it-lbl]').forEach((inp) => inp.addEventListener('input', () => {
            const i = Number(inp.dataset.itLbl);
            if (isMarker) itemsList[i].label = inp.value;
            else itemsList[i].text = inp.value;
          }));
          itemsHost.querySelectorAll('[data-it-cnt]').forEach((inp) => inp.addEventListener('input', () => { itemsList[Number(inp.dataset.itCnt)].count = Number(inp.value) || 0; }));
          itemsHost.querySelectorAll('[data-it-del]').forEach((b) => b.addEventListener('click', () => { itemsList.splice(Number(b.dataset.itDel), 1); renderVisualCanvasEditor(); }));
        }

        extraHostEl.querySelector('#btn-scard-add-dditem')?.addEventListener('click', () => {
          const nextNum = itemsList.length + 1;
          itemsList.push(isMarker
            ? { id: `marker_${Date.now().toString(36)}_${nextNum}`, label: `Pin ${nextNum}`, count: 1 }
            : { id: `item_${Date.now().toString(36)}_${nextNum}`, text: `Item ${nextNum}`, group: 1, infinite: false, image: '' });
          renderVisualCanvasEditor();
        });
        extraHostEl.querySelector('#scard-editor-canvas')?.addEventListener('click', (e) => {
          if (e.target.closest('[data-ed-zidx]')) {
            modalState.selectedZoneIdx = Number(e.target.closest('[data-ed-zidx]').dataset.edZidx);
            renderVisualCanvasEditor();
            return;
          }
          if (!modalState.backgroundImage) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const x = Number((((e.clientX - rect.left) / rect.width) * 100).toFixed(1));
          const y = Number((((e.clientY - rect.top) / rect.height) * 100).toFixed(1));
          const idx = modalState.dropzones.length;
          const defaultBind = itemsList[Math.min(idx, itemsList.length - 1)]?.id || '';
          if (isMarker) {
            modalState.dropzones.push({ id: `zone_${idx + 1}`, label: `Zone ${idx + 1}`, x, y, markerId: defaultBind, shape: 'circle', coords: `${x},${y};7` });
          } else {
            modalState.dropzones.push({ id: `zone_${idx + 1}`, label: `Zone ${idx + 1}`, x, y, group: 1, correctItemId: defaultBind });
          }
          modalState.selectedZoneIdx = modalState.dropzones.length - 1;
          renderVisualCanvasEditor();
        });
        extraHostEl.querySelector('#scard-zone-bind')?.addEventListener('change', (e) => {
          const z = modalState.dropzones[modalState.selectedZoneIdx];
          if (!z) return;
          if (isMarker) z.markerId = e.target.value;
          else z.correctItemId = e.target.value;
        });
        extraHostEl.querySelector('#scard-zone-radius')?.addEventListener('input', (e) => {
          const z = modalState.dropzones[modalState.selectedZoneIdx];
          if (!z) return;
          const r = Math.max(2, Math.min(40, Number(e.target.value) || 7));
          z.shape = 'circle';
          z.coords = `${z.x ?? 50},${z.y ?? 50};${r}`;
          renderVisualCanvasEditor();
        });
        extraHostEl.querySelector('#btn-scard-del-zone')?.addEventListener('click', () => {
          modalState.dropzones.splice(modalState.selectedZoneIdx, 1);
          modalState.selectedZoneIdx = Math.max(0, modalState.selectedZoneIdx - 1);
          renderVisualCanvasEditor();
        });
        extraHostEl.querySelector('#btn-scard-clear-zones')?.addEventListener('click', () => {
          modalState.dropzones = [];
          modalState.selectedZoneIdx = 0;
          renderVisualCanvasEditor();
        });
      };
      renderVisualCanvasEditor();
    }
  }

  function collectModalPayload(type, card) {
    const out = { ...card };
    if (modalState.promptImage) out.promptImage = modalState.promptImage;
    else delete out.promptImage;
    if (MODAL_EXTRAS.has(type)) return MODAL_EXTRAS.get(type).collect(out);
    if (type === 'shortanswer') {
      out.caseSensitive = Boolean(modalState.caseSensitive);
      return out;
    }
    if (type === 'numerical') {
      const num = modalState.numericAnswer !== '' ? Number(modalState.numericAnswer) : NaN;
      if (!Number.isFinite(num)) return { error: 'Enter a valid numeric answer' };
      out.numericAnswer = num;
      out.tolerance = Number(modalState.tolerance || 0.01);
      out.unit = modalState.unit.trim();
      out.answerText = `${num}${out.unit ? ` ${out.unit}` : ''}`;
      return out;
    }
    if (type === 'calculated') {
      if (!modalState.formula.trim()) return { error: 'Enter a formula or numeric value' };
      out.formula = modalState.formula.trim();
      out.variables = modalState.variables.filter((v) => v.name);
      out.tolerance = Number(modalState.tolerance || 0.01);
      out.unit = modalState.unit.trim();
      const sample = {};
      for (const v of out.variables) sample[v.name] = Number(v.min ?? 1);
      const ex = evaluateFormula(out.formula, sample);
      out.numericAnswer = Number.isFinite(ex) ? ex : null;
      out.answerText = `${out.formula}${out.unit ? ` (${out.unit})` : ''}`;
      return out;
    }
    if (type === 'ordering') {
      const clean = modalState.items.map((s) => s.trim()).filter(Boolean);
      if (clean.length < 2) return { error: 'Add at least 2 ordering steps' };
      out.items = clean;
      out.gradingMode = modalState.gradingMode || 'absolute';
      out.answerKnown = true;
      out.answerText = clean.map((s, i) => `${i + 1}. ${s}`).join('\n');
      return out;
    }
    if (type === 'cloze') {
      if (!modalState.template.trim()) return { error: 'Enter template text with {{1}} blanks' };
      out.template = modalState.template;
      out.blanks = modalState.blanks.map((b, i) => ({
        index: Number(b.index ?? i + 1),
        kind: b.kind || 'shortanswer',
        answer: String(b.answer || '').trim(),
        acceptedAnswers: b.answer ? [String(b.answer).trim()] : [],
        options: getClozeBlankOptions(b),
      }));
      out.answerText = out.blanks.map((b) => `[${b.index}] ${b.answer}`).join(' · ');
      return out;
    }
    if (type === 'gapselect' || type === 'ddwtos') {
      if (!modalState.template.trim()) return { error: 'Enter template text with {{1}} blanks' };
      out.template = modalState.template;
      out.gaps = modalState.gaps.map((g, i) => ({
        index: Number(g.index ?? i + 1),
        answer: String(g.answer || '').trim(),
        group: Number(g.group || 1),
      }));
      const combined = [
        ...out.gaps.map((g) => ({ text: g.answer, group: g.group, infinite: false })),
        ...modalState.choices.map((c) => ({ text: String(c.text || '').trim(), group: Number(c.group || 1), infinite: Boolean(c.infinite) })),
      ].filter((c) => c.text);
      const seen = new Set();
      out.choices = combined.filter((c) => {
        const k = `${c.group}:${c.text}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      out.answerText = out.gaps.map((g) => `[${g.index}] ${g.answer}`).join(' · ');
      return out;
    }
    if (type === 'ddimageortext') {
      out.backgroundImage = modalState.backgroundImage || '';
      out.dragItems = modalState.dragItems.map((it, i) => ({
        id: String(it.id || `item_${i + 1}`),
        text: String(it.text || '').trim(),
        image: it.image || '',
        group: Number(it.group || 1),
        infinite: Boolean(it.infinite),
      }));
      out.dropzones = modalState.dropzones.map((z, i) => ({
        id: String(z.id || `zone_${i + 1}`),
        label: String(z.label || `Zone ${i + 1}`).trim(),
        x: Number(z.x ?? 50),
        y: Number(z.y ?? 50),
        group: Number(z.group || 1),
        correctItemId: String(z.correctItemId || ''),
      }));
      out.answerText = out.dropzones.map((z, i) => {
        const it = out.dragItems.find((x) => x.id === z.correctItemId);
        return `Zone ${i + 1}: ${it?.text || z.correctItemId || '—'}`;
      }).join('\n');
      return out;
    }
    if (type === 'ddmarker') {
      out.backgroundImage = modalState.backgroundImage || '';
      out.markers = modalState.markers.map((m, i) => ({
        id: String(m.id || `marker_${i + 1}`),
        label: String(m.label || '').trim(),
        count: Number(m.count ?? 0),
      }));
      out.dropzones = modalState.dropzones.map((z, i) => ({
        id: String(z.id || `zone_${i + 1}`),
        label: String(z.label || `Zone ${i + 1}`).trim(),
        x: Number(z.x ?? 50),
        y: Number(z.y ?? 50),
        markerId: String(z.markerId || ''),
        shape: z.shape || 'circle',
        coords: String(z.coords || `${z.x ?? 50},${z.y ?? 50};7`),
      }));
      out.answerText = out.dropzones.map((z, i) => {
        const mk = out.markers.find((x) => x.id === z.markerId);
        return `${mk?.label || z.markerId || 'Marker'} → Zone ${i + 1} (${z.x}%, ${z.y}%)`;
      }).join('\n');
      return out;
    }
    return out;
  }

  global.PolyKitStudyWidgets = {
    QTYPE_LABELS,
    sanitizeStudyHtml,
    substituteCalcVars,
    renderCardPromptHtml,
    shouldShowSeparatePrompt,
    openImageZoomLightbox,
    evaluateFormula,
    instantiateCalculated,
    resolveMediaUrl,
    hydrateMedia,
    renderPromptMediaTag,
    renderAnswerMediaTag,
    createImagePicker,
    renderQuestionWidget,
    registerQuestionType,
    registerModalExtras,
    registerFullQuestionType: (def) => addonTypes()?.register(def, { registerQuestionType, registerModalExtras, labels: QTYPE_LABELS }),
    typeShowsAnswerBox: (type) => Boolean(addonTypes()?.showsAnswerBox(type)),
    renderPracticeType,
    isExamAnswered,
    renderExamType,
    gradeExamType,
    renderExamReviewBody,
    mountExamReviewCard,
    renderCorrectAnswerBlock,
    initModal,
    populateModal,
    renderModalExtras,
    collectModalPayload,
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.PolyKitStudyWidgets;
  }
})(typeof window !== 'undefined' ? window : globalThis);
