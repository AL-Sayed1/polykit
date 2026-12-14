'use strict';
// Reads a *group* of source files so contract tests survive file splits.
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const RENDERER_DIR = path.join(REPO_ROOT, 'src', 'renderer');
const MAIN_DIR = path.join(REPO_ROOT, 'src', 'main');

function read(file) {
  return fs.readFileSync(file, 'utf8');
}

function walkJs(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkJs(full));
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

function htmlRefs(regex) {
  const html = read(path.join(RENDERER_DIR, 'index.html'));
  const refs = [];
  let m;
  while ((m = regex.exec(html))) refs.push(path.join(RENDERER_DIR, m[1].replace(/^\.\//, '')));
  return refs;
}

function readSourceGroup(group) {
  switch (group) {
    case 'html':
      return read(path.join(RENDERER_DIR, 'index.html'));
    case 'preload':
      return read(path.join(MAIN_DIR, 'preload.js'));
    case 'main':
      return walkJs(MAIN_DIR).filter((f) => path.basename(f) !== 'preload.js').map(read).join('\n');
    case 'renderer':
      return htmlRefs(/<script[^>]+src="([^"]+\.js)"/g).filter((f) => fs.existsSync(f)).map(read).join('\n');
    case 'styles':
      return htmlRefs(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+\.css)"/g).filter((f) => fs.existsSync(f)).map(read).join('\n');
    case 'arcade':
      return [path.join(RENDERER_DIR, 'kipArcade.js'), ...walkJs(path.join(RENDERER_DIR, 'arcade'))].map(read).join('\n');
    default:
      throw new Error(`Unknown source group: ${group}`);
  }
}

module.exports = { readSourceGroup, REPO_ROOT };
