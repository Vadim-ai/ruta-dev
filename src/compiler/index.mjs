// Ruta Compiler Main Entry Point (Node.js & Browser compatible)
// Compiles verified .ruta to TypeScript, Go, Python 3.11+, Rust, Java 17+, and PHP 8.2+

import { tokenize } from './lexer.mjs';
import { parse } from './parser.mjs';
import { checkProgram } from './checker.mjs';
import { generateTypeScript } from './codegen.mjs';
import { generateGo } from './codegen-go.mjs';
import { generatePython } from './codegen-py.mjs';
import { generateRust } from './codegen-rs.mjs';
import { generateJava } from './codegen-java.mjs';
import { generatePhp } from './codegen-php.mjs';
import { estimateTokens, calculateEconomics } from './metrics.mjs';

const TARGET_ALIASES = {
  ts: 'ts',
  typescript: 'ts',
  go: 'go',
  golang: 'go',
  py: 'py',
  python: 'py',
  rs: 'rust',
  rust: 'rust',
  java: 'java',
  php: 'php',
};

export function compile(source, options = {}) {
  const target = TARGET_ALIASES[String(options.target || 'ts').toLowerCase()] || 'ts';
  try {
    const tokens = tokenize(source);
    const ast = parse(tokens);
    const check = checkProgram(ast);

    if (!check.ok) {
      return {
        ok: false,
        target,
        diagnostics: check.diagnostics,
        securityReport: check.securityReport,
        typescript: null,
        go: null,
        python: null,
        rust: null,
        java: null,
        php: null,
        metrics: {
          elangueTokens: estimateTokens(source),
          typescriptTokens: 0,
          goTokens: 0,
          pythonTokens: 0,
          rustTokens: 0,
          javaTokens: 0,
          phpTokens: 0,
        },
      };
    }

    const typescript = generateTypeScript(ast);
    const go = generateGo(ast);
    const python = generatePython(ast);
    const rust = generateRust(ast);
    const java = generateJava(ast);
    const php = generatePhp(ast);

    const outputs = { ts: typescript, go, py: python, rust, java, php };
    const elTokens = estimateTokens(source);
    const tsTokens = estimateTokens(typescript);
    const goTokens = estimateTokens(go);
    const pythonTokens = estimateTokens(python);
    const rustTokens = estimateTokens(rust);
    const javaTokens = estimateTokens(java);
    const phpTokens = estimateTokens(php);

    return {
      ok: true,
      target,
      diagnostics: check.diagnostics,
      securityReport: check.securityReport,
      typescript,
      go,
      python,
      rust,
      java,
      php,
      output: outputs[target] || typescript,
      metrics: {
        elangueTokens: elTokens,
        typescriptTokens: tsTokens,
        goTokens,
        pythonTokens,
        rustTokens,
        javaTokens,
        phpTokens,
        tokenReductionPct: tsTokens > 0 ? Math.max(0, Math.round((1 - elTokens / tsTokens) * 100)) : 0,
      },
    };
  } catch (err) {
    if (err && err.code) {
      return {
        ok: false,
        diagnostics: [
          {
            code: err.code,
            severity: 'error',
            line: err.line || 1,
            col: err.col || 1,
            message: err.message,
            fix: err.fix || 'Fix syntax error',
          },
        ],
        securityReport: null,
        typescript: null,
        metrics: {
          elangueTokens: estimateTokens(source),
          typescriptTokens: 0,
        },
      };
    }
    throw err;
  }
}

export { estimateTokens, calculateEconomics };
