#!/usr/bin/env node
// AgentCost Bench Runner — reproducible 10-task benchmark (Ruta vs TypeScript+Zod vs Python+FastAPI) + 10 OWASP probes

import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, estimateTokens } from '../src/compiler/index.mjs';
import { BENCHMARK_TASKS, OWASP_ATTACK_PROBES } from './tasks.mjs';

const DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(DIR, '..');

const taskResults = [];

for (const task of BENCHMARK_TASKS) {
  const t0 = performance.now();
  const compiled = compile(task.ruta);
  const compileMs = Number((performance.now() - t0).toFixed(2));

  if (!compiled.ok) {
    throw new Error(`Benchmark task ${task.id} failed to compile: ${JSON.stringify(compiled.diagnostics)}`);
  }

  const rutaTokens = estimateTokens(task.ruta);
  const tsTokens = estimateTokens(task.typescript);
  const pyTokens = estimateTokens(task.python);
  const goTokens = estimateTokens(compiled.go);

  const rutaLines = task.ruta.trim().split('\n').length;
  const tsLines = task.typescript.trim().split('\n').length;
  const pyLines = task.python.trim().split('\n').length;

  taskResults.push({
    id: task.id,
    category: task.category,
    nameEn: task.nameEn,
    nameRu: task.nameRu,
    owasp: task.owasp,
    compileMs,
    elTokens: rutaTokens,
    tsTokens,
    pyTokens,
    goTokens,
    tokenReductionPct: Math.round((1 - rutaTokens / tsTokens) * 100),
    vsPythonReductionPct: Math.round((1 - rutaTokens / pyTokens) * 100),
    elLines: rutaLines,
    tsLines,
    pyLines,
  });
}

// Run 10 OWASP security attack probes
const probeResults = OWASP_ATTACK_PROBES.map((probe) => {
  const res = compile(probe.code);
  const blocked = !res.ok && res.diagnostics.some((d) => d.code === probe.expectedCode);
  return {
    id: probe.id,
    expectedCode: probe.expectedCode,
    blocked,
    codes: res.diagnostics.map((d) => d.code),
  };
});

const blockedCount = probeResults.filter((p) => p.blocked).length;

const avg = (arr, fn) => Math.round(arr.reduce((s, x) => s + fn(x), 0) / arr.length);
const avgFloat = (arr, fn) => Number((arr.reduce((s, x) => s + fn(x), 0) / arr.length).toFixed(2));

const summary = {
  benchmark: 'AgentCost Bench v1.0',
  generatedAt: new Date().toISOString(),
  taskCount: taskResults.length,
  avgTokenReductionVsTsPct: avg(taskResults, (t) => t.tokenReductionPct),
  avgTokenReductionVsPyPct: avg(taskResults, (t) => t.vsPythonReductionPct),
  avgCompileMs: avgFloat(taskResults, (t) => t.compileMs),
  owaspBlocked: `${blockedCount}/${probeResults.length}`,
  owaspBlockRatePct: Math.round((blockedCount / probeResults.length) * 100),
  tasks: taskResults,
  owaspProbes: probeResults,
};

writeFileSync(join(DIR, 'results.json'), JSON.stringify(summary, null, 2), 'utf8');
// Also sync website benchmark-results.json so https://ruta-dev.space uses the latest 10-task data
writeFileSync(join(ROOT, 'sandbox', 'benchmark-results.json'), JSON.stringify(summary, null, 2), 'utf8');

// Generate clean Markdown REPORT.md for GitHub & Hacker News
const rows = taskResults
  .map(
    (t) =>
      `| ${t.nameEn} | ${t.elLines} vs ${t.tsLines} vs ${t.pyLines} | **${t.elTokens}** vs ${t.tsTokens} vs ${t.pyTokens} | **-${t.tokenReductionPct}%** | -${t.vsPythonReductionPct}% | ${t.compileMs}ms |`
  )
  .join('\n');

const probeRows = probeResults
  .map((p) => `| \`${p.id}\` | \`${p.expectedCode}\` | ${p.blocked ? '✔ Blocked at compile time' : '✖ Missed'} |`)
  .join('\n');

const reportMd = `# AgentCost Bench v1.0 — Reproducible Results

> Measured across **${summary.taskCount} real-world production backend tasks** and **${probeResults.length} OWASP exploit probes** on Node.js ${process.version}.  
> Reproduce locally: \`node benchmark/run-bench.mjs\`

## Key Findings
- **Token Reduction vs TypeScript + Zod:** **-${summary.avgTokenReductionVsTsPct}%** average across 10 real endpoints.
- **Token Reduction vs Python + FastAPI:** **-${summary.avgTokenReductionVsPyPct}%** average.
- **OWASP Exploit Block Rate:** **${summary.owaspBlocked} (${summary.owaspBlockRatePct}%)** blocked at compile time before code ever runs.
- **Average Compile + OWASP Audit Speed:** **${summary.avgCompileMs} ms** per file.

---

## 1. Token & Line-Count Comparison (10 Real Backend Tasks)

| Task | Lines (Ruta / TS / Py) | Tokens (Ruta / TS / Py) | vs TypeScript | vs Python | Compile |
| :--- | :---: | :---: | :---: | :---: | :---: |
${rows}

---

## 2. OWASP Compile-Time Security Probes (${summary.owaspBlocked} Blocked)

| Exploit Probe | Expected Diagnostic | Result |
| :--- | :--- | :--- |
${probeRows}

---

## 3. Run Live LLM Benchmark (Real API Tokens & Dollars)

To measure real end-to-end LLM API calls (tokens, retries, and USD cost) using your own API key:

\`\`\`bash
# With Gemini API
GEMINI_API_KEY=... node benchmark/run-llm-bench.mjs

# Or with any OpenAI-compatible API (OpenAI, DeepSeek, OpenRouter, Ollama)
OPENAI_API_KEY=... MODEL=gpt-4o-mini node benchmark/run-llm-bench.mjs
\`\`\`
`;

writeFileSync(join(DIR, 'REPORT.md'), reportMd, 'utf8');

console.log(`✔ AgentCost Bench complete: ${summary.taskCount} tasks | -${summary.avgTokenReductionVsTsPct}% vs TS | -${summary.avgTokenReductionVsPyPct}% vs Python | OWASP ${summary.owaspBlocked} (${summary.owaspBlockRatePct}%) | avg compile ${summary.avgCompileMs}ms`);
if (blockedCount !== probeResults.length) {
  process.exit(1);
}
