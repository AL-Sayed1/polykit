// PolyKit renderer feature: Tasks → the task panel at the right of the window: one place to see a task in full, change it
// (every change is saved by itself) or make a new one, on whichever page the person is. Parts a task does not use stay
// away behind a row of quiet "+" links.
(function attachPolyKitTaskPanel(pkRoot) {
  'use strict';

  const Plan = pkRoot.PolyKitTaskPlan || require('../../../shared/taskPlan');
  const Due = pkRoot.PolyKitDueDate || require('../../../shared/dueDate');
  const Words = pkRoot.PolyKitTaskWords || require('../../taskWords');
  const { esc } = pkRoot.PolyKitEscape || require('../../../shared/escape');
  const icon = (name, size = 15) => pkRoot.PolyKitIcons.svg(name, size);
  const TYPING_MS = 600;
  const PRIORITIES = [['low', 'Low'], ['normal', 'Normal'], ['high', 'High']];
  const BLANK = { title: '', notes: '', dueDate: '', dueTime: '', courseCode: '', priority: 'normal', isExam: false, linkedDeckIds: [], repeat: null, steps: [], planDate: '', reminders: [], links: [] };
  /** "today", "yesterday" or the date, inside a sentence. */
  const inWords = (day) => Due.label({ dueDate: day }).replace(/^(Today|Tomorrow|Yesterday)/, (w) => w.toLowerCase());
  // What a new task sends, and what the panel can change in one that exists.
  const FIELDS = Object.keys(BLANK);

  /** create({ appApi, features, model, rows, remove(ids) }) */
  function create({ appApi, features, model, rowApi, remove }) {
    const doc = pkRoot.document;
    const { state, polykit } = appApi;
    const Fields = pkRoot.PolyKitTaskFields;
    const toast = (msg, opts) => appApi.toast(msg, opts);

    let root = null;
    let task = null; // what the panel shows; for a task that exists, with what is typed but not saved yet
    let isNew = false;
    let rev = 0;
    let set = new Set(); // new task: the fields the person set themselves, which typing in the title leaves alone
    let parts = {};
    let pending = {}; // typed, not saved yet
    let timer = null;
    let chain = Promise.resolve();
    let busy = 0;
    let backTo = null;
    let filled = null; // a new task as it was before its title filled in the rest
    let kept = null; // a new task closed half way: it is there again next time

    const q = (sel) => root.querySelector(sel);

    /* ------------------------------------------------------------ saving */

    /** Keeps a change: at once, or a moment after the last key for typed text. */
    function put(patch, { typed = false } = {}) {
      Object.assign(task, patch);
      if (isNew) {
        for (const key of Object.keys(patch)) set.add(key);
        return Promise.resolve();
      }
      Object.assign(pending, patch);
      clearTimeout(timer);
      if (!typed) return flush();
      timer = setTimeout(flush, TYPING_MS);
      return Promise.resolve();
    }

    function flush() {
      clearTimeout(timer);
      if (isNew || !Object.keys(pending).length) return chain;
      const patch = pending;
      pending = {};
      if (patch.title !== undefined && !patch.title.trim()) delete patch.title; // a task keeps its last name
      if (!Object.keys(patch).length) return chain;
      const mine = task;
      busy += 1;
      chain = chain.then(async () => {
        const res = await model.change(mine.id, patch, mine.virtual ? {} : { expectedRevision: mine.rev || 0 });
        busy -= 1;
        if (res?.success) {
          Object.assign(mine, { id: res.todo.id, rev: res.todo.rev || 0, virtual: false });
          if (mine === task) {
            rev = mine.rev;
            root.dataset.taskOpen = mine.id;
          }
          if (patch.steps) mine.steps = res.todo.steps || [];
          return;
        }
        if (mine !== task) return;
        pending = { ...patch, ...pending };
        if (res?.code === 'REVISION_CONFLICT') {
          await appApi.loadTasksState();
          refresh();
        }
      });
      return chain;
    }

    /** After the tasks changed anywhere: shows the newer version, or asks when something typed here is not saved. */
    function refresh() {
      if (!task || isNew || busy) return;
      const now = model.find(task.id);
      if (now && (now.rev || 0) === rev && Boolean(now.virtual) === Boolean(task.virtual)) {
        if (now.virtual) task = { ...task, ...now };
        return;
      }
      if (now && (now.rev || 0) === rev + 1 && now.reminded !== task.reminded) {
        // Its reminder was just given: nothing the person sees changed, so what they are typing goes on.
        Object.assign(task, { rev: now.rev, reminded: now.reminded });
        rev = now.rev;
        if (Object.keys(pending).length) flush();
        return;
      }
      const typed = Object.keys(pending).length > 0;
      if (now && !typed) {
        task = structuredClone(now);
        rev = now.rev || 0;
        draw();
        return;
      }
      if (!now && !typed) {
        hide();
        return;
      }
      clearTimeout(timer);
      pkRoot.PolyKitConflictBar?.show(q('.pk-tp-body'), {
        message: now ? 'This task changed elsewhere while you were editing.' : 'This task was deleted elsewhere.',
        loadLabel: now ? 'Load theirs' : 'Close',
        keepLabel: now ? 'Keep mine' : null,
        onLoad: () => {
          pending = {};
          if (!now) return hide();
          task = structuredClone(model.find(task.id));
          rev = task.rev || 0;
          return draw();
        },
        onKeep: () => {
          rev = model.find(task.id)?.rev || 0;
          task.rev = rev;
          flush();
        },
      });
    }

    /* ------------------------------------------------------------ opening and closing */

    function build() {
      root = doc.createElement('aside');
      root.id = 'task-panel';
      root.className = 'pk-task-panel hidden';
      root.tabIndex = -1;
      root.setAttribute('role', 'dialog');
      doc.querySelector('.main-column')?.appendChild(root);
      wire();
    }

    function show(focusTitle) {
      if (!root) build();
      const wasOpen = !root.classList.contains('hidden');
      if (!wasOpen) backTo = doc.activeElement;
      root.classList.remove('hidden');
      doc.body.classList.add('has-task-panel');
      draw();
      root.scrollTop = 0;
      if (focusTitle) {
        const title = q('[data-tp-title]');
        title.focus();
        title.setSelectionRange(title.value.length, title.value.length);
      } else root.focus({ preventScroll: true });
    }

    function hide() {
      if (!root || root.classList.contains('hidden')) return;
      const had = root.contains(doc.activeElement) || doc.activeElement === doc.body;
      const id = task?.id;
      root.classList.add('hidden');
      doc.body.classList.remove('has-task-panel');
      delete root.dataset.taskOpen;
      task = null;
      isNew = false;
      pending = {};
      api.onToggle?.();
      if (!had) return;
      const row = id && doc.querySelector(`.view:not(.hidden) [data-task-id="${CSS.escape(id)}"]`);
      if (row && row.tabIndex >= 0) row.focus({ preventScroll: true });
      else if (backTo?.isConnected) backTo.focus({ preventScroll: true });
    }

    /** The new task being written, or null when nothing is in it yet. */
    const draftNow = () => (isNew && FIELDS.some((k) => JSON.stringify(task[k]) !== JSON.stringify(BLANK[k])) ? { task, set } : null);

    /** Closes the panel. What was typed is saved first; a new task half typed is kept for the next time. */
    function close() {
      if (!task) return;
      if (isNew) kept = draftNow();
      else flush();
      hide();
    }

    // The page can load again by itself, after an addon changed or when synced data arrived.
    pkRoot.PolyKitAddonChanges?.keepDraft('new-task', {
      save() {
        if (task && !isNew) flush();
        const draft = draftNow() || kept;
        return draft && { task: draft.task, set: [...draft.set], open: isNew };
      },
      restore(draft) {
        kept = { task: draft.task, set: new Set(draft.set) };
        if (draft.open) openNew();
      },
    });

    function open(id, { focus = false } = {}) {
      const found = model.find(id);
      if (!found) return false;
      if (task && !isNew) flush();
      else if (isNew) close();
      task = structuredClone(found);
      isNew = false;
      rev = task.rev || 0;
      pending = {};
      show(focus);
      root.dataset.taskOpen = task.id;
      api.onToggle?.();
      return true;
    }

    /** A new task. `draft` holds what is known already; without one, a task left half typed comes back. */
    function openNew(draft = null) {
      if (task && !isNew) flush();
      const given = Object.entries(draft || {}).filter(([k, v]) => FIELDS.includes(k) && v && (!Array.isArray(v) || v.length));
      if (!given.length && kept) ({ task, set } = kept);
      else {
        task = structuredClone({ ...BLANK, ...Object.fromEntries(given) });
        set = new Set(given.map(([k]) => k));
        if (given.some(([k]) => k === 'title') && given.length > 1) set.add('words'); // these words were read already
      }
      kept = null;
      filled = null;
      isNew = true;
      pending = {};
      if (task.isExam) loadDecks();
      show(true);
      delete root.dataset.taskOpen;
      api.onToggle?.();
    }

    /* ------------------------------------------------------------ a new task's title stays as typed; what it says is offered */

    const SAYS = { due: ['dueDate', 'dueTime'], plan: ['planDate'], repeat: ['repeat'], remind: ['reminders'], course: ['courseCode'], exam: ['isExam'], priority: ['priority'] };
    const isBlank = (k) => JSON.stringify(task[k]) === JSON.stringify(BLANK[k]);

    /** What the title says about fields that are still empty: { task, said }, or null. */
    function heard() {
      if (!isNew || set.has('words') || !task.title.trim()) return null;
      const skip = Object.keys(SAYS).filter((kind) => SAYS[kind].some((k) => set.has(k) || !isBlank(k)));
      const read = Words.parse(task.title, { courses: model.spokenCourses(), skip });
      const said = Words.said(read);
      return said.length ? { task: read, said } : null;
    }

    function drawSaid() {
      const el = q('.pk-tp-said');
      if (!el) return;
      const offer = heard();
      el.hidden = !offer && !filled;
      if (filled) el.innerHTML = '<span>Filled in from your title.</span><button type="button" class="pk-quiet-link" data-tp="unfill">Undo</button>';
      else el.innerHTML = offer ? `${offer.said.map((s) => `<span class="pk-said is-${s.kind}">${pkRoot.PolyKitTaskQuickAdd.label(s)}</span>`).join('')}<button type="button" class="pk-quiet-link" data-tp="fill">Fill in from the title</button>` : '';
    }

    async function add() {
      const title = task.title.trim();
      if (!title) return q('[data-tp-title]').focus();
      const steps = parts.steps?.read() || task.steps;
      const res = await model.add({ ...Object.fromEntries(FIELDS.map((k) => [k, task[k]])), title, steps, repeat: task.dueDate ? task.repeat : null });
      if (!res?.success) return undefined;
      kept = null;
      hide();
      toast(`Added: ${title}`, { actionLabel: 'Open', onAction: () => open(res.todo.id) });
      return api.onAdded?.(res.todo);
    }

    /* ------------------------------------------------------------ drawing */

    const provider = () => (task.coursework ? model.providerLabel(task.coursework.provider) : '');
    const STATUS = { submitted: 'Handed in', graded: 'Graded', draft: 'Draft saved, not handed in', overdue: 'Not handed in, late', pending: 'Not handed in yet' };

    function workHtml(work) {
      const place = model.placeOf(work);
      const says = place === 'here' ? STATUS[work.status] || 'Follows the course' : place === 'other' ? `From another ${provider()} account` : 'Its course isn’t connected on this computer';
      const inside = `${icon(work.kind === 'assessments' ? 'question' : 'page', 16)}<span><b>${work.kind === 'assessments' ? 'Quiz' : 'Assignment'} in ${esc(provider())}</b><small>${esc(says)}</small></span>`;
      return place === 'here' ? `<button type="button" class="pk-tp-work" data-tp="work">${inside}${icon('external', 14)}</button>` : `<div class="pk-tp-work is-away">${inside}</div>`;
    }

    function draw() {
      root.setAttribute('aria-label', isNew ? 'New task' : task.title);
      root.classList.toggle('is-new', isNew);
      const work = task.coursework;
      root.innerHTML = `
        <header class="pk-tp-head">
          ${isNew
    ? '<h2>New task</h2>'
    : `<label class="pk-tp-done"><input type="checkbox" class="task-check" data-tp="done" ${task.completed ? 'checked' : ''} /><span>${task.completed ? 'Done' : 'Mark as done'}</span></label>`}
          <span class="pk-tp-tools">
            ${isNew ? '' : `<button type="button" data-tp="more" title="More" aria-label="More">${icon('more', 17)}</button>`}
            <button type="button" data-tp="close" title="Close (Esc)" aria-label="Close">${icon('close', 17)}</button>
          </span>
        </header>
        <div class="pk-tp-body">
          <textarea class="pk-tp-title" data-tp-title dir="auto" rows="1" maxlength="500" placeholder="${isNew ? 'What do you need to do?' : 'Title'}" aria-label="Title" spellcheck="true"></textarea>
          <div class="pk-tp-said" hidden></div>
          ${work ? workHtml(work) : ''}
          <div class="pk-tp-fields"></div>
          <div class="pk-tp-extras"></div>
          <label class="pk-tp-label">Notes<textarea class="pk-tp-notes" data-tp-notes dir="auto" rows="3" placeholder="Anything worth remembering"></textarea></label>
          <div class="pk-tp-links"></div>
          <div class="pk-tp-add"></div>
        </div>
        <footer class="pk-tp-foot">${isNew
    ? '<button type="button" class="btn" data-tp="cancel">Cancel</button><button type="button" class="btn btn-primary" data-tp="add">Add Task</button>'
    : `<small>${task.createdAt ? `Added ${esc(inWords(Plan.dayOf(task.createdAt)))}` : 'From your course'}</small>${!model.isOwn(task) ? '' : `<button type="button" class="btn btn-ghost btn-sm" data-tp="delete">${icon('trash', 15)}Delete</button>`}`}
        </footer>`;
      const title = q('[data-tp-title]');
      const notes = q('[data-tp-notes]');
      title.value = task.title;
      notes.value = task.notes || '';
      parts = {};
      drawFields();
      mountExtras();
      drawLinks();
      drawSaid();
      for (const el of [title, notes]) grow(el);
    }

    const grow = (el) => {
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight + 2}px`;
    };

    const field = (name, iconName, label, value, { empty = false, note = '', fixed = false, late = false } = {}) => `
      <div class="pk-tp-field"><span>${icon(iconName)}${label}</span>${fixed
    ? `<span class="pk-tp-fixed${late ? ' is-late' : ''}">${value}<small>${esc(note)}</small></span>`
    : `<button type="button" data-tp="${name}" aria-label="${label}" class="${empty ? 'is-empty' : ''}${late ? ' is-late' : ''}">${value}${note ? `<small>${esc(note)}</small>` : ''}</button>`}</div>`;

    function drawFields() {
      const today = Plan.dayOf(Date.now());
      const plan = Plan.day(task.planDate);
      const late = !isNew && Due.isOverdue(task);
      const due = task.dueDate ? esc(Due.label(task)) : 'Set a date';
      const days = task.dueDate ? Plan.daysBetween(today, task.dueDate) : 0;
      const left = task.completed || !task.dueDate ? '' : days > 1 ? `in ${days} days` : days < -1 ? `${-days} days ago` : '';
      const after = plan && task.dueDate && plan > task.dueDate ? 'After it is due' : '';
      q('.pk-tp-fields').innerHTML = [
        task.coursework
          ? field('due', 'clock', 'Due', due, { fixed: true, note: [left, `set in ${provider()}`].filter(Boolean).join(', '), late })
          : field('due', 'clock', 'Due', due, { empty: !task.dueDate, note: left, late }),
        field('plan', 'calendar', 'Do on', plan ? esc(Due.label({ dueDate: plan })) : 'Any day', { empty: !plan, note: after, late: Boolean(after) }),
        field('course', 'book', 'Course', task.courseCode ? `<i class="pk-dot" style="background:${appApi.courseColor(task.courseCode)}"></i>${esc(task.courseCode)}` : 'None', { empty: !task.courseCode }),
        `<div class="pk-tp-field"><span>${icon('flag')}Priority</span><div class="pk-tp-prio" role="radiogroup" aria-label="Priority">${PRIORITIES.map(([id, label]) => `<button type="button" role="radio" data-tp-prio="${id}" aria-checked="${task.priority === id}" tabindex="${task.priority === id ? 0 : -1}">${label}</button>`).join('')}</div></div>`,
      ].join('');
      if (parts.date && parts.date.value !== (task.dueDate || '')) {
        parts.date.value = task.dueDate || '';
        parts.date.dispatchEvent(new pkRoot.Event('input'));
      }
    }

    function mountExtras() {
      q('.pk-tp-extras').innerHTML = `
        <input type="date" class="hidden" data-tp-date tabindex="-1" aria-hidden="true" />
        <div class="pk-tp-reminders"></div>
        <div class="task-repeat"></div>
        <div class="task-checklist"></div>
        <div class="pk-tp-exam"></div>`;
      q('.pk-tp-add').innerHTML = [
        ['remind', 'bell', 'Reminder'], ['repeat', 'repeat', 'Repeat'], ['steps', 'task', 'Checklist'], ['link', 'link', 'Link'], ['exam', 'card', 'Exam'],
      ].map(([id, name, label]) => `<button type="button" data-tp-add="${id}">${icon(name, 14)}${label}</button>`).join('');
      parts.date = q('[data-tp-date]');
      parts.date.value = task.dueDate || '';
      mountRepeat();
      parts.steps = pkRoot.PolyKitTaskChecklist.create({
        host: q('.task-checklist'),
        link: q('[data-tp-add="steps"]'),
        value: task.steps,
        tell: toast,
        onChange: () => put({ steps: parts.steps.read() }, { typed: true }),
      });
      drawExtras();
    }

    function mountRepeat() {
      const link = q('[data-tp-add="repeat"]');
      const fresh = link.cloneNode(true); // without the clicks of the editor before it
      link.replaceWith(fresh);
      parts.repeat = pkRoot.PolyKitTaskRepeat.create({
        host: q('.task-repeat'),
        link: fresh,
        date: parts.date,
        value: task.repeat,
        onChange: () => {
          const patch = { repeat: parts.repeat.read(), dueDate: parts.date.value };
          put(patch);
          drawFields();
          drawExtras();
        },
      });
    }

    /** The reminders, the exam and which "+" links are still of use. */
    function drawExtras() {
      if (isNew && JSON.stringify(parts.repeat.read()) !== JSON.stringify(task.repeat || null)) {
        parts.date.value = task.dueDate || '';
        mountRepeat();
      }
      q('.pk-tp-reminders').innerHTML = (task.reminders || []).map((r, i) => {
        const { main, sub } = Fields.reminderText(r, task);
        return `<div class="pk-tp-line">${icon('bell')}<span>${esc(main)}${sub ? `<small>${esc(sub)}</small>` : ''}</span><button type="button" data-tp-unremind="${i}" aria-label="Remove this reminder">${icon('close', 13)}</button></div>`;
      }).join('');
      const decks = (task.linkedDeckIds || []).map((id) => (state.studyDecks || []).find((d) => d.id === id)).filter(Boolean);
      q('.pk-tp-exam').innerHTML = task.isExam ? `
        <div class="pk-tp-line">${icon('card')}<span>Exam<small>Decks you link are spread over the days until it.</small></span><button type="button" data-tp="unexam" aria-label="Not an exam">${icon('close', 13)}</button></div>
        <div class="pk-tp-decks">${decks.map((d) => `<span class="pk-tp-deck"><button type="button" data-tp-deck="${esc(d.id)}" title="Practice this deck">${esc(d.title)}</button><button type="button" data-tp-undeck="${esc(d.id)}" aria-label="Unlink ${esc(d.title)}">${icon('close', 12)}</button></span>`).join('')}<button type="button" class="pk-quiet-link" data-tp="decks">${decks.length ? 'Change decks' : 'Link decks'}</button></div>` : '';
      const hide = { remind: (task.reminders || []).length >= Plan.MAX_REMINDERS, exam: task.isExam, link: (task.links || []).length >= Plan.MAX_LINKS, repeat: Boolean(task.repeat || task.coursework) };
      for (const [id, away] of Object.entries(hide)) q(`[data-tp-add="${id}"]`).classList.toggle('hidden', Boolean(away));
    }

    function drawLinks() {
      q('.pk-tp-links').innerHTML = (task.links || []).map((l, i) => `
        <div class="pk-tp-line is-link">${icon(Fields.LINK_ICONS[l.kind])}<button type="button" data-tp-link="${i}" ${isNew && !['web', 'page'].includes(l.kind) ? 'disabled' : ''}>${esc(Fields.linkName(l))}</button><button type="button" data-tp-unlink="${i}" aria-label="Remove ${esc(Fields.linkName(l))}">${icon('close', 13)}</button></div>`).join('');
    }

    /* ------------------------------------------------------------ acting */

    async function loadDecks() {
      if ((state.studyDecks || []).length || !polykit.study?.listDecks) return;
      const res = await polykit.study.listDecks().catch(() => null);
      if (!res?.success || !Array.isArray(res.decks)) return;
      state.studyDecks = res.decks;
      if (task) drawExtras();
    }

    function setLinks(links) {
      put({ links });
      drawLinks();
      drawExtras();
    }

    const addLink = (link) => setLinks([...(task.links || []).filter((l) => Plan.linkKey(l) !== Plan.linkKey(link)), link]);

    async function addFiles(files) {
      const list = files && await Promise.all(files.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
      const res = await polykit.tasks.addFiles(list || undefined);
      if (res?.success) setLinks(Plan.links([...(task.links || []), ...res.links]).slice(0, Plan.MAX_LINKS));
      else if (!res?.canceled) toast(res?.message || 'Could not link that file');
    }

    async function pages() {
      const tree = features.notebookTree;
      await tree?.refresh?.();
      return tree ? pkRoot.PolyKitNotePages.listPages(tree.model()) : [];
    }

    const marks = (day) => model.all().some((t) => !t.completed && Plan.workDay(t) === day);

    const act = {
      close,
      cancel() {
        kept = null;
        hide();
      },
      add,
      work: () => model.openCoursework(task.coursework),
      async done() {
        const { id, completed } = task;
        await flush();
        const res = await model.setDone(task?.id || id, !completed);
        if (res?.success && !completed) hide();
        else refresh();
      },
      more: (btn) => pkRoot.PolyKitTaskRows.menu(task, { anchor: btn }, rowApi),
      async delete() {
        const { id } = task;
        await flush();
        await remove([task?.id || id]);
      },
      fill() {
        const offer = heard();
        if (!offer) return;
        filled = { task: structuredClone(task), set: new Set(set) };
        for (const { kind } of offer.said) for (const key of SAYS[kind]) task[key] = structuredClone(offer.task[key] ?? BLANK[key]);
        task.title = offer.task.title;
        set.add('words');
        if (task.isExam) loadDecks();
        draw();
        q('[data-tp-title]').focus();
      },
      unfill() {
        ({ task, set } = filled);
        filled = null;
        draw();
        q('[data-tp-title]').focus();
      },
      plan: (btn) => pkRoot.PolyKitTaskDatePick.open({
        anchor: btn,
        label: 'When will you do it?',
        value: task.planDate,
        marks,
        clearLabel: task.planDate ? 'Any day' : '',
        onPick: ({ day }) => {
          put({ planDate: day });
          redrawFields('plan');
        },
      }),
      due: (btn) => pkRoot.PolyKitTaskDatePick.open({
        anchor: btn,
        label: 'When is it due?',
        value: task.dueDate,
        time: task.dueTime,
        withTime: true,
        marks,
        clearLabel: task.dueDate && !task.repeat ? 'No due date' : '',
        onPick: ({ day, time }) => {
          put({ dueDate: day, dueTime: time });
          redrawFields('due');
          const repeat = parts.repeat.read(); // its weekday follows the date
          if (JSON.stringify(repeat) !== JSON.stringify(task.repeat || null)) put({ repeat });
          drawExtras();
        },
      }),
      course: (btn) => Fields.pickCourse({
        anchor: btn,
        value: task.courseCode,
        courses: model.courses(),
        color: appApi.courseColor,
        onPick: (courseCode) => {
          put({ courseCode });
          redrawFields('course');
        },
      }),
      unexam() {
        put({ isExam: false, linkedDeckIds: [] });
        drawExtras();
      },
      decks: (btn) => Fields.pickDecks({
        anchor: btn,
        decks: state.studyDecks || [],
        chosen: () => task.linkedDeckIds || [],
        onToggle: (id) => put({ linkedDeckIds: task.linkedDeckIds.includes(id) ? task.linkedDeckIds.filter((x) => x !== id) : [...task.linkedDeckIds, id] }),
        onClose: () => task && drawExtras(),
      }),
    };

    /** The button that opened a picker was drawn again: the keyboard stays on it. */
    function redrawFields(name) {
      drawFields();
      q(`[data-tp="${name}"]`)?.focus({ preventScroll: true });
    }

    const adders = {
      remind: (btn) => Fields.pickReminder({
        anchor: btn,
        task,
        onPick: (reminder) => {
          put({ reminders: Plan.reminders([...(task.reminders || []), reminder]) });
          drawExtras();
        },
      }),
      async link(btn) {
        const list = await pages();
        if (task && btn.isConnected) Fields.pickLink({ anchor: btn, pages: list, onPick: addLink, onFile: () => addFiles() });
      },
      async exam() {
        put({ isExam: true });
        drawExtras();
        await loadDecks();
        q('[data-tp="decks"]')?.focus();
      },
    };

    function wire() {
      root.addEventListener('click', (e) => {
        const btn = e.target.closest('button');
        if (!btn || !task) return;
        const d = btn.dataset;
        if (d.tp) act[d.tp]?.(btn);
        else if (d.tpAdd) adders[d.tpAdd]?.(btn);
        else if (d.tpPrio) setPriority(d.tpPrio);
        else if (d.tpUnremind !== undefined) {
          put({ reminders: task.reminders.filter((_, i) => i !== Number(d.tpUnremind)) });
          drawExtras();
        } else if (d.tpLink !== undefined) flush().then(() => Fields.openLink(task.links[Number(d.tpLink)], { taskId: task.id, appApi, features }));
        else if (d.tpUnlink !== undefined) setLinks(task.links.filter((_, i) => i !== Number(d.tpUnlink)));
        else if (d.tpUndeck) {
          put({ linkedDeckIds: task.linkedDeckIds.filter((id) => id !== d.tpUndeck) });
          drawExtras();
        } else if (d.tpDeck) {
          appApi.switchView('study');
          appApi.openStudyScope({ scope: 'deck', deckId: d.tpDeck, mode: 'practice', queueMode: 'due' });
        }
      });
      root.addEventListener('change', (e) => {
        if (e.target.matches('[data-tp="done"]')) act.done();
      });
      root.addEventListener('input', (e) => {
        if (!e.target.matches('[data-tp-title], [data-tp-notes]')) return;
        grow(e.target);
        if (e.target.matches('[data-tp-notes]')) put({ notes: e.target.value }, { typed: true });
        else {
          const title = e.target.value.replace(/\s*\n\s*/g, ' ');
          put({ title }, { typed: true });
          filled = null;
          drawSaid();
        }
      });
      root.addEventListener('focusout', (e) => {
        if (!task || isNew || !e.target.matches('textarea, input')) return;
        if (e.target.matches('[data-tp-title]') && !e.target.value.trim()) {
          task.title = model.find(task.id)?.title || task.title;
          e.target.value = task.title;
        }
        flush();
      });
      root.addEventListener('keydown', (e) => {
        if (!task) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          close();
        } else if (e.key === 'Enter' && !e.isComposing && (e.target.matches('[data-tp-title]') || ((e.ctrlKey || e.metaKey) && isNew))) {
          e.preventDefault();
          if (isNew) add();
          else {
            flush();
            q('[data-tp="due"], [data-tp="plan"]').focus();
          }
        } else if (e.target.matches('[data-tp-prio]') && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
          e.preventDefault();
          const at = PRIORITIES.findIndex(([id]) => id === task.priority) + (e.key === 'ArrowRight' ? 1 : -1);
          if (PRIORITIES[at]) setPriority(PRIORITIES[at][0]);
        }
      });
      root.addEventListener('dragover', (e) => {
        if (!e.dataTransfer?.types.includes('Files')) return;
        e.preventDefault();
        root.classList.add('is-drop');
      });
      root.addEventListener('dragleave', (e) => {
        if (!root.contains(e.relatedTarget)) root.classList.remove('is-drop');
      });
      root.addEventListener('drop', (e) => {
        root.classList.remove('is-drop');
        const files = [...(e.dataTransfer?.files || [])];
        if (!files.length || !task) return;
        e.preventDefault();
        e.stopPropagation();
        addFiles(files);
      });
    }

    function setPriority(priority) {
      put({ priority });
      drawFields();
      q(`[data-tp-prio="${priority}"]`)?.focus();
    }

    pkRoot.addEventListener?.('beforeunload', () => flush());

    const api = {
      open, openNew, close, refresh,
      isOpen: () => Boolean(task),
      openId: () => (task && !isNew ? task.id : ''),
      onToggle: null,
      onAdded: null,
    };
    return api;
  }

  pkRoot.PolyKitTaskPanel = { create };
})(typeof window !== 'undefined' ? window : globalThis);
