// Lightweight offline syntax highlighter for the CodeRunner editor (UMD, no DOM, no dependencies).
// tokenize(src, languageId) -> [{ t, v }] with t in kw|type|lit|str|com|num|fn|op|text.
// highlightToHtml(src, languageId) returns escaped HTML using `pk-tok-<t>` classes (every token is escaped).
(function attachPolyKitCodeHighlight(global) {
  'use strict';

  const langs =
    (global && global.PolyKitCodeLanguages) ||
    (typeof require === 'function' ? require('./codeLanguages.js') : null);

  const words = (s) => new Set(s.split(/\s+/).filter(Boolean));

  const CLIKE_COMMON = 'if else for while do switch case default break continue return goto';
  const GRAMMARS = {
    python: {
      kw: words('and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case'),
      type: words('int float str bool list dict set tuple bytes object complex range type'),
      lit: words('True False None self cls'),
      line: ['#'],
      block: [],
      strings: ['"""', "'''", '"', "'"],
      prefixStr: /[rRbBuUfF]{1,2}(?=["'])/y,
    },
    'clike-js': {
      kw: words(CLIKE_COMMON + ' var let const function class extends new delete typeof instanceof in of try catch finally throw async await yield import export from as static get set this super void with interface type enum implements public private protected readonly declare namespace abstract keyof'),
      type: words('number string boolean any unknown never object Array Map Set Promise Object String Number Boolean Math JSON console process'),
      lit: words('true false null undefined NaN Infinity'),
      line: ['//'],
      block: [['/*', '*/']],
      strings: ['`', '"', "'"],
    },
    'clike-java': {
      kw: words(CLIKE_COMMON + ' class interface enum extends implements new public private protected static final abstract native synchronized transient volatile strictfp throws throw try catch finally import package this super instanceof assert var record sealed permits yield fun val when is object companion override open data in out namespace using struct readonly ref override virtual sealed async await foreach lock base get set init late required'),
      type: words('int long short byte char float double boolean void String Integer Long Double Object List ArrayList Map HashMap Set Scanner System Math bool string decimal Console Int Any Unit'),
      lit: words('true false null'),
      line: ['//'],
      block: [['/*', '*/']],
      strings: ['"""', '"', "'"],
    },
    'clike-c': {
      kw: words(CLIKE_COMMON + ' struct union enum typedef sizeof static extern const volatile register inline auto class public private protected virtual override template typename namespace using new delete this throw try catch operator friend explicit constexpr nullptr_t noexcept'),
      type: words('int long short char float double void unsigned signed bool size_t string vector map set pair std cout cin endl cerr FILE uint8_t int32_t int64_t'),
      lit: words('true false NULL nullptr'),
      line: ['//'],
      block: [['/*', '*/']],
      strings: ['"', "'"],
      preproc: true,
    },
    'clike-go': {
      kw: words(CLIKE_COMMON + ' func package import var const type struct interface map chan go defer select range fallthrough'),
      type: words('int int8 int16 int32 int64 uint uint8 uint16 uint32 uint64 float32 float64 string bool byte rune error any fmt'),
      lit: words('true false nil iota'),
      line: ['//'],
      block: [['/*', '*/']],
      strings: ['`', '"', "'"],
    },
    'clike-rust': {
      kw: words(CLIKE_COMMON + ' fn let mut const static struct enum impl trait pub use mod crate self Self super match loop where as ref move unsafe async await dyn func var guard import protocol extension in'),
      type: words('i8 i16 i32 i64 i128 isize u8 u16 u32 u64 u128 usize f32 f64 bool char str String Vec Option Result Box Int Double Float Bool Character Array'),
      lit: words('true false None Some Ok Err nil'),
      line: ['//'],
      block: [['/*', '*/']],
      strings: ['"', "'"],
    },
    'clike-php': {
      kw: words(CLIKE_COMMON + ' function class new echo print public private protected static return foreach as array isset unset empty use namespace try catch throw fn match'),
      type: words('int float string bool array object'),
      lit: words('true false null TRUE FALSE NULL'),
      line: ['//', '#'],
      block: [['/*', '*/']],
      strings: ['"', "'"],
      vars: true,
    },
    ruby: {
      kw: words('alias and begin break case class def defined? do else elsif end ensure for if in module next not or redo rescue retry return self super then undef unless until when while yield puts print require attr_accessor'),
      type: words('Integer String Array Hash Float Symbol'),
      lit: words('true false nil'),
      line: ['#'],
      block: [],
      strings: ['"', "'"],
    },
    lua: {
      kw: words('and break do else elseif end for function goto if in local not or repeat return then until while print'),
      type: words('string table math io'),
      lit: words('true false nil'),
      line: ['--'],
      block: [['--[[', ']]']],
      strings: ['"', "'"],
    },
    r: {
      kw: words('if else repeat while function for in next break return library'),
      type: words('c list vector matrix data.frame print cat paste'),
      lit: words('TRUE FALSE NULL NA Inf NaN'),
      line: ['#'],
      block: [],
      strings: ['"', "'"],
    },
    octave: {
      kw: words('if elseif else end endif for endfor while endwhile function endfunction return switch case otherwise do until break continue disp printf fprintf'),
      type: words('zeros ones size length numel sum'),
      lit: words('true false pi'),
      line: ['%', '#'],
      block: [],
      strings: ['"', "'"],
    },
    haskell: {
      kw: words('case class data default deriving do else if import in infix infixl infixr instance let module newtype of then type where main putStrLn print show read'),
      type: words('Int Integer Double Float Bool Char String Maybe Either IO'),
      lit: words('True False Nothing Just'),
      line: ['--'],
      block: [['{-', '-}']],
      strings: ['"'],
    },
    pascal: {
      kw: words('program begin end var const type procedure function if then else for to downto do while repeat until case of record array uses writeln write readln read and or not div mod'),
      type: words('integer real boolean char string longint'),
      lit: words('true false nil'),
      line: ['//'],
      block: [['{', '}'], ['(*', '*)']],
      strings: ["'"],
      caseInsensitive: true,
    },
    shell: {
      kw: words('if then else elif fi for while until do done case esac function in return echo read local export my sub use print foreach unless'),
      type: words(''),
      lit: words('true false'),
      line: ['#'],
      block: [],
      strings: ['"', "'"],
      vars: true,
    },
    sql: {
      kw: words('select from where and or not insert into values update set delete create table drop alter add primary key foreign references join inner left right outer on group by order having limit offset as distinct union all case when then else end is null like in between exists index view'),
      type: words('integer int text real blob varchar char date numeric boolean'),
      lit: words('true false null'),
      line: ['--'],
      block: [['/*', '*/']],
      strings: ["'", '"'],
      caseInsensitive: true,
    },
    plain: { kw: new Set(), type: new Set(), lit: new Set(), line: [], block: [], strings: ['"', "'"] },
  };

  function grammarFor(languageId) {
    const lang = langs && langs.getLanguage ? langs.getLanguage(languageId) : null;
    const fam = lang ? lang.family : String(languageId || '');
    return GRAMMARS[fam] || GRAMMARS.plain;
  }

  const NUM_RE = /(?:0[xX][0-9a-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?)[lLfFuU]*/y;
  const ID_RE = /[A-Za-z_$][A-Za-z0-9_$]*\??/y;
  const OP_RE = /[{}()[\];,.:+\-*/%=<>!&|^~?@\\]/y;

  function matchAt(re, src, i) {
    re.lastIndex = i;
    const m = re.exec(src);
    return m ? m[0] : null;
  }

  function tokenize(src, languageId) {
    const s = String(src ?? '');
    const g = grammarFor(languageId);
    const out = [];
    const push = (t, v) => {
      if (!v) return;
      const last = out[out.length - 1];
      if (last && last.t === t && t === 'text') last.v += v;
      else out.push({ t, v });
    };
    let i = 0;
    let lineStart = true;
    while (i < s.length) {
      const ch = s[i];
      if (ch === '\n') {
        push('text', ch);
        i++;
        lineStart = true;
        continue;
      }
      if (ch === ' ' || ch === '\t' || ch === '\r') {
        push('text', ch);
        i++;
        continue;
      }
      // preprocessor line (C/C++)
      if (g.preproc && lineStart && ch === '#') {
        const end = s.indexOf('\n', i);
        const stop = end < 0 ? s.length : end;
        push('kw', s.slice(i, stop));
        i = stop;
        continue;
      }
      lineStart = false;
      // block comments
      let handled = false;
      for (const [open, close] of g.block) {
        if (s.startsWith(open, i)) {
          const end = s.indexOf(close, i + open.length);
          const stop = end < 0 ? s.length : end + close.length;
          push('com', s.slice(i, stop));
          i = stop;
          handled = true;
          break;
        }
      }
      if (handled) continue;
      for (const tok of g.line) {
        if (s.startsWith(tok, i)) {
          const end = s.indexOf('\n', i);
          const stop = end < 0 ? s.length : end;
          push('com', s.slice(i, stop));
          i = stop;
          handled = true;
          break;
        }
      }
      if (handled) continue;
      // string prefixes (python f"", r"")
      let start = i;
      if (g.prefixStr) {
        const p = matchAt(g.prefixStr, s, i);
        if (p) i += p.length;
      }
      for (const q of g.strings) {
        if (s.startsWith(q, i)) {
          let j = i + q.length;
          while (j < s.length) {
            if (q.length === 1 && s[j] === '\\') {
              j += 2;
              continue;
            }
            if (s.startsWith(q, j)) {
              j += q.length;
              break;
            }
            if (q.length === 1 && q !== '`' && s[j] === '\n') break;
            j++;
          }
          push('str', s.slice(start, Math.min(j, s.length)));
          i = Math.min(j, s.length);
          handled = true;
          break;
        }
      }
      if (handled) continue;
      i = start;
      if (g.vars && ch === '$') {
        const id = matchAt(ID_RE, s, i + 1);
        if (id) {
          push('lit', '$' + id);
          i += 1 + id.length;
          continue;
        }
      }
      if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(s[i + 1] || ''))) {
        const n = matchAt(NUM_RE, s, ch === '.' ? i + 1 : i);
        if (n) {
          const v = ch === '.' ? '.' + n : n;
          push('num', v);
          i += v.length;
          continue;
        }
      }
      const id = matchAt(ID_RE, s, i);
      if (id) {
        const key = g.caseInsensitive ? id.toLowerCase() : id;
        let t = 'text';
        if (g.kw.has(key)) t = 'kw';
        else if (g.lit.has(key)) t = 'lit';
        else if (g.type.has(key)) t = 'type';
        else {
          let k = i + id.length;
          while (s[k] === ' ') k++;
          if (s[k] === '(') t = 'fn';
        }
        push(t, id);
        i += id.length;
        continue;
      }
      const op = matchAt(OP_RE, s, i);
      if (op) {
        push('op', op);
        i += op.length;
        continue;
      }
      push('text', ch);
      i++;
    }
    return out;
  }

  function escapeHtml(v) {
    return String(v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function highlightToHtml(src, languageId) {
    return tokenize(src, languageId)
      .map((tk) => (tk.t === 'text' ? escapeHtml(tk.v) : `<span class="pk-tok-${tk.t}">${escapeHtml(tk.v)}</span>`))
      .join('');
  }

  const api = { tokenize, highlightToHtml, GRAMMAR_FAMILIES: Object.freeze(Object.keys(GRAMMARS)) };
  global.PolyKitCodeHighlight = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
