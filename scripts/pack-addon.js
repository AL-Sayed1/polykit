#!/usr/bin/env node
'use strict';

// Packs an addon folder (with addon.json) into a single .pkaddon file:
//   node scripts/pack-addon.js <addon-folder> [out-file]
const fs = require('fs');
const path = require('path');
const { buildPackage, parsePackage } = require('../src/services/addonPackage');

const folder = path.resolve(process.argv[2] || '.');
const manifest = JSON.parse(fs.readFileSync(path.join(folder, 'addon.json'), 'utf8'));
const out = path.resolve(process.argv[3] || `${manifest.id}-${manifest.version}.pkaddon`);
const buf = buildPackage(folder);
parsePackage(buf, { appVersion: '999.0.0' }); // the same checks PolyKit runs before it stages the file
fs.writeFileSync(out, buf);
console.log(`Packed ${manifest.name} ${manifest.version} → ${out} (${(buf.length / 1024).toFixed(1)} KB)`);
