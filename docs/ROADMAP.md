# Ruta Public Roadmap & Version History

**Current Release:** `v0.4.0` (60% progress toward Enterprise v1.0 GA)

---

## Version History (Shipped)

### `v0.4.0` — Live Now (Production Adapters & 1-Line MCP)
- Added `ruta mcp` subcommand directly in CLI (`bin/ruta.mjs`).
- Added `ruta watch <file.ruta> [--out file.ts]` (<10ms auto-recompilation on save).
- Added production adapters (`src/adapters/index.mjs`): `createPostgresCap` (Postgres/Supabase/Neon), `createFetchHandler` (Next.js App Router / Hono / Bun / Cloudflare Workers), `createExpressMiddleware` (Express).
- Added live 60fps telemetry data-flow animation and 3-audience cards on https://ruta-dev.space.

### `v0.3.0` — Vibe-Coder DX
- Added `ruta dev` hot-reload HTTP server and `ruta test` inline test runner (`src/runtime/dev-server.mjs`).
- Added zero-dependency safe standard library (`src/stdlib/index.mjs`): `parse.*`, `sanitize.*` (with SSRF guard), `crypto.*`, `jwt.*`, `createCache`, `createQueue`.
- Created VS Code & Cursor syntax highlighting extension (`editors/vscode-ruta/`).

### `v0.2.0` — AI-Native Core & OWASP Security
- Python-like canonical syntax + TypeScript union/record types + Go explicit `Result<T, E>` errors.
- Compile-time OWASP protection: `Untrusted<T>` taint tracking (SQLi, XSS, SSRF, Path Traversal) + `uses` capability isolation + `limit` timeouts.
- Control flow: exhaustive `match`, bounded `for ... in` (banned `while`), declarative `route`, inline `test` / `assert`.
- Zero-dependency CLI, MCP server, Browser Playground, and Sandbox Benchmark (`-60%` tokens).

---

## Upcoming Milestones

### `v0.5.0` — Multi-Target & Public Benchmark (Q2)
- Publish `ruta-dev` on npm (`npx ruta-dev init` / `npx -y ruta-dev mcp`).
- Go and WebAssembly (WASI) compilation targets alongside TypeScript.
- Official GBNF & JSON Schema grammars for 100% syntax-guaranteed LLM constrained decoding.
- Open 50-task **AgentCost Bench** public leaderboard across major LLMs.

### `v1.0.0` — Enterprise GA (Q3)
- Formal `require` / `ensure` pre- and post-condition contract verifier.
- Full Language Server Protocol (LSP) for all editors.
- Automated OWASP / SOC2 compliance report generator and capability policy files.
