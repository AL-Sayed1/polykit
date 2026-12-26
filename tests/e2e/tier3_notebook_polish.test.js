'use strict';

// PolyNotebooks in the real app: the grouped slash menu, making a page from [[, highlighting, moving blocks, the
// outline, favourites and the PDF of a page that uses them.
const assert = require('node:assert/strict');
const { describe } = require('node:test');
const { it } = require('./helpers/shard');
const { createHermeticEnv, runElectronSmoke } = require('./helpers/testEnv');

describe('Tier 3: PolyNotebooks writing and finding', () => {
  it('T3-NB-01: slash menu groups, [[ makes a page, Alt+arrows move a block, outline and favourites', async () => {
    const env = createHermeticEnv();
    try {
      const script = `(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const q = (s) => document.querySelector(s);
        const until = async (fn, ms = 8000) => { const end = Date.now() + ms; let v; while (!(v = await fn()) && Date.now() < end) await sleep(60); return v; };
        const out = {};
        const notes = window.polykit.notebook;
        const book = (await notes.createNode({ kind: 'notebook', title: 'Biology' })).node;
        const text = ['## Cells', '', 'First line', '', 'Second ==marked== line', '', '> [!tip] Exam habit', '> Draw it.', '', '## Membranes', '', 'See [[Lost page]]'].join('\\n');
        const page = (await notes.createNode({ parentId: book.id, kind: 'page', title: 'Cells', markdown: text })).node;
        const markdown = async () => (await notes.readPage({ id: page.id })).page.markdown;
        q('[data-nav="study"]').click();
        await sleep(400);
        q('#study-tab-notes').click();
        await until(() => q('[role="treeitem"][data-id="' + book.id + '"]'));
        q('[role="treeitem"][data-id="' + book.id + '"]').click();
        (await until(() => q('[role="treeitem"][data-id="' + page.id + '"]'))).click();
        const prose = await until(() => { const el = q('.pk-prose'); return el?.textContent.includes('Membranes') && el; });
        await sleep(300);
        out.marks = prose.querySelectorAll('mark').length;
        out.missing = prose.querySelector('.is-missing')?.textContent;
        out.callout = [...prose.querySelectorAll('.pk-callout-title')].map((el) => el.textContent).join(' ');
        out.outline = [...document.querySelectorAll('#nb-outline button')].map((b) => b.textContent.trim());

        const caretIn = (words, end = true) => {
          const walker = document.createTreeWalker(prose, NodeFilter.SHOW_TEXT);
          while (walker.nextNode()) {
            const at = walker.currentNode.textContent.indexOf(words);
            if (at < 0) continue;
            prose.focus();
            window.getSelection().collapse(walker.currentNode, end ? at + words.length : at);
            return true;
          }
          return false;
        };
        const press = (key, mods = {}) => prose.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true, ...mods }));
        out.caret = caretIn('First line');
        await sleep(100);
        press('ArrowDown', { altKey: true });
        out.moved = await until(async () => { const md = await markdown(); return md.indexOf('First line') > md.indexOf('Second') && md; });

        caretIn('First line');
        await sleep(60);
        press('Enter');
        document.execCommand('insertText', false, '/');
        await until(() => q('.pk-nb-suggest [role="option"], .pk-suggest [role="option"]'));
        const menu = q('[role="option"]')?.closest('[role="listbox"]');
        out.slash = { options: menu?.querySelectorAll('[role="option"]').length, icons: menu?.querySelectorAll('[role="option"] svg').length, text: menu?.innerText || '' };
        press('Escape');
        document.execCommand('delete');
        document.execCommand('insertText', false, '[[');
        document.execCommand('insertText', false, 'Osmosis');
        await until(() => /Osmosis/.test(q('[role="listbox"]')?.textContent || ''));
        [...document.querySelectorAll('[role="option"]')].find((o) => /Osmosis/.test(o.textContent))?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
        out.created = await until(async () => (await notes.getTree()).nodes.some((n) => n.title === 'Osmosis'));
        out.linked = await until(async () => /\\[\\[Osmosis\\]\\]/.test(await markdown()));

        q('#nb-star').click();
        await sleep(150);
        out.shelf = q('#nb-shelf')?.innerText || '';
        out.pressed = q('#nb-star').getAttribute('aria-pressed');
        return out;
      })()`;
      const smoke = await runElectronSmoke({ dataDir: env.dataDir, configPath: env.configPath, electronUserData: env.electronUserData, script, timeoutMs: 60000 });
      const out = smoke.report?.customResult;
      assert.ok(out, `${JSON.stringify(smoke.report)?.slice(0, 1500)}\n${smoke.stderr}`);
      const seen = JSON.stringify(out);
      assert.equal(out.marks, 1, seen);
      assert.match(out.missing || '', /Lost page/, seen);
      assert.match(out.callout || '', /Exam habit/, seen);
      assert.deepEqual(out.outline, ['Cells', 'Membranes'], seen);
      assert.ok(out.moved, seen);
      assert.equal(out.slash.icons, out.slash.options, 'every entry has an icon');
      for (const group of ['Basic', 'Lists', 'Study']) assert.match(out.slash.text, new RegExp(group, 'i'), seen);
      assert.equal(out.created, true, seen);
      assert.equal(out.linked, true, seen);
      assert.match(out.shelf, /Favourites[\s\S]*Cells/i, seen);
      assert.equal(out.pressed, 'true', seen);
      assert.deepEqual([...(smoke.report.pageErrors || [])], []);
    } finally {
      env.cleanup();
    }
  });

  it('T3-NB-02: a cropped picture is cropped again from the whole one, wider or back to all of it', async () => {
    const env = createHermeticEnv();
    try {
      const script = `(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const q = (s) => document.querySelector(s);
        const until = async (fn, ms = 8000) => { const end = Date.now() + ms; let v; while (!(v = await fn()) && Date.now() < end) await sleep(60); return v; };
        const notes = window.polykit.notebook;
        const canvas = Object.assign(document.createElement('canvas'), { width: 400, height: 200 });
        const draw = canvas.getContext('2d');
        draw.fillStyle = 'red'; draw.fillRect(0, 0, 200, 200);
        draw.fillStyle = 'blue'; draw.fillRect(200, 0, 200, 200);
        const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
        const whole = await notes.attachData({ name: 'two.png', mime: 'image/png', bytes: new Uint8Array(await blob.arrayBuffer()) });
        const page = (await notes.createNode({ kind: 'page', title: 'Picture', markdown: '![two|80%](' + whole.ref + ')' })).node;
        q('[data-nav="study"]').click();
        await sleep(400);
        q('#study-tab-notes').click();
        (await until(() => q('[role="treeitem"][data-id="' + page.id + '"]'))).click();
        const img = () => q('.pk-prose .pk-img img');
        const ready = () => until(() => img()?.naturalWidth && img().complete && !q('.pk-crop') && img());
        const picture = () => { const editor = q('.pk-prose').editor; let at; editor.state.doc.descendants((n, p) => { if (n.type.name === 'image') at = p; }); return { at, attrs: editor.state.doc.nodeAt(at).attrs, editor }; };
        // Opens the frame, moves its right edge by a share of the picture, and applies it.
        const crop = async (share) => {
          await ready();
          const { editor, at } = picture();
          editor.commands.setNodeSelection(at);
          const before = picture().attrs.src;
          q('.pk-img-crop').click();
          const frame = await until(() => q('.pk-crop-frame'));
          const box = img().getBoundingClientRect();
          const start = { shown: img().naturalWidth, frame: Math.round(parseFloat(frame.style.width)), box: q('.pk-prose .pk-img').style.width };
          const handle = q('.pk-crop [data-handle="e"]');
          const x = box.left + box.width * parseFloat(frame.style.width) / 100;
          const send = (type, to, clientX) => to.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, clientX, clientY: box.top + 20 }));
          send('pointerdown', handle, x);
          send('pointermove', document, x + box.width * share);
          send('pointerup', document, x + box.width * share);
          q('[data-crop="done"]').click();
          await until(() => picture().attrs.src !== before);
          await ready();
          await sleep(200);
          return { ...start, after: img().naturalWidth, width: picture().attrs.width, whole: picture().attrs.src === whole.ref };
        };
        const out = { first: await crop(-0.5), second: await crop(0.25), third: await crop(0.6) };
        await crop(-0.5);
        await ready();
        const kept = picture();
        kept.editor.commands.setNodeSelection(kept.at);
        const part = img().src;
        q('.pk-img-crop').click();
        await until(() => q('.pk-crop-frame'));
        out.opened = img().src !== part;
        q('[data-crop="cancel"]').click();
        out.cancelled = [img().src === part, q('.pk-prose .pk-img').style.width, picture().attrs.src === kept.attrs.src];
        return out;
      })()`;
      const smoke = await runElectronSmoke({ dataDir: env.dataDir, configPath: env.configPath, electronUserData: env.electronUserData, script, timeoutMs: 60000 });
      const out = smoke.report?.customResult;
      assert.ok(out, `${JSON.stringify(smoke.report)?.slice(0, 1500)}\n${smoke.stderr}`);
      assert.deepEqual(out.first, { shown: 400, frame: 100, box: '80%', after: 200, width: 40, whole: false });
      assert.deepEqual(out.second, { shown: 400, frame: 50, box: '80%', after: 300, width: 60, whole: false }, 'the whole picture is back, with the frame where it was');
      assert.deepEqual(out.third, { shown: 400, frame: 75, box: '80%', after: 400, width: 80, whole: true }, 'all of it is the original file again');
      assert.equal(out.opened, true);
      assert.deepEqual(out.cancelled, [true, '40%', true]);
      assert.deepEqual([...(smoke.report.pageErrors || [])], []);
    } finally {
      env.cleanup();
    }
  });

  it('T3-NB-03: find and replace, and an earlier version compared, restored and undone', async () => {
    const env = createHermeticEnv();
    try {
      const script = `(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const q = (s) => document.querySelector(s);
        const until = async (fn, ms = 8000) => { const end = Date.now() + ms; let v; while (!(v = await fn()) && Date.now() < end) await sleep(60); return v; };
        const notes = window.polykit.notebook;
        const out = {};
        const first = ['One server helps.', 'Two servers help more. '.repeat(20).trim(), 'server :: a machine'].join('\\n\\n');
        const page = (await notes.createNode({ kind: 'page', title: 'Scaling', markdown: first })).node;
        const saved = async () => (await notes.readPage({ id: page.id })).page.markdown.trim();
        await notes.writePage({ id: page.id, expectedRevision: (await notes.readPage({ id: page.id })).page.revision, markdown: 'One Server helps.\\n\\nserver :: a machine' });
        const start = await saved();
        q('[data-nav="study"]').click();
        await sleep(400);
        q('#study-tab-notes').click();
        (await until(() => q('[role="treeitem"][data-id="' + page.id + '"]'))).click();
        const prose = await until(() => { const el = q('.pk-prose'); return el?.textContent.includes('Server') && el; });
        await sleep(300);

        const mod = window.PolyKitPlatform.isMac() ? { metaKey: true } : { ctrlKey: true };
        const press = (key, code, extra = {}) => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true, ...extra }));
        const put = (name, value) => { const el = q('[data-find="' + name + '"]'); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };
        const count = () => q('[data-find="count"]').textContent;
        prose.focus();
        press('f', 'KeyF', { ...mod, altKey: true });
        out.replacing = !q('[data-find="replacing"]').classList.contains('hidden');
        put('query', 'server');
        out.count = [count(), prose.querySelectorAll('.pk-find-hit').length];
        q('[data-find="case"]').click();
        out.cased = count();
        q('[data-find="case"]').click();
        put('with', 'node');
        q('[data-find="all"]').click();
        out.replaced = prose.textContent;
        await sleep(250);
        out.said = count();
        prose.editor.commands.undo();
        out.undone = prose.textContent.includes('One Server helps.') && prose.textContent.includes('server ::');
        q('[data-find="query"]').focus();
        press('Escape', 'Escape');
        out.shut = q('#nb-find').classList.contains('hidden') && prose.contains(document.activeElement);

        q('#nb-history').click();
        await until(() => q('.pk-hist-page .pk-hist-back'));
        out.why = q('.pk-hist-why')?.textContent;
        out.title = q('.pk-hist-title').textContent;
        out.back = q('.pk-hist-page').textContent.includes('Two servers help more.');
        q('.pk-hist .toggle-switch').click();
        out.plain = document.querySelectorAll('.pk-hist-page .pk-hist-back, .pk-hist-page .pk-hist-gone').length;
        [...document.querySelectorAll('.pk-hist-sheet .pk-sheet-actions button')].at(-1).click();
        out.restored = await until(async () => (await saved()).includes('Two servers help more.'));
        await sleep(300);
        out.versions = (await notes.history({ target: { pageId: page.id } })).versions.map((v) => v.reason);
        q('.toast-action-btn').click();
        out.back2 = await until(async () => (await saved()) === start);
        return out;
      })()`;
      const smoke = await runElectronSmoke({ dataDir: env.dataDir, configPath: env.configPath, electronUserData: env.electronUserData, script, timeoutMs: 60000 });
      const out = smoke.report?.customResult;
      assert.ok(out, `${JSON.stringify(smoke.report)?.slice(0, 1500)}\n${smoke.stderr}`);
      const seen = JSON.stringify(out);
      assert.equal(out.replacing, true, seen);
      assert.deepEqual(out.count, ['1 of 2', 2], seen);
      assert.equal(out.cased, '1 of 1', seen);
      assert.match(out.replaced, /One node helps\.[\s\S]*node ::/, seen);
      assert.equal(out.said, '2 replaced', seen);
      assert.equal(out.undone, true, seen);
      assert.equal(out.shut, true, seen);
      assert.equal(out.why, 'Before a big deletion', seen);
      assert.match(out.title, /Today, .* differences? from now/, seen);
      assert.equal(out.back, true, seen);
      assert.equal(out.plain, 0, seen);
      assert.equal(out.restored, true, seen);
      assert.ok(out.versions.includes('restore'), seen);
      assert.equal(out.back2, true, seen);
      assert.deepEqual([...(smoke.report.pageErrors || [])], []);
    } finally {
      env.cleanup();
    }
  });

  it('T3-NB-04: three attached files share one button and list, and a page made and changed at once is listed', async () => {
    const env = createHermeticEnv();
    try {
      const script = `(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const q = (s) => document.querySelector(s);
        const all = (s) => document.querySelectorAll(s).length;
        const until = async (fn, ms = 8000) => { const end = Date.now() + ms; let v; while (!(v = await fn()) && Date.now() < end) await sleep(60); return v; };
        const notes = window.polykit.notebook;
        const out = {};
        q('[data-nav="study"]').click();
        await sleep(400);
        q('#study-tab-notes').click();
        await until(() => q('[role="treeitem"][data-id="journal"]'));
        await sleep(600);
        const page = (await notes.createNode({ kind: 'page', title: 'Unit 7', markdown: 'Costs' })).node;
        const files = ['One.pdf', 'Two.pdf', 'Three.pdf'].map((name, i) => ({ name, bytes: new TextEncoder().encode('%PDF-1.7 ' + i) }));
        out.attached = (await notes.attachFiles({ target: { pageId: page.id }, files })).success;
        const row = await until(() => q('[role="treeitem"][data-id="' + page.id + '"]'));
        out.listed = Boolean(row);
        row.click();
        const button = () => q('#nb-materials [data-files="toggle"]');
        out.button = (await until(button))?.textContent;
        out.chips = all('#nb-materials .pk-nb-material');
        button().click();
        out.rows = [...document.querySelectorAll('.pk-nb-files .pk-nb-material-name')].map((n) => n.textContent);
        document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        out.closed = [all('.pk-nb-files'), document.activeElement === button()];
        button().click();
        q('.pk-nb-files [data-act="remove"]').click();
        out.left = await until(() => !button() && [...document.querySelectorAll('#nb-materials .pk-nb-material-name')].map((n) => n.textContent));
        return out;
      })()`;
      const smoke = await runElectronSmoke({ dataDir: env.dataDir, configPath: env.configPath, electronUserData: env.electronUserData, script, timeoutMs: 60000 });
      const out = smoke.report?.customResult;
      assert.ok(out, `${JSON.stringify(smoke.report)?.slice(0, 1500)}\n${smoke.stderr}`);
      assert.deepEqual(out, {
        attached: true, listed: true, button: '3 files', chips: 0, rows: ['One.pdf', 'Two.pdf', 'Three.pdf'], closed: [0, true], left: ['Two.pdf', 'Three.pdf'],
      });
      assert.deepEqual([...(smoke.report.pageErrors || [])], []);
    } finally {
      env.cleanup();
    }
  });

  it('T3-NB-06: folding a notebook leaves the page alone, Focus works for reading, and Save keeps a version', async () => {
    const env = createHermeticEnv();
    try {
      const script = `(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const q = (s) => document.querySelector(s);
        const until = async (fn, ms = 8000) => { const end = Date.now() + ms; let v; while (!(v = await fn()) && Date.now() < end) await sleep(60); return v; };
        const out = {};
        const notes = window.polykit.notebook;
        const make = async (title) => {
          const book = (await notes.createNode({ kind: 'notebook', title })).node;
          return { book, page: (await notes.createNode({ parentId: book.id, kind: 'page', title: title + ' page', markdown: 'About ' + title })).node };
        };
        const a = await make('Biology');
        const b = await make('Physics');
        const row = (node) => q('[role="treeitem"][data-id="' + node.id + '"]');
        const twist = (node) => row(node).querySelector('[data-twist]');
        q('[data-nav="study"]').click();
        await sleep(400);
        q('#study-tab-notes').click();
        (await until(() => row(a.book) && twist(a.book))).click();
        out.firstClickOpens = Boolean(await until(() => row(a.page)));
        row(a.page).click();
        const prose = await until(() => { const el = q('.pk-prose'); return el?.textContent.includes('About Biology') && el; });
        await sleep(900);

        const changes = [];
        const watch = new MutationObserver((list) => changes.push(...list));
        watch.observe(q('#nb-main'), { childList: true, subtree: true, attributes: true, characterData: true });
        twist(b.book).click();
        out.otherOpens = Boolean(await until(() => row(b.page), 2000));
        twist(b.book).click();
        out.otherCloses = Boolean(await until(() => !row(b.page), 2000));
        twist(a.book).click();
        out.ownCloses = Boolean(await until(() => !row(a.page), 2000));
        await sleep(300);
        watch.disconnect();
        out.pageChanges = changes.length;
        out.samePage = q('.pk-prose') === prose;

        const hidden = () => document.body.classList.contains('pk-writing-focus');
        const states = [];
        q('#nb-focus').click(); states.push(hidden());
        document.dispatchEvent(new MouseEvent('mousemove', { clientX: 2, clientY: 300, bubbles: true })); states.push(hidden());
        prose.click(); states.push(hidden());
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); states.push(hidden());
        out.focus = states;

        const versions = async () => (await notes.history({ target: { pageId: a.page.id } })).versions.map((v) => v.reason);
        q('#nb-save-now').click();
        out.saved = await until(async () => { const v = await versions(); return v.length && v; });
        q('#nb-save-now').click();
        await sleep(500);
        out.savedTwice = await versions();
        return out;
      })()`;
      const smoke = await runElectronSmoke({ dataDir: env.dataDir, configPath: env.configPath, electronUserData: env.electronUserData, script, timeoutMs: 60000 });
      const out = smoke.report?.customResult;
      assert.ok(out, `${JSON.stringify(smoke.report)?.slice(0, 1500)}\n${smoke.stderr}`);
      assert.deepEqual([...(smoke.report.pageErrors || [])], []);
      assert.deepEqual([out.firstClickOpens, out.otherOpens, out.otherCloses, out.ownCloses], [true, true, true, true]);
      assert.equal(out.pageChanges, 0, 'nothing on the page is redrawn');
      assert.equal(out.samePage, true);
      assert.deepEqual(out.focus, [true, false, true, false], 'on without typing, left edge, back on the page, Escape');
      assert.deepEqual([out.saved, out.savedTwice], [['saved'], ['saved']]);
    } finally {
      env.cleanup();
    }
  });

  it('T3-NB-05: one kind of flashcard: >> becomes :: as it is typed, Backspace brings it back, and old lines look the same', async () => {
    const env = createHermeticEnv();
    try {
      const script = `(async () => {
        const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
        const q = (s) => document.querySelector(s);
        const until = async (fn, ms = 8000) => { const end = Date.now() + ms; let v; while (!(v = await fn()) && Date.now() < end) await sleep(60); return v; };
        const notes = window.polykit.notebook;
        const out = {};
        q('[data-nav="study"]').click();
        await sleep(400);
        q('#study-tab-notes').click();
        await until(() => q('[role="treeitem"][data-id="journal"]'));
        await sleep(600);
        const page = (await notes.createNode({ kind: 'page', title: 'Cards', markdown: ['Old >> card', '', 'New :: card', '', 'Here'].join('\\n') })).node;
        (await until(() => q('[role="treeitem"][data-id="' + page.id + '"]'))).click();
        const prose = await until(() => { const el = q('.pk-prose'); return el?.textContent.includes('Here') && el; });
        await sleep(300);
        out.arrows = [...prose.querySelectorAll('.pk-sep')].map((el) => [el.className, getComputedStyle(el, '::before').content]);
        const last = () => prose.lastElementChild;
        const type = async (text) => { for (const c of text) { document.execCommand('insertText', false, c); await sleep(15); } };
        prose.focus();
        window.getSelection().collapse(last().firstChild, 4);
        await type(' it is >> ');
        out.typed = last().textContent;
        prose.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', code: 'Backspace', bubbles: true, cancelable: true }));
        out.undone = last().textContent;
        await type('B');
        out.kept = last().textContent;
        out.menu = [...document.querySelectorAll('#study-ribbon [data-tool], #study-ribbon button')].some((b) => /Reveal/.test(b.textContent));
        return out;
      })()`;
      const smoke = await runElectronSmoke({ dataDir: env.dataDir, configPath: env.configPath, electronUserData: env.electronUserData, script, timeoutMs: 60000 });
      const out = smoke.report?.customResult;
      assert.ok(out, `${JSON.stringify(smoke.report)?.slice(0, 1500)}\n${smoke.stderr}`);
      assert.deepEqual(out, {
        arrows: [['pk-sep', '"→"'], ['pk-sep', '"→"']], typed: 'Here it is :: ', undone: 'Here it is >> ', kept: 'Here it is >> B', menu: false,
      });
      assert.deepEqual([...(smoke.report.pageErrors || [])], []);
    } finally {
      env.cleanup();
    }
  });
});
