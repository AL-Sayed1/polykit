'use strict';

// What an addon is and what it will do, told only from the facts in its manifest. The install sheet, Settings → Addons
// and the official addons catalog (app and website) all read this, so they say the same thing.
const fs = require('fs');
const path = require('path');
const { logoProblem, safeRelPath } = require('./addonPackage');

const list = (items) => (items.length > 6 ? `${items.slice(0, 6).join(', ')} and ${items.length - 6} more` : items.join(', '));
const hasFiles = (part) => Boolean(part && (part.scripts?.length || part.styles?.length));

/** [{ id, title, detail, tone }] — tone 'strong' marks what reaches beyond PolyKit's window. */
function factsOf(manifest) {
  const m = manifest || {};
  const facts = [];
  const add = (id, title, detail = '', tone = '') => facts.push({ id, title, detail, tone });
  if (m.main) add('main', 'Runs code in PolyKit’s background process', 'It can reach your files, the internet and other programs, as PolyKit itself can.', 'strong');
  if (hasFiles(m.renderer)) add('window', 'Runs in the PolyKit window', 'It can see your PolyKit data and do anything the window can, including installing other addons.', 'strong');
  const windows = [['kipPet', 'desktop Kip'], ['kipPanel', 'the Kip panel']].filter(([key]) => hasFiles(m.windows?.[key])).map(([, name]) => name);
  if (windows.length) add('kip', `Runs in ${windows.join(' and ')}`);
  if (m.mcp) add('mcp', 'Adds tools for AI assistants', 'Assistants connected to PolyKit’s MCP server can use them.');
  if (m.questionTypes?.length) add('questions', 'Adds question types', list(m.questionTypes.map((q) => q.label)));
  if (m.shortcuts?.length) add('shortcuts', 'Adds keyboard shortcuts', list(m.shortcuts.map((s) => s.label)));
  if (m.notifications?.length) add('alerts', 'Can send alerts', `${list(m.notifications.map((n) => n.label))}. Each has a switch in Settings.`);
  if (!facts.length) add('none', 'Adds no code');
  return facts;
}

const dataUrl = (buf) => (buf && !logoProblem(buf) ? `data:image/png;base64,${buf.toString('base64')}` : '');

/** The logo of an unpacked addon folder as a data: URL, or ''. */
function logoFromFolder(dir, manifest) {
  const rel = manifest?.logo && safeRelPath(manifest.logo);
  if (!rel) return '';
  try {
    const file = fs.realpathSync(path.join(dir, ...rel.split('/')));
    if (!file.startsWith(fs.realpathSync(dir) + path.sep)) return '';
    return dataUrl(fs.readFileSync(file));
  } catch {
    return '';
  }
}

/** Summary of a parsed package ({ manifest, files }). */
function describeAddon({ manifest, files }) {
  return {
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    author: manifest.author || '',
    description: manifest.description || '',
    homepage: manifest.homepage || '',
    logo: manifest.logo ? dataUrl(files?.get(manifest.logo)) : '',
    facts: factsOf(manifest),
  };
}

module.exports = { describeAddon, factsOf, logoFromFolder };
