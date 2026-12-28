// What a printed deck says: the questions, with nothing that gives an answer away, and the answer key.
// Pure data (no DOM), used by src/renderer/print/deck.js and by tests.
(function attachPolyKitDeckPrint(root) {
  const widgets = () => root.PolyKitStudyWidgets || require('../renderer/studyQuestionWidgets.js');

  const LABELS = {
    flashcard: 'Flashcard',
    mcq: 'Multiple choice',
    truefalse: 'True or false',
    shortanswer: 'Short answer',
    numerical: 'Numerical',
    calculated: 'Calculated',
    match: 'Matching',
    cloze: 'Fill in the blanks',
    gapselect: 'Select the missing words',
    ddwtos: 'Words into text',
    ordering: 'Ordering',
    ddimageortext: 'Label the picture',
    ddmarker: 'Place the markers',
    essay: 'Written answer',
  };

  const list = (value) => (Array.isArray(value) ? value : []);
  const letter = (i) => (i < 26 ? String.fromCharCode(65 + i) : `A${String.fromCharCode(65 + (i % 26))}`);
  const text = (value) => String(value ?? '').trim();

  /** The same order every export, and never the original one when there is a choice. */
  function shuffled(values, seed) {
    let state = 2166136261;
    for (const ch of String(seed)) state = Math.imul(state ^ ch.charCodeAt(0), 16777619) >>> 0;
    const out = values.slice();
    for (let i = out.length - 1; i > 0; i -= 1) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const j = Math.floor((state / 4294967296) * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    if (out.length > 1 && out.every((v, i) => v === values[i])) out.push(out.shift());
    return out;
  }

  /** One fixed set of values for a calculated question: the middle of each range. */
  function fixedVariables(card) {
    const vars = {};
    for (const v of list(card.variables)) {
      const name = text(v?.name).replace(/^\{|\}$/g, '');
      if (!name) continue;
      const min = Number.isFinite(Number(v.min)) ? Number(v.min) : 1;
      const max = Number.isFinite(Number(v.max)) ? Number(v.max) : min + 9;
      vars[name] = Number(((min + max) / 2).toFixed(Math.max(0, Math.min(6, Number(v.decimals) || 0))));
    }
    return vars;
  }

  const blankSlot = (index) => `(${index}) ________`;

  /** A template with every blank left open, as sanitisable HTML or as plain text. */
  function openTemplate(card) {
    const fill = (value) => String(value).replace(/\{\{(\d+)\}\}/g, (_, index) => blankSlot(index));
    if (text(card.templateHtml)) return { kind: 'rich', html: fill(card.templateHtml) };
    return text(card.template) ? { kind: 'text', text: fill(card.template) } : null;
  }

  const lines = (count) => ({ kind: 'lines', count });
  const note = (value) => ({ kind: 'note', text: value });
  const bank = (title, items) => ({ kind: 'bank', title, items });
  const picture = (card, zones = []) =>
    card.backgroundImage ? { kind: 'figure', image: card.backgroundImage, zones } : note('The picture for this question is not available.');

  const zonePoints = (card, label) =>
    list(card.dropzones).map((z, i) => ({
      x: Number.isFinite(Number(z?.x)) ? Number(z.x) : 50,
      y: Number.isFinite(Number(z?.y)) ? Number(z.y) : 50,
      label: label ? label(z, i) : String(i + 1),
    }));

  // Each type gives { blocks } for the question pages and { answer } for the key.
  const TYPES = {
    flashcard: (card) => ({ blocks: [lines(3)], answer: [note(text(card.answerText))] }),
    essay: (card) => ({ blocks: [lines(8)], answer: [note(text(card.answerText) || 'Mark this one yourself.')] }),

    mcq(card) {
      const options = list(card.options);
      const right = list(card.correctIndices).filter((i) => options[i] !== undefined);
      return {
        blocks: [
          ...(card.multiSelect ? [note('Choose all that apply.')] : []),
          { kind: 'options', items: options.map((o, i) => ({ mark: letter(i), text: String(o) })) },
        ],
        answer: right.length
          ? [{ kind: 'options', items: right.map((i) => ({ mark: letter(i), text: String(options[i]) })) }]
          : [note(text(card.answerText))],
      };
    },

    shortanswer(card) {
      const accepted = list(card.acceptedAnswers).filter(Boolean);
      return { blocks: [lines(2)], answer: [note(accepted.length ? accepted.join(' / ') : text(card.answerText))] };
    },

    numerical(card) {
      const value = Number.isFinite(card.numericAnswer) ? String(card.numericAnswer) : '';
      const tolerance = card.tolerance ? ` (± ${card.tolerance})` : '';
      return {
        blocks: [note(card.unit ? `Answer in ${card.unit}: ________` : 'Answer: ________')],
        answer: [note(value ? `${value}${card.unit ? ` ${card.unit}` : ''}${tolerance}` : text(card.answerText))],
      };
    },

    calculated(card, vars) {
      const result = card.formula ? widgets().evaluateFormula(card.formula, vars) : NaN;
      if (!Number.isFinite(result)) return TYPES.numerical(card);
      const value = widgets().roundAnswer(result, 6);
      return TYPES.numerical({ ...card, numericAnswer: value });
    },

    match(card, _vars, seed) {
      const pairs = list(card.pairs);
      const choices = shuffled([...new Set(pairs.map((p) => p.match).filter(Boolean))], seed);
      const markOf = (match) => letter(choices.indexOf(match));
      return {
        blocks: [
          { kind: 'match', left: pairs.map((p) => p.prompt), right: choices.map((c, i) => ({ mark: letter(i), text: c })) },
        ],
        answer: [{ kind: 'rows', rows: pairs.map((p) => [p.prompt, p.match ? `${markOf(p.match)}. ${p.match}` : '']) }],
      };
    },

    cloze(card, _vars, seed) {
      const blanks = list(card.blanks);
      const template = openTemplate(card);
      const choices = blanks
        .filter((b) => list(b.options).length)
        .map((b) => bank(`Choices for (${b.index})`, shuffled(b.options, `${seed}:${b.index}`)));
      return {
        template,
        blocks: [...(template ? [] : [lines(3)]), ...choices],
        answer: blanks.length
          ? [{ kind: 'rows', rows: blanks.map((b) => [`(${b.index})`, text(b.answer) || list(b.acceptedAnswers).join(' / ')]) }]
          : [note(text(card.answerText))],
      };
    },

    gapselect(card, _vars, seed) {
      const gaps = list(card.gaps);
      const choices = list(card.choices);
      const groups = [...new Set(choices.map((c) => c.group || 1))].sort((a, b) => a - b);
      const template = openTemplate(card);
      return {
        template,
        blocks: [
          ...(template ? [] : [lines(3)]),
          ...groups.map((group) =>
            bank(
              groups.length > 1 ? `Words, group ${group} (blanks ${gaps.filter((g) => g.group === group).map((g) => g.index).join(', ')})` : 'Words',
              shuffled(choices.filter((c) => (c.group || 1) === group).map((c) => c.text), `${seed}:${group}`),
            )),
        ],
        answer: gaps.length ? [{ kind: 'rows', rows: gaps.map((g) => [`(${g.index})`, g.answer]) }] : [note(text(card.answerText))],
      };
    },

    ordering(card, _vars, seed) {
      const items = list(card.items);
      return {
        blocks: [
          note('Number these in the right order.'),
          { kind: 'options', items: shuffled(items, seed).map((item) => ({ mark: '___', text: item })) },
        ],
        answer:
          card.answerKnown === false
            ? [note('The correct order was not recorded for this question.')]
            : [{ kind: 'options', items: items.map((item, i) => ({ mark: String(i + 1), text: item })) }],
      };
    },

    ddimageortext(card, _vars, seed) {
      const items = list(card.dragItems);
      const zones = list(card.dropzones);
      const byId = new Map(items.map((d) => [d.id, d]));
      return {
        blocks: [
          picture(card, zonePoints(card)),
          { kind: 'tiles', items: shuffled(items, seed).map((d) => ({ text: d.text, image: d.image || '' })) },
          { kind: 'rows', rows: zones.map((z, i) => [`Zone ${i + 1}`, '________']) },
        ],
        answer: [
          {
            kind: 'rows',
            rows: zones.map((z, i) => [
              `Zone ${i + 1}${z.label ? ` (${z.label})` : ''}`,
              z.correctItemId ? byId.get(z.correctItemId)?.text || z.correctItemId : '',
            ]),
          },
        ],
      };
    },

    // Where the zones are is the answer, so only the key draws them.
    ddmarker(card, _vars, seed) {
      const markers = new Map(list(card.markers).map((m) => [m.id, m.label || m.id]));
      return {
        blocks: [picture(card), bank('Mark each of these on the picture', shuffled([...markers.values()], seed))],
        answer: [picture(card, zonePoints(card, (z, i) => markers.get(z.markerId) || String(i + 1)))],
      };
    },

  };
  TYPES.truefalse = TYPES.mcq;
  TYPES.ddwtos = TYPES.gapselect;

  const str = (value, max = 20000) => String(value ?? '').slice(0, max);
  const some = (value, max) => list(value).slice(0, max);

  /** One block from an addon, rebuilt from the fields its kind has; null for anything else. */
  function addonBlock(b) {
    switch (b?.kind) {
      case 'note': return note(str(b.text));
      case 'text': return { kind: 'text', text: str(b.text) };
      case 'lines': return lines(Math.max(1, Math.min(30, Math.round(Number(b.count)) || 1)));
      case 'options': return { kind: 'options', items: some(b.items, 60).map((i) => ({ mark: str(i?.mark, 12), text: str(i?.text, 2000) })) };
      case 'rows': return { kind: 'rows', rows: some(b.rows, 80).map((row) => some(row, 8).map((cell) => str(cell, 2000))) };
      case 'bank': return bank(str(b.title, 200), some(b.items, 60).map((i) => str(i, 200)));
      case 'code': return { kind: 'code', title: str(b.title, 200), text: str(b.text) };
      // A drawing is shown as an image, where nothing in it can run or load anything.
      case 'drawing': {
        const svg = String(b.svg || '').trim();
        if (!svg.startsWith('<svg') || svg.length > 4 * 1024 * 1024) return null;
        return { kind: 'drawing', svg: svg.includes('xmlns=') ? svg : svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"') };
      }
      case 'picture': {
        if (!/^data:image\//.test(String(b.src || ''))) return null;
        const zones = some(b.zones, 60).map((z) => ({
          x: Number(z?.x) || 0,
          y: Number(z?.y) || 0,
          ...(Number(z?.w) > 0 && Number(z?.h) > 0 ? { w: Number(z.w), h: Number(z.h) } : {}),
          label: str(z?.label, 80),
        }));
        return { kind: 'figure', image: String(b.src), zones };
      }
      default: return null;
    }
  }
  const addonBlocks = (value) => some(value, 40).map(addonBlock).filter(Boolean);

  function question(card, index, printed) {
    const addon = printed && String(card.type).includes(':') ? printed : null;
    const type = TYPES[card.type] ? card.type : 'flashcard';
    const vars = type === 'calculated' ? fixedVariables(card) : null;
    const { template = null, blocks, answer } = addon
      ? { blocks: addonBlocks(addon.blocks), answer: addonBlocks(addon.answer) }
      : TYPES[type](card, vars, `${index}:${card.prompt}`);
    const weight = Number(card.weight) > 0 ? Number(card.weight) : 1;
    const fill = (value) => (vars ? widgets().substituteCalcVars(value, vars) : value);
    let prompt = null;
    if (!template || widgets().shouldShowSeparatePrompt(card)) {
      prompt = text(card.promptHtml) ? { kind: 'rich', html: fill(card.promptHtml) } : { kind: 'text', text: fill(text(card.prompt)) };
    }
    return {
      number: index + 1,
      type: addon ? card.type : type,
      label: `${addon ? str(addon.label, 60) : LABELS[type]}${weight !== 1 ? ` · ${weight} marks` : ''}`,
      prompt,
      image: card.promptImage || '',
      imageAlt: card.promptImageAlt || '',
      blocks: [...(template ? [template] : []), ...blocks, ...addonBlocks(printed?.extra)],
      answer,
      answerImage: card.answerImage || '',
      answerImageAlt: card.answerImageAlt || '',
      explanation: fill(text(card.explanation)),
    };
  }

  /** `deck` is the portable form from `studyDeckStore.exportDeck`; `prints` what addons drew, in card order. */
  function build(deck, prints = []) {
    const questions = list(deck?.cards).map((card, i) => question(card, i, prints?.[i]));
    return {
      title: text(deck?.title) || 'Study deck',
      courseCode: text(deck?.courseCode),
      description: text(deck?.description),
      date: text(deck?.exportedAt).slice(0, 10),
      count: questions.length,
      questions,
    };
  }

  root.PolyKitDeckPrintModel = { build, shuffled, LABELS };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.PolyKitDeckPrintModel;
})(typeof window !== 'undefined' ? window : globalThis);
