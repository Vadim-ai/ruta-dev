#!/usr/bin/env node
// Live LLM AgentCost Benchmark Runner (Zero Dependencies, native fetch)
// Supports OpenAI-compatible APIs (OPENAI_API_KEY / OPENAI_BASE_URL / MODEL) or Gemini (GEMINI_API_KEY)

import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '../src/compiler/index.mjs';
import { BENCHMARK_TASKS } from './tasks.mjs';

const DIR = dirname(fileURLToPath(import.meta.url));
const ROOT = join(DIR, '..');
const RUTA_SKILL = readFileSync(join(ROOT, 'skills', 'ruta', 'SKILL.md'), 'utf8');

const OPENAI_KEY = process.env.OPENAI_API_KEY;
const OPENAI_BASE = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
const GEMINI_KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.MODEL || (GEMINI_KEY ? 'gemini-2.5-flash' : 'gpt-4o-mini');
const LIMIT = Number(process.env.TASKS || 3);

if (!OPENAI_KEY && !GEMINI_KEY) {
  console.log(`Live LLM Benchmark Runner (AgentCost Bench)

Set an API key to run real end-to-end LLM trials (Ruta vs TypeScript):
  GEMINI_API_KEY=... node benchmark/run-llm-bench.mjs
  OPENAI_API_KEY=... MODEL=gpt-4o-mini node benchmark/run-llm-bench.mjs
  TASKS=5 OPENAI_API_KEY=... node benchmark/run-llm-bench.mjs
`);
  process.exit(0);
}

async function callLLM(system, user) {
  if (GEMINI_KEY && !OPENAI_KEY) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${GEMINI_KEY}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
      }),
    });
    const data = await res.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const usage = data.usageMetadata || {};
    return {
      text,
      inputTokens: usage.promptTokenCount || 0,
      outputTokens: usage.candidatesTokenCount || 0,
    };
  }

  const res = await fetch(`${OPENAI_BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${OPENAI_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.1,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });
  const data = await res.json();
  return {
    text: data.choices?.[0]?.message?.content || '',
    inputTokens: data.usage?.prompt_tokens || 0,
    outputTokens: data.usage?.completion_tokens || 0,
  };
}

function stripFences(text) {
  const m = text.match(/```[a-zA-Z]*\n([\s\S]*?)```/);
  return (m ? m[1] : text).trim();
}

const report = [];
for (const task of BENCHMARK_TASKS.slice(0, LIMIT)) {
  console.log(`\n▶ Running live LLM task: ${task.nameEn} (${MODEL})`);

  // 1. Ruta trial with up to 3 compiler-guided iterations
  let rutaIn = 0, rutaOut = 0, rutaIter = 0, rutaOk = false;
  let prompt = `Implement this backend task in Ruta (.ruta). Return ONLY valid Ruta code:\nTask: ${task.nameEn} (Protect against: ${task.owasp})`;
  for (let i = 1; i <= 3; i++) {
    rutaIter = i;
    const resp = await callLLM(RUTA_SKILL, prompt);
    rutaIn += resp.inputTokens;
    rutaOut += resp.outputTokens;
    const code = stripFences(resp.text);
    const check = compile(code);
    if (check.ok) {
      rutaOk = true;
      break;
    }
    prompt = `Fix these Ruta compiler diagnostics and return ONLY corrected Ruta code:\n${JSON.stringify(check.diagnostics)}\n\nPrevious code:\n${code}`;
  }

  // 2. TypeScript baseline trial
  const tsResp = await callLLM(
    'You are a senior TypeScript engineer. Write production-safe TypeScript with Zod validation, AbortController timeout, and explicit Result error handling. Return ONLY code.',
    `Implement: ${task.nameEn} (Protect against: ${task.owasp})`
  );

  const row = {
    task: task.id,
    model: MODEL,
    ruta: { ok: rutaOk, iterations: rutaIter, inputTokens: rutaIn, outputTokens: rutaOut },
    typescript: { inputTokens: tsResp.inputTokens, outputTokens: tsResp.outputTokens },
    outputTokenSavingsPct: tsResp.outputTokens > 0 ? Math.round((1 - rutaOut / tsResp.outputTokens) * 100) : 0,
  };
  report.push(row);
  console.log(JSON.stringify(row));
}

writeFileSync(join(DIR, 'live-llm-results.json'), JSON.stringify({ model: MODEL, generatedAt: new Date().toISOString(), report }, null, 2), 'utf8');
console.log('\n✔ Saved live LLM results to benchmark/live-llm-results.json');
