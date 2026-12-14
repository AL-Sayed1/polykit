// Try-it sandboxes for the docs: small live copies of a feature that the reader can touch (flip a card, resize a
// widget, run a short timer). Unlike the demos in showcase/, nothing plays by itself and nothing loops. Each sandbox
// is built from the app's own look, keeps its state to itself and never changes the reader's real data.
//
// A sandbox registers a factory: PolyKitHelpSandbox.define(id, (host, ctx) => ({ destroy() })). `host` is an empty
// element inside the page; the factory fills it and wires its own events, and destroy() removes timers and listeners.
//
// mount() draws a small frame around the sandbox: a "Try it" tag, a hint line and a Reset button. Reset destroys the
// sandbox and builds it again from scratch, so a sandbox needs no reset code of its own. Besides the page's ctx, a
// factory gets:
//   ctx.signal                                 aborted on destroy (pass it to addEventListener)
//   ctx.timeout(fn, ms), ctx.raf(fn), ctx.clear(id)   timers that end with the sandbox
//   ctx.hint(text)                             sets the hint line (plain text)
//   ctx.reducedMotion()                        true when the reader asked for less motion
//   ctx.key(accel)                             an OS-aware key label ('Shift' reads ⇧ on macOS)
(function attachPolyKitHelpSandbox(pkRoot) {
  'use strict';
  const factories = Object.create(null);

  function define(id, factory) {
    factories[id] = factory;
  }
  const has = (id) => Boolean(factories[id]);
  const ids = () => Object.keys(factories);

  const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const HAND = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 11V5.5a1.5 1.5 0 013 0V11M12 10.5V4.5a1.5 1.5 0 013 0v6M15 10.5V7a1.5 1.5 0 013 0v7a7 7 0 01-7 7h-.6a6 6 0 01-4.8-2.4L3.3 15.4a1.6 1.6 0 012.4-2.1L9 16V8.5a1.5 1.5 0 013 0"/></svg>';
  const RESET = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 108-8 8.2 8.2 0 00-6 2.7"/><path d="M4 3.5v4.5h4.5"/></svg>';

  /** The timers and listeners of one sandbox build; end() stops them all. */
  function lifetime() {
    const abort = typeof AbortController === 'function' ? new AbortController() : null;
    const timeouts = new Set();
    const frames = new Set();
    return {
      signal: abort?.signal,
      timeout(fn, ms) {
        const id = setTimeout(() => { timeouts.delete(id); fn(); }, ms);
        timeouts.add(id);
        return id;
      },
      raf(fn) {
        const id = requestAnimationFrame((t) => { frames.delete(id); fn(t); });
        frames.add(id);
        return id;
      },
      clear(id) {
        if (timeouts.delete(id)) clearTimeout(id);
        if (frames.delete(id)) cancelAnimationFrame(id);
      },
      end() {
        abort?.abort();
        timeouts.forEach((id) => clearTimeout(id));
        frames.forEach((id) => cancelAnimationFrame(id));
        timeouts.clear();
        frames.clear();
      },
    };
  }

  /** Fills `host` with sandbox `id`. Returns a controller with destroy() and reset(), or null when the id is unknown. */
  function mount(id, host, ctx = {}) {
    const factory = factories[id];
    if (!factory || !host) return null;
    host.classList.add('pk-try');
    host.innerHTML = `
      <div class="pk-try-bar">
        <span class="pk-try-tag">${HAND}<span>Try it</span></span>
        <span class="pk-try-hint" aria-live="polite"></span>
        <button type="button" class="pk-try-reset" title="Start this example again">${RESET}<span>Reset</span></button>
      </div>
      <div class="pk-try-body"></div>`;
    const body = host.querySelector('.pk-try-body');
    const hintEl = host.querySelector('.pk-try-hint');
    const resetBtn = host.querySelector('.pk-try-reset');
    const Platform = pkRoot.PolyKitPlatform;
    const key = (accel) => (Platform?.formatShortcut ? Platform.formatShortcut(accel, ctx.platform || 'win32') : accel);

    let inst = null;
    let life = null;
    function build() {
      life = lifetime();
      body.innerHTML = '';
      hintEl.textContent = '';
      try {
        inst = factory(body, {
          ...ctx,
          reducedMotion,
          key,
          signal: life.signal,
          timeout: life.timeout,
          raf: life.raf,
          clear: life.clear,
          hint: (text) => { const s = String(text || ''); if (hintEl.textContent !== s) hintEl.textContent = s; },
        }) || {};
      } catch (err) {
        inst = {};
        body.innerHTML = '';
        pkRoot.console?.error?.('[help sandbox]', id, err);
      }
    }
    function teardown() {
      try { inst?.destroy?.(); } catch (_) { /* a sandbox that fails to clean up must not break the page */ }
      life?.end();
      inst = null;
    }
    function reset() {
      teardown();
      build();
      // A short fade tells the reader that it started over.
      host.classList.remove('is-fresh');
      void host.offsetWidth;
      host.classList.add('is-fresh');
    }
    resetBtn.addEventListener('click', reset);
    build();

    return {
      reset,
      destroy() {
        resetBtn.removeEventListener('click', reset);
        teardown();
        host.innerHTML = '';
        host.classList.remove('pk-try', 'is-fresh');
      },
    };
  }

  pkRoot.PolyKitHelpSandbox = { define, has, ids, mount, reducedMotion };
})(typeof window !== 'undefined' ? window : globalThis);
