// Docs demos for the "coursework" pages. Built on features/help/showcase/stage.js, drawn from the app's own parts.
//
// "vault-search": a course is kept offline from its header button (moodle/offlineButton.js), its files download two
// at a time and file into the course's folders, then Search Course Files… opens Spotlight in files: mode and the
// matching files light up with the words highlighted (the vault hits of spotlight/view.js).
(function attachHelpShowcase_coursework(pkRoot) {
  'use strict';
  const Show = pkRoot.PolyKitHelpShowcase;
  if (!Show) return;

  // ---------------------------------------------------------------- shared bits
  const CURSOR = '<div class="pk-sd-cwk-cursor"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 2.5l15 9.2-6.6 1.4 3.9 7.3-2.6 1.3-3.8-7.4L4 18.6z"/></svg><span class="pk-sd-cwk-ring"></span></div>';
  const SPARKS = (n) => `<div class="pk-sd-cwk-sparks">${'<i></i>'.repeat(n)}</div>`;
  const DOWN_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 11l5 5 5-5M5 21h14"/></svg>';
  const FOLDER_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 6.5a1.5 1.5 0 011.5-1.5h4l2 2.5h8a1.5 1.5 0 011.5 1.5v8.5a1.5 1.5 0 01-1.5 1.5H5a1.5 1.5 0 01-1.5-1.5z"/></svg>';
  const CHECK_ICON = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  /** Where `el` sits on the stage (design px), by its offset chain, so the stage's scale never matters. */
  function stagePos(el, host) {
    let x = 0;
    let y = 0;
    for (let n = el; n && n !== host; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    return { x, y, w: el.offsetWidth, h: el.offsetHeight, cx: x + el.offsetWidth / 2, cy: y + el.offsetHeight / 2 };
  }

  /** The pointer: placed at `p`, pressed and ringing just after each click time. Pure in t. */
  function drawCursor(el, t, p, clicks, opacity) {
    const pressed = clicks.some((c) => t >= c && t < c + 110);
    el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${pressed ? 0.86 : 1})`;
    el.style.opacity = opacity.toFixed(3);
    const ring = el.lastElementChild;
    const since = clicks.map((c) => t - c).find((d) => d >= 0 && d < 380);
    if (since === undefined) {
      ring.style.opacity = '0';
      return;
    }
    const u = since / 380;
    ring.style.opacity = (0.9 * (1 - u)).toFixed(3);
    ring.style.transform = `scale(${(0.3 + 1.1 * u).toFixed(3)})`;
  }

  /** A calm burst of dots around (x, y) that starts at t0. Pure in t. */
  function drawSparks(box, M, t, t0, x, y, radius = 30) {
    const u = M.span(t, t0, t0 + 760);
    const on = u > 0 && u < 1;
    box.style.display = on ? '' : 'none';
    if (!on) return;
    [...box.children].forEach((dot, i, all) => {
      const a = (Math.PI * 2 * i) / all.length + 0.4;
      const r = 6 + radius * M.easeOut(u);
      dot.style.transform = `translate(${(x + Math.cos(a) * r).toFixed(1)}px, ${(y + Math.sin(a) * r).toFixed(1)}px) scale(${(1 - 0.6 * u).toFixed(3)})`;
      dot.style.opacity = Math.sin(Math.PI * u).toFixed(3);
    });
  }

  const typedAt = (text, t, t0, perChar) => (t < t0 ? '' : text.slice(0, Math.min(text.length, Math.floor((t - t0) / perChar) + 1)));

  // ================================================================ vault-search
  Show.define('vault-search', (host, ctx) => {
    const { motion: M } = ctx;
    const esc = ctx.esc || ((s) => String(s));
    const Platform = pkRoot.PolyKitPlatform;
    const fm = Platform && Platform.fileManagerName ? Platform.fileManagerName(ctx.platform) : 'Folder';
    const Icons = pkRoot.PolyKitHelpIcons;

    const T = {
      keep: 1050, dl0: 1350, synced: 5650, toastOff: 7300, menuGo: 5750, menuClick: 6350, menuOpen: 6420,
      pick: 7120, spotIn: 7260, type0: 7750, results: 8700, active: 9600, badge: 9950, end: 11300,
    };
    const QUERY = 'subnet mask';
    const CHAR_MS = 68;
    const SECTIONS = [
      { name: 'Week 1 · Introduction', files: [['PDF', 'Course Outline.pdf'], ['PPTX', 'Lecture 1 OSI Model.pptx']] },
      { name: 'Week 2 · IP Addressing', files: [['PPTX', 'Lecture 2 IPv4.pptx'], ['PDF', 'Lab 2 Packet Tracer.pdf'], ['DOCX', 'IPv4 Quick Reference.docx']] },
      { name: 'Week 3 · Subnetting', files: [['PPTX', 'Lecture 3 Subnetting.pptx'], ['PDF', 'Lab 3 Worksheet.pdf'], ['XLSX', 'Subnet Calculator.xlsx']] },
    ];
    // Two downloads at a time, each pair a little apart, like DownloadManager's polite queue.
    const FILES = SECTIONS.flatMap((s, si) => s.files.map(([ext, name], fi) => ({ ext, name, si, fi })));
    FILES.forEach((f, i) => {
      f.start = T.dl0 + Math.floor(i / 2) * 980 + (i % 2) * 280;
      f.done = f.start + 620 + ((i * 137) % 180);
      f.land = f.done + 520;
    });
    const HITS = [
      ['PPTX', 'Lecture 3 Subnetting.pptx', 'IT6012 · Slide 14', 'A [subnet] [mask] of 255.255.255.192 splits one /24 network into four [subnet]s of 62 hosts each.', 'Week 3 · Subnetting · 6 matches'],
      ['XLSX', 'Subnet Calculator.xlsx', 'IT6012 · Sheet 1', 'Prefix /27 · [subnet] [mask] 255.255.255.224 · 30 usable hosts per [subnet]', 'Week 3 · Subnetting · 3 matches'],
      ['PDF', 'Lab 3 Worksheet.pdf', 'IT6012 · Page 2', 'Task 2: write the [subnet] [mask] for each department LAN in the table below.', 'Week 3 · Subnetting · 2 matches'],
    ];
    const marked = (s) => esc(s).replace(/\[([^\]]+)\]/g, '<mark class="spotlight-mark">$1</mark>');

    host.classList.add('pk-sd-cwk', 'pk-sd-vs');
    host.innerHTML = `
      <div class="pk-sd-cwk-win">
        <div class="pk-sd-cwk-bar"><i></i><i></i><i></i><span>Moodle Hub</span></div>
        <div class="pk-sd-vs-body">
          <div class="course-ws-header pk-sd-vs-head">
            <div class="pk-sd-vs-name"><div class="mono">IT6012</div><b>Network Fundamentals</b></div>
            <div class="pk-sd-vs-actions">
              <span class="btn btn-sm course-offline-btn btn-primary" data-vs="keep"></span>
              <span class="btn btn-sm">Course Notebook</span>
              <span class="btn btn-sm">☆ Star</span>
            </div>
          </div>
          <div class="course-ws-tabs pk-sd-vs-tabs"><span class="btn btn-sm btn-primary">Content &amp; Files</span><span class="btn btn-sm">Forums</span><span class="btn btn-sm">Participants</span></div>
          <div class="pk-sd-vs-cols">
            <div class="pk-sd-vs-files">
              ${SECTIONS.map((s) => `<div class="pk-sd-vs-sec"><div class="pk-sd-vs-sec-name">${esc(s.name)}</div>${s.files.map(([ext, name]) => `
                <div class="pk-sd-vs-file"><span class="spotlight-hit-ext">${esc(ext)}</span><span class="pk-sd-vs-fname">${esc(name)}</span><span class="pk-sd-vs-prog"><i></i></span><span class="pk-sd-vs-ok">${CHECK_ICON}</span></div>`).join('')}</div>`).join('')}
            </div>
            <div class="pk-sd-vs-vault">
              <div class="pk-sd-vs-vhead">${Icons ? Icons.svg('vault', 16) : ''}<b>Offline Vault</b></div>
              <div class="pk-sd-vs-status mono"></div>
              <div class="pk-sd-vs-bar"><i></i></div>
              <div class="pk-sd-vs-root">${FOLDER_ICON}<span>IT6012</span></div>
              ${SECTIONS.map((s) => `<div class="pk-sd-vs-folder">
                <div class="pk-sd-vs-fhead">${FOLDER_ICON}<span>${esc(s.name)}</span><b class="mono">0</b></div>
                <div class="pk-sd-vs-chips">${s.files.map(([ext]) => `<span class="pk-sd-vs-chip">${esc(ext)}</span>`).join('')}</div>
              </div>`).join('')}
            </div>
          </div>
        </div>
        <div class="pk-sd-vs-toast">Offline vault synced (8 new) — 8 total files</div>
      </div>
      <div class="pk-menu pk-sd-vs-menu">
        <span class="pk-menu-item">Sync Now</span>
        <span class="pk-menu-item" data-vs="search">Search Course Files…</span>
        <span class="pk-menu-item">Open in ${esc(fm)}</span>
        <span class="pk-menu-divider"></span>
        <span class="pk-menu-item is-danger">Remove Offline Files</span>
      </div>
      <div class="pk-sd-vs-fly">${FILES.map((f) => `<span class="pk-sd-vs-flyer"><b>${esc(f.ext)}</b>${esc(f.name)}</span>`).join('')}</div>
      <div class="pk-sd-vs-scrim"></div>
      <div class="spotlight-modal pk-sd-vs-spot">
        <div class="spotlight-input-row">
          <svg class="spotlight-search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <div class="pk-sd-vs-q"><span class="pk-sd-vs-pre">in:IT6012 files:</span>&nbsp;<span class="pk-sd-vs-typed"></span><i class="pk-sd-vs-caret"></i></div>
          <span class="pill pill-submitted pk-sd-vs-badge">${CHECK_ICON}Available offline</span>
        </div>
        <div class="spotlight-results pk-sd-vs-results">
          ${HITS.map(([ext, file, loc, snip, meta]) => `
            <div class="master-item spotlight-item is-vault-hit">
              <div class="spotlight-hit-head"><span class="spotlight-hit-ext">${esc(ext)}</span><span class="spotlight-hit-file">${esc(file)}</span><span class="spotlight-hit-loc">${esc(loc)}</span></div>
              <div class="spotlight-hit-snippet">${marked(snip)}</div>
              <div class="spotlight-hit-meta">${esc(meta)}</div>
            </div>`).join('')}
        </div>
      </div>
      ${SPARKS(7)}${SPARKS(8)}
      ${CURSOR}`;

    const $ = (sel) => host.querySelector(sel);
    const $$ = (sel) => [...host.querySelectorAll(sel)];
    const keep = $('[data-vs="keep"]');
    const rows = $$('.pk-sd-vs-file');
    const bars = rows.map((r) => r.querySelector('.pk-sd-vs-prog > i'));
    const flyers = $$('.pk-sd-vs-flyer');
    const folders = $$('.pk-sd-vs-folder');
    const counts = folders.map((f) => f.querySelector('.pk-sd-vs-fhead b'));
    const chips = folders.map((f) => [...f.querySelectorAll('.pk-sd-vs-chip')]);
    const status = $('.pk-sd-vs-status');
    const barFill = $('.pk-sd-vs-bar > i');
    const menu = $('.pk-sd-vs-menu');
    const searchItem = $('[data-vs="search"]');
    const toastEl = $('.pk-sd-vs-toast');
    const scrim = $('.pk-sd-vs-scrim');
    const spot = $('.pk-sd-vs-spot');
    const typedEl = $('.pk-sd-vs-typed');
    const caret = $('.pk-sd-vs-caret');
    const badge = $('.pk-sd-vs-badge');
    const hits = $$('.pk-sd-vs-results .spotlight-item');
    const marks = hits.map((h) => [...h.querySelectorAll('.spotlight-mark')]);
    const [sparkKeep, sparkBadge] = $$('.pk-sd-cwk-sparks');
    const cursorEl = $('.pk-sd-cwk-cursor');

    let geo = null;
    function measure() {
      if (geo && geo.keep.w) return geo;
      const k = stagePos(keep, host);
      menu.style.left = `${k.x}px`;
      menu.style.top = `${k.y + k.h + 6}px`;
      const item = stagePos(searchItem, host);
      geo = {
        keep: k,
        rows: rows.map((r) => stagePos(r, host)),
        folders: folders.map((f) => stagePos(f.querySelector('.pk-sd-vs-fhead'), host)),
        badge: stagePos(badge, host),
        item: { x: item.x + 46, y: item.cy + 2 },
      };
      return geo;
    }

    const shown = { keep: '', status: '', typed: null, menu: null, counts: [] };
    function setKeep(state) {
      if (shown.keep === state) return;
      shown.keep = state;
      keep.classList.toggle('btn-primary', state !== 'synced');
      keep.classList.toggle('is-synced', state === 'synced');
      keep.classList.toggle('is-busy', state === 'syncing');
      keep.innerHTML = state === 'off' ? `${DOWN_ICON}<span>Keep Offline</span>` : state === 'syncing' ? 'Syncing…' : '<span>✓ Kept Offline ▾</span>';
      geo = null; // the button changed size
    }

    function cursorAt(t, g) {
      const start = { x: 600, y: 360 };
      const keepP = { x: g.keep.cx + 6, y: g.keep.cy + 4 };
      const rest = { x: 655, y: 392 };
      if (t < T.keep + 200) return M.mixP(start, keepP, M.easeInOut(M.span(t, 150, T.keep - 60)));
      if (t < T.menuGo) return M.mixP(keepP, rest, M.easeInOut(M.span(t, T.keep + 250, T.keep + 1300)));
      if (t < T.menuClick + 120) return M.mixP(rest, keepP, M.easeInOut(M.span(t, T.menuGo, T.menuClick - 60)));
      if (t < T.pick + 120) return M.mixP(keepP, g.item, M.easeInOut(M.span(t, T.menuOpen + 120, T.pick - 60)));
      return M.mixP(g.item, { x: g.item.x + 40, y: g.item.y + 90 }, M.easeOut(M.span(t, T.pick + 150, T.pick + 900)));
    }

    function frame(t) {
      // The header button: Keep Offline, then Syncing…, then ✓ Kept Offline ▾ (marked open while its menu shows)
      setKeep(t < T.keep ? 'off' : t < T.synced ? 'syncing' : 'synced');
      const g = measure();
      const menuOpen = t >= T.menuOpen && t < T.pick + 60;
      keep.setAttribute('aria-expanded', String(menuOpen));
      const pop = M.spring(t - T.synced, { stiffness: 260, damping: 12 });
      keep.style.transform = t >= T.synced && t < T.synced + 1200 ? `scale(${(0.9 + 0.1 * pop).toFixed(4)})` : '';
      keep.classList.toggle('is-glow', t >= T.synced && t < T.synced + 900);
      drawSparks(sparkKeep, M, t, T.synced, g.keep.cx, g.keep.cy, 40);

      // Each file: a bar while it downloads, a tick when done, and a copy that flies into its folder.
      const perFolder = SECTIONS.map(() => 0);
      FILES.forEach((f, i) => {
        const row = rows[i];
        row.classList.toggle('is-loading', t >= f.start && t < f.done);
        row.classList.toggle('is-done', t >= f.done);
        bars[i].style.width = `${(M.span(t, f.start, f.done) * 100).toFixed(1)}%`;
        const fly = flyers[i];
        const u = M.span(t, f.done, f.land);
        if (u <= 0 || u >= 1) fly.style.opacity = '0';
        else {
          const a = { x: g.rows[i].x + 22, y: g.rows[i].cy };
          const b = { x: g.folders[f.si].x + 10, y: g.folders[f.si].cy };
          const c = { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 46 };
          const q = M.quad(a, c, b, M.easeInOut(u));
          fly.style.opacity = Math.min(1, u * 10, (1 - u) * 8).toFixed(3);
          fly.style.transform = `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px) translateY(-50%) scale(${(1 - 0.45 * u).toFixed(3)})`;
        }
        const chip = chips[f.si][f.fi];
        const k = t >= f.land ? Math.max(0, M.spring(t - f.land, { stiffness: 280, damping: 13 })) : 0;
        chip.style.opacity = t >= f.land ? '1' : '0';
        chip.style.transform = `scale(${k.toFixed(4)})`;
        if (t >= f.land) perFolder[f.si] += 1;
      });
      const landed = perFolder.reduce((a, b) => a + b, 0);
      folders.forEach((el, si) => {
        el.classList.toggle('is-bump', FILES.some((f) => f.si === si && t >= f.land && t < f.land + 420));
        el.classList.toggle('has-files', perFolder[si] > 0);
        if (shown.counts[si] !== perFolder[si]) { shown.counts[si] = perFolder[si]; counts[si].textContent = String(perFolder[si]); }
      });

      // The vault's own line, worded as the button's hover card words it
      const s = t < T.keep ? 'Not saved on this computer yet'
        : t < T.synced ? `Downloading 2 at a time · ${landed} of ${FILES.length}`
          : `${FILES.length} files · 14.6 MB saved`;
      if (shown.status !== s) { shown.status = s; status.textContent = s; }
      status.classList.toggle('is-done', t >= T.synced);
      barFill.style.width = `${((landed / FILES.length) * 100).toFixed(1)}%`;
      barFill.parentElement.classList.toggle('is-done', t >= T.synced);

      // The toast after the sync
      const toastIn = M.easeOut(M.span(t, T.synced + 80, T.synced + 380)) * (1 - M.span(t, T.toastOff - 250, T.toastOff));
      toastEl.style.opacity = toastIn.toFixed(3);
      toastEl.style.transform = `translateY(${(10 * (1 - toastIn)).toFixed(1)}px)`;

      // The Offline files menu
      if (shown.menu !== menuOpen) { shown.menu = menuOpen; menu.classList.toggle('is-on', menuOpen); }
      searchItem.classList.toggle('is-hot', t >= T.pick - 380 && t < T.pick + 60);

      // Spotlight, opened in files: mode for this course, and the words typed
      const sIn = M.easeOut(M.span(t, T.spotIn, T.spotIn + 220));
      scrim.style.opacity = sIn.toFixed(3);
      spot.style.opacity = sIn.toFixed(3);
      spot.style.transform = `translateX(-50%) scale(${(0.97 + 0.03 * sIn).toFixed(4)})`;
      spot.style.visibility = t >= T.spotIn ? '' : 'hidden';
      const text = typedAt(QUERY, t, T.type0, CHAR_MS);
      if (shown.typed !== text) { shown.typed = text; typedEl.textContent = text; }
      const typing = t >= T.type0 && t < T.type0 + QUERY.length * CHAR_MS + 120;
      caret.style.opacity = typing || Math.floor(t / 530) % 2 === 0 ? '1' : '0';

      // Results arrive, their words light up, the first is chosen, and all of it is on this computer.
      hits.forEach((h, i) => {
        const at = T.results + i * 170;
        const u = M.easeOut(M.span(t, at, at + 320));
        h.style.display = t >= at ? '' : 'none'; // Spotlight grows as results arrive
        h.style.opacity = u.toFixed(3);
        h.style.transform = `translateY(${(10 * (1 - u)).toFixed(1)}px)`;
        h.classList.toggle('spotlight-active', t >= T.active && i === 0);
        marks[i].forEach((m, j) => {
          const litAt = at + 260 + j * 120;
          m.classList.toggle('is-lit', t >= litAt);
          m.classList.toggle('is-glow', t >= litAt && t < litAt + 700);
        });
      });
      const b = t >= T.badge ? M.spring(t - T.badge, { stiffness: 230, damping: 12 }) : 0;
      badge.style.opacity = M.clamp01(b * 1.5).toFixed(3);
      badge.style.transform = `scale(${(0.6 + 0.4 * b).toFixed(4)})`;
      drawSparks(sparkBadge, M, t, T.badge + 60, g.badge.cx, g.badge.cy, 40);

      // The pointer, put away while typing
      const op = M.clamp01(t / 300) * (1 - M.span(t, T.pick + 450, T.pick + 900));
      drawCursor(cursorEl, t, cursorAt(t, g), [T.keep, T.menuClick, T.pick], op);
    }

    function reset() {
      geo = null;
      Object.assign(shown, { keep: '', status: '', typed: null, menu: null, counts: [] });
    }

    return { duration: T.end, poster: T.badge + 900, frame, reset, destroy() {} };
  });
})(typeof window !== 'undefined' ? window : globalThis);
