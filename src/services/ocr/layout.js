'use strict';

// Tesseract's table of words turned into lines that sit on the writing they were read from.
const MIN_CONFIDENCE = 25;
const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;

const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

/** The straight line through the middles of the words, as y = at(x): a scan is never perfectly level. */
function slopeOf(words) {
  const mids = words.map((w) => ({ x: w.x + w.w / 2, y: w.y + w.h / 2 }));
  const cx = mids.reduce((s, m) => s + m.x, 0) / mids.length;
  const cy = mids.reduce((s, m) => s + m.y, 0) / mids.length;
  const spread = mids.reduce((s, m) => s + (m.x - cx) ** 2, 0);
  const slope = words.length > 2 && spread ? mids.reduce((s, m) => s + (m.x - cx) * (m.y - cy), 0) / spread : 0;
  // A real scan leans a few degrees at most; more means the words are of very different heights.
  return { slope: Math.abs(slope) < 0.12 ? slope : 0, cx, cy };
}

/**
 * [{ rtl, words: [{ text, x, y, w, h }] }] in reading order, in picture pixels. Every word of a line gets the
 * line's own height, so selecting text marks an even band.
 */
function linesFromTsv(tsv) {
  const lines = new Map();
  for (const row of String(tsv || '').split('\n')) {
    const cells = row.split('\t');
    if (cells[0] !== '5' || !cells[11]?.trim() || Number(cells[10]) < MIN_CONFIDENCE) continue;
    const key = cells.slice(1, 5).join('.');
    const [x, y, w, h] = cells.slice(6, 10).map(Number);
    if (!(w > 0 && h > 0)) continue;
    if (!lines.has(key)) lines.set(key, []);
    lines.get(key).push({ text: cells[11].trim(), x, y, w, h });
  }
  return [...lines.values()].map((words) => {
    const tall = Math.max(...words.map((w) => w.h));
    // One rule or bracket read as a very tall word must not stretch the whole line.
    const height = Math.min(tall, median(words.map((w) => w.h)) * 1.7);
    const { slope, cx, cy } = slopeOf(words);
    return {
      rtl: words.filter((w) => RTL.test(w.text)).length * 2 > words.length,
      words: words.map((w) => ({ text: w.text, x: w.x, w: w.w, y: cy + slope * (w.x + w.w / 2 - cx) - height / 2, h: height })),
    };
  });
}

/** Leaves out what the page can already select, such as a scanning app's line at the bottom. `own`: [[x, y, w, h]]. */
function withoutOwnText(lines, own) {
  const covered = ({ x, y, w, h }) => own.some(([ox, oy, ow, oh]) => x + w / 2 >= ox && x + w / 2 <= ox + ow && y + h / 2 >= oy && y + h / 2 <= oy + oh);
  return lines.map((line) => ({ ...line, words: line.words.filter((word) => !covered(word)) })).filter((line) => line.words.length);
}

module.exports = { linesFromTsv, withoutOwnText, RTL };
