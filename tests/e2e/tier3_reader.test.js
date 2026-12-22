'use strict';

// The document reader in the real app: a course file opened by an addon is highlighted, cited in a note, cropped into a
// picture and found again from the note.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const assert = require('node:assert/strict');
const { describe } = require('node:test');
const { it } = require('./helpers/shard');

const { createHermeticEnv, runElectronSmoke } = require('./helpers/testEnv');
const { buildPackage } = require('../../src/services/addonPackage');

/** A small real PDF: one string per line, one array per page. */
function makePdf(pages) {
  const objects = [];
  const add = (body) => objects.push(body);
  const kids = pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ');
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  pages.forEach((lines, i) => {
    const text = `BT /F1 18 Tf 72 700 Td 26 TL ${lines.map((l) => `(${l}) Tj T*`).join(' ')} ET`;
    add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`);
    add(`<< /Length ${text.length} >>\nstream\n${text}\nendstream`);
  });
  let out = '%PDF-1.4\n';
  const at = objects.map((body, i) => {
    const start = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return start;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}`;
  return Buffer.from(`${out}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`, 'latin1');
}

describe('Tier 3: the document reader', () => {
  it('T3-RD-01: an addon opens a course PDF; its text and figures are cited in a note, and the citation leads back', async () => {
    const pdf = makePdf([['Cells and membranes', 'Osmosis moves water across a membrane', 'It needs no energy'], ['Second page', 'Diffusion spreads particles evenly']]);
    const asked = [];
    const server = http.createServer((req, res) => {
      asked.push([req.url, req.headers.authorization || '']);
      res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': pdf.length });
      res.end(pdf);
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const env = createHermeticEnv();
    try {
      const addon = path.join(env.dataDir, 'reader-addon');
      fs.cpSync(path.join(__dirname, 'fixtures', 'reader-addon'), addon, { recursive: true });
      fs.writeFileSync(path.join(addon, 'site.json'), JSON.stringify({ origin }));
      const staged = path.join(env.dataDir, 'addons', '.staged');
      fs.mkdirSync(staged, { recursive: true });
      fs.writeFileSync(path.join(staged, 'reader-demo.pkaddon'), buildPackage(addon));

      const script = `(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const q = (s) => document.querySelector(s);
        const until = async (fn, ms = 8000) => { const end = Date.now() + ms; let v; while (!(v = await fn()) && Date.now() < end) await sleep(60); if (!v) console.error('waited in vain for ' + fn); return v; };
        const out = {};
        await until(() => window.__readerDemo);
        const notes = window.polykit.notebook;
        const book = (await notes.createNode({ kind: 'notebook', title: 'Biology' })).node;
        const page = (await notes.createNode({ parentId: book.id, kind: 'page', title: 'Cells', markdown: 'My notes' })).node;
        const markdown = async () => (await notes.readPage({ id: page.id })).page.markdown;
        // The very first thing opened is a notebook: today's journal, the default, must not cover it.
        await window.__readerDemo.navigate.open({ kind: 'notebook', id: book.id });
        await sleep(900);
        out.folder = !q('#nb-folder').classList.contains('hidden') && q('#nb-doc').classList.contains('hidden');
        await window.__readerDemo.navigate.open({ kind: 'page', id: page.id });
        await until(() => q('#view-study .pk-prose, .pk-prose'));

        const docs = window.__readerDemo.documents;
        const file = { name: 'Week 1.pdf', fileurl: '${origin}/files/1?token=abc', courseId: 7 };
        out.canOpen = [docs.canOpen(file), docs.canOpen({ name: 'Marks.xlsx' })];
        out.sheet = await docs.open({ ...file, name: 'Marks.xlsx' });
        try { await docs.open({ name: 'x.pdf' }); } catch (err) { out.badCall = err.message; }
        out.opened = await docs.open({ ...file, beside: true });
        await until(() => document.querySelectorAll('.pk-rd-page[data-page="1"] .textLayer span').length >= 3);
        out.total = q('.pk-rd-page-total').textContent;
        out.besideNotes = Boolean(q('.pk-prose')?.offsetParent);

        // Select a line, then add it to the note.
        const line = [...document.querySelectorAll('.pk-rd-page[data-page="1"] .textLayer span')].find((s) => s.textContent.startsWith('Osmosis'));
        const range = document.createRange();
        range.selectNodeContents(line);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        const at = line.getBoundingClientRect();
        const pointer = (type, target, x, y, more = {}) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y, ...more }));
        pointer('pointerdown', line, at.left + 2, at.top + 4);
        pointer('pointerup', line, at.right - 2, at.top + 4);
        const add = await until(() => [...document.querySelectorAll('.pk-rd-popup-btn')].find((b) => b.textContent.includes('Add to note')));
        add?.click();
        out.cited = await until(async () => { const text = await markdown(); return /polykit:/.test(text) && text; });
        out.marks = document.querySelectorAll('.pk-rd-mark').length;

        // Citing without repeating: the same passage again, as a link alone.
        const words = (label) => until(() => [...document.querySelectorAll('.pk-rd-popup-btn')].find((b) => (b.textContent + b.title).includes(label)));
        const markAt = q('.pk-rd-mark').getBoundingClientRect();
        pointer('pointerdown', line, markAt.left + 5, markAt.top + 3);
        pointer('pointerup', line, markAt.left + 5, markAt.top + 3);
        (await words('Link only')).click();
        out.linkOnly = await until(async () => { const text = await markdown(); return (text.match(/polykit:/g) || []).length === 2 && text; });

        // Drag a box: it becomes a picture that is also a citation. Nothing goes into the note until it is asked for.
        const sheet = q('.pk-rd-page[data-page="1"]').getBoundingClientRect();
        q('[data-act="area"]').click();
        const surface = q('.pk-rd-page[data-page="1"]');
        pointer('pointerdown', surface, sheet.left + sheet.width * 0.1, sheet.top + 20);
        pointer('pointermove', document, sheet.left + sheet.width * 0.4, sheet.top + 90);
        pointer('pointerup', document, sheet.left + sheet.width * 0.6, sheet.top + 140);
        const place = await words('Copy the picture') && await words('Add to note');
        out.untouched = !/!\\[/.test(await markdown());
        place.click();
        out.pictured = await until(async () => { const text = await markdown(); return /!\\[/.test(text) && text; });

        // A note on the page, moved, then undone and redone.
        q('[data-act="note"]').click();
        surface.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: sheet.left + sheet.width * 0.5, clientY: sheet.top + sheet.height * 0.4 }));
        const area = await until(() => q('.pk-rd-note-edit'));
        area.value = 'Ask about this';
        area.dispatchEvent(new FocusEvent('blur')); // a window without the focus sends none itself
        const note = await until(() => q('.pk-rd-note'));
        const noteAt = note.getBoundingClientRect();
        pointer('pointerdown', note, noteAt.left + 5, noteAt.top + 5);
        pointer('pointermove', document, noteAt.left + 5, noteAt.top + 65);
        pointer('pointerup', document, noteAt.left + 5, noteAt.top + 65);
        const top = () => Math.round((q('.pk-rd-note')?.getBoundingClientRect().top ?? NaN) - noteAt.top);
        out.moved = await until(() => !q('[data-act="undo"]').disabled && top() === 60 && 60);
        await sleep(300);
        q('[data-act="undo"]').click();
        out.back = await until(() => top() === 0);
        q('[data-act="undo"]').click();
        out.gone = await until(() => !q('.pk-rd-note'));
        q('[data-act="redo"]').click();
        out.again = await until(() => q('.pk-rd-note')?.textContent);

        // The divider stays under the pointer.
        const divider = q('.pk-rd-resizer');
        const middle = () => { const r = divider.getBoundingClientRect(); return r.left + r.width / 2; };
        const from = middle();
        pointer('pointerdown', divider, from, 400);
        pointer('pointermove', document, from - 70, 400);
        await sleep(100);
        out.dragged = Math.round(middle() - from);
        pointer('pointerup', document, from - 70, 400);
        pointer('pointermove', document, from + 70, 400);
        await sleep(100);
        out.released = Math.round(middle() - from);

        // Leave, then follow the citation from the note.
        q('.pk-reader [data-act="close"]').click();
        await sleep(300);
        out.closed = !q('.pk-reader');
        const link = [...document.querySelectorAll('.pk-prose a[href^="polykit://open/source/"]')].find((a) => !a.querySelector('img'));
        // Animations are cut short in tests, so the blink is caught by its event.
        let flashed = '';
        document.addEventListener('animationend', (e) => { if (e.target.matches('.pk-rd-mark.is-flash')) flashed = e.target.dataset.highlight; }, true);
        link?.click();
        await until(() => flashed);
        out.flashed = Boolean(flashed) && link.getAttribute('href').endsWith('#' + flashed);
        out.name = q('.pk-rd-name-text')?.textContent;
        const id = /source\\/(src_[a-f0-9]+)/.exec(out.cited || '')?.[1];
        const record = await window.polykit.reader.source({ sourceId: id });
        out.record = { file: Boolean(record.source?.file), highlights: (record.source?.highlights || []).map((h) => [h.type, h.text]), citations: (record.citations || []).map((c) => c.title), url: record.source?.material.fileurl };
        out.linked = (await notes.materials({ target: { pageId: page.id } })).materials.map((m) => m.name);
        return out;
      })()`;

      const smoke = await runElectronSmoke({ dataDir: env.dataDir, configPath: env.configPath, electronUserData: env.electronUserData, script, timeoutMs: 60000 });
      assert.ok(smoke.report, smoke.stderr);
      const out = smoke.report.customResult;
      assert.ok(out, JSON.stringify([smoke.report.error, smoke.report.consoleErrors]));
      assert.equal(out.folder, true);
      assert.deepEqual(out.canOpen, [true, false]);
      assert.equal(out.sheet, false);
      assert.match(out.badCall, /documents\.open needs fileurl/);
      assert.equal(out.opened, true);
      assert.equal(out.total, '/ 2');
      assert.equal(out.besideNotes, true);
      assert.deepEqual(asked, [['/files/1', 'Bearer synthetic']], 'downloaded once, through the addon\'s own source');
      assert.match(out.cited || '', /My notes[\s\S]*Osmosis moves water across a membrane \[p\. 1\]\(polykit:\/\/open\/source\/src_[a-f0-9]{16}#h-\w+\)/);
      assert.ok(out.marks >= 1);
      assert.match(out.linkOnly || '', /\[p\. 1\]\([^)]+\) \[p\. 1\]\(polykit:/, 'the link alone, after the first citation');
      assert.equal(out.untouched, true, 'capturing an area does not write in the note');
      assert.deepEqual([out.moved, out.back, out.gone, out.again], [60, true, true, 'Ask about this']);
      assert.deepEqual([out.dragged, out.released], [-70, -70]);
      assert.match(out.pictured || '', /\[!\[Figure, p\. 1[^\]]*\]\(assets\/[a-f0-9]{40}\.png\)\]\(polykit:\/\/open\/source\//);
      assert.equal(out.closed, true);
      assert.equal(out.flashed, true);
      assert.equal(out.name, 'Week 1.pdf');
      assert.equal(out.record.file, true, 'the PDF is kept once it has a highlight');
      assert.deepEqual(out.record.highlights.map(([type]) => type).sort(), ['area', 'note', 'text']);
      assert.deepEqual(out.record.citations, ['Cells']);
      assert.doesNotMatch(out.record.url, /token/);
      assert.deepEqual(out.linked, ['Week 1.pdf']);
      assert.deepEqual([...(smoke.report.pageErrors || [])], []);
    } finally {
      env.cleanup();
      server.close();
    }
  });

  it('T3-RD-02: a scan is noticed, read on this computer, and its text can be selected and found', async () => {
    const env = createHermeticEnv();
    try {
      const picture = fs.readFileSync(path.join(__dirname, '..', 'node', 'fixtures', 'ocr-lines.png')).toString('base64');
      const { PDFDocument } = require('../../src/services/vendor/pdf-lib.min.js');
      const doc = await PDFDocument.create();
      const png = await doc.embedPng(picture);
      for (let i = 0; i < 2; i += 1) doc.addPage([550, 700]).drawImage(png, { x: 0, y: 500, width: 550, height: 95 });
      const { NotebookStore } = require('../../src/services/notebookStore');
      const store = new NotebookStore({ dataDir: env.dataDir });
      const file = store.keepSourceFile(Buffer.from(await doc.save()));
      const { id } = store.ensureSource({ kind: 'remote', provider: 'demo', name: 'Scan.pdf', fileurl: 'https://lms.example.edu/scan' }, { file });
      const page = store.createNode({ kind: 'page', title: 'Scans', markdown: `[scan](polykit://open/source/${id})` });

      const script = `(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const q = (s) => document.querySelector(s);
        const until = async (fn, ms = 20000) => { const end = Date.now() + ms; let v; while (!(v = await fn()) && Date.now() < end) await sleep(60); if (!v) console.error('waited in vain for ' + fn); return v; };
        const out = {};
        await until(() => q('.app-shell:not(.is-booting)'));
        q('[data-nav="study"]').click();
        await sleep(400);
        q('#study-tab-notes').click();
        await sleep(900);
        (await until(() => q('[role="treeitem"][data-id="${page.id}"]'))).click();
        (await until(() => q('.pk-prose a[href*="${id}"]'))).click();
        const start = await until(() => [...document.querySelectorAll('.pk-rd-notice button')].find((b) => b.textContent === 'Make text selectable'));
        start.click();
        (await until(() => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Start'))).click();
        out.progress = await until(() => /Reading text/.test(q('.pk-rd-notice').textContent));
        out.text = await until(() => q('.pk-rd-page[data-page="1"] .textLayer')?.textContent);
        out.notice = q('.pk-rd-notice').classList.contains('hidden');
        q('.pk-reader [data-act="find"]').click();
        const input = q('.pk-rd-find input');
        input.value = 'needs no energy';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        out.found = await until(() => q('.pk-rd-find-count').textContent);
        // Esc and a second Ctrl+F close the search, also when nothing has the keyboard.
        const mod = window.PolyKitPlatform.isMac() ? { metaKey: true } : { ctrlKey: true };
        const key = (name, extra = {}) => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: name, code: name === 'f' ? 'KeyF' : name, bubbles: true, cancelable: true, ...extra }));
        const find = () => (q('.pk-rd-find').classList.contains('hidden') ? 'shut' : 'open');
        out.keys = [];
        input.focus();
        for (const step of ['Escape', 'f', 'f', 'f', 'blur', 'Escape']) {
          if (step === 'blur') document.activeElement.blur();
          else key(step, step === 'f' ? mod : {});
          out.keys.push(find());
        }
        return out;
      })()`;
      const smoke = await runElectronSmoke({ dataDir: env.dataDir, configPath: env.configPath, electronUserData: env.electronUserData, script, timeoutMs: 60000 });
      const out = smoke.report?.customResult;
      assert.ok(out, JSON.stringify([smoke.report.error, smoke.report.consoleErrors]));
      assert.equal(out.progress, true);
      assert.match(out.text || '', /Osmosis moves water across a membrane\.\s*It needs no energy\./);
      assert.equal(out.notice, true);
      assert.equal(out.found, '1 of 2');
      assert.deepEqual(out.keys, ['shut', 'open', 'shut', 'open', 'open', 'shut']);
      assert.deepEqual([...(smoke.report.pageErrors || [])], []);
    } finally {
      env.cleanup();
    }
  });
});
