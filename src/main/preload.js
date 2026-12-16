const { contextBridge, ipcRenderer, webUtils } = require('electron');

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
    onFullscreenChanged: (cb) => subscribe('window:fullscreenChanged', cb),
    getZoom: () => ipcRenderer.invoke('window:getZoom'),
    setZoom: (factor) => ipcRenderer.invoke('window:setZoom', factor),
    onZoomChanged: (cb) => subscribe('window:zoomChanged', cb),
    close: () => ipcRenderer.invoke('window:close'),
    openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  },

  // Settings & Storage Paths
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    save: (partial) => ipcRenderer.invoke('settings:save', partial),
    clearCredentials: (target = 'all') => ipcRenderer.invoke('settings:clearCredentials', target),
    getPaths: () => ipcRenderer.invoke('settings:getPaths'),
    getAutostart: () => ipcRenderer.invoke('settings:getAutostart'),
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

  // Class timetable (set up by hand in Settings, or synced by an addon)
  schedule: {
    get: () => ipcRenderer.invoke('schedule:get'),
    save: (data) => ipcRenderer.invoke('schedule:save', data),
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
    install: (bytes) => ipcRenderer.invoke('addons:install', bytes),
    catalog: (sourceId = 'official') => ipcRenderer.invoke('addons:catalog', String(sourceId)),
    describe: (bytes) => ipcRenderer.invoke('addons:describe', bytes),
    fetchListed: (sourceId, id) => ipcRenderer.invoke('addons:fetchListed', String(sourceId), String(id)),
    installListed: (sourceId, id) => ipcRenderer.invoke('addons:installListed', String(sourceId), String(id)),
    remove: (id) => ipcRenderer.invoke('addons:remove', id),
    cancelRemove: (id) => ipcRenderer.invoke('addons:cancelRemove', id),
    revokeLinks: (id) => ipcRenderer.invoke('addons:revokeLinks', String(id)),
    setEnabled: (id, enabled) => ipcRenderer.invoke('addons:setEnabled', String(id), Boolean(enabled)),
    restart: () => ipcRenderer.invoke('addons:restart'),
    rendererList: (windowName = '') => ipcRenderer.invoke('addons:renderer', String(windowName || '')),
    invoke: (id, name, args = []) => ipcRenderer.invoke('addons:invoke', String(id), String(name), Array.isArray(args) ? args : []),
    content: (id, group, method, args = []) => ipcRenderer.invoke('addons:content', String(id), String(group), String(method), Array.isArray(args) ? args : []),
    onChange: (cb) => subscribe('addons:change', cb),
    transfers: () => ipcRenderer.invoke('addons:transfers'),
    onTransfers: (cb) => subscribe('addons:transfers-changed', cb),
    runImport: (id, name, target) => ipcRenderer.invoke('addons:runImport', String(id), String(name), target),
    runExport: (id, name, ids) => ipcRenderer.invoke('addons:runExport', String(id), String(name), Array.isArray(ids) ? ids : []),
    onContentProblems: (cb) => subscribe('content:problems', cb),
    onEvent: (cb) => subscribe('addons:event', cb),
    skillInstall: () => ipcRenderer.invoke('addons:skillInstall'),
    skillPrompt: () => ipcRenderer.invoke('addons:skillPrompt'),
  },

  // Moodle API
  moodle: {
    status: () => ipcRenderer.invoke('moodle:status'),
    cached: () => ipcRenderer.invoke('moodle:cached'),
    login: (payload) => ipcRenderer.invoke('moodle:login', payload),
    loginWithToken: (token, moodle_url = null) => ipcRenderer.invoke('moodle:loginWithToken', token, moodle_url),
    logout: () => ipcRenderer.invoke('moodle:logout'),
    dashboard: (force = false) => ipcRenderer.invoke('moodle:dashboard', force),
    courses: (force = false) => ipcRenderer.invoke('moodle:courses', force),
    assignments: (opts = {}) => ipcRenderer.invoke('moodle:assignments', opts),
    submissionStatus: (assignId, force = false) => ipcRenderer.invoke('moodle:submissionStatus', assignId, force),
    courseContents: (courseId, force = false) => ipcRenderer.invoke('moodle:courseContents', courseId, force),
    searchMaterials: (opts = {}) => ipcRenderer.invoke('moodle:searchMaterials', opts),
    searchFiles: (opts = {}) => ipcRenderer.invoke('moodle:searchFiles', opts),
    previewFile: (payload = {}) => ipcRenderer.invoke('moodle:previewFile', payload),
    coursePages: (courseId, force = false) => ipcRenderer.invoke('moodle:coursePages', courseId, force),
    courseCompletion: (courseId, force = false) => ipcRenderer.invoke('moodle:courseCompletion', courseId, force),
    setActivityCompletion: (cmid, completed) => ipcRenderer.invoke('moodle:setActivityCompletion', { cmid, completed }),
    toggleCourseFavourite: (courseId, favourite) => ipcRenderer.invoke('moodle:toggleCourseFavourite', { courseId, favourite }),
    courseForums: (courseId, force = false) => ipcRenderer.invoke('moodle:courseForums', courseId, force),
    forumDiscussions: (opts = {}) => ipcRenderer.invoke('moodle:forumDiscussions', opts),
    forumDiscussionPosts: (discussionId, force = false) => ipcRenderer.invoke('moodle:forumDiscussionPosts', discussionId, force),
    replyForumPost: (payload = {}) => ipcRenderer.invoke('moodle:replyForumPost', payload),
    createForumDiscussion: (payload = {}) => ipcRenderer.invoke('moodle:createForumDiscussion', payload),
    courseParticipants: (courseId, force = false) => ipcRenderer.invoke('moodle:courseParticipants', courseId, force),
    quizAttempts: (quizId, force = false) => ipcRenderer.invoke('moodle:quizAttempts', quizId, force),
    conversationMessages: (conversationId, force = false) => ipcRenderer.invoke('moodle:conversationMessages', conversationId, force),
    sendConversationMessage: (conversationId, text) => ipcRenderer.invoke('moodle:sendConversationMessage', { conversationId, text }),
    sendInstantMessage: (userId, text) => ipcRenderer.invoke('moodle:sendInstantMessage', { userId, text }),
    markConversationRead: (conversationId) => ipcRenderer.invoke('moodle:markConversationRead', conversationId),
    markAllNotificationsRead: () => ipcRenderer.invoke('moodle:markAllNotificationsRead'),
    readBook: (payload = {}) => ipcRenderer.invoke('moodle:readBook', payload),
    fetchImageDataUrl: (fileUrl) => ipcRenderer.invoke('moodle:fetchImageDataUrl', fileUrl),
    recentUpdates: (opts = {}) => ipcRenderer.invoke('moodle:recentUpdates', opts),
    badges: (force = false) => ipcRenderer.invoke('moodle:badges', force),
    choiceDetail: (payload = {}) => ipcRenderer.invoke('moodle:choiceDetail', payload),
    submitChoice: (payload = {}) => ipcRenderer.invoke('moodle:submitChoice', payload),
    deleteChoice: (payload = {}) => ipcRenderer.invoke('moodle:deleteChoice', payload),
    feedbackDetail: (payload = {}) => ipcRenderer.invoke('moodle:feedbackDetail', payload),
    submitFeedback: (payload = {}) => ipcRenderer.invoke('moodle:submitFeedback', payload),
    questionnaireDetail: (payload = {}) => ipcRenderer.invoke('moodle:questionnaireDetail', payload),
    submitQuestionnaire: (payload = {}) => ipcRenderer.invoke('moodle:submitQuestionnaire', payload),
    checklistDetail: (payload = {}) => ipcRenderer.invoke('moodle:checklistDetail', payload),
    toggleChecklistItem: (payload = {}) => ipcRenderer.invoke('moodle:toggleChecklistItem', payload),
    oublogDetail: (payload = {}) => ipcRenderer.invoke('moodle:oublogDetail', payload),
    h5pDetail: (payload = {}) => ipcRenderer.invoke('moodle:h5pDetail', payload),
    bbbRooms: (force = false) => ipcRenderer.invoke('moodle:bbbRooms', force),
    bbbMeetingInfo: (payload = {}) => ipcRenderer.invoke('moodle:bbbMeetingInfo', payload),
    bbbJoinUrl: (payload = {}) => ipcRenderer.invoke('moodle:bbbJoinUrl', payload),
    bbbRecordings: (payload = {}) => ipcRenderer.invoke('moodle:bbbRecordings', payload),
    markUrlViewed: (urlId) => ipcRenderer.invoke('moodle:markUrlViewed', urlId),
    openActivityWindow: (payload = {}) => ipcRenderer.invoke('moodle:openActivityWindow', payload),
    onWebSessionUpdated: (cb) => subscribe('moodle:webSessionUpdated', cb),
    grades: (force = false) => ipcRenderer.invoke('moodle:grades', force),
    announcements: (force = false) => ipcRenderer.invoke('moodle:announcements', force),
    quizzes: (optsOrForce = false, force = false) => ipcRenderer.invoke('moodle:quizzes', optsOrForce, force),
    notifications: (force = false) => ipcRenderer.invoke('moodle:notifications', force),
    calendarExportUrl: (force = false) => ipcRenderer.invoke('moodle:calendarExportUrl', force),
    downloadFile: (fileUrl, filename) => ipcRenderer.invoke('moodle:downloadFile', fileUrl, filename),
    pickFiles: () => ipcRenderer.invoke('moodle:pickFiles'),
    saveDraft: (payload) => ipcRenderer.invoke('moodle:saveDraft', payload),
    submitAssignment: (payload) => ipcRenderer.invoke('moodle:submitAssignment', payload),
    getPathForFile: (file) => {
      try {
        if (webUtils && typeof webUtils.getPathForFile === 'function') {
          return webUtils.getPathForFile(file);
        }
      } catch {
        // ignore
      }
      return file && file.path ? file.path : '';
    },
    mcpConfig: () => ipcRenderer.invoke('moodle:mcpConfig'),
    mcpActivity: () => ipcRenderer.invoke('moodle:mcpActivity'),
    onMcpActivity: (cb) => subscribe('mcp:activity', cb),
    setMcpSettings: (opts = {}) => ipcRenderer.invoke('moodle:setMcpSettings', opts),
    testMcp: () => ipcRenderer.invoke('moodle:testMcp'),
  },

  // Pinned Assignments, To-Do List & Outlook Calendar
  tasks: {
    getState: () => ipcRenderer.invoke('tasks:getState'),
    onChanged: (cb) => subscribe('tasks:changed', cb),
    togglePin: (assignId) => ipcRenderer.invoke('tasks:togglePin', assignId),
    create: (payload) => ipcRenderer.invoke('tasks:create', payload),
    update: (id, patch) => ipcRenderer.invoke('tasks:update', id, patch),
    delete: (id) => ipcRenderer.invoke('tasks:delete', id),
    deleteMany: (ids) => ipcRenderer.invoke('tasks:deleteMany', ids),
    completeMany: (ids) => ipcRenderer.invoke('tasks:completeMany', ids),
    undoDelete: (token) => ipcRenderer.invoke('tasks:undoDelete', token),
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
    quizSources: (courseId, force = false) => ipcRenderer.invoke('study:quizSources', courseId, force),
    importQuizAttempts: (payload) => ipcRenderer.invoke('study:importQuizAttempts', payload),
    pickImage: () => ipcRenderer.invoke('study:pickImage'),
    saveMedia: (payload) => ipcRenderer.invoke('study:saveMedia', payload),
    loadMedia: (mediaId) => ipcRenderer.invoke('study:loadMedia', mediaId),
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
  },

  vault: {
    status: () => ipcRenderer.invoke('vault:status'),
    syncCourse: (courseId, courseShortname = '', forceRefresh = true, courseFullname = '') =>
      ipcRenderer.invoke('vault:syncCourse', courseId, courseShortname, forceRefresh, courseFullname),
    syncAll: (force = true) => ipcRenderer.invoke('vault:syncAll', force),
    removeCourse: (courseId) => ipcRenderer.invoke('vault:removeCourse', courseId),
    search: (query, opts = {}) => ipcRenderer.invoke('vault:search', query, opts),
    pickCustomDir: () => ipcRenderer.invoke('vault:pickCustomDir'),
    setCustomDir: (dirPath = '', opts = {}) => ipcRenderer.invoke('vault:setCustomDir', dirPath, opts),
    openFolder: (dirPath = '') => ipcRenderer.invoke('vault:openFolder', dirPath),
    onUpdated: (cb) => subscribe('vault:updated', cb),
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
