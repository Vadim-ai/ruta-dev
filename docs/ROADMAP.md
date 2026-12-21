# Ruta Public Roadmap

## v0.2 — AI-Native Core & OWASP Security (Live Now)
- Python-like canonical syntax + TypeScript union/record types + Go explicit `Result<T, E>` errors.
- Compile-time OWASP security: `Untrusted<T>` taint tracking (SQLi, XSS, SSRF, Path Traversal) + `uses` capability guards + `limit` timeouts.
- Control flow & APIs: `match` (exhaustive), bounded `for ... in`, declarative `route`, inline `test` / `assert`.
- Zero-dependency CLI (`ruta init`, `ruta check --json`, `ruta compile`), MCP server (`bin/mcp-server.mjs`), Browser Playground, and Sandbox Benchmark.

## v0.3 — Vibe-Coder DX (Q1)
- Publish `ruta-lang` on npm (`npx ruta-lang init`).
- VS Code & Cursor syntax highlighting extension.
- Built-in `ruta dev` hot-reload HTTP server runner.
- Expanded safe standard library (`jwt`, `cache`, `queue`).

## v0.5 — Multi-Target & Constrained Decoding (Q2)
- Go and WebAssembly (WASI) compilation targets alongside TypeScript.
- Official GBNF & JSON Schema grammars for 100% syntax-guaranteed LLM constrained decoding.
- Open 50-task **AgentCost Bench** public leaderboard across major LLMs.

## v1.0 — Enterprise GA (Q3)
- Formal `require` / `ensure` pre- and post-condition contract verifier.
- Full Language Server Protocol (LSP) for all editors.
- Automated OWASP / SOC2 compliance report generator and capability policy files.
