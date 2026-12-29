// The addon store: several addons at once, asked for by an addon that knows which ones the person uses elsewhere
// (api.addons.get). The person ticks what they want and presses Get; nothing is installed before that. Each row says
// how far it is, one that fails doesn't stop the others, and a restart is offered once, at the end.
(function attachPolyKitStoreMany(pkRoot) {
  'use strict';

  const { esc } = pkRoot.PolyKitEscape || require('../../../shared/escape');
  const count = (n) => `${n} ${n === 1 ? 'Addon' : 'Addons'}`;
  const SAYS = { waiting: 'Waiting…', getting: 'Getting…', ready: 'Ready', restart: 'Starts after a restart' };
  const DONE = ['ready', 'restart', 'have'];

  /** The rows as they are drawn: ones the store has with a tick, ones it cannot have with why. */
  function rowHtml(row, { logo, icon, busy }) {
    const can = row.state === 'ready';
    const says = row.now === 'failed' ? row.problem : SAYS[row.now] || {
      have: 'Installed', none: 'No version runs on this PolyKit yet', unknown: 'Its list could not be reached', file: 'Not in a store',
    }[row.state] || (row.where ? `From ${row.where}` : 'From PolyKit');
    const mark = DONE.includes(row.now) ? `<span class="pk-store-many-done">${icon('check', 16)}</span>` : row.now === 'getting' ? '<span class="pk-store-many-busy" aria-hidden="true"></span>' : '';
    return `<li class="${row.now === 'failed' ? 'is-failed' : ''}"><label>
      ${can && !row.now ? `<input type="checkbox" data-many="${esc(row.id)}"${row.wanted ? ' checked' : ''}${busy ? ' disabled' : ''} />` : `<span class="pk-store-many-spot">${mark}</span>`}
      ${logo(row, 36)}<span class="pk-store-card-text"><b>${esc(row.name)}</b><span>${esc(says)}</span></span></label>
      ${row.state === 'file' && !DONE.includes(row.now) ? `<button type="button" class="btn btn-sm" data-many-file="${esc(row.id)}"${busy ? ' disabled' : ''}>Choose File…</button>` : ''}</li>`;
  }

  /** The repositories that would be added: { url, where, names }, each once. */
  function newRepositories(rows) {
    const out = new Map();
    for (const row of rows) {
      if (!row.wanted || row.now || row.state !== 'ready' || row.source) continue;
      if (!out.has(row.url)) out.set(row.url, { url: row.url, where: row.where, names: [] });
      out.get(row.url).names.push(row.name);
    }
    return [...out.values()];
  }

  const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

  function html(rows, { reason, phase, logo, icon, trust, sheet }) {
    const busy = phase === 'busy' || phase === 'looking';
    const wanted = rows.filter((r) => r.wanted && !r.now && r.state === 'ready');
    const failed = rows.filter((r) => r.now === 'failed' && r.state === 'ready');
    const restart = rows.some((r) => r.now === 'restart');
    const adds = newRepositories(rows);
    const outside = wanted.some((r) => r.where);
    const title = phase === 'done' ? (failed.length ? 'Some addons could not be installed' : 'Your addons are here') : 'Get your addons';
    const buttons = phase === 'done'
      ? `<button type="button" class="btn${restart || failed.length ? '' : ' btn-primary'}" data-many-close>${restart ? 'Restart Later' : 'Done'}</button>
        ${failed.length ? '<button type="button" class="btn btn-primary" data-many-get>Try Again</button>' : restart ? '<button type="button" class="btn btn-primary" data-many-restart>Restart Now</button>' : ''}`
      : `<button type="button" class="btn" data-many-close${phase === 'busy' ? ' disabled' : ''}>Not Now</button>
        <button type="button" class="btn btn-primary" data-many-get${busy || !wanted.length ? ' disabled' : ''}>${phase === 'busy' ? 'Getting…' : wanted.length ? `Get ${count(wanted.length)}` : 'Get'}</button>`;
    return sheet(`<h2>${title}</h2>${reason && phase !== 'done' ? `<p>${esc(reason)}</p>` : ''}
      <ul class="pk-store-many" aria-live="polite">${rows.map((row) => rowHtml(row, { logo, icon, busy })).join('')}</ul>
      ${phase === 'looking' ? '<p class="pk-store-many-note">Looking them up…</p>' : ''}
      ${phase !== 'done' && adds.length ? `<p class="pk-store-many-note">${adds.map((r) => `${esc(list(r.names))} ${r.names.length === 1 ? 'comes' : 'come'} from <b>${esc(r.where)}</b>`).join('. ')}. PolyKit adds ${adds.length === 1 ? 'that repository' : 'those repositories'} to your store.</p>` : ''}
      ${phase !== 'done' && outside ? `<p class="pk-store-warn">${icon('warning', 16)}<span>PolyKit doesn’t check addons that aren’t its own. ${esc(trust)}</span></p>` : ''}
      <div class="pk-store-sheet-foot">${buttons}</div>`, title);
  }

  /**
   * Asks and gets. `wanted`: [{ id, name, repository }]. `tools`: { ask, api, Pages, pickFile, loadOne, reload, restart }.
   * Resolves once the person closes it with { id: 'ready' | 'restart' | 'have' | 'failed' | 'left' }.
   */
  async function get(wanted, reason, { ask, api, Pages, icon, pickFile, loadOne, finish, restart }) {
    let rows = wanted.map((w) => ({ id: w.id, name: w.name || w.id, state: '', wanted: true, now: '' }));
    let phase = 'looking';
    let pageAgain = false;
    let changed = false;
    let wantsRestart = false;
    let sheet = null;
    const draw = () => {
      if (!sheet) return;
      const at = pkRoot.document.activeElement?.getAttributeNames?.().find((n) => n.startsWith('data-many'));
      const key = at && `[${at}="${pkRoot.CSS.escape(pkRoot.document.activeElement.getAttribute(at))}"]`;
      const top = sheet.el.querySelector('.pk-store-many')?.scrollTop || 0;
      sheet.el.innerHTML = html(rows, { reason, phase, logo: Pages.parts.logo, icon, trust: Pages.TRUST, sheet: Pages.sheet });
      sheet.el.querySelector('.pk-store-many').scrollTop = top;
      ((key && sheet.el.querySelector(key)) || sheet.el.querySelector('.btn-primary:not([disabled])') || sheet.el).focus({ preventScroll: true });
    };

    async function one(row, work) {
      row.now = 'getting';
      row.problem = '';
      draw();
      const res = await work().catch((err) => ({ success: false, message: err?.message }));
      if (!res?.success) Object.assign(row, { now: 'failed', problem: res?.message || 'That did not work.' });
      else {
        changed = true;
        row.now = res.live ? 'ready' : 'restart';
        if (res.page === 'reload' || (res.page === 'load' && !(await loadOne(row.id)))) pageAgain = true;
      }
      draw();
    }

    async function getAll() {
      if (phase === 'busy') return;
      phase = 'busy';
      const due = rows.filter((r) => r.state === 'ready' && ((r.wanted && !r.now) || r.now === 'failed'));
      for (const r of due) r.now = 'waiting';
      draw();
      for (const row of due) {
        if (!row.source) {
          const res = await api.add(row.url).catch(() => null);
          if (!res?.success && !res?.id) { Object.assign(row, { now: 'failed', problem: res?.message || 'Its repository could not be reached.' }); draw(); continue; }
          for (const r of rows) if (r.url === row.url) r.source = res.id;
        }
        await one(row, () => api.get(row.source, row.id, false));
      }
      phase = 'done';
      draw();
    }

    const looked = api.lookup(wanted.map(({ id, repository }) => ({ id, repository }))).catch(() => null);
    const closed = ask('', (s) => {
      sheet = s;
      s.stays = () => phase === 'busy';
      s.el.addEventListener('change', (e) => {
        const row = rows.find((r) => r.id === e.target.dataset?.many);
        if (row) { row.wanted = e.target.checked; draw(); }
      });
      s.el.addEventListener('click', async (e) => {
        if (e.target.closest('[data-many-get]')) getAll();
        else if (e.target.closest('[data-many-restart]')) { wantsRestart = true; s.close(true); } else if (e.target.closest('[data-many-close]')) s.close(false);
        else if (e.target.closest('[data-many-file]')) {
          const row = rows.find((r) => r.id === e.target.closest('[data-many-file]').dataset.manyFile);
          const bytes = await pickFile(row);
          if (bytes) await one(row, () => api.installFile(bytes));
        }
      });
      draw();
    });
    const found = await looked;
    rows = rows.map((row) => ({ ...row, ...(found?.[row.id] || { state: 'unknown' }) }));
    phase = 'choose';
    draw();
    await closed;
    if (wantsRestart) restart();
    else if (changed) await finish(pageAgain);
    return Object.fromEntries(rows.map((r) => [r.id, r.state === 'have' ? 'have' : r.now || 'left']));
  }

  pkRoot.PolyKitStoreMany = { get, html, newRepositories };
  if (typeof module !== 'undefined' && module.exports) module.exports = pkRoot.PolyKitStoreMany;
})(typeof window !== 'undefined' ? window : globalThis);
