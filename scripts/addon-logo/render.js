'use strict';

// Draws an SVG as the PNG an addon's "logo" field wants (8-bit RGBA, square). Development only:
//   npx electron scripts/addon-logo/render.js <in.svg> <out.png> [<in2.svg> <out2.png> …] [--size=256]
// It runs a hidden, offline window and draws each SVG on a canvas.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { app, BrowserWindow } = require('electron');

const args = process.argv.slice(process.argv.findIndex((a) => path.resolve(a) === __filename) + 1);
const size = Number((args.find((a) => a.startsWith('--size=')) || '').slice(7)) || 256;
const files = args.filter((a) => !a.startsWith('--'));

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'pk-logo-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  await win.loadURL('about:blank');
  for (let i = 0; i + 1 < files.length; i += 2) {
    const svg = fs.readFileSync(files[i]).toString('base64');
    const url = await win.webContents.executeJavaScript(`new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = Object.assign(document.createElement('canvas'), { width: ${size}, height: ${size} });
        canvas.getContext('2d').drawImage(img, 0, 0, ${size}, ${size});
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('The SVG could not be drawn.'));
      img.src = 'data:image/svg+xml;base64,${svg}';
    })`);
    fs.writeFileSync(files[i + 1], Buffer.from(url.split(',')[1], 'base64'));
    process.stdout.write(`wrote ${files[i + 1]}\n`);
  }
  app.quit();
}).catch((err) => {
  process.stderr.write(`${err.message}\n`);
  app.exit(1);
});
