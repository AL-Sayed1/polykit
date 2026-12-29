// PolyKit renderer feature: Tasks → the parts of the task panel that open a small list to choose from: the course, a
// reminder, a link (a note, a web page, a file) and the decks of an exam. Each hands back the value; the panel saves it.
(function attachPolyKitTaskFields(pkRoot) {
  'use strict';

  const Plan = pkRoot.PolyKitTaskPlan || require('../../../shared/taskPlan');
  const Due = pkRoot.PolyKitDueDate || require('../../../shared/dueDate');
  const { esc } = pkRoot.PolyKitEscape || require('../../../shared/escape');
  const icon = (name, size = 15) => pkRoot.PolyKitIcons.svg(name, size);
  const MAX_ROWS = 40;

  /**
   * A line to type in with a list under it. rows(words) → [{ html, run, keepOpen? }]; the arrows and Enter choose. The
   * list is drawn again after a choice that keeps it open.
   */
  function openList({ anchor, label, placeholder, rows, foot = '', onFoot, onClose }) {
    return pkRoot.PolyKitPopover.open({
      anchor,
      label,
      onClose,
      className: 'pk-pick-pop',
      build(panel, { close, reposition }) {
        panel.innerHTML = `<input type="text" class="input" data-focus placeholder="${esc(placeholder)}" aria-label="${esc(label)}" autocomplete="off" spellcheck="false" /><div class="pk-pop-list" role="listbox" aria-label="${esc(label)}"></div>${foot}`;
        const input = panel.querySelector('input');
        const list = panel.querySelector('.pk-pop-list');
        let shown = [];
        let at = 0;
        const draw = () => {
          shown = rows(input.value.trim()).slice(0, MAX_ROWS);
          at = Math.min(at, Math.max(0, shown.length - 1));
          list.innerHTML = shown.map((r, i) => (r.run
            ? `<button type="button" role="option" tabindex="-1" data-row="${i}" aria-selected="${i === at}">${r.html}</button>`
            : `<p>${r.html}</p>`)).join('');
          reposition();
        };
        const choose = async (i) => {
          const row = shown[i];
          if (!row?.run) return;
          if (!row.keepOpen) close(true);
          await row.run();
          if (row.keepOpen) draw();
        };
        input.addEventListener('input', () => {
          at = 0;
          draw();
        });
        input.addEventListener('keydown', (e) => {
          const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
          if (step && shown.length) {
            e.preventDefault();
            at = (at + step + shown.length) % shown.length;
            for (const el of list.children) el.setAttribute('aria-selected', String(Number(el.dataset.row) === at));
            list.children[at]?.scrollIntoView({ block: 'nearest' });
          } else if (e.key === 'Enter' && !e.isComposing) {
            e.preventDefault();
            choose(at);
          }
        });
        list.addEventListener('mousedown', (e) => e.preventDefault()); // typing goes on where it was
        list.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-row]');
          if (btn) choose(Number(btn.dataset.row));
        });
        panel.querySelector('[data-foot]')?.addEventListener('click', () => {
          close(true);
          onFoot();
        });
        draw();
      },
    });
  }

  const has = (text, words) => words.toLowerCase().split(/\s+/).every((w) => text.toLowerCase().includes(w));

  function pickCourse({ anchor, value, courses, color, onPick }) {
    const dot = (code) => `<i class="pk-dot" style="background:${color(code)}"></i>`;
    openList({
      anchor,
      label: 'Course',
      placeholder: 'Course code or name',
      rows(words) {
        const hits = courses.filter((c) => !words || has(`${c.code} ${c.title}`, words));
        const out = hits.map((c) => ({ html: `${dot(c.code)}<b>${esc(c.code)}</b><span>${esc(c.title)}</span>${c.code === value ? icon('check', 14) : ''}`, run: () => onPick(c.code) }));
        const typed = words.toUpperCase().replace(/\s+/g, ' ').slice(0, 40);
        if (typed && !courses.some((c) => c.code === typed)) out.push({ html: `${icon('plus', 14)}<b>${esc(typed)}</b><span>Use this</span>`, run: () => onPick(typed) });
        if (value && !words) out.push({ html: `${icon('close', 14)}<span>No course</span>`, run: () => onPick('') });
        return out.length ? out : [{ html: 'Type a course code.' }];
      },
    });
  }

  const momentLabel = (at) => Due.label({ dueDate: at.slice(0, 10), dueTime: at.slice(11) });

  /** What a reminder says in the panel: the moment, and what it counts from. */
  function reminderText(reminder, task) {
    const at = Plan.reminderAt(reminder, task);
    if (!at) return { main: `${reminder.daysBefore ? `${reminder.daysBefore} ${reminder.daysBefore === 1 ? 'day' : 'days'} before` : 'The day it is due'}, ${reminder.time}`, sub: 'Needs a due date' };
    const past = new Date(`${at}:00`).getTime() < Date.now();
    const sub = past ? 'Passed' : reminder.at ? '' : reminder.daysBefore ? `${reminder.daysBefore} ${reminder.daysBefore === 1 ? 'day' : 'days'} before it is due` : 'The day it is due';
    return { main: momentLabel(at), sub };
  }

  function pickReminder({ anchor, task, onPick }) {
    const choices = Plan.reminderChoices(task);
    pkRoot.PolyKitMenu.open({
      anchor,
      label: 'Remind me',
      items: [
        ...choices.map((c) => ({ label: `${c.label} · ${c.at.slice(11)}`, run: () => onPick(c.reminder) })),
        ...(choices.length ? [{ divider: true }] : []),
        {
          label: 'Another day or time…',
          run: () => pkRoot.PolyKitTaskDatePick.open({
            anchor,
            label: 'Remind me on',
            value: Plan.dayOf(Date.now()),
            time: '18:00',
            withTime: true,
            needTime: true,
            onPick: ({ day, time }) => day && onPick({ at: `${day}T${time || '08:00'}` }),
          }),
        },
      ],
    });
  }

  /** What an address without a scheme most likely means, or null when the words are no address. */
  function webAddress(words) {
    const text = /^https?:\/\//i.test(words) ? words : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(words) ? `https://${words}` : '';
    if (!text) return null;
    try {
      return Plan.link({ kind: 'web', url: text });
    } catch {
      return null;
    }
  }

  /** pages: [{ id, title, path }]. onFile() opens the file dialog. */
  function pickLink({ anchor, pages, onPick, onFile }) {
    openList({
      anchor,
      label: 'Link something',
      placeholder: 'Find a note, or paste a web address',
      foot: `<button type="button" class="pk-pop-foot" data-foot>${icon('attach', 15)}<span>Choose a file…</span></button>`,
      onFoot: onFile,
      rows(words) {
        const web = words && webAddress(words);
        const hits = pages.filter((p) => !words || has(`${p.title} ${p.path}`, words));
        const out = hits.map((p) => ({ html: `${icon('page')}<b>${esc(p.title || 'Untitled')}</b><span>${esc(p.path || 'Unfiled')}</span>`, run: () => onPick({ kind: 'page', id: p.id, title: p.title }) }));
        if (web) out.unshift({ html: `${icon('link')}<b>${esc(web.title)}</b><span>Web page</span>`, run: () => onPick(web) });
        if (out.length) return out;
        return [{ html: words ? 'No note with that name.' : 'You have no notes yet. Paste a web address, or choose a file.' }];
      },
    });
  }

  function pickDecks({ anchor, decks, chosen, onToggle, onClose }) {
    openList({
      anchor,
      label: 'Decks for this exam',
      placeholder: 'Find a deck',
      onClose,
      rows(words) {
        const out = decks.filter((d) => !words || has(`${d.courseCode || ''} ${d.title}`, words)).map((d) => ({
          keepOpen: true,
          html: `<i class="pk-tick">${chosen().includes(d.id) ? icon('check', 14) : ''}</i><b>${esc(d.title)}</b><span>${esc(d.courseCode || '')}</span>`,
          run: () => onToggle(d.id),
        }));
        return out.length ? out : [{ html: decks.length ? 'No deck with that name.' : 'You have no decks yet. Make one in Study Hub first.' }];
      },
    });
  }

  const LINK_ICONS = { page: 'page', web: 'link', attachment: 'file', remote: 'file' };
  const linkName = (link) => link.title || link.name || (link.kind === 'page' ? 'Untitled' : 'Link');

  /** Opens what a task links to. */
  async function openLink(link, { taskId, appApi, features }) {
    const { polykit } = appApi;
    if (link.kind === 'web') return polykit.window.openExternal(link.url);
    if (link.kind === 'page') {
      const res = await polykit.notebook.readPage({ id: link.id }).catch(() => null);
      if (!res?.success) return appApi.toast('That note is no longer here.');
      return features.notebook.openDoc({ kind: 'page', id: link.id });
    }
    const key = Plan.linkKey(link);
    const Docs = pkRoot.PolyKitSourceDocs;
    if (Docs.isDocument(link.kind === 'attachment' ? link.ref : link.name) || /^application\/pdf/.test(link.mimetype || '')) {
      return features.reader.open({ task: taskId, key }, { name: link.name });
    }
    if (link.kind === 'remote') appApi.toast(`Opening ${link.name}…`);
    const res = await polykit.tasks.openFile({ id: taskId, key, mode: 'show' });
    if (!res?.success) return appApi.toast(res?.message || 'Could not open that file');
    if (!res.previewUrl) return undefined; // it opened in its own app
    const body = pkRoot.document.createElement('div');
    body.className = 'doc-preview-body';
    body.append(Object.assign(pkRoot.document.createElement('img'), { className: 'doc-preview-img', src: res.previewUrl, alt: link.name }));
    const action = await pkRoot.PolyKitSheet.open({ title: link.name, body, wide: true, buttons: [{ label: 'Open in default app', value: 'external' }, { label: 'Close', primary: true, value: null }] });
    if (action === 'external') await polykit.tasks.openFile({ id: taskId, key, mode: 'external' });
    return undefined;
  }

  pkRoot.PolyKitTaskFields = { openList, pickCourse, pickReminder, reminderText, pickLink, pickDecks, openLink, linkName, LINK_ICONS };
  if (typeof module !== 'undefined' && module.exports) module.exports = pkRoot.PolyKitTaskFields;
})(typeof window !== 'undefined' ? window : globalThis);
