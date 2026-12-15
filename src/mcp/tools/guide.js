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
    '## Study cards, one per line',
    '- Flashcard: `What is a CRN? :: Course Reference Number` (spaces around `::`).',
    '- Reveal card: `Why normalise a database? >> To remove redundancy and update anomalies`.',
    '- Cloze: `HTTP status {{404}} means {{not found}}` (`{{c1::answer}}` also works).',
    '- Embedded question: a line `<!-- pk:q id=b-xxxxxx -->`. Its question lives in the deck; never invent one, keep existing ones.',
    'A card line ends with a `^b-xxxxxx` anchor that ties it to its review history. Keep the anchor when you reword a line, never copy it to another line, and do not invent anchors: PolyKit adds them on save. Removing a line archives its card.',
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
      'Keys are exact snake_case; unknown keys are rejected. All types accept prompt_html, prompt_image, prompt_image_alt and explanation.',
      buildCardTypeReferenceText(addonTypes),
      '',
      'Examples:',
      '`{ "type": "flashcard", "prompt": "What is a CRN?", "answer_text": "Course Reference Number" }`',
      '`{ "type": "mcq", "prompt": "Which are transport protocols?", "options": ["TCP", "HTTP", "UDP"], "correct_indices": [0, 2], "multi_select": true }`',
      '`{ "type": "truefalse", "prompt": "TCP is reliable.", "answer_text": "True" }`',
      '`{ "type": "cloze", "prompt": "HTTP methods", "template": "Use {{1}} to fetch and {{2}} to create.", "blanks": [{ "index": 1, "kind": "shortanswer", "answer": "GET" }, { "index": 2, "kind": "mcq", "answer": "POST", "options": ["POST", "DELETE"] }] }`',
      '`{ "type": "gapselect", "prompt": "Layers", "template": "{{1}} routes packets.", "gaps": [{ "index": 1, "answer": "IP" }], "choices": [{ "text": "IP" }, { "text": "TCP" }] }`',
      '`{ "type": "coderunner", "prompt": "Write add(a, b).", "language": "python3", "answer_preload": "def add(a, b):\\n    pass", "test_cases": [{ "code": "print(add(2, 3))", "expected": "5", "use_as_example": true }] }`',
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
    'One self-contained HTML document with inline CSS and JS, running in a locked sandbox. The user adds and approves it in PolyKit.',
    'Scopes: ' + Object.entries(widgetPackage.SCOPES).map(([k, v]) => `\`${k}\` ${v}`).join('; ') + '.',
    'Actions: ' + Object.entries(widgetPackage.ACTIONS).map(([k, v]) => `\`${k}\` (${v})`).join('; ') + '.',
    'Bridge: `pk.get(scope)`, `pk.subscribe(scope, cb)`, `pk.action(name, arg)`, `pk.fetch(url)` (https GET to allowed_domains only), `pk.onRefresh(cb)`, `pk.theme`, `pk.onThemeChange(cb)`, `pk.size`.',
    'Theme variables: --bg-card, --bg-card-subtle, --bg-elevated, --text-primary, --text-secondary, --border-hairline, --accent, --accent-soft, --green, --amber, --red, --font-sans, --font-mono.',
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
