/* PolyKit website: what every page shares. The theme, the menus, the keys shown for your computer, copy buttons. */
(() => {
  'use strict';
  const root = document.documentElement;
  root.classList.add('js');

  // ---------------------------------------------------------------- theme: saved choice, else the computer's
  const THEME_KEY = 'pk-site-theme';
  const saved = (() => { try { return localStorage.getItem(THEME_KEY); } catch { return null; } })();
  const prefersLight = window.matchMedia('(prefers-color-scheme: light)');
  const applyTheme = (t) => {
    root.dataset.theme = t;
    document.querySelectorAll('[data-theme-toggle]').forEach((b) => {
      const next = t === 'dark' ? 'light' : 'dark';
      b.setAttribute('aria-label', `Switch to ${next} theme`);
      b.title = `Switch to ${next} theme`;
    });
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = t === 'dark' ? '#141210' : '#F6F2EB';
  };
  applyTheme(saved || (prefersLight.matches ? 'light' : 'dark'));
  prefersLight.addEventListener?.('change', (e) => {
    let s = null;
    try { s = localStorage.getItem(THEME_KEY); } catch { /* private mode */ }
    if (!s) applyTheme(e.matches ? 'light' : 'dark');
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('[data-theme-toggle]')) return;
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    try { localStorage.setItem(THEME_KEY, next); } catch { /* private mode */ }
  });

  // ---------------------------------------------------------------- the Features menu
  const megaBtn = document.querySelector('[data-mega]');
  const megaItem = megaBtn?.closest('.has-mega');
  let megaTimer = 0;
  const setMega = (on) => {
    if (!megaItem) return;
    clearTimeout(megaTimer);
    megaItem.classList.toggle('is-open', on);
    megaBtn.setAttribute('aria-expanded', String(on));
  };
  if (megaItem) {
    const hover = window.matchMedia('(hover: hover) and (pointer: fine)');
    megaBtn.addEventListener('click', () => setMega(!megaItem.classList.contains('is-open')));
    megaItem.addEventListener('pointerenter', () => { if (hover.matches) setMega(true); });
    megaItem.addEventListener('pointerleave', () => {
      if (!hover.matches) return;
      megaTimer = setTimeout(() => setMega(false), 160);
    });
    megaItem.addEventListener('focusout', (e) => { if (!megaItem.contains(e.relatedTarget)) setMega(false); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && megaItem.classList.contains('is-open')) {
        setMega(false);
        megaBtn.focus();
      }
    });
    document.addEventListener('click', (e) => { if (!megaItem.contains(e.target)) setMega(false); });
  }

  // ---------------------------------------------------------------- the phone menu
  const menuBtn = document.querySelector('[data-menu]');
  const phoneMenu = document.getElementById('phone-menu');
  const setMenu = (on) => {
    if (!menuBtn || !phoneMenu) return;
    phoneMenu.hidden = !on;
    menuBtn.setAttribute('aria-expanded', String(on));
    menuBtn.setAttribute('aria-label', on ? 'Close the menu' : 'Open the menu');
    document.body.style.overflow = on ? 'hidden' : '';
  };
  menuBtn?.addEventListener('click', () => setMenu(phoneMenu.hidden));
  phoneMenu?.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && phoneMenu && !phoneMenu.hidden) {
      setMenu(false);
      menuBtn.focus();
    }
  });
  window.matchMedia('(min-width: 1024px)').addEventListener?.('change', (e) => { if (e.matches) setMenu(false); });

  // ---------------------------------------------------------------- your computer: keys and downloads
  const OS_KEY = 'pk-site-os';
  const guessOs = () => {
    const p = (navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || '').toLowerCase();
    if (/mac|iphone|ipad/.test(p)) return 'mac';
    if (/linux|x11|cros/.test(p) && !/android/.test(p)) return 'linux';
    if (/win/.test(p)) return 'win';
    return 'other';
  };
  const device = guessOs();
  const keyOs = () => {
    let s = null;
    try { s = localStorage.getItem(OS_KEY); } catch { /* private mode */ }
    return s === 'mac' || s === 'win' ? s : (device === 'mac' ? 'mac' : 'win');
  };
  const applyKeys = (os) => {
    root.dataset.os = os;
    document.querySelectorAll('kbd[data-win][data-mac]').forEach((k) => { k.textContent = os === 'mac' ? k.dataset.mac : k.dataset.win; });
    document.querySelectorAll('[data-set-os]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.setOs === os)));
  };
  applyKeys(keyOs());
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-set-os]');
    if (!b) return;
    try { localStorage.setItem(OS_KEY, b.dataset.setOs); } catch { /* private mode */ }
    applyKeys(b.dataset.setOs);
  });

  // ---------------------------------------------------------------- a small note at the bottom of the page
  let toastEl = null;
  let toastTimer = 0;
  const toast = (text) => {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'site-toast';
      toastEl.setAttribute('role', 'status');
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = text;
    toastEl.classList.add('is-in');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-in'), 1800);
  };

  // ---------------------------------------------------------------- copy buttons
  const copy = (text) => {
    if (!text) return;
    const done = () => toast('Copied');
    const fail = () => toast('Your browser did not let the page copy. Select the text instead.');
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, fail);
    else fail();
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-copy], [data-doc-copy]');
    if (!b) return;
    copy(b.hasAttribute('data-copy') ? b.dataset.copy : b.closest('.pk-doc-code')?.querySelector('pre')?.textContent);
  });

  window.PolyKitSite = { device, keyOs, toast, reducedMotion: () => window.matchMedia('(prefers-reduced-motion: reduce)').matches };
})();
