'use strict';

// Structured, append-only main-process log with size-based rotation and secret redaction.
// Writes JSON lines to <userData>/logs/main.log (1 MB x 3 files). Never throws.

const fs = require('fs');
const path = require('path');

const MAX_BYTES = 1024 * 1024;
const MAX_FILES = 3;
const MAX_MESSAGE_CHARS = 4000;

const REDACTIONS = [
  [/(wstoken|token|access_token|refresh_token|client_secret|password|passwd|pwd|api[_-]?key|secret)=([^&\s"']+)/gi, '$1=[redacted]'],
  [/("(?:wstoken|token|access_token|refresh_token|client_secret|password|passwd|api[_-]?key|secret|authorization)"\s*:\s*")([^"]*)(")/gi, '$1[redacted]$3'],
  [/(Bearer\s+)[A-Za-z0-9._~+\/=-]{8,}/gi, '$1[redacted]'],
  [/(Authorization:\s*)[^\r\n]+/gi, '$1[redacted]'],
  [/\b[a-f0-9]{32,}\b/gi, '[redacted-hex]'],
];

const extraSecrets = new Set();

/** Registers a literal secret (e.g. the Moodle token) that must never appear in logs. */
function registerSecret(value) {
  const v = String(value || '');
  if (v.length >= 6) extraSecrets.add(v);
}

function redact(input) {
  let text = typeof input === 'string' ? input : String(input ?? '');
  for (const secret of extraSecrets) {
    if (text.includes(secret)) text = text.split(secret).join('[redacted]');
  }
  for (const [re, replacement] of REDACTIONS) text = text.replace(re, replacement);
  return text.length > MAX_MESSAGE_CHARS ? `${text.slice(0, MAX_MESSAGE_CHARS)}…[truncated]` : text;
}

function describeError(err) {
  if (err instanceof Error) return redact(`${err.name}: ${err.message}${err.stack ? `\n${err.stack}` : ''}`);
  if (typeof err === 'string') return redact(err);
  try {
    return redact(JSON.stringify(err));
  } catch {
    return redact(String(err));
  }
}

function createLogger({ dir, maxBytes = MAX_BYTES, maxFiles = MAX_FILES } = {}) {
  const logPath = dir ? path.join(dir, 'main.log') : null;

  function rotateIfNeeded() {
    try {
      const size = fs.statSync(logPath).size;
      if (size < maxBytes) return;
    } catch {
      return;
    }
    for (let i = maxFiles - 1; i >= 1; i -= 1) {
      const from = i === 1 ? logPath : `${logPath}.${i - 1}`;
      const to = `${logPath}.${i}`;
      try {
        if (fs.existsSync(from)) fs.renameSync(from, to);
      } catch {
        // best effort
      }
    }
  }

  function write(level, scope, message, extra) {
    if (!logPath) return;
    try {
      fs.mkdirSync(dir, { recursive: true });
      rotateIfNeeded();
      const entry = {
        t: new Date().toISOString(),
        level,
        scope: String(scope || 'app'),
        msg: message instanceof Error || (message && typeof message === 'object') ? describeError(message) : redact(message),
      };
      if (extra !== undefined) entry.extra = redact(extra instanceof Error ? describeError(extra) : typeof extra === 'string' ? extra : JSON.stringify(extra));
      fs.appendFileSync(logPath, `${JSON.stringify(entry)}\n`, { encoding: 'utf8', mode: 0o600 });
    } catch {
      // logging must never break the app
    }
  }

  return {
    logPath,
    info: (scope, message, extra) => write('info', scope, message, extra),
    warn: (scope, message, extra) => write('warn', scope, message, extra),
    error: (scope, message, extra) => write('error', scope, message, extra),
  };
}

module.exports = { createLogger, redact, registerSecret, describeError };
