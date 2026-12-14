'use strict';
// Dev-only (not packaged): scope-exact identifier analysis of src/renderer/app.js using the
// TypeScript compiler API (already present in node_modules as a transitive dev dependency).
//
// app.js is one big arrow IIFE. "Top-level" below means a declaration that is a direct statement
// of that IIFE's body. Every Identifier in the file is resolved with the type checker's binder, so
// shadowed locals are never confused with top-level names.
const fs = require('node:fs');
const ts = require('typescript');

function findIifeBody(sf) {
  for (const st of sf.statements) {
    if (!ts.isExpressionStatement(st)) continue;
    let e = st.expression;
    if (!ts.isCallExpression(e)) continue;
    let callee = e.expression;
    while (ts.isParenthesizedExpression(callee)) callee = callee.expression;
    if ((ts.isArrowFunction(callee) || ts.isFunctionExpression(callee)) && ts.isBlock(callee.body)) {
      return callee.body;
    }
  }
  throw new Error('appAnalysis: could not find the top-level IIFE body');
}

function bindingNames(nameNode, out) {
  if (ts.isIdentifier(nameNode)) out.push(nameNode);
  else if (ts.isObjectBindingPattern(nameNode) || ts.isArrayBindingPattern(nameNode)) {
    for (const el of nameNode.elements) {
      if (ts.isBindingElement(el)) bindingNames(el.name, out);
    }
  }
  return out;
}

const ASSIGN_OPS = new Set([
  ts.SyntaxKind.EqualsToken,
  ts.SyntaxKind.PlusEqualsToken,
  ts.SyntaxKind.MinusEqualsToken,
  ts.SyntaxKind.AsteriskEqualsToken,
  ts.SyntaxKind.SlashEqualsToken,
  ts.SyntaxKind.PercentEqualsToken,
  ts.SyntaxKind.AmpersandEqualsToken,
  ts.SyntaxKind.BarEqualsToken,
  ts.SyntaxKind.CaretEqualsToken,
  ts.SyntaxKind.LessThanLessThanEqualsToken,
  ts.SyntaxKind.GreaterThanGreaterThanEqualsToken,
  ts.SyntaxKind.GreaterThanGreaterThanGreaterThanEqualsToken,
  ts.SyntaxKind.AsteriskAsteriskEqualsToken,
  ts.SyntaxKind.BarBarEqualsToken,
  ts.SyntaxKind.AmpersandAmpersandEqualsToken,
  ts.SyntaxKind.QuestionQuestionEqualsToken,
]);

function isFunctionLike(n) {
  return (
    ts.isFunctionDeclaration(n) ||
    ts.isFunctionExpression(n) ||
    ts.isArrowFunction(n) ||
    ts.isMethodDeclaration(n) ||
    ts.isGetAccessorDeclaration(n) ||
    ts.isSetAccessorDeclaration(n) ||
    ts.isConstructorDeclaration(n)
  );
}

function analyzeText(text, fileName = 'app.js') {
  const options = { allowJs: true, checkJs: false, noEmit: true, noLib: true, types: [], target: ts.ScriptTarget.ES2022 };
  const host = ts.createCompilerHost(options);
  const origGet = host.getSourceFile;
  host.getSourceFile = (fn, lang) =>
    fn === fileName ? ts.createSourceFile(fn, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS) : origGet(fn, lang);
  host.fileExists = (fn) => fn === fileName;
  host.readFile = (fn) => (fn === fileName ? text : undefined);
  const program = ts.createProgram([fileName], options, host);
  const sf = program.getSourceFile(fileName);
  const checker = program.getTypeChecker();
  const body = findIifeBody(sf);
  const lineOf = (pos) => sf.getLineAndCharacterOfPosition(pos).line + 1;

  const decls = new Map(); // name -> decl
  const bySymbol = new Map();
  const declNameNodes = new Set();
  const statements = [];

  for (const st of body.statements) {
    const info = { node: st, start: st.getStart(sf), end: st.getEnd(), names: [] };
    statements.push(info);
    const add = (nameNode, kind) => {
      const d = {
        name: nameNode.text,
        kind,
        stmt: st,
        stmtStart: info.start,
        stmtEnd: info.end,
        line: lineOf(info.start),
        nameNode,
        refs: [],
      };
      if (decls.has(d.name)) {
        throw new Error(`appAnalysis: duplicate top-level declaration "${d.name}" (lines ${decls.get(d.name).line} and ${d.line}) — dedupe before extracting`);
      }
      decls.set(d.name, d);
      info.names.push(d.name);
      declNameNodes.add(nameNode);
      const sym = checker.getSymbolAtLocation(nameNode);
      if (sym) bySymbol.set(sym, d);
    };
    if (ts.isFunctionDeclaration(st) && st.name) add(st.name, 'function');
    else if (ts.isClassDeclaration(st) && st.name) add(st.name, 'class');
    else if (ts.isVariableStatement(st)) {
      const fl = st.declarationList.flags;
      const kind = fl & ts.NodeFlags.Const ? 'const' : fl & ts.NodeFlags.Let ? 'let' : 'var';
      for (const vd of st.declarationList.declarations) {
        for (const n of bindingNames(vd.name, [])) add(n, kind);
      }
    }
  }

  const refs = [];
  function visit(node, fnDepth) {
    if (ts.isIdentifier(node) && !declNameNodes.has(node)) {
      const parent = node.parent;
      let sym;
      const isShorthand = parent && ts.isShorthandPropertyAssignment(parent) && parent.name === node;
      if (isShorthand) sym = checker.getShorthandAssignmentValueSymbol(parent);
      else sym = checker.getSymbolAtLocation(node);
      const d = sym && bySymbol.get(sym);
      if (d) {
        let isWrite = false;
        let complexWrite = false;
        if (ts.isBinaryExpression(parent) && parent.left === node && ASSIGN_OPS.has(parent.operatorToken.kind)) isWrite = true;
        if (
          (ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent)) &&
          (parent.operator === ts.SyntaxKind.PlusPlusToken || parent.operator === ts.SyntaxKind.MinusMinusToken)
        ) {
          isWrite = true;
        }
        // Destructuring-assignment targets ([a, b] = …, ({ a } = …)) cannot be rewritten to a member expression safely.
        let p = parent;
        let child = node;
        while (p && (ts.isArrayLiteralExpression(p) || ts.isObjectLiteralExpression(p) || ts.isShorthandPropertyAssignment(p) || ts.isPropertyAssignment(p) || ts.isSpreadElement(p))) {
          child = p;
          p = p.parent;
        }
        if (child !== node && p && ts.isBinaryExpression(p) && p.left === child && p.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
          complexWrite = true;
        }
        if (p && (ts.isForOfStatement(p) || ts.isForInStatement(p)) && p.initializer === (child === node ? node : child)) complexWrite = true;
        const isCall =
          (ts.isCallExpression(parent) && parent.expression === node) ||
          (ts.isNewExpression(parent) && parent.expression === node) ||
          (ts.isTaggedTemplateExpression(parent) && parent.tag === node);
        const isTypeofCheck = ts.isTypeOfExpression(parent);
        const r = {
          decl: d,
          name: d.name,
          start: node.getStart(sf),
          end: node.getEnd(),
          line: lineOf(node.getStart(sf)),
          isWrite,
          complexWrite,
          isCall,
          isTypeofCheck,
          isShorthand,
          eager: fnDepth === 0,
        };
        refs.push(r);
        d.refs.push(r);
      }
    }
    const nextDepth = isFunctionLike(node) ? fnDepth + 1 : fnDepth;
    ts.forEachChild(node, (c) => visit(c, nextDepth));
  }
  for (const st of body.statements) {
    // Function declarations' bodies are deferred; everything else at depth 0 runs at eval time.
    visit(st, ts.isFunctionDeclaration(st) ? 1 : 0);
  }

  // Line -> char offset helpers.
  const lineStarts = sf.getLineStarts();
  const offsetOfLine = (line) => (line - 1 < lineStarts.length ? lineStarts[line - 1] : text.length);

  return { text, sf, body, decls, refs, statements, lineOf, offsetOfLine, lineCount: lineStarts.length };
}

function analyzeFile(file) {
  return analyzeText(fs.readFileSync(file, 'utf8'));
}

/** Banner-delimited sections: `  // ====\n  // TITLE\n  // ====`. */
function findSections(text) {
  const lines = text.split('\n');
  const out = [];
  for (let i = 0; i + 2 < lines.length; i++) {
    if (/^  \/\/ ={20,}\s*$/.test(lines[i]) && /^  \/\/ \S/.test(lines[i + 1]) && /^  \/\/ ={20,}\s*$/.test(lines[i + 2])) {
      out.push({ title: lines[i + 1].replace(/^  \/\/ /, '').trim(), bannerLine: i + 1 });
      i += 2;
    }
  }
  for (let k = 0; k < out.length; k++) {
    out[k].bodyStart = out[k].bannerLine + 3;
    out[k].bodyEnd = (k + 1 < out.length ? out[k + 1].bannerLine : lines.length + 1) - 1;
  }
  return out;
}

module.exports = { analyzeText, analyzeFile, findSections };
