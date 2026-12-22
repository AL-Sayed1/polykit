'use strict';

// Which picture a cropped one was cut from, and which part of it was kept: notes/.crops.json. The whole picture stays
// in assets/, so a crop can be changed later. An exported notebook carries only the cropped picture: what somebody
// cut away may be what they do not want to share.
// These are NotebookStore methods (mixed into its prototype).
const path = require('path');
const { writeJsonAtomic, readJsonStrict } = require('../storage/atomicJson');

const VERSION = 1;
const SIDES = ['x', 'y', 'w', 'h'];

/** Shares of the whole picture, or null when they do not describe a part of it. */
function cleanRect(rect) {
  const [x, y, w, h] = SIDES.map((side) => Number(rect?.[side]));
  const fits = [x, y, w, h].every(Number.isFinite) && x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1.0001 && y + h <= 1.0001;
  return fits ? { x, y, w, h } : null;
}

module.exports = {
  _crops() {
    return readJsonStrict(path.join(this.root, '.crops.json'))?.crops || {};
  },

  /** Remembers that picture `id` is the part `rect` of picture `from`. */
  saveCrop(id, { from, rect } = {}) {
    const part = cleanRect(rect);
    if (!part || !this.attachmentPath(from)) throw new Error('This picture could not be cropped.');
    if (id === from) return;
    this._locked(() => {
      const crops = { ...this._crops(), [id]: { from, rect: part } };
      writeJsonAtomic(path.join(this.root, '.crops.json'), { version: VERSION, crops });
    });
  },

  /** { from, rect } of a cropped picture whose whole one is still here, or null. */
  cropOf(id) {
    const crops = this._crops();
    const crop = Object.hasOwn(crops, id) ? crops[id] : null;
    const rect = cleanRect(crop?.rect);
    return rect && this.attachmentPath(crop.from) ? { from: crop.from, rect } : null;
  },
};
