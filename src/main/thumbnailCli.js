'use strict';

// What a Linux file manager runs to picture a .pkaddon file:  thumbnailCli.js <input> <output.png> [size]
// linuxFileTypes.js copies it, pkaddonIcon.js and the frame into one folder, so it needs nothing else from the app.
const fs = require('fs');
const path = require('path');

const beside = path.join(__dirname, 'pkaddonIcon.js');
const { thumbnail } = require(fs.existsSync(beside) ? beside : '../services/pkaddonIcon');

function run([input, output, size], assets = __dirname) {
  if (!input || !output || fs.statSync(input).size > 20 * 1024 * 1024) return false;
  const png = thumbnail(fs.readFileSync(input), {
    frame: fs.readFileSync(path.join(assets, 'pkaddon-frame.png')),
    layout: JSON.parse(fs.readFileSync(path.join(assets, 'pkaddon-frame.json'), 'utf8')),
    size: Number(size) || 256,
  });
  if (!png) return false;
  fs.writeFileSync(output, png);
  return true;
}

if (require.main === module) {
  try {
    process.exitCode = run(process.argv.slice(2)) ? 0 : 1;
  } catch {
    process.exitCode = 1;
  }
}

module.exports = { run };
