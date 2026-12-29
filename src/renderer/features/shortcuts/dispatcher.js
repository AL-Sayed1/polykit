// PolyKit renderer feature: the window-level keyboard router. Rebindable actions are matched against the live
// bindings (core/shortcutState.js); the keys that belong to one view are handled after them.
(function attachPolyKitFeatureShortcutDispatcher(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const factory = pkRegistry.define('shortcutDispatcher', function createShortcutDispatcher(appCtx) {
  const appApi = appCtx.api;
  const $ = appApi.$;
  const state = appApi.state;
  const VIEW_REGISTRY = appApi.VIEW_REGISTRY;
  const Shortcuts = pkRoot.PolyKitShortcuts;
  const bindings = pkRoot.PolyKitShortcutState;
  // app.js functions (late-bound)
  function toast() { return appApi.toast.apply(this, arguments); }
  function applyAppZoom() { return appApi.applyAppZoom.apply(this, arguments); }
  function setStudyFullscreen() { return appApi.setStudyFullscreen.apply(this, arguments); }
  function switchView() { return appApi.switchView.apply(this, arguments); }
  function toggleSidebar() { return appApi.toggleSidebar.apply(this, arguments); }
  function triggerManualSync() { return appApi.triggerManualSync.apply(this, arguments); }
  function openPomodoroSheet() { return appApi.openPomodoroSheet.apply(this, arguments); }
  function closePomodoroSheet() { return appApi.closePomodoroSheet.apply(this, arguments); }
  function openTaskCreateSheet() { return appApi.openTaskCreateSheet.apply(this, arguments); }
  function closeTaskCreateSheet() { return appApi.closeTaskCreateSheet.apply(this, arguments); }
  function closeFriendOverlapSheet() { return appApi.closeFriendOverlapSheet.apply(this, arguments); }
  function closeStudyDeleteConfirmModal() { return appApi.closeStudyDeleteConfirmModal.apply(this, arguments); }
  function closeStudyExamLinkModal() { return appApi.closeStudyExamLinkModal.apply(this, arguments); }
  function closeExamHistoryModal() { return appApi.closeExamHistoryModal.apply(this, arguments); }
  function closeExamConfirmModal() { return appApi.closeExamConfirmModal.apply(this, arguments); }
  function closeKipCustomizeModal() { return appApi.closeKipCustomizeModal.apply(this, arguments); }
  function closeInstructorPopover() { return appApi.closeInstructorPopover.apply(this, arguments); }
  function startPomodoroPhase() { return appApi.startPomodoroPhase.apply(this, arguments); }
  function pausePomodoroTimer() { return appApi.pausePomodoroTimer.apply(this, arguments); }
  function resumePomodoroTimer() { return appApi.resumePomodoroTimer.apply(this, arguments); }
  // Spotlight functions (created just before this feature)
  function openSpotlight() { return appCtx.features.spotlight.openSpotlight.apply(this, arguments); }
  function closeSpotlight() { return appCtx.features.spotlight.closeSpotlight.apply(this, arguments); }
  function isEditableTarget() { return appCtx.features.spotlight.isEditableTarget.apply(this, arguments); }
  function isAnyModalOpen() { return appCtx.features.spotlight.isAnyModalOpen.apply(this, arguments); }
  function focusCurrentViewSearch() { return appCtx.features.spotlight.focusCurrentViewSearch.apply(this, arguments); }
  function toggleQuickTheme() { return appCtx.features.spotlight.toggleQuickTheme.apply(this, arguments); }
  function isFilterMenuOpen() { return appCtx.features.spotlight.isFilterMenuOpen.apply(this, arguments); }
  function setSpotlightFilterMenuOpen() { return appCtx.features.spotlight.setSpotlightFilterMenuOpen.apply(this, arguments); }

  // The pages in the order the sidebar shows them now (core/sidebarPages.js), addon pages included.
  const pageOrder = () => pkRoot.PolyKitSidebarPages?.get()?.visible() || VIEW_REGISTRY.workspaceTabOrder();
  const goTo = (view) => {
    closeSpotlight();
    switchView(view);
  };

  function cycleTab(step) {
    const pages = pageOrder();
    const curIdx = pages.indexOf(state.view);
    const count = pages.length;
    if (!count) return;
    goTo(pages[curIdx === -1 ? (step > 0 ? 0 : count - 1) : (curIdx + step + count) % count]);
  }

  /** Mod+1 to Mod+9: the page at that place in the sidebar, if there is one. */
  function openPage(n) {
    const id = pageOrder()[n - 1];
    if (id) goTo(id);
  }

  function openHelp() {
    closeSpotlight();
    if (state.view === 'help') {
      appCtx.features.help?.open('keyboard-shortcuts'); // pressed again on Help: jump to the shortcuts page
    } else {
      switchView('help');
    }
  }

  function newTask() {
    closeSpotlight();
    openTaskCreateSheet();
  }

  const quickNote = () => appCtx.features.notebookCapture?.open();

  function startOrPauseTimer() {
    const timer = state.pomodoro;
    if (timer?.active && !timer.paused) pausePomodoroTimer();
    else if (timer?.paused) resumePomodoroTimer();
    else startPomodoroPhase();
    toast(state.pomodoro?.paused ? 'Pomodoro paused' : 'Pomodoro running');
  }

  // One entry per action in src/shared/shortcuts.js that the window carries out.
  const handlers = {
    'nav.spotlight': () => ($('spotlight-sheet').classList.contains('hidden') ? openSpotlight() : closeSpotlight()),
    ...Object.fromEntries(Array.from({ length: Shortcuts.PAGE_KEY_COUNT }, (_, i) => [Shortcuts.pageActionId(i + 1), () => openPage(i + 1)])),
    ...Object.fromEntries(VIEW_REGISTRY.workspaceTabOrder().map((id) => [`view.${id}`, () => goTo(id)])),
    'view.settings': () => goTo('settings'),
    'view.help': openHelp,
    'nav.prevTab': () => cycleTab(-1),
    'nav.nextTab': () => cycleTab(1),
    'nav.sidebar': () => toggleSidebar(),
    'nav.zoomIn': () => applyAppZoom(appApi.appZoomFactor + 0.1, true),
    'nav.zoomOut': () => applyAppZoom(appApi.appZoomFactor - 0.1, true),
    'nav.zoomReset': () => applyAppZoom(1, true),
    'study.dailyReview': () => {
      goTo('study');
      setTimeout(() => $('btn-study-daily-review')?.click(), 60);
    },
    'study.fullscreen': () => {
      if (state.view === 'study' && !$('study-workspace')?.classList.contains('hidden') && !$('study-section-practice')?.classList.contains('hidden')) {
        setStudyFullscreen(!state.studyFullscreen);
      } else {
        openSpotlight('files: ');
      }
    },
    'study.pomodoro': () => {
      closeSpotlight();
      if ($('pomodoro-sheet')?.classList.contains('hidden')) openPomodoroSheet();
      else closePomodoroSheet();
    },
    'study.pomodoro:global': startOrPauseTimer,
    'notebook.quickCapture': quickNote,
    'general.newTask': newTask,
    'general.sync': () => triggerManualSync(),
    'general.refresh': () => triggerManualSync(),
    'general.theme': () => toggleQuickTheme(),
  };

  // Keys without Ctrl or Command type text, and Mod+[ / ] indent it, so fields keep those. Space presses a button.
  function belongsToField(id, accelerator, target) {
    if (!isEditableTarget(target)) return accelerator === 'Space' && Boolean(target?.closest?.('button, a, summary, input, select, [role="button"]'));
    if (id === 'nav.prevTab' || id === 'nav.nextTab' || Shortcuts.textUse(accelerator, bindings.platform)) return true;
    return !/(^|\+)(Mod|Ctrl)\+/.test(accelerator) && !/(^|\+)F\d+$/.test(accelerator);
  }

  /** Carries out an action, putting the shortcuts popup away first so nothing opens behind it. */
  function run(id) {
    appCtx.features.settingsShortcuts?.close?.();
    // Only a system-wide key or the menu gets here while a stage is open (core/stage.js): PolyKit comes back first.
    pkRoot.PolyKitStage?.close?.();
    if (handlers[id]) handlers[id]();
    else pkRoot.PolyKitAddons?.runShortcut?.(id);
  }

  /** Runs the rebindable action on these keys, if any. Global ones are left to the system-wide registration. */
  function runBound(e) {
    const accelerator = Shortcuts.eventToAccelerator(e, bindings.platform);
    if (!accelerator) return false;
    // A shortcut limited to one page (`when`) is live only there, and not under an open window.
    const action = Shortcuts.ACTIONS.find((a) => a.scope === 'app' && bindings.binding(a.id) === accelerator
      && (!a.when || (pkRoot.PolyKitAddonSlots.viewFor(a.addonId, a.when) === state.view && !isAnyModalOpen())));
    if (!action || belongsToField(action.id, accelerator, e.target)) return false;
    e.preventDefault();
    run(action.id);
    return true;
  }

  window.addEventListener('keydown', (e) => {
    // A stage (core/stage.js) has the keyboard: a game's keys never open a page underneath it.
    if (pkRoot.PolyKitStage?.isOpen?.()) return;
    if (runBound(e)) return;
    const mod = e.metaKey || e.ctrlKey;
    const code = e.code || '';
    // Find in what is open in Notebooks: the document, when it has the keyboard (reader/index.js), else the note.
    // On Windows, Ctrl+H replaces as well; on a Mac those keys hide the app.
    const replacing = code === 'KeyF' ? e.altKey : code === 'KeyH' && !pkRoot.PolyKitPlatform.isMac() && !e.altKey;
    if (mod && !e.shiftKey && (code === 'KeyF' || replacing) && !e.defaultPrevented && state.view === 'study'
      && appCtx.features.notebook?.section() === 'notes' && appCtx.features.notebookPage.current() && !isAnyModalOpen()) {
      e.preventDefault();
      appCtx.features.notebookFind.toggle({ replace: replacing });
      return;
    }
    const digitMatch = code.match(/^Digit([1-8])$/);
    const digitKey = /^[1-8]$/.test(e.key) ? e.key : digitMatch ? digitMatch[1] : null;

    if (e.altKey && !mod && !isAnyModalOpen()) {
      if (state.view === 'study' && !$('study-workspace')?.classList.contains('hidden') && !$('study-section-practice')?.classList.contains('hidden')) {
        if (digitKey === '1') {
          e.preventDefault();
          $('btn-study-mode-practice')?.click();
          return;
        }
        if (digitKey === '2') {
          e.preventDefault();
          $('btn-study-mode-exam')?.click();
          return;
        }
        if (digitKey === '3') {
          e.preventDefault();
          $('btn-study-mode-bank')?.click();
          return;
        }
      }
    } else if (!mod && !e.altKey && !isEditableTarget(e.target) && !isAnyModalOpen()) {
      if (e.key === '/') {
        e.preventDefault();
        focusCurrentViewSearch();
        return;
      }
      if (state.view === 'calendar') {
        const k = e.key.toLowerCase();
        if (k === 't') {
          e.preventDefault();
          $('cal-today-btn')?.click();
          return;
        }
        if (k === 'm') {
          e.preventDefault();
          document.querySelector('#cal-view-mode [data-cal-mode="month"]')?.click();
          return;
        }
        if (k === 'w') {
          e.preventDefault();
          document.querySelector('#cal-view-mode [data-cal-mode="week"]')?.click();
          return;
        }
        if (k === 'a') {
          e.preventDefault();
          document.querySelector('#cal-view-mode [data-cal-mode="agenda"]')?.click();
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          $('cal-prev-btn')?.click();
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          $('cal-next-btn')?.click();
          return;
        }
      }
    }

    if (e.key === 'Escape') {
      if (isFilterMenuOpen() && !$('spotlight-sheet')?.classList.contains('hidden')) {
        setSpotlightFilterMenuOpen(false);
        $('spotlight-input')?.focus();
        return;
      }
      // Close only the single topmost visible modal/sheet so nested confirmations never dismiss their parent.
      const modalStack = [
        ['study-exam-confirm-sheet', () => closeExamConfirmModal()],
        ['study-exam-link-sheet', () => closeStudyExamLinkModal(true)],
        ['study-delete-confirm-sheet', () => closeStudyDeleteConfirmModal()],
        ['study-card-sheet', () => $('btn-cancel-scard')?.click()],
        ['study-deck-sheet', () => $('study-deck-sheet')?.classList.add('hidden')],
        ['study-merge-sheet', () => $('study-merge-sheet')?.classList.add('hidden')],
        ['study-remind-sheet', () => $('study-remind-sheet')?.classList.add('hidden')],
        ['study-exam-history-sheet', () => closeExamHistoryModal()],
        ['spotlight-sheet', () => closeSpotlight()],
        ['friend-overlap-sheet', () => closeFriendOverlapSheet()],
        ['kip-customize-sheet', () => closeKipCustomizeModal()],
        ['pomodoro-sheet', () => closePomodoroSheet()],
        ['instructor-card-popover', () => closeInstructorPopover()],
        ['task-panel', () => closeTaskCreateSheet()],
      ];
      for (const [id, closeFn] of modalStack) {
        const el = $(id);
        if (el && !el.classList.contains('hidden')) {
          closeFn();
          return;
        }
      }
    }
  });

  pkRoot.polykit?.shortcuts?.onRun(run);

  return { run };
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'shortcutDispatcher', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);
