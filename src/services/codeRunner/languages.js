'use strict';

// Built-in CodeRunner language registry (Stage K4): how to detect, compile and run each language locally and how
// to wrap a "function"-style answer with its test snippets (Moodle *_function / *_method question types).
// Pure data + string builders; process spawning lives in ./index.js, detection in ./toolchains.js.
//
// Spec fields:
//   tools       { name: [candidate, ...] } — every named tool must resolve (e.g. java needs javac AND java).
//               candidate = { cmd, args (version probe), re (must match stdout+stderr), pre? (extra leading args) }
//   fileName    source file name, or (source) => name (Java public class detection)
//   compile     (ctx) => argv | null      ctx = { tools, file, dir, exe, stem, cls }
//   run         (ctx) => argv
//   wrap        (answer, codes[], sep) => source for the function template (codes run in order; `sep` printed
//               between tests when combining). Omitted => answer + each test appended (interpreted languages).
//   stdinSource true => the program text is fed on stdin (sqlite3).
//   env         (ctx) => extra environment variables.

const SEP = '#<ab@17943918#@>#';

const v = (cmd, re, args = ['--version'], pre = []) => ({ cmd, args, re, pre });

function isWin() {
  return process.platform === 'win32';
}

function appendTests(answer, codes, sepStmt) {
  const parts = codes.map((c) => String(c || ''));
  return `${answer}\n\n${parts.join(sepStmt ? `\n${sepStmt}\n` : '\n')}\n`;
}

const CPP_HEADERS = [
  'iostream', 'iomanip', 'sstream', 'string', 'vector', 'map', 'set', 'unordered_map', 'unordered_set', 'algorithm',
  'numeric', 'cmath', 'cstdio', 'cstdlib', 'cstring', 'climits', 'utility', 'stack', 'queue', 'deque', 'list', 'functional',
].map((h) => `#include <${h}>`).join('\n');
const C_HEADERS = ['stdio.h', 'stdlib.h', 'string.h', 'math.h', 'ctype.h', 'stdbool.h', 'limits.h'].map((h) => `#include <${h}>`).join('\n');

const hasMain = (re) => (answer) => re.test(String(answer || ''));

const JAVA_TYPE_DECL = /^\s*(?:public\s+|abstract\s+|final\s+)*(?:class|interface|enum|record)\s+\w+/m;

function javaWrap(answer, codes, sep) {
  const body = codes.map((c) => `${String(c).trim()};`).join(`\nSystem.out.println("${sep}");\n`);
  if (JAVA_TYPE_DECL.test(answer)) {
    // java_class: the answer declares its own types; tests run from a separate Main class.
    const types = String(answer).replace(/^(\s*)public\s+(?=(?:abstract\s+|final\s+)*(?:class|interface|enum|record)\b)/gm, '$1');
    return `import java.util.*;\nimport java.io.*;\n\n${types}\n\npublic class Main {\n    public static void main(String[] args) throws Exception {\n${body}\n    }\n}\n`;
  }
  return `import java.util.*;\nimport java.io.*;\n\npublic class Main {\n${answer}\n\n    public static void main(String[] args) throws Exception {\n${body}\n    }\n}\n`;
}

function javaFileName(source) {
  const m = String(source).match(/public\s+(?:final\s+|abstract\s+)*class\s+([A-Za-z_]\w*)/);
  return `${m ? m[1] : 'Main'}.java`;
}

function haskellWrap(answer, codes) {
  const lines = codes.flatMap((c) => String(c).split('\n')).map((l) => `  ${l}`);
  return `${answer}\n\nmain :: IO ()\nmain = do\n${lines.join('\n') || '  return ()'}\n`;
}

const LANGUAGE_SPECS = {
  python3: {
    tools: {
      main: isWin()
        ? [v('python', /Python 3\.\d+/), v('py', /Python 3\.\d+/, ['-3', '--version'], ['-3']), v('python3', /Python 3\.\d+/)]
        : [v('python3', /Python 3\.\d+/), v('python', /Python 3\.\d+/)],
    },
    fileName: 'main.py',
    run: (c) => [c.tools.main, ...c.toolPre.main, '-B', c.file],
    combine: (answer, codes) => appendTests(answer, codes, `print("${SEP}")`),
    env: () => ({ PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1', PYTHONUTF8: '1' }),
  },
  nodejs: {
    tools: { main: [v('node', /v\d+\.\d+/)] },
    fileName: 'main.js',
    run: (c) => [c.tools.main, c.file],
    combine: (answer, codes) => appendTests(answer, codes, `console.log(${JSON.stringify(SEP)});`),
  },
  typescript: {
    tools: { main: [v('node', /v(?:2[3-9]|[3-9]\d)\.\d+|v22\.(?:[6-9]|\d\d)\./)] },
    fileName: 'main.ts',
    run: (c) => [c.tools.main, '--experimental-strip-types', '--no-warnings', c.file],
    combine: (answer, codes) => appendTests(answer, codes, `console.log(${JSON.stringify(SEP)});`),
  },
  java: {
    tools: { javac: [v('javac', /javac \d+/, ['-version'])], java: [v('java', /version|openjdk/i, ['-version'])] },
    fileName: javaFileName,
    compile: (c) => [c.tools.javac, '-encoding', 'UTF-8', '-d', c.dir, c.file],
    run: (c) => [c.tools.java, '-Dfile.encoding=UTF-8', '-cp', c.dir, c.cls],
    wrap: javaWrap,
    isProgram: hasMain(/\bstatic\s+void\s+main\s*\(/),
    compiled: true,
  },
  c: {
    tools: { cc: [v('gcc', /gcc|clang/i), v('clang', /clang/i), v('cc', /gcc|clang/i)] },
    fileName: 'main.c',
    compile: (c) => [c.tools.cc, '-std=c11', '-O1', '-o', c.exe, c.file, '-lm'],
    run: (c) => [c.exe],
    wrap: (answer, codes, sep) => `${C_HEADERS}\n\n${answer}\n\nint main(void) {\n${codes.map((x) => `    ${String(x).trim()};`).join(`\n    printf("${sep}\\n");\n`)}\n    return 0;\n}\n`,
    isProgram: hasMain(/\bint\s+main\s*\(/),
    compiled: true,
  },
  cpp: {
    tools: { cxx: [v('g++', /g\+\+|clang|gcc/i), v('clang++', /clang/i), v('c++', /g\+\+|clang|gcc/i)] },
    fileName: 'main.cpp',
    compile: (c) => [c.tools.cxx, '-std=c++17', '-O1', '-o', c.exe, c.file],
    run: (c) => [c.exe],
    wrap: (answer, codes, sep) => `${CPP_HEADERS}\nusing namespace std;\n\n${answer}\n\nint main() {\n${codes.map((x) => `    ${String(x).trim()};`).join(`\n    cout << "${sep}" << endl;\n`)}\n    return 0;\n}\n`,
    isProgram: hasMain(/\bint\s+main\s*\(/),
    compiled: true,
  },
  csharp: {
    tools: { dotnet: [v('dotnet', /^\d+\.\d+/m)] },
    fileName: 'Program.cs',
    project: true,
    compile: (c) => [c.tools.dotnet, 'build', c.dir, '-o', `${c.dir}/out`, '-nologo', '-v', 'q', '-clp:NoSummary', '-nodeReuse:false', '-p:UseSharedCompilation=false'],
    run: (c) => [c.tools.dotnet, `${c.dir}/out/app.dll`],
    wrap: (answer, codes, sep) => `using System;\nusing System.Collections.Generic;\nusing System.Linq;\nusing System.Text;\n\npublic class Program {\n${answer}\n\n    public static void Main(string[] args) {\n${codes.map((x) => `        ${String(x).trim()};`).join(`\n        Console.WriteLine("${sep}");\n`)}\n    }\n}\n`,
    isProgram: hasMain(/\bstatic\s+(?:async\s+)?(?:void|int|Task)\s+Main\s*\(/),
    compiled: true,
    env: (c) => ({ DOTNET_CLI_HOME: c.cacheDir, DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1', DOTNET_SKIP_FIRST_TIME_EXPERIENCE: '1', MSBUILDDISABLENODEREUSE: '1', DOTNET_CLI_USE_MSBUILD_SERVER: '0', NUGET_PACKAGES: `${c.cacheDir}/nuget` }),
    compileTimeoutMs: 180000,
  },
  go: {
    tools: { go: [v('go', /go version go\d/, ['version'])] },
    fileName: 'main.go',
    compile: (c) => [c.tools.go, 'build', '-o', c.exe, c.file],
    run: (c) => [c.exe],
    wrap: (answer, codes, sep) => `package main\n\nimport "fmt"\n\nvar _ = fmt.Println\n\n${answer}\n\nfunc main() {\n${codes.map((x) => `\t${String(x).trim()}`).join(`\n\tfmt.Println("${sep}")\n`)}\n}\n`,
    isProgram: hasMain(/^\s*package\s+main\b/m),
    compiled: true,
    env: (c) => ({ GOCACHE: `${c.cacheDir}/gocache`, GOPATH: `${c.cacheDir}/gopath`, GOTELEMETRY: 'off', GO111MODULE: 'off', CGO_ENABLED: '0' }),
    compileTimeoutMs: 120000,
  },
  rust: {
    tools: { rustc: [v('rustc', /rustc \d/)] },
    fileName: 'main.rs',
    compile: (c) => [c.tools.rustc, '--edition', '2021', '-o', c.exe, c.file],
    run: (c) => [c.exe],
    wrap: (answer, codes, sep) => `#![allow(unused)]\n${answer}\n\nfn main() {\n${codes.map((x) => `    ${String(x).trim()};`).join(`\n    println!("${sep}");\n`)}\n}\n`,
    isProgram: hasMain(/\bfn\s+main\s*\(/),
    compiled: true,
  },
  kotlin: {
    tools: { kotlinc: [v('kotlinc', /kotlinc|Kotlin/i, ['-version'])], java: [v('java', /version|openjdk/i, ['-version'])] },
    fileName: 'main.kt',
    compile: (c) => [c.tools.kotlinc, c.file, '-include-runtime', '-d', `${c.dir}/main.jar`],
    run: (c) => [c.tools.java, '-jar', `${c.dir}/main.jar`],
    wrap: (answer, codes, sep) => `${answer}\n\nfun main() {\n${codes.map((x) => `    ${String(x).trim()}`).join(`\n    println("${sep}")\n`)}\n}\n`,
    isProgram: hasMain(/\bfun\s+main\s*\(/),
    compiled: true,
    compileTimeoutMs: 180000,
  },
  swift: {
    tools: { swiftc: [v('swiftc', /Swift version/i)] },
    fileName: 'main.swift',
    compile: (c) => [c.tools.swiftc, '-o', c.exe, c.file],
    run: (c) => [c.exe],
    wrap: (answer, codes, sep) => appendTests(answer, codes, `print("${sep}")`),
    compiled: true,
    compileTimeoutMs: 120000,
  },
  dart: {
    tools: { dart: [v('dart', /Dart SDK/i)] },
    fileName: 'main.dart',
    run: (c) => [c.tools.dart, 'run', c.file],
    wrap: (answer, codes) => `${answer}\n\nvoid main() {\n${codes.map((x) => `  ${String(x).trim()};`).join('\n')}\n}\n`,
    isProgram: hasMain(/\bvoid\s+main\s*\(|^\s*main\s*\(/m),
  },
  php: {
    tools: { php: [v('php', /PHP \d/)] },
    fileName: 'main.php',
    run: (c) => [c.tools.php, '-f', c.file],
    combine: (answer, codes) => {
      const a = /^\s*<\?php/.test(answer) ? answer : `<?php\n${answer}`;
      return appendTests(a.replace(/\?>\s*$/, ''), codes, `echo "${SEP}\\n";`);
    },
  },
  ruby: { tools: { ruby: [v('ruby', /ruby \d/)] }, fileName: 'main.rb', run: (c) => [c.tools.ruby, c.file], combine: (a, codes) => appendTests(a, codes, `puts "${SEP}"`) },
  perl: { tools: { perl: [v('perl', /perl/i, ['-v'])] }, fileName: 'main.pl', run: (c) => [c.tools.perl, c.file], combine: (a, codes) => appendTests(a, codes, `print "${SEP}\\n";`) },
  lua: {
    tools: { lua: [v('lua', /Lua \d/, ['-v']), v('lua54', /Lua \d/, ['-v']), v('luajit', /LuaJIT/, ['-v'])] },
    fileName: 'main.lua',
    run: (c) => [c.tools.lua, c.file],
    combine: (a, codes) => appendTests(a, codes, `print("${SEP}")`),
  },
  r: { tools: { rscript: [v('Rscript', /R scripting front-end|version \d/i)] }, fileName: 'main.R', run: (c) => [c.tools.rscript, '--vanilla', c.file], combine: (a, codes) => appendTests(a, codes, `cat("${SEP}\\n")`) },
  octave: {
    tools: { octave: [v('octave-cli', /Octave/i), v('octave', /Octave/i)] },
    fileName: 'main.m',
    run: (c) => [c.tools.octave, '--no-gui', '--quiet', '--no-window-system', c.file],
    combine: (a, codes) => `1;\n${appendTests(a, codes, `disp("${SEP}")`)}`,
  },
  haskell: {
    tools: { runghc: [v('runghc', /runghc|ghc/i)] },
    fileName: 'Main.hs',
    run: (c) => [c.tools.runghc, c.file],
    wrap: haskellWrap,
    isProgram: hasMain(/^\s*main\s*(?:::|=)/m),
  },
  pascal: {
    tools: { fpc: [v('fpc', /Free Pascal/i, ['-iV'])] },
    fileName: 'main.pas',
    compile: (c) => [c.tools.fpc, '-v0', `-o${c.exe}`, c.file],
    run: (c) => [c.exe],
    wrap: (answer, codes, sep) => `program Main;\n${answer}\nbegin\n${codes.map((x) => `  ${String(x).trim()};`).join(`\n  writeln('${sep}');\n`)}\nend.\n`,
    isProgram: hasMain(/^\s*program\s+\w+\s*;/im),
    compiled: true,
  },
  bash: { tools: { bash: [v('bash', /GNU bash/i)] }, fileName: 'main.sh', run: (c) => [c.tools.bash, c.file], combine: (a, codes) => appendTests(a, codes, `echo "${SEP}"`) },
  sql: {
    tools: { sqlite3: [v('sqlite3', /^\d+\.\d+/m, ['-version'])] },
    fileName: 'main.sql',
    stdinSource: true,
    run: (c) => [c.tools.sqlite3, '-batch', ':memory:'],
    combine: (a, codes) => appendTests(a, codes, `SELECT '${SEP}';`),
  },
};

module.exports = { LANGUAGE_SPECS, SEP, CPP_HEADERS, C_HEADERS, javaWrap };
