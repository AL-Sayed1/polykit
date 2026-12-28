'use strict';

// Turns a Word, PowerPoint, OpenDocument or text file into a PDF on this computer, for the document reader. The first
// that works is used: Microsoft Office, LibreOffice, then PolyKit's own simpler layout. Nothing is uploaded.
// File paths reach the other programs as environment variables or arguments, never as part of a script.
const { execFile } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { createPrintPdf } = require('./notePdf');
const { readOfficeDocument } = require('../services/officeDocument');
const { renameWithRetry } = require('../services/storage/atomicJson');

const PAGE = path.join(__dirname, '..', 'renderer', 'print', 'document.html');
const TIMEOUT_MS = 120000;
const POINTS_PER_INCH = 72;
const WORD_EXTS = ['docx', 'doc', 'rtf', 'odt'];
const SLIDE_EXTS = ['pptx', 'ppt', 'odp'];
const PLAIN_EXTS = ['txt', 'md'];

// Word starts a copy of its own, so it can always be closed. Macros stay off (AutomationSecurity 3), and a wrong
// password makes a protected file fail instead of asking.
const WORD_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  '$app = New-Object -ComObject Word.Application',
  'try {',
  '$app.Visible = $false; $app.DisplayAlerts = 0; $app.AutomationSecurity = 3',
  "$doc = $app.Documents.Open($env:PK_IN, $false, $true, $false, 'polykit')",
  '$doc.ExportAsFixedFormat($env:PK_OUT, 17)',
  '$doc.Close([ref]0)',
  '} finally { $app.Quit([ref]0) }',
].join('\n');

// PowerPoint only ever runs once: this can be the window the person has open. It is closed only when it was not running
// before and nothing else is open in it, and its macro setting is put back.
const SLIDES_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  '$running = [bool](Get-Process POWERPNT -ErrorAction SilentlyContinue)',
  '$app = New-Object -ComObject PowerPoint.Application',
  '$security = $app.AutomationSecurity',
  'try {',
  '$app.AutomationSecurity = 3',
  '$deck = $app.Presentations.Open($env:PK_IN, -1, 0, 0)',
  'try { $deck.SaveAs($env:PK_OUT, 32) } finally { $deck.Close() }',
  '} finally {',
  '$app.AutomationSecurity = $security',
  'if (-not $running -and $app.Presentations.Count -eq 0) { $app.Quit() }',
  '}',
].join('\n');

const LIBREOFFICE_PATHS = {
  win32: () => [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(Boolean).map((dir) => path.join(dir, 'LibreOffice', 'program', 'soffice.exe')),
  darwin: () => ['/Applications/LibreOffice.app/Contents/MacOS/soffice', path.join(os.homedir(), 'Applications/LibreOffice.app/Contents/MacOS/soffice')],
  linux: () => ['/usr/bin/soffice', '/usr/bin/libreoffice', '/usr/local/bin/soffice', '/snap/bin/libreoffice'],
};

const run = (file, args, options) => new Promise((resolve, reject) => {
  const child = execFile(file, args, { timeout: TIMEOUT_MS, windowsHide: true, maxBuffer: 1024 * 1024, ...options }, (err, _out, stderr) => {
    process.removeListener('exit', stop);
    if (err) reject(new Error(String(stderr || err.message).trim().split('\n')[0].slice(0, 200)));
    else resolve();
  });
  // Quitting PolyKit ends it too. Not on Windows: there the script has to stay, to close the Office it opened.
  const stop = () => { if (process.platform !== 'win32') child.kill(); };
  process.once('exit', stop);
});

const isPdf = (file) => {
  try {
    const head = Buffer.alloc(5);
    const fd = fs.openSync(file, 'r');
    try {
      fs.readSync(fd, head, 0, 5, 0);
    } finally {
      fs.closeSync(fd);
    }
    return head.toString('latin1') === '%PDF-';
  } catch {
    return false;
  }
};

/**
 * `cacheDir()`: where finished PDFs are kept, by the content of the file they came from.
 * `engines` replaces the real ones in tests.
 */
function createDocumentPdf({ BrowserWindow, cacheDir, platform = process.platform, runProgram = run, exists = fs.existsSync, log = null, engines = null }) {
  const pending = new Map(); // cached file -> the conversion making it
  let queue = Promise.resolve(); // one at a time: Office does not like being asked twice at once

  const officeEngine = {
    name: 'Microsoft Office',
    async convert({ input, output, ext }) {
      const script = WORD_EXTS.includes(ext) ? WORD_SCRIPT : SLIDE_EXTS.includes(ext) ? SLIDES_SCRIPT : null;
      if (platform !== 'win32' || !script) return false;
      const shell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      await runProgram(shell, ['-NoProfile', '-NonInteractive', '-Command', script], { env: { ...process.env, PK_IN: input, PK_OUT: output } });
      return true;
    },
  };

  const libreOfficeEngine = {
    name: 'LibreOffice',
    async convert({ input, output, ext, dir }) {
      const program = !PLAIN_EXTS.includes(ext) && (LIBREOFFICE_PATHS[platform]?.() || []).find((file) => exists(file));
      if (!program) return false;
      // A profile of its own: with the person's profile it would hand the file to their open window.
      const profile = pathToFileURL(path.join(dir, 'profile')).href;
      await runProgram(program, [`-env:UserInstallation=${profile}`, '--headless', '--norestore', '--convert-to', 'pdf', '--outdir', dir, input], {});
      const made = path.join(dir, `${path.basename(input, path.extname(input))}.pdf`);
      if (made !== output) fs.renameSync(made, output);
      return true;
    },
  };

  const ownEngine = {
    name: 'PolyKit',
    async convert({ input, output, ext }) {
      const content = readOfficeDocument(fs.readFileSync(input), ext);
      if (!content) return false;
      const extra = content.kind === 'slides'
        ? { pageSize: { width: content.width / POINTS_PER_INCH, height: content.height / POINTS_PER_INCH }, margins: { top: 0, bottom: 0, left: 0, right: 0 } }
        : { margins: { top: 0.9, bottom: 0.9, left: 0.9, right: 0.9 } };
      fs.writeFileSync(output, await createPrintPdf({ BrowserWindow, page: PAGE, extra })(content));
      return true;
    },
  };

  const chain = engines || [officeEngine, libreOfficeEngine, ownEngine];

  async function make(source, ext, target) {
    // The copy has a plain name, so nothing in the real one can confuse another program.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-doc-'));
    try {
      const input = path.join(dir, `document.${ext}`);
      const output = path.join(dir, 'out.pdf');
      fs.copyFileSync(source, input);
      for (const engine of chain) {
        try {
          if (!(await engine.convert({ input, output, ext, dir })) || !isPdf(output)) continue;
        } catch (err) {
          log?.warn?.('reader', `${engine.name} could not convert a .${ext} file`, err.message);
          continue;
        }
        fs.mkdirSync(path.dirname(target), { recursive: true });
        const part = `${target}.part-${process.pid}`;
        fs.copyFileSync(output, part);
        renameWithRetry(part, target);
        return target;
      }
    } finally {
      // LibreOffice can hold its profile for a moment after it exits.
      fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {});
    }
    throw new Error(`PolyKit could not turn this .${ext} file into a PDF. Installing LibreOffice (free) usually fixes it, or save the file as a PDF first.`);
  }

  /** The PDF of `source` (a path); `ext` is its real type without the dot. */
  function toPdf(source, ext) {
    const digest = crypto.createHash('sha1').update(fs.readFileSync(source)).digest('hex');
    const target = path.join(cacheDir(), `${digest}.pdf`);
    if (isPdf(target)) return Promise.resolve(target);
    if (!pending.has(target)) {
      const job = queue.then(() => make(source, ext, target)).finally(() => pending.delete(target));
      queue = job.catch(() => {});
      pending.set(target, job);
    }
    return pending.get(target);
  }

  return { toPdf };
}

module.exports = { createDocumentPdf };
