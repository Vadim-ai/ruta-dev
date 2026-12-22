// Ruta v0.6 Multi-File Module Resolver & Bundler
// Recursively resolves `import "./module.ruta"` and `import { a, b } from "./module.ruta"` with cycle detection

import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { tokenize } from './lexer.mjs';
import { parse } from './parser.mjs';
import { checkProgram } from './checker.mjs';
import { generateTypeScript } from './codegen.mjs';
import { generateGo } from './codegen-go.mjs';
import { estimateTokens } from './metrics.mjs';

export function compileFile(entryFile, options = {}) {
  const target = options.target || 'ts';
  const visited = new Set();
  const inProgress = new Set();
  const mergedDecls = [];
  const filesLoaded = [];
  let totalSourceTokens = 0;

  function loadRec(filePath, importNode = null) {
    const absPath = resolve(filePath);

    if (inProgress.has(absPath)) {
      throw {
        code: 'CIRCULAR_IMPORT',
        line: importNode?.line || 1,
        col: importNode?.col || 1,
        message: `Circular import detected: '${absPath}'`,
        fix: `Extract shared types or helpers into a third .ruta module to break the cycle`,
      };
    }

    if (visited.has(absPath)) return;

    if (!existsSync(absPath)) {
      throw {
        code: 'IMPORT_NOT_FOUND',
        line: importNode?.line || 1,
        col: importNode?.col || 1,
        message: `Imported module not found: '${importNode?.source || filePath}'`,
        fix: `Create '${importNode?.source || filePath}' or fix the relative import path`,
      };
    }

    inProgress.add(absPath);
    const source = readFileSync(absPath, 'utf8');
    totalSourceTokens += estimateTokens(source);
    filesLoaded.push(absPath);

    const tokens = tokenize(source);
    const ast = parse(tokens);
    const dir = dirname(absPath);

    for (const decl of ast.body) {
      if (decl.kind === 'ImportDecl') {
        if (!decl.source.endsWith('.ruta')) {
          throw {
            code: 'INVALID_IMPORT',
            line: decl.line,
            col: decl.col,
            message: `Only local '.ruta' module imports are allowed, got '${decl.source}'`,
            fix: `Use a relative .ruta file path, e.g. import "./auth.ruta"`,
          };
        }
        const childPath = resolve(dir, decl.source);
        loadRec(childPath, decl);
      } else {
        mergedDecls.push(decl);
      }
    }

    inProgress.delete(absPath);
    visited.add(absPath);
  }

  try {
    loadRec(entryFile);
    const mergedAst = { kind: 'Program', body: mergedDecls };
    const check = checkProgram(mergedAst);

    if (!check.ok) {
      return {
        ok: false,
        target,
        files: filesLoaded,
        diagnostics: check.diagnostics,
        securityReport: check.securityReport,
        typescript: null,
        go: null,
        metrics: { elangueTokens: totalSourceTokens, typescriptTokens: 0, goTokens: 0 },
      };
    }

    const typescript = generateTypeScript(mergedAst);
    const go = generateGo(mergedAst);
    const tsTokens = estimateTokens(typescript);
    const goTokens = estimateTokens(go);

    return {
      ok: true,
      target,
      files: filesLoaded,
      diagnostics: check.diagnostics,
      securityReport: check.securityReport,
      typescript,
      go,
      output: target === 'go' ? go : typescript,
      metrics: {
        elangueTokens: totalSourceTokens,
        typescriptTokens: tsTokens,
        goTokens,
        tokenReductionPct: tsTokens > 0 ? Math.max(0, Math.round((1 - totalSourceTokens / tsTokens) * 100)) : 0,
      },
    };
  } catch (err) {
    if (err && err.code) {
      return {
        ok: false,
        target,
        files: filesLoaded,
        diagnostics: [
          {
            code: err.code,
            severity: 'error',
            line: err.line || 1,
            col: err.col || 1,
            message: err.message,
            fix: err.fix || 'Fix error',
          },
        ],
        securityReport: null,
        typescript: null,
        go: null,
        metrics: { elangueTokens: totalSourceTokens, typescriptTokens: 0, goTokens: 0 },
      };
    }
    throw err;
  }
}
