'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const CONFIG_DOTFILE = ['.polykit_', 'config.json'].join('');
const NOTIFIED_DOTFILE = ['.polykit_', 'notified.json'].join('');

const RESTRICTED_SHA256_DIGESTS = new Set([
  '4f8e40dc3aeee96988800a840b6d3d64f26a466a9226ed47a2129f43f2a6b93b',
  '002d59f9673f048c48c1cde67e8af56544205367afacb20946baa96effaf91f5',
  '0c610c2fe802c8c91151dd84b85888c1243ea388d5757b4605ce9e2eb66cf579',
  'b07ab07673adf496c263d0d983f8a713d3470a58c728fcdab7890fe84fd891ce',
  '6647bbc4466914f45c292f1f18c19d95ca35e7b0bfec8bccb80f821e60af7dad',
  'b2128c8e2098e6b4e35f079ef0a3fca678ff2fa47a956e4c110c89c940d6156f',
]);
const DIGEST_WINDOW_LENGTHS = [5, 6, 9, 11, 12, 32];

function sha256Hex(val) {
  return crypto.createHash('sha256').update(val).digest('hex');
}

// The same tokens come back thousands of times across the tree, so each is hashed once.
const tokenVerdicts = new Map();

function isRestricted(value) {
  return RESTRICTED_SHA256_DIGESTS.has(sha256Hex(value)) || RESTRICTED_SHA256_DIGESTS.has(sha256Hex(value.toLowerCase()));
}

function tokenIsRestricted(tok, windowScan) {
  if (isRestricted(tok)) return true;
  if (!windowScan || tok.length > 128) return false;
  for (const len of DIGEST_WINDOW_LENGTHS) {
    for (let i = 0; i <= tok.length - len; i += 1) {
      if (isRestricted(tok.slice(i, i + len))) return true;
    }
  }
  return false;
}

function lineMatchesRestrictedDigest(line, { windowScan = true } = {}) {
  const tokens = new Set([
    ...(line.match(/[A-Za-z0-9@!#$%^&*._-]+/g) || []),
    ...(line.match(/[A-Za-z0-9]+/g) || []),
    ...(line.match(/[A-Za-z]+/g) || []),
  ]);

  for (const tok of tokens) {
    const key = windowScan ? tok : `\0${tok}`;
    let hit = tokenVerdicts.get(key);
    if (hit === undefined) {
      hit = tokenIsRestricted(tok, windowScan);
      tokenVerdicts.set(key, hit);
    }
    if (hit) return 'restricted_sha256_digest';
  }
  return null;
}

const PII_PATTERNS = [
  { name: 'personal_student_id_pattern', regex: /\b2025\d{5}\b/g },
];

const CONFIG_ARTIFACT_PATTERNS = [
  { name: 'legacy_config_dotfile', regex: new RegExp(CONFIG_DOTFILE.replace(/\./g, '\\.'), 'g') },
  { name: 'legacy_notified_dotfile', regex: new RegExp(NOTIFIED_DOTFILE.replace(/\./g, '\\.'), 'g') },
];

const DEFAULT_EXCLUDED_DIRS = new Set([
  'node_modules',
  '.git',
  '__pycache__',
  'dist',
  'moodle_downloads',
  '.venv',
  'venv',
]);

const TEXT_EXTENSIONS = new Set([
  '.js', '.mjs', '.cjs', '.json', '.html', '.css', '.md', '.txt', '.yml', '.yaml',
  '.py', '.svg', '.xml', '.ts', '.tsx', '.jsx', '.sh', '.ps1', '.bat',
]);

function isProbablyTextFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (!ext) {
    const base = path.basename(filePath);
    return ['.gitignore', '.npmrc', 'Dockerfile', 'LICENSE'].includes(base);
  }
  return TEXT_EXTENSIONS.has(ext);
}

function scanTextForPii(text, filePath = '<memory>', { includeConfigDotfiles = false } = {}) {
  const violations = [];
  const patterns = includeConfigDotfiles ? [...PII_PATTERNS, ...CONFIG_ARTIFACT_PATTERNS] : PII_PATTERNS;
  const lines = String(text || '').split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const pat of patterns) {
      pat.regex.lastIndex = 0;
      if (pat.regex.test(line)) {
        violations.push({
          file: filePath,
          line: i + 1,
          rule: pat.name,
        });
      }
    }
    const digestHit = lineMatchesRestrictedDigest(line);
    if (digestHit) {
      violations.push({
        file: filePath,
        line: i + 1,
        rule: digestHit,
      });
    }
  }
  return violations;
}

function walkFiles(dirPath, { excludeDirs = DEFAULT_EXCLUDED_DIRS, filterFn = null } = {}) {
  const out = [];
  if (!fs.existsSync(dirPath)) return out;
  const stack = [dirPath];
  while (stack.length) {
    const cur = stack.pop();
    const entries = fs.readdirSync(cur, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) {
        if (!excludeDirs.has(entry.name)) {
          stack.push(full);
        }
      } else if (entry.isFile()) {
        if (!filterFn || filterFn(full)) {
          out.push(full);
        }
      }
    }
  }
  return out;
}

function scanDirectoryForPii(dirPath, options = {}) {
  const {
    excludeDirs = DEFAULT_EXCLUDED_DIRS,
    excludeFiles = new Set(),
    includeConfigDotfiles = false,
  } = options;

  const files = walkFiles(dirPath, {
    excludeDirs,
    filterFn: (f) => isProbablyTextFile(f) && !excludeFiles.has(path.resolve(f)),
  });

  const violations = [];
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    violations.push(...scanTextForPii(content, file, { includeConfigDotfiles }));
  }

  return {
    ok: violations.length === 0,
    scannedFiles: files.length,
    violations,
  };
}

function auditE2eDirectory(e2eDir) {
  const res = scanDirectoryForPii(e2eDir, {
    includeConfigDotfiles: false,
  });
  return res;
}

function auditPackageJsonConfig(rootDir) {
  const pkgPath = path.join(rootDir, 'package.json');
  const issues = [];
  if (!fs.existsSync(pkgPath)) {
    return { ok: false, issues: ['package.json not found'] };
  }
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const build = pkg.build || {};
  const files = Array.isArray(build.files) ? build.files : [];
  const asarUnpack = Array.isArray(build.asarUnpack) ? build.asarUnpack : [];

  const filePatternsStr = files.join(' ');
  if (!files.some((f) => f.includes('src/**/*') || f === 'src/**')) {
    issues.push('build.files does not include src/**/*');
  }

  // Ensure legacy python patterns are not explicitly included
  if (/\.py\b|static\/|tests\//.test(files.filter((f) => !String(f).startsWith('!')).join(' '))) {
    issues.push('build.files positively includes legacy Python/static/tests paths');
  }

  const hasMcpUnpack = asarUnpack.some((p) => String(p).includes('src/mcp'));
  if (!hasMcpUnpack) {
    issues.push('build.asarUnpack does not include src/mcp/**');
  }

  // Check if any matched files in build.files accidentally match legacy Python
  const legacyRootArtifacts = ['app.py', 'moodle_client.py', 'notifier.py', 'mcp_server.py', 'requirements.txt'];
  for (const name of legacyRootArtifacts) {
    if (files.includes(name)) {
      issues.push(`build.files explicitly includes legacy file ${name}`);
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    files,
    asarUnpack,
    hasMcpUnpack,
    filePatternsStr,
  };
}

function auditWorkingRepo(rootDir, options = {}) {
  const { includeStatic = true, checkConfigDotfilesInSrc = true } = options;
  const rootArtifacts = [];
  for (const name of [CONFIG_DOTFILE, NOTIFIED_DOTFILE, 'moodle_downloads']) {
    const p = path.join(rootDir, name);
    if (fs.existsSync(p)) {
      rootArtifacts.push(p);
    }
  }

  const scanTargets = ['src', 'assets', 'package.json', '.github'];
  if (includeStatic) scanTargets.push('static');

  const violations = [];
  let scannedFiles = 0;

  for (const rel of scanTargets) {
    const target = path.join(rootDir, rel);
    if (!fs.existsSync(target)) continue;
    const stat = fs.statSync(target);
    if (stat.isFile()) {
      scannedFiles += 1;
      const txt = fs.readFileSync(target, 'utf8');
      violations.push(
        ...scanTextForPii(txt, target, {
          includeConfigDotfiles: checkConfigDotfilesInSrc && rel !== 'static',
        })
      );
    } else if (stat.isDirectory()) {
      const res = scanDirectoryForPii(target, {
        includeConfigDotfiles: checkConfigDotfilesInSrc && rel !== 'static',
      });
      scannedFiles += res.scannedFiles;
      violations.push(...res.violations);
    }
  }

  const pkgAudit = auditPackageJsonConfig(rootDir);

  return {
    ok: rootArtifacts.length === 0 && violations.length === 0,
    rootArtifacts,
    scannedFiles,
    violations,
    packageAudit: pkgAudit,
  };
}

function listAsarEntries(asarPath) {
  const fd = fs.openSync(asarPath, 'r');
  try {
    const sizeBuf = Buffer.alloc(16);
    fs.readSync(fd, sizeBuf, 0, 16, 0);
    const jsonSize = sizeBuf.readUInt32LE(12);
    const jsonBuf = Buffer.alloc(jsonSize);
    fs.readSync(fd, jsonBuf, 0, jsonSize, 16);
    const header = JSON.parse(jsonBuf.toString('utf8'));
    const entries = [];
    function traverse(node, prefix) {
      if (!node || !node.files) return;
      for (const [name, meta] of Object.entries(node.files)) {
        const rel = prefix ? `${prefix}/${name}` : name;
        if (meta.files) {
          traverse(meta, rel);
        } else {
          entries.push(rel);
        }
      }
    }
    traverse(header, '');
    return entries;
  } finally {
    fs.closeSync(fd);
  }
}

function auditPackagedBuild(rootDir, options = {}) {
  const unpackedDir = options.unpackedDir || path.join(rootDir, 'dist', 'win-unpacked');
  if (!fs.existsSync(unpackedDir)) {
    return {
      exists: false,
      ok: false,
      reason: `Unpacked build directory not found: ${unpackedDir}`,
      asarEntries: [],
      forbiddenEntries: [],
      piiViolations: [],
    };
  }

  const resourcesDir = path.join(unpackedDir, 'resources');
  const asarPath = path.join(resourcesDir, 'app.asar');
  const unpackedAppDir = path.join(resourcesDir, 'app');
  const asarUnpackedDir = path.join(resourcesDir, 'app.asar.unpacked');

  let asarEntries = [];
  if (fs.existsSync(asarPath)) {
    asarEntries = listAsarEntries(asarPath);
  } else if (fs.existsSync(unpackedAppDir)) {
    asarEntries = walkFiles(unpackedAppDir).map((f) => path.relative(unpackedAppDir, f).replace(/\\/g, '/'));
  }

  const forbiddenEntries = asarEntries.filter((e) => {
    const norm = e.toLowerCase();
    return (
      norm.endsWith('.py') ||
      norm.endsWith('.pyc') ||
      norm.startsWith('static/') ||
      norm.startsWith('tests/') ||
      norm.includes(CONFIG_DOTFILE) ||
      norm.includes(NOTIFIED_DOTFILE) ||
      norm.startsWith('moodle_downloads/')
    );
  });

  const mcpUnpackedPath = path.join(asarUnpackedDir, 'src', 'mcp', 'mcpServer.js');
  const hasMcpUnpacked = fs.existsSync(mcpUnpackedPath) || fs.existsSync(path.join(unpackedAppDir, 'src', 'mcp', 'mcpServer.js'));

  const piiViolations = [];
  if (fs.existsSync(asarPath)) {
    const rawAsar = fs.readFileSync(asarPath);
    const asarText = rawAsar.toString('latin1');
    for (const pat of [...PII_PATTERNS, ...CONFIG_ARTIFACT_PATTERNS]) {
      pat.regex.lastIndex = 0;
      if (pat.regex.test(asarText)) {
        piiViolations.push({ file: asarPath, line: 0, rule: pat.name });
      }
    }
    const tokenRuns = new Set(asarText.match(/[A-Za-z0-9@!#$%^&*._-]{5,64}/g) || []);
    for (const tok of tokenRuns) {
      if (
        RESTRICTED_SHA256_DIGESTS.has(sha256Hex(tok)) ||
        RESTRICTED_SHA256_DIGESTS.has(sha256Hex(tok.toLowerCase()))
      ) {
        piiViolations.push({ file: asarPath, line: 0, rule: 'restricted_sha256_digest' });
        break;
      }
    }
  }
  if (fs.existsSync(asarUnpackedDir)) {
    const res = scanDirectoryForPii(asarUnpackedDir, { includeConfigDotfiles: true });
    piiViolations.push(...res.violations);
  }

  return {
    exists: true,
    ok: forbiddenEntries.length === 0 && piiViolations.length === 0 && hasMcpUnpacked,
    asarPath,
    asarEntryCount: asarEntries.length,
    forbiddenEntries,
    hasMcpUnpacked,
    piiViolations,
  };
}

module.exports = {
  scanTextForPii,
  scanDirectoryForPii,
  auditE2eDirectory,
  auditPackageJsonConfig,
  auditWorkingRepo,
  listAsarEntries,
  auditPackagedBuild,
};
