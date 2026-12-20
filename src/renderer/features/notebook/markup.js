// PolyKit renderer feature: the markup of the Study Hub sections and of PolyNotebooks.
// Built here rather than in index.html, and mounted before the other notebook features look for it.
(function attachPolyKitFeatureNotebookMarkup(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  /** One ribbon group as Word draws it: its controls, a label under them, and a button for narrow widths. */
  function group({ id, label, icon, collapse = 0, body, hidden = false }) {
    return `<div class="pk-group${hidden ? ' hidden' : ''}" data-group="${id}"${collapse ? ` data-collapse="${collapse}"` : ''} role="group" aria-label="${label}">
      <button type="button" class="pk-big pk-group-toggle" aria-haspopup="true" aria-expanded="false"><span class="pk-ico" aria-hidden="true">${icon}</span><span>${label} ▾</span></button>
      <div class="pk-group-body">${body}</div>
      <span class="pk-group-label">${label}</span>
    </div>`;
  }
  const big = (id, icon, label, extra = '') => `<button type="button" class="pk-big" id="${id}"${extra}><span class="pk-ico" aria-hidden="true">${icon}</span><span>${label}</span></button>`;
  pkRoot.PolyKitRibbon = { group, big };

  const HTML = `
    <div class="pk-ribbon" id="study-ribbon">
      <div class="pk-ribbon-tabs">
        <div class="pk-study-tabs" id="study-section-tabs" role="tablist" aria-label="Study Hub sections">
          <button type="button" role="tab" id="study-tab-overview" aria-controls="study-section-overview" aria-selected="true" class="active">Overview</button>
          <button type="button" role="tab" id="study-tab-notes" aria-controls="study-section-notes" aria-selected="false" tabindex="-1">Notebooks</button>
          <button type="button" role="tab" id="study-tab-practice" aria-controls="study-section-practice" aria-selected="false" tabindex="-1">Decks</button>
        </div>
        <div class="pk-ribbon-quick hidden" id="nb-quick" role="toolbar" aria-label="Quick access"></div>
      </div>
      <div class="pk-ribbon-strip" data-ribbon="overview">
        ${group({ id: 'create', label: 'Create', icon: '＋', body: big('ribbon-new-note', '＋', 'New Page') + big('ribbon-journal', '✎', "Today's Journal") + big('ribbon-new-deck', '▤', 'New Deck') })}
        ${group({ id: 'study', label: 'Study', icon: '▶', body: big('ribbon-daily-review', '▶', 'Start Daily Review') + big('ribbon-exam', '⏱', 'Exam Mode') + '<div class="pk-ribbon-surface-host" data-surface-host="study.ribbon.study" data-surface-style="ribbon-big"></div>' })}
      </div>
      <div class="pk-ribbon-strip hidden" data-ribbon="notes" id="nb-toolbar" role="toolbar" aria-label="Formatting">
        ${group({ id: 'view', label: 'View', icon: '☰', body: big('nb-sidebar-toggle', '☰', 'Sidebar', ' aria-label="Show or hide the notes sidebar" aria-pressed="true"') })}
      </div>
      <div class="pk-ribbon-strip hidden" data-ribbon="practice"></div>
    </div>

    <div id="study-section-overview" class="pk-notebook pk-nb-overview" role="tabpanel" aria-labelledby="study-tab-overview">
      <section class="card pk-ov-hero" aria-label="Today's review">
        <div class="pk-ov-goal">
          <div class="pk-ov-ring is-goal">
            <svg viewBox="0 0 36 36" aria-hidden="true"><circle class="pk-ov-ring-track" cx="18" cy="18" r="15.9155"></circle><circle class="pk-ov-ring-fill" id="ov-ring" cx="18" cy="18" r="15.9155" stroke-dasharray="0 100"></circle></svg>
            <div class="pk-ov-ring-text"><strong class="mono" id="ov-reviewed">0</strong><span id="ov-goal">reviewed</span></div>
          </div>
        </div>
        <div class="pk-ov-today">
          <h3 class="pk-nb-panel-title">Today's review</h3>
          <p class="pk-nb-hint" id="ov-review-hint"></p>
          <div class="pk-ov-bar" aria-hidden="true"><span class="is-new" id="ov-bar-new"></span><span class="is-learn" id="ov-bar-learning"></span><span class="is-due" id="ov-bar-due"></span></div>
          <div class="pk-ov-stats">
            <div class="pk-ov-stat is-new"><strong class="mono" id="ov-new">0</strong><span>New</span></div>
            <div class="pk-ov-stat is-learn"><strong class="mono" id="ov-learning">0</strong><span>Learning</span></div>
            <div class="pk-ov-stat is-due"><strong class="mono" id="ov-due">0</strong><span>Due</span></div>
          </div>
          <button type="button" class="btn btn-primary" id="ov-start">Start Daily Review</button>
        </div>
        <div class="pk-ov-habit">
          <div class="pk-ov-streak" id="ov-streak-badge">
            <strong class="mono" id="ov-streak">0d</strong>
            <div><span class="pk-ov-streak-name">Streak</span><span class="pk-ov-meta" id="ov-streak-next"></span></div>
          </div>
          <div class="pk-ov-spark" id="ov-spark" role="img"></div>
          <span class="pk-ov-meta">Cards reviewed, last 7 days</span>
        </div>
      </section>
      <section class="card pk-ov-panel pk-ov-radar-card" aria-label="Exam and quiz study radar">
        <div class="pk-ov-head"><h3 class="pk-nb-panel-title">Exam &amp; quiz study radar</h3></div>
        <div class="pk-ov-list" id="ov-radar"></div>
      </section>
      <div class="pk-ov-side">
        <section class="card pk-ov-panel" aria-label="Today's journal">
          <div class="pk-ov-head">
            <h3 class="pk-nb-panel-title">Today's journal</h3>
            <span class="pk-nb-hint">From any screen: <kbd class="kbd" id="ov-capture-kbd"></kbd></span>
          </div>
          <form class="pk-ov-capture" id="ov-capture">
            <input type="text" class="input" id="ov-capture-input" dir="auto" maxlength="2000" placeholder="Add to today's journal, then Enter" aria-label="Quick note for today's journal" />
            <button type="submit" class="btn btn-sm">Add</button>
          </form>
          <button type="button" class="pk-ov-journal" id="ov-journal" aria-label="Open today's journal"></button>
        </section>
        <section class="card pk-ov-panel" aria-label="Continue writing">
          <div class="pk-ov-head">
            <h3 class="pk-nb-panel-title">Continue writing</h3>
            <button type="button" class="btn btn-xs btn-ghost" id="ov-open-notes">All notes</button>
          </div>
          <ul class="pk-ov-chips" id="ov-recent"></ul>
        </section>
      </div>
      <section class="card pk-ov-panel pk-ov-mastery-card" aria-label="Course and deck mastery">
        <div class="pk-ov-head">
          <h3 class="pk-nb-panel-title">Course &amp; deck mastery</h3>
          <button type="button" class="btn btn-xs btn-ghost" id="ov-open-practice">All decks</button>
        </div>
        <div class="pk-ov-courses" id="ov-mastery"></div>
      </section>
    </div>

    <div id="study-section-notes" class="pk-notebook pk-nb-layout hidden" role="tabpanel" aria-labelledby="study-tab-notes">
      <aside class="split-list pk-nb-side" id="nb-side">
        <div class="pk-side-create">
          <button type="button" class="pk-side-create-btn is-primary" id="nb-new-page" title="New page"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 14h6M12 11v6"/></svg><span>New Page</span></button>
          <button type="button" class="pk-side-create-btn" id="nb-new-notebook" title="New notebook"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 13h6M12 10v6"/></svg><span>Notebook</span></button>
        </div>
        <div class="pk-nb-side-tools">
          <input type="search" class="input" id="nb-tree-search" placeholder="Filter notes or #tags..." aria-label="Search notebooks and pages by name, course code or #tag" />
          <button type="button" class="btn btn-ghost btn-xs" id="nb-select-toggle" title="Select multiple notebooks or pages" aria-pressed="false">Select</button>
        </div>
        <ul class="pk-nb-tree" id="nb-tree" role="tree" aria-label="Notes"></ul>
        <div class="split-resizer" id="nb-side-resizer" aria-hidden="true"></div>
      </aside>
      <div class="pk-nb-main" id="nb-main">
        <div class="pk-nb-doc hidden" id="nb-doc">
          <div class="pk-nb-doc-head">
            <span class="pk-nb-crumbs" id="nb-crumbs" dir="auto"></span>
            <span class="pk-nb-save" id="nb-save-state" role="status"></span>
          </div>
          <div class="pk-nb-title-row">
            <input type="text" class="pk-nb-title" id="nb-title" maxlength="120" dir="auto" aria-label="Page title" />
            <div class="pk-nb-doc-actions" id="nb-doc-actions"></div>
          </div>
          <div class="pk-nb-chips" id="nb-chips"></div>
          <div class="pk-nb-materials hidden" id="nb-materials" role="list" aria-label="Linked course materials"></div>
          <div class="pk-nb-conflict hidden" id="nb-conflict" role="alert">
            <span>This note changed somewhere else while you were editing.</span>
            <button type="button" class="btn btn-sm" id="nb-conflict-reload">Load the other version</button>
            <button type="button" class="btn btn-sm btn-primary" id="nb-conflict-keep">Keep mine</button>
          </div>
          <div class="pk-nb-editor" id="nb-editor"></div>
        </div>
        <div class="card hidden" id="nb-folder"></div>
        <div class="pk-nb-entries hidden" id="nb-entries"></div>
        <div class="pk-nb-footer hidden" id="nb-refs"></div>
      </div>
    </div>
  `;
  const factory = pkRegistry.define('notebookMarkup', function createNotebookMarkupFeature(appCtx) {
    const view = appCtx.$('view-study');
    const practice = view?.querySelector('.study-hub-layout');
    if (!practice || appCtx.$('study-section-practice')) return {};
    const section = document.createElement('div');
    section.id = 'study-section-practice';
    section.className = 'hidden';
    section.setAttribute('role', 'tabpanel');
    section.setAttribute('aria-labelledby', 'study-tab-practice');
    practice.before(section);
    section.append(practice);
    // The deck list is a flush, resizable sidebar like the PolyNotebooks one.
    const side = practice.querySelector('.study-sidebar-card');
    side?.classList.remove('card');
    side?.classList.add('split-list');
    side?.setAttribute('id', 'study-side');
    side?.insertAdjacentHTML('beforeend', '<div class="split-resizer" id="study-side-resizer" aria-hidden="true"></div>');
    side?.nextElementSibling?.classList.add('study-main');
    // Static, app-authored markup: nothing from the user or a service is interpolated.
    section.insertAdjacentHTML('beforebegin', HTML);
    return {};
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'notebookMarkup', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);
