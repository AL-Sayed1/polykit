const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { getUserDataDir } = require('./configStore');
const { writeJsonAtomic, readJsonStrict } = require('./storage/atomicJson');
const { withLock, ConflictError } = require('./storage/revisionedFile');
const { createChangeJournal } = require('./content/journal');
const { diffTasks, diffPlanner } = require('./content/diff');
const { cleanExt, setExt } = require('./content/ext');
const Repeat = require('../shared/repeat');
const Plan = require('../shared/taskPlan');

const MAX_STEPS = 50;
const MAX_STEP_LENGTH = 200;

function ensurePrivateDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true, mode: 0o700 });
  if (process.platform !== 'win32') {
    try {
      fs.chmodSync(dirPath, 0o700);
    } catch {
      // ignore on unsupported filesystems
    }
  }
}

function writeJsonPrivate(filePath, data) {
  ensurePrivateDir(path.dirname(filePath));
  writeJsonAtomic(filePath, data, { mode: 0o600, pretty: true });
}

/**
 * A pinned assignment: "<source>:<id>", or the bare number older versions saved. Null when it is neither. "@<account>"
 * at the end says whose coursework it is (courseworkSchema.accountKey): another account has other work by that number.
 */
function pinRef(value) {
  if (/^[a-z][a-z0-9-]{0,39}:\S{1,110}$/.test(String(value))) return String(value);
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

const ACCOUNT_RE = /@[0-9a-z]+\.[0-9a-z]+$/;
const MAX_CALENDAR_BYTES = 8 * 1024 * 1024;

/** The task's repeat rule, or null. A task without a date has nothing to repeat from, so that throws. */
function repeatOf(value, dueDate) {
  if (!value) return null;
  const rule = Repeat.normalize(value, dueDate);
  if (!rule) throw new Error('A repeating task needs how often it repeats: { every, unit: "day", "week" or "month" }.');
  if (!Repeat.normalize({ unit: 'week' }, dueDate)) throw new Error('A repeating task needs a due date.');
  return rule;
}

/** A checklist: [{ id, text, done }]. Lines without text are left out; too many or too long ones throw. */
function stepsOf(value) {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) throw new Error('steps must be a list of { text, done }.');
  const seen = new Set();
  const steps = [];
  for (const step of value) {
    const text = String(step?.text ?? '').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    if (text.length > MAX_STEP_LENGTH) throw new Error(`A checklist line can be up to ${MAX_STEP_LENGTH} characters.`);
    const id = /^[\w-]{1,40}$/.test(String(step.id || '')) && !seen.has(step.id) ? String(step.id) : `step_${crypto.randomBytes(4).toString('hex')}`;
    seen.add(id);
    steps.push({ id, text, done: Boolean(step.done) });
  }
  if (steps.length > MAX_STEPS) throw new Error(`A checklist can have up to ${MAX_STEPS} lines.`);
  return steps;
}

/** The day to do a task ('YYYY-MM-DD'), or ''. Something that is no day throws. */
function planOf(value) {
  if (!value) return '';
  const plan = Plan.day(value);
  if (!plan) throw new Error('planDate must be a day, YYYY-MM-DD.');
  return plan;
}

/** The task of one piece of coursework has the same id on every computer, so two copies of PolyKit never make two. */
const idForCoursework = (ref) => `todo_cw_${crypto.createHash('sha1').update(Plan.courseworkKey(ref)).digest('hex').slice(0, 12)}`;

/** When it was finished: as given, or now. */
const finishedAt = (value, now) => (Number.isNaN(Date.parse(value)) ? now : new Date(value).toISOString());

/** Sets a field that is only there when it says something. */
const put = (task, key, value) => {
  if (value && (!Array.isArray(value) || value.length)) task[key] = value;
  else delete task[key];
};

function localToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getDefaultState() {
  return {
    pinnedAssignmentIds: [],
    todos: [],
    outlook: {
      mode: 'desktop',
      icsFeedUrl: '',
      feedIntervalMinutes: 30,
      lastFeedSyncAt: null,
    },
    importedCalendars: [],
    icsSubscriptions: [],
  };
}

function normalizePriority(val) {
  const s = String(val || 'normal').toLowerCase();
  if (s === 'high' || s === 'low' || s === 'normal') return s;
  return 'normal';
}

function normalizeOutlookMode(val) {
  const s = String(val || 'desktop').toLowerCase();
  if (s === 'web' || s === 'google') return s;
  return 'desktop';
}

function normalizeFeedInterval(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.max(5, Math.min(1440, Math.round(n)));
}

function sanitizeFeedUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (/^webcal:\/\//i.test(raw)) return raw.replace(/^webcal:\/\//i, 'https://');
  if (/^https?:\/\//i.test(raw)) return raw;
  return '';
}

function createTodoStore(opts = {}) {
  const configStore = opts.configStore;
  const resolvePath = () => {
    const dir = opts.dataDir
      || (configStore && typeof configStore.getUserDataDir === 'function'
        ? configStore.getUserDataDir()
        : getUserDataDir());
    return path.join(dir, 'todos.json');
  };

  let loadCache = null;
  let lockDepth = 0;

  // Re-entrant, and held around each read-modify-write so another process (the MCP server) cannot interleave.
  function locked(fn) {
    if (lockDepth > 0) return fn();
    return withLock(resolvePath(), () => {
      lockDepth = 1;
      try {
        return fn();
      } finally {
        lockDepth = 0;
      }
    });
  }

  function load() {
    const filePath = resolvePath();
    let stamp = null;
    try {
      const st = fs.statSync(filePath);
      stamp = `${filePath}:${st.mtimeMs}:${st.size}:${st.ino}`;
    } catch {
      stamp = null;
    }
    if (stamp && loadCache && loadCache.stamp === stamp) {
      return structuredClone(loadCache.value);
    }
    const base = getDefaultState();
    // Throws StoreReadError (after saving a .bak copy) if the file is corrupt, so mutators never overwrite it.
    const parsed = readJsonStrict(filePath, { fallback: null });
    if (parsed === null) {
      loadCache = null;
      return base;
    }
    try {
      if (!parsed || typeof parsed !== 'object') return base;
      const pinned = Array.isArray(parsed.pinnedAssignmentIds)
        ? [...new Set(parsed.pinnedAssignmentIds.map(pinRef).filter(Boolean))]
        : [];
      const todos = Array.isArray(parsed.todos)
        ? parsed.todos
            .filter((t) => t && typeof t === 'object' && t.id && t.title)
            .map((t) => ({
              ...t,
              isExam: Boolean(t.isExam),
              linkedDeckIds: Array.isArray(t.linkedDeckIds)
                ? [...new Set(t.linkedDeckIds.map((x) => String(x || '').trim()).filter(Boolean))]
                : [],
            }))
        : [];
      const outlook = {
        mode: normalizeOutlookMode(parsed.outlook?.mode),
        icsFeedUrl: sanitizeFeedUrl(parsed.outlook?.icsFeedUrl),
        feedIntervalMinutes:
          parsed.outlook?.feedIntervalMinutes !== undefined
            ? normalizeFeedInterval(parsed.outlook.feedIntervalMinutes)
            : 30,
        lastFeedSyncAt: parsed.outlook?.lastFeedSyncAt || null,
      };
      const importedCalendars = Array.isArray(parsed.importedCalendars)
        ? parsed.importedCalendars
            .filter((c) => c && typeof c === 'object' && c.id && c.name && Array.isArray(c.events))
            .map((c) => ({ ...c, enabled: c.enabled !== false, color: c.color || '#A984C9' }))
        : [];
      let icsSubscriptions = Array.isArray(parsed.icsSubscriptions)
        ? parsed.icsSubscriptions
            .filter((s) => s && typeof s === 'object' && s.id && sanitizeFeedUrl(s.url))
            .map((s) => ({
              id: s.id,
              name: String(s.name || 'Calendar Feed').trim(),
              url: sanitizeFeedUrl(s.url),
              color: s.color || '#58B2BA',
              enabled: s.enabled !== false,
              lastSyncedAt: s.lastSyncedAt || null,
              createdAt: s.createdAt || new Date().toISOString(),
            }))
        : [];
      // The single "Calendar Subscription URL" setting (until 2.1.0) is now an ordinary subscription.
      if (outlook.icsFeedUrl) {
        if (!icsSubscriptions.some((s) => s.url === outlook.icsFeedUrl)) {
          const taken = icsSubscriptions.some((s) => s.id === 'sub_default_feed');
          icsSubscriptions.push({
            id: taken ? `sub_${crypto.createHash('sha1').update(outlook.icsFeedUrl).digest('hex').slice(0, 10)}` : 'sub_default_feed',
            name: 'My Calendar',
            url: outlook.icsFeedUrl,
            color: '#58B2BA',
            enabled: true,
            lastSyncedAt: outlook.lastFeedSyncAt || null,
            createdAt: new Date().toISOString(),
          });
        }
        outlook.icsFeedUrl = '';
      }
      const result = { pinnedAssignmentIds: pinned, todos, outlook, importedCalendars, icsSubscriptions };
      if (stamp) loadCache = { stamp, value: structuredClone(result) };
      return result;
    } catch {
      return base;
    }
  }

  // `exact` (undo) writes the tasks as given, revision and all, and still records what changed.
  function save(state, { exact = false } = {}) {
    const before = load();
    const previous = before.todos;
    const next = exact ? structuredClone(state.todos) : state.todos;
    let records = diffTasks(previous, next, new Date().toISOString());
    if (exact) records = records.map((r) => ({ ...r, revision: state.todos.find((t) => t.id === r.id)?.rev || r.revision }));
    loadCache = null;
    writeJsonPrivate(resolvePath(), state);
    createChangeJournal({ dataDir: path.dirname(resolvePath()) }).append([...records, ...diffPlanner(before, state)]);
    return state;
  }

  function getState() {
    return load();
  }

  function getPinnedIds() {
    return load().pinnedAssignmentIds;
  }

  function togglePin(ref) {
    const pin = pinRef(ref);
    if (!pin) throw new Error('Invalid assignment ID');
    const state = load();
    const idOf = (p) => String(p).split(':').slice(1).join(':').replace(ACCOUNT_RE, '');
    let at = state.pinnedAssignmentIds.indexOf(pin);
    if (at < 0 && typeof pin === 'number') {
      // Older addons name a pin by its number only: it is the one pin with that number, if there is one.
      const same = state.pinnedAssignmentIds.filter((p) => idOf(p) === String(pin));
      if (same.length === 1) at = state.pinnedAssignmentIds.indexOf(same[0]);
    }
    const pinned = at < 0;
    if (pinned) {
      // Pinning by platform settles an old pin that had only the number.
      state.pinnedAssignmentIds = [pin, ...state.pinnedAssignmentIds.filter((p) => typeof pin === 'number' || String(p) !== idOf(pin))];
    } else {
      // The same assignment may also be saved without its account, or by its number only at another place in the list.
      const own = state.pinnedAssignmentIds[at];
      const bare = (p) => String(p).replace(ACCOUNT_RE, '');
      state.pinnedAssignmentIds = state.pinnedAssignmentIds.filter((p, i) => i !== at && (bare(p) !== bare(own) || (String(p) !== bare(p) && String(own) !== bare(own))));
    }
    save(state);
    return { pinned, pinnedAssignmentIds: state.pinnedAssignmentIds };
  }

  /** Pins or unpins one as another copy of PolyKit has it, account and all. Returns whether it is pinned now. */
  function setPin(ref, on) {
    const pin = pinRef(ref);
    if (!pin) throw new Error('Invalid assignment ID');
    const state = load();
    const had = state.pinnedAssignmentIds.includes(pin);
    if (had !== on) save({ ...state, pinnedAssignmentIds: on ? [pin, ...state.pinnedAssignmentIds] : state.pinnedAssignmentIds.filter((p) => p !== pin) });
    return on;
  }

  function listTodos() {
    return load().todos;
  }

  /**
   * Repeating tasks: one task of a series repeats at a time. When it is done (or skipped) the next one is made in the
   * same write and takes the rule over, so doing it twice cannot make two. Returns the finished task and the next one.
   */
  function handOver(state, todo, now) {
    const dueDate = todo.repeat ? Repeat.nextFrom(todo.dueDate, todo.repeat, localToday()) : null;
    if (!dueDate) return { done: todo, next: null };
    const { repeat, ...rest } = todo;
    const following = Plan.forNext(todo, dueDate);
    const seriesId = todo.seriesId || `series_${crypto.randomBytes(6).toString('hex')}`;
    const next = {
      id: `todo_${crypto.randomBytes(6).toString('hex')}`,
      title: todo.title,
      notes: todo.notes || '',
      dueDate,
      dueTime: todo.dueTime || '',
      courseCode: todo.courseCode || '',
      priority: todo.priority,
      assignmentId: null,
      isExam: Boolean(todo.isExam),
      linkedDeckIds: [...(todo.linkedDeckIds || [])],
      completed: false,
      repeat,
      seriesId,
      ...(todo.steps?.length ? { steps: todo.steps.map((s) => ({ ...s, done: false })) } : {}),
      ...following,
      googleEventId: null,
      googleSyncedAt: null,
      outlookEventId: null,
      outlookSyncedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    state.todos.splice(state.todos.findIndex((t) => t.id === todo.id), 0, next);
    return { done: { ...rest, seriesId, nextId: next.id }, next };
  }

  /** Not done after all: the next one goes again, if nobody has touched it, and its rule comes back to `todo`. */
  function takeBack(state, todo, nextId = todo.nextId) {
    const back = { ...todo };
    delete back.nextId;
    const at = nextId ? state.todos.findIndex((t) => t.id === nextId) : -1;
    if (at < 0) return back;
    const next = state.todos[at];
    // Somebody changed the next one, so it stays and goes on repeating. This one is then a single task.
    if (next.completed || next.rev !== 1) delete back.repeat;
    else {
      state.todos.splice(at, 1);
      back.repeat = next.repeat;
    }
    return back;
  }

  /** `keep` ({ id, createdAt, completed, seriesId, nextId }): the task is one from another copy of PolyKit and keeps those. */
  function createTodo(spec = {}, keep = {}) {
    const {
      title, notes = '', dueDate = '', dueTime = '', courseCode = '', priority = 'normal', assignmentId = null, isExam = false,
      linkedDeckIds = [], repeat = null, steps = [], planDate = '', reminders = [], links = [], coursework = null, completedAt, reminded, ext,
    } = spec || {};
    const cleanTitle = String(title || '').trim();
    if (!cleanTitle) {
      throw new Error('Task title is required.');
    }
    const state = load();
    const now = new Date().toISOString();
    const cleanDeckIds = Array.isArray(linkedDeckIds)
      ? [...new Set(linkedDeckIds.map((x) => String(x || '').trim()).filter(Boolean))]
      : [];
    const rule = repeatOf(repeat, dueDate);
    const cleanSteps = stepsOf(steps);
    const cleanReminders = Plan.reminders(reminders);
    const cleanLinks = Plan.links(links);
    const plan = planOf(planDate);
    const work = Plan.coursework(coursework);
    if (work && !keep.id) {
      // That piece of coursework has its task already: what was given is added to it.
      const like = work.account ? [] : state.todos.filter((t) => t.coursework && ['provider', 'kind', 'id'].every((k) => t.coursework[k] === work[k]));
      const same = state.todos.find((t) => Plan.courseworkKey(t.coursework) === Plan.courseworkKey(work)) || (like.length === 1 ? like[0] : null);
      const added = Object.fromEntries(['notes', 'planDate', 'reminders', 'links', 'steps', 'priority', 'isExam', 'linkedDeckIds', 'completed'].filter((k) => spec[k] !== undefined).map((k) => [k, spec[k]]));
      if (same) return Object.keys(added).length ? updateTodo(same.id, added) : { todo: same, todos: state.todos };
    }
    const done = Boolean(keep.completed || (work && spec.completed));
    const todo = {
      id: keep.id || (work && !state.todos.some((t) => t.id === idForCoursework(work)) ? idForCoursework(work) : '') || `todo_${crypto.randomBytes(6).toString('hex')}`,
      title: cleanTitle,
      notes: String(notes || '').trim(),
      dueDate: String(dueDate || '').trim(),
      dueTime: String(dueTime || '').trim(),
      courseCode: String(courseCode || '').trim().toUpperCase(),
      priority: normalizePriority(priority),
      assignmentId: assignmentId ? Number(assignmentId) : null,
      isExam: Boolean(isExam),
      linkedDeckIds: cleanDeckIds,
      completed: done,
      ...(done ? { completedAt: finishedAt(completedAt, now) } : {}),
      ...(plan ? { planDate: plan } : {}),
      ...(cleanReminders.length ? { reminders: cleanReminders } : {}),
      ...(cleanLinks.length ? { links: cleanLinks } : {}),
      ...(work ? { coursework: work } : {}),
      ...(Plan.reminded(reminded) ? { reminded: Plan.reminded(reminded) } : {}),
      ...(rule ? { repeat: rule } : {}),
      ...(keep.seriesId ? { seriesId: keep.seriesId } : {}),
      ...(keep.nextId ? { nextId: keep.nextId } : {}),
      ...(cleanSteps.length ? { steps: cleanSteps } : {}),
      ...(cleanExt(ext) ? { ext: cleanExt(ext) } : {}),
      googleEventId: null,
      googleSyncedAt: null,
      outlookEventId: null,
      outlookSyncedAt: null,
      createdAt: keep.createdAt || now,
      updatedAt: now,
      // Somebody may have changed it where it comes from, so takeBack() never takes it for one nobody has touched.
      ...(keep.id ? { rev: 1 } : {}),
    };
    state.todos.unshift(todo);
    save(state);
    return { todo, todos: state.todos };
  }

  // `expectedRevision` makes the edit strict: a task changed since it was read throws REVISION_CONFLICT.
  function updateTodo(id, patch = {}, { expectedRevision, requireRevision = false } = {}) {
    const state = load();
    const idx = state.todos.findIndex((t) => t.id === id);
    if (idx < 0) {
      throw new Error('Task not found.');
    }
    const cur = state.todos[idx];
    if (requireRevision && expectedRevision === undefined) throw new Error('expectedRevision is required (read the task first)');
    if (expectedRevision !== undefined && Number(expectedRevision) !== (cur.rev || 0)) {
      throw new ConflictError('The task changed since it was read', { expectedRevision, actualRevision: cur.rev || 0 });
    }
    const next = { ...cur };
    if (patch.title !== undefined) {
      const t = String(patch.title || '').trim();
      if (!t) throw new Error('Task title cannot be empty.');
      next.title = t;
    }
    if (patch.notes !== undefined) next.notes = String(patch.notes || '').trim();
    if (patch.dueDate !== undefined) next.dueDate = String(patch.dueDate || '').trim();
    if (patch.dueTime !== undefined) next.dueTime = String(patch.dueTime || '').trim();
    if (patch.courseCode !== undefined) next.courseCode = String(patch.courseCode || '').trim().toUpperCase();
    if (patch.priority !== undefined) next.priority = normalizePriority(patch.priority);
    if (patch.isExam !== undefined) next.isExam = Boolean(patch.isExam);
    if (patch.linkedDeckIds !== undefined) {
      next.linkedDeckIds = Array.isArray(patch.linkedDeckIds)
        ? [...new Set(patch.linkedDeckIds.map((x) => String(x || '').trim()).filter(Boolean))]
        : [];
    }
    if (patch.steps !== undefined) {
      const steps = stepsOf(patch.steps);
      if (steps.length) next.steps = steps;
      else delete next.steps;
    }
    if (patch.planDate !== undefined) put(next, 'planDate', planOf(patch.planDate));
    if (patch.reminders !== undefined) put(next, 'reminders', Plan.reminders(patch.reminders));
    if (patch.links !== undefined) put(next, 'links', Plan.links(patch.links));
    if (patch.coursework !== undefined) put(next, 'coursework', Plan.coursework(patch.coursework));
    if (patch.reminded !== undefined) put(next, 'reminded', Plan.reminded(patch.reminded));
    if (patch.repeat !== undefined || (next.repeat && patch.dueDate !== undefined)) {
      const rule = repeatOf(patch.repeat !== undefined ? patch.repeat : next.repeat, next.dueDate);
      if (rule) next.repeat = rule;
      else delete next.repeat;
    }
    if (patch.completed !== undefined) next.completed = Boolean(patch.completed);
    if (next.completed && (!cur.completed || patch.completedAt)) next.completedAt = finishedAt(patch.completedAt, new Date().toISOString());
    if (!next.completed) delete next.completedAt;
    if (patch.ext !== undefined) {
      // Each entry given replaces that addon's; null removes it. A value that does not fit throws.
      let ext = cur.ext;
      for (const [addonId, value] of Object.entries(patch.ext || {})) ext = setExt(ext, addonId, value);
      if (ext) next.ext = ext;
      else delete next.ext;
    }
    // Which tasks are one repeating task, as another copy of PolyKit has it.
    for (const key of ['seriesId', 'nextId']) {
      if (patch[key]) next[key] = String(patch[key]);
      else if (patch[key] === null) delete next[key];
    }
    if (patch.googleEventId !== undefined) next.googleEventId = patch.googleEventId || null;
    if (patch.googleSyncedAt !== undefined) next.googleSyncedAt = patch.googleSyncedAt;
    if (patch.outlookEventId !== undefined) next.outlookEventId = patch.outlookEventId || null;
    if (patch.outlookSyncedAt !== undefined) next.outlookSyncedAt = patch.outlookSyncedAt;
    next.updatedAt = new Date().toISOString();
    let todo = next;
    let following = null;
    if (next.completed && !cur.completed) ({ done: todo, next: following } = handOver(state, next, next.updatedAt));
    else if (!next.completed && cur.completed) todo = takeBack(state, next);
    state.todos[state.todos.findIndex((t) => t.id === id)] = todo;
    save(state);
    return { todo, todos: state.todos, ...(following ? { next: following } : {}) };
  }

  function deleteTodo(id) {
    const state = load();
    const before = state.todos.length;
    state.todos = state.todos.filter((t) => t.id !== id);
    if (state.todos.length !== before) {
      save(state);
    }
    return { todos: state.todos };
  }

  // Several at once, in one write. What was there before comes back, so a whole batch can be undone.
  // skip: a repeating task is only passed over this time, so its next one is made first.
  function deleteTodos(ids, { skip = false } = {}) {
    const gone = new Set(ids);
    const state = load();
    const previous = state.todos.map((todo, index) => ({ todo, index })).filter((e) => gone.has(e.todo.id));
    if (previous.length) {
      const now = new Date().toISOString();
      if (skip) for (const entry of previous) if (!entry.todo.completed) entry.nextId = handOver(state, entry.todo, now).next?.id;
      state.todos = state.todos.filter((t) => !gone.has(t.id));
      save(state);
    }
    return { previous, todos: state.todos };
  }

  function completeTodos(ids) {
    const wanted = new Set(ids);
    const state = load();
    const now = new Date().toISOString();
    const previous = [];
    state.todos.forEach((todo, index) => {
      if (wanted.has(todo.id) && !todo.completed) previous.push({ todo, index });
    });
    for (const entry of previous) {
      const { done, next } = handOver(state, entry.todo, now);
      entry.nextId = next?.id;
      state.todos[state.todos.findIndex((t) => t.id === done.id)] = { ...done, completed: true, completedAt: now, updatedAt: now };
    }
    if (previous.length) save(state);
    return { previous, todos: state.todos };
  }

  /** Sets the day to do several tasks, in one write: [{ id, planDate }], with '' for no day. */
  function planTodos(days) {
    const wanted = new Map(days.map((d) => [d.id, planOf(d.planDate)]));
    const state = load();
    const now = new Date().toISOString();
    let changed = 0;
    state.todos = state.todos.map((todo) => {
      if (!wanted.has(todo.id) || (todo.planDate || '') === wanted.get(todo.id)) return todo;
      changed += 1;
      const next = { ...todo, updatedAt: now };
      put(next, 'planDate', wanted.get(todo.id));
      return next;
    });
    if (changed) save(state);
    return { todos: state.todos };
  }

  /**
   * Undo: a deleted task comes back with its id, dates and place; a completed one is not completed again, keeping
   * whatever changed since. The next one of a repeating task goes again. A revision only ever goes up.
   */
  function restoreTodos(previous) {
    const state = load();
    for (const { todo, index, nextId } of [...previous].sort((a, b) => a.index - b.index)) {
      const found = state.todos.find((t) => t.id === todo.id);
      const back = nextId ? takeBack(state, found || todo, nextId) : found || todo;
      if (found) {
        const { completedAt, ...current } = back;
        state.todos[state.todos.findIndex((t) => t.id === todo.id)] = { ...current, completed: todo.completed, ...(todo.completed && completedAt ? { completedAt } : {}), updatedAt: todo.updatedAt, rev: (current.rev || 0) + 1 };
      } else state.todos.splice(Math.min(index, state.todos.length), 0, back);
    }
    save(state, { exact: true });
    return { todos: state.todos };
  }

  function pruneLinkedDeckIds(deckIds = [], remapToId = null) {
    const idSet = new Set((Array.isArray(deckIds) ? deckIds : []).map((x) => String(x || '').trim()).filter(Boolean));
    if (!idSet.size) return { updated: 0 };
    const replacement = remapToId ? String(remapToId).trim() : '';
    const state = load();
    let updated = 0;
    for (const todo of state.todos || []) {
      if (!Array.isArray(todo.linkedDeckIds) || !todo.linkedDeckIds.length) continue;
      if (!todo.linkedDeckIds.some((d) => idSet.has(String(d)))) continue;
      const next = [];
      for (const d of todo.linkedDeckIds) {
        if (idSet.has(String(d))) {
          if (replacement && !next.includes(replacement)) next.push(replacement);
        } else if (!next.includes(d)) {
          next.push(d);
        }
      }
      todo.linkedDeckIds = next;
      updated += 1;
    }
    if (updated) save(state);
    return { updated };
  }

  function markOutlookSynced(id, eventId = null) {
    const patch = { outlookSyncedAt: new Date().toISOString() };
    if (eventId) patch.outlookEventId = String(eventId);
    return updateTodo(id, patch);
  }

  function setOutlookSettings({ mode, icsFeedUrl, feedIntervalMinutes, lastFeedSyncAt } = {}) {
    const state = load();
    if (mode !== undefined) {
      state.outlook.mode = normalizeOutlookMode(mode);
    }
    if (icsFeedUrl !== undefined) {
      const trimmed = String(icsFeedUrl || '').trim();
      if (trimmed && !sanitizeFeedUrl(trimmed)) {
        throw new Error('ICS feed URL must use https://, http://, or webcal://.');
      }
      state.outlook.icsFeedUrl = sanitizeFeedUrl(trimmed);
      if (!state.outlook.icsFeedUrl) {
        state.outlook.lastFeedSyncAt = null;
      }
    }
    if (feedIntervalMinutes !== undefined) {
      state.outlook.feedIntervalMinutes = normalizeFeedInterval(feedIntervalMinutes);
    }
    if (lastFeedSyncAt !== undefined) {
      state.outlook.lastFeedSyncAt = lastFeedSyncAt || null;
    }
    save(state);
    return { outlook: state.outlook };
  }

  function addImportedCalendar({ name, events = [] } = {}) {
    const cleanName = String(name || 'Imported Calendar').trim();
    const state = load();
    const cleanEvents = (Array.isArray(events) ? events : []).filter((e) => e && e.title && e.startIso);
    const cal = {
      id: `ics_${crypto.randomBytes(5).toString('hex')}`,
      name: cleanName,
      importedAt: new Date().toISOString(),
      events: cleanEvents,
    };
    state.importedCalendars.unshift(cal);
    save(state);
    return { calendar: cal, importedCalendars: state.importedCalendars };
  }

  function removeImportedCalendar(id) {
    const state = load();
    state.importedCalendars = state.importedCalendars.filter((c) => c.id !== id);
    save(state);
    return { importedCalendars: state.importedCalendars };
  }

  function updateImportedCalendar(id, patch = {}) {
    const state = load();
    const idx = state.importedCalendars.findIndex((c) => c.id === id);
    if (idx < 0) throw new Error('Imported calendar not found.');
    const cur = state.importedCalendars[idx];
    const next = { ...cur };
    if (patch.name !== undefined) next.name = String(patch.name || cur.name).trim();
    if (patch.color !== undefined) next.color = String(patch.color || '#A984C9').trim();
    if (patch.enabled !== undefined) next.enabled = Boolean(patch.enabled);
    state.importedCalendars[idx] = next;
    save(state);
    return { calendar: next, importedCalendars: state.importedCalendars };
  }

  function addIcsSubscription({ name, url, color = '#58B2BA' } = {}) {
    const cleanUrl = sanitizeFeedUrl(url);
    if (!cleanUrl) {
      throw new Error('ICS subscription URL must use https://, http://, or webcal://.');
    }
    const cleanName = String(name || 'Calendar Feed').trim() || 'Calendar Feed';
    const state = load();
    const now = new Date().toISOString();
    const subscription = {
      id: `sub_${crypto.randomBytes(5).toString('hex')}`,
      name: cleanName,
      url: cleanUrl,
      color: String(color || '#58B2BA').trim() || '#58B2BA',
      enabled: true,
      lastSyncedAt: null,
      createdAt: now,
    };
    state.icsSubscriptions.unshift(subscription);
    save(state);
    return { subscription, icsSubscriptions: state.icsSubscriptions };
  }

  function updateIcsSubscription(id, patch = {}) {
    const state = load();
    const idx = state.icsSubscriptions.findIndex((s) => s.id === id);
    if (idx < 0) {
      throw new Error('ICS subscription not found.');
    }
    const cur = state.icsSubscriptions[idx];
    const next = { ...cur };
    if (patch.name !== undefined) {
      const n = String(patch.name || '').trim();
      if (!n) throw new Error('Subscription name cannot be empty.');
      next.name = n;
    }
    if (patch.url !== undefined) {
      const cleanUrl = sanitizeFeedUrl(patch.url);
      if (!cleanUrl) {
        throw new Error('ICS subscription URL must use https://, http://, or webcal://.');
      }
      next.url = cleanUrl;
    }
    if (patch.color !== undefined) next.color = String(patch.color || '#58B2BA').trim();
    if (patch.enabled !== undefined) next.enabled = Boolean(patch.enabled);
    if (patch.lastSyncedAt !== undefined) next.lastSyncedAt = patch.lastSyncedAt || null;
    state.icsSubscriptions[idx] = next;
    save(state);
    return { subscription: next, icsSubscriptions: state.icsSubscriptions };
  }

  function removeIcsSubscription(id) {
    const state = load();
    state.icsSubscriptions = state.icsSubscriptions.filter((s) => s.id !== id);
    save(state);
    return { icsSubscriptions: state.icsSubscriptions };
  }

  /** Every calendar, imported or subscribed to, without when a feed was last fetched. */
  function listCalendars() {
    const { importedCalendars, icsSubscriptions } = load();
    return [
      ...importedCalendars.map(({ id, name, color, enabled, events }) => ({ id, kind: 'file', name, color, enabled, events })),
      ...icsSubscriptions.map(({ id, name, color, enabled, url }) => ({ id, kind: 'feed', name, color, enabled, url })),
    ];
  }

  /** Adds or replaces a calendar of another copy of PolyKit, under the id it has there. */
  function writeCalendar({ id, kind, name, color, enabled = true, events, url } = {}) {
    if (!/^(?:ics|sub)_[a-z0-9_]{1,60}$/.test(String(id))) throw new Error('Invalid calendar id');
    const feed = kind === 'feed';
    const cleanUrl = feed ? sanitizeFeedUrl(url) : '';
    if (feed && !cleanUrl) throw new Error('A calendar feed needs its address');
    if (!feed && JSON.stringify(events || []).length > MAX_CALENDAR_BYTES) throw new Error('This calendar is too large');
    const state = load();
    const list = feed ? 'icsSubscriptions' : 'importedCalendars';
    const old = state[list].find((c) => c.id === id);
    const now = new Date().toISOString();
    const next = {
      ...(old || (feed ? { id, lastSyncedAt: null, createdAt: now } : { id, importedAt: now })),
      name: String(name || (feed ? 'Calendar Feed' : 'Imported Calendar')).trim(),
      color: String(color || (feed ? '#58B2BA' : '#A984C9')).trim(),
      enabled: enabled !== false,
      ...(feed ? { url: cleanUrl } : { events: (Array.isArray(events) ? events : []).filter((e) => e && e.title && e.startIso) }),
    };
    save({ ...state, [list]: old ? state[list].map((c) => (c === old ? next : c)) : [next, ...state[list]] });
    return { id };
  }

  function removeCalendar(id) {
    const state = load();
    const kept = (list) => list.filter((c) => c.id !== id);
    const next = { ...state, importedCalendars: kept(state.importedCalendars), icsSubscriptions: kept(state.icsSubscriptions) };
    const removed = next.importedCalendars.length !== state.importedCalendars.length || next.icsSubscriptions.length !== state.icsSubscriptions.length;
    if (removed) save(next);
    return removed;
  }

  const writes = {
    togglePin,
    setPin,
    writeCalendar,
    removeCalendar,
    createTodo,
    updateTodo,
    deleteTodo,
    deleteTodos,
    completeTodos,
    planTodos,
    restoreTodos,
    pruneLinkedDeckIds,
    markOutlookSynced,
    setOutlookSettings,
    addImportedCalendar,
    updateImportedCalendar,
    removeImportedCalendar,
    addIcsSubscription,
    updateIcsSubscription,
    removeIcsSubscription,
  };
  return {
    getPath: resolvePath,
    getState,
    getPinnedIds,
    listCalendars,
    listTodos,
    ...Object.fromEntries(Object.entries(writes).map(([name, fn]) => [name, (...args) => locked(() => fn(...args))])),
  };
}

module.exports = {
  createTodoStore,
  sanitizeFeedUrl,
};
