const fs = require('fs');
const os = require('os');
const path = require('path');
const { SyncJobs, fileProgress } = require('./syncJobs');
const { getUserDataDir } = require('./configStore');
const { extractMaterialText } = require('./documentExtractor');
const { writeJsonAtomic, atomicCopyFile } = require('./storage/atomicJson');
const { withLock } = require('./storage/revisionedFile');

const MAX_INDEXED_CHARS = 120000;
const MAX_EXTRACT_BYTES = 20 * 1024 * 1024;
const MAX_VAULT_DOWNLOAD_BYTES = 50 * 1024 * 1024;
const MAX_COURSE_FILES = 120;

const INDEXABLE_EXTS = new Set([
  '.pdf', '.pptx', '.docx', '.xlsx', '.html', '.htm',
  '.txt', '.md', '.csv', '.tsv', '.json', '.xml',
  '.js', '.ts', '.py', '.java', '.c', '.cpp', '.sql',
]);

function normalizeFileUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    u.searchParams.delete('token');
    u.searchParams.delete('wstoken');
    u.searchParams.delete('forcedownload');
    u.pathname = u.pathname.replace(/\/webservice\/pluginfile\.php\//i, '/pluginfile.php/');
    return u.toString();
  } catch {
    return s
      .replace(/([?&])(token|wstoken|forcedownload)=[^&]+(&|$)/gi, (_, sep, _k, tail) => (tail ? sep : ''))
      .replace(/[?&]$/, '')
      .replace(/\/webservice\/pluginfile\.php\//i, '/pluginfile.php/');
  }
}

function normalizeIndexedText(rawText) {
  return String(rawText || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_INDEXED_CHARS);
}

function sanitizeFilename(name, fallback = 'file') {
  const cleaned = path
    .basename(String(name || '').trim())
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_')
    .replace(/^\.+/, '')
    .trim();
  return cleaned || fallback;
}

function sanitizeDirSegment(name, fallback = 'General', maxLen = 64) {
  const cleaned = String(name || '')
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, maxLen)
    .replace(/[.\s]+$/g, '');
  return cleaned || fallback;
}

function isSubPath(parentDir, targetPath) {
  if (!parentDir || !targetPath) return false;
  const rel = path.relative(path.resolve(parentDir), path.resolve(targetPath));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

const atomicMoveOrCopyFile = atomicCopyFile;

function pruneEmptyDirs(dirPath, stopAtDir) {
  let cur = path.resolve(dirPath);
  const stop = path.resolve(stopAtDir);
  while (cur && cur !== stop && isSubPath(stop, cur)) {
    try {
      if (!fs.existsSync(cur)) break;
      const entries = fs.readdirSync(cur);
      if (entries.length > 0) break;
      fs.rmdirSync(cur);
      cur = path.dirname(cur);
    } catch {
      break;
    }
  }
}

function sleep(ms) {
  return ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
}

function extractLocationLabel(rawText, hitIndex, fallbackLabel = '') {
  if (hitIndex < 0) return fallbackLabel;
  const before = rawText.slice(Math.max(0, hitIndex - 12000), hitIndex);
  const slideMatches = [...before.matchAll(/---\s*Slide\s+(\d+)\s*---/gi)];
  if (slideMatches.length) {
    return `Slide ${slideMatches[slideMatches.length - 1][1]}`;
  }
  const sheetMatches = [...before.matchAll(/---\s*sheet(\d+)\s*---/gi)];
  if (sheetMatches.length) {
    return `Sheet ${sheetMatches[sheetMatches.length - 1][1]}`;
  }
  return fallbackLabel;
}

function buildCleanSnippet(rawText, hitIndex, termLen = 0) {
  if (!rawText || hitIndex < 0) return '';
  let start = Math.max(0, hitIndex - 48);
  let end = Math.min(rawText.length, hitIndex + Math.max(termLen, 4) + 92);

  if (start > 0) {
    const nextSpace = rawText.indexOf(' ', start);
    if (nextSpace > start && nextSpace < hitIndex - 6) start = nextSpace + 1;
  }
  if (end < rawText.length) {
    const prevSpace = rawText.lastIndexOf(' ', end);
    if (prevSpace > hitIndex + termLen) end = prevSpace;
  }

  let body = rawText
    .slice(start, end)
    .replace(/(?:---\s*)?(?:Slide\s+\d+|sheet\d+)\s*---/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!body) return '';
  return `${start > 0 ? '…' : ''}${body}${end < rawText.length ? '…' : ''}`;
}

function countTermOccurrences(haystackLower, terms) {
  let total = 0;
  for (const t of terms) {
    let idx = 0;
    let perTerm = 0;
    while ((idx = haystackLower.indexOf(t, idx)) !== -1) {
      perTerm += 1;
      idx += t.length;
      if (perTerm >= 50) break;
    }
    total += perTerm;
  }
  return total;
}

/**
 * Per-course Offline Study Vault + Full-Text Spotlight Search Index.
 */
class OfflineVault {
  constructor(opts = {}) {
    if (typeof opts === 'string' && opts.trim()) {
      this.indexDir = path.resolve(opts);
      this.rootDir = this.indexDir;
      this.customDir = '';
      this.getCustomDir = null;
    } else {
      const dataDir = opts && typeof opts === 'object' ? opts.dataDir : null;
      this.indexDir = path.join(dataDir || getUserDataDir(), 'offline_vault');
      this.rootDir = this.indexDir;
      this.customDir = opts && typeof opts.customDir === 'string' && opts.customDir.trim() ? path.resolve(opts.customDir.trim()) : '';
      this.getCustomDir = opts && typeof opts.getCustomDir === 'function' ? opts.getCustomDir : null;
    }
    this.indexPath = path.join(this.indexDir, 'search_index.json');
    this._customDirOverride = undefined;
    this._syncJobs = new SyncJobs();
    this._lastSeenGetterDir = this._readGetterDir();
  }

  _readGetterDir() {
    if (typeof this.getCustomDir !== 'function') return null;
    try {
      const dynamic = this.getCustomDir();
      if (typeof dynamic === 'string') return dynamic.trim();
    } catch {
      // ignore
    }
    return null;
  }

  getFilesDir() {
    const fromGetter = this._readGetterDir();
    if (fromGetter !== null && fromGetter !== this._lastSeenGetterDir) {
      this._lastSeenGetterDir = fromGetter;
      this._customDirOverride = undefined;
    }
    const raw =
      this._customDirOverride !== undefined
        ? this._customDirOverride
        : fromGetter !== null
          ? fromGetter
          : this.customDir;
    const trimmed = String(raw || '').trim();
    return trimmed ? path.resolve(trimmed) : this.indexDir;
  }

  _resolveCourseFolder(filesDir, idx, cidStr, courseShortname = '') {
    const existingCourse = idx?.courses?.[cidStr];
    const baseName = sanitizeDirSegment(courseShortname || existingCourse?.courseShortname || `Course_${cidStr}`, `Course_${cidStr}`, 48);
    let candidate = path.join(filesDir, baseName);

    const claimedByOther = Object.entries(idx?.courses || {}).some(([otherId, info]) => {
      if (String(otherId) === String(cidStr) || !info?.courseDir) return false;
      return path.resolve(info.courseDir) === path.resolve(candidate);
    });
    if (claimedByOther) {
      candidate = path.join(filesDir, `${baseName}_${cidStr}`);
    }
    return candidate;
  }

  _indexStamp() {
    try {
      const st = fs.statSync(this.indexPath);
      return `${st.mtimeMs}:${st.size}:${st.ino}`;
    } catch { return ''; }
  }

  _buildUrlMap(files) {
    const map = new Map();
    for (const f of files || []) {
      const key = f.canonicalUrl || normalizeFileUrl(f.fileurl);
      if (!key) continue;
      let bucket = map.get(key);
      if (!bucket) { bucket = []; map.set(key, bucket); }
      bucket.push(f);
    }
    return map;
  }

  _loadIndex() {
    const stamp = this._indexStamp();
    if (stamp && this._idxCache?.stamp === stamp) return this._idxCache.idx;
    try {
      if (fs.existsSync(this.indexPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.indexPath, 'utf8'));
        if (parsed && typeof parsed.courses === 'object' && Array.isArray(parsed.files)) {
          if (stamp) this._idxCache = { stamp, idx: parsed, byUrl: this._buildUrlMap(parsed.files) };
          return parsed;
        }
      }
    } catch {
      // recover cleanly
    }
    this._idxCache = null;
    return { version: 2, courses: {}, files: [] };
  }

  _saveIndex(idx) {
    withLock(this.indexPath, () => {
      const payload = { version: 2, ...idx };
      writeJsonAtomic(this.indexPath, payload, { mode: 0o600, pretty: true });
      this._idxCache = { stamp: this._indexStamp(), idx: payload, byUrl: this._buildUrlMap(payload.files) };
    });
  }

  getDetailedStatus() {
    const idx = this._loadIndex();
    const filesDir = this.getFilesDir();
    const isCustomDir = path.resolve(filesDir) !== path.resolve(this.indexDir);
    const filesByCourse = new Map();

    for (const f of idx.files || []) {
      const cid = String(f.courseId);
      if (!filesByCourse.has(cid)) filesByCourse.set(cid, []);
      filesByCourse.get(cid).push(f);
    }

    const courses = {};
    const courseList = [];
    let totalBytes = 0;

    for (const [cid, meta] of Object.entries(idx.courses || {})) {
      const cFiles = filesByCourse.get(String(cid)) || [];
      let courseBytes = 0;
      let indexedTextCount = 0;
      for (const f of cFiles) {
        let fSize = Number(f.filesize || 0);
        if ((!fSize || fSize <= 0) && f.localPath) {
          try {
            if (fs.existsSync(f.localPath)) fSize = fs.statSync(f.localPath).size;
          } catch {
            // ignore
          }
        }
        courseBytes += Math.max(0, fSize);
        if (typeof f.text === 'string' && f.text.trim().length > 0) indexedTextCount += 1;
      }
      totalBytes += courseBytes;
      const entry = {
        ...meta,
        courseId: String(cid),
        fileCount: cFiles.length,
        totalBytes: courseBytes,
        indexedTextCount,
        courseDir: meta.courseDir || (cFiles[0]?.localPath ? path.dirname(path.dirname(cFiles[0].localPath)) : path.join(filesDir, String(cid))),
      };
      courses[cid] = entry;
      courseList.push(entry);
    }

    courseList.sort((a, b) => String(b.syncedAt || '').localeCompare(String(a.syncedAt || '')));
    return {
      courses,
      courseList,
      totalFiles: (idx.files || []).length,
      totalBytes,
      filesDir,
      defaultDir: this.indexDir,
      isCustomDir,
    };
  }

  getStatus() {
    const detail = this.getDetailedStatus();
    return {
      courses: detail.courses,
      courseList: detail.courseList,
      totalFiles: detail.totalFiles,
      totalBytes: detail.totalBytes,
      filesDir: detail.filesDir,
      defaultDir: detail.defaultDir,
      isCustomDir: detail.isCustomDir,
      syncing: this.getSyncJobs(),
    };
  }

  getSyncJobs() {
    return this._syncJobs.list();
  }

  onSyncProgress(listener) {
    return this._syncJobs.listen(listener);
  }

  setCustomDir(newDirPath = '', { migrate = true } = {}) {
    const trimmed = String(newDirPath || '').trim();
    const prevFilesDir = this.getFilesDir();
    const targetDir = trimmed ? path.resolve(trimmed) : this.indexDir;
    if (trimmed) {
      const parsed = path.parse(targetDir);
      const norm = targetDir.toLowerCase();
      const home = path.resolve(os.homedir()).toLowerCase();
      const forbiddenRoots = new Set([
        parsed.root.toLowerCase(),
        home,
        '/etc', '/usr', '/bin', '/sbin', '/var', '/system', '/library', '/applications',
        'c:\\windows', 'c:\\program files', 'c:\\program files (x86)', 'c:\\users',
      ]);
      if (forbiddenRoots.has(norm) || norm.startsWith('c:\\windows\\') || norm.startsWith('/system/')) {
        throw new Error('Choose a dedicated subfolder for Offline Vault storage, not a system or home root folder.');
      }
    }
    fs.mkdirSync(targetDir, { recursive: true });

    this.customDir = trimmed ? targetDir : '';
    this._customDirOverride = trimmed ? targetDir : '';
    this._lastSeenGetterDir = this._readGetterDir();
    const idx = this._loadIndex();

    if (migrate && path.resolve(prevFilesDir) !== path.resolve(targetDir)) {
      const usedPaths = new Set();
      const filesByCourse = new Map();
      for (const f of idx.files || []) {
        const cid = String(f.courseId);
        if (!filesByCourse.has(cid)) filesByCourse.set(cid, []);
        filesByCourse.get(cid).push(f);
      }

      const nextFiles = [];
      for (const [cid, cFiles] of filesByCourse.entries()) {
        const meta = idx.courses[cid] || {};
        const courseDir = this._resolveCourseFolder(targetDir, idx, cid, meta.courseShortname || cFiles[0]?.courseShortname || '');
        const oldCourseDirs = new Set();

        for (const f of cFiles) {
          const secDir = path.join(courseDir, sanitizeDirSegment(f.section || 'General', 'General', 56));
          const safeName = sanitizeFilename(f.filename, 'file');
          const ext = path.extname(safeName);
          const stem = ext ? safeName.slice(0, -ext.length) : safeName;
          let destPath = path.join(secDir, safeName);
          let n = 2;
          while (usedPaths.has(path.resolve(destPath))) {
            destPath = path.join(secDir, `${stem}_${n++}${ext}`);
          }
          usedPaths.add(path.resolve(destPath));

          if (f.localPath && fs.existsSync(f.localPath)) {
            const oldPath = path.resolve(f.localPath);
            if (oldPath !== path.resolve(destPath)) {
              try {
                atomicMoveOrCopyFile(oldPath, destPath);
                if (isSubPath(prevFilesDir, oldPath) || isSubPath(this.indexDir, oldPath)) {
                  oldCourseDirs.add(path.dirname(oldPath));
                  try {
                    fs.unlinkSync(oldPath);
                  } catch {
                    // non-fatal
                  }
                }
                nextFiles.push({ ...f, localPath: destPath });
                continue;
              } catch {
                // Keep original localPath if copy fails so nothing is lost
                nextFiles.push(f);
                continue;
              }
            }
          }
          nextFiles.push(f);
        }

        for (const oldDir of oldCourseDirs) {
          pruneEmptyDirs(oldDir, prevFilesDir);
          pruneEmptyDirs(oldDir, this.indexDir);
        }
        if (idx.courses[cid]) {
          idx.courses[cid] = { ...idx.courses[cid], courseDir };
        }
      }

      idx.files = nextFiles;
      this._saveIndex(idx);
    }

    return this.getDetailedStatus();
  }

  removeCourse(courseId) {
    const cid = String(courseId);
    const idx = this._loadIndex();
    const filesDir = this.getFilesDir();
    const prevEntry = idx.courses[cid] || null;
    const removedFiles = (idx.files || []).filter((f) => String(f.courseId) === cid);

    for (const f of removedFiles) {
      if (f.localPath && (isSubPath(filesDir, f.localPath) || isSubPath(this.indexDir, f.localPath))) {
        try {
          if (fs.existsSync(f.localPath)) fs.unlinkSync(f.localPath);
          pruneEmptyDirs(path.dirname(f.localPath), filesDir);
          pruneEmptyDirs(path.dirname(f.localPath), this.indexDir);
        } catch {
          // ignore
        }
      }
    }

    delete idx.courses[cid];
    idx.files = (idx.files || []).filter((f) => String(f.courseId) !== cid);
    this._saveIndex(idx);

    const dirsToRemove = [path.join(this.indexDir, cid)];
    if (prevEntry?.courseDir && (isSubPath(filesDir, prevEntry.courseDir) || isSubPath(this.indexDir, prevEntry.courseDir))) {
      dirsToRemove.push(prevEntry.courseDir);
    }
    for (const d of dirsToRemove) {
      try {
        if (fs.existsSync(d)) fs.rmSync(d, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
    return this.getStatus();
  }

  findLocalFile({ fileurl = '', filename = '', courseId = null, timemodified = 0, filesize = 0 } = {}) {
    const idx = this._loadIndex();
    const targetCanon = normalizeFileUrl(fileurl);
    const cidFilter = courseId !== null && courseId !== undefined ? String(courseId) : '';
    const cleanName = String(filename || '').trim().toLowerCase();
    const candidates = targetCanon && this._idxCache?.byUrl
      ? (this._idxCache.byUrl.get(targetCanon) || [])
      : (idx.files || []);

    for (const f of candidates) {
      if (cidFilter && String(f.courseId) !== cidFilter) continue;
      const recCanon = f.canonicalUrl || normalizeFileUrl(f.fileurl);
      const urlMatch = targetCanon && recCanon && recCanon === targetCanon;
      const nameMatch = !targetCanon && cleanName && String(f.filename || '').trim().toLowerCase() === cleanName;
      if (!urlMatch && !nameMatch) continue;

      if (!f.localPath || !fs.existsSync(f.localPath)) continue;
      let stat;
      try {
        stat = fs.statSync(f.localPath);
      } catch {
        continue;
      }
      if (!stat.isFile() || stat.size <= 0) continue;

      const reqMtime = Number(timemodified || 0);
      const recMtime = Number(f.timemodified || 0);
      if (reqMtime > 0 && recMtime > 0 && reqMtime > recMtime) {
        continue;
      }
      const reqSize = Number(filesize || 0);
      const recSize = Number(f.filesize || 0);
      if (reqSize > 0 && recSize > 0 && reqSize !== recSize) {
        continue;
      }

      return {
        localPath: f.localPath,
        filename: f.filename,
        courseId: f.courseId,
        courseShortname: f.courseShortname || '',
        timemodified: recMtime,
        filesize: recSize || stat.size,
      };
    }
    return null;
  }

  indexLocalBuffer(entry, buf) {
    const idx = this._loadIndex();
    const extracted = extractMaterialText(buf, { filename: entry.filename, mimetype: entry.mimetype || '' });
    const cleanText = normalizeIndexedText(extracted.text);
    const canonicalUrl = normalizeFileUrl(entry.fileurl);

    const record = {
      courseId: String(entry.courseId),
      courseShortname: String(entry.courseShortname || ''),
      moduleName: String(entry.moduleName || entry.filename || ''),
      section: String(entry.section || ''),
      filename: String(entry.filename || ''),
      localPath: String(entry.localPath || ''),
      fileurl: String(entry.fileurl || ''),
      canonicalUrl,
      timemodified: Number(entry.timemodified || 0),
      filesize: Number(entry.filesize || buf?.length || 0),
      mimetype: String(entry.mimetype || ''),
      method: extracted.method || '',
      text: cleanText,
      indexedAt: new Date().toISOString(),
    };

    const existingIdx = idx.files.findIndex(
      (f) =>
        String(f.courseId) === record.courseId &&
        ((canonicalUrl && (f.canonicalUrl || normalizeFileUrl(f.fileurl)) === canonicalUrl) ||
          (f.filename === record.filename && f.fileurl === record.fileurl))
    );
    if (existingIdx >= 0) idx.files[existingIdx] = record;
    else idx.files.push(record);

    const cid = record.courseId;
    const countForCourse = idx.files.filter((f) => String(f.courseId) === cid).length;
    idx.courses[cid] = {
      courseId: cid,
      courseShortname: record.courseShortname,
      fileCount: countForCourse,
      syncedAt: record.indexedAt,
      autoSync: true,
    };
    this._saveIndex(idx);
    return record;
  }

  /** Downloads a course's files; a course already being synced is not started twice. */
  syncCourse(moodleClient, courseId, courseShortname = '', options = {}) {
    return this._syncJobs.run(courseId, (report) => this._downloadCourse(moodleClient, courseId, courseShortname, options, report));
  }

  async _downloadCourse(
    moodleClient,
    courseId,
    courseShortname,
    { forceRefresh = false, downloadManager = null, politeDelayMs = 450, courseFullname = '', providerId = '' },
    report
  ) {
    const cidStr = String(courseId ?? '').trim();
    const resolvedProvider = String(providerId || moodleClient?.id || (cidStr.includes(':') ? cidStr.split(':')[0] : '')).trim();
    const cid = /^\d+$/.test(cidStr) ? Number(cidStr) : cidStr;
    let failedFiles = 0;
    let lastError = '';
    const sections = typeof moodleClient.listCourseFiles === 'function'
      ? await moodleClient.listCourseFiles(cid, Boolean(forceRefresh))
      : await moodleClient.getCourseContents(cid, Boolean(forceRefresh));
    const normUrl = typeof moodleClient.normalizeUrl === 'function'
      ? (u) => moodleClient.normalizeUrl(u)
      : normalizeFileUrl;
    const candidates = [];
    const seenUrls = new Set();

    for (const sec of sections || []) {
      for (const mod of sec.modules || []) {
        for (const f of mod.files || []) {
          if (!f.fileurl || f.type === 'url') continue;
          const canon = normUrl(f.fileurl);
          if (canon && seenUrls.has(canon)) continue;
          if (Number(f.filesize || 0) > MAX_VAULT_DOWNLOAD_BYTES) continue;
          if (canon) seenUrls.add(canon);
          candidates.push({
            courseId: cid,
            courseShortname: courseShortname || `Course ${cid}`,
            section: sec.name || 'General',
            moduleName: mod.name || f.filename || 'File',
            filename: f.filename || 'file',
            fileurl: f.fileurl,
            canonicalUrl: canon,
            filesize: Number(f.filesize || 0),
            timemodified: Number(f.timemodified || 0),
            mimetype: f.mimetype || '',
          });
        }
      }
    }

    const capped = candidates.slice(0, MAX_COURSE_FILES);
    const idx = this._loadIndex();
    const filesDir = this.getFilesDir();
    const courseDir = this._resolveCourseFolder(filesDir, idx, cidStr, courseShortname);
    fs.mkdirSync(courseDir, { recursive: true });

    const prevCourseFiles = (idx.files || []).filter((f) => String(f.courseId) === cidStr);
    // A site that hides a finished course, or answers badly, lists nothing: that must not empty the vault.
    if (!candidates.length && prevCourseFiles.length) throw new Error('The course lists no files right now. Your saved copies were kept.');
    const prevByCanon = new Map();
    for (const prev of prevCourseFiles) {
      const k = prev.canonicalUrl || normalizeFileUrl(prev.fileurl) || prev.filename;
      if (k) prevByCanon.set(k, prev);
    }

    const usedPaths = new Set();
    const reservePath = (sectionName, filename) => {
      const secDir = path.join(courseDir, sanitizeDirSegment(sectionName || 'General', 'General', 56));
      fs.mkdirSync(secDir, { recursive: true });
      const safeName = sanitizeFilename(filename, 'file');
      const ext = path.extname(safeName);
      const stem = ext ? safeName.slice(0, -ext.length) : safeName;
      let candidate = path.join(secDir, safeName);
      let n = 2;
      while (usedPaths.has(path.resolve(candidate))) {
        candidate = path.join(secDir, `${stem}_${n++}${ext}`);
      }
      usedPaths.add(path.resolve(candidate));
      return candidate;
    };

    const nextCourseFiles = [];
    let added = 0;
    let updated = 0;
    let unchanged = 0;
    let networkRequests = 0;

    const progress = fileProgress(capped, report);

    for (const [position, item] of capped.entries()) {
      progress.at(position);
      const prev = prevByCanon.get(item.canonicalUrl || item.filename) || null;
      const targetPath = reservePath(item.section, item.filename);

      let prevExists = false;
      let prevDiskSize = 0;
      if (prev?.localPath) {
        try {
          if (fs.existsSync(prev.localPath)) {
            const st = fs.statSync(prev.localPath);
            prevExists = st.isFile() && st.size > 0;
            prevDiskSize = st.size;
          }
        } catch {
          prevExists = false;
        }
      }

      let targetExists = false;
      let targetDiskSize = 0;
      try {
        if (fs.existsSync(targetPath)) {
          const st = fs.statSync(targetPath);
          targetExists = st.isFile() && st.size > 0;
          targetDiskSize = st.size;
        }
      } catch {
        targetExists = false;
      }

      const fileExists = prevExists || targetExists;
      const diskSize = prevExists ? prevDiskSize : targetDiskSize;
      const prevMtime = Number(prev?.timemodified || 0);
      const nextMtime = Number(item.timemodified || 0);
      const prevSize = Number(prev?.filesize || 0);
      const nextSize = Number(item.filesize || 0);

      const mtimeChanged = nextMtime > 0 && prevMtime > 0 && nextMtime > prevMtime;
      const sizeChanged = nextSize > 0 && prevSize > 0 && nextSize !== prevSize;
      const isSameFile = Boolean(prev && fileExists && !mtimeChanged && !sizeChanged);

      if (isSameFile) {
        let finalPath = prevExists ? prev.localPath : targetPath;
        if (prevExists && path.resolve(prev.localPath) !== path.resolve(targetPath)) {
          try {
            atomicMoveOrCopyFile(prev.localPath, targetPath);
            finalPath = targetPath;
          } catch {
            finalPath = prev.localPath;
          }
        }

        // Self-healing extraction: re-extract locally if text was empty and file is indexable
        const ext = path.extname(String(item.filename || '')).toLowerCase();
        let cleanText = prev.text || '';
        let method = prev.method || '';
        if (!cleanText && (!ext || INDEXABLE_EXTS.has(ext)) && diskSize > 0 && diskSize <= MAX_EXTRACT_BYTES) {
          try {
            const buf = fs.readFileSync(finalPath);
            const extracted = extractMaterialText(buf, { filename: item.filename, mimetype: item.mimetype });
            cleanText = normalizeIndexedText(extracted.text);
            method = extracted.method || method;
          } catch {
            // ignore extraction failure
          }
        }

        nextCourseFiles.push({
          ...prev,
          localPath: finalPath,
          courseShortname: item.courseShortname,
          section: item.section,
          moduleName: item.moduleName,
          filename: item.filename,
          canonicalUrl: item.canonicalUrl,
          timemodified: nextMtime || prevMtime,
          filesize: nextSize || prevSize || diskSize,
          mimetype: item.mimetype || prev.mimetype || '',
          method,
          text: cleanText,
        });
        unchanged += 1;
        continue;
      }

      try {
        if (networkRequests > 0 && politeDelayMs > 0) {
          await sleep(politeDelayMs);
        }
        networkRequests += 1;

        if (downloadManager && typeof downloadManager.downloadToPath === 'function') {
          await downloadManager.downloadToPath(moodleClient, item.fileurl, targetPath, {
            stallTimeoutMs: 45000,
            onProgress: progress.bytes(position),
          });
        } else {
          await moodleClient.downloadFile(item.fileurl, targetPath, {
            timeoutMs: 0,
            stallTimeoutMs: 45000,
          });
        }

        const stat = fs.statSync(targetPath);
        const ext = path.extname(String(item.filename || '')).toLowerCase();
        let cleanText = '';
        let method = 'stored-binary';
        if ((!ext || INDEXABLE_EXTS.has(ext)) && stat.size <= MAX_EXTRACT_BYTES) {
          const buf = fs.readFileSync(targetPath);
          const extracted = extractMaterialText(buf, { filename: item.filename, mimetype: item.mimetype });
          cleanText = normalizeIndexedText(extracted.text);
          method = extracted.method || '';
        }

        nextCourseFiles.push({
          courseId: cidStr,
          courseShortname: item.courseShortname,
          moduleName: item.moduleName,
          section: item.section,
          filename: item.filename,
          localPath: targetPath,
          fileurl: item.fileurl,
          canonicalUrl: item.canonicalUrl,
          timemodified: nextMtime,
          filesize: nextSize || stat.size,
          mimetype: item.mimetype,
          method,
          text: cleanText,
          indexedAt: new Date().toISOString(),
        });
        if (prev) updated += 1;
        else added += 1;
      } catch (err) {
        failedFiles += 1;
        lastError = String(err?.message || err || 'Download failed').slice(0, 240);
        // Keep previous record if transient network failure occurs on refresh
        if (prev && fileExists) {
          nextCourseFiles.push(prev);
          unchanged += 1;
        }
      }
    }

    const activePaths = new Set(nextCourseFiles.map((f) => path.resolve(f.localPath)));
    let removed = 0;
    for (const prev of prevCourseFiles) {
      if (prev.localPath && !activePaths.has(path.resolve(prev.localPath))) {
        removed += 1;
        try {
          if (fs.existsSync(prev.localPath)) {
            fs.unlinkSync(prev.localPath);
            pruneEmptyDirs(path.dirname(prev.localPath), filesDir);
            pruneEmptyDirs(path.dirname(prev.localPath), this.indexDir);
          }
        } catch {
          // ignore cleanup failure
        }
      }
    }

    progress.at(capped.length);
    // Read the index again: another course may have been synced while this one was downloading.
    const latest = this._loadIndex();
    latest.files = (latest.files || []).filter((f) => String(f.courseId) !== cidStr).concat(nextCourseFiles);
    const syncedAt = new Date().toISOString();
    const totalBytes = nextCourseFiles.reduce((acc, f) => acc + Math.max(0, Number(f.filesize || 0)), 0);
    const indexedTextCount = nextCourseFiles.filter((f) => typeof f.text === 'string' && f.text.trim().length > 0).length;
    const prevMeta = latest.courses[cidStr] || {};
    latest.courses[cidStr] = {
      courseId: cidStr,
      providerId: resolvedProvider || prevMeta.providerId || '',
      courseShortname: courseShortname || prevMeta.courseShortname || `Course ${cid}`,
      courseFullname: courseFullname || prevMeta.courseFullname || '',
      courseDir,
      fileCount: nextCourseFiles.length,
      totalBytes,
      indexedTextCount,
      syncedAt,
      autoSync: true,
    };
    this._saveIndex(latest);

    return {
      success: true,
      courseId: cid,
      providerId: resolvedProvider || prevMeta.providerId || '',
      indexedFiles: nextCourseFiles.length,
      added,
      updated,
      unchanged,
      removed,
      failedFiles,
      ...(lastError ? { lastError } : {}),
      syncedAt,
      status: this.getStatus(),
    };
  }

  async syncAllTrackedCourses(
    moodleClient,
    { forceRefresh = true, downloadManager = null, politeDelayMs = 600, minIntervalMs = 20 * 60 * 1000 } = {}
  ) {
    const idx = this._loadIndex();
    const entries = Object.values(idx.courses || {});
    if (!entries.length) {
      return {
        success: true,
        coursesChecked: 0,
        totalAdded: 0,
        totalUpdated: 0,
        totalRemoved: 0,
        changed: false,
        status: this.getStatus(),
      };
    }

    const nowMs = Date.now();
    let coursesChecked = 0;
    let totalAdded = 0;
    let totalUpdated = 0;
    let totalRemoved = 0;
    const results = [];

    for (const entry of entries) {
      const entryId = String(entry.courseId ?? '');
      // Isolate tracked courses per provider so one LMS never syncs or deletes another LMS's courses.
      // Legacy unprefixed numeric entries without providerId belong to 'moodle'.
      if (moodleClient?.id) {
        const entryProvider = entry.providerId || (entryId.includes(':') ? entryId.split(':')[0] : 'moodle');
        if (entryProvider !== moodleClient.id) continue;
      }
      const lastSyncMs = entry.syncedAt ? Date.parse(entry.syncedAt) : 0;
      if (minIntervalMs > 0 && Number.isFinite(lastSyncMs) && nowMs - lastSyncMs < minIntervalMs) {
        continue;
      }
      try {
        const res = await this.syncCourse(moodleClient, entry.courseId, entry.courseShortname || '', {
          forceRefresh,
          downloadManager,
          politeDelayMs,
          courseFullname: entry.courseFullname || '',
        });
        coursesChecked += 1;
        totalAdded += res.added || 0;
        totalUpdated += res.updated || 0;
        totalRemoved += res.removed || 0;
        results.push({
          courseId: entry.courseId,
          courseShortname: entry.courseShortname || '',
          added: res.added || 0,
          updated: res.updated || 0,
          removed: res.removed || 0,
        });
      } catch {
        // skip single course failure cleanly
      }
    }

    return {
      success: true,
      coursesChecked,
      totalAdded,
      totalUpdated,
      totalRemoved,
      changed: totalAdded > 0 || totalUpdated > 0 || totalRemoved > 0,
      results,
      status: this.getStatus(),
    };
  }

  search(query, { courseCode = null, limit = 12 } = {}) {
    const rawTokens = String(query || '')
      .toLowerCase()
      .split(/\s+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const longTokens = rawTokens.filter((t) => t.length >= 2);
    const terms = longTokens.length ? longTokens : rawTokens;
    if (!terms.length) return [];

    const idx = this._loadIndex();
    const courseFilter = courseCode ? String(courseCode).toLowerCase() : '';
    const scored = [];

    for (const f of idx.files || []) {
      if (courseFilter && !String(f.courseShortname || '').toLowerCase().includes(courseFilter)) {
        continue;
      }
      const fnameLower = String(f.filename || '').toLowerCase();
      const modLower = String(f.moduleName || '').toLowerCase();
      const secLower = String(f.section || '').toLowerCase();
      const rawText = String(f.text || '');
      const textLower = rawText.toLowerCase();
      const haystack = `${fnameLower} ${modLower} ${secLower} ${textLower}`;
      if (!terms.every((t) => haystack.includes(t))) continue;

      let firstHit = -1;
      let matchedTerm = terms[0];
      for (const t of terms) {
        const pos = textLower.indexOf(t);
        if (pos !== -1 && (firstHit === -1 || pos < firstHit)) {
          firstHit = pos;
          matchedTerm = t;
        }
      }

      const matchCount = Math.max(1, countTermOccurrences(`${fnameLower} ${textLower}`, terms));
      const fnameHit = terms.every((t) => fnameLower.includes(t)) ? 100 : terms.some((t) => fnameLower.includes(t)) ? 35 : 0;
      const modHit = terms.some((t) => modLower.includes(t)) ? 20 : 0;
      const score = fnameHit + modHit + Math.min(40, matchCount * 4) + (firstHit >= 0 ? 10 : 0);

      const snippet = firstHit >= 0
        ? buildCleanSnippet(rawText, firstHit, matchedTerm.length)
        : '';
      const locationLabel = firstHit >= 0
        ? extractLocationLabel(rawText, firstHit, f.section || f.moduleName || '')
        : (f.section || f.moduleName || '');
      const ext = (path.extname(String(f.filename || '')).slice(1) || 'FILE').toUpperCase();

      scored.push({
        score,
        hit: {
          courseId: f.courseId,
          courseShortname: f.courseShortname,
          moduleName: f.moduleName,
          section: f.section,
          filename: f.filename,
          ext,
          localPath: f.localPath,
          fileurl: f.fileurl,
          providerId: idx.courses?.[String(f.courseId)]?.providerId || (String(f.courseId).includes(':') ? String(f.courseId).split(':')[0] : ''),
          mimetype: f.mimetype,
          timemodified: f.timemodified,
          snippet,
          locationLabel,
          matchCount,
          matchedTerms: terms,
        },
      });
    }

    scored.sort((a, b) => b.score - a.score || String(a.hit.filename).localeCompare(String(b.hit.filename)));
    return scored.slice(0, limit).map((x) => x.hit);
  }
}

module.exports = {
  OfflineVault,
  normalizeFileUrl,
};
