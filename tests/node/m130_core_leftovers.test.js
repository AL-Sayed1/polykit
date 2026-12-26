// What a refactor can leave behind without any other test noticing: names nothing defines, files a page links to that
// are gone, state nothing sets, and a word for one learning platform in core's own messages.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');

const SRC = path.join(__dirname, '..', '..', 'src');
const RENDERER = path.join(SRC, 'renderer');

function scripts(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'vendor') scripts(file, out);
    } else if (entry.name.endsWith('.js')) out.push(file);
  }
  return out;
}

test('no script uses a name nothing defines', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-names-'));
  try {
    const globals = path.join(dir, 'globals.d.ts');
    fs.writeFileSync(globals, 'declare var require: any, module: any, exports: any, process: any, __dirname: any, __filename: any, Buffer: any, setImmediate: any;'); // not `global`: a page has none, so use `globalThis`
    const program = ts.createProgram([...scripts(SRC), globals], {
      allowJs: true, checkJs: true, noEmit: true, noResolve: true, skipLibCheck: true, types: [],
      lib: ['lib.esnext.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
      target: ts.ScriptTarget.ESNext,
      moduleDetection: ts.ModuleDetectionKind.Force,
    });
    const found = [];
    for (const file of program.getSourceFiles()) {
      if (file.isDeclarationFile) continue;
      for (const d of program.getSemanticDiagnostics(file)) {
        if (![2304, 2552, 18004].includes(d.code)) continue; // "Cannot find name ..."
        const { line } = file.getLineAndCharacterOfPosition(d.start);
        found.push(`${path.relative(SRC, file.fileName)}:${line + 1} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`);
      }
    }
    assert.deepEqual(found, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('every page links only to files that are there', () => {
  for (const page of fs.readdirSync(RENDERER).filter((n) => n.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(RENDERER, page), 'utf8');
    const missing = [...html.matchAll(/(?:href|src)="(\.\/[^"#?]+)"/g)].map((m) => m[1]).filter((f) => !fs.existsSync(path.join(RENDERER, f)));
    assert.deepEqual(missing, [], page);
  }
});

test('pages read only state that something sets', () => {
  const files = scripts(RENDERER).map((file) => ({ name: path.relative(RENDERER, file).replace(/\\/g, '/'), text: fs.readFileSync(file, 'utf8') }));
  const app = files.find((f) => f.name === 'app.js').text;
  const at = app.indexOf('pinnedIds: []');
  const initial = app.slice(app.lastIndexOf('\n  const state', at), app.indexOf('\n  };', at));
  const set = new Set([...initial.matchAll(/^\s{4}(\w+):/gm)].map((m) => m[1]));
  for (const f of files) for (const m of f.text.matchAll(/(?<![\w.])state\.(\w+)\s*(?:=(?!=)|\?\?=|\|\|=|\+\+)/g)) set.add(m[1]);
  const unset = [];
  for (const f of files) {
    // The note editor's own `state` is ProseMirror's, and the sticky note's a widget store.
    if (f.name.startsWith('features/notebook/editor/') || f.name.endsWith('/stickyNote.js') || !/const state = appApi\.state;|const \{[^}]*\bstate\b[^}]*\} = appCtx/.test(f.text)) continue;
    for (const m of f.text.matchAll(/(?<![\w.])state\??\.(\w+)/g)) if (!set.has(m[1])) unset.push(`${f.name}: state.${m[1]}`);
  }
  assert.deepEqual(unset, []);
});

test("messages in the app do not name one learning platform", () => {
  const named = [];
  for (const file of scripts(SRC)) {
    const name = path.relative(SRC, file).replace(/\\/g, '/');
    // Moodle XML is a file format, the addon list names its addons, and Help explains both.
    if (/questionTypes|officialAddons|features\/help|today\/widgets\/connectBanners|print\/|mcpActivity/.test(name)) continue;
    const text = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const m of text.matchAll(/(['"`])((?:(?!\1)[^\\\n]|\\.)*\b(?:Moodle|Canvas LMS)\b(?!\s*XML)(?:(?!\1)[^\\\n]|\\.)*)\1/g)) named.push(`${name}: ${m[2].slice(0, 80)}`);
  }
  assert.deepEqual(named, []);
});
