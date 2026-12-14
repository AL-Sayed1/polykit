'use strict';

// Local CodeRunner grading service (Stage K4). Pure Node, no Electron. Runs a student's answer against a card's
// test cases with the compilers/interpreters installed on this computer.
//
// Safety model: only ever invoked from an explicit Run/Check click via IPC — never from MCP.
// spawn() with argv arrays (shell:false), a fresh temp folder inside userData removed afterwards, a minimal
// environment, per-test time limits with process-tree kill, 64 KB output caps, 64 KB source cap, one run per
// card at a time and an overall time budget.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const L = require('../../shared/codeLanguages');
const { LANGUAGE_SPECS, SEP } = require('./languages');
const { installHint } = require('./hints');
const TC = require('./toolchains');

const OUTPUT_CAP = 64 * 1024;
const MAX_SOURCE_CHARS = 64 * 1024;
const MAX_TESTS = 50;
const DEFAULT_TIME_LIMIT_SEC = 5;
const MAX_TIME_LIMIT_SEC = 20;
const COMPILE_TIMEOUT_MS = 60000;
const TOTAL_BUDGET_MS = 180000;

const ENV_KEEP_WIN = ['SystemRoot', 'windir', 'ComSpec', 'SystemDrive', 'PATHEXT', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'OS', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramData', 'LOCALAPPDATA', 'APPDATA'];
const ENV_KEEP_POSIX = ['LANG', 'LC_ALL', 'TZ', 'DEVELOPER_DIR', 'SDKROOT'];

function normalizeNewlines(s) {
  return String(s ?? '').replace(/\r\n?/g, '\n');
}

function compareOutput(expected, got, mode) {
  if (mode === 'exact') return normalizeNewlines(expected) === normalizeNewlines(got);
  const clean = (s) => normalizeNewlines(s).split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').replace(/\n+$/, '');
  return clean(expected) === clean(got);
}

function clampTimeLimit(sec) {
  const n = Number(sec);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_TIME_LIMIT_SEC;
  return Math.min(MAX_TIME_LIMIT_SEC, Math.max(1, n));
}

class CodeRunnerService {
  constructor({ dataDir, platform = process.platform, env = process.env, execPath = process.execPath, electron = Boolean(process.versions.electron) } = {}) {
    if (!dataDir) throw new Error('CodeRunnerService requires dataDir');
    this.dataDir = dataDir;
    this.platform = platform;
    this.baseEnv = env;
    this.execPath = execPath;
    this.electron = electron;
    this.registryPath = '';
    this.searchPath = null;
    this.detectCache = new Map();
    this.active = new Map(); // runKey -> { cancelled, child }
  }

  get tmpRoot() {
    return path.join(this.dataDir, 'coderunner_tmp');
  }

  get cacheDir() {
    return path.join(this.dataDir, 'coderunner_cache');
  }

  async refreshPath() {
    if (this.platform === 'win32') this.registryPath = await TC.readRegistryPath(this.baseEnv).catch(() => '');
    this.searchPath = TC.buildSearchPath({ platform: this.platform, env: this.baseEnv, registryPath: this.registryPath });
    this.detectCache.clear();
  }

  getSearchPath() {
    if (this.searchPath === null) this.searchPath = TC.buildSearchPath({ platform: this.platform, env: this.baseEnv, registryPath: this.registryPath });
    return this.searchPath;
  }

  childEnv(workDir, extra = {}) {
    const keep = this.platform === 'win32' ? ENV_KEEP_WIN : ENV_KEEP_POSIX;
    const env = {};
    for (const k of keep) if (this.baseEnv[k] !== undefined) env[k] = this.baseEnv[k];
    env.PATH = this.getSearchPath();
    env.TEMP = workDir;
    env.TMP = workDir;
    env.TMPDIR = workDir;
    env.HOME = workDir;
    if (this.platform === 'win32') env.USERPROFILE = workDir;
    else if (!env.LANG) env.LANG = 'C.UTF-8';
    return { ...env, ...extra };
  }

  // ---- toolchain resolution ---------------------------------------------------------------------------------

  async resolveTool(name, candidates, spec) {
    const env = this.childEnv(this.tmpRoot);
    for (const cand of candidates) {
      const file = TC.resolveCommand(cand.cmd, { platform: this.platform, searchPath: this.getSearchPath() });
      if (!file) continue;
      const probe = await TC.probeVersion(file, cand.args, env);
      if (cand.re.test(probe.text)) return { file, pre: cand.pre || [], version: TC.firstMatchLine(probe.text, cand.re) };
    }
    if (spec && spec.electronFallback !== false && name === 'main' && candidates.some((c) => c.cmd === 'node')) {
      const version = `v${process.versions.node}`;
      if (candidates[0].re.test(version)) return { file: this.execPath, pre: [], version: `${version} (bundled)`, env: this.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {} };
    }
    return null;
  }

  async resolveBuiltin(languageId) {
    if (this.detectCache.has(languageId)) return this.detectCache.get(languageId);
    const spec = LANGUAGE_SPECS[languageId];
    const tools = {};
    const toolPre = {};
    const toolEnv = {};
    const versions = [];
    let missing = false;
    for (const [name, cands] of Object.entries(spec.tools)) {
      const hit = await this.resolveTool(name, cands, spec);
      if (!hit) {
        missing = true;
        break;
      }
      tools[name] = hit.file;
      toolPre[name] = hit.pre;
      Object.assign(toolEnv, hit.env || {});
      versions.push(hit.version);
    }
    const res = missing ? { available: false } : { available: true, tools, toolPre, toolEnv, version: versions[0] || '', command: Object.values(tools)[0] };
    this.detectCache.set(languageId, res);
    return res;
  }

  resolveCustom(tc) {
    const argv0 = (cmd) => (cmd ? TC.splitCommand(cmd)[0] : null);
    const check = (cmd) => {
      const a = argv0(cmd);
      if (!a || a === '{exe}') return { ok: true, file: a };
      const file = TC.resolveCommand(a, { platform: this.platform, searchPath: this.getSearchPath() });
      return { ok: Boolean(file), file };
    };
    const c = check(tc.compile);
    const r = check(tc.run);
    return { available: c.ok && r.ok, command: (tc.compile ? c.file : r.file) || '', compileFile: c.file, runFile: r.file };
  }

  toolchainInfo(languageId, label, available = false) {
    return { languageId, label, available, hint: installHint(languageId, { platform: this.platform, label }) };
  }

  async detect({ customToolchains = [], refresh = false } = {}) {
    if (refresh || this.searchPath === null) await this.refreshPath();
    const customs = TC.validateCustomToolchains(customToolchains).toolchains || [];
    const customIds = new Set(customs.map((c) => c.id));
    const languages = [];
    const builtins = L.LANGUAGES.filter((l) => !customIds.has(l.id));
    const results = await mapLimit(builtins, 4, (l) => this.resolveBuiltin(l.id));
    builtins.forEach((l, i) => {
      const r = results[i];
      languages.push({ id: l.id, label: l.label, custom: false, available: r.available, version: r.version || '', command: r.command || '', hint: r.available ? null : installHint(l.id, { platform: this.platform, label: l.label }) });
    });
    for (const c of customs) {
      const r = this.resolveCustom(c);
      languages.push({ id: c.id, label: c.label, custom: true, available: r.available, version: '', command: r.command, hint: r.available ? null : installHint(c.id, { platform: this.platform, label: c.label }) });
    }
    return { platform: this.platform, languages };
  }

  // ---- process execution ------------------------------------------------------------------------------------

  killTree(child) {
    if (!child || child.exitCode !== null || child.killed) return;
    try {
      if (this.platform === 'win32') {
        spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', shell: false }).on('error', () => {});
      } else {
        process.kill(-child.pid, 'SIGKILL');
      }
    } catch {
      try {
        child.kill('SIGKILL');
      } catch {
        // already gone
      }
    }
  }

  exec(argv, { cwd, env, stdin = '', timeoutMs, runState }) {
    return new Promise((resolve) => {
      let child;
      try {
        child = spawn(argv[0], argv.slice(1), { cwd, env, shell: false, windowsHide: true, detached: this.platform !== 'win32', stdio: ['pipe', 'pipe', 'pipe'] });
      } catch (err) {
        resolve({ exitCode: -1, stdout: '', stderr: String(err.message || err), timedOut: false, spawnError: true });
        return;
      }
      if (runState) runState.child = child;
      const out = { stdout: [], stderr: [], size: { stdout: 0, stderr: 0 }, truncated: false };
      let timedOut = false;
      let settled = false;
      const capture = (stream) => (chunk) => {
        const room = Math.max(0, OUTPUT_CAP - out.size[stream]);
        const piece = chunk.length > room ? chunk.subarray(0, room) : chunk;
        if (piece.length) out[stream].push(piece);
        out.size[stream] += piece.length;
        // Any byte past the cap stops the program, including when an earlier chunk filled it exactly.
        if (chunk.length > room && !out.truncated) {
          out.truncated = true;
          this.killTree(child);
        }
      };
      child.stdout.on('data', capture('stdout'));
      child.stderr.on('data', capture('stderr'));
      child.stdin.on('error', () => {});
      const timer = setTimeout(() => {
        timedOut = true;
        this.killTree(child);
      }, timeoutMs);
      const finish = (code, spawnErr) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (runState) runState.child = null;
        resolve({
          exitCode: typeof code === 'number' ? code : -1,
          stdout: Buffer.concat(out.stdout).toString('utf8'),
          stderr: Buffer.concat(out.stderr).toString('utf8') + (spawnErr ? String(spawnErr.message || spawnErr) : ''),
          timedOut,
          truncated: out.truncated,
          spawnError: Boolean(spawnErr),
        });
      };
      child.on('error', (err) => finish(-1, err));
      child.on('close', (code) => finish(code));
      try {
        child.stdin.end(stdin ? String(stdin) : undefined);
      } catch {
        // child already exited
      }
    });
  }

  // ---- program construction ---------------------------------------------------------------------------------

  buildPrograms({ spec, custom, answer, tests, codeTemplate }) {
    const useCode = codeTemplate !== 'program' && tests.some((t) => String(t.code || '').trim());
    const isProgram = spec && spec.isProgram ? spec.isProgram(answer) : false;
    const codes = tests.map((t) => String(t.code || ''));
    if (custom) {
      if (!useCode) return { single: answer };
      if (custom.functionTemplate) {
        return { perTest: codes.map((c) => custom.functionTemplate.split('{{ANSWER}}').join(answer).split('{{TEST}}').join(c)) };
      }
      return { perTest: codes.map((c) => `${answer}\n${c}\n`) };
    }
    if (!useCode || isProgram) {
      // Interpreted languages still append test code to whole-program answers (CodeRunner's python3 behaviour).
      if (useCode && spec.combine) return { perTest: codes.map((c) => spec.combine(answer, [c])), combined: spec.combine(answer, codes) };
      return { single: answer };
    }
    if (spec.combine) return { perTest: codes.map((c) => spec.combine(answer, [c])), combined: spec.combine(answer, codes) };
    if (spec.wrap) return { perTest: codes.map((c) => spec.wrap(answer, [c], SEP)), combined: spec.wrap(answer, codes, SEP) };
    return { single: answer };
  }

  async compileAndPrepare({ spec, custom, resolved, source, workDir, runState }) {
    fs.mkdirSync(workDir, { recursive: true });
    const fileName = custom ? custom.fileName : typeof spec.fileName === 'function' ? spec.fileName(source) : spec.fileName;
    const file = path.join(workDir, fileName);
    const stem = fileName.replace(/\.[^.]+$/, '');
    const exe = path.join(workDir, this.platform === 'win32' ? 'prog.exe' : 'prog');
    fs.writeFileSync(file, source, { encoding: 'utf8', mode: 0o600 });
    const ctx = { tools: resolved.tools || {}, toolPre: resolved.toolPre || {}, file, dir: workDir, exe, stem, cls: stem, cacheDir: this.cacheDir };
    const extraEnv = { ...(resolved.toolEnv || {}), ...(spec && spec.env ? spec.env(ctx) : {}) };
    if (spec && spec.project) {
      const major = (String(resolved.version).match(/^(\d+)/) || [])[1] || '8';
      fs.writeFileSync(
        path.join(workDir, 'app.csproj'),
        `<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net${major}.0</TargetFramework><AssemblyName>app</AssemblyName><ImplicitUsings>disable</ImplicitUsings><Nullable>disable</Nullable></PropertyGroup></Project>\n`,
        { mode: 0o600 }
      );
    }
    let compileArgv = null;
    let runArgv;
    if (custom) {
      if (custom.compile) compileArgv = TC.fillArgv(TC.splitCommand(custom.compile), ctx);
      runArgv = TC.fillArgv(TC.splitCommand(custom.run), ctx);
    } else {
      compileArgv = spec.compile ? spec.compile(ctx) : null;
      runArgv = spec.run(ctx);
    }
    const env = this.childEnv(workDir, extraEnv);
    // Tool folders first so compiled programs load their own runtime DLLs (e.g. libstdc++ next to g++).
    const toolDirs = Object.values(ctx.tools).filter((f) => path.isAbsolute(String(f))).map((f) => path.dirname(f));
    if (toolDirs.length) env.PATH = [...new Set(toolDirs), env.PATH].join(this.platform === 'win32' ? ';' : ':');
    if (compileArgv) {
      const timeoutMs = (spec && spec.compileTimeoutMs) || COMPILE_TIMEOUT_MS;
      const r = await this.exec(compileArgv, { cwd: workDir, env, timeoutMs, runState });
      if (r.exitCode !== 0 || r.timedOut) {
        const text = `${r.stdout}\n${r.stderr}`.split(workDir + path.sep).join('').split(workDir).join('.').trim();
        return { compileError: r.timedOut ? `Compilation timed out after ${Math.round(timeoutMs / 1000)} s.\n${text}` : text || `Compiler exited with code ${r.exitCode}.` };
      }
    }
    return { runArgv, env, stdinSource: Boolean(spec && spec.stdinSource) ? source : null };
  }

  async runProgram({ spec, custom, resolved, source, stdin, workDir, timeoutMs, runState }) {
    try {
      const prep = await this.compileAndPrepare({ spec, custom, resolved, source, workDir, runState });
      if (prep.compileError !== undefined) return { compileError: prep.compileError };
      const input = prep.stdinSource !== null ? `${prep.stdinSource}\n${stdin || ''}` : stdin;
      const r = await this.exec(prep.runArgv, { cwd: workDir, env: prep.env, stdin: input, timeoutMs, runState });
      r.stderr = r.stderr.split(workDir + path.sep).join('').split(workDir).join('.');
      if (r.exitCode !== 0 && !r.timedOut && !r.stderr.trim()) {
        r.stderr = r.exitCode > 0xffff ? `Program crashed (exit code 0x${r.exitCode.toString(16).toUpperCase()}).` : `Program exited with code ${r.exitCode}.`;
      }
      return r;
    } finally {
      removeDir(workDir);
    }
  }

  // ---- public API -------------------------------------------------------------------------------------------

  isRunning(runKey) {
    return this.active.has(runKey);
  }

  cancel(runKey) {
    const st = this.active.get(runKey);
    if (!st) return false;
    st.cancelled = true;
    this.killTree(st.child);
    return true;
  }

  selectTests(testCases, scope) {
    const all = (Array.isArray(testCases) ? testCases : []).slice(0, MAX_TESTS);
    if (scope !== 'examples') return all;
    const ex = all.filter((t) => t.useAsExample && !t.hidden);
    if (ex.length) return ex;
    const visible = all.filter((t) => !t.hidden);
    return visible.length ? visible : all;
  }

  async runTests({ language, source, testCases, codeTemplate = '', timeLimitSec, compareMode = 'trim', scope = 'all', customToolchains = [], runKey = null } = {}) {
    const answer = String(source ?? '');
    if (answer.length > MAX_SOURCE_CHARS) return { status: 'error', message: `Code is too long (max ${MAX_SOURCE_CHARS / 1024} KB).`, results: [], passCount: 0, total: 0 };
    const languageId = L.normalizeLanguageId(language);
    const customs = TC.validateCustomToolchains(customToolchains).toolchains || [];
    const custom = customs.find((c) => c.id === languageId) || null;
    const spec = custom ? null : LANGUAGE_SPECS[languageId] || null;
    const label = custom ? custom.label : L.languageLabel(languageId || language);
    if (!custom && !spec) return { status: 'unsupported_language', toolchain: this.toolchainInfo(languageId || String(language || ''), label), results: [], passCount: 0, total: 0 };
    if (this.searchPath === null) await this.refreshPath();
    const resolved = custom ? this.resolveCustom(custom) : await this.resolveBuiltin(languageId);
    if (!resolved.available) return { status: 'toolchain_missing', toolchain: this.toolchainInfo(languageId, label), results: [], passCount: 0, total: 0 };

    const tests = this.selectTests(testCases, scope);
    if (!tests.length) return { status: 'error', message: 'This question has no test cases.', results: [], passCount: 0, total: 0 };
    const key = runKey || crypto.randomUUID();
    if (this.active.has(key)) return { status: 'busy', message: 'This question is already running.', results: [], passCount: 0, total: 0 };
    const runState = { cancelled: false, child: null };
    this.active.set(key, runState);
    fs.mkdirSync(this.tmpRoot, { recursive: true });
    const timeoutMs = clampTimeLimit(timeLimitSec) * 1000;
    const deadline = Date.now() + TOTAL_BUDGET_MS;
    const newDir = () => path.join(this.tmpRoot, crypto.randomUUID());
    try {
      const programs = this.buildPrograms({ spec, custom, answer, tests, codeTemplate });
      const outputs = new Array(tests.length).fill(null);

      // Fast path: one combined program when no test needs stdin (each test's output separated by SEP).
      const anyStdin = tests.some((t) => String(t.stdin || '') !== '');
      if (programs.combined && tests.length > 1 && !anyStdin) {
        const r = await this.runProgram({ spec, custom, resolved, source: programs.combined, stdin: '', workDir: newDir(), timeoutMs: Math.min(timeoutMs * tests.length, 60000), runState });
        if (r.compileError !== undefined) return this.finish({ status: 'compile_error', compileOutput: r.compileError, tests });
        const parts = normalizeNewlines(r.stdout).split(`${SEP}\n`);
        if (!r.timedOut && !r.truncated && r.exitCode === 0 && parts.length === tests.length && !r.stderr.trim()) {
          parts.forEach((p, i) => (outputs[i] = { stdout: p, stderr: '', exitCode: 0, timedOut: false }));
        }
      }
      for (let i = 0; i < tests.length; i += 1) {
        if (outputs[i]) continue;
        if (runState.cancelled) return this.finish({ status: 'cancelled', tests, outputs });
        if (Date.now() > deadline) {
          outputs[i] = { stdout: '', stderr: 'Not run: the overall time budget was used up.', exitCode: -1, timedOut: true };
          continue;
        }
        const src = programs.single !== undefined ? programs.single : programs.perTest[i];
        const r = await this.runProgram({ spec, custom, resolved, source: src, stdin: tests[i].stdin || '', workDir: newDir(), timeoutMs, runState });
        if (r.compileError !== undefined) return this.finish({ status: 'compile_error', compileOutput: r.compileError, tests });
        outputs[i] = { stdout: r.stdout, stderr: r.stderr + (r.truncated ? '\n[output limit reached]' : ''), exitCode: r.exitCode, timedOut: r.timedOut };
      }
      if (runState.cancelled) return this.finish({ status: 'cancelled', tests, outputs });
      return this.finish({ status: 'ok', tests, outputs, compareMode });
    } finally {
      this.active.delete(key);
    }
  }

  finish({ status, tests, outputs = [], compileOutput = '', compareMode = 'trim' }) {
    const results = tests.map((t, i) => {
      const o = outputs[i];
      const passed = Boolean(o && !o.timedOut && compareOutput(t.expected, o.stdout, compareMode));
      const base = { id: t.id || `t${i + 1}`, passed, hidden: Boolean(t.hidden), timedOut: Boolean(o && o.timedOut), exitCode: o ? o.exitCode : null };
      if (t.hidden) return base; // never reveal hidden test data
      return { ...base, code: t.code || '', stdin: t.stdin || '', expected: String(t.expected ?? ''), got: o ? o.stdout : '', stderr: o ? String(o.stderr || '').slice(0, 8000) : '' };
    });
    const passCount = status === 'ok' ? results.filter((r) => r.passed).length : 0;
    return { status, compileOutput: String(compileOutput || '').slice(0, OUTPUT_CAP), results: status === 'ok' ? results : status === 'compile_error' ? [] : results, passCount, total: tests.length };
  }

  cleanupStale() {
    try {
      fs.rmSync(this.tmpRoot, { recursive: true, force: true, maxRetries: 2 });
    } catch {
      // best effort
    }
  }
}

// Removes a run folder; if a lingering child still holds a file (Windows), retry later instead of failing the run.
function removeDir(dir, attempt = 0) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  } catch {
    if (attempt < 5) setTimeout(() => removeDir(dir, attempt + 1), 1000 * (attempt + 1)).unref?.();
  }
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next;
      next += 1;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

module.exports = { CodeRunnerService, compareOutput, OUTPUT_CAP, MAX_SOURCE_CHARS, DEFAULT_TIME_LIMIT_SEC, MAX_TIME_LIMIT_SEC };
