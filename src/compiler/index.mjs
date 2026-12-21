// Ruta Compiler Main Entry Point (Node.js & Browser compatible)

import { tokenize } from './lexer.mjs';
import { parse } from './parser.mjs';
import { checkProgram } from './checker.mjs';
import { generateTypeScript } from './codegen.mjs';
import { estimateTokens, calculateEconomics } from './metrics.mjs';

export function compile(source) {
  try {
    const tokens = tokenize(source);
    const ast = parse(tokens);
    const check = checkProgram(ast);

    if (!check.ok) {
      return {
        ok: false,
        diagnostics: check.diagnostics,
        securityReport: check.securityReport,
        typescript: null,
        metrics: {
          elangueTokens: estimateTokens(source),
          typescriptTokens: 0,
        },
      };
    }

    const typescript = generateTypeScript(ast);
    const elTokens = estimateTokens(source);
    const tsTokens = estimateTokens(typescript);

    return {
      ok: true,
      diagnostics: check.diagnostics,
      securityReport: check.securityReport,
      typescript,
      metrics: {
        elangueTokens: elTokens,
        typescriptTokens: tsTokens,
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
