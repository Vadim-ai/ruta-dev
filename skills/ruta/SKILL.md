---
name: ruta
description: Write, verify, and compile Ruta v0.4 (.ruta) code — an AI-native, secure-by-construction backend language that compiles to TypeScript.
---

# Ruta v0.4 Agent Skill

Use Ruta (`.ruta`) to write concise, statically verified, secure backend and business logic with minimal tokens and zero OWASP/PHP-class vulnerabilities.

## Syntax Rules (Canonical, 2-space indent, no semicolons)

```ruta
type Role = "admin" | "user"
type User = { id: Uuid, name: str, role: Role }
type ApiErr = NotFound | InvalidUuid | Forbidden | DbError

fn get_user(raw_id: Untrusted<str>) -> Result<User, ApiErr>
  uses db.read<Users>
  limit time=500ms, mem=16mb
:
  id = parse.uuid(raw_id)?
  row = db.one("SELECT id, name, role FROM users WHERE id = $1", id)?
  return row ?? err(NotFound)

fn check_role(role: Role) -> Result<str, ApiErr>:
  match role:
    "admin" => return ok("full")
    "user" => return ok("read")
    _ => return err(Forbidden)

route GET "/api/users/:id" -> get_user
```

## Security Rules (Enforced by Compiler)
1. **Taint Tracking:** Mark external input as `Untrusted<str>`. Sanitize via `parse.*`, `sanitize.*`, or `crypto.verify` before passing to `db.*`, `http.*`, `fs.*`, `html.raw`, or `shell.run`.
2. **No SQL Concatenation:** Always use parameterized queries (`$1`, `$2`).
3. **Capabilities (`uses`):** Declare every side effect (`db.read`, `db.write`, `http.get`, `http.post`, `fs.read`, `fs.write`, `env.read`).
4. **Exhaustive `match` & Bounded `for`:** Always include `_ => ...` in `match`. Never use `while`, `eval`, `exec`, or `any`.

## Verification Loop (CLI or MCP)
Use MCP tool `ruta_check` / `ruta_compile`, or run CLI:
```bash
node bin/ruta.mjs check <file.ruta> --json
node bin/ruta.mjs compile <file.ruta> --out <file.ts>
```
If `"ok": false`, apply the exact `fix` from `diagnostics` and re-run.
