'use strict';

// AI-built Today widgets. These tools only store widget packages. The user adds a widget to Today from
// the dock and approves it there; only then does it run, inside a sandboxed frame.
const { z } = require('zod');
const { DashboardWidgetStore } = require('../../services/dashboardWidgetStore');
const configStore = require('../../services/configStore');
const widgetPackage = require('../../shared/widgetPackage');
const { registerTool } = require('../lib/actionTool');

const TOOL_NAMES = Object.freeze(['polykit_dashboard_widgets']);

const ACTIONS = {
  list: { optional: ['widget_id'] },
  upsert: {
    required: ['title', 'html'],
    optional: ['widget_id', 'description', 'scopes', 'actions', 'allowed_domains', 'share_data_with_domains', 'default_size', 'min_size', 'refresh_seconds'],
  },
};

const DESCRIPTION = [
  'Custom widgets for the PolyKit Today page. Input `action` (required): `list` or `upsert`. Widgets cannot be deleted from here.',
  '`list` (optional: widget_id) returns `{ success, widgets: [{ id, title, description, scopes, actions, allowedDomains, shareDataWithDomains, defaultSize, minSize, refreshSeconds, approved, newScopes, newActions, newDomains, updatedAt }] }` (inputs are snake_case, results camelCase); with `widget_id` it returns that one including its `html`, so you can edit it. `approved: false` means its code is not running yet.',
  '`upsert` (required: title, html; optional: `widget_id`, `description`, `scopes`, `actions`, `allowed_domains`, `share_data_with_domains`, `default_size`, `min_size`, `refresh_seconds`) creates or updates one and returns `{ success, widget: { id, title, approved, newScopes, newActions, newDomains }, note }`. Read polykit_schema_guide with topic "widgets" first: it has the sandbox rules, scopes, actions, the `window.pk` bridge, theme variables and examples.',
  'The html is one self-contained document (inline CSS and JS) in a locked sandbox. Its only network is `pk.fetch(url)` (https GET to `allowed_domains`), and `pk.onRefresh(callback)` fires every `refresh_seconds`. An update replaces the whole widget, so send every field you want to keep. A new widget is not placed on Today: the user adds it from "Made by AI" in Edit layout and approves it, and again if you ask for more scopes, actions or domains. A rejected package lists each problem with the expected shape.',
].join(' ');

const sizeSchema = z.object({
  w: z.number().int().min(1).max(12).describe('Width in grid columns (1-12)'),
  h: z.number().int().min(1).max(20).describe('Height in grid rows'),
}).strict();

function summary(rec) {
  const { html, source, approvedScopes, approvedActions, approvedDomains, approvedDataSharing, confirmedActions, revision, version, htmlBytes, ...rest } = rec;
  return rest;
}

function register(server, ctx) {
  const { downloadAnnotations, deps } = ctx;
  let store = deps.dashboardWidgetStore || null;
  const getStore = () => {
    if (!store) store = new DashboardWidgetStore({ dataDir: deps.dataDir || configStore.getUserDataDir() });
    return store;
  };
  const notify = (payload) => {
    try {
      deps.onDashboardChanged?.(payload);
    } catch {
      // best-effort push; never fail the tool call
    }
  };

  function list({ widget_id }) {
    if (widget_id) {
      const rec = getStore().get(widget_id);
      if (!rec) throw new Error(`Widget "${widget_id}" not found. Call action "list" without widget_id to see the ids.`);
      return { success: true, widgets: [{ ...summary(rec), html: rec.html }] };
    }
    return { success: true, widgets: getStore().list().map(summary) };
  }

  function upsert({ action, widget_id, default_size, min_size, refresh_seconds, allowed_domains, share_data_with_domains, ...fields }) {
    const pkg = { ...fields };
    if (allowed_domains) pkg.allowedDomains = allowed_domains;
    if (share_data_with_domains !== undefined) pkg.shareDataWithDomains = share_data_with_domains;
    if (default_size) pkg.defaultSize = default_size;
    if (min_size) pkg.minSize = min_size;
    if (refresh_seconds !== undefined) pkg.refreshSeconds = refresh_seconds;
    // `actions` here is the widget's list of host actions; the tool's own selector is `action`.
    let rec;
    try {
      rec = getStore().upsert(pkg, { id: widget_id });
    } catch (err) {
      if (err.name !== 'WidgetValidationError' || !err.errors?.length) throw err;
      // Report problems under the input names this tool accepts.
      const errors = err.errors.map((e) => ({ ...e, path: e.path.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`) }));
      throw new Error(`${err.message}. Details: ${JSON.stringify(errors)}`);
    }
    notify({ type: 'widget', id: rec.id });
    return {
      success: true,
      widget: { id: rec.id, title: rec.title, approved: rec.approved, newScopes: rec.newScopes, newActions: rec.newActions, newDomains: rec.newDomains },
      note: rec.approved
        ? 'Saved and approved. If it is on Today it is already running; if not, the user can add it with Edit layout, from "Made by AI".'
        : 'Saved, waiting for the user. A new widget: ask them to open PolyKit Today, choose Edit layout, add it from "Made by AI", press Done and approve it on its card. One already on the page: approve it on its card.',
    };
  }

  registerTool(server, {
    name: 'polykit_dashboard_widgets',
    description: DESCRIPTION,
    actions: ACTIONS,
    shape: {
      widget_id: z.string().max(48).optional().describe('Widget id: return only this one (list) or update it (upsert).'),
      title: z.string().min(1).max(80).optional().describe('Widget title shown on the card (upsert).'),
      html: z.string().min(1).max(widgetPackage.MAX_HTML_BYTES).optional().describe('Self-contained HTML document with inline CSS and JS (upsert).'),
      description: z.string().max(400).optional().describe('One or two sentences about what it shows.'),
      scopes: z.array(z.union([z.enum(Object.keys(widgetPackage.SCOPES)), z.string().regex(widgetPackage.ADDON_SCOPE_RE)])).optional().describe('Read-only data the widget needs (built-in scope or addon scope "<addon-id>:<name>")'),
      actions: z.array(z.enum(Object.keys(widgetPackage.ACTIONS))).optional().describe('Actions PolyKit may perform for the widget'),
      allowed_domains: z.array(z.string().max(253)).max(widgetPackage.MAX_DOMAINS).optional().describe('Exact public hostnames pk.fetch may request, e.g. "api.github.com"'),
      share_data_with_domains: z.boolean().optional().describe('Set true only when personal scopes must be combined with allowed_domains; the user must agree'),
      default_size: sizeSchema.optional().describe('Initial size on the grid'),
      min_size: sizeSchema.optional().describe('Smallest size the user can resize to'),
      refresh_seconds: z.number().int().min(0).max(86400).optional().describe('How often subscriptions are re-sent; 0 = only on changes'),
    },
    annotations: downloadAnnotations,
    run: (args) => (args.action === 'upsert' ? upsert(args) : list(args)),
  });
}

module.exports = { register, TOOL_NAMES };
