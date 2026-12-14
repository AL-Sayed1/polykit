// Shared CodeRunner language vocabulary (UMD: <script> in the renderer, require() in Node).
// Single source for language ids, labels, aliases, highlight families and comment tokens used by the
// study store, the MCP card schema, the Moodle CodeRunner parser, the local runner and the code editor.
// Execution details (commands, wrappers, install hints) live in src/services/codeRunner/ (main process only).
(function attachPolyKitCodeLanguages(global) {
  'use strict';

  // family = highlighter grammar; comment = line-comment token used by Ctrl+/ toggling.
  const LANGUAGES = Object.freeze([
    { id: 'python3', label: 'Python 3', family: 'python', comment: '#' },
    { id: 'nodejs', label: 'JavaScript (Node.js)', family: 'clike-js', comment: '//' },
    { id: 'typescript', label: 'TypeScript', family: 'clike-js', comment: '//' },
    { id: 'java', label: 'Java', family: 'clike-java', comment: '//' },
    { id: 'c', label: 'C', family: 'clike-c', comment: '//' },
    { id: 'cpp', label: 'C++', family: 'clike-c', comment: '//' },
    { id: 'csharp', label: 'C#', family: 'clike-java', comment: '//' },
    { id: 'go', label: 'Go', family: 'clike-go', comment: '//' },
    { id: 'rust', label: 'Rust', family: 'clike-rust', comment: '//' },
    { id: 'kotlin', label: 'Kotlin', family: 'clike-java', comment: '//' },
    { id: 'swift', label: 'Swift', family: 'clike-rust', comment: '//' },
    { id: 'dart', label: 'Dart', family: 'clike-java', comment: '//' },
    { id: 'php', label: 'PHP', family: 'clike-php', comment: '//' },
    { id: 'ruby', label: 'Ruby', family: 'ruby', comment: '#' },
    { id: 'perl', label: 'Perl', family: 'shell', comment: '#' },
    { id: 'lua', label: 'Lua', family: 'lua', comment: '--' },
    { id: 'r', label: 'R', family: 'r', comment: '#' },
    { id: 'octave', label: 'Octave / MATLAB', family: 'octave', comment: '%' },
    { id: 'haskell', label: 'Haskell', family: 'haskell', comment: '--' },
    { id: 'pascal', label: 'Pascal', family: 'pascal', comment: '//' },
    { id: 'bash', label: 'Bash', family: 'shell', comment: '#' },
    { id: 'sql', label: 'SQL (SQLite)', family: 'sql', comment: '--' },
  ]);

  const BY_ID = new Map(LANGUAGES.map((l) => [l.id, l]));

  const ALIASES = Object.freeze({
    python: 'python3', py: 'python3', py3: 'python3', python2: 'python3',
    js: 'nodejs', javascript: 'nodejs', node: 'nodejs',
    ts: 'typescript',
    'c++': 'cpp', cplusplus: 'cpp', 'c_cpp': 'cpp', cc: 'cpp',
    'c#': 'csharp', cs: 'csharp', dotnet: 'csharp',
    golang: 'go', rs: 'rust', kt: 'kotlin', rb: 'ruby', pl: 'perl',
    matlab: 'octave', 'octave_function': 'octave',
    hs: 'haskell', fpc: 'pascal', sh: 'bash', shell: 'bash',
    sqlite: 'sql', sqlite3: 'sql', mysql: 'sql',
  });

  const ID_RE = /^[a-z][a-z0-9_+#-]{0,31}$/;

  // Moodle coderunnertype values look like `python3`, `cpp_function`, `java_method`, `c_program`, `nodejs`.
  // Returns { language, codeTemplate } where codeTemplate is 'function' | 'program' | '' (unknown).
  function parseCoderunnerType(raw) {
    const t = String(raw || '').trim().toLowerCase();
    if (!t) return { language: '', codeTemplate: '' };
    const m = t.match(/^(.*?)_(function|method|class|program|full_program|fullprogram)$/);
    const base = m ? m[1] : t;
    const style = m ? (/program/.test(m[2]) ? 'program' : 'function') : '';
    return { language: normalizeLanguageId(base), codeTemplate: style };
  }

  // Maps aliases / Moodle names to a canonical id. Unknown-but-well-formed ids are kept (custom toolchains
  // may provide them); malformed input returns ''.
  function normalizeLanguageId(raw) {
    let t = String(raw || '').trim().toLowerCase().replace(/\s+/g, '');
    if (!t) return '';
    t = t.replace(/^(?:ace\/mode\/)/, '');
    if (BY_ID.has(t)) return t;
    if (ALIASES[t]) return ALIASES[t];
    const m = t.match(/^(.*?)_(?:function|method|class|program)$/);
    if (m && (BY_ID.has(m[1]) || ALIASES[m[1]])) return BY_ID.has(m[1]) ? m[1] : ALIASES[m[1]];
    return ID_RE.test(t) ? t : '';
  }

  function getLanguage(id) {
    return BY_ID.get(normalizeLanguageId(id)) || null;
  }

  function languageLabel(id) {
    const l = getLanguage(id);
    return l ? l.label : String(id || 'Code');
  }

  const api = {
    LANGUAGES,
    LANGUAGE_IDS: Object.freeze(LANGUAGES.map((l) => l.id)),
    ALIASES,
    ID_RE,
    normalizeLanguageId,
    parseCoderunnerType,
    getLanguage,
    languageLabel,
  };

  global.PolyKitCodeLanguages = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
