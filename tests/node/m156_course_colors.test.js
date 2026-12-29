'use strict';
// Course codes are small text in their course's color, so every color has to be readable wherever a code is drawn.
const { it, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '../../src/renderer/styles.css'), 'utf8');

/** The variables of the first rule that starts with this selector. */
function vars(selector) {
  const start = css.indexOf(`\n${selector}`);
  assert.ok(start >= 0, `no rule for ${selector}`);
  const body = css.slice(css.indexOf('{', start), css.indexOf('\n}', start));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}
const dark = vars(':root');
const THEMES = { dark, light: { ...dark, ...vars('[data-theme="light"]') } };

function rgba(value) {
  if (value.startsWith('#')) return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)).concat(1);
  const n = value.match(/[\d.]+/g).map(Number);
  return n.length === 3 ? [...n, 1] : n;
}
const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
function luminance(c) {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('M156: course colors', () => {
  for (const [name, theme] of Object.entries(THEMES)) {
    it(`every course color is readable as text in the ${name} theme, on cards, on hover and on its own tint`, () => {
      const poor = [];
      for (const surface of ['--bg-app', '--bg-surface', '--bg-card', '--bg-card-subtle']) {
        for (const layer of [null, '--bg-hover', '--accent-soft']) {
          const plain = layer ? over(rgba(theme[layer]), rgba(theme[surface])) : rgba(theme[surface]);
          for (let i = 0; i < 6; i++) {
            const text = rgba(theme[`--course-c${i}`]);
            const tinted = over(rgba(theme[`--course-c${i}-bg`]), plain);
            for (const [what, under] of [['plain', plain], ['tinted', tinted]]) {
              const ratio = contrast(text, under);
              if (ratio < 4.5) poor.push(`c${i} on ${surface} ${layer || ''} ${what}: ${ratio.toFixed(2)}`);
            }
          }
        }
      }
      assert.deepEqual(poor, []);
    });
  }

  it('a page that asks for eight colors gets two of the six again, which follow every theme', () => {
    assert.equal(dark['--course-c6'], 'var(--course-c2)');
    assert.equal(dark['--course-c7'], 'var(--course-c0)');
    assert.equal(THEMES.light['--course-c6'], dark['--course-c6']);
  });
});
