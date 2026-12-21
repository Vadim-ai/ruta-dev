# Ruta v0.4 — Getting Started (2-Minute Setup)

Built for **vibe-coders**, **startups**, and **backend teams** shipping with AI agents (Cursor, Claude Code, Antigravity, Codex).  
**Requirements:** Node.js 20+ only. Zero external dependencies, no `npm install` needed.

---

## Step 1: Clone & Launch Your First Live API

```bash
git clone https://github.com/Vadim-ai/ruta-dev.git
node ruta-dev/bin/ruta.mjs init my-app
node ruta-dev/bin/ruta.mjs dev my-app/app.ruta
```

Open `http://127.0.0.1:3000/api/users/550e8400-e29b-41d4-a716-446655440000` — your safe API is live with hot-reload!

---

## Step 2: Connect Ruta MCP to Your AI Editor

Add this to Cursor, Claude Code, Antigravity, or Codex MCP settings:

```json
{
  "mcpServers": {
    "ruta": {
      "command": "node",
      "args": ["/absolute/path/to/ruta-dev/bin/ruta.mjs", "mcp"]
    }
  }
}
```

Your AI agent gets 3 native tools:
- `ruta_check` — OWASP security audit + exact JSON `fix` hints.
- `ruta_compile` — compiles `.ruta` to strict TypeScript.
- `ruta_economics` — calculates token & dollar savings.

Or paste this 1-line prompt into any AI chat:
> `Write backend handlers in Ruta (.ruta), run ruta check --json, apply any fix, and compile to TypeScript.`

---

## Step 3: Watch, Test & Plug Into Production

```bash
# Run inline test blocks
node ruta-dev/bin/ruta.mjs test my-app/app.ruta

# Auto-compile .ruta -> .ts on every save (<10ms)
node ruta-dev/bin/ruta.mjs watch my-app/app.ruta --out my-app/app.ts
```

Use our zero-dependency adapters in `src/adapters/index.mjs` to mount compiled routes directly into **PostgreSQL/Supabase** (`createPostgresCap`), **Next.js / Hono / Edge** (`createFetchHandler`), or **Express** (`createExpressMiddleware`).

---

## Optional: Install VS Code / Cursor Syntax Highlighting

```bash
# VS Code
cp -r ruta-dev/editors/vscode-ruta ~/.vscode/extensions/ruta-lang-vscode-0.4.0

# Cursor
cp -r ruta-dev/editors/vscode-ruta ~/.cursor/extensions/ruta-lang-vscode-0.4.0
```
