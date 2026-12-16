'use strict';

// The PolyKit that first had each addon API member, for those older than 3.1.0 (read from the release tags).
// A member not listed here came in the version apiCatalog.js gives it.
const EARLIER = {
  '3.0.0': [
    'api.id', 'api.manifest', 'api.dir', 'api.dataDir', 'api.appVersion', 'api.log.info', 'api.log.warn', 'api.log.error', 'api.ipc.handle', 'api.emit',
    'api.settings.get', 'api.settings.set', 'api.onSignOut', 'api.updates.status', 'api.updates.check', 'api.updates.onStatus', 'api.secrets.get',
    'api.secrets.set', 'api.secrets.clear', 'api.moodle', 'api.moodle.siteUrl', 'api.moodle.signedIn', 'api.moodle.userId', 'api.moodle.fileUrl',
    'api.moodle.upload', 'api.moodle.download', 'api.moodle.provide', 'api.moodle.providers', 'api.completeMoodleLogin', 'api.study.typeId', 'api.study.decks',
    'api.study.deck', 'api.study.registerMoodleParser', 'api.notify', 'api.menu.add', 'api.electron', 'api.tasks.list', 'api.store.getUserDataDir', 'api.name',
    'api.version', 'api.toast', 'api.invoke', 'api.on', 'api.views.add', 'api.views.show', 'api.shortcuts.on', 'api.shortcuts.keys', 'api.shortcuts.label',
    'api.shortcuts.onChange', 'api.moodleHub.addTab', 'api.moodleHub.show', 'api.calendar.addLayer', 'api.calendar.refresh', 'api.tasks.addAction',
    'api.overlays.add', 'api.widgets.register', 'api.help.addPages', 'api.help.addSections', 'api.help.addShowMe', 'api.settings.addRow',
    'api.settings.addSection', 'api.themes.register', 'api.themes.use', 'api.themes.current', 'api.notice', 'api.study.registerQuestionType',
    'api.login.registerProvider', 'api.spotlight.addProvider', 'api.brand.set', 'api.links.add', 'api.status.add', 'api.status.refresh', 'api.sync.register',
    'api.sync.onHydrate', 'api.sync.run', 'api.schedule.get', 'api.schedule.set', 'api.render', 'api.window', 'api.themes', 'api.kip.addLines', 'opts.server',
    'opts.z', 'opts.addon', 'opts.tasks.list', 'opts.study.decks', 'opts.study.deck', 'opts.registerTool', 'opts.describeActions', 'opts.annotations',
  ],
  '3.0.1': [
    'api.widgets.addStat', 'api.widgets.addUpNextAction',
  ],
  '3.0.3': [
    'api.data.readJson', 'api.data.writeJson', 'api.data.deleteFile', 'api.html.parse', 'api.store.legacyConfig', 'api.store.clearLegacyConfig', 'api.ui.confirm',
    'api.storage.get', 'api.storage.set', 'api.storage.remove', 'api.storage.keys', 'api.storage.clear', 'api.widgets.registerScope', 'api.help.registerShowcase',
    'api.settings.onShow', 'api.kip.addSignal', 'api.mcp.addToolCard', 'api.schedule.decorateCourse', 'api.storage', 'opts.data.dir', 'opts.data.readJson',
    'opts.data.writeJson', 'opts.data.deleteFile', 'opts.polykit.list', 'opts.polykit.call', 'opts.html.parse',
  ],
};

module.exports = new Map(Object.entries(EARLIER).flatMap(([version, paths]) => paths.map((p) => [p, version])));
