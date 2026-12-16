// An entry in the Study Hub's Import menu: question,answer[,hint] per row, comma or tab separated.
// It shows an importer, decks.create with ext, and a beforeSave check.
const path = require('path');

/** Rows of cells; quotes may hold the separator, a newline or a doubled quote. */
function parseRows(text, separator) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === separator) { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows.filter((r) => r.some((value) => value.trim()));
}

function cardsFrom(bytes, name) {
  const text = Buffer.from(bytes).toString('utf8').replace(/^﻿/, '');
  const rows = parseRows(text, /\.tsv$/i.test(name) ? '\t' : ',');
  if (rows.length && /^question$/i.test(rows[0][0]?.trim() || '')) rows.shift();
  return rows
    .filter((r) => (r[0] || '').trim())
    .map(([question, answer = '', hint = '']) => ({
      type: 'flashcard',
      prompt: question.trim(),
      answerText: answer.trim(),
      ...(hint.trim() ? { ext: { hint: hint.trim() } } : {}),
    }));
}

exports.activate = (api) => {
  api.content.addImporter({
    id: 'csv',
    label: 'CSV or TSV file',
    for: 'deck',
    extensions: ['csv', 'tsv'],
    // One deck for each file the person chose.
    async run({ files }) {
      const titles = [];
      let total = 0;
      for (const { name, bytes } of files) {
        const cards = cardsFrom(bytes, name);
        if (!cards.length) continue;
        const title = path.basename(name, path.extname(name)).slice(0, 100) || 'Imported deck';
        await api.decks.create({ title, cards });
        titles.push(title);
        total += cards.length;
      }
      if (!titles.length) return { success: false, message: 'No rows with a question in the first column.' };
      const where = titles.length === 1 ? `"${titles[0]}"` : `${titles.length} decks`;
      return { success: true, message: `Imported ${total} card${total === 1 ? '' : 's'} into ${where}` };
    },
  });

  api.cards.beforeSave({ types: ['flashcard'] }, (card) => {
    if (!String(card.answerText || '').trim()) return { problems: ['A flashcard has no answer.'] };
    return undefined;
  });
};

exports.parseRows = parseRows;
