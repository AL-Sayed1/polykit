# AI-built Today widgets

An AI assistant connected to PolyKit over MCP can add widgets to the Today page with
`polykit_dashboard_widgets` (action `upsert`). A widget is **one HTML document** with inline CSS and JavaScript.

## What a widget can and cannot do

- It runs in a sandboxed frame with its own opaque origin and no network of its own. It cannot reach
  PolyKit's own page or APIs, your files or cookies, and it cannot navigate away.
- It reads PolyKit data only through `window.pk`, only for the scopes you approved.
- It can read public web data with `pk.fetch`, only from the domains you approved. PolyKit makes the
  request for it.
- It asks PolyKit to perform actions; actions with side effects ask you first.
- A new widget, or an update that asks for more access, stays **pending** until you approve it. After
  that it runs and refreshes by itself.

## Adding and approval

A new widget is not put on the page. It waits in the widget dock (**Edit layout** on Today) under
**Made by AI**; add it from there like any other card. An update to a widget that is already on the
page changes it in place.

On the page, a pending widget's card lists what it asks for (data, domains, actions), can show its code, and
has **Approve** and **Remove**. Approval covers exactly what was listed; asking for another scope,
action or domain brings the card back.

## Bridge

| Call | Result |
| --- | --- |
| `pk.get(scope)` | Promise of the scope's JSON |
| `pk.subscribe(scope, cb)` | Calls `cb` now and on changes; returns an unsubscribe function |
| `pk.action(name, arg)` | Promise; PolyKit performs the action |
| `pk.fetch(url)` | Promise of `{ ok, status, url, contentType, cached, stale, text(), json(), dataUrl }` |
| `pk.onRefresh(cb)` | Calls `cb` every `refreshSeconds` and when Today is opened again |
| `pk.theme`, `pk.onThemeChange(cb)` | `"light"` or `"dark"` |
| `pk.size` | `{ width, height }` of the frame |

Scopes: `deadlines`, `assignments`, `timetable`, `tasks`, `decks.stats`, `study.today`,
`pomodoro`, `kip`, `courses`, `grades` (sensitive), plus any addon-registered scope named `<addon-id>:<name>`.

Actions: `navigate`, `open-deck`, `open-task`, `open-course`, `start-pomodoro`, `open-url` (https only).

## Public web data (`pk.fetch`)

List the hostnames in `allowedDomains` (`allowed_domains` in the MCP tool), for example
`["api.github.com"]`. Up to 8 exact names: no wildcards, ports, IP addresses or local names, and a
subdomain is a different name.

| Rule | Value |
| --- | --- |
| Request | `https` `GET` only. No body, headers, cookies, passwords or API keys |
| Address | Must resolve to the public internet; `localhost`, private networks and `.local` are refused |
| Redirects | Up to 3, each to an approved domain |
| Response | Up to 2 MB of text, JSON, XML, or a PNG/JPEG/GIF/WebP image (as `dataUrl`). Response headers are not passed on |
| Timeout | 10 seconds |
| Cache | 60 seconds per URL. If a later request fails, the last copy (up to a day old) is returned with `stale: true` |
| Rate | 30 requests a minute and 600 an hour per widget; cached answers do not count |

A refused or failed request rejects the promise with a message you can show.

### Personal data and the internet

A widget that reads `grades`, `timetable`, `assignments`, `deadlines`, `tasks` or an addon personal scope **and**
has `allowedDomains` could send that data out, so it is rejected unless it also sets
`shareDataWithDomains: true` (`share_data_with_domains`). Its approval card then says which data can
go where and needs a separate tick, and any change to its code asks again. Prefer two widgets.

## Minimal example

`scopes: ["study.today"]`, `actions: ["navigate"]`

```html
<div class="pk-card">
  <div class="pk-stat"><div class="pk-stat-value" id="due"></div><div class="pk-muted">cards due</div></div>
  <button class="pk-btn pk-btn-primary" id="go">Open Study Hub</button>
</div>
<script>
  pk.subscribe('study.today', (s) => { document.getElementById('due').textContent = s.dueCount; });
  document.getElementById('go').onclick = () => pk.action('navigate', 'study');
</script>
```

## Example: live GitHub contribution heatmap

`allowedDomains: ["github.com"]`, `refreshSeconds: 900`, `defaultSize: { w: 8, h: 3 }`,
`minSize: { w: 6, h: 3 }`, no scopes. Change `USER` to any public GitHub username. After one approval
it loads whenever Today opens and refreshes every 15 minutes.

```html
<style>
  .wrap { height: 100%; box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; padding: 14px; }
  .head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
  #grid { flex: 1; min-height: 0; display: grid; grid-template-rows: repeat(7, 1fr); grid-auto-flow: column; grid-auto-columns: 1fr; gap: 2px; }
  #grid i { border-radius: 2px; background: var(--border-hairline); }
  #grid i[data-l="1"] { background: color-mix(in srgb, var(--green) 30%, transparent); }
  #grid i[data-l="2"] { background: color-mix(in srgb, var(--green) 50%, transparent); }
  #grid i[data-l="3"] { background: color-mix(in srgb, var(--green) 75%, transparent); }
  #grid i[data-l="4"] { background: var(--green); }
</style>
<div class="wrap">
  <div class="head"><strong id="who"></strong><span class="pk-muted" id="total">Loading…</span></div>
  <div id="grid"></div>
</div>
<script>
  const USER = 'octocat';
  const $ = (id) => document.getElementById(id);
  $('who').textContent = '@' + USER;

  async function load() {
    try {
      const res = await pk.fetch(`https://github.com/users/${USER}/contributions`);
      if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
      const page = await res.text();
      const days = [...page.matchAll(/<td\b[^>]*data-date="([\d-]+)"[^>]*>/g)]
        .map(([tag, date]) => ({ date, level: (tag.match(/data-level="(\d)"/) || [])[1] || '0' }))
        .sort((a, b) => a.date.localeCompare(b.date));
      if (!days.length) throw new Error('No contribution data found');
      $('grid').replaceChildren(...days.map((day) => {
        const cell = document.createElement('i');
        cell.dataset.l = day.level;
        cell.title = day.date;
        return cell;
      }));
      // The first column starts on the right weekday (Sunday is the top row).
      $('grid').firstChild.style.gridRowStart = new Date(`${days[0].date}T00:00:00Z`).getUTCDay() + 1;
      const total = page.match(/([\d,]+)\s+contributions?\s+in the last year/);
      $('total').textContent = total ? `${total[1]} in the last year` : '';
    } catch (err) {
      $('total').textContent = err.message;
    }
  }

  load();
  pk.onRefresh(load);
</script>
```

This reads a public web page, so a GitHub redesign can break the parsing; the widget then says so.

## Layout

An approved widget fills its card: PolyKit adds no title bar, border, padding or "AI" label, so
include your own heading and spacing, and do not label the widget as AI-made. A single top-level `.pk-card` fills the whole card. Set `minSize` to the
smallest size at which your layout still displays cleanly.

## Theme

Use the CSS variables (`--bg-card`, `--text-primary`, `--text-secondary`, `--accent`, `--ai`,
`--green`, `--amber`, `--red`, `--border-hairline`, `--font-sans`, `--font-mono`, `--font-display`)
so the widget follows light and dark mode. Optional classes: `pk-card`, `pk-stat`, `pk-stat-value`,
`pk-muted`, `pk-table`, `pk-btn`, `pk-btn-primary`, `pk-bar`.

## Limits

HTML up to 256 KB, title up to 80 characters, at most 50 widgets. External scripts, stylesheets,
`@import` and `http(s)` resources are rejected: the only way out is `pk.fetch`.

No `<iframe>`, `<frame>`, `<object>` or `<embed>`, in the markup or created by script: a nested
frame would regain network access through WebRTC. Attach events with `addEventListener` or inline
`onclick="…"` markup; `eval`, string timers and `setAttribute('onclick', …)` are blocked.

Widgets cannot message each other, and `document.write()` / `document.open()` do nothing. A widget
that stops responding, or floods PolyKit with messages, is removed with a **Reload widget** button.
