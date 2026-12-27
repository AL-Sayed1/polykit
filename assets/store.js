/* PolyKit website, store.html: opens the Store app on Windows, and the Store's web page anywhere else. */
(() => {
  'use strict';
  const onWindows = window.PolyKitSite?.device === 'win';
  const link = document.querySelector(onWindows ? '[data-store-app]' : '[data-store-web]');
  if (onWindows) window.location.href = link.href;
  else window.location.replace(link.href);
})();
