// What desktop Kip's panel asks of the main window: Spotlight results (and running one), the Pomodoro setup, and
// saving a dropped text or picture. Everything goes through the features the app itself uses.
(function (root) {
  'use strict';
  const IMAGE_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };

  function create({ appCtx }) {
    const { polykit, state } = appCtx;
    const appApi = appCtx.api;
    const feature = (name) => (appCtx.features && appCtx.features[name]) || (appApi.FEAT && appApi.FEAT[name]);

    function pomodoroState() {
      const p = state.pomodoro;
      return {
        config: { ...p.config },
        active: Boolean(p.active),
        paused: Boolean(p.paused),
        phase: p.phase,
        label: p.label || '',
        time: appApi.formatPomoTime(p.active && !p.paused && p.endTs ? Math.max(0, Math.ceil((p.endTs - Date.now()) / 1000)) : p.remainingSec),
      };
    }

    function refreshTasks(res) {
      state.studyNeedsRefresh = true;
      state.todos = res.todos || state.todos;
      appApi.updateTasksBadge?.();
      appApi.renderDashboard?.();
      if (state.view === 'tasks') appApi.renderTasksView?.();
    }

    /** A task from dropped words, parsed like Spotlight's "+task"; the whole text is kept in its notes. */
    async function createTask(title, notes, { verbatim = false } = {}) {
      // A link is not a sentence: parsing it would change its letters or read dates and #tags out of it.
      const parsed = verbatim
        ? { title, dueDate: '', dueTime: '', courseCode: '', priority: 'normal', isExam: false }
        : root.PolyKitSpotlight.parseSpotlightTaskInput(title, {
          courses: (root.PolyKitAddonSlots?.courseworkData?.('courses') || []).map((c) => ({ shortname: c.code, fullname: c.title })),
        });
      const res = await polykit.tasks.create({
        title: (parsed.title || title).slice(0, 300),
        notes,
        dueDate: parsed.dueDate,
        dueTime: parsed.dueTime,
        courseCode: parsed.courseCode,
        priority: parsed.priority,
        isExam: parsed.isExam,
        repeat: parsed.repeat,
        linkedDeckIds: [],
      });
      if (!res || !res.success) return { success: false, message: res?.message || 'That task could not be saved' };
      refreshTasks(res);
      return { success: true, message: 'Saved to your tasks' };
    }

    const note = async (text) => ((await feature('notebookCapture')?.capture(text, { quiet: true }))
      ? { success: true, message: "Added to today's journal" }
      : { success: false, message: 'That note could not be saved' });

    async function capture({ target, caption, kind, text, mime, bytes, name }) {
      if (kind !== 'image') {
        const words = caption || text;
        if (target === 'note') return note(words === text ? text : `${words}\n${text}`);
        const long = words !== text || text.length > 120 || kind === 'url';
        const title = words.length > 120 ? `${words.slice(0, 117)}...` : words;
        return createTask(title, long ? text : '', { verbatim: kind === 'url' && words === text });
      }
      // The picture is stored like a pasted one and linked from today's journal, so it is never an orphan.
      const saved = await polykit.notebook.attachData({ name: name || `dropped.${IMAGE_EXT[mime]}`, mime, bytes });
      if (!saved || !saved.success) return { success: false, message: saved?.message || 'That picture could not be saved' };
      const label = (caption || 'Dropped picture').replace(/[[\]\r\n]+/g, ' ').trim();
      const stored = await note(`${label}\n![${label}](${saved.ref})`);
      if (!stored.success || target === 'note') return stored;
      const task = await createTask(label, `Picture saved in today's journal: ${saved.ref}`);
      return task.success ? { success: true, message: "Task added, picture in today's journal" } : task;
    }

    async function handle(kind, payload) {
      if (kind === 'context') return { success: true, pomodoro: pomodoroState() };
      if (kind === 'filters') return { success: true, has: root.PolyKitSpotlightFilters.addonFilters(root.PolyKitAddonSlots) };
      if (kind === 'query') return feature('spotlight').queryHeadless(payload.text);
      if (kind === 'more') return feature('spotlight').moreHeadless(payload.seq);
      if (kind === 'run' || kind === 'edit') {
        const res = await feature('spotlight').runHeadless(payload.seq, payload.index, { edit: kind === 'edit' });
        // On a Mac the window that comes to the front can be a new one (main/background.js), which goes to the same place.
        return res.front ? { ...res, place: root.PolyKitAddonSurfaces.place() } : res;
      }
      if (kind === 'startPomodoro') {
        await feature('pomodoro').startPomodoroWith(payload);
        return { success: true, pomodoro: pomodoroState() };
      }
      if (kind === 'pomodoroControl') {
        const timer = feature('pomodoro');
        ({ pause: timer.pausePomodoroTimer, resume: timer.resumePomodoroTimer, reset: timer.resetPomodoroTimer, skip: timer.skipPomodoroPhase })[payload.op]();
        return { success: true, pomodoro: pomodoroState() };
      }
      if (kind === 'capture') return capture(payload);
      return { success: false, message: 'Unknown request' };
    }

    return { handle };
  }

  root.PolyKitKipPanelRequests = { create };
})(typeof window !== 'undefined' ? window : globalThis);
