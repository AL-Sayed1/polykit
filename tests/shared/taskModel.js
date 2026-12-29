// The Tasks feature as other renderer features see it (appCtx.features.tasks), on the real task model.
const path = require('node:path');

const load = (rel) => require(path.join(__dirname, '../../src/renderer', rel));

function tasksFeature({ state = {}, polykit = {}, toast = () => {} } = {}) {
  return { model: load('features/tasks/model.js').create({ appApi: { state, polykit, toast }, onChanged() {} }) };
}

module.exports = { tasksFeature };
