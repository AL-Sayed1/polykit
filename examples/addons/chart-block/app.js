// ```chart-block:chart in a note becomes a bar chart. One "label: number" per line.
// It shows a content block (screen and print), a typing menu and an action on selected text. The note stays Markdown.
PolyKitAddons.register('chart-block', (api) => {
  const FENCE = '```chart-block:chart';
  const esc = (value) => String(value).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const parse = (source) => String(source)
    .split('\n')
    .map((line) => /^\s*(?:[-*]\s+)?(.+?)\s*[:,]\s*(-?\d+(?:\.\d+)?)\s*%?\s*$/.exec(line))
    .filter(Boolean)
    .map((m) => ({ label: m[1].slice(0, 40), value: Number(m[2]) }))
    .slice(0, 30);

  /** `style` is for paper, where PolyKit's theme variables do not exist. */
  function svgOf(rows, style = '') {
    const max = Math.max(...rows.map((r) => Math.abs(r.value)), 1);
    const height = rows.length * 24 + 4;
    const bars = rows.map((r, i) => {
      const width = Math.round((Math.abs(r.value) / max) * 270);
      return `<text x="132" y="${i * 24 + 18}" text-anchor="end">${esc(r.label)}</text>`
        + `<rect x="140" y="${i * 24 + 6}" width="${width}" height="16" rx="2"/>`
        + `<text x="${146 + width}" y="${i * 24 + 18}">${r.value}</text>`;
    }).join('');
    return `<svg class="chart-block-svg" viewBox="0 0 480 ${height}" width="480" height="${height}" role="img" font-size="12" fill="currentColor" xmlns="http://www.w3.org/2000/svg">${style}${bars}</svg>`;
  }

  api.content.addBlock({
    lang: 'chart',
    label: 'Bar chart',
    template: 'Monday: 3\nTuesday: 5',
    render(el, source) {
      const rows = parse(source);
      el.innerHTML = rows.length ? svgOf(rows) : '<p class="chart-block-empty">Write one "label: number" per line.</p>';
    },
    print(source) {
      const rows = parse(source);
      return rows.length ? [{ kind: 'drawing', svg: svgOf(rows, '<style>text{fill:#111}rect{fill:#4a5568}</style>') }] : null;
    },
  });

  api.editor.addSuggestion({
    id: 'days',
    char: '::',
    label: 'Days',
    items: (query) => ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
      .filter((day) => day.toLowerCase().startsWith(query.toLowerCase()))
      .map((day) => ({ label: day, text: `${day}: ` })),
  });

  api.content.addAction({
    id: 'chart-selection',
    label: 'Chart these numbers',
    on: ['selection'],
    when: ({ text }) => parse(text).length > 1,
    async run({ ids, text }) {
      const journal = /^\d{4}-\d{2}-\d{2}$/.test(ids[0]);
      const note = journal ? await api.notes.readJournal(ids[0]) : await api.notes.read(ids[0]);
      const lines = parse(text).map((r) => `${r.label}: ${r.value}`).join('\n');
      const markdown = `${note.markdown.replace(/\s*$/, '')}\n\n${FENCE}\n${lines}\n\`\`\`\n`;
      try {
        if (journal) await api.notes.writeJournal(ids[0], { markdown, expectedRevision: note.revision });
        else await api.notes.write(ids[0], { markdown, expectedRevision: note.revision });
        api.toast('Chart added at the end of the note');
      } catch (err) {
        api.toast(err.code === 'REVISION_CONFLICT' ? 'The note changed just now. Try again.' : err.message);
      }
    },
  });
});
