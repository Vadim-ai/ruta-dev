# Ruta v0.2 — Language Guide

**Ruta** (`.ruta`) combines **Python** readability, **TypeScript** union/record types, **Go** explicit error handling, and **compile-time OWASP security**.

---

## 1. Types (`type`)
No `any`, no `undefined`, no implicit type coercion.

```ruta
type Role = "admin" | "editor" | "user"
type User = { id: Uuid, email: Email, role: Role }
type ApiErr = NotFound | Forbidden | InvalidInput | DbError
```

Built-ins: `str`, `int`, `float`, `bool`, `Uuid`, `Email`, `Url`, `List<T>`, `Result<T, E>`, `Untrusted<T>`.

---

## 2. Functions, Capabilities (`uses`) & Limits (`limit`)
Functions are **pure by default**. Every external side effect must be explicitly declared with `uses`:

```ruta
fn get_user(raw_id: Untrusted<str>) -> Result<User, ApiErr>
  uses db.read<Users>
  limit time=500ms, mem=16mb
:
  id = parse.uuid(raw_id)?
  row = db.one("SELECT id, email, role FROM users WHERE id = $1", id)?
  return row ?? err(NotFound)
```

- `?` propagates `Result` errors cleanly (replaces Go's `if err != nil` boilerplate).
- `??` handles empty/missing values safely.

---

## 3. Exhaustive Pattern Matching (`match`)
Every `match` requires a fallback `_` arm (`MATCH_NON_EXHAUSTIVE` if omitted):

```ruta
fn check_access(role: Role) -> Result<str, ApiErr>:
  match role:
    "admin" => return ok("full")
    "editor" => return ok("write")
    "user" => return ok("read")
    _ => return err(Forbidden)
```

---

## 4. Bounded Loops (`for ... in`)
Unbounded `while` loops are banned (`UNSAFE_LOOP`) to prevent infinite-loop DoS:

```ruta
fn notify_all(emails: List<Email>) -> Result<int, NetErr>
  uses http.post<"api.mail.example">
  limit time=2s
:
  for email in emails:
    http.post("https://api.mail.example/send", email)?
  return ok(1)
```

---

## 5. Declarative Routes (`route`) & Tests (`test`)

```ruta
route GET "/api/users/:id" -> get_user

test "admin gets full access":
  res = check_access("admin")
  assert res.ok == true
```

---

## 6. Standard Safe Modules

| Module | Purpose | Required `uses` | Clears `Untrusted`? |
| :--- | :--- | :--- | :---: |
| `parse.*` | `uuid`, `int`, `email`, `enum` | none (pure) | **Yes** |
| `sanitize.*` | `html`, `text`, `path`, `url` | none (pure) | **Yes** |
| `crypto.*` | `verify`, `hash` | none (pure) | **Yes** |
| `db.*` | `one`, `many`, `query`, `exec` | `db.read` / `db.write` | No (sink) |
| `http.*` | `get`, `post`, `put`, `delete` | `http.get` / `http.post` | No (sink) |
| `fs.*` | `read`, `write` | `fs.read` / `fs.write` | No (sink) |
| `env.get` | read environment secret | `env.read<"KEY">` | No |
| `html.raw` | raw HTML output | none | No (XSS sink) |
