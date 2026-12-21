# Ruta for Enterprise, CTOs & AppSec Teams

## 1. Why Human-Era Languages Are Expensive & Risky for AI Agents
1. **Token Burn:** 80–90% of AI coding budgets go to reading 15–30 context files, 4–8 retry loops, and paying flagship LLM rates to avoid type/security mistakes.
2. **The "PHP 2.0" Problem:** AI agents frequently generate SQLi, XSS, SSRF, Path Traversal, and prompt-injection secret leaks when writing dynamic or loosely-guarded code.

---

## 2. Compile-Time OWASP Security Matrix

In Ruta, vulnerable code **cannot compile**:

| OWASP Threat | Compiler Diagnostic | How Ruta Blocks It |
| :--- | :--- | :--- |
| **SQL Injection** | `SQL_INJECTION_RISK`, `TAINT_VIOLATION` | Bans string concatenation in SQL and passing `Untrusted<T>` into `db.*` without `parse.*`/`sanitize.*`. |
| **XSS** | `XSS_RISK` | Blocks `Untrusted<str>` in `html.raw` without `sanitize.html(...)`. |
| **SSRF** | `SSRF_RISK` | Blocks `Untrusted<str>` URLs in `http.get`/`http.post` without `sanitize.url(...)`. |
| **Path Traversal** | `PATH_TRAVERSAL_RISK` | Blocks `Untrusted<str>` in `fs.read`/`fs.write` without `sanitize.path(...)`. |
| **Prompt Injection / Secret Leak** | `CAPABILITY_DENIED` | Functions without `uses env.read<"...">` or `uses http.post<"...">` cannot access secrets or network. |
| **Remote Code Execution** | `UNSAFE_CONSTRUCT` | `eval`, `exec`, `Function`, `require`, `any`, and mutable globals are banned. |
| **DoS / Infinite Loops** | `UNSAFE_LOOP` + `limit` | `while` is banned; `limit time=500ms` compiles to `AbortSignal.timeout(500)`. |

---

## 3. Verified Sandbox Benchmarks (`sandbox/benchmark-results.json`)
- **User Auth & DB API:** 145 Ruta tokens vs 388 TS tokens (**-63% tokens**, 13 vs 38 lines).
- **Stripe Payment Webhook:** 179 Ruta tokens vs 464 TS tokens (**-61% tokens**, 14 vs 40 lines).
- **RBAC + Batch Notification:** 177 Ruta tokens vs 393 TS tokens (**-55% tokens**, 17 vs 37 lines).
- **Combined Effect:** -60% tokens + 1.5 iterations + Model Downscaling = **10×+ lower monthly AI costs**.

---

## 4. Zero Vendor Lock-In (`eject`)
Ruta compiles to clean, readable, strict **TypeScript** with no proprietary runtime. Teams can adopt it for a single API service and eject back to standard TypeScript at any time.

---

## 5. Security Contact & Repository
- **GitHub:** https://github.com/vadim-ai/ruta-lang
- **Security & Enterprise Inquiries:** vadim.phobia@gmail.com
