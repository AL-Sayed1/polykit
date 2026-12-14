// Runs right after <div id="app-shell"> opens: applies the collapsed-sidebar class decided by boot/theme.js.
if (document.documentElement.dataset.sidebarInitCollapsed === '1') {
  document.getElementById('app-shell').classList.add('sidebar-collapsed');
}
