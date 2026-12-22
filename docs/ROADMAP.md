# Ruta Public Roadmap & Version History

**Current Release:** `v0.7.0` (95% progress toward Enterprise v1.0 GA)

---

## Version History (Shipped)

### `v0.7.0` — Live Now (Token-Efficiency Supercharger)
- **`ruta map` + MCP `ruta_map` (`src/compiler/mapper.mjs`):** signature-only contract map cuts **~70% of AI input tokens** across multi-file projects.
- **Minified Compact MCP (`bin/mcp-server.mjs`):** single-line JSON responses cut **~50% of tool-loop tokens**.
- **Safe `crud` Macro:** 4 lines of Ruta expand into 4 OWASP-safe TS & Go endpoints (**-90% tokens**), enforcing mandatory `uses` and `auth` policies (prevents IDOR / open DELETE).
- **Compact `SKILL.md` (<400 BPE tokens)** optimized for LLM Prompt Caching.

### `v0.6.0` — Multi-File, Contracts & LSP
- Added `import "./file.ruta"` multi-file module bundler (`src/compiler/bundler.mjs`) with cycle detection.
- Added `require` / `ensure` business-rule contracts compiled to runtime guards in TS & Go.
- Added zero-dependency LSP server (`bin/lsp-server.mjs`, `ruta lsp`) for real-time OWASP squiggles in VS Code / Cursor.

### `v0.5.0` — Live Now (Multi-Target Go + Constrained Decoding)
- Added **Go compilation target** (`src/compiler/codegen-go.mjs`, `ruta compile --target go`) with `context.WithTimeout`, typed structs, `(T, error)` returns, and `Routes`.
- Added live **Go tab** in the Browser Playground on https://ruta-dev.space alongside TypeScript.
- Added official **GBNF grammar** (`grammars/ruta.gbnf`, `ruta grammar`) and JSON Diagnostics Schema (`grammars/ruta-diagnostics.schema.json`) for 100% constrained LLM decoding (llama.cpp / Ollama / vLLM).
- Updated MCP `ruta_compile` tool to support both `target: "ts"` and `target: "go"`.

### `v0.4.0` — Production Adapters & 1-Line MCP
- Added `ruta mcp` subcommand directly in CLI (`bin/ruta.mjs`) and `ruta watch` (<10ms rebuild).
- Added production adapters (`src/adapters/index.mjs`): `createPostgresCap` (Postgres/Supabase/Neon), `createFetchHandler` (Next.js / Hono / Edge), `createExpressMiddleware` (Express).

### `v0.3.0` — Vibe-Coder DX
- Added `ruta dev` hot-reload HTTP server and `ruta test` inline test runner (`src/runtime/dev-server.mjs`).
- Added zero-dependency safe standard library (`src/stdlib/index.mjs`): `parse.*`, `sanitize.*`, `crypto.*`, `jwt.*`, `createCache`, `createQueue`.
- Created VS Code & Cursor syntax highlighting extension (`editors/vscode-ruta/`).

### `v0.2.0` — AI-Native Core & OWASP Security
- Python-like canonical syntax + TypeScript union/record types + Go explicit `Result<T, E>` errors.
- Compile-time OWASP protection (`Untrusted<T>` taint tracking + `uses` capability isolation + `limit` timeouts).

---

## Upcoming Milestone

### `v1.0.0` — Enterprise GA (Q3)
- Publish `ruta-dev` on npm (`npx ruta-dev init` / `npx -y ruta-dev mcp`).
- Formal `require` / `ensure` pre- and post-condition contract verifier.
- Full Language Server Protocol (LSP) for all editors.
- Automated OWASP / SOC2 compliance report generator and WebAssembly (WASI) target.
