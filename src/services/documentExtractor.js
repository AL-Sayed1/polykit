const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const cheerio = require('cheerio');

/**
 * Extracts entries from an uncompressed or Deflate-compressed ZIP buffer (used for Office XML formats).
 */
function extractZipEntries(buf, maxEntryBytes = 5 * 1024 * 1024) {
  const entries = new Map();
  if (!Buffer.isBuffer(buf) || buf.length < 22) return entries;

  const minOffset = Math.max(0, buf.length - 65558);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= minOffset; i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return entries;

  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const cdSize = buf.readUInt32LE(eocdOffset + 12);
  let ptr = cdOffset;
  const cdEnd = Math.min(buf.length, cdOffset + cdSize);

  while (ptr + 46 <= cdEnd && buf.readUInt32LE(ptr) === 0x02014b50) {
    const compression = buf.readUInt16LE(ptr + 10);
    const compressedSize = buf.readUInt32LE(ptr + 20);
    const uncompressedSize = buf.readUInt32LE(ptr + 24);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const localOffset = buf.readUInt32LE(ptr + 42);
    const entryName = buf.toString('utf8', ptr + 46, ptr + 46 + nameLen);
    ptr += 46 + nameLen + extraLen + commentLen;

    if (entryName.endsWith('/') || uncompressedSize > maxEntryBytes) continue;
    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) continue;

    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buf.length || compressedSize > maxEntryBytes) continue;

    const rawSlice = buf.subarray(dataStart, dataEnd);
    try {
      if (compression === 0) {
        entries.set(entryName, rawSlice);
      } else if (compression === 8) {
        entries.set(entryName, zlib.inflateRawSync(rawSlice, { maxOutputLength: maxEntryBytes }));
      }
    } catch {
      // Skip corrupt or unsupported compressed entries
    }
  }
  return entries;
}

function extractXmlTagTexts(xmlText, containerSelector, leafSelector) {
  const $ = cheerio.load(xmlText, { xmlMode: true });
  const lines = [];
  if (containerSelector) {
    $(containerSelector).each((_, el) => {
      const parts = [];
      if (leafSelector) {
        $(el)
          .find(leafSelector)
          .each((__, leaf) => {
            const t = $(leaf).text();
            if (t) parts.push(t);
          });
      }
      const line = (parts.length ? parts.join(' ') : $(el).text()).replace(/\s+/g, ' ').trim();
      if (line) lines.push(line);
    });
  }
  if (!lines.length) {
    const fallback = $.root().text().replace(/\s+/g, ' ').trim();
    if (fallback) lines.push(fallback);
  }
  return lines.join('\n');
}

function extractOfficeXmlText(buf, ext) {
  const entries = extractZipEntries(buf);
  if (!entries.size) {
    return { text: '', method: 'office-zip-empty' };
  }

  if (ext === '.pptx') {
    const slideNames = [...entries.keys()]
      .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
      .sort((a, b) => {
        const na = Number((a.match(/slide(\d+)\.xml/i) || [])[1] || 0);
        const nb = Number((b.match(/slide(\d+)\.xml/i) || [])[1] || 0);
        return na - nb;
      });
    const out = [];
    for (const slideName of slideNames) {
      const num = (slideName.match(/slide(\d+)\.xml/i) || [])[1] || '?';
      const slideText = extractXmlTagTexts(entries.get(slideName).toString('utf8'), 'a\\:p, p', 'a\\:t, t');
      let notesText = '';
      const notesBuf = entries.get(`ppt/notesSlides/notesSlide${num}.xml`);
      if (notesBuf) {
        notesText = extractXmlTagTexts(notesBuf.toString('utf8'), 'a\\:p, p', 'a\\:t, t');
      }
      if (slideText || notesText) {
        out.push(`--- Slide ${num} ---\n${slideText}${notesText ? `\n[Notes] ${notesText}` : ''}`);
      }
    }
    return { text: out.join('\n\n').trim(), method: 'pptx-xml' };
  }

  if (ext === '.docx') {
    const docBuf = entries.get('word/document.xml');
    const text = docBuf ? extractXmlTagTexts(docBuf.toString('utf8'), 'w\\:p, p', 'w\\:t, t') : '';
    return { text: text.trim(), method: 'docx-xml' };
  }

  if (ext === '.xlsx') {
    const sharedStrings = [];
    const ssBuf = entries.get('xl/sharedStrings.xml');
    if (ssBuf) {
      const $ss = cheerio.load(ssBuf.toString('utf8'), { xmlMode: true });
      $ss('si').each((_, si) => {
        sharedStrings.push($ss(si).text().replace(/\s+/g, ' ').trim());
      });
    }
    const sheetNames = [...entries.keys()]
      .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const out = [];
    for (const sheetName of sheetNames) {
      const $sh = cheerio.load(entries.get(sheetName).toString('utf8'), { xmlMode: true });
      const rows = [];
      $sh('row').each((_, rowEl) => {
        const cells = [];
        $sh(rowEl)
          .find('c')
          .each((__, cEl) => {
            const type = $sh(cEl).attr('t');
            const vText = $sh(cEl).find('v').text();
            const isText = $sh(cEl).find('is').text();
            let val = isText || vText || '';
            if (type === 's' && /^\d+$/.test(vText)) {
              val = sharedStrings[Number(vText)] ?? vText;
            }
            if (val !== '') cells.push(val);
          });
        if (cells.length) rows.push(cells.join('\t'));
      });
      if (rows.length) {
        out.push(`--- ${path.basename(sheetName, '.xml')} ---\n${rows.join('\n')}`);
      }
    }
    return { text: out.join('\n\n').trim(), method: 'xlsx-xml' };
  }

  return { text: '', method: 'office-unsupported' };
}

function decodePdfStringLiteral(raw) {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\')
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));
}

function decodePdfHexString(hexRaw) {
  const hex = String(hexRaw || '').replace(/\s+/g, '');
  if (!hex) return '';
  const padded = hex.length % 2 === 1 ? `${hex}0` : hex;
  const bytes = Buffer.from(padded, 'hex');
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      const code = (bytes[i] << 8) | bytes[i + 1];
      if (code >= 0x20 || code === 0x09 || code === 0x0a || code === 0x0d) {
        out += String.fromCharCode(code);
      }
    }
    return out;
  }
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    if (b >= 0x20 && b !== 0x7f) out += String.fromCharCode(b);
  }
  return out;
}

function extractPdfTextFallback(buf) {
  const latin = buf.toString('latin1');
  const chunks = [];
  const streamRe = /stream\r?\n([\s\S]*?)\r?\n?endstream/g;
  let match;
  while ((match = streamRe.exec(latin)) !== null) {
    const rawStream = Buffer.from(match[1], 'latin1');
    let decoded = '';
    try {
      decoded = zlib.inflateSync(rawStream).toString('latin1');
    } catch {
      decoded = match[1];
    }
    const btBlocks = decoded.match(/BT[\s\S]*?ET/g) || [];
    for (const block of btBlocks) {
      const opRe = /\[([^\]]+)\]\s*TJ|\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj|<([0-9a-fA-F\s]+)>\s*Tj/g;
      let opMatch;
      const lineParts = [];
      let matchedOp = false;
      while ((opMatch = opRe.exec(block)) !== null) {
        matchedOp = true;
        if (opMatch[1] !== undefined) {
          const arrBody = opMatch[1];
          const tokRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)|<([0-9a-fA-F\s]+)>|(-?\d+(?:\.\d+)?)/g;
          let tok;
          let tjText = '';
          while ((tok = tokRe.exec(arrBody)) !== null) {
            if (tok[1] !== undefined) {
              tjText += decodePdfStringLiteral(tok[1]);
            } else if (tok[2] !== undefined) {
              tjText += decodePdfHexString(tok[2]);
            } else if (tok[3] !== undefined) {
              const kern = Number(tok[3]);
              if (Number.isFinite(kern) && kern <= -120 && !tjText.endsWith(' ')) {
                tjText += ' ';
              }
            }
          }
          if (tjText.trim()) lineParts.push(tjText.trim());
        } else if (opMatch[2] !== undefined) {
          const piece = decodePdfStringLiteral(opMatch[2]);
          if (piece.trim()) lineParts.push(piece.trim());
        } else if (opMatch[3] !== undefined) {
          const piece = decodePdfHexString(opMatch[3]);
          if (piece.trim()) lineParts.push(piece.trim());
        }
      }
      if (!matchedOp) {
        const strRe = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
        let strMatch;
        while ((strMatch = strRe.exec(block)) !== null) {
          const piece = decodePdfStringLiteral(strMatch[1]);
          if (piece.trim()) lineParts.push(piece.trim());
        }
      }
      if (lineParts.length) chunks.push(lineParts.join(' '));
    }
  }
  return chunks.join('\n').replace(/[ \t]+\n/g, '\n').trim();
}

function extractPdfText(buf) {
  const tmpPdf = path.join(os.tmpdir(), `polykit-read-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.pdf`);
  try {
    fs.writeFileSync(tmpPdf, buf);
    const stdout = execFileSync('pdftotext', ['-layout', '-nopgbrk', tmpPdf, '-'], {
      timeout: 10000,
      maxBuffer: 12 * 1024 * 1024,
      encoding: 'utf8',
    });
    return { text: String(stdout || '').trim(), method: 'pdftotext' };
  } catch {
    const fallbackText = extractPdfTextFallback(buf);
    return { text: fallbackText, method: 'pdf-js-fallback' };
  } finally {
    try {
      if (fs.existsSync(tmpPdf)) fs.unlinkSync(tmpPdf);
    } catch {
      // ignore temp PDF cleanup error
    }
  }
}

/**
 * Extracts plain text from PDF, Office XML (.pptx/.docx/.xlsx), HTML, and text/code buffers.
 */
function extractMaterialText(buf, { filename = '', mimetype = '' } = {}) {
  const ext = path.extname(String(filename || '')).toLowerCase();
  const mime = String(mimetype || '').toLowerCase();

  if (ext === '.html' || ext === '.htm' || mime.includes('text/html')) {
    const $ = cheerio.load(buf.toString('utf8'));
    $('script, style, noscript').remove();
    const text = $.text()
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return { text, method: 'html-cheerio' };
  }

  if (
    ext === '.pptx' ||
    ext === '.docx' ||
    ext === '.xlsx' ||
    mime.includes('presentationml') ||
    mime.includes('wordprocessingml') ||
    mime.includes('spreadsheetml')
  ) {
    const inferredExt =
      ext ||
      (mime.includes('presentationml') ? '.pptx' : mime.includes('wordprocessingml') ? '.docx' : '.xlsx');
    return extractOfficeXmlText(buf, inferredExt);
  }

  if (ext === '.pdf' || mime.includes('application/pdf') || buf.subarray(0, 4).toString('ascii') === '%PDF') {
    return extractPdfText(buf);
  }

  const textExts = new Set([
    '.txt', '.md', '.csv', '.tsv', '.json', '.xml', '.yaml', '.yml',
    '.js', '.mjs', '.cjs', '.ts', '.py', '.java', '.c', '.cpp', '.h',
    '.cs', '.sql', '.css', '.log', '.ini', '.conf', '.sh',
  ]);
  if (textExts.has(ext) || mime.startsWith('text/') || mime.includes('json') || mime.includes('xml')) {
    return { text: buf.toString('utf8'), method: 'utf8-text' };
  }

  return { text: '', method: 'unsupported-binary' };
}

module.exports = {
  extractMaterialText,
  extractZipEntries,
};
