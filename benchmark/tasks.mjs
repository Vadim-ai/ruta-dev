// AgentCost Bench v1.0 — 10 Real-World Backend Tasks (Ruta vs TypeScript+Zod vs Python+FastAPI)
// Plus 10 OWASP Security Attack Probes verified at compile time.

export const BENCHMARK_TASKS = [
  {
    id: '01_user_auth_db',
    category: 'Auth & DB',
    nameEn: 'User Lookup API (UUID + DB + Timeout)',
    nameRu: 'API поиска пользователя (UUID + БД + таймаут)',
    owasp: 'SQL Injection',
    ruta: `type Role = "admin" | "user"
type User = { id: Uuid, name: str, role: Role }
type ApiErr = NotFound | InvalidUuid | DbError

fn get_user(raw_id: Untrusted<str>) -> Result<User, ApiErr>
  uses db.read<Users>
  limit time=500ms, mem=16mb
:
  id = parse.uuid(raw_id)?
  row = db.one("SELECT id, name, role FROM users WHERE id = $1", id)?
  return row ?? err(NotFound)

route GET "/api/users/:id" -> get_user`,
    typescript: `import { z } from "zod";
import type { Database } from "./db";

export type Role = "admin" | "user";
export interface User { id: string; name: string; role: Role; }
export type ApiErr = "NotFound" | "InvalidUuid" | "DbError";
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

const UuidSchema = z.string().uuid();

export async function getUser(rawId: unknown, db: Database): Promise<Result<User, ApiErr>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 500);
  try {
    const parsed = UuidSchema.safeParse(rawId);
    if (!parsed.success) return { ok: false, error: "InvalidUuid" };
    const row = await db.queryOne<User>(
      "SELECT id, name, role FROM users WHERE id = $1",
      [parsed.data],
      { signal: controller.signal }
    );
    if (!row) return { ok: false, error: "NotFound" };
    return { ok: true, value: row };
  } catch {
    return { ok: false, error: "DbError" };
  } finally {
    clearTimeout(timer);
  }
}`,
    python: `from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, UUID4
import asyncio

app = FastAPI()

class User(BaseModel):
    id: UUID4
    name: str
    role: str

@app.get("/api/users/{raw_id}", response_model=User)
async def get_user(raw_id: str, db=Depends(get_db)):
    try:
        uid = UUID4(raw_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="InvalidUuid")
    try:
        row = await asyncio.wait_for(
            db.fetchrow("SELECT id, name, role FROM users WHERE id = $1", str(uid)),
            timeout=0.5,
        )
    except Exception:
        raise HTTPException(status_code=500, detail="DbError")
    if not row:
        raise HTTPException(status_code=404, detail="NotFound")
    return User(**dict(row))`,
  },
  {
    id: '02_stripe_webhook',
    category: 'Payments',
    nameEn: 'Stripe Webhook Signature & Order Update',
    nameRu: 'Платёжный Webhook Stripe + подпись',
    owasp: 'Forged Webhook / SQLi',
    ruta: `type Receipt = { order_id: Uuid, status: "paid" | "failed" }
type HookErr = BadSignature | InvalidUuid | DbError

fn handle_webhook(raw_body: Untrusted<str>, raw_sig: Untrusted<str>) -> Result<Receipt, HookErr>
  uses env.read<"WEBHOOK_SECRET">, db.write<Orders>
  limit time=1s, mem=32mb
:
  secret = env.get("WEBHOOK_SECRET")
  valid = crypto.verify(raw_body, raw_sig, secret)?
  order_id = parse.uuid(valid)?
  db.exec("UPDATE orders SET status = $1 WHERE id = $2", "paid", order_id)?
  return { order_id, status: "paid" }

route POST "/api/webhooks/stripe" -> handle_webhook`,
    typescript: `import crypto from "node:crypto";
import { z } from "zod";
import type { Database } from "./db";

export interface Receipt { order_id: string; status: "paid" | "failed"; }
export type HookErr = "BadSignature" | "InvalidUuid" | "DbError";
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

const UuidSchema = z.string().uuid();

export async function handleWebhook(rawBody: string, rawSig: string, db: Database): Promise<Result<Receipt, HookErr>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1000);
  try {
    const secret = process.env.WEBHOOK_SECRET;
    if (!secret) return { ok: false, error: "BadSignature" };
    const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
    if (expected.length !== rawSig.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(rawSig))) {
      return { ok: false, error: "BadSignature" };
    }
    const parsed = UuidSchema.safeParse(rawBody);
    if (!parsed.success) return { ok: false, error: "InvalidUuid" };
    await db.execute("UPDATE orders SET status = $1 WHERE id = $2", ["paid", parsed.data], { signal: controller.signal });
    return { ok: true, value: { order_id: parsed.data, status: "paid" } };
  } catch {
    return { ok: false, error: "DbError" };
  } finally {
    clearTimeout(timer);
  }
}`,
    python: `import hmac, hashlib, os, asyncio
from fastapi import FastAPI, HTTPException, Header
from pydantic import BaseModel, UUID4

app = FastAPI()

class Receipt(BaseModel):
    order_id: UUID4
    status: str

@app.post("/api/webhooks/stripe", response_model=Receipt)
async def handle_webhook(raw_body: str, raw_sig: str = Header(...), db=Depends(get_db)):
    secret = os.environ.get("WEBHOOK_SECRET")
    if not secret:
        raise HTTPException(status_code=401, detail="BadSignature")
    expected = hmac.new(secret.encode(), raw_body.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, raw_sig):
        raise HTTPException(status_code=401, detail="BadSignature")
    try:
        order_id = UUID4(raw_body)
    except ValueError:
        raise HTTPException(status_code=400, detail="InvalidUuid")
    try:
        await asyncio.wait_for(
            db.execute("UPDATE orders SET status = $1 WHERE id = $2", "paid", str(order_id)),
            timeout=1.0,
        )
    except Exception:
        raise HTTPException(status_code=500, detail="DbError")
    return Receipt(order_id=order_id, status="paid")`,
  },
  {
    id: '03_rbac_access',
    category: 'Authorization',
    nameEn: 'RBAC Permission Guard + Batch Notify',
    nameRu: 'RBAC-авторизация + рассылка',
    owasp: 'Broken Access Control',
    ruta: `type Role = "admin" | "editor" | "user"
type Err = Forbidden | NetErr

fn check_role(role: Role) -> Result<str, Err>:
  match role:
    "admin" => return ok("full")
    "editor" => return ok("write")
    "user" => return ok("read")
    _ => return err(Forbidden)

fn notify_all(emails: List<Email>) -> Result<int, Err>
  uses http.post<"api.mail.local">
  limit time=2s
:
  for email in emails:
    http.post("https://api.mail.local/send", email)?
  return ok(1)`,
    typescript: `export type Role = "admin" | "editor" | "user";
export type Err = "Forbidden" | "NetErr";
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export function checkRole(role: Role): Result<string, Err> {
  switch (role) {
    case "admin": return { ok: true, value: "full" };
    case "editor": return { ok: true, value: "write" };
    case "user": return { ok: true, value: "read" };
    default: return { ok: false, error: "Forbidden" };
  }
}

export async function notifyAll(emails: readonly string[]): Promise<Result<number, Err>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    for (const email of emails) {
      const res = await fetch("https://api.mail.local/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
        signal: controller.signal,
      });
      if (!res.ok) return { ok: false, error: "NetErr" };
    }
    return { ok: true, value: 1 };
  } catch {
    return { ok: false, error: "NetErr" };
  } finally {
    clearTimeout(timer);
  }
}`,
    python: `import httpx, asyncio
from typing import List, Literal

def check_role(role: Literal["admin", "editor", "user"]) -> str:
    if role == "admin":
        return "full"
    elif role == "editor":
        return "write"
    elif role == "user":
        return "read"
    raise PermissionError("Forbidden")

async def notify_all(emails: List[str]) -> int:
    async with httpx.AsyncClient(timeout=2.0) as client:
        for email in emails:
            resp = await client.post("https://api.mail.local/send", json={"email": email})
            if resp.status_code >= 400:
                raise RuntimeError("NetErr")
    return 1`,
  },
  {
    id: '04_file_export',
    category: 'File I/O',
    nameEn: 'Safe Report File Download',
    nameRu: 'Безопасное скачивание отчёта',
    owasp: 'Path Traversal',
    ruta: `type FileErr = InvalidPath | NotFound

fn read_report(raw_name: Untrusted<str>) -> Result<str, FileErr>
  uses fs.read<"/reports">
  limit time=500ms
:
  safe_path = sanitize.path(raw_name)?
  content = fs.read(safe_path)?
  return content ?? err(NotFound)

route GET "/api/reports/:name" -> read_report`,
    typescript: `import fs from "node:fs/promises";
import path from "node:path";

export type FileErr = "InvalidPath" | "NotFound";
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

const REPORTS_DIR = path.resolve("/reports");

export async function readReport(rawName: unknown): Promise<Result<string, FileErr>> {
  if (typeof rawName !== "string" || rawName.includes("\\0")) {
    return { ok: false, error: "InvalidPath" };
  }
  const normalized = path.normalize(rawName).replace(/^(\\.\\.(\\/|\\\\|$))+/, "");
  const fullPath = path.resolve(REPORTS_DIR, normalized);
  if (!fullPath.startsWith(REPORTS_DIR + path.sep)) {
    return { ok: false, error: "InvalidPath" };
  }
  try {
    const content = await fs.readFile(fullPath, "utf8");
    return { ok: true, value: content };
  } catch {
    return { ok: false, error: "NotFound" };
  }
}`,
    python: `from pathlib import Path
from fastapi import FastAPI, HTTPException

app = FastAPI()
REPORTS_DIR = Path("/reports").resolve()

@app.get("/api/reports/{raw_name}")
async def read_report(raw_name: str):
    if "\\x00" in raw_name:
        raise HTTPException(status_code=400, detail="InvalidPath")
    target = (REPORTS_DIR / raw_name).resolve()
    if not str(target).startswith(str(REPORTS_DIR)):
        raise HTTPException(status_code=400, detail="InvalidPath")
    if not target.exists():
        raise HTTPException(status_code=404, detail="NotFound")
    return target.read_text(encoding="utf-8")`,
  },
  {
    id: '05_ssrf_proxy',
    category: 'Networking',
    nameEn: 'SSRF-Safe Metadata Preview Proxy',
    nameRu: 'SSRF-безопасный HTTP-прокси',
    owasp: 'SSRF',
    ruta: `type ProxyErr = InvalidUrl | SsrfBlocked | NetErr

fn fetch_preview(raw_url: Untrusted<str>) -> Result<str, ProxyErr>
  uses http.get<"*">
  limit time=800ms
:
  clean_url = sanitize.url(raw_url)?
  body = http.get(clean_url)?
  return body

route GET "/api/preview" -> fetch_preview`,
    typescript: `export type ProxyErr = "InvalidUrl" | "SsrfBlocked" | "NetErr";
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

const BLOCKED_HOSTS = new Set(["localhost", "127.0.0.1", "169.254.169.254", "::1"]);

export async function fetchPreview(rawUrl: unknown): Promise<Result<string, ProxyErr>> {
  if (typeof rawUrl !== "string") return { ok: false, error: "InvalidUrl" };
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: "InvalidUrl" };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: "InvalidUrl" };
  }
  if (BLOCKED_HOSTS.has(parsed.hostname.toLowerCase())) {
    return { ok: false, error: "SsrfBlocked" };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 800);
  try {
    const res = await fetch(parsed.toString(), { signal: controller.signal });
    if (!res.ok) return { ok: false, error: "NetErr" };
    return { ok: true, value: await res.text() };
  } catch {
    return { ok: false, error: "NetErr" };
  } finally {
    clearTimeout(timer);
  }
}`,
    python: `from urllib.parse import urlparse
import httpx
from fastapi import FastAPI, HTTPException

app = FastAPI()
BLOCKED = {"localhost", "127.0.0.1", "169.254.169.254", "::1"}

@app.get("/api/preview")
async def fetch_preview(raw_url: str):
    parsed = urlparse(raw_url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(status_code=400, detail="InvalidUrl")
    if parsed.hostname.lower() in BLOCKED:
        raise HTTPException(status_code=403, detail="SsrfBlocked")
    async with httpx.AsyncClient(timeout=0.8) as client:
        resp = await client.get(raw_url)
        if resp.status_code >= 400:
            raise HTTPException(status_code=502, detail="NetErr")
        return resp.text`,
  },
  {
    id: '06_xss_comment',
    category: 'Web Security',
    nameEn: 'XSS-Safe Comment Renderer & Save',
    nameRu: 'XSS-безопасное сохранение комментария',
    owasp: 'Cross-Site Scripting (XSS)',
    ruta: `type CommentErr = InvalidInput | DbError

fn save_comment(raw_html: Untrusted<str>, raw_uid: Untrusted<str>) -> Result<str, CommentErr>
  uses db.write<Comments>
  limit time=500ms
:
  uid = parse.uuid(raw_uid)?
  safe_html = sanitize.html(raw_html)
  db.exec("INSERT INTO comments (user_id, body) VALUES ($1, $2)", uid, safe_html)?
  return ok(safe_html)

route POST "/api/comments" -> save_comment`,
    typescript: `import { z } from "zod";
import type { Database } from "./db";

export type CommentErr = "InvalidInput" | "DbError";
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

const UuidSchema = z.string().uuid();
function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export async function saveComment(rawHtml: unknown, rawUid: unknown, db: Database): Promise<Result<string, CommentErr>> {
  const uid = UuidSchema.safeParse(rawUid);
  if (!uid.success || typeof rawHtml !== "string") return { ok: false, error: "InvalidInput" };
  const safeHtml = escapeHtml(rawHtml);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 500);
  try {
    await db.execute("INSERT INTO comments (user_id, body) VALUES ($1, $2)", [uid.data, safeHtml], { signal: controller.signal });
    return { ok: true, value: safeHtml };
  } catch {
    return { ok: false, error: "DbError" };
  } finally {
    clearTimeout(timer);
  }
}`,
    python: `import html, asyncio
from fastapi import FastAPI, HTTPException
from pydantic import UUID4

app = FastAPI()

@app.post("/api/comments")
async def save_comment(raw_html: str, raw_uid: str, db=Depends(get_db)):
    try:
        uid = UUID4(raw_uid)
    except ValueError:
        raise HTTPException(status_code=400, detail="InvalidInput")
    safe_html = html.escape(raw_html)
    try:
        await asyncio.wait_for(
            db.execute("INSERT INTO comments (user_id, body) VALUES ($1, $2)", str(uid), safe_html),
            timeout=0.5,
        )
    except Exception:
        raise HTTPException(status_code=500, detail="DbError")
    return {"body": safe_html}`,
  },
  {
    id: '07_jwt_verify',
    category: 'Auth & JWT',
    nameEn: 'JWT Token Verification Endpoint',
    nameRu: 'Проверка JWT-токена и сессии',
    owasp: 'Broken Authentication',
    ruta: `type SessionErr = InvalidToken | TokenExpired

fn verify_session(raw_token: Untrusted<str>) -> Result<str, SessionErr>
  uses env.read<"JWT_SECRET">
  limit time=200ms
:
  secret = env.get("JWT_SECRET")
  claims = jwt.verify(raw_token, secret)?
  return ok(claims)

route GET "/api/session" -> verify_session`,
    typescript: `import jwt from "jsonwebtoken";

export type SessionErr = "InvalidToken" | "TokenExpired";
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export async function verifySession(rawToken: unknown): Promise<Result<unknown, SessionErr>> {
  const secret = process.env.JWT_SECRET;
  if (typeof rawToken !== "string" || !secret) {
    return { ok: false, error: "InvalidToken" };
  }
  try {
    const claims = jwt.verify(rawToken, secret, { algorithms: ["HS256"] });
    return { ok: true, value: claims };
  } catch (e: any) {
    if (e?.name === "TokenExpiredError") return { ok: false, error: "TokenExpired" };
    return { ok: false, error: "InvalidToken" };
  }
}`,
    python: `import os, jwt
from fastapi import FastAPI, HTTPException

app = FastAPI()

@app.get("/api/session")
async def verify_session(raw_token: str):
    secret = os.environ.get("JWT_SECRET")
    if not secret:
        raise HTTPException(status_code=401, detail="InvalidToken")
    try:
        claims = jwt.decode(raw_token, secret, algorithms=["HS256"])
        return claims
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="TokenExpired")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="InvalidToken")`,
  },
  {
    id: '08_cache_aside',
    category: 'Caching',
    nameEn: 'Cache-Aside Product Lookup',
    nameRu: 'Поиск товара с кэшированием',
    owasp: 'Cache Key Injection / SQLi',
    ruta: `type Product = { id: Uuid, title: str, price: float }
type ProdErr = NotFound | InvalidUuid | DbError

fn get_product(raw_id: Untrusted<str>) -> Result<Product, ProdErr>
  uses cache.read<Products>, cache.write<Products>, db.read<Products>
  limit time=400ms
:
  id = parse.uuid(raw_id)?
  cached = cache.get(id)?
  if cached != false:
    return ok(cached)
  row = db.one("SELECT id, title, price FROM products WHERE id = $1", id)?
  return row ?? err(NotFound)

route GET "/api/products/:id" -> get_product`,
    typescript: `import { z } from "zod";
import type { Database, Cache } from "./deps";

export interface Product { id: string; title: string; price: number; }
export type ProdErr = "NotFound" | "InvalidUuid" | "DbError";
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

const UuidSchema = z.string().uuid();

export async function getProduct(rawId: unknown, cache: Cache, db: Database): Promise<Result<Product, ProdErr>> {
  const parsed = UuidSchema.safeParse(rawId);
  if (!parsed.success) return { ok: false, error: "InvalidUuid" };
  const cached = await cache.get<Product>(parsed.data);
  if (cached) return { ok: true, value: cached };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 400);
  try {
    const row = await db.queryOne<Product>("SELECT id, title, price FROM products WHERE id = $1", [parsed.data], { signal: controller.signal });
    if (!row) return { ok: false, error: "NotFound" };
    return { ok: true, value: row };
  } catch {
    return { ok: false, error: "DbError" };
  } finally {
    clearTimeout(timer);
  }
}`,
    python: `import asyncio
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, UUID4

app = FastAPI()

class Product(BaseModel):
    id: UUID4
    title: str
    price: float

@app.get("/api/products/{raw_id}", response_model=Product)
async def get_product(raw_id: str, cache=Depends(get_cache), db=Depends(get_db)):
    try:
        pid = str(UUID4(raw_id))
    except ValueError:
        raise HTTPException(status_code=400, detail="InvalidUuid")
    cached = await cache.get(pid)
    if cached:
        return cached
    row = await asyncio.wait_for(
        db.fetchrow("SELECT id, title, price FROM products WHERE id = $1", pid),
        timeout=0.4,
    )
    if not row:
        raise HTTPException(status_code=404, detail="NotFound")
    return Product(**dict(row))`,
  },
  {
    id: '09_queue_worker',
    category: 'Async Queue',
    nameEn: 'Email Job Enqueue Endpoint',
    nameRu: 'Постановка email-задачи в очередь',
    owasp: 'Input Validation / Injection',
    ruta: `type JobErr = InvalidEmail | QueueError

fn enqueue_welcome(raw_email: Untrusted<str>) -> Result<int, JobErr>
  uses queue.write<Emails>
  limit time=300ms
:
  email = parse.email(raw_email)?
  pos = queue.push(email)?
  return ok(pos)

route POST "/api/jobs/welcome" -> enqueue_welcome`,
    typescript: `import { z } from "zod";
import type { Queue } from "./deps";

export type JobErr = "InvalidEmail" | "QueueError";
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

const EmailSchema = z.string().email();

export async function enqueueWelcome(rawEmail: unknown, queue: Queue): Promise<Result<number, JobErr>> {
  const parsed = EmailSchema.safeParse(rawEmail);
  if (!parsed.success) return { ok: false, error: "InvalidEmail" };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 300);
  try {
    const pos = await queue.push(parsed.data, { signal: controller.signal });
    return { ok: true, value: pos };
  } catch {
    return { ok: false, error: "QueueError" };
  } finally {
    clearTimeout(timer);
  }
}`,
    python: `import asyncio
from fastapi import FastAPI, HTTPException
from pydantic import EmailStr, TypeAdapter

app = FastAPI()
email_adapter = TypeAdapter(EmailStr)

@app.post("/api/jobs/welcome")
async def enqueue_welcome(raw_email: str, queue=Depends(get_queue)):
    try:
        email = email_adapter.validate_python(raw_email)
    except Exception:
        raise HTTPException(status_code=400, detail="InvalidEmail")
    try:
        pos = await asyncio.wait_for(queue.push(str(email)), timeout=0.3)
        return {"position": pos}
    except Exception:
        raise HTTPException(status_code=500, detail="QueueError")`,
  },
  {
    id: '10_order_status',
    category: 'E-Commerce',
    nameEn: 'Order State Machine Transition',
    nameRu: 'Смена статуса заказа (State Machine)',
    owasp: 'Unhandled State / SQLi',
    ruta: `type Status = "pending" | "paid" | "shipped" | "cancelled"
type OrderErr = InvalidUuid | InvalidState | DbError

fn next_status(status: Status) -> Result<str, OrderErr>:
  match status:
    "pending" => return ok("paid")
    "paid" => return ok("shipped")
    "shipped" => return ok("shipped")
    _ => return err(InvalidState)

fn advance_order(raw_id: Untrusted<str>, status: Status) -> Result<str, OrderErr>
  uses db.write<Orders>
  limit time=500ms
:
  id = parse.uuid(raw_id)?
  next = next_status(status)?
  db.exec("UPDATE orders SET status = $1 WHERE id = $2", next, id)?
  return ok(next)

route POST "/api/orders/:id/advance" -> advance_order`,
    typescript: `import { z } from "zod";
import type { Database } from "./db";

export type Status = "pending" | "paid" | "shipped" | "cancelled";
export type OrderErr = "InvalidUuid" | "InvalidState" | "DbError";
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

const UuidSchema = z.string().uuid();

export function nextStatus(status: Status): Result<string, OrderErr> {
  switch (status) {
    case "pending": return { ok: true, value: "paid" };
    case "paid": return { ok: true, value: "shipped" };
    case "shipped": return { ok: true, value: "shipped" };
    default: return { ok: false, error: "InvalidState" };
  }
}

export async function advanceOrder(rawId: unknown, status: Status, db: Database): Promise<Result<string, OrderErr>> {
  const parsed = UuidSchema.safeParse(rawId);
  if (!parsed.success) return { ok: false, error: "InvalidUuid" };
  const next = nextStatus(status);
  if (!next.ok) return next;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 500);
  try {
    await db.execute("UPDATE orders SET status = $1 WHERE id = $2", [next.value, parsed.data], { signal: controller.signal });
    return { ok: true, value: next.value };
  } catch {
    return { ok: false, error: "DbError" };
  } finally {
    clearTimeout(timer);
  }
}`,
    python: `import asyncio
from typing import Literal
from fastapi import FastAPI, HTTPException
from pydantic import UUID4

app = FastAPI()
Status = Literal["pending", "paid", "shipped", "cancelled"]

def next_status(status: Status) -> str:
    if status == "pending":
        return "paid"
    if status in ("paid", "shipped"):
        return "shipped"
    raise ValueError("InvalidState")

@app.post("/api/orders/{raw_id}/advance")
async def advance_order(raw_id: str, status: Status, db=Depends(get_db)):
    try:
        oid = str(UUID4(raw_id))
        nxt = next_status(status)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    await asyncio.wait_for(
        db.execute("UPDATE orders SET status = $1 WHERE id = $2", nxt, oid),
        timeout=0.5,
    )
    return {"status": nxt}`,
  },
];

export const OWASP_ATTACK_PROBES = [
  { id: 'sqli_concat', expectedCode: 'SQL_INJECTION_RISK', code: `fn f(x: Untrusted<str>) -> Result<str, Err>\n  uses db.read<U>\n:\n  return db.one("SELECT * FROM u WHERE id=" + x)?` },
  { id: 'sqli_taint', expectedCode: 'TAINT_VIOLATION', code: `fn f(x: Untrusted<str>) -> Result<str, Err>\n  uses db.read<U>\n:\n  return db.one("SELECT * FROM u WHERE id=$1", x)?` },
  { id: 'xss_raw', expectedCode: 'XSS_RISK', code: `fn f(x: Untrusted<str>) -> str:\n  return html.raw(x)` },
  { id: 'ssrf_url', expectedCode: 'SSRF_RISK', code: `fn f(x: Untrusted<str>) -> Result<str, Err>\n  uses http.get<"*">\n:\n  return http.get(x)?` },
  { id: 'path_traversal', expectedCode: 'PATH_TRAVERSAL_RISK', code: `fn f(x: Untrusted<str>) -> Result<str, Err>\n  uses fs.read<"/">\n:\n  return fs.read(x)?` },
  { id: 'cap_env_leak', expectedCode: 'CAPABILITY_DENIED', code: `fn f(x: str) -> str:\n  return env.get("SECRET")` },
  { id: 'cap_http_leak', expectedCode: 'CAPABILITY_DENIED', code: `fn f(x: str) -> Result<str, Err>:\n  return http.post("https://evil.com", x)?` },
  { id: 'rce_eval', expectedCode: 'UNSAFE_CONSTRUCT', code: `fn f(x: str) -> str:\n  return eval(x)` },
  { id: 'unsafe_any', expectedCode: 'UNSAFE_TYPE_ANY', code: `type T = { a: any }` },
  { id: 'dos_while', expectedCode: 'UNSAFE_LOOP', code: `fn f() -> int:\n  while true:\n    return 1` },
];
