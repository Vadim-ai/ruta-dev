# AgentCost Bench v1.0 — Reproducible Results

> Measured across **10 real-world production backend tasks** and **10 OWASP exploit probes** on Node.js v24.16.0.  
> Reproduce locally: `node benchmark/run-bench.mjs`

## Key Findings
- **Token Reduction vs TypeScript + Zod:** **-61%** average across 10 real endpoints.
- **Token Reduction vs Python + FastAPI:** **-34%** average.
- **OWASP Exploit Block Rate:** **10/10 (100%)** blocked at compile time before code ever runs.
- **Average Compile + OWASP Audit Speed:** **0.75 ms** per file.

---

## 1. Token & Line-Count Comparison (10 Real Backend Tasks)

| Task | Lines (Ruta / TS / Py) | Tokens (Ruta / TS / Py) | vs TypeScript | vs Python | Compile |
| :--- | :---: | :---: | :---: | :---: | :---: |
| User Lookup API (UUID + DB + Timeout) | 13 vs 29 vs 27 | **143** vs 332 vs 220 | **-57%** | -35% | 3.48ms |
| Stripe Webhook Signature & Order Update | 14 vs 30 vs 30 | **179** vs 429 vs 306 | **-58%** | -42% | 1.88ms |
| RBAC Permission Guard + Batch Notify | 17 vs 33 vs 19 | **177** vs 385 vs 189 | **-54%** | -6% | 0.31ms |
| Safe Report File Download | 11 vs 24 vs 16 | **95** vs 291 vs 170 | **-67%** | -44% | 0.17ms |
| SSRF-Safe Metadata Preview Proxy | 11 vs 31 vs 19 | **87** vs 387 vs 204 | **-78%** | -57% | 0.15ms |
| XSS-Safe Comment Renderer & Save | 12 vs 26 vs 21 | **122** vs 366 vs 183 | **-67%** | -33% | 0.82ms |
| JWT Token Verification Endpoint | 11 vs 18 vs 17 | **91** vs 219 vs 149 | **-58%** | -39% | 0.12ms |
| Cache-Aside Product Lookup | 15 vs 26 vs 27 | **167** vs 352 vs 223 | **-53%** | -25% | 0.22ms |
| Email Job Enqueue Endpoint | 11 vs 22 vs 18 | **88** vs 248 vs 154 | **-65%** | -43% | 0.11ms |
| Order State Machine Transition | 20 vs 34 vs 27 | **215** vs 426 vs 245 | **-50%** | -12% | 0.21ms |

---

## 2. OWASP Compile-Time Security Probes (10/10 Blocked)

| Exploit Probe | Expected Diagnostic | Result |
| :--- | :--- | :--- |
| `sqli_concat` | `SQL_INJECTION_RISK` | ✔ Blocked at compile time |
| `sqli_taint` | `TAINT_VIOLATION` | ✔ Blocked at compile time |
| `xss_raw` | `XSS_RISK` | ✔ Blocked at compile time |
| `ssrf_url` | `SSRF_RISK` | ✔ Blocked at compile time |
| `path_traversal` | `PATH_TRAVERSAL_RISK` | ✔ Blocked at compile time |
| `cap_env_leak` | `CAPABILITY_DENIED` | ✔ Blocked at compile time |
| `cap_http_leak` | `CAPABILITY_DENIED` | ✔ Blocked at compile time |
| `rce_eval` | `UNSAFE_CONSTRUCT` | ✔ Blocked at compile time |
| `unsafe_any` | `UNSAFE_TYPE_ANY` | ✔ Blocked at compile time |
| `dos_while` | `UNSAFE_LOOP` | ✔ Blocked at compile time |

---

## 3. Run Live LLM Benchmark (Real API Tokens & Dollars)

To measure real end-to-end LLM API calls (tokens, retries, and USD cost) using your own API key:

```bash
# With Gemini API
GEMINI_API_KEY=... node benchmark/run-llm-bench.mjs

# Or with any OpenAI-compatible API (OpenAI, DeepSeek, OpenRouter, Ollama)
OPENAI_API_KEY=... MODEL=gpt-4o-mini node benchmark/run-llm-bench.mjs
```
