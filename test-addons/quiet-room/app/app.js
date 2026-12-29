PolyKitAddons.register('quiet-room', async (api) => {
  const S = QuietRoomSound;
  const set = { kind: api.storage.get('kind', 'rain'), volume: api.storage.get('volume', 0.5), focus: api.storage.get('focus', false) };
  const keep = (k, v) => { set[k] = v; api.storage.set(k, v); };
  const icon = '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4.5 10.5a3 3 0 1 1 .6-5.9 3.7 3.7 0 0 1 7 1.3 2.4 2.4 0 0 1-.4 4.6z"/><path d="M5.5 13v1M8 12.5V14M10.5 13v1"/></svg>';

  const button = api.topbar.addButton({
    id: 'sound', label: 'Quiet Room', icon, shortcut: 'toggle',
    description: 'Sound for working. Press for the choices.',
    onClick: () => (pop.classList.contains('hidden') ? open() : pop.classList.add('hidden')),
  });

  const layer = api.overlays.add(`<div class="quiet-room hidden" role="dialog" aria-label="Quiet Room">
    <div class="quiet-room-kinds">${Object.entries(S.KINDS).map(([id, k]) => `<button class="btn btn-sm" data-kind="${id}" aria-pressed="false">${k.label}</button>`).join('')}</div>
    <label>Volume <input type="range" min="0" max="1" step="0.02" value="${set.volume}" aria-label="Volume" /></label>
    <label class="quiet-room-focus"><input type="checkbox" class="toggle-switch" ${set.focus ? 'checked' : ''} /> Play while I focus, stop in breaks</label>
  </div>`);
  const pop = layer.querySelector('.quiet-room') || layer;

  function open() {
    pop.classList.remove('hidden');
    // Under my button. The handle does not give its element, so find it by its hover title.
    const el = document.querySelector('[data-addon-button="quiet-room:sound"], [aria-label="Quiet Room"]:not([role=dialog])');
    const r = el?.getBoundingClientRect();
    pop.style.top = `${(r ? r.bottom : 48) + 8}px`;
    pop.style.left = `${Math.min(r ? r.left : innerWidth, innerWidth - pop.offsetWidth - 12)}px`;
  }
  function show() {
    pop.querySelectorAll('[data-kind]').forEach((b) => { b.classList.toggle('btn-primary', b.dataset.kind === S.playing); b.setAttribute('aria-pressed', String(b.dataset.kind === S.playing)); });
    button.update({ tone: S.playing ? 'accent' : 'neutral', title: S.playing ? `${S.KINDS[S.playing].label} is playing` : 'Quiet Room' });
  }
  const play = (kind) => { keep('kind', kind); S.play(kind, set.volume); show(); };
  const stop = () => { S.stop(); show(); };
  pop.addEventListener('click', (e) => { const b = e.target.closest('[data-kind]'); if (b) (b.dataset.kind === S.playing ? stop() : play(b.dataset.kind)); });
  pop.querySelector('[type=range]').addEventListener('input', (e) => { keep('volume', Number(e.target.value)); S.volume(set.volume); });
  pop.querySelector('[type=checkbox]').addEventListener('change', (e) => keep('focus', e.target.checked));
  document.addEventListener('pointerdown', (e) => { if (!pop.contains(e.target) && !e.target.closest('[aria-label="Quiet Room"]')) pop.classList.add('hidden'); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') pop.classList.add('hidden'); });

  api.shortcuts.on('toggle', () => (S.playing ? stop() : play(set.kind)));
  api.pomodoro.onChange((t, was) => {
    if (!set.focus) return;
    if (t.phase === 'focus' && t.running && !S.playing) play(set.kind);
    if (S.playing && (t.phase !== 'focus' || !t.running)) stop();
  });
});
