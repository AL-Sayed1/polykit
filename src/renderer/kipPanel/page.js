// Desktop Kip's panel page: Spotlight, a quick task or note with its live preview, the Pomodoro setup and the
// capture prompt. It only draws; the main window runs the parser, the search and every save.
(function () {
  'use strict';
  const api = window.polykit && window.polykit.kipPanel;
  if (!api) return;
  const Platform = window.PolyKitPlatform;
  const $ = (id) => document.getElementById(id);
  const card = $('panel-card');
  const sheet = $('spotlight-sheet');
  const input = $('spotlight-input');
  const results = $('spotlight-results');
  const filterButton = $('btn-spotlight-filter');
  const filterMenu = $('spotlight-filter-menu');
  const Spotlight = window.PolyKitSpotlight;
  const View = window.PolyKitSpotlightView;
  const { esc } = window.PolyKitEscape || window;
  const PREFIX = { spotlight: '', task: '+task ', note: '+note ' };
  const TITLES = { pomodoro: 'Pomodoro', capture: 'Keep this' };

  const S = { mode: '', seq: 0, items: [], active: 0, typed: 0, busy: false, sized: 0, toast: 0, leaving: 0 };

  function fit() {
    // The card is capped by the window, so measure its content: the window can then grow as well as shrink.
    const height = card.scrollHeight + (card.offsetHeight - card.clientHeight) + 16;
    if (Math.abs(height - S.sized) < 2) return;
    S.sized = height;
    api.resize(height);
  }

  function status(message) {
    if (S.mode in PREFIX) return toast(message);
    $('panel-status').textContent = message || '';
    $('panel-status').hidden = !message;
    return fit();
  }

  function toast(message) {
    const box = $('toast');
    clearTimeout(S.toast);
    box.textContent = message || '';
    box.classList.toggle('show', Boolean(message));
    if (message) S.toast = setTimeout(() => box.classList.remove('show'), 2600);
  }

  // ---- Spotlight: the app's markup and row builder; this page only supplies the input handling ------------------
  function highlight() {
    results.querySelectorAll('.spotlight-item').forEach((row, i) => {
      const active = i === S.active;
      row.classList.toggle('spotlight-active', active);
      row.classList.toggle('selected', active);
      if (active) row.scrollIntoView({ block: 'nearest' });
    });
  }

  function show(res) {
    const same = res.seq === S.seq;
    S.seq = res.seq;
    // The row builder draws the Edit button for rows that carry `edit`.
    S.items = (res.items || []).map((item) => ({ ...item, edit: item.canEdit }));
    // More results for the same query keep the chosen row, as in the app.
    if (!same || S.active >= S.items.length) S.active = 0;
    View.applyResults(results, View.resultsHtml({ items: S.items, activeIdx: S.active, emptyMessage: res.empty || '', esc }), res.pending);
    results.querySelectorAll('.spotlight-item').forEach((row) => {
      const index = Number(row.dataset.spIdx);
      row.addEventListener('mousemove', () => { if (S.active !== index) { S.active = index; highlight(); } });
      row.addEventListener('click', (e) => {
        S.active = index;
        run(e.target.closest('[data-sp-edit]') ? 'edit' : 'run');
      });
    });
  }

  function syncFilterButton() {
    const parsed = Spotlight.parseSpotlightQuery(input.value);
    const active = parsed.scope || parsed.courseFilter || parsed.statusFilter || Spotlight.detectSpotlightCommand(input.value) || !filterMenu.classList.contains('hidden');
    filterButton.classList.toggle('is-active', Boolean(active));
  }

  function setFilterMenu(open) {
    filterMenu.classList.toggle('hidden', !open);
    filterButton.setAttribute('aria-expanded', String(open));
    syncFilterButton();
  }

  async function search() {
    const typed = ++S.typed;
    syncFilterButton();
    const res = await api.request('query', { text: input.value });
    if (typed !== S.typed || !res) return;
    if (!res.success) {
      status(res.message);
      return;
    }
    show(res);
    if (!res.pending) return;
    const more = await api.request('more', { seq: res.seq });
    if (typed === S.typed && more && more.success) show(more);
  }

  function type(text) {
    input.value = text;
    input.focus();
    search();
  }

  async function run(kind = 'run') {
    const item = S.items[S.active];
    // As in the app: Enter waits rather than act on a top row left over from the last search.
    if (!item || S.busy || (kind === 'edit' && !item.canEdit) || (item.stale && S.active === 0)) return;
    S.busy = true;
    // The app puts Spotlight away as soon as a row is chosen.
    if (kind === 'run' && !item.keepOpen) sheet.classList.add('hidden');
    const res = await api.request(kind, { seq: S.seq, index: item.index });
    S.busy = false;
    if (!res || res.front) return;
    if (res.fill !== undefined) type(res.fill);
    else if (res.stale) {
      sheet.classList.remove('hidden');
      search();
    } else if (res.stays) status(res.message);
    else finish(res.message);
  }

  /** Says what happened, then closes. After Spotlight that is the app's toast, for as long as the app shows it. */
  function finish(message) {
    const searching = S.mode in PREFIX;
    status(message);
    if (!searching) card.classList.add('is-done');
    setTimeout(() => api.close(), !searching ? 800 : message ? 2900 : 110);
  }

  /** Esc or a click outside: Spotlight fades out as in the app, then its window goes. */
  function dismiss() {
    if (!(S.mode in PREFIX)) return api.close();
    sheet.classList.add('hidden');
    S.leaving = setTimeout(() => api.close(), 110);
    return undefined;
  }

  // ---- Pomodoro --------------------------------------------------------------------------------------------------
  const FIELDS = { focus_minutes: 'panel-focus', short_break_minutes: 'panel-short', long_break_minutes: 'panel-long', cycles_before_long_break: 'panel-cycles' };

  function drawPomodoro(p) {
    if (!p) return;
    const running = p.active || p.paused;
    $('panel-running').hidden = !running;
    $('panel-running-time').textContent = p.time;
    $('panel-running-phase').textContent = `${p.phase === 'focus' ? 'Focus' : 'Break'}${p.paused ? ', paused' : ''}`;
    $('panel-pomo-pause').textContent = p.paused ? 'Resume' : 'Pause';
    $('panel-pomo-pause').dataset.op = p.paused ? 'resume' : 'pause';
    fit();
  }

  async function control(op) {
    const res = await api.request('pomodoroControl', { op });
    if (res && res.success) drawPomodoro(res.pomodoro);
  }

  $('panel-pomo-pause').addEventListener('click', (e) => control(e.currentTarget.dataset.op));
  $('panel-pomo-skip').addEventListener('click', () => control('skip'));
  $('panel-pomo-reset').addEventListener('click', () => control('reset'));
  document.querySelectorAll('[data-preset]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const [focus, short, long] = chip.dataset.preset.split(':');
      $('panel-focus').value = focus;
      $('panel-short').value = short;
      $('panel-long').value = long;
    });
  });
  $('panel-pomo').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (S.busy) return;
    S.busy = true;
    const values = Object.fromEntries(Object.entries(FIELDS).map(([key, id]) => [key, Number($(id).value)]));
    const res = await api.request('startPomodoro', { ...values, label: $('panel-goal').value });
    S.busy = false;
    if (res && res.success) finish('Focus started');
    else status((res && res.message) || 'The timer could not start');
  });

  // ---- capture ---------------------------------------------------------------------------------------------------
  function drawCapture(capture) {
    const picture = $('panel-picture');
    const quote = $('panel-quote');
    const caption = $('panel-caption');
    const image = capture.kind === 'image';
    picture.hidden = !image;
    if (image) picture.src = capture.preview;
    quote.hidden = image;
    quote.textContent = image ? '' : capture.text;
    $('panel-caption-label').textContent = image ? 'Caption' : 'Note or task title';
    caption.value = image ? capture.name.replace(/\.[a-z0-9]+$/i, '') : capture.text;
    caption.rows = image ? 2 : 3;
  }

  async function keep(target) {
    if (S.busy) return;
    S.busy = true;
    const res = await api.request('capture', { target, caption: $('panel-caption').value });
    S.busy = false;
    if (res && res.success) finish(res.message || 'Saved');
    else status((res && res.message) || 'That could not be saved');
  }
  $('panel-to-journal').addEventListener('click', () => keep('note'));
  $('panel-to-task').addEventListener('click', () => keep('task'));
  $('panel-picture').addEventListener('load', fit);

  // ---- mode ------------------------------------------------------------------------------------------------------
  async function start(init) {
    if (!init || !init.success || !init.mode) return;
    clearTimeout(S.leaving);
    Object.assign(S, { mode: init.mode, items: [], busy: false, sized: 0 });
    S.typed += 1;
    document.documentElement.dataset.theme = init.theme;
    const searching = init.mode in PREFIX;
    sheet.classList.toggle('hidden', !searching);
    card.hidden = searching;
    toast('');
    card.classList.remove('is-done');
    if (searching) {
      setFilterMenu(false);
      results.replaceChildren();
      type(PREFIX[init.mode]);
      // Which filters an addon can answer is known to the app, not to this window.
      const filters = await api.request('filters', {});
      filterMenu.innerHTML = View.filterMenuHtml(window.PolyKitSpotlightFilters.filterDefsFor(filters.has), esc);
      return;
    }
    card.dataset.mode = init.mode;
    status('');
    $('panel-title').textContent = TITLES[init.mode];
    $('panel-pomo').hidden = init.mode !== 'pomodoro';
    $('panel-capture').hidden = init.mode !== 'capture';
    if (init.mode === 'pomodoro') {
      const res = await api.request('context', {});
      const p = res && res.success ? res.pomodoro : null;
      if (!p) status((res && res.message) || 'PolyKit is not answering');
      else {
        for (const [key, id] of Object.entries(FIELDS)) $(id).value = p.config[key];
        $('panel-goal').value = p.label;
        drawPomodoro(p);
      }
      $('panel-goal').focus();
    } else if (init.capture) {
      drawCapture(init.capture);
      $('panel-to-journal').focus();
    }
    fit();
  }

  input.addEventListener('input', search);
  input.addEventListener('keydown', (e) => {
    if (!S.items.length) return;
    if (!e.shiftKey && !e.altKey && Platform.isModKey(e) && e.key.toLowerCase() === 'e') {
      if (!S.items[S.active].canEdit) return;
      e.preventDefault();
      run('edit');
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      S.active = (S.active + (e.key === 'ArrowDown' ? 1 : -1) + S.items.length) % S.items.length;
      highlight();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      run();
    }
  });
  filterButton.addEventListener('click', (e) => {
    e.stopPropagation();
    setFilterMenu(filterMenu.classList.contains('hidden'));
  });
  filterMenu.addEventListener('click', (e) => {
    const option = e.target.closest('[data-sp-filter]');
    if (!option) return;
    setFilterMenu(false);
    type(Spotlight.applyFilterTokenToQuery(input.value, option.dataset.spFilter));
  });
  // A click outside the box closes it, as the app's backdrop does.
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) dismiss();
    else if (!e.target.closest('.spotlight-filter-anchor')) setFilterMenu(false);
  });
  $('panel-close').addEventListener('click', () => api.close());
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    if (S.mode in PREFIX && !filterMenu.classList.contains('hidden')) {
      setFilterMenu(false);
      input.focus();
    } else dismiss();
  });
  // Ctrl+K (⌘K) closes it, as it does in the app.
  window.addEventListener('keydown', (e) => {
    if (!(S.mode in PREFIX) || e.shiftKey || e.altKey || !Platform.isModKey(e) || e.key.toLowerCase() !== 'k') return;
    e.preventDefault();
    dismiss();
  });

  api.onInit(start);
  api.ready().then(start);
})();
