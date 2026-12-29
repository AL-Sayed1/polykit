'use strict';
const fs = require('fs');
const path = require('path');

let words = [];
exports.activate = async (api) => {
  words = fs.readFileSync(path.join(api.dir, 'words.txt'), 'utf8').split(/[;\n]/).map((x) => x.trim()).filter(Boolean)
    .map((x) => { const i = x.indexOf('='); return { en: x.slice(0, i), ar: x.slice(i + 1) }; })
    .sort((a, b) => a.en.localeCompare(b.en, 'en'));
  const bare = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u064B-\u065F\u0670]/g, '').trim();
  const stems = (w) => [w, w.replace(/ies$/, 'y'), w.replace(/(es|s)$/, ''), w.replace(/s$/, ''), w.replace(/(ed|ing)$/, ''), w.replace(/(ed|ing)$/, 'e'), w.replace(/ed$/, '').replace(/(.)\1$/, '$1')];

  api.ipc.handle('find', (q) => {
    const t = bare(q);
    if (!t) return [];
    const ar = /[\u0600-\u06FF]/.test(t);
    const hit = words.filter((w) => (ar ? bare(w.ar).includes(t) : w.en.startsWith(t)));
    return hit.sort((a, b) => a.en.length - b.en.length).slice(0, 40);
  });
  api.ipc.handle('exact', (q) => {
    const s = new Set(stems(bare(q)));
    return words.find((w) => s.has(w.en)) || null;
  });
  api.ipc.handle('size', () => words.length);
  api.ipc.handle('save', async ({ en, ar }) => {
    const res = await api.decks.importCards({ title: 'كلمات من القاموس', cards: [{ type: 'flashcard', prompt: en, answerText: ar }] });
    return { success: true, added: res.added };
  });
};
exports.deactivate = async () => { words = []; };
