'use strict';

// Study card schema, typo map and per-type semantic validator for polykit_study_decks.
// Moved verbatim from tools/study.js (Stage K1); CARD_TYPE_REFERENCE below is the single source for docs + errors.
const { z } = require('zod');
const { LANGUAGE_IDS, normalizeLanguageId } = require('../../shared/codeLanguages');
const { validateAddonCardData } = require('../../services/addonPackage');

// Custom-toolchain language ids configured in PolyKit Settings (read-only from MCP). tools/study.js installs a
// provider that reads config.json; validation stays synchronous and never writes config.
let customLanguageIdsProvider = () => [];
function setCustomLanguageIdsProvider(fn) {
  customLanguageIdsProvider = typeof fn === 'function' ? fn : () => [];
}
function knownLanguageIds() {
  let custom = [];
  try {
    custom = (customLanguageIdsProvider() || []).map((x) => String(x || '').toLowerCase()).filter(Boolean);
  } catch {
    custom = [];
  }
  return [...new Set([...LANGUAGE_IDS, ...custom])];
}

// One entry per question type: fields that must be present (`any_of` groups: one of the listed alternatives) and
// optional extras. Used for tool descriptions, validation error payloads and contract tests (K1).
const COMMON_OPTIONAL_FIELDS = ['prompt_html', 'prompt_image', 'prompt_image_alt', 'explanation'];
const CARD_TYPE_REFERENCE = Object.freeze({
  flashcard: { required: ['prompt', 'answer_text'], optional: [] },
  mcq: { required: ['prompt', 'options', 'correct_indices'], optional: ['multi_select'] },
  truefalse: { required: ['prompt', 'answer_text | options+correct_indices'], optional: [] },
  shortanswer: { required: ['prompt', 'accepted_answers | answer_text'], optional: ['case_sensitive'] },
  numerical: { required: ['prompt', 'numeric_answer'], optional: ['tolerance', 'unit'] },
  calculated: { required: ['prompt', 'formula', 'variables'], optional: ['tolerance', 'unit', 'numeric_answer'] },
  match: { required: ['prompt', 'pairs'], optional: [] },
  cloze: { required: ['prompt', 'template', 'blanks'], optional: ['template_html'] },
  gapselect: { required: ['prompt', 'template', 'gaps', 'choices'], optional: ['template_html'] },
  ddwtos: { required: ['prompt', 'template', 'gaps', 'choices'], optional: ['template_html'] },
  ordering: { required: ['prompt', 'items'], optional: ['grading_mode'] },
  ddimageortext: { required: ['prompt', 'background_image', 'drag_items', 'dropzones'], optional: [] },
  ddmarker: { required: ['prompt', 'background_image', 'markers', 'dropzones'], optional: [] },
  essay: { required: ['prompt'], optional: ['answer_text'] },
  coderunner: {
    required: ['prompt', 'language', 'test_cases'],
    optional: ['answer_preload', 'sample_answer', 'code_template', 'time_limit_sec', 'memory_limit_mb', 'compare_mode'],
  },
});
const CARD_TYPES = Object.freeze(Object.keys(CARD_TYPE_REFERENCE));

function expectedForType(type, addonTypes = []) {
  const addonQt = Array.isArray(addonTypes) ? addonTypes.find((q) => q.type === type) : null;
  if (addonQt) {
    const reqData = Object.entries(addonQt.fields || {}).filter(([, f]) => f.required).map(([k]) => `data.${k}`);
    const optData = Object.entries(addonQt.fields || {}).filter(([, f]) => !f.required).map(([k]) => `data.${k}`);
    return {
      type: addonQt.type,
      required: ['prompt', 'data', ...reqData],
      optional: [...optData, 'answer_text', ...COMMON_OPTIONAL_FIELDS],
    };
  }
  const ref = CARD_TYPE_REFERENCE[type] || CARD_TYPE_REFERENCE.flashcard;
  return {
    type: CARD_TYPE_REFERENCE[type] ? type : 'flashcard',
    required: ref.required,
    optional: [...ref.optional, ...COMMON_OPTIONAL_FIELDS],
  };
}

function formatFieldTypeLabel(f) {
  if (!f) return 'unknown';
  if (f.type === 'enum' && Array.isArray(f.values)) return f.values.map((v) => JSON.stringify(v)).join('|');
  if (f.type === 'array' && f.items) return `array<${f.items}>`;
  return f.type;
}

function formatAddonTypeOneLiner(qt) {
  const req = [];
  const opt = [];
  for (const [k, f] of Object.entries(qt.fields || {})) {
    const label = `${k} (${formatFieldTypeLabel(f)})`;
    if (f.required) req.push(label);
    else opt.push(label);
  }
  const reqPart = req.length ? `prompt, data.{${req.join(', ')}}` : 'prompt, data';
  const optPart = opt.length ? `; optional data.{${opt.join(', ')}}` : '';
  return `"${qt.type}" (${qt.description}): required ${reqPart}${optPart}`;
}

// Compact one-line-per-type reference embedded in tool descriptions.
function buildCardTypeReferenceText(addonTypes = []) {
  const lines = CARD_TYPES.map((t) => {
    const e = expectedForType(t);
    return `"${t}": required ${e.required.join(', ')}${CARD_TYPE_REFERENCE[t].optional.length ? '; optional ' + CARD_TYPE_REFERENCE[t].optional.join(', ') : ''}`;
  });
  for (const qt of Array.isArray(addonTypes) ? addonTypes : []) {
    lines.push(formatAddonTypeOneLiner(qt));
  }
  return lines.join('. ') + '.';
}

const CARD_FIELD_TYPO_HINTS = {
  template_text: 'template',
  templateText: 'template',
  templateHtml: 'template_html',
  promptHtml: 'prompt_html',
  promptImage: 'prompt_image',
  promptImageAlt: 'prompt_image_alt',
  answerText: 'answer_text',
  answer: 'answer_text (for flashcard/truefalse/shortanswer) or numeric_answer (for numerical)',
  back: 'answer_text',
  front: 'prompt',
  question: 'prompt',
  correctIndices: 'correct_indices',
  multiSelect: 'multi_select',
  caseSensitive: 'case_sensitive',
  numericAnswer: 'numeric_answer',
  acceptedAnswers: 'accepted_answers',
  gradingMode: 'grading_mode',
  backgroundImage: 'background_image',
  dragItems: 'drag_items',
  dropZones: 'dropzones',
  correctItemId: 'correct_item_id',
  markerId: 'marker_id',
  testCases: 'test_cases',
  tests: 'test_cases',
  answerPreload: 'answer_preload',
  starter_code: 'answer_preload',
  starterCode: 'answer_preload',
  sampleAnswer: 'sample_answer',
  solution: 'sample_answer',
  codeTemplate: 'code_template',
  timeLimitSec: 'time_limit_sec',
  memoryLimitMb: 'memory_limit_mb',
  compareMode: 'compare_mode',
  lang: 'language',
  testcode: 'code (inside test_cases[i])',
  useAsExample: 'use_as_example (inside test_cases[i])',
  expected_output: 'expected (inside test_cases[i])',
};

function validateCardSemantics(card, ctx, addonTypes = []) {
  const type = card.type || 'flashcard';
  const addIssue = (path, message) => {
    const e = expectedForType(type, addonTypes);
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path,
      message: `${message} Expected for "${e.type}": required [${e.required.join(', ')}]; optional [${e.optional.join(', ')}].`,
    });
  };

  if (!String(card.prompt || '').trim()) {
    addIssue(['prompt'], 'prompt must be a non-empty string.');
  }

  const addonQt = Array.isArray(addonTypes) ? addonTypes.find((q) => q.type === type) : null;
  if (addonQt) {
    for (const iss of validateAddonCardData(addonQt, card.data)) {
      addIssue(iss.field ? ['data', iss.field] : ['data'], iss.message);
    }
    return;
  }
  if (card.data !== undefined) {
    addIssue(['data'], `\`data\` is only allowed for installed addon question types, not "${type}".`);
  }

  if (type === 'flashcard') {
    if (!String(card.answer_text || '').trim()) {
      addIssue(['answer_text'], '"flashcard" requires non-empty `answer_text`.');
    }
  } else if (type === 'mcq') {
    const opts = Array.isArray(card.options) ? card.options.filter((o) => String(o || '').trim()) : [];
    if (opts.length < 2) {
      addIssue(['options'], '"mcq" requires `options` with at least 2 non-empty strings.');
    }
    const idxs = Array.isArray(card.correct_indices) ? card.correct_indices : [];
    if (!idxs.length || idxs.some((n) => !Number.isInteger(n) || n < 0 || n >= opts.length)) {
      addIssue(
        ['correct_indices'],
        `"mcq" requires 0-based \`correct_indices\` referencing valid \`options\` indices (0..${Math.max(0, opts.length - 1)}).`
      );
    }
  } else if (type === 'truefalse') {
    const opts = Array.isArray(card.options) ? card.options.filter((o) => String(o || '').trim()) : [];
    const hasAnsText = /^(true|false)$/i.test(String(card.answer_text || '').trim());
    const hasValidIdx =
      opts.length >= 2 &&
      Array.isArray(card.correct_indices) &&
      card.correct_indices.length > 0 &&
      card.correct_indices.every((n) => Number.isInteger(n) && n >= 0 && n < opts.length);
    if (!hasAnsText && !hasValidIdx) {
      addIssue(
        ['answer_text'],
        '"truefalse" requires `answer_text` ("True" or "False") OR `options: ["True", "False"]` + `correct_indices: [0]` or `[1]`.'
      );
    }
  } else if (type === 'shortanswer') {
    const acc = Array.isArray(card.accepted_answers)
      ? card.accepted_answers.filter((s) => String(s || '').trim())
      : [];
    if (!acc.length && !String(card.answer_text || '').trim()) {
      addIssue(['accepted_answers'], '"shortanswer" requires `accepted_answers` (non-empty array) or `answer_text`.');
    }
  } else if (type === 'numerical') {
    const hasNum = typeof card.numeric_answer === 'number' && Number.isFinite(card.numeric_answer);
    const ansNum = card.answer_text && Number.isFinite(Number(String(card.answer_text).replace(/[^\d.eE+-]/g, '')));
    if (!hasNum && !ansNum) {
      addIssue(['numeric_answer'], '"numerical" requires numeric `numeric_answer` (number).');
    }
  } else if (type === 'calculated') {
    const formula = String(card.formula || '').trim();
    const vars = Array.isArray(card.variables) ? card.variables : [];
    if (!formula) addIssue(['formula'], '"calculated" requires `formula` using `{var}` placeholders (e.g. `"{a} * {b}"`).');
    if (!vars.length) addIssue(['variables'], '"calculated" requires `variables: [{ name, min, max, decimals? }]`.');
    if (formula && vars.length) {
      const varNames = new Set(vars.map((v) => String(v.name || '').replace(/^\{|\}$/g, '').trim()).filter(Boolean));
      const used = [...formula.matchAll(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g)].map((m) => m[1]);
      const missing = used.filter((u) => !varNames.has(u));
      if (missing.length) {
        addIssue(['variables'], `"calculated" formula references undefined variables: ${missing.join(', ')}.`);
      }
    }
  } else if (type === 'match') {
    const pairs = Array.isArray(card.pairs) ? card.pairs : [];
    if (pairs.length < 1) {
      addIssue(['pairs'], '"match" requires non-empty `pairs` (`[{ prompt, match }]`).');
    }
  } else if (type === 'cloze') {
    const tpl = String(card.template || card.template_html || '').trim();
    if (!tpl) {
      addIssue(
        ['template'],
        '"cloze" requires `template` (or `template_html`) containing 1-based placeholders like `{{1}}`, `{{2}}` (do NOT put placeholders only in `prompt` or use `template_text`).'
      );
    }
    const blanks = Array.isArray(card.blanks) ? card.blanks : [];
    if (!blanks.length) {
      addIssue(['blanks'], '"cloze" requires `blanks: [{ index: 1, kind, answer, ... }]` matching {{index}} placeholders.');
    }
    if (tpl && blanks.length) {
      const phSet = new Set([...tpl.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])));
      if (!phSet.size) {
        addIssue(['template'], '"cloze" `template` must contain 1-based placeholders `{{1}}`, `{{2}}`, ... matching `blanks[i].index`.');
      } else {
        for (let i = 0; i < blanks.length; i++) {
          const b = blanks[i];
          if (!phSet.has(Number(b.index))) {
            addIssue(['blanks', i, 'index'], `Blank index ${b.index} has no matching {{${b.index}}} placeholder in \`template\`.`);
          }
          if ((b.kind || 'shortanswer') === 'mcq' && (!Array.isArray(b.options) || b.options.length < 2)) {
            addIssue(['blanks', i, 'options'], `Cloze MCQ blank ${b.index} requires \`options\` (at least 2 strings).`);
          }
        }
      }
    }
  } else if (type === 'gapselect' || type === 'ddwtos') {
    const tpl = String(card.template || card.template_html || '').trim();
    const gaps = Array.isArray(card.gaps) ? card.gaps : [];
    const choices = Array.isArray(card.choices) ? card.choices : [];
    if (!tpl) {
      addIssue(['template'], `"${type}" requires \`template\` (or \`template_html\`) containing \`{{1}}\`, \`{{2}}\` placeholders.`);
    }
    if (!gaps.length) {
      addIssue(['gaps'], '"' + type + '" requires gaps: [{ index: 1, group: 1, answer: "..." }] plus choices' + (Array.isArray(card.blanks) && card.blanks.length ? ' (you sent blanks; only "cloze" uses blanks, use gaps for "' + type + '")' : '') + '.');
    }
    if (choices.length < Math.max(1, gaps.length)) {
      addIssue(['choices'], `"${type}" requires \`choices\` array containing all gap answers plus optional distractors.`);
    }
    if (tpl && gaps.length) {
      const phSet = new Set([...tpl.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])));
      if (!phSet.size) {
        addIssue(['template'], `"${type}" \`template\` must contain 1-based placeholders \`{{1}}\`, \`{{2}}\`, ... matching \`gaps[i].index\`.`);
      } else {
        for (let i = 0; i < gaps.length; i++) {
          if (!phSet.has(Number(gaps[i].index))) {
            addIssue(['gaps', i, 'index'], `Gap index ${gaps[i].index} has no matching {{${gaps[i].index}}} placeholder in \`template\`.`);
          }
        }
      }
    }
  } else if (type === 'ordering') {
    const items = Array.isArray(card.items) ? card.items.filter((x) => String(x || '').trim()) : [];
    if (items.length < 1) {
      addIssue(['items'], '"ordering" requires non-empty `items` array of strings in canonical correct order.');
    }
  } else if (type === 'ddimageortext') {
    if (!String(card.background_image || '').trim()) {
      addIssue(['background_image'], '"ddimageortext" requires `background_image` (local file path or data:image/... URI).');
    }
    if (!Array.isArray(card.drag_items) || !card.drag_items.length) {
      addIssue(['drag_items'], '"ddimageortext" requires non-empty `drag_items`.');
    }
    if (!Array.isArray(card.dropzones) || !card.dropzones.length) {
      addIssue(['dropzones'], '"ddimageortext" requires non-empty `dropzones`.');
    }
  } else if (type === 'ddmarker') {
    if (!String(card.background_image || '').trim()) {
      addIssue(['background_image'], '"ddmarker" requires `background_image` (local file path or data:image/... URI).');
    }
    if (!Array.isArray(card.markers) || !card.markers.length) {
      addIssue(['markers'], '"ddmarker" requires non-empty `markers`.');
    }
    if (!Array.isArray(card.dropzones) || !card.dropzones.length) {
      addIssue(['dropzones'], '"ddmarker" requires non-empty `dropzones`.');
    }
  } else if (type === 'coderunner') {
    const known = knownLanguageIds();
    const lang = normalizeLanguageId(card.language);
    if (!String(card.language || '').trim() || !known.includes(lang)) {
      addIssue(
        ['language'],
        `"coderunner" requires \`language\` set to one of: ${known.join(', ')} (aliases such as "python", "javascript", "c++" are accepted).`
      );
    }
    const tests = Array.isArray(card.test_cases) ? card.test_cases : [];
    if (!tests.length) {
      addIssue(['test_cases'], '"coderunner" requires `test_cases: [{ code?, stdin?, expected, hidden?, mark?, use_as_example? }]` with at least 1 entry.');
    }
    tests.forEach((t, i) => {
      if (!String(t?.expected ?? '').trim()) {
        addIssue(['test_cases', i, 'expected'], `test_cases[${i}].expected must be the non-empty expected program output.`);
      }
    });
    if (card.code_template === 'function' && tests.length && !tests.some((t) => String(t?.code || '').trim())) {
      addIssue(['test_cases'], '`code_template: "function"` needs `code` in test_cases (the snippet that calls the student function).');
    }
  }
}

// Returns the human text plus a machine-readable payload: { path, problem, expected, did_you_mean } per issue.
function describeCardZodIssues(err, rawCard, addonTypes = []) {
  const rawType = rawCard && typeof rawCard === 'object' ? rawCard.type : undefined;
  const isKnownAddon = Array.isArray(addonTypes) && addonTypes.some((q) => q.type === rawType);
  const expected = expectedForType(CARD_TYPE_REFERENCE[rawType] || isKnownAddon ? rawType : 'flashcard', addonTypes);
  return (err?.issues || []).map((iss) => {
    const keys = iss.code === 'unrecognized_keys' && Array.isArray(iss.keys) ? iss.keys : [];
    const didYouMean = {};
    for (const k of keys) {
      if (CARD_FIELD_TYPO_HINTS[k]) didYouMean[k] = CARD_FIELD_TYPO_HINTS[k];
    }
    if (rawType && ['gapselect', 'ddwtos'].includes(rawType) && rawCard && Array.isArray(rawCard.blanks)) {
      didYouMean.blanks = 'gaps (+ choices) for "' + rawType + '"; only "cloze" uses blanks';
    }
    const problem = keys.length
      ? 'Unrecognized field(s): ' + keys.map((k) => '"' + k + '"').join(', ') + '. All fields MUST use exact snake_case names defined in schema.'
      : String(iss.message).replace(/ Expected for "[^"]*": required \[[^\]]*\]; optional \[[^\]]*\]\.$/, '');
    return { path: (iss.path || []).join('.'), problem, expected, did_you_mean: didYouMean };
  });
}

function formatStrictCardZodError(err, label = 'card', rawCard, addonTypes = []) {
  if (!err?.issues?.length) return err?.message || `Invalid ${label} payload.`;
  const issues = describeCardZodIssues(err, rawCard, addonTypes);
  const details = issues.map((i) => {
    const at = i.path ? i.path + ': ' : '';
    const hints = Object.entries(i.did_you_mean).map(([k, v]) => '"' + k + '" -> use `' + v + '`');
    return at + i.problem + (hints.length ? ' Did you mean: ' + hints.join(', ') + '.' : '');
  });
  return `Invalid ${label} payload: ${details.join(' | ')} || details: ${JSON.stringify(issues)}`;
}

const BUILTIN_CARD_TYPE_DESCRIPTION =
  'Question format (ALL fields must use exact snake_case; unknown keys are rejected). Supported types: ' +
  '"flashcard" (prompt, answer_text); ' +
  '"mcq" (prompt, options[2+], correct_indices[0-based], optional multi_select); ' +
  '"truefalse" (prompt + answer_text:"True"|"False", or options:["True","False"]+correct_indices:[0|1]); ' +
  '"shortanswer" (prompt, accepted_answers[] or answer_text, optional case_sensitive); ' +
  '"numerical" (prompt, numeric_answer, optional tolerance, unit); ' +
  '"calculated" (prompt, formula e.g. "{a} * {b}", variables:[{name,min,max,decimals?}], optional tolerance, unit); ' +
  '"match" (prompt, pairs:[{prompt,match}][2+]); ' +
  '"cloze" (prompt, template with 1-based {{1}},{{2}}, blanks:[{index:1,kind,answer,options?,accepted_answers?,tolerance?}]); ' +
  '"gapselect" / "ddwtos" (prompt, template with {{1}},{{2}}, gaps:[{index:1,group?,answer}], choices:[string|{text,group?,infinite?}]); ' +
  '"ordering" (prompt, items[2+], optional grading_mode:"absolute"|"relative"); ' +
  '"ddimageortext" (prompt, background_image, drag_items:[{id?,text?,image?,group?,infinite?}], dropzones:[{id?,label?,x,y,group?,correct_item_id}]); ' +
  '"ddmarker" (prompt, background_image, markers:[{id?,label,count?}], dropzones:[{id?,label?,x,y,marker_id,shape?,coords?}]); ' +
  '"essay" (prompt, optional answer_text rubric); ' +
  '"coderunner" (prompt, language, test_cases:[{code?,stdin?,expected,hidden?,mark?,use_as_example?}], optional answer_preload, sample_answer, code_template:"function"|"program", time_limit_sec, memory_limit_mb, compare_mode:"trim"|"exact").';

const BASE_CARD_FIELDS = {
    prompt: z.string().describe('Required question prompt, scenario text, heading, or flashcard front text (for cloze/gapselect/ddwtos keep heading in prompt and put {{1}}, {{2}} text in `template`).'),
    prompt_html: z
      .string()
      .optional()
      .describe('Optional sanitized rich HTML for the question prompt (tables, styled labels, formatted blocks).'),
    prompt_image: z
      .string()
      .optional()
      .describe('Optional image attachment for the prompt (local image file path or data:image/... URI).'),
    prompt_image_alt: z.string().optional().describe('Optional alt text for prompt_image.'),
    answer_text: z
      .string()
      .optional()
      .describe('Required for "flashcard". Also accepted for "truefalse" ("True" or "False"), "shortanswer" fallback, or "essay" rubric/model answer.'),
    options: z
      .array(z.string())
      .optional()
      .describe('Required for "mcq" (at least 2 options). Optional for "truefalse" (defaults to ["True", "False"]).'),
    correct_indices: z
      .array(z.number())
      .optional()
      .describe('Required for "mcq": 0-based indices into `options` (e.g. [0] or [0, 2]). Optional for "truefalse".'),
    multi_select: z.boolean().optional().describe('Force checkbox multi-select mode on "mcq".'),
    case_sensitive: z.boolean().optional().describe('Whether "shortanswer" grading is case-sensitive.'),
    numeric_answer: z.number().optional().describe('Required number for "numerical" (e.g. 9.81). Optional static reference for "calculated".'),
    tolerance: z.number().optional().describe('Accepted +/- numeric margin for "numerical" / "calculated".'),
    unit: z.string().optional().describe('Optional measurement unit label for "numerical" / "calculated".'),
    formula: z.string().optional().describe('Required for "calculated": arithmetic formula using `{var}` placeholders (e.g. "{a} * {b} / 2").'),
    variables: z
      .array(
        z
          .object({
            name: z.string().describe('Variable name matching `{name}` inside `formula` (without braces).'),
            min: z.number(),
            max: z.number(),
            decimals: z.number().optional().describe('Decimal places to generate (0..6, default 0).'),
          })
          .strict()
      )
      .optional()
      .describe('Required for "calculated": variable ranges for each `{var}` used in `formula`.'),
    template: z
      .string()
      .optional()
      .describe('Required for "cloze", "gapselect", and "ddwtos" (unless `template_html` is provided): text with 1-based placeholders `{{1}}`, `{{2}}`, ... matching `blanks[i].index` or `gaps[i].index`. Exact field name is `template` (not `template_text`).'),
    template_html: z
      .string()
      .optional()
      .describe('Optional rich HTML template containing 1-based placeholders `{{1}}`, `{{2}}`, ... for "cloze", "gapselect", or "ddwtos".'),
    blanks: z
      .array(
        z
          .object({
            index: z.number().describe('1-based placeholder number matching `{{1}}`, `{{2}}`, ... in `template`.'),
            kind: z.enum(['shortanswer', 'numerical', 'mcq']).optional().describe('Defaults to "shortanswer".'),
            options: z.array(z.string()).optional().describe('Required (2+ items) when blank `kind="mcq"`.'),
            answer: z.string().describe('Canonical answer text (must match an entry in `options` for mcq blanks, or string number for numerical).'),
            accepted_answers: z.array(z.string()).optional().describe('Additional accepted answer strings for "shortanswer" blanks.'),
            tolerance: z.number().optional().describe('Numeric +/- tolerance for "numerical" blanks.'),
          })
          .strict()
      )
      .optional()
      .describe('Required for "cloze": 1 entry per `{{index}}` placeholder in `template`.'),
    gaps: z
      .array(
        z
          .object({
            index: z.number().describe('1-based placeholder number matching `{{1}}`, `{{2}}`, ... in `template`.'),
            group: z.number().optional().describe('Optional group number (>= 1, default 1) restricting compatible choices.'),
            answer: z.string().describe('Exact text of the correct choice from `choices`.'),
          })
          .strict()
      )
      .optional()
      .describe('Required for "gapselect" and "ddwtos": 1 target entry per `{{index}}` placeholder in `template`.'),
    choices: z
      .array(
        z.union([
          z.string(),
          z
            .object({
              text: z.string(),
              group: z.number().optional(),
              infinite: z.boolean().optional(),
            })
            .strict(),
        ])
      )
      .optional()
      .describe('Required for "gapselect" and "ddwtos": selectable words / draggable chips including all gap answers and distractors.'),
    items: z.array(z.string()).optional().describe('Required for "ordering": 2+ strings listed in canonical correct sequence.'),
    grading_mode: z.enum(['absolute', 'relative']).optional().describe('Grading style for "ordering" ("absolute" or "relative").'),
    pairs: z
      .array(z.object({ prompt: z.string(), match: z.string() }).strict())
      .optional()
      .describe('Required for "match": 2+ `{ prompt, match }` pairs.'),
    accepted_answers: z.array(z.string()).optional().describe('Required for "shortanswer" (unless `answer_text` is provided): accepted exact strings.'),
    background_image: z
      .string()
      .optional()
      .describe('Required for "ddimageortext" and "ddmarker": local image path or data:image/... URI.'),
    drag_items: z
      .array(
        z
          .object({
            id: z.string().optional(),
            text: z.string().optional(),
            image: z.string().optional(),
            group: z.number().optional(),
            infinite: z.boolean().optional(),
          })
          .strict()
      )
      .optional()
      .describe('Required for "ddimageortext": draggable text/image items referenced by `dropzones[i].correct_item_id`.'),
    markers: z
      .array(
        z
          .object({
            id: z.string().optional(),
            label: z.string(),
            count: z.number().optional(),
          })
          .strict()
      )
      .optional()
      .describe('Required for "ddmarker": pin markers (count=0 means unlimited) referenced by `dropzones[i].marker_id`.'),
    dropzones: z
      .array(
        z
          .object({
            id: z.string().optional(),
            label: z.string().optional(),
            x: z.number(),
            y: z.number(),
            group: z.number().optional(),
            correct_item_id: z.string().optional().describe('For "ddimageortext": matching `drag_items[j].id`.'),
            marker_id: z.string().optional().describe('For "ddmarker": matching `markers[j].id`.'),
            shape: z.enum(['circle', 'rect', 'rectangle', 'polygon']).optional(),
            coords: z.string().optional(),
          })
          .strict()
      )
      .optional()
      .describe('Required for "ddimageortext" and "ddmarker": normalized 0-100 percentage coordinates.'),
    explanation: z.string().optional().describe('Optional feedback or explanation shown after answering.'),
    language: z
      .string()
      .optional()
      .describe(`Required for "coderunner": programming language id (${LANGUAGE_IDS.join(', ')}, or a custom toolchain id configured in PolyKit Settings; aliases like "python", "javascript", "c++" accepted).`),
    code_template: z
      .enum(['function', 'program'])
      .optional()
      .describe('Optional for "coderunner": "function" = the student answer is followed by each test\'s `code` snippet (default when tests have code); "program" = the answer is a full program fed each test\'s `stdin`.'),
    answer_preload: z.string().optional().describe('Optional for "coderunner": starter code pre-filled in the answer editor.'),
    sample_answer: z.string().optional().describe('Optional for "coderunner": model solution revealed after checking.'),
    test_cases: z
      .array(
        z
          .object({
            code: z.string().optional().describe('Test snippet appended after the answer (function template), e.g. "print(add(2, 3))".'),
            stdin: z.string().optional().describe('Standard input fed to the program for this test.'),
            expected: z.string().describe('Required non-empty expected output (compared after trimming trailing whitespace unless compare_mode="exact").'),
            hidden: z.boolean().optional().describe('Hidden tests show only pass/fail, never their input or output. Default false.'),
            mark: z.number().optional().describe('Relative weight of this test (default 1).'),
            use_as_example: z.boolean().optional().describe('Show this test in the question\'s example table. Default false.'),
          })
          .strict()
      )
      .optional()
      .describe('Required for "coderunner": at least 1 test case. PolyKit runs these locally only when the user clicks Check; no MCP tool executes code.'),
    time_limit_sec: z.number().optional().describe('Optional for "coderunner": per-test wall-clock limit in seconds (1-20, default 5).'),
    memory_limit_mb: z.number().optional().describe('Optional for "coderunner": advisory memory limit in MB (stored; not enforced locally).'),
    compare_mode: z.enum(['trim', 'exact']).optional().describe('Optional for "coderunner": output comparison, "trim" (default, ignores trailing whitespace per line) or "exact".'),
};

const cardInputSchema = z
  .object({
    type: z.enum([...CARD_TYPES]).optional().default('flashcard').describe(BUILTIN_CARD_TYPE_DESCRIPTION),
    ...BASE_CARD_FIELDS,
  })
  .strict()
  .superRefine((card, ctx) => validateCardSemantics(card, ctx, []));

function buildCardInputSchema(addonTypes = []) {
  const list = Array.isArray(addonTypes) ? addonTypes.filter((q) => q && q.type) : [];
  if (!list.length) return cardInputSchema;
  const addonDesc = list.map(formatAddonTypeOneLiner).join('; ');
  return z
    .object({
      type: z
        .enum([...CARD_TYPES, ...list.map((q) => q.type)])
        .optional()
        .default('flashcard')
        .describe(`${BUILTIN_CARD_TYPE_DESCRIPTION} Installed addon types: ${addonDesc}.`),
      ...BASE_CARD_FIELDS,
      data: z
        .record(z.string(), z.unknown())
        .optional()
        .describe(`Required structured snake_case fields for installed addon question types (${list.map((q) => q.type).join(', ')}). Call polykit_schema_guide with topic "study_cards" for full field descriptions and examples.`),
    })
    .strict()
    .superRefine((card, ctx) => validateCardSemantics(card, ctx, list));
}

function parseStrictCardsOrThrow(cards, actionLabel = 'cards', addonTypes = []) {
  const arr = Array.isArray(cards) ? cards : [];
  const schema = buildCardInputSchema(addonTypes);
  return arr.map((c, idx) => {
    try {
      return schema.parse(c);
    } catch (err) {
      throw new Error(formatStrictCardZodError(err, `${actionLabel}[${idx}]`, c, addonTypes));
    }
  });
}

function parseStrictSingleCardOrThrow(card, actionLabel = 'card', addonTypes = []) {
  const schema = buildCardInputSchema(addonTypes);
  try {
    return schema.parse(card);
  } catch (err) {
    throw new Error(formatStrictCardZodError(err, actionLabel, card, addonTypes));
  }
}

module.exports = {
  CARD_TYPES,
  CARD_TYPE_REFERENCE,
  buildCardTypeReferenceText,
  formatAddonTypeOneLiner,
  formatFieldTypeLabel,
  expectedForType,
  CARD_FIELD_TYPO_HINTS,
  cardInputSchema,
  buildCardInputSchema,
  validateCardSemantics,
  formatStrictCardZodError,
  parseStrictCardsOrThrow,
  parseStrictSingleCardOrThrow,
  setCustomLanguageIdsProvider,
  knownLanguageIds,
};
