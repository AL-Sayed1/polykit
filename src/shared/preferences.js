// The choices in PolyKit that are about the person, not about one computer (UMD). An addon reads and writes them with
// api.preferences (src/main/preferences.js), so they can come along to another computer or into a file. Everything
// else in Settings belongs to one computer and is not here: start at sign-in, the tray, updates, folders, AI access,
// allowed web widgets, whether reminders show at all, the alarm's volume, zoom and the size of things on screen.
(function attachPreferences(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PolyKitPreferences = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {
  'use strict';

  // name -> where it is in config.json
  const CONFIG = Object.freeze({
    start_page: ['start_view'],
    pdf_credit: ['pdf_credit'],
    'top_bar.next_event': ['topbar', 'show_next_event'],
    'reminders.interval': ['notifier', 'interval_minutes'],
    'reminders.before_deadline': ['notifier', 'thresholds_hours'],
    'reminders.before_class': ['notifier', 'class_lead_minutes'],
    'reminders.before_task': ['notifier', 'task_lead_hours'],
    'reminders.about': ['notifier', 'categories'],
    'reminders.addons': ['notifier', 'addon_categories'],
    'study.scheduling': ['study', 'fsrs'],
    'study.new_a_day': ['study', 'daily_new_limit'],
    'study.reviews_a_day': ['study', 'daily_review_limit'],
    'study.scope': ['study', 'default_scope'],
    'study.course': ['study', 'default_course'],
    'study.decks': ['study', 'default_deck_ids'],
    'study.mode': ['study', 'default_mode'],
    'study.queue': ['study', 'default_queue'],
    'study.import_into': ['study', 'quiz_import_mode'],
    'study.import_once': ['study', 'quiz_import_dedupe'],
    'timer.focus': ['pomodoro', 'focus_minutes'],
    'timer.short_break': ['pomodoro', 'short_break_minutes'],
    'timer.long_break': ['pomodoro', 'long_break_minutes'],
    'timer.cycles': ['pomodoro', 'cycles_before_long_break'],
    'timer.sound': ['pomodoro', 'alert_sound'],
    'timer.notification': ['pomodoro', 'desktop_notification'],
    'timer.start_breaks': ['pomodoro', 'auto_start_break'],
    'timer.start_focus': ['pomodoro', 'auto_start_focus'],
  });

  // name -> the app page's localStorage key, and what it means when nothing is saved. `text` is kept as it is typed.
  const PAGE = Object.freeze({
    'sidebar.pages': { key: 'polykit_sidebar_pages_v1' },
    'sidebar.links': { key: 'polykit_sidebar_links_v1' },
    'calendar.view': { key: 'polykit_cal_mode', text: true, usual: 'month' },
    'calendar.layers': { key: 'polykit_cal_layers', usual: { tasks: true, schedule: true, ics: true } },
    'tasks.show': { key: 'polykit_tasks_show', text: true, usual: 'all' },
    'tasks.finished': { key: 'polykit_tasks_closed' },
    'notes.favourites': { key: 'polykit_notes_favourites', usual: [] },
    'notes.typing_focus': { key: 'polykit_notes_focus_typing', text: true, usual: '0' },
    'notes.plain_history': { key: 'polykit_notes_history_plain', text: true, usual: '0' },
    'reader.color': { key: 'polykit_reader_color', text: true },
    'reader.dark': { key: 'polykit_reader_dark', text: true },
  });

  // The theme is a base (Light, Dark, System) and, over it, the look an addon brings; the keys are one map.
  const NAMES = Object.freeze(['theme', 'shortcuts', ...Object.keys(CONFIG), ...Object.keys(PAGE)]);
  const MAX_PAGE_VALUE = 200 * 1024; // characters of JSON

  return Object.freeze({ CONFIG, PAGE, NAMES, MAX_PAGE_VALUE });
});
