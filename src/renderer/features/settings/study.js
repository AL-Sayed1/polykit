// PolyKit renderer feature: Settings → Study. Fills the card from the saved settings and saves each change as it is
// made; the Study Hub reads them the next time it loads.
(function attachPolyKitSettingsStudy(pkRoot) {
  'use strict';

  let appApi = null;
  const $ = (id) => pkRoot.document.getElementById(id);
  const toast = (msg) => appApi?.toast(msg);
  const esc = (value) => appApi.esc(value);

  function attach(appCtx) {
    appApi = appCtx.api;
    wire(appApi.polykit, appApi.state);
  }

  function wire(polykit, state) {
    const document = pkRoot.document;
    async function render(settings) {
      const study = settings?.study || {};
      const fsrsCfg = study.fsrs || {};
      const retentionPct = Math.min(99, Math.max(70, Math.round(Number(fsrsCfg.request_retention ?? 0.9) * 100)));
      if ($('set-fsrs-retention')) $('set-fsrs-retention').value = String(retentionPct);
      if ($('set-fsrs-max-interval')) $('set-fsrs-max-interval').value = String(Number(fsrsCfg.maximum_interval ?? 36500));
      if ($('set-study-new-limit')) $('set-study-new-limit').value = String(Number(study.daily_new_limit ?? 20));
      if ($('set-study-rev-limit')) $('set-study-rev-limit').value = String(Number(study.daily_review_limit ?? 200));
      if ($('set-study-default-scope')) $('set-study-default-scope').value = study.default_scope || 'all';
      if ($('set-study-default-course')) $('set-study-default-course').value = study.default_course || '';
      const mappedMode = study.default_mode === 'exam' ? 'exam' : 'practice';
      if ($('set-study-default-mode')) $('set-study-default-mode').value = mappedMode;
      if ($('set-study-default-queue')) $('set-study-default-queue').value = study.default_queue === 'all' ? 'all' : 'due';
      if ($('set-study-quiz-target')) $('set-study-quiz-target').value = study.quiz_import_mode || 'existing_or_new';
      if ($('set-fsrs-weights')) {
        $('set-fsrs-weights').value = Array.isArray(fsrsCfg.w) && fsrsCfg.w.length ? fsrsCfg.w.join(', ') : '';
      }
      if ($('set-fsrs-fuzz')) $('set-fsrs-fuzz').checked = fsrsCfg.enable_fuzz !== false;
      if ($('set-fsrs-shortterm')) $('set-fsrs-shortterm').checked = fsrsCfg.enable_short_term !== false;
      if ($('set-study-quiz-dedupe')) $('set-study-quiz-dedupe').checked = study.quiz_import_dedupe !== false;
      if ($('set-fsrs-badge')) {
        $('set-fsrs-badge').textContent = `Target ${retentionPct}% Memory`;
      }
      await renderSettingsDefaultDecksPicker(study.default_deck_ids || []);
    }

    async function renderSettingsDefaultDecksPicker(selectedIds = null) {
      const scope = $('set-study-default-scope')?.value || 'all';
      const wrap = $('set-study-default-decks-wrap');
      const listEl = $('set-study-default-decks-list');
      if (!wrap || !listEl) return;
      wrap.classList.toggle('hidden', scope !== 'decks');
      if (scope !== 'decks') return;

      if (!state.studyDecks.length && polykit?.study?.listDecks) {
        const res = await polykit.study.listDecks().catch(() => null);
        if (res?.success && Array.isArray(res.decks)) state.studyDecks = res.decks;
      }

      const picked = new Set(
        Array.isArray(selectedIds)
          ? selectedIds
          : Array.from(document.querySelectorAll('.set-study-default-deck-chk:checked')).map((c) => c.value)
      );
      if (!picked.size && Array.isArray(state.settings?.study?.default_deck_ids)) {
        state.settings.study.default_deck_ids.forEach((id) => picked.add(id));
      }

      if (!state.studyDecks.length) {
        listEl.innerHTML = `<div style="font-size:12px; color:var(--text-tertiary);">No study decks created yet.</div>`;
        return;
      }
      listEl.innerHTML = state.studyDecks
        .map((d) => `
          <label class="row-flex" style="font-size:12px; cursor:pointer;">
            <input type="checkbox" class="set-study-default-deck-chk" value="${esc(d.id)}" ${picked.has(d.id) ? 'checked' : ''} />
            <span class="mono" style="font-size:10.5px; color:var(--accent);">${esc(d.courseCode || 'GENERAL')}</span>
            <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(d.title)}</span>
          </label>
        `)
        .join('');
    }

    $('set-study-default-scope')?.addEventListener('change', () => {
      renderSettingsDefaultDecksPicker(state.settings?.study?.default_deck_ids || []);
    });

    function readStudySettingsForm() {
      const rawWeights = ($('set-fsrs-weights')?.value || '').trim();
      let parsedWeights = [];
      if (rawWeights) {
        const tokens = rawWeights.split(/[\s,;]+/).filter(Boolean);
        const nums = tokens.map((x) => Number(x));
        if (nums.some((n) => !Number.isFinite(n)) || ![17, 19, 21].includes(nums.length)) {
          toast('Custom FSRS weights must be 17, 19, or 21 comma-separated numbers (or leave blank for defaults)');
          return null;
        }
        parsedWeights = nums;
      }
      const rawRet = Number($('set-fsrs-retention')?.value || 90);
      const retDecimal = rawRet > 1 ? rawRet / 100 : rawRet;
      const retention = Math.min(0.99, Math.max(0.7, Number.isFinite(retDecimal) ? retDecimal : 0.9));
      const maxInterval = Math.min(36500, Math.max(1, Math.round(Number($('set-fsrs-max-interval')?.value || 36500))));
      const dailyNew = Math.min(500, Math.max(0, Math.round(Number($('set-study-new-limit')?.value ?? 20))));
      const dailyRev = Math.min(2000, Math.max(1, Math.round(Number($('set-study-rev-limit')?.value || 200))));
      const scope = $('set-study-default-scope')?.value || 'all';
      const hasDeckChecks = document.querySelectorAll('.set-study-default-deck-chk').length > 0;
      const defaultDeckIds = hasDeckChecks
        ? Array.from(document.querySelectorAll('.set-study-default-deck-chk:checked')).map((c) => c.value)
        : (state.settings?.study?.default_deck_ids || []);
      return {
        fsrs: {
          request_retention: retention,
          maximum_interval: maxInterval,
          enable_fuzz: $('set-fsrs-fuzz')?.checked !== false,
          enable_short_term: $('set-fsrs-shortterm')?.checked !== false,
          w: parsedWeights,
        },
        daily_new_limit: dailyNew,
        daily_review_limit: dailyRev,
        default_scope: scope,
        default_course: ($('set-study-default-course')?.value || '').trim().toUpperCase(),
        default_deck_ids: defaultDeckIds,
        default_mode: $('set-study-default-mode')?.value === 'exam' ? 'exam' : 'practice',
        default_queue: $('set-study-default-queue')?.value === 'all' ? 'all' : 'due',
        quiz_import_mode: $('set-study-quiz-target')?.value || 'existing_or_new',
        quiz_import_dedupe: $('set-study-quiz-dedupe')?.checked !== false,
      };
    }

    async function save() {
      const studyPayload = readStudySettingsForm();
      if (!studyPayload) return;
      const saved = await polykit.settings.save({ study: studyPayload });
      state.settings = saved;
      state.studyNeedsRefresh = true;
      const savedRetention = Number(saved?.study?.fsrs?.request_retention ?? studyPayload.fsrs.request_retention);
      const savedPct = Math.min(99, Math.max(70, Math.round(savedRetention * 100)));
      if ($('set-fsrs-retention')) $('set-fsrs-retention').value = String(savedPct);
      if ($('set-fsrs-badge')) {
        $('set-fsrs-badge').textContent = `Target ${savedPct}% Memory`;
      }
      for (const [id, value] of [
        ['set-study-new-limit', saved?.study?.daily_new_limit],
        ['set-study-rev-limit', saved?.study?.daily_review_limit],
        ['set-fsrs-max-interval', saved?.study?.fsrs?.maximum_interval],
      ]) {
        if ($(id) && value !== undefined) $(id).value = String(value); // a number out of range shows what was kept
      }
      toast('Saved');
    }

    // Each control saves itself; the deck checkboxes are drawn later, so their list is what is listened to.
    for (const id of ['set-fsrs-retention', 'set-fsrs-max-interval', 'set-study-new-limit', 'set-study-rev-limit', 'set-study-default-scope', 'set-study-default-course', 'set-study-default-mode', 'set-study-default-queue', 'set-study-quiz-target', 'set-fsrs-weights', 'set-fsrs-fuzz', 'set-fsrs-shortterm', 'set-study-quiz-dedupe', 'set-study-default-decks-list']) {
      $(id)?.addEventListener('change', save);
    }
    api.render = render;
  }

  const api = { attach, render: async () => {} };
  pkRoot.PolyKitSettingsStudy = api;
})(typeof window !== 'undefined' ? window : globalThis);
