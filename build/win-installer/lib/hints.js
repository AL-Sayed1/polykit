'use strict';

// The texts the installer shows, from ../hints.json: checked here and turned into C#.
// Windows wording only, since this is the Windows installer.

const fs = require('node:fs');
const path = require('node:path');

const HINTS_PATH = path.join(__dirname, '..', 'hints.json');
const ACCENTS = { orange: '#E07230', amber: '#EEAA52', green: '#69C491', blue: '#7BA7D9' };
const LIMITS = { cards: 3, minTips: 6, maxTips: 12, cardTitle: 40, cardBody: 66, tipTitle: 36, tipBody: 140, readyTip: 130 };
const SHAPE = 'Expected { version: 1, featureCards: [3 × { title, body, accent }], tips: [6–12 × { title, body }], readyTip }.';
const BANNED = [
  [/⌘|⌥|\bCmd\b|\bFinder\b|menu bar/i, 'macOS wording'],
  [/Ctrl\s*\/|\((?:Windows|macOS|Mac)\)/i, 'wording that hedges between systems'],
  [/\d+[- ]tool/i, 'a tool count, which goes out of date'],
];

function validateHints(hints) {
  const problems = [];
  const object = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {});
  const text = (value, where, max) => {
    if (typeof value !== 'string' || !value.trim()) {
      problems.push(`${where}: missing text`);
      return;
    }
    if (value.length > max) problems.push(`${where}: ${value.length} characters, the limit is ${max}`);
    for (const [pattern, why] of BANNED) {
      if (pattern.test(value)) problems.push(`${where}: contains ${why}`);
    }
  };
  const list = (value, where, min, max) => {
    if (Array.isArray(value) && value.length >= min && value.length <= max) return value;
    problems.push(`${where}: expected ${min === max ? min : `${min} to ${max}`} entries`);
    return Array.isArray(value) ? value : [];
  };

  const root = object(hints);
  if (root.version !== 1) problems.push('version: expected 1');
  list(root.featureCards, 'featureCards', LIMITS.cards, LIMITS.cards).forEach((entry, i) => {
    const card = object(entry);
    text(card.title, `featureCards[${i}].title`, LIMITS.cardTitle);
    text(card.body, `featureCards[${i}].body`, LIMITS.cardBody);
    if (!Object.hasOwn(ACCENTS, card.accent)) {
      problems.push(`featureCards[${i}].accent: expected one of ${Object.keys(ACCENTS).join(', ')}`);
    }
  });
  list(root.tips, 'tips', LIMITS.minTips, LIMITS.maxTips).forEach((entry, i) => {
    const tip = object(entry);
    text(tip.title, `tips[${i}].title`, LIMITS.tipTitle);
    text(tip.body, `tips[${i}].body`, LIMITS.tipBody);
  });
  text(root.readyTip, 'readyTip', LIMITS.readyTip);

  if (problems.length) throw new Error(`Invalid installer hints:\n  ${problems.join('\n  ')}\n${SHAPE}`);
  return hints;
}

function loadHints(file = HINTS_PATH) {
  return validateHints(JSON.parse(fs.readFileSync(file, 'utf8')));
}

/** A C# verbatim string: only the quote needs escaping. */
const literal = (value) => `@"${String(value).replace(/"/g, '""')}"`;

function toCSharp(hints) {
  const rows = (entries) => entries.map((fields) => `            new string[] { ${fields.map(literal).join(', ')} }`).join(',\n');
  return `// Generated from build/win-installer/hints.json. Do not edit.
namespace PolyKitInstaller
{
    internal static class InstallerHints
    {
        public static readonly string[][] FeatureCards = new string[][]
        {
${rows(hints.featureCards.map((c) => [c.title, c.body, ACCENTS[c.accent]]))}
        };

        public static readonly string[][] Tips = new string[][]
        {
${rows(hints.tips.map((t) => [t.title, t.body]))}
        };

        public static readonly string ReadyTip = ${literal(hints.readyTip)};
    }
}
`;
}

module.exports = { ACCENTS, LIMITS, validateHints, loadHints, toCSharp };
