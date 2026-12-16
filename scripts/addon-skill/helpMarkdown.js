'use strict';

// Turns PolyKit's Help pages (src/shared/helpDocs.js format) into Markdown for the polykit-addon AI skill, so the
// skill's guide always says what the app's own developer guide says.

const Docs = require('../../src/shared/helpDocs');

/** Inline Help format → Markdown. */
function inline(text, opts = {}) {
  return Docs.resolveTokens(String(text ?? ''), opts)
    .replace(/\{key:([^}]+)\}/g, (_m, k) => `\`${k}\``)
    .replace(/\{kbd:([^}]+)\}/g, (_m, k) => `the keys of shortcut \`${k}\``)
    .replace(/\{ui:([^}]+)\}/g, (_m, k) => `**${k}**`)
    .replace(/\{os:([^|}]*)\|([^}]*)\}/g, (_m, win, mac) => `${win} (macOS: ${mac})`)
    .replace(/\[\[([a-z0-9-]+)(?:#([a-z0-9-]+))?\|([^\]]+)\]\]/g, (_m, id, sec, label) => `${label} (see ${link(id, sec)})`)
    .replace(/\[\[([a-z0-9-]+)(?:#([a-z0-9-]+))?\]\]/g, (_m, id, sec) => link(id, sec));
}

function link(id, sec) {
  return sec ? `guide/${id}.md#${sec}` : `guide/${id}.md`;
}

const cell = (t, opts) => inline(t, opts).replace(/\|/g, '\\|').replace(/\n/g, ' ');

function block(b, opts = {}) {
  const [kind, a, c] = b;
  switch (kind) {
    case 'p':
      return inline(a, opts);
    case 'steps':
      return a.map((t, i) => `${i + 1}. ${inline(t, opts)}`).join('\n');
    case 'list':
      return a.map((t) => `- ${inline(t, opts)}`).join('\n');
    case 'tip':
    case 'note':
    case 'warn': {
      const label = { tip: 'Tip', note: 'Note', warn: 'Warning' }[kind];
      return `> **${c ? inline(c, opts) : label}:** ${inline(a, opts)}`;
    }
    case 'table':
      return [`| ${a.map((h) => cell(h, opts)).join(' | ')} |`, `| ${a.map(() => '---').join(' | ')} |`, ...c.map((row) => `| ${row.map((x) => cell(x, opts)).join(' | ')} |`)].join('\n');
    case 'facts':
      return a.map(([k, v]) => `- **${inline(k, opts)}:** ${inline(v, opts)}`).join('\n');
    case 'code': {
      const lang = /\.json$|^addon\.json$|manifest/i.test(String(a)) ? 'json' : /\.css$/.test(String(a)) ? 'css' : /\.html$/.test(String(a)) ? 'html' : 'js';
      const src = Docs.resolveTokens(c, opts);
      return `${a ? `\`${a}\`:\n\n` : ''}\`\`\`${lang}\n${src}\n\`\`\``;
    }
    case 'cards':
      return a.map(([, title, text]) => `- **${inline(title, opts)}:** ${inline(text, opts)}`).join('\n');
    case 'keys':
      return a.map(([actionId, label]) => `- ${inline(label, opts)}: shortcut \`${actionId}\``).join('\n');
    case 'open':
      return '';
    case 'showcase':
    case 'try':
    case 'figure':
    case 'showme':
    case 'launch':
    case 'shortcuts':
    case 'map':
    case 'official':
      return '[Kip\'s Break Arcade](https://github.com/AL-Sayed1/polykit-kip-arcade) (official addon)';
    case 'aiskill':
      return '';
    default:
      return '';
  }
}

/** One Help page → a Markdown document. */
function pageToMarkdown(page, opts = {}) {
  const out = [`# ${page.title}`, ''];
  if (page.summary) out.push(inline(page.summary, opts), '');
  for (const sec of page.sections || []) {
    out.push(`<a id="${sec.id}"></a>`, `## ${sec.title}`, '');
    for (const b of sec.blocks || []) {
      const md = block(b, opts);
      if (md) out.push(md, '');
    }
  }
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

module.exports = { pageToMarkdown, inline };
