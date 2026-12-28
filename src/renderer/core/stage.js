// The stage (UMD): one layer over the whole window for something that wants all of it, such as a game, a focus
// mode or a slideshow. It opens over a dimmed page, or fills the screen (the window goes full screen too). While it is
// open PolyKit's own keyboard shortcuts wait, Escape and a click beside it ask the owner before closing, and focus
// comes back to where it was. Only one stage is open at a time; opening another closes the first. Addons reach it
// through api.stage (core/addons.js).
(function attachPolyKitStage(global) {
  'use strict';

  let current = null;
  let closeCurrent = null; // its close(reason): the handle's own close() always says 'closed'
  // Closing PolyKit's window is quitting, though it stays in the tray: a game does not play on in there.
  // A full quit takes the page away, so its owner is told first and can still save.
  const quit = () => { if (current) closeCurrent('window'); };
  global.PolyKitWindowShown?.onClosed(quit);
  global.addEventListener?.('pagehide', quit);

  /**
   * Opens a stage. opts: { owner, label, content: Node, className?, fullScreen?, onClose?(reason),
   * onDismiss?(reason) -> false keeps it open, onFullScreenChange?(on) }. Returns its handle.
   */
  function open(opts = {}) {
    const doc = global.document;
    if (!doc?.body) return null;
    if (current) closeCurrent('replaced');
    const polykit = global.polykit;
    const stage = doc.createElement('div');
    stage.className = 'pk-stage';
    if (opts.owner) stage.dataset.addon = String(opts.owner);
    stage.setAttribute('role', 'dialog');
    stage.setAttribute('aria-modal', 'true');
    stage.setAttribute('aria-label', String(opts.label || 'Stage').slice(0, 80));
    const body = doc.createElement('div');
    body.className = `pk-stage-body${opts.className ? ` ${String(opts.className)}` : ''}`;
    body.tabIndex = -1;
    if (opts.content) body.appendChild(opts.content);
    stage.appendChild(body);

    const returnFocus = doc.activeElement;
    let full = false;
    let ownsWindow = false; // this stage asked for a full-screen window, so it gives it back (ipc/window.js)
    let closed = false;
    let offNative = null;

    const tell = (fn, ...args) => {
      if (typeof fn !== 'function') return undefined;
      try {
        return fn(...args);
      } catch (err) {
        console.error(`[stage] ${opts.owner || 'stage'}:`, err);
        return undefined;
      }
    };

    function apply(on) {
      full = Boolean(on);
      stage.classList.toggle('is-full-screen', full);
      doc.body.classList.toggle('pk-stage-full-screen', full);
    }

    /** Fills the screen (true) or goes back to a layer over the page. Returns the new state. */
    function setFullScreen(on) {
      if (closed) return false;
      const next = Boolean(on);
      if (next === full) return full;
      apply(next);
      if (polykit?.window?.setFullscreen) {
        if (next) {
          ownsWindow = true;
          Promise.resolve(polykit.window.setFullscreen(true)).catch(() => {});
        } else if (ownsWindow) {
          ownsWindow = false;
          Promise.resolve(polykit.window.setFullscreen(false)).catch(() => {});
        }
      } else if (next && doc.documentElement.requestFullscreen) {
        ownsWindow = true;
        doc.documentElement.requestFullscreen().catch(() => {});
      } else if (!next && ownsWindow && doc.fullscreenElement && doc.exitFullscreen) {
        ownsWindow = false;
        doc.exitFullscreen().catch(() => {});
      }
      tell(opts.onFullScreenChange, full);
      return full;
    }

    // The window left full screen some other way (the system's own key or button): the stage follows it.
    function nativeChanged(isFs) {
      if (closed || isFs || !full) return;
      ownsWindow = false;
      apply(false);
      tell(opts.onFullScreenChange, false);
    }
    if (polykit?.window?.onFullscreenChanged) {
      const off = polykit.window.onFullscreenChanged(nativeChanged);
      offNative = typeof off === 'function' ? off : null;
    }
    const onDocFs = () => nativeChanged(Boolean(doc.fullscreenElement));
    doc.addEventListener('fullscreenchange', onDocFs);

    function close(reason = 'closed') {
      if (closed) return;
      closed = true;
      doc.removeEventListener('keydown', onKey, true);
      doc.removeEventListener('fullscreenchange', onDocFs);
      offNative?.();
      if (full && ownsWindow) {
        if (polykit?.window?.setFullscreen) Promise.resolve(polykit.window.setFullscreen(false)).catch(() => {});
        else if (doc.fullscreenElement && doc.exitFullscreen) doc.exitFullscreen().catch(() => {});
      }
      doc.body.classList.remove('pk-stage-open', 'pk-stage-full-screen');
      stage.remove();
      if (current === handle) current = null;
      if (returnFocus && typeof returnFocus.focus === 'function' && returnFocus.isConnected) returnFocus.focus();
      tell(opts.onClose, reason);
    }

    // Escape or a click beside it closes the stage unless its owner says no (a game would pause instead).
    function dismiss(reason) {
      if (tell(opts.onDismiss, reason) === false) return;
      close(reason);
    }
    function onKey(e) {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (!stage.contains(e.target) && e.target !== doc.body) return;
      if (doc.getElementById('study-image-zoom-modal')) return; // a question's picture is open over the stage: Escape closes that first
      // The owner kept it open: the key goes on to the owner's own handlers (a game pauses).
      if (tell(opts.onDismiss, 'escape') === false) return;
      e.preventDefault();
      e.stopPropagation();
      close('escape');
    }
    doc.addEventListener('keydown', onKey, true);
    stage.addEventListener('pointerdown', (e) => {
      if (e.target === stage && !full) dismiss('outside');
    });

    const handle = Object.freeze({
      element: body,
      close: () => close('closed'),
      setFullScreen,
      isFullScreen: () => full,
      isOpen: () => !closed,
    });
    current = handle;
    closeCurrent = close;
    doc.body.classList.add('pk-stage-open');
    // Inside the overlay slot when the page has one, so an addon's removal takes its stage with it.
    (doc.getElementById('addon-overlays-slot') || doc.body).appendChild(stage);
    if (opts.fullScreen) setFullScreen(true);
    body.focus({ preventScroll: true });
    return handle;
  }

  const api = {
    open,
    /** True while a stage is open: PolyKit's shortcuts wait. */
    isOpen: () => Boolean(current?.isOpen()),
    /** Closes the open stage, if any (for example before PolyKit opens a page itself). */
    close: () => current?.close(),
  };
  global.PolyKitStage = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
