PolyKitAddons.register('qamus', async (api) => {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const page = api.views.add({
    id: 'qamus', title: 'قاموس',
    icon: '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M13 13H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8zM13 9.5H5A2 2 0 0 0 3 11"/><path d="M6.5 5h4"/></svg>',
    spotlight: [{ label: 'قاموس' }],
    html: `<div class="qamus" dir="rtl" lang="ar">
      <div class="card">
        <div class="section-heading"><span>ابحث عن كلمة</span><span class="pill" data-role="size"></span></div>
        <input class="input" type="search" placeholder="اكتب كلمة بالإنجليزية أو بالعربية…" aria-label="ابحث عن كلمة" dir="auto" />
      </div>
      <div class="qamus-list" data-role="list"></div>
    </div>`,
    onShow: () => page.querySelector('input').focus(),
  });
  const input = page.querySelector('input');
  const list = page.querySelector('[data-role=list]');
  const row = (w) => `<div class="card qamus-word"><bdi lang="en">${esc(w.en)}</bdi><span>${esc(w.ar)}</span><button class="btn btn-sm" data-en="${esc(w.en)}" data-ar="${esc(w.ar)}">احفظها</button></div>`;
  let n = 0;
  async function search() {
    const mine = ++n;
    const found = await api.invoke('find', input.value);
    if (mine === n) list.innerHTML = found.map(row).join('') || (input.value ? '<p class="qamus-none">لم أجد هذه الكلمة.</p>' : '');
  }
  input.addEventListener('input', search);
  async function save(b) {
    const res = await api.invoke('save', { en: b.dataset.en, ar: b.dataset.ar });
    api.toast(res.success ? (res.added ? 'حُفظت في بطاقاتك' : 'هي في بطاقاتك من قبل') : res.message);
  }
  page.addEventListener('click', (e) => { const b = e.target.closest('[data-en]'); if (b) save(b); });
  api.invoke('size').then((k) => { page.querySelector('[data-role=size]').textContent = `${k.toLocaleString('ar')} كلمة`; });

  // The little card under a word. `at` is where the word is: a selection action gets it, the shortcut asks the page.
  async function show(text, at) {
    const word = String(text || '').trim().split(/\s+/)[0]?.replace(/[^\p{L}'-]/gu, '');
    if (!word || !at) return api.toast('ظلّل كلمة أولاً.');
    const w = await api.invoke('exact', word);
    const panel = api.ui.popover({ anchor: at, label: 'قاموس', html: `<div class="qamus-pop" dir="rtl" lang="ar">${w ? `<bdi lang="en">${esc(w.en)}</bdi><b>${esc(w.ar)}</b><button class="btn btn-primary btn-xs" data-en="${esc(w.en)}" data-ar="${esc(w.ar)}">احفظها</button>`
      : `<bdi lang="en">${esc(word)}</bdi><span>ليست في القاموس.</span>`}</div>` });
    panel?.root.querySelector('[data-en]')?.addEventListener('click', async (e) => { await save(e.currentTarget); panel.close(); });
  }

  api.content.addAction({ id: 'translate', label: 'ترجم', on: ['selection'], run: ({ text, at }) => show(text, at) });
  // Anywhere else (a course file, a card, an announcement): the shortcut reads what is selected in the page.
  api.shortcuts.on('selection', () => { const sel = getSelection(); show(sel.toString(), sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null); });

  const seen = new Map();
  api.spotlight.addProvider((q) => {
    const t = q.trim().toLowerCase();
    if (!/^[\p{L}-]{3,}$/u.test(t)) return [];
    // Results must be there at once, and the words live in the main module: the answer comes for the next letter.
    if (!seen.has(t)) { seen.set(t, []); api.invoke('find', t).then((r) => seen.set(t, r)); }
    return seen.get(t).slice(0, 3).map((w) => ({ label: `${w.en}: ${w.ar}`, sub: 'قاموس', searchText: `${w.en} ${w.ar}`, action: () => { api.views.show('qamus'); input.value = w.en; search(); } }));
  });
});
