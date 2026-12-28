'use strict';

// The picture of one .pkaddon file for a file manager: PolyKit's addon page with the addon's own logo on it. Used by
// the Linux thumbnailer (src/main/thumbnailCli.js), and the reference the Windows and macOS ones follow.
// It only reads: nothing in the file is run or unpacked to disk. Self-contained on purpose (zlib only), because the
// Linux thumbnailer runs a copy of it outside the app.
const zlib = require('zlib');

const MAX_PACKAGE_BYTES = 50 * 1024 * 1024;
// Below what PolyKit unpacks, so a file manager never loads hundreds of MB for one picture; past it the type's icon shows.
const MAX_JSON_BYTES = 120 * 1024 * 1024;
const MAX_LOGO_BYTES = 256 * 1024;
const SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');

/** The logo's PNG bytes, or null when the file is not an addon with a usable one. */
function readLogo(packageBytes) {
  if (!Buffer.isBuffer(packageBytes) || packageBytes.length > MAX_PACKAGE_BYTES) return null;
  try {
    const json = JSON.parse(zlib.gunzipSync(packageBytes, { maxOutputLength: MAX_JSON_BYTES }).toString('utf8'));
    const name = json?.format === 'polykit-addon' && json.manifest?.logo;
    if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(json.files || {}, name)) return null;
    const entry = json.files[name];
    if (entry?.encoding !== 'base64' || typeof entry.data !== 'string' || entry.data.length > MAX_LOGO_BYTES * 2) return null;
    const png = Buffer.from(entry.data, 'base64');
    return png.length <= MAX_LOGO_BYTES ? png : null;
  } catch {
    return null;
  }
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

/** An 8-bit RGB or RGBA PNG without interlacing → { width, height, data: RGBA }. Throws on anything else. */
function decodePng(png, maxSide = 1024) {
  if (png.length < 33 || !png.subarray(0, 8).equals(SIGNATURE)) throw new Error('not a PNG');
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const channels = png[25] === 6 ? 4 : png[25] === 2 ? 3 : 0;
  if (!channels || png[24] !== 8 || png[28] !== 0 || !width || !height || width > maxSide || height > maxSide) throw new Error('unsupported PNG');
  const parts = [];
  for (let at = 8; at + 12 <= png.length;) {
    const length = png.readUInt32BE(at);
    const type = png.toString('latin1', at + 4, at + 8);
    if (type === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + length));
    if (type === 'IEND') break;
    at += 12 + length;
  }
  const stride = width * channels;
  const raw = zlib.inflateSync(Buffer.concat(parts), { maxOutputLength: (stride + 1) * height });
  if (raw.length !== (stride + 1) * height) throw new Error('truncated PNG');
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    if (filter > 4) throw new Error('bad PNG filter');
    for (let x = 0; x < stride; x += 1) {
      const i = y * stride + x;
      const left = x >= channels ? pixels[i - channels] : 0;
      const up = y ? pixels[i - stride] : 0;
      const upLeft = y && x >= channels ? pixels[i - stride - channels] : 0;
      const add = filter === 1 ? left : filter === 2 ? up : filter === 3 ? (left + up) >> 1 : filter === 4 ? paeth(left, up, upLeft) : 0;
      pixels[i] = (raw[y * (stride + 1) + 1 + x] + add) & 255;
    }
  }
  if (channels === 4) return { width, height, data: pixels };
  const data = Buffer.alloc(width * height * 4, 255);
  for (let i = 0; i < width * height; i += 1) pixels.copy(data, i * 4, i * 3, i * 3 + 3);
  return { width, height, data };
}

let crcTable = null;
function crc32(buf) {
  if (!crcTable) {
    crcTable = Array.from({ length: 256 }, (_, n) => {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      return c >>> 0;
    });
  }
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function encodePng({ width, height, data }) {
  const chunk = (type, body) => {
    const out = Buffer.alloc(12 + body.length);
    out.writeUInt32BE(body.length, 0);
    out.write(type, 4, 'latin1');
    body.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) data.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  return Buffer.concat([SIGNATURE, chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** The average of the source pixels under (x0,y0)-(x1,y1), weighted by their opacity → [r, g, b, a]. */
function sample(src, x0, y0, x1, y1) {
  let r = 0;
  let g = 0;
  let b = 0;
  let a = 0;
  let area = 0;
  for (let y = Math.floor(y0); y < y1 && y < src.height; y += 1) {
    const h = Math.min(y + 1, y1) - Math.max(y, y0);
    for (let x = Math.floor(x0); x < x1 && x < src.width; x += 1) {
      const weight = h * (Math.min(x + 1, x1) - Math.max(x, x0));
      const i = (y * src.width + x) * 4;
      const alpha = (src.data[i + 3] / 255) * weight;
      r += src.data[i] * alpha;
      g += src.data[i + 1] * alpha;
      b += src.data[i + 2] * alpha;
      a += alpha;
      area += weight;
    }
  }
  return a ? [r / a, g / a, b / a, a / area] : [0, 0, 0, 0];
}

/** Draws `src` over `dst` inside the rectangle, its corners rounded by `radius`. */
function drawInto(dst, src, { x, y, width, height }, radius = 0) {
  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      const dx = Math.max(radius - px - 0.5, px + 0.5 - (width - radius), 0);
      const dy = Math.max(radius - py - 0.5, py + 0.5 - (height - radius), 0);
      const cover = dx && dy ? Math.max(0, Math.min(1, radius - Math.hypot(dx, dy) + 0.5)) : 1;
      const [r, g, b, a] = sample(src, (px * src.width) / width, (py * src.height) / height, ((px + 1) * src.width) / width, ((py + 1) * src.height) / height);
      const over = a * cover;
      if (!over) continue;
      const i = ((y + py) * dst.width + x + px) * 4;
      const under = (dst.data[i + 3] / 255) * (1 - over);
      const out = over + under;
      dst.data[i] = Math.round((r * over + dst.data[i] * under) / out);
      dst.data[i + 1] = Math.round((g * over + dst.data[i + 1] * under) / out);
      dst.data[i + 2] = Math.round((b * over + dst.data[i + 2] * under) / out);
      dst.data[i + 3] = Math.round(out * 255);
    }
  }
}

function scaled(src, side) {
  const out = { width: side, height: side, data: Buffer.alloc(side * side * 4) };
  drawInto(out, src, { x: 0, y: 0, width: side, height: side });
  return out;
}

/**
 * The thumbnail as a PNG of `size` pixels, or null when the addon has no usable logo (the file manager then shows the
 * type's own icon). `frame` is assets/filetypes/pkaddon-frame.png and `layout` its pkaddon-frame.json.
 */
function thumbnail(packageBytes, { frame, layout, size = 256 }) {
  const logo = readLogo(packageBytes);
  if (!logo) return null;
  try {
    const page = decodePng(frame);
    drawInto(page, decodePng(logo, 512), layout.slot, layout.radius);
    const side = Math.max(16, Math.min(layout.size, Math.round(size) || layout.size));
    return encodePng(side === page.width ? page : scaled(page, side));
  } catch {
    return null;
  }
}

module.exports = { readLogo, decodePng, encodePng, thumbnail };
