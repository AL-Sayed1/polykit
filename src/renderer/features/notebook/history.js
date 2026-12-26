// PolyKit renderer feature: the page history. A window lists the earlier versions of the open note, shows the chosen
// one, marks what differs from the note as it is now, and puts it back as an ordinary edit that undo can take away.
(function attachPolyKitFeatureNotebookHistory(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const PREF = 'polykit_notes_history_plain';
  const REASONS = { saved: 'Saved by you', ai: 'Before an AI edit', addon: 'Before an addon edit', cut: 'Before a big deletion', restore: 'Before a restore' };
  const ANCHOR_RE = /[ \t]\^b-[0-9a-z]{6,12}[ \t]*$/;
  const PICTURES = { image: 'Picture', horizontalRule: 'Divider', pkQuestion: 'Question card' };

  const time = (at) => new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

  /** "Today", "Yesterday", or the date, with its year when it is not this one. */
  function dayOf(at, now = Date.now()) {
    const date = new Date(at);
    const today = new Date(now);
    const back = Math.round((new Date(today).setHours(12, 0, 0, 0) - new Date(date).setHours(12, 0, 0, 0)) / 86400000);
    if (back === 0) return 'Today';
    if (back === 1) return 'Yesterday';
    return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long', ...(date.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }) });
  }

  /** "+34 words", or nothing for the first version. */
  function changeText(change) {
    if (change === null) return '';
    if (!change) return 'Small edits';
    return `${change > 0 ? '+' : '−'}${Math.abs(change).toLocaleString()} ${Math.abs(change) === 1 ? 'word' : 'words'}`;
  }

  /**
   * Everything a reader sees in a document, in order: [{ from, to, text, key }]. `key` also tells apart what has no
   * words, such as two pictures.
   */
  function pieces(doc) {
    const out = [];
    doc.descendants((node, pos) => {
      if (node.isTextblock) {
        let text = '';
        let extra = '';
        node.forEach((child) => {
          text += child.isText ? child.text : child.type.name === 'hardBreak' ? '\n' : '￼'.repeat(child.nodeSize);
          if (!child.isText) extra += JSON.stringify([child.type.name, child.attrs]);
        });
        const bare = text.replace(ANCHOR_RE, '');
        if (bare.trim()) out.push({ from: pos + 1, to: pos + 1 + bare.length, text: bare, key: `${bare}${extra}`, label: bare.includes('￼') && !bare.replace(/￼/g, '').trim() ? PICTURES[node.firstChild?.type.name] || 'Embedded item' : '' });
        return false;
      }
      if (!node.isAtom) return true;
      out.push({ from: pos, to: pos + node.nodeSize, text: '', key: JSON.stringify([node.type.name, node.attrs]), label: PICTURES[node.type.name] || 'Embedded item', atom: true });
      return false;
    });
    return out;
  }

  const factory = pkRegistry.define('notebookHistory', function createNotebookHistoryFeature(appCtx) {
    const { polykit, $, esc, toast, prefs } = appCtx;
    const page = () => appCtx.features.notebookPage;

    const gone = (text, block) => () => {
      const el = document.createElement(block ? 'div' : 'span');
      el.className = `pk-hist-gone${block ? ' is-block' : ''}`;
      el.dir = 'auto';
      el.textContent = text;
      return el;
    };

    /** The marks on an earlier version: green for what only it has, struck out in red for what only the note has now. */
    function marksOf(doc, now) {
      const { Decoration, DecorationSet } = pkRoot.PolyKitEditorKit;
      const then = pieces(doc);
      const { entries, changes } = pkRoot.PolyKitTextDiff.lines(then.map((p) => p.key), now.map((p) => p.key));
      const out = [];
      const own = (piece) => out.push(piece.atom
        ? Decoration.node(piece.from, piece.to, { class: 'pk-hist-back' })
        : Decoration.inline(piece.from, piece.to, { class: 'pk-hist-back' }));
      const words = (piece) => piece.label || piece.text;
      let run = [];
      const flush = (at) => {
        if (run.length) out.push(Decoration.widget(then[at] ? then[at].from - (then[at].atom ? 0 : 1) : doc.content.size, gone(run.join('\n'), true), { side: -1 }));
        run = [];
      };
      for (const entry of entries) {
        if (entry.a === undefined) {
          run.push(words(now[entry.b]));
          const next = entries[entries.indexOf(entry) + 1];
          if (!next || next.a !== undefined || next.at !== entry.at) flush(entry.at);
          continue;
        }
        const piece = then[entry.a];
        const other = entry.b === undefined ? null : now[entry.b];
        // Reworded in place, unless the difference is in something without words.
        const parts = other && !piece.atom && !other.atom && piece.text !== other.text ? pkRoot.PolyKitTextDiff.words(piece.text, other.text) : null;
        if (!parts) {
          own(piece);
          continue;
        }
        let at = piece.from;
        for (const { side, text } of parts) {
          if (side === 'b') out.push(Decoration.widget(at, gone(text, false), { side: -1 }));
          else {
            if (side === 'a') out.push(Decoration.inline(at, at + text.length, { class: 'pk-hist-back' }));
            at += text.length;
          }
        }
      }
      return { set: DecorationSet.create(doc, out), changes };
    }

    function rowsOf(versions) {
      let day = null;
      return versions.map((v, i) => {
        const label = dayOf(v.saved);
        const head = label === day ? '' : `<li class="pk-hist-day" role="presentation">${esc(label)}</li>`;
        day = label;
        return `${head}<li role="option" id="pk-hist-${i}" data-version="${i}" aria-selected="false">
          <span class="pk-hist-time">${esc(time(v.saved))}</span><span class="pk-hist-change">${esc(changeText(v.change))}</span>
          ${v.reason ? `<span class="pk-hist-why">${esc(REASONS[v.reason] || '')}</span>` : ''}</li>`;
      }).join('');
    }

    async function restore(target, version, markdown) {
      if (!(await page().save({ final: true }))) {
        toast('Save this note first, then restore the version.');
        return;
      }
      const kept = await polykit.notebook.keepVersion({ target });
      if (!kept.success) {
        toast(kept.message);
        return;
      }
      if (!(await page().rewrite(markdown))) return;
      toast(`Restored ${dayOf(version.saved).toLowerCase()}, ${time(version.saved)}`, { actionLabel: 'Undo', onAction: () => page().undo() });
    }

    const targetOf = (doc) => (doc.kind === 'journal' ? { date: doc.id } : { pageId: doc.id });

    /** The Save button: the note is written already, so this adds what it says now to its history. */
    async function keep() {
      const doc = page().current();
      if (!doc) return;
      const res = await polykit.notebook.keepVersion({ target: targetOf(doc), saved: true });
      if (!res.success) toast(res.message);
      else if (!page().markdown().trim()) toast('Saved');
      else toast(res.kept ? 'Saved to the page history' : 'Already in the page history', { actionLabel: 'View', onAction: open });
    }

    /** Opens the history of the note on screen. */
    async function open() {
      const doc = page().current();
      if (!doc) return;
      await page().save({ final: true });
      const target = targetOf(doc);
      const res = await polykit.notebook.history({ target }).catch((err) => ({ success: false, message: err.message }));
      if (!res.success) {
        toast(res.message);
        return;
      }
      if (page().current() !== doc) return;
      const { versions } = res;
      if (!versions.length) {
        await pkRoot.PolyKitSheet.open({
          title: 'Page history',
          text: 'No earlier versions yet. PolyKit keeps one every 10 minutes or so while you write, right before an AI edit or a big deletion, and whenever you press Save.',
          buttons: [{ label: 'Close', primary: true, value: null }],
        });
        return;
      }

      const body = document.createElement('div');
      body.className = 'pk-hist';
      body.innerHTML = `
        <div class="pk-hist-view">
          <div class="pk-hist-head"><span class="pk-hist-title" role="status"></span>
            <label class="pk-hist-switch"><input type="checkbox" class="toggle-switch" /> Show changes</label></div>
          <div class="pk-hist-page pk-nb-editor" tabindex="0" aria-label="The version as it was"></div>
        </div>
        <div class="pk-hist-side">
          <ul class="pk-hist-list" role="listbox" tabindex="0" aria-label="Earlier versions">${rowsOf(versions)}</ul>
          <p class="pk-hist-foot">Kept for 90 days. <button type="button" class="pk-hist-clear">Clear history</button></p>
        </div>`;
      const find = (selector) => body.querySelector(selector);
      const list = find('.pk-hist-list');
      const toggle = find('.toggle-switch');
      toggle.checked = prefs?.get(PREF) !== '1';

      let view = null;
      let marks = null;
      let shown = -1;
      let ticket = 0;
      let markdown = null;
      const now = pieces(page().editor().editor.state.doc);
      const Kit = pkRoot.PolyKitEditorKit;
      const drawing = () => Kit.Extension.create({
        name: 'pkHistoryMarks',
        addProseMirrorPlugins: () => [new Kit.Plugin({ props: { decorations: () => (toggle.checked ? marks?.set : null) } }),
          new Kit.Plugin({ props: { decorations: (state) => appCtx.features.notebookRecall.draw(state) } }),
          new Kit.Plugin({ props: { decorations: (state) => appCtx.features.notebookEmbed.draw(state) } })],
      });

      function draw() {
        const count = marks.changes;
        find('.pk-hist-title').textContent = `${dayOf(versions[shown].saved)}, ${time(versions[shown].saved)}${count ? ` · ${count} ${count === 1 ? 'difference' : 'differences'} from now` : ' · Same as now'}`;
        view.editor.view.dispatch(view.editor.state.tr.setMeta('addToHistory', false));
      }

      async function choose(index) {
        if (!versions[index] || index === shown) return;
        shown = index;
        list.querySelectorAll('[data-version]').forEach((row) => row.setAttribute('aria-selected', String(Number(row.dataset.version) === index)));
        list.setAttribute('aria-activedescendant', `pk-hist-${index}`);
        find(`#pk-hist-${index}`).scrollIntoView({ block: 'nearest' });
        const mine = ++ticket;
        markdown = null;
        const got = await polykit.notebook.readVersion({ target, version: versions[index].version }).catch((err) => ({ success: false, message: err.message }));
        if (mine !== ticket) return;
        if (!got.success) {
          find('.pk-hist-title').textContent = got.message;
          return;
        }
        if (!view) {
          const made = await appCtx.features.notebookPreview.mount(find('.pk-hist-page'), got.markdown, { extensions: [drawing()], label: 'Earlier version' });
          view = made;
          if (!body.isConnected) {
            view.destroy();
            return;
          }
          if (mine !== ticket) return;
        } else view.load(got.markdown);
        markdown = got.markdown;
        marks = marksOf(view.editor.state.doc, now);
        draw();
        const first = toggle.checked && body.querySelector('.pk-hist-back, .pk-hist-gone');
        find('.pk-hist-page').scrollTop = 0;
        if (first) first.scrollIntoView({ block: 'nearest' });
      }

      list.addEventListener('click', (e) => choose(Number(e.target.closest('[data-version]')?.dataset.version)));
      list.addEventListener('keydown', (e) => {
        const next = { ArrowDown: shown + 1, ArrowUp: shown - 1, Home: 0, End: versions.length - 1 }[e.key];
        if (next === undefined) return;
        e.preventDefault();
        choose(next);
      });
      toggle.addEventListener('change', () => {
        prefs?.set(PREF, toggle.checked ? '0' : '1');
        if (marks) draw();
      });
      find('.pk-hist-clear').addEventListener('click', async () => {
        const sure = await pkRoot.PolyKitSheet.confirm({
          title: 'Clear this page’s history?',
          text: `${versions.length === 1 ? 'Its earlier version is' : `Its ${versions.length} earlier versions are`} deleted for good. The page itself stays as it is.`,
          confirmLabel: 'Clear history',
          danger: true,
        });
        if (!sure) return;
        const done = await polykit.notebook.clearHistory({ target });
        toast(done.success ? 'History cleared' : done.message);
      });

      const closed = pkRoot.PolyKitSheet.open({
        title: doc.kind === 'journal' ? 'Journal history' : 'Page history',
        body,
        buttons: [
          { label: 'Close', value: null },
          { label: 'Restore this version', primary: true, value: () => (markdown === null ? undefined : { version: versions[shown], markdown }) },
        ],
      });
      body.closest('.pk-sheet').classList.add('pk-hist-sheet');
      list.focus();
      choose(0);
      const picked = await closed;
      ticket += 1;
      view?.destroy();
      if (picked && page().current() === doc) await restore(target, picked.version, picked.markdown);
    }

    /** Opens a page's history from the sidebar. */
    async function openFor(id) {
      if (page().current()?.id !== id && !(await appCtx.features.notebook.openDoc({ kind: 'page', id }))) return;
      await open();
    }

    $('nb-history')?.addEventListener('click', open);

    return { open, openFor, keep };
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = { name: 'notebookHistory', factory, pieces, dayOf, changeText };
})(typeof window !== 'undefined' ? window : globalThis);
