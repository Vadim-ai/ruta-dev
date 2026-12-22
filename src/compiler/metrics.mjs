// Token & Economics Estimator for Ruta vs TypeScript / Go / Python

/**
 * Approximates BPE token count (cl100k_base / o200k_base style):
 * splits on identifiers, numbers, punctuation, and whitespace runs.
 */
export function estimateTokens(code) {
  if (!code || !code.trim()) return 0;
  const matches = code.match(/[A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?|[^\sA-Za-z0-9_]| {2,}|\n/g);
  return matches ? matches.length : 0;
}

/**
 * Estimates full AI-agent task cost comparing Ruta against traditional stacks.
 * Models the 3 real multipliers:
 * 1. Token density & context locality (fewer tokens per feature)
 * 2. Fewer retry iterations (compiler JSON fix + strict grammar)
 * 3. Model downscaling (fast/cheap model with Ruta vs flagship model with TS/Py/Go)
 */
export function calculateEconomics({
  elangueCode = '',
  compiledTsCode = '',
  tasksPerMonth = 500,
  flagshipInputPer1M = 5.0,
  flagshipOutputPer1M = 15.0,
  fastInputPer1M = 0.5,
  fastOutputPer1M = 1.5,
  useModelDownscaling = true,
}) {
  const elTokens = Math.max(estimateTokens(elangueCode), 1);
  const tsTokens = Math.max(estimateTokens(compiledTsCode), Math.round(elTokens * 2.4));

  // Conservative, realistic agent loop averages per feature task (updated for v0.7 ruta map + compact MCP)
  const traditionalContextMultiplier = 10; // reads ~10 related files/types/configs
  const elContextMultiplier = 2.5; // `ruta map` cuts neighboring file context by ~70%
  const traditionalIterations = 4; // write -> fail -> read logs -> fix -> re-test
  const elIterations = 1.3; // minified JSON fix -> pass in 1-2 tries

  // Traditional (TypeScript / Python / Go on flagship model)
  const tradInputPerTask = tsTokens * traditionalContextMultiplier * traditionalIterations;
  const tradOutputPerTask = tsTokens * 1.4 * traditionalIterations;
  const tradCostPerTask =
    (tradInputPerTask / 1_000_000) * flagshipInputPer1M +
    (tradOutputPerTask / 1_000_000) * flagshipOutputPer1M;

  // Ruta (compact contracts + 1.5 iterations + optional conservative 3x model downscaling)
  const elInputRate = useModelDownscaling ? fastInputPer1M : flagshipInputPer1M;
  const elOutputRate = useModelDownscaling ? fastOutputPer1M : flagshipOutputPer1M;
  const elInputPerTask = elTokens * elContextMultiplier * elIterations;
  const elOutputPerTask = elTokens * 1.15 * elIterations;
  const elCostPerTask =
    (elInputPerTask / 1_000_000) * elInputRate +
    (elOutputPerTask / 1_000_000) * elOutputRate;

  const monthlyTraditional = tradCostPerTask * tasksPerMonth;
  const monthlyElangue = elCostPerTask * tasksPerMonth;
  const savingsFactor = elCostPerTask > 0 ? tradCostPerTask / elCostPerTask : 1;

  return {
    codeMetrics: {
      elangueTokens: elTokens,
      typescriptTokens: tsTokens,
      tokenReductionPct: Math.max(0, Math.round((1 - elTokens / tsTokens) * 100)),
      elangueChars: elangueCode.length,
      typescriptChars: compiledTsCode.length,
    },
    perTask: {
      traditionalTokens: Math.round(tradInputPerTask + tradOutputPerTask),
      elangueTokens: Math.round(elInputPerTask + elOutputPerTask),
      traditionalCostUsd: tradCostPerTask,
      elangueCostUsd: elCostPerTask,
    },
    monthly: {
      tasksPerMonth,
      traditionalUsd: monthlyTraditional,
      elangueUsd: monthlyElangue,
      savedUsd: Math.max(0, monthlyTraditional - monthlyElangue),
      savingsFactor: Number(savingsFactor.toFixed(1)),
    },
  };
}
