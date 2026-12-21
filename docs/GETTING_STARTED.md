# Ruta — Getting Started in 2 Minutes

Built for **vibe-coders** and **engineering teams** running AI agents (Cursor, Claude Code, Antigravity, Codex).  
**Requirements:** Node.js 20+ only. Zero external dependencies, no `npm install` needed.

---

## Step 1: Clone & Scaffold a Project (10 seconds)

```bash
git clone https://github.com/vadim-ai/ruta-lang.git
cd ruta-lang
node bin/ruta.mjs init my-app
cd my-app
```

This creates:
- `app.ruta` — a safe-by-construction API handler (`route`, `match`, `Untrusted<T>`, `uses`, `limit`).
- `.cursorrules` — ready-to-use rules for your AI coding agent.

---

## Step 2: Check Security & Compile to TypeScript

```bash
# Run OWASP Taint & Capability check
node ../bin/ruta.mjs check app.ruta

# Machine-readable JSON diagnostics for AI agents
node ../bin/ruta.mjs check app.ruta --json

# Compile to clean, ejectable TypeScript
node ../bin/ruta.mjs compile app.ruta --out app.ts
```

---

## Step 3: Connect to Your AI Agent (MCP or Prompt)

### Option A: Zero-Dependency MCP Server
Add to your Cursor, Claude Code, Antigravity, or Codex MCP config:

```json
{
  "mcpServers": {
    "ruta-lang": {
      "command": "node",
      "args": ["/absolute/path/to/bin/mcp-server.mjs"]
    }
  }
}
```

Your agent immediately gets `ruta_check`, `ruta_compile`, and `ruta_economics`.

### Option B: 1-Line Prompt / SKILL
Copy `skills/ruta/SKILL.md` into your agent skills folder, or paste:
> `Write backend handlers in Ruta (.ruta), run ruta check --json, apply any fix, and compile to TypeScript.`
