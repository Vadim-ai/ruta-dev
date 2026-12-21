# Ruta (`ruta-dev`) — v0.5.0

> **The first AI-native, secure-by-construction backend language that compiles to TypeScript and Go.**  
> Python readability + TypeScript types + Go strictness + built-in OWASP security. **10× lower AI-agent coding costs.**

## Start in 3 Working Steps (Zero Dependencies, Node.js 20+)

1. **Clone & Scaffold:**
   ```bash
   git clone https://github.com/Vadim-ai/ruta-dev.git
   node ruta-dev/bin/ruta.mjs init my-app
   node ruta-dev/bin/ruta.mjs dev my-app/app.ruta
   ```
2. **Connect MCP to Cursor / Claude Code / Antigravity:**
   ```json
   {
     "mcpServers": {
       "ruta": { "command": "node", "args": ["./ruta-dev/bin/ruta.mjs", "mcp"] }
     }
   }
   ```
3. **Compile & Ship to Production:**
   ```bash
   node ruta-dev/bin/ruta.mjs check my-app/app.ruta --json
   node ruta-dev/bin/ruta.mjs watch my-app/app.ruta --out my-app/app.ts
   ```
   Use built-in adapters in `src/adapters/index.mjs` (`createPostgresCap`, `createFetchHandler`, `createExpressMiddleware`) for PostgreSQL/Supabase, Next.js App Router, Hono, and Express.

## What's in v0.5.0
- **Multi-Target Compiler (`src/compiler/`):** compiles `.ruta` to strict **TypeScript** (`--target ts`) AND idiomatic **Go** (`--target go`) with `context.WithTimeout` and typed capabilities.
- **Official GBNF Grammar (`grammars/ruta.gbnf`):** 100% syntactically guaranteed LLM constrained decoding for llama.cpp, Ollama, and vLLM (`ruta grammar`).
- **OWASP Security Engine:** `Untrusted<T>` taint tracking (SQLi, XSS, SSRF, Path Traversal), `uses` capability isolation, `limit` timeouts, exhaustive `match`, bounded `for`, `route`, `test`, and structured `--json` agent fixes.
- **Safe Zero-Dep Stdlib (`src/stdlib/`):** `parse.*`, `sanitize.*`, `crypto.*`, `jwt.*`, `createCache`, `createQueue`.
- **Live Dev Server, Watch & MCP (`bin/ruta.mjs`):** `ruta dev`, `ruta watch` (<10ms TS rebuild), `ruta test`, `ruta mcp` (supports `ts` & `go`).
- **Production Adapters (`src/adapters/`):** PostgreSQL/Supabase, Next.js/Hono/Edge Fetch API, Express middleware.
- **VS Code & Cursor Extension (`editors/vscode-ruta/`):** Syntax highlighting for `.ruta`.

## Documentation (English)
- [Getting Started (3-Step Setup)](docs/GETTING_STARTED.md)
- [Language Guide v0.4](docs/LANGUAGE_GUIDE.md)
- [Enterprise Security & OWASP Matrix](docs/SECURITY_ENTERPRISE.md)
- [Public Roadmap & Changelog](docs/ROADMAP.md)
- [Agent SKILL](skills/ruta/SKILL.md)

## Support & Contact
- **Website & Live Playground:** https://ruta-dev.space
- **GitHub:** https://github.com/Vadim-ai/ruta-dev
- **Contact / Enterprise / Partnerships:** vadim.phobia@gmail.com
- **Support Open-Source Development (WebMoney):** https://donate.webmoney.com/w/MTRCWd1Ngfg2faiJ5RjQxu

*Independent open-source project (MIT License), co-designed with AI. Not affiliated with or endorsed by Google.*
