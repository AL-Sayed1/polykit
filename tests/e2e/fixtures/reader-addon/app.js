// Test addon renderer script: hands its api to the test.
window.PolyKitAddons.register('reader-demo', (api) => {
  window.__readerDemo = api;
});
