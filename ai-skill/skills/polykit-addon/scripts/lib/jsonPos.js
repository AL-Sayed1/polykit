'use strict';

// JSON.parse that also remembers where every value starts (line and column), so errors in addon.json can point at
// the exact place. pos('shortcuts.0.keys') → { line, column } (1-based), or the nearest parent that exists.

function parseWithPositions(text) {
  const positions = new Map();
  let i = 0;
  let line = 1;
  let col = 1;
  const at = () => ({ line, column: col });
  const fail = (msg) => {
    const err = new SyntaxError(`${msg} at line ${line}, column ${col}`);
    err.line = line;
    err.column = col;
    throw err;
  };
  const adv = (n = 1) => {
    for (let k = 0; k < n; k += 1) {
      if (text[i] === '\n') {
        line += 1;
        col = 1;
      } else col += 1;
      i += 1;
    }
  };
  const ws = () => {
    while (i < text.length && /\s/.test(text[i])) adv();
  };
  if (text.charCodeAt(0) === 0xfeff) i = 1;
  function value(p) {
    ws();
    positions.set(p, at());
    const ch = text[i];
    if (ch === '{') return object(p);
    if (ch === '[') return array(p);
    if (ch === '"') return string();
    if (ch === 't' && text.startsWith('true', i)) return adv(4), true;
    if (ch === 'f' && text.startsWith('false', i)) return adv(5), false;
    if (ch === 'n' && text.startsWith('null', i)) return adv(4), null;
    const m = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/.exec(text.slice(i));
    if (m) {
      adv(m[0].length);
      return Number(m[0]);
    }
    if (ch === undefined) fail('Unexpected end of file');
    if (ch === "'") fail('JSON strings need double quotes (") not single quotes');
    return fail(`Unexpected character ${JSON.stringify(ch)}`);
  }
  function string() {
    let out = '';
    adv();
    while (i < text.length && text[i] !== '"') {
      if (text[i] === '\n') fail('A string cannot span lines');
      if (text[i] === '\\') {
        const n = text[i + 1];
        const map = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
        if (n === 'u') {
          out += String.fromCharCode(parseInt(text.slice(i + 2, i + 6), 16));
          adv(6);
          continue;
        }
        if (!(n in map)) fail('Bad escape in string');
        out += map[n];
        adv(2);
        continue;
      }
      out += text[i];
      adv();
    }
    if (text[i] !== '"') fail('Unterminated string');
    adv();
    return out;
  }
  const join = (p, k) => (p ? `${p}.${k}` : String(k));
  function object(p) {
    const out = {};
    adv();
    ws();
    if (text[i] === '}') return adv(), out;
    for (;;) {
      ws();
      if (text[i] !== '"') fail(text[i] === '}' ? 'Trailing comma before }' : 'Expected a "key" in double quotes');
      const keyPos = at();
      const key = string();
      positions.set(`${join(p, key)}#key`, keyPos);
      ws();
      if (text[i] !== ':') fail('Expected : after the key');
      adv();
      out[key] = value(join(p, key));
      ws();
      if (text[i] === ',') {
        adv();
        continue;
      }
      if (text[i] === '}') return adv(), out;
      fail('Expected , or } (a comma may be missing)');
    }
  }
  function array(p) {
    const out = [];
    adv();
    ws();
    if (text[i] === ']') return adv(), out;
    for (;;) {
      ws();
      if (text[i] === ']') fail('Trailing comma before ]');
      out.push(value(join(p, out.length)));
      ws();
      if (text[i] === ',') {
        adv();
        continue;
      }
      if (text[i] === ']') return adv(), out;
      fail('Expected , or ] (a comma may be missing)');
    }
  }
  const data = value('');
  ws();
  if (i < text.length) fail('Unexpected text after the end of the JSON');
  const pos = (p) => {
    let cur = String(p || '');
    for (;;) {
      if (positions.has(`${cur}#key`)) return positions.get(`${cur}#key`);
      if (positions.has(cur)) return positions.get(cur);
      if (!cur) return { line: 1, column: 1 };
      cur = cur.includes('.') ? cur.slice(0, cur.lastIndexOf('.')) : '';
    }
  };
  return { data, pos };
}

module.exports = { parseWithPositions };
