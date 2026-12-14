// Runs synchronously in <head> (before first paint) to restore sidebar width / collapsed state without a flash.
// Lives in its own file so the page can ship a strict Content-Security-Policy (script-src 'self', no inline scripts).
(function () {
  try {
    var collapsed = localStorage.getItem('polykit_sidebar_collapsed') === '1';
    var w = parseInt(localStorage.getItem('polykit_sidebar_width') || '244', 10);
    if (Number.isFinite(w) && w >= 190 && w <= 340) {
      document.documentElement.style.setProperty('--sidebar-width', w + 'px');
    }
    if (collapsed) {
      document.documentElement.dataset.sidebarInitCollapsed = '1';
    }
  } catch (e) {}
})();
