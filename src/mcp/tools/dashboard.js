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
  '`list` (optional: widget_id) returns the widgets built for Today, whether or not the user has added them; with `widget_id` (string) it returns that one including its `html`, so you can edit it.',
  'Output: `{ success, widgets: [{ id, title, description, scopes, actions, allowedDomains, shareDataWithDomains, defaultSize, minSize, refreshSeconds, approved, newScopes, newActions, newDomains, updatedAt }] }` (inputs are snake_case, results camelCase).',
  '`approved: false` means the user has not yet allowed the widget in PolyKit, so its code is not running.',
  '`upsert` (required: title, html; optional: widget_id and the rest below) creates or updates a custom widget for the PolyKit Today page (writes only local PolyKit data). The widget is one HTML document that runs in a locked sandbox: no direct network (only `pk.fetch` to `allowed_domains`), no cookies or storage, no access to PolyKit itself. It stays pending until the user approves it in PolyKit; asking for more `scopes`, `actions` or `allowed_domains` later needs approval again. A new widget is NOT placed on the page: it waits in the widget dock (Today, Edit layout, "Made by AI") for the user to add and approve it; an update to a widget already on the page changes it in place. An update replaces the whole widget, so send every field you want to keep. Once approved it runs and refreshes by itself.',
  'Upsert inputs (snake_case): `title` (string, required, max 80), `html` (string, required, max 256 KB, self-contained: inline <style> and <script> only, no external scripts, links, @import or http URLs, no <iframe>/<frame>/<object>/<embed>; attach events with addEventListener, not setAttribute("on…")), `widget_id` (string, optional: update that widget; omit to create), `description` (string, optional), `scopes` (array, optional: data to read), `actions` (array, optional: things PolyKit may do for the widget), `allowed_domains` (array, optional: up to 8 exact public hostnames pk.fetch may request, e.g. "api.github.com"; no scheme, path, port, wildcard, IP or local names), `share_data_with_domains` (boolean, optional, default false: required true only when personal scopes (' + widgetPackage.PERSONAL_SCOPES.join(', ') + ') are combined with allowed_domains; the user is warned and must tick a box, and every html change asks again; avoid unless the task needs it), `default_size` (`{w,h}`, optional, columns 1-12 and rows), `min_size` (`{w,h}`, optional: set it to the smallest size your layout still displays cleanly), `refresh_seconds` (integer, optional, 0 = off, minimum 10: how often subscriptions are re-sent and pk.onRefresh fires).',
  'Scopes and the JSON each returns: ' + Object.entries(widgetPackage.SCOPES).map(([k, v]) => `\`${k}\` ${v}`).join('; ') + '; plus any addon-registered scope named `<addon-id>:<name>` (personal by default).',
  'Actions and their argument: ' + Object.entries(widgetPackage.ACTIONS).map(([k, v]) => `\`${k}\` (${v})`).join('; ') + '.',
  'Bridge API available inside the widget as `window.pk`: `pk.get(scope)` returns a Promise of the JSON; `pk.subscribe(scope, callback)` calls back now and on changes and returns an unsubscribe function; `pk.action(name, arg)` returns a Promise; `pk.fetch(url)` (https GET only, to allowed_domains; no body, headers, cookies or API keys; 2 MB limit; text, JSON, XML or PNG/JPEG/GIF/WebP; cached 60 s; about 30 requests a minute) returns a Promise of `{ ok, status, url, contentType, cached, stale, text(), json(), dataUrl }`; `pk.onRefresh(callback)` fires every refresh_seconds and when Today is reopened, so fetch once at start and again in it; `pk.theme` ("light"|"dark"); `pk.onThemeChange(callback)`; `pk.size` ({ width, height }).',
  'The approved widget fills its card with no title bar or padding of its own, so include any heading and spacing you want and make the layout fit the card (width 100%, height 100%). Title it after what it shows; do not label it as AI-made (no "AI widget" heading, badge or footer).',
  'Theme: use CSS variables so light and dark both work: --bg-card, --bg-card-subtle, --bg-elevated, --text-primary, --text-secondary, --text-tertiary, --border-hairline, --border-strong, --accent, --accent-soft, --accent-on, --ai, --green, --amber, --red, --font-sans, --font-mono, --font-display. Optional ready-made classes: pk-card, pk-stat, pk-stat-value, pk-muted, pk-table, pk-btn, pk-btn-primary, pk-bar.',
  'Example html: `<div class="pk-stat"><div class="pk-stat-value" id="n"></div><div class="pk-muted">cards due</div></div><script>pk.subscribe("study.today", (s) => { document.getElementById("n").textContent = s.dueCount; });</script>` with `scopes: ["study.today"]`.',
  'Live-data example: `<div class="pk-card"><b id="s"></b> stars</div><script>const load = () => pk.fetch("https://api.github.com/repos/nodejs/node").then((r) => r.json()).then((d) => { document.getElementById("s").textContent = d.stargazers_count; }); load(); pk.onRefresh(load);</script>` with `allowed_domains: ["api.github.com"]`, `refresh_seconds: 900`.',
  'Output: `{ success, widget: { id, title, approved, newScopes, newActions, newDomains }, note }`. A rejected package lists each problem with the expected shape.',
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
