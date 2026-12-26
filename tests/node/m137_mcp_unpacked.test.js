'use strict';

// AI apps start the MCP server with plain Node from app.asar.unpacked, where only the files in build.asarUnpack exist.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const { asarUnpack } = require('../../package.json').build;

const unpacked = (rel) => asarUnpack.some((p) => (p.endsWith('/**/*') ? rel.startsWith(p.slice(0, -4)) : rel === p));

function loadedFrom(entry) {
  const seen = new Set();
  const queue = [require.resolve(entry)];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    if (!file.endsWith('.js')) continue;
    for (const [, request] of fs.readFileSync(file, 'utf8').matchAll(/\brequire\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) {
      queue.push(require.resolve(path.resolve(path.dirname(file), request)));
    }
  }
  return [...seen].map((file) => path.relative(ROOT, file).split(path.sep).join('/'));
}

test('every file the MCP server loads is unpacked beside it', () => {
  const files = loadedFrom(path.join(ROOT, 'src', 'mcp', 'mcpServer.js'));
  assert.ok(files.length > 20 && files.includes('package.json'), `followed only ${files.length} files`);
  assert.deepEqual(files.filter((rel) => !unpacked(rel)), []);
});
