'use strict';

const { fetchOutlookFeedEvents } = require('../../services/outlookCalendar');

function createCalendarEvents(ctx) {
  const { todoStore } = ctx;

  async function collectUnifiedCalendarEvents(force = false) {
    const state = todoStore.getState();
    const subscriptions = Array.isArray(state.icsSubscriptions) ? state.icsSubscriptions : [];
    const importedCals = Array.isArray(state.importedCalendars) ? state.importedCalendars : [];
    const intervalMin = Number(state.outlook?.feedIntervalMinutes);
    const ttlMs = Number.isFinite(intervalMin) && intervalMin > 0 ? intervalMin * 60 * 1000 : 60 * 60 * 1000;

    const events = [];
    const warnings = [];
    let lastFeedSyncAt = state.outlook?.lastFeedSyncAt || null;

    let synced = false;
    for (const sub of subscriptions) {
      if (sub.enabled === false) continue;
      try {
        const subEvents = await fetchOutlookFeedEvents(sub.url, {
          force: Boolean(force),
          daysAhead: 120,
          daysBack: 30,
          ttlMs,
          sourceLabel: sub.name,
          subscriptionId: sub.id,
          color: sub.color || '#58B2BA',
        });
        events.push(...subEvents);
        const syncedAt = new Date().toISOString();
        if (force || !sub.lastSyncedAt) {
          try {
            todoStore.updateIcsSubscription(sub.id, { lastSyncedAt: syncedAt });
          } catch {
            // a feed carried over from the old single setting is saved with the next change
          }
        }
        lastFeedSyncAt = syncedAt;
        synced = true;
      } catch (err) {
        warnings.push(`${sub.name}: ${err.message}`);
      }
    }

    // Settings shows when the feeds were last fetched.
    if (synced && (force || !state.outlook?.lastFeedSyncAt)) todoStore.setOutlookSettings({ lastFeedSyncAt });

    const nowMs = Date.now();
    const startFloor = nowMs - 30 * 24 * 3600 * 1000;
    const horizon = nowMs + 180 * 24 * 3600 * 1000;
    for (const cal of importedCals) {
      if (cal.enabled === false) continue;
      for (const ev of cal.events || []) {
        const t = new Date(ev.startIso).getTime();
        if (Number.isFinite(t) && t >= startFloor && t <= horizon) {
          events.push({
            ...ev,
            source: 'ics_file',
            sourceLabel: cal.name,
            subscriptionId: cal.id,
            color: cal.color || '#A984C9',
          });
        }
      }
    }

    events.sort((a, b) => new Date(a.startIso).getTime() - new Date(b.startIso).getTime());
    const configured = subscriptions.length > 0 || importedCals.length > 0;
    return {
      success: warnings.length === 0 || events.length > 0 || !configured,
      configured,
      events,
      warnings,
      message: warnings.length ? warnings.join(' | ') : undefined,
      lastFeedSyncAt,
      sources: {
        outlookFeed: subscriptions.some((s) => s.enabled !== false),
        subscriptionCount: subscriptions.length,
        importedCount: importedCals.length,
      },
    };
  }

  return { collectUnifiedCalendarEvents };
}

module.exports = { createCalendarEvents };
