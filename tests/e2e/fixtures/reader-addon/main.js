// Test addon main module: one file source on the site the test serves.
const { origin } = require('./site.json');

exports.activate = (api) => {
  api.fileSources.register({
    id: 'reader-demo',
    label: 'Reader Demo',
    isAuthenticated: () => true,
    allowedOrigin: () => origin,
    buildDownloadRequest: ({ fileurl }) => ({ url: fileurl, headers: { Authorization: 'Bearer synthetic' } }),
  });
};
