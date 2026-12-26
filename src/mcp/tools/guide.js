'use strict';

// Reference text an AI can ask for before writing notes, cards or widgets.
const { z } = require('zod');
const widgetPackage = require('../../shared/widgetPackage');
const { READ_ONLY_ANNOTATIONS } = require('../annotations');
const { registerTool } = require('../lib/actionTool');
const { buildCardTypeReferenceText, formatFieldTypeLabel } = require('../schemas/studyCards');

const TOOL_NAMES = Object.freeze(['polykit_schema_guide']);

const GUIDES = {
  polynotes: () => [
    '# PolyNotebooks Markdown',
    'Access: create freely, edit by id. `create_notebook` and `create_page` need no existing id (omit `notebook_id` for an unfiled page) and return the new ids. Reading or changing a page that already exists needs its `page_id`, which the user copies in PolyKit; notes cannot be listed or searched.',
    'Pages are Markdown: headings, lists, task lists, tables, quotes, fenced code, links, `$inline$` and `$$block$$` math, and callouts (`> [!note] Title` then `> text`; also tip, warning, important). Arabic and other right-to-left text is fine.',
    'Do not add YAML frontmatter: PolyKit writes it. Keep existing `polykit-asset://` and `assets/...` image links as they are. Raw HTML is not rendered.',
    '',
    '## Changing a page',
    'Edit in place, like a file: `polykit_notes_write` action `edit_page` with `edits: [{ old_text, new_text }]`. Copy `old_text` exactly from `polykit_notes_read`; it must appear once. To insert, repeat the neighbouring line in `new_text` with your addition; to remove, send an empty `new_text`. Put related changes in one call: they apply in order, all or none. Use `append` to add to the end and `update_page` only to rewrite the whole page. On a long page, `find` or `start_line`/`end_line` reads just the part you need.',
    '',
    '## Study cards, one per line',
    '- Flashcard: `What is a CRN? :: Course Reference Number` (spaces around `::`). Older notes may use `>>`, which means the same.',
    '- Cloze: `HTTP status {{404}} means {{not found}}` (`{{c1::answer}}` also works).',
    '- Embedded question: a line `<!-- pk:q id=b-xxxxxx -->`. Its question lives in the deck; never invent one, keep existing ones.',
    'A card line ends with a `^b-xxxxxx` anchor that ties it to its review history. Leave anchors where they are when you reword a line, never copy it to another line, and do not invent anchors: PolyKit adds them on save. Removing a line archives its card.',
    'Card syntax inside code spans, code blocks and comments is ignored, as are headings and table rows.',
    '',
    '## Links and tags',
    '- `[[Page Name]]` links a page. In a daily journal, the lines under a link that stands alone (or under a heading holding one) are listed on that page.',
    '- `![[Page Name]]` on its own line shows that page inside this one.',
    '- `#tag` or `#[[two words]]` tags a note; tags are shared with Study Hub decks. `@Notebook` or `@[[Two Words]]` ties a line to a notebook.',
  ],
  study_cards: (addonTypes = []) => {
    const base = [
      '# Study deck cards (polykit_study_decks)',
      'Access: create freely, edit by id. `create` needs no existing id and returns `deck.id`; every other action needs that deck\'s `deck_id`. Decks cannot be listed or searched: ask the user to press Copy ID on the deck.',
      'Keys are exact snake_case; unknown keys are rejected. All types accept prompt_html, prompt_image, prompt_image_alt, answer_image, answer_image_alt and explanation.',
      buildCardTypeReferenceText(addonTypes),
      '',
      'Examples:',
      '`{ "type": "flashcard", "prompt": "What is a CRN?", "answer_text": "Course Reference Number" }`',
      '`{ "type": "mcq", "prompt": "Which are transport protocols?", "options": ["TCP", "HTTP", "UDP"], "correct_indices": [0, 2], "multi_select": true }`',
      '`{ "type": "truefalse", "prompt": "TCP is reliable.", "answer_text": "True" }`',
      '`{ "type": "cloze", "prompt": "HTTP methods", "template": "Use {{1}} to fetch and {{2}} to create.", "blanks": [{ "index": 1, "kind": "shortanswer", "answer": "GET" }, { "index": 2, "kind": "mcq", "answer": "POST", "options": ["POST", "DELETE"] }] }`',
      '`{ "type": "gapselect", "prompt": "Layers", "template": "{{1}} routes packets.", "gaps": [{ "index": 1, "answer": "IP" }], "choices": [{ "text": "IP" }, { "text": "TCP" }] }`',
    ];
    const list = Array.isArray(addonTypes) ? addonTypes : [];
    if (!list.length) return base;
    base.push('', '## Installed addon question types', 'Pass custom variables inside `data` (snake_case, strictly checked):');
    for (const qt of list) {
      base.push('', `### \`${qt.type}\` — ${qt.label}`);
      base.push(qt.description);
      for (const [k, f] of Object.entries(qt.fields || {})) {
        base.push(`- \`data.${k}\` (${formatFieldTypeLabel(f)}, ${f.required ? 'required' : 'optional'}): ${f.description}`);
      }
      if (qt.example) {
        const ex = {
          type: qt.type,
          prompt: qt.example.prompt,
          ...(qt.example.answer_text ? { answer_text: qt.example.answer_text } : {}),
          data: qt.example.data,
          ...(qt.example.explanation ? { explanation: qt.example.explanation } : {}),
        };
        base.push(`Example: \`${JSON.stringify(ex)}\``);
      }
    }
    return base;
  },
  widgets: () => [
    '# Today widgets (polykit_dashboard_widgets)',
    'One self-contained HTML document with inline CSS and JS, running in a locked sandbox: no direct network (only `pk.fetch` to `allowed_domains`), no cookies or storage, no access to PolyKit itself. The user adds and approves it in PolyKit; once approved it runs and refreshes by itself.',
    '',
    '## Upsert inputs',
    '`title` (string, required, max 80), `html` (string, required, max 256 KB, self-contained: inline <style> and <script> only, no external scripts, links, @import or http URLs, no <iframe>/<frame>/<object>/<embed>; attach events with addEventListener, not setAttribute("on…")), `widget_id` (string, optional: update that widget; omit to create), `description` (string, optional), `scopes` (array, optional: data to read), `actions` (array, optional: things PolyKit may do for the widget), `allowed_domains` (array, optional: up to 8 exact public hostnames pk.fetch may request, e.g. "api.github.com"; no scheme, path, port, wildcard, IP or local names), `share_data_with_domains` (boolean, optional, default false: required true only when personal scopes (' + widgetPackage.PERSONAL_SCOPES.join(', ') + ') are combined with allowed_domains; the user is warned and must tick a box, and every html change asks again; avoid unless the task needs it), `default_size` (`{w,h}`, optional, columns 1-12 and rows), `min_size` (`{w,h}`, optional: set it to the smallest size your layout still displays cleanly), `refresh_seconds` (integer, optional, 0 = off, minimum 10: how often subscriptions are re-sent and pk.onRefresh fires).',
    '',
    '## Data',
    'Scopes and the JSON each returns: ' + Object.entries(widgetPackage.SCOPES).map(([k, v]) => `\`${k}\` ${v}`).join('; ') + '; plus any addon-registered scope named `<addon-id>:<name>` (personal by default).',
    'Actions and their argument: ' + Object.entries(widgetPackage.ACTIONS).map(([k, v]) => `\`${k}\` (${v})`).join('; ') + '.',
    'Bridge API available inside the widget as `window.pk`: `pk.get(scope)` returns a Promise of the JSON; `pk.subscribe(scope, callback)` calls back now and on changes and returns an unsubscribe function; `pk.action(name, arg)` returns a Promise; `pk.fetch(url)` (https GET only, to allowed_domains; no body, headers, cookies or API keys; 2 MB limit; text, JSON, XML or PNG/JPEG/GIF/WebP; cached 60 s; about 30 requests a minute) returns a Promise of `{ ok, status, url, contentType, cached, stale, text(), json(), dataUrl }`; `pk.onRefresh(callback)` fires every refresh_seconds and when Today is reopened, so fetch once at start and again in it; `pk.theme` ("light"|"dark"); `pk.onThemeChange(callback)`; `pk.size` ({ width, height }).',
    '',
    '## Look',
    'The approved widget fills its card with no title bar or padding of its own, so include any heading and spacing you want and make the layout fit the card (width 100%, height 100%). Title it after what it shows; do not label it as AI-made (no "AI widget" heading, badge or footer).',
    'Theme: use CSS variables so light and dark both work: --bg-card, --bg-card-subtle, --bg-elevated, --text-primary, --text-secondary, --text-tertiary, --border-hairline, --border-strong, --accent, --accent-soft, --accent-on, --ai, --green, --amber, --red, --font-sans, --font-mono, --font-display. Optional ready-made classes: pk-card, pk-stat, pk-stat-value, pk-muted, pk-table, pk-btn, pk-btn-primary, pk-bar.',
    '',
    '## Examples',
    'Example html: `<div class="pk-stat"><div class="pk-stat-value" id="n"></div><div class="pk-muted">cards due</div></div><script>pk.subscribe("study.today", (s) => { document.getElementById("n").textContent = s.dueCount; });</script>` with `scopes: ["study.today"]`.',
    'Live-data example: `<div class="pk-card"><b id="s"></b> stars</div><script>const load = () => pk.fetch("https://api.github.com/repos/nodejs/node").then((r) => r.json()).then((d) => { document.getElementById("s").textContent = d.stargazers_count; }); load(); pk.onRefresh(load);</script>` with `allowed_domains: ["api.github.com"]`, `refresh_seconds: 900`.',
  ],
};

function register(server, ctx = {}) {
  const addonTypes = Array.isArray(ctx?.addonQuestionTypes) ? ctx.addonQuestionTypes : [];
  registerTool(server, {
    name: 'polykit_schema_guide',
    description:
      'Reference for writing PolyKit content (read-only, no personal data). Input: `topic` (required): "polynotes" (note Markdown and card syntax, before polykit_notes_write), "study_cards" (question types with examples, before polykit_study_decks) or "widgets" (sandbox scopes, actions and bridge, before polykit_dashboard_widgets). Returns `{ topic, guide }` with Markdown text.',
    shape: { topic: z.enum(Object.keys(GUIDES)).describe('Which reference to return.') },
    annotations: READ_ONLY_ANNOTATIONS,
    run: ({ topic }) => ({
      topic,
      guide: (topic === 'study_cards' ? GUIDES.study_cards(addonTypes) : GUIDES[topic]()).join('\n'),
    }),
  });
}

module.exports = { register, TOOL_NAMES };
