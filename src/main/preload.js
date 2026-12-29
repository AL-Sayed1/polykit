const { contextBridge, ipcRenderer } = require('electron');

// Every addon that listens to its main module adds one: many addons are not a leak.
ipcRenderer.setMaxListeners?.(0);

function subscribe(channel, callback) {
  if (typeof callback !== 'function') return () => {};
  const handler = (_, data) => callback(data);
  ipcRenderer.on(channel, handler);
  return () => {
    if (typeof ipcRenderer.removeListener === 'function') {
      ipcRenderer.removeListener(channel, handler);
    }
  };
}

contextBridge.exposeInMainWorld('polykit', {
  platform: process.platform,

  // Window controls (used for custom macOS traffic lights on Windows/Linux)
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    setFullscreen: (enabled) => ipcRenderer.invoke('window:setFullscreen', Boolean(enabled)),
    isShown: () => ipcRenderer.invoke('window:isShown'),
    onShownChanged: (cb) => subscribe('window:shownChanged', cb),
    onClosedToTray: (cb) => subscribe('window:closedToTray', cb),
    onFullscreenChanged: (cb) => subscribe('window:fullscreenChanged', cb),
    getZoom: () => ipcRenderer.invoke('window:getZoom'),
    setZoom: (factor) => ipcRenderer.invoke('window:setZoom', factor),
    onZoomChanged: (cb) => subscribe('window:zoomChanged', cb),
    onWordAdded: (cb) => subscribe('window:wordAdded', cb),
    forgetWord: (word) => ipcRenderer.invoke('window:forgetWord', word),
    close: () => ipcRenderer.invoke('window:close'),
    openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  },

  // Settings & Storage Paths
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    save: (partial) => ipcRenderer.invoke('settings:save', partial),
    onChanged: (cb) => subscribe('settings:changed', cb),
    clearCredentials: (target = 'all') => ipcRenderer.invoke('settings:clearCredentials', target),
    getPaths: () => ipcRenderer.invoke('settings:getPaths'),
    getAutostart: () => ipcRenderer.invoke('settings:getAutostart'),
    openStartupApps: () => ipcRenderer.invoke('settings:openStartupApps'),
    setAutostart: (enabled) => ipcRenderer.invoke('settings:setAutostart', Boolean(enabled)),
    reset: (scope) => ipcRenderer.invoke('settings:reset', String(scope || '')),
    about: () => ipcRenderer.invoke('app:about'),
    showDataFolder: () => ipcRenderer.invoke('app:showDataFolder'),
    restart: ({ addonsOff = false } = {}) => ipcRenderer.invoke('app:restart', { addonsOff: Boolean(addonsOff) }),
  },

  // Update checks against PolyKit's GitHub releases (src/main/updates.js)
  updates: {
    status: () => ipcRenderer.invoke('updates:status'),
    check: () => ipcRenderer.invoke('updates:check'),
    install: () => ipcRenderer.invoke('updates:install'),
    openDownload: () => ipcRenderer.invoke('updates:open'),
    onStatus: (cb) => subscribe('updates:status', cb),
  },

  // Persistent Dark / Light Theme
  theme: {
    get: () => ipcRenderer.invoke('theme:get'),
    set: (theme) => ipcRenderer.invoke('theme:set', theme),
    onChange: (cb) => subscribe('theme:changed', cb),
  },

  // The choices this page keeps itself, for addons that carry them elsewhere (core/pagePreferences.js)
  preferences: {
    page: (said) => ipcRenderer.invoke('preferences:page', said),
    onTake: (cb) => subscribe('preferences:take', cb),
  },

  // Class timetable (set up by hand in Settings, or synced by an addon)
  schedule: {
    get: () => ipcRenderer.invoke('schedule:get'),
    save: (data) => ipcRenderer.invoke('schedule:save', data),
    onChanged: (cb) => subscribe('schedule:changed', cb),
  },

  // Addons (see src/main/addonHost.js)
  links: {
    ready: () => ipcRenderer.invoke('links:ready'),
    answer: (token, ok, always) => ipcRenderer.invoke('links:answer', String(token), Boolean(ok), Boolean(always)),
    onLink: (cb) => subscribe('links:open', cb),
  },
  backup: {
    export: ({ password = '' } = {}) => ipcRenderer.invoke('backup:export', { password: String(password) }),
    pick: () => ipcRenderer.invoke('backup:pick'),
    inspect: ({ password = '' } = {}) => ipcRenderer.invoke('backup:inspect', { password: String(password) }),
    apply: () => ipcRenderer.invoke('backup:apply'),
    discard: () => ipcRenderer.invoke('backup:discard'),
    onStaged: (cb) => subscribe('backup:staged', cb),
  },
  addons: {
    list: () => ipcRenderer.invoke('addons:list'),
    describe: (bytes) => ipcRenderer.invoke('addons:describe', bytes),
    cancelRemove: (id) => ipcRenderer.invoke('addons:cancelRemove', id),
    revokeLinks: (id) => ipcRenderer.invoke('addons:revokeLinks', String(id)),
    restart: () => ipcRenderer.invoke('addons:restart'),
    /** `only`: the page runs already and starts this one addon, so nothing changes for the others. */
    rendererList: (windowName = '', only = '') => ipcRenderer.invoke('addons:renderer', String(windowName || ''), String(only || '')),
    invoke: (id, name, args = []) => ipcRenderer.invoke('addons:invoke', String(id), String(name), Array.isArray(args) ? args : []),
    content: (id, group, method, args = []) => ipcRenderer.invoke('addons:content', String(id), String(group), String(method), Array.isArray(args) ? args : []),
    onChange: (cb) => subscribe('addons:change', cb),
    transfers: () => ipcRenderer.invoke('addons:transfers'),
    onTransfers: (cb) => subscribe('addons:transfers-changed', cb),
    runImport: (id, name, target) => ipcRenderer.invoke('addons:runImport', String(id), String(name), target),
    runExport: (id, name, ids) => ipcRenderer.invoke('addons:runExport', String(id), String(name), Array.isArray(ids) ? ids : []),
    onContentProblems: (cb) => subscribe('content:problems', cb),
    onEvent: (cb) => subscribe('addons:event', cb),
    /** Something of an addon fills the window now, or no longer. */
    inUse: (id, open) => ipcRenderer.invoke('addons:inUse', String(id), Boolean(open)),
    /** The addon's page scripts hear of new storage, so it need not wait. */
    storagePlaced: (placed) => ipcRenderer.invoke('addons:storagePlaced', placed),
    takesStorage: (id) => ipcRenderer.invoke('addons:takesStorage', String(id)),
    onStorageArrived: (cb) => subscribe('addons:storage-arrived', cb),
    onLoadData: (cb) => subscribe('addons:load-data', cb),
  },

  // The addon store (see src/main/addonStore.js). Changes answer { success, live, page }: `page` is 'load', 'reload' or ''.
  addonStore: {
    state: (refresh = '') => ipcRenderer.invoke('addonStore:state', refresh),
    preview: (link) => ipcRenderer.invoke('addonStore:preview', String(link)),
    add: (link) => ipcRenderer.invoke('addonStore:add', String(link)),
    remove: (source, addons = false) => ipcRenderer.invoke('addonStore:remove', String(source), Boolean(addons)),
    setAuto: (source, on) => ipcRenderer.invoke('addonStore:setAuto', String(source), Boolean(on)),
    acceptMove: (source) => ipcRenderer.invoke('addonStore:acceptMove', String(source)),
    lookup: (wanted) => ipcRenderer.invoke('addonStore:lookup', wanted),
    get: (source, id, agreed = false) => ipcRenderer.invoke('addonStore:get', String(source), String(id), Boolean(agreed)),
    installFile: (bytes) => ipcRenderer.invoke('addonStore:installFile', bytes),
    finish: (id) => ipcRenderer.invoke('addonStore:finish', String(id)),
    uninstall: (id) => ipcRenderer.invoke('addonStore:uninstall', String(id)),
    setEnabled: (id, on) => ipcRenderer.invoke('addonStore:setEnabled', String(id), Boolean(on)),
    picture: (source, id, index) => ipcRenderer.invoke('addonStore:picture', String(source), String(id), Number(index)),
    onChange: (cb) => subscribe('addonStore:changed', cb),
  },

  // Local MCP server configuration, activity and health check
  mcp: {
    config: () => ipcRenderer.invoke('mcp:config'),
    activity: () => ipcRenderer.invoke('mcp:activity'),
    onActivity: (cb) => subscribe('mcp:activity', cb),
    setSettings: (opts = {}) => ipcRenderer.invoke('mcp:setSettings', opts),
    test: () => ipcRenderer.invoke('mcp:test'),
  },

  // Pinned Assignments, To-Do List & Outlook Calendar
  tasks: {
    getState: () => ipcRenderer.invoke('tasks:getState'),
    onChanged: (cb) => subscribe('tasks:changed', cb),
    togglePin: (assignId) => ipcRenderer.invoke('tasks:togglePin', assignId),
    create: (payload) => ipcRenderer.invoke('tasks:create', payload),
    update: (id, patch) => ipcRenderer.invoke('tasks:update', id, patch),
    delete: (id) => ipcRenderer.invoke('tasks:delete', id),
    deleteMany: (ids, options) => ipcRenderer.invoke('tasks:deleteMany', ids, options),
    completeMany: (ids) => ipcRenderer.invoke('tasks:completeMany', ids),
    planMany: (days) => ipcRenderer.invoke('tasks:planMany', days),
    undoDelete: (token) => ipcRenderer.invoke('tasks:undoDelete', token),
    addFiles: (files) => ipcRenderer.invoke('tasks:addFiles', files ? { files } : {}),
    openFile: (payload) => ipcRenderer.invoke('tasks:openFile', payload),
    setOutlookSettings: (patch) => ipcRenderer.invoke('tasks:setOutlookSettings', patch),
    sendToOutlook: (payload) => ipcRenderer.invoke('tasks:sendToOutlook', payload),
    exportAllToOutlook: (payload) => ipcRenderer.invoke('tasks:exportAllToOutlook', payload),
    getOutlookEvents: (force = false) => ipcRenderer.invoke('tasks:getOutlookEvents', force),
  },

  // Unified Calendars (.ics feeds/files)
  calendars: {
    getEvents: (force = false) => ipcRenderer.invoke('calendars:getEvents', force),
    importIcsFile: () => ipcRenderer.invoke('calendars:importIcsFile'),
    updateImported: (id, patch = {}) => ipcRenderer.invoke('calendars:updateImported', id, patch),
    removeImported: (id) => ipcRenderer.invoke('calendars:removeImported', id),
    addSubscription: (payload) => ipcRenderer.invoke('calendars:addSubscription', payload),
    updateSubscription: (id, patch = {}) => ipcRenderer.invoke('calendars:updateSubscription', id, patch),
    removeSubscription: (id) => ipcRenderer.invoke('calendars:removeSubscription', id),
  },


  study: {
    onChanged: (cb) => subscribe('study:changed', cb),
    listDecks: (courseCode = null) => ipcRenderer.invoke('study:listDecks', courseCode),
    hubStats: () => ipcRenderer.invoke('study:hubStats'),
    buildQueue: (opts = {}) => ipcRenderer.invoke('study:buildQueue', opts),
    previewReview: (deckId, cardId) => ipcRenderer.invoke('study:previewReview', deckId, cardId),
    reviewCard: (deckId, cardId, rating) => ipcRenderer.invoke('study:reviewCard', deckId, cardId, rating),
    reviewCards: (reviews) => ipcRenderer.invoke('study:reviewCards', reviews),
    resetCardFsrs: (deckId, cardId) => ipcRenderer.invoke('study:resetCardFsrs', deckId, cardId),
    getDeck: (deckId) => ipcRenderer.invoke('study:getDeck', deckId),
    getExamHistory: (deckId) => ipcRenderer.invoke('study:getExamHistory', deckId),
    saveExamAttempt: (deckId, attemptPayload) => ipcRenderer.invoke('study:saveExamAttempt', deckId, attemptPayload),
    updateExamAttempt: (deckId, attemptId, cardId, isOk) =>
      ipcRenderer.invoke('study:updateExamAttempt', deckId, attemptId, cardId, isOk),
    createDeck: (payload) => ipcRenderer.invoke('study:createDeck', payload),
    editDeck: (deckId, patch) => ipcRenderer.invoke('study:editDeck', deckId, patch),
    deleteDecks: (deckIds) => ipcRenderer.invoke('study:deleteDecks', deckIds),
    listTrash: () => ipcRenderer.invoke('study:listTrash'),
    trashDecks: (deckIds) => ipcRenderer.invoke('study:trashDecks', deckIds),
    restoreDeck: (deckId) => ipcRenderer.invoke('study:restoreDeck', deckId),
    deleteTrashedDeck: (deckId) => ipcRenderer.invoke('study:deleteTrashedDeck', deckId),
    emptyTrash: () => ipcRenderer.invoke('study:emptyTrash'),
    mergeDecks: (payload) => ipcRenderer.invoke('study:mergeDecks', payload),
    bulkCards: (payload) => ipcRenderer.invoke('study:bulkCards', payload),
    exportDeck: (deckId) => ipcRenderer.invoke('study:exportDeck', deckId),
    exportDeckPdf: (deckId, prints) => ipcRenderer.invoke('study:exportDeckPdf', deckId, prints),
    importDeck: (payload) => ipcRenderer.invoke('study:importDeck', payload),
    pickImage: () => ipcRenderer.invoke('study:pickImage'),
    saveMedia: (payload) => ipcRenderer.invoke('study:saveMedia', payload),
    loadMedia: (mediaId) => ipcRenderer.invoke('study:loadMedia', mediaId),
  },
  // A pasted or opened list of cards.
  studyImport: {
    preview: (payload) => ipcRenderer.invoke('studyImport:preview', payload),
    openFile: () => ipcRenderer.invoke('studyImport:openFile'),
    save: (payload) => ipcRenderer.invoke('studyImport:save', payload),
  },
  // PolyNotebooks: Markdown pages, daily journal and linked references. Writes also sync note cards.
  notebook: {
    onChanged: (cb) => subscribe('notebook:changed', cb),
    getTree: (opts = {}) => ipcRenderer.invoke('notebook:getTree', opts),
    createNode: (payload) => ipcRenderer.invoke('notebook:createNode', payload),
    renameNode: (payload) => ipcRenderer.invoke('notebook:renameNode', payload),
    moveNode: (payload) => ipcRenderer.invoke('notebook:moveNode', payload),
    trashNode: (payload) => ipcRenderer.invoke('notebook:trashNode', payload),
    restoreNode: (payload) => ipcRenderer.invoke('notebook:restoreNode', payload),
    deleteForever: (payload) => ipcRenderer.invoke('notebook:deleteForever', payload),
    emptyTrash: () => ipcRenderer.invoke('notebook:emptyTrash'),
    materials: (payload) => ipcRenderer.invoke('notebook:materials', payload),
    courses: () => ipcRenderer.invoke('notebook:courses'),
    courseFiles: (payload) => ipcRenderer.invoke('notebook:courseFiles', payload),
    linkMaterial: (payload) => ipcRenderer.invoke('notebook:linkMaterial', payload),
    attachMaterial: (payload) => ipcRenderer.invoke('notebook:attachMaterial', payload),
    openMaterial: (payload) => ipcRenderer.invoke('notebook:openMaterial', payload),
    deckFor: (payload) => ipcRenderer.invoke('notebook:deckFor', payload),
    printCards: (payload) => ipcRenderer.invoke('notebook:printCards', payload),
    exportPdf: (payload) => ipcRenderer.invoke('notebook:exportPdf', payload),
    exportBundle: (payload) => ipcRenderer.invoke('notebook:exportBundle', payload),
    importBundle: (payload) => ipcRenderer.invoke('notebook:importBundle', payload),
    readPage: (payload) => ipcRenderer.invoke('notebook:readPage', payload),
    writePage: (payload) => ipcRenderer.invoke('notebook:writePage', payload),
    cards: (payload) => ipcRenderer.invoke('notebook:cards', payload),
    createQuestion: (payload) => ipcRenderer.invoke('notebook:createQuestion', payload),
    search: (payload) => ipcRenderer.invoke('notebook:search', payload),
    assetUrl: (payload) => ipcRenderer.invoke('notebook:assetUrl', payload),
    readAsset: (payload) => ipcRenderer.invoke('notebook:readAsset', payload),
    attach: (options) => ipcRenderer.invoke('notebook:attach', options),
    attachData: (payload) => ipcRenderer.invoke('notebook:attachData', payload),
    readJournal: (payload) => ipcRenderer.invoke('notebook:readJournal', payload),
    writeJournal: (payload) => ipcRenderer.invoke('notebook:writeJournal', payload),
    capture: (payload) => ipcRenderer.invoke('notebook:capture', payload),
    journalEntries: (payload) => ipcRenderer.invoke('notebook:journalEntries', payload),
    promoteEntry: (payload) => ipcRenderer.invoke('notebook:promoteEntry', payload),
    references: (payload) => ipcRenderer.invoke('notebook:references', payload),
    transferBlocks: (payload) => ipcRenderer.invoke('notebook:transferBlocks', payload),
    promoteSection: (payload) => ipcRenderer.invoke('notebook:promoteSection', payload),
    resolvePage: (payload) => ipcRenderer.invoke('notebook:resolvePage', payload),
    tags: () => ipcRenderer.invoke('notebook:tags'),
    tagged: (payload) => ipcRenderer.invoke('notebook:tagged', payload),
    attachFiles: (payload) => ipcRenderer.invoke('notebook:attachFiles', payload),
    cropSource: (payload) => ipcRenderer.invoke('notebook:cropSource', payload),
    history: (payload) => ipcRenderer.invoke('notebook:history', payload),
    readVersion: (payload) => ipcRenderer.invoke('notebook:readVersion', payload),
    keepVersion: (payload) => ipcRenderer.invoke('notebook:keepVersion', payload),
    clearHistory: (payload) => ipcRenderer.invoke('notebook:clearHistory', payload),
  },
  reader: {
    open: (payload) => ipcRenderer.invoke('reader:open', payload),
    source: (payload) => ipcRenderer.invoke('reader:source', payload),
    recent: () => ipcRenderer.invoke('reader:recent'),
    pick: () => ipcRenderer.invoke('reader:pick'),
    position: (payload) => ipcRenderer.invoke('reader:position', payload),
    saveHighlight: (payload) => ipcRenderer.invoke('reader:saveHighlight', payload),
    removeHighlight: (payload) => ipcRenderer.invoke('reader:removeHighlight', payload),
    link: (payload) => ipcRenderer.invoke('reader:link', payload),
    external: (payload) => ipcRenderer.invoke('reader:external', payload),
    ocrStart: (payload) => ipcRenderer.invoke('reader:ocrStart', payload),
    ocrPage: (payload) => ipcRenderer.invoke('reader:ocrPage', payload),
    ocrFinish: (payload) => ipcRenderer.invoke('reader:ocrFinish', payload),
    ocrCancel: (payload) => ipcRenderer.invoke('reader:ocrCancel', payload),
    saveCopy: (payload) => ipcRenderer.invoke('reader:saveCopy', payload),
  },

  vault: {
    status: () => ipcRenderer.invoke('vault:status'),
    syncCourse: (courseId, courseShortname = '', forceRefresh = true, courseFullname = '', providerId = '') =>
      ipcRenderer.invoke('vault:syncCourse', courseId, courseShortname, forceRefresh, courseFullname, providerId),
    syncAll: (force = true) => ipcRenderer.invoke('vault:syncAll', force),
    removeCourse: (courseId) => ipcRenderer.invoke('vault:removeCourse', courseId),
    search: (query, opts = {}) => ipcRenderer.invoke('vault:search', query, opts),
    pickCustomDir: () => ipcRenderer.invoke('vault:pickCustomDir'),
    setCustomDir: (dirPath = '', opts = {}) => ipcRenderer.invoke('vault:setCustomDir', dirPath, opts),
    openFolder: (dirPath = '') => ipcRenderer.invoke('vault:openFolder', dirPath),
    onUpdated: (cb) => subscribe('vault:updated', cb),
    onProgress: (cb) => subscribe('vault:progress', cb),
  },

  // Native OS Notifications
  notifier: {
    saveSettings: (cfg) => ipcRenderer.invoke('notifier:saveSettings', cfg),
    test: () => ipcRenderer.invoke('notifier:test'),
    send: (payload) => ipcRenderer.invoke('notifier:send', payload),
  },

  // Cached Preview File Actions
  files: {
    openLocal: (filePath) => ipcRenderer.invoke('files:openLocal', filePath),
    revealLocal: (filePath) => ipcRenderer.invoke('files:revealLocal', filePath),
    // PolyKit files opened from Explorer, Finder or a file manager (src/main/openFiles.js).
    pending: () => ipcRenderer.invoke('files:pending'),
    dismiss: (id) => ipcRenderer.invoke('files:dismiss', id),
    describeAddon: (id) => ipcRenderer.invoke('files:describeAddon', id),
    installAddon: (id) => ipcRenderer.invoke('files:installAddon', id),
    onOpened: (cb) => subscribe('files:opened', cb),
  },

  // Kip's state (companion.json)
  companion: {
    get: () => ipcRenderer.invoke('companion:get'),
    save: (patch, opts = {}) => ipcRenderer.invoke('companion:save', patch, opts),
    tape: (id) => ipcRenderer.invoke('companion:tape', id),
    onChanged: (cb) => subscribe('companion:changed', cb),
  },

  // Today dashboard: bento layout, AI widgets, sticky notes, approved web origins
  dashboard: {
    getLayout: () => ipcRenderer.invoke('dashboard:getLayout'),
    saveLayout: (payload) => ipcRenderer.invoke('dashboard:saveLayout', payload),
    resetLayout: () => ipcRenderer.invoke('dashboard:resetLayout'),
    listWidgets: () => ipcRenderer.invoke('dashboard:listWidgets'),
    removeWidget: (id) => ipcRenderer.invoke('dashboard:removeWidget', id),
    approveWidget: (payload) => ipcRenderer.invoke('dashboard:approveWidget', payload),
    getWidgetSource: (id) => ipcRenderer.invoke('dashboard:getWidgetSource', id),
    widgetFetch: (payload) => ipcRenderer.invoke('dashboard:widgetFetch', payload),
    confirmWidgetAction: (payload) => ipcRenderer.invoke('dashboard:confirmWidgetAction', payload),
    readNote: (instanceId) => ipcRenderer.invoke('dashboard:readNote', instanceId),
    writeNote: (payload) => ipcRenderer.invoke('dashboard:writeNote', payload),
    deleteNote: (instanceId) => ipcRenderer.invoke('dashboard:deleteNote', instanceId),
    getOrigins: () => ipcRenderer.invoke('dashboard:getOrigins'),
    approveOrigin: (url) => ipcRenderer.invoke('dashboard:approveOrigin', url),
    checkEmbed: (url) => ipcRenderer.invoke('dashboard:checkEmbed', url),
    exportWidget: (payload) => ipcRenderer.invoke('dashboard:exportWidget', payload),
    importWidget: (text) => ipcRenderer.invoke('dashboard:importWidget', text),
    openWidgetFile: (payload) => ipcRenderer.invoke('dashboard:openWidgetFile', payload),
    onChanged: (cb) => subscribe('dashboard:changed', cb),
    onFrameRefused: (cb) => subscribe('dashboard:frameRefused', cb),
  },

  // Desktop Kip (the always-on-top pet window) and the main window's bridge to it
  kipPet: {
    popOut: (point) => ipcRenderer.invoke('kipPet:popOut', point),
    toggle: () => ipcRenderer.invoke('kipPet:toggle'),
    openMenu: () => ipcRenderer.invoke('kipPet:openMenu'),
    dockBack: () => ipcRenderer.invoke('kipPet:dockBack'),
    getState: () => ipcRenderer.invoke('kipPet:getState'),
    publish: (snapshot) => ipcRenderer.invoke('kipPet:publish', snapshot),
    bridgeReady: () => ipcRenderer.invoke('kipPet:bridgeReady'),
    action: (id, payload) => ipcRenderer.invoke('kipPet:action', id, payload),
    yank: () => ipcRenderer.invoke('kipPet:yank'),
    setRegions: (rects) => ipcRenderer.invoke('kipPet:setRegions', rects),
    setSize: (size) => ipcRenderer.invoke('kipPet:setSize', size),
    tuck: (on) => ipcRenderer.invoke('kipPet:tuck', on),
    moveBy: (dx, dy) => ipcRenderer.invoke('kipPet:moveBy', dx, dy),
    dragEnd: () => ipcRenderer.invoke('kipPet:dragEnd'),
    activate: () => ipcRenderer.invoke('kipPet:activate'),
    release: () => ipcRenderer.invoke('kipPet:release'),
    setPrefs: (prefs) => ipcRenderer.invoke('kipPet:setPrefs', prefs),
    onState: (cb) => subscribe('kipPet:state', cb),
    onPose: (cb) => subscribe('kipPet:pose', cb),
    onHover: (cb) => subscribe('kipPet:hover', cb),
    onOpenMenu: (cb) => subscribe('kipPet:openMenu', cb),
    onChanged: (cb) => subscribe('kipPet:changed', cb),
    onDoAction: (cb) => subscribe('kipPet:doAction', cb),
    capture: (data) => ipcRenderer.invoke('kipPet:capture', data),
    onRequest: (cb) => subscribe('kipPet:request', cb),
    reply: (id, result) => ipcRenderer.invoke('kipPet:reply', id, result),
  },

  // The screen colour picker window (desktop Kip)
  kipPanel: {
    ready: () => ipcRenderer.invoke('kipPanel:ready'),
    request: (kind, payload) => ipcRenderer.invoke('kipPanel:request', kind, payload),
    resize: (height) => ipcRenderer.invoke('kipPanel:resize', height),
    close: () => ipcRenderer.invoke('kipPanel:close'),
    onInit: (cb) => subscribe('kipPanel:init', cb),
  },

  colorPicker: {
    pick: (hex) => ipcRenderer.invoke('colorPicker:pick', hex),
    cancel: () => ipcRenderer.invoke('colorPicker:cancel'),
    onImage: (cb) => subscribe('colorPicker:image', cb),
  },

  shortcuts: {
    get: () => ipcRenderer.invoke('shortcuts:get'),
    set: (id, accelerator, replace = false) => ipcRenderer.invoke('shortcuts:set', { id, accelerator, replace }),
    setGlobal: (id, opts = {}) => ipcRenderer.invoke('shortcuts:setGlobal', { id, ...(opts && typeof opts === 'object' ? opts : {}) }),
    setGlobalPaused: (paused) => ipcRenderer.invoke('shortcuts:setGlobalPaused', Boolean(paused)),
    reset: (id, replace = false) => ipcRenderer.invoke('shortcuts:reset', { id, replace }),
    setRecording: (on) => ipcRenderer.invoke('shortcuts:setRecording', Boolean(on)),
    onChanged: (cb) => subscribe('shortcuts:changed', cb),
    onRun: (cb) => subscribe('shortcuts:run', cb),
  },

  // macOS Topbar / Tray
  topbar: {
    updateSummary: (summary) => ipcRenderer.invoke('topbar:updateSummary', summary),
    onNavigate: (cb) => subscribe('topbar:navigate', cb),
    onRefresh: (cb) => subscribe('topbar:refresh', cb),
    onPomodoro: (cb) => subscribe('topbar:pomodoro', cb),
  },
});
