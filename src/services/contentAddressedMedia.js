'use strict';

// Media files named by their content (`<sha1>.<ext>`) inside one directory. Images are the default;
// a store may also allow documents. The extension always comes from the file's own bytes or a
// matching declared type, never from an unchecked name.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { renameWithRetry } = require('./storage/atomicJson');

const MEDIA_ID_RE = /^[a-f0-9]{16,40}\.(?:png|jpe?g|gif|webp|svg)$/i;
const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'];
const DOCUMENT_EXTS = ['pdf', 'pptx', 'docx'];
// Recordings and clips a note can hold (lecture recorders).
const AUDIO_EXTS = ['mp3', 'm4a', 'ogg', 'wav', 'webm'];
const MAX_AUDIO_BYTES = 100 * 1024 * 1024;
const MAX_MEDIA_BYTES = 10 * 1024 * 1024;
const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024;
const MIME_BY_EXT = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  webm: 'audio/webm',
};
const EXT_BY_MIME = {
  ...Object.fromEntries(Object.entries(MIME_BY_EXT).map(([ext, mime]) => [mime, ext])),
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
};

function readImageDimensions(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return { width: null, height: null };
  // PNG
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf.length >= 24) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // GIF
  if (buf.slice(0, 3).toString('ascii') === 'GIF' && buf.length >= 10) {
    return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  }
  // WebP
  if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP' && buf.length >= 30) {
    const chunk = buf.slice(12, 16).toString('ascii');
    if (chunk === 'VP8 ' && buf.length >= 30) {
      return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    }
    if (chunk === 'VP8L' && buf.length >= 25) {
      const b0 = buf[21], b1 = buf[22], b2 = buf[23], b3 = buf[24];
      return { width: (b0 | ((b1 & 0x3f) << 8)) + 1, height: (((b1 & 0xc0) >> 6) | (b2 << 2) | ((b3 & 0x0f) << 10)) + 1 };
    }
    if (chunk === 'VP8X' && buf.length >= 30) {
      return {
        width: (buf[24] | (buf[25] << 8) | (buf[26] << 16)) + 1,
        height: (buf[27] | (buf[28] << 8) | (buf[29] << 16)) + 1,
      };
    }
  }
  // JPEG SOF0..SOF3/SOF5..SOF15 (skip DHT 0xC4, JPG 0xC8, DAC 0xCC)
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let offset = 2;
    while (offset + 4 < buf.length) {
      if (buf[offset] !== 0xff) break;
      const marker = buf[offset + 1];
      offset += 2;
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 2 > buf.length) break;
      const segLen = buf.readUInt16BE(offset);
      if (segLen < 2 || offset + segLen > buf.length) break;
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc && segLen >= 7) {
        return { height: buf.readUInt16BE(offset + 3), width: buf.readUInt16BE(offset + 5) };
      }
      offset += segLen;
    }
  }
  return { width: null, height: null };
}

/** Extension the bytes themselves prove, or '' when unknown. */
function sniffExt(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'jpg';
  if (buf.slice(0, 3).toString('ascii') === 'GIF') return 'gif';
  if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') return 'webp';
  if (buf.slice(0, 5).toString('ascii') === '%PDF-') return 'pdf';
  if (buf.slice(0, 3).toString('latin1') === 'ID3' || (buf[0] === 0xff && [0xfb, 0xf3, 0xf2].includes(buf[1]))) return 'mp3';
  if (buf.slice(0, 4).toString('ascii') === 'OggS') return 'ogg';
  if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WAVE') return 'wav';
  if (buf.slice(4, 8).toString('ascii') === 'ftyp' && /^(M4A |mp4[12]|isom)/.test(buf.slice(8, 12).toString('ascii'))) return 'm4a';
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return 'webm';
  // Office files are zip archives; the entry names (stored uncompressed) say which kind.
  if (buf.slice(0, 4).toString('latin1') === 'PK\x03\x04') {
    if (buf.includes('word/document.xml')) return 'docx';
    if (buf.includes('ppt/presentation.xml')) return 'pptx';
    return '';
  }
  if (/<svg\b/i.test(buf.slice(0, 512).toString('utf8'))) return 'svg';
  return '';
}

class ContentAddressedMedia {
  /**
   * `exts`: allowed extensions (images only by default).
   * `fileExts`: further types that `saveFile` may keep as they are.
   */
  constructor({ dir, exts = IMAGE_EXTS, fileExts = [] } = {}) {
    if (!dir) throw new Error('ContentAddressedMedia: dir required');
    this.dir = dir;
    this.fileExts = new Set(fileExts);
    this.exts = new Set(exts);
    this.allowsDocuments = DOCUMENT_EXTS.some((ext) => this.exts.has(ext));
    this.allowsAudio = AUDIO_EXTS.some((ext) => this.exts.has(ext));
    const names = exts.filter((e) => e !== 'jpg').map((e) => ({ jpeg: 'JPEG', webp: 'WebP', png: 'PNG', gif: 'GIF', svg: 'SVG', pdf: 'PDF', pptx: 'PowerPoint', docx: 'Word', mp3: 'MP3', m4a: 'M4A', ogg: 'Ogg', wav: 'WAV', webm: 'WebM' })[e]);
    this.unsupported = `Unsupported ${this.allowsDocuments ? 'file' : 'image'} format. Allowed: ${names.join(', ')}.`;
    this.noun = this.allowsDocuments ? 'File' : 'Image';
  }

  isId(id) {
    const match = /^[a-f0-9]{16,40}\.([a-z0-9]{1,8})$/i.exec(String(id || ''));
    if (!match) return false;
    const ext = match[1].toLowerCase();
    return this.exts.has(ext) || this.fileExts.has(ext);
  }

  /** A file kept as it is under `<sha1>.<ext>`: the course materials of an imported bundle. */
  saveFile({ buffer, ext, filename = '' } = {}) {
    const clean = String(ext || '').toLowerCase();
    if (!Buffer.isBuffer(buffer) || !/^[a-z0-9]{1,8}$/.test(clean) || !this.isId(`${'0'.repeat(40)}.${clean}`)) {
      throw new Error(this.unsupported);
    }
    if (buffer.length > MAX_DOCUMENT_BYTES) throw this._tooLarge(MAX_DOCUMENT_BYTES);
    const mediaId = `${crypto.createHash('sha1').update(buffer).digest('hex')}.${clean}`;
    const destPath = path.join(this.dir, mediaId);
    if (!fs.existsSync(destPath)) this._writeFile(destPath, buffer);
    return { mediaId, filename: path.basename(String(filename || mediaId)), bytes: buffer.length };
  }

  /** Absolute path of a stored item, or null. The id pattern rules out any traversal. */
  pathFor(id) {
    if (!this.isId(id)) return null;
    const target = path.join(this.dir, String(id));
    return fs.existsSync(target) ? target : null;
  }

  _limitFor(ext) {
    if (AUDIO_EXTS.includes(ext)) return MAX_AUDIO_BYTES;
    return DOCUMENT_EXTS.includes(ext) ? MAX_DOCUMENT_BYTES : MAX_MEDIA_BYTES;
  }

  _tooLarge(limit) {
    return new Error(`${this.noun} exceeds ${limit / (1024 * 1024)} MB limit.`);
  }

  save({ buffer = null, dataUrl = '', filePath = '', filename = '', mime = '' } = {}) {
    let buf = Buffer.isBuffer(buffer) ? buffer : null;
    let detectedMime = String(mime || '').trim().toLowerCase();
    const maxBytes = this.allowsAudio ? MAX_AUDIO_BYTES : this.allowsDocuments ? MAX_DOCUMENT_BYTES : MAX_MEDIA_BYTES;

    if (!buf && dataUrl) {
      const type = this.allowsDocuments ? '(?:image|application|audio)' : 'image';
      const m = String(dataUrl).match(new RegExp(`^data:(${type}\\/[a-z0-9.+-]+)(?:;charset=[^;,]+)?(;base64)?,([\\s\\S]+)$`, 'i'));
      if (!m) throw new Error(`Invalid ${this.noun.toLowerCase()} data URI.`);
      detectedMime = detectedMime || m[1].toLowerCase();
      buf = m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]), 'utf8');
    }

    if (!buf && filePath) {
      const resolved = path.resolve(String(filePath));
      if (!fs.existsSync(resolved)) throw new Error(`${this.noun} file not found: ${resolved}`);
      const st = fs.statSync(resolved);
      if (!st.isFile() || st.size <= 0) throw new Error(`${this.noun} file is empty.`);
      if (st.size > maxBytes) throw this._tooLarge(maxBytes);
      buf = fs.readFileSync(resolved);
      if (!filename) filename = path.basename(resolved);
    }

    if (!buf || !buf.length) throw new Error(`No ${this.noun.toLowerCase()} data provided.`);
    if (buf.length > maxBytes) throw this._tooLarge(maxBytes);

    const extFromName = path.extname(String(filename || '')).replace(/^\./, '').toLowerCase();
    const declared = EXT_BY_MIME[detectedMime] || (MIME_BY_EXT[extFromName] ? extFromName : '');
    const sniffed = sniffExt(buf);
    // Content must always match the claimed type (prevents arbitrary non-image files disguised as images).
    if (declared && sniffed !== (declared === 'jpeg' ? 'jpg' : declared)) {
      throw new Error(`File content does not match its .${declared} type.`);
    }
    const ext = sniffed || declared;
    if (!ext || !this.exts.has(ext)) throw new Error(this.unsupported);
    if (buf.length > this._limitFor(ext)) throw this._tooLarge(this._limitFor(ext));

    const mediaId = `${crypto.createHash('sha1').update(buf).digest('hex')}.${ext}`;
    const destPath = path.join(this.dir, mediaId);
    if (!fs.existsSync(destPath)) this._writeFile(destPath, buf);
    const dims = readImageDimensions(buf);
    return {
      mediaId,
      filename: path.basename(String(filename || mediaId)),
      mime: MIME_BY_EXT[ext],
      width: dims.width,
      height: dims.height,
      bytes: buf.length,
    };
  }

  _writeFile(destPath, buf) {
    fs.mkdirSync(this.dir, { recursive: true });
    const tmp = `${destPath}.part-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
    let fd;
    try {
      fd = fs.openSync(tmp, 'w', 0o600);
      fs.writeFileSync(fd, buf);
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      fd = undefined;
      renameWithRetry(tmp, destPath);
    } catch (err) {
      if (fd !== undefined) fs.closeSync(fd);
      fs.rmSync(tmp, { force: true });
      throw err;
    }
  }

  loadDataUrl(mediaId) {
    const id = String(mediaId || '').trim();
    const target = this.pathFor(id);
    if (!target) return null;
    try {
      const buf = fs.readFileSync(target);
      const mime = MIME_BY_EXT[path.extname(id).slice(1).toLowerCase()];
      const dims = readImageDimensions(buf);
      return { mediaId: id, mime, dataUrl: `data:${mime};base64,${buf.toString('base64')}`, width: dims.width, height: dims.height };
    } catch {
      return null;
    }
  }
}

module.exports = { ContentAddressedMedia, MEDIA_ID_RE, IMAGE_EXTS, DOCUMENT_EXTS, AUDIO_EXTS, MIME_BY_EXT };
