// Real Sandbox Benchmark: compares Ruta (.ruta) vs equivalent production TypeScript (with Zod validation, timeouts, Result types, and capability checks)
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, estimateTokens, calculateEconomics } from '../src/compiler/index.mjs';

const DIR = dirname(fileURLToPath(import.meta.url));

const TASKS = [
  {
    id: 'user_api',
    nameEn: 'User Auth & DB API',
    nameRu: 'API пользователей + БД',
    elangue: `type Role = "admin" | "user"
type User = { id: Uuid, name: str, role: Role }
type ApiErr = NotFound | InvalidUuid | Forbidden | DbError

fn get_user(raw_id: Untrusted<str>) -> Result<User, ApiErr>
  uses db.read<Users>
  limit time=500ms, mem=16mb
:
  id = parse.uuid(raw_id)?
  row = db.one("SELECT id, name, role FROM users WHERE id = $1", id)?
  return row ?? err(NotFound)

route GET "/api/users/:id" -> get_user`,
    baselineTs: `import { z } from "zod";
import type { Database } from "./db";

export type Role = "admin" | "user";
export interface User { id: string; name: string; role: Role; }
export type ApiErr = "NotFound" | "InvalidUuid" | "Forbidden" | "DbError";
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

const UuidSchema = z.string().uuid();

export async function getUser(
  rawId: unknown,
  db: Database
): Promise<Result<User, ApiErr>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 500);
  try {
    const parsed = UuidSchema.safeParse(rawId);
    if (!parsed.success) {
      return { ok: false, error: "InvalidUuid" };
    }
    const row = await db.queryOne<User>(
      "SELECT id, name, role FROM users WHERE id = $1",
      [parsed.data],
      { signal: controller.signal }
    );
    if (!row) {
      return { ok: false, error: "NotFound" };
    }
    return { ok: true, value: row };
  } catch (err) {
    return { ok: false, error: "DbError" };
  } finally {
    clearTimeout(timer);
  }
}

export const routes = [{ method: "GET", path: "/api/users/:id", handler: getUser }];`,
  },
  {
    id: 'stripe_webhook',
    nameEn: 'Stripe Payment Webhook',
    nameRu: 'Платёжный Webhook Stripe',
    elangue: `type Receipt = { order_id: Uuid, status: "paid" | "failed" }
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
    baselineTs: `import crypto from "node:crypto";
import { z } from "zod";
import type { Database } from "./db";

export interface Receipt { order_id: string; status: "paid" | "failed"; }
export type HookErr = "BadSignature" | "InvalidUuid" | "DbError";
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

const UuidSchema = z.string().uuid();

export async function handleWebhook(
  rawBody: string,
  rawSig: string,
  db: Database
): Promise<Result<Receipt, HookErr>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1000);
  try {
    const secret = process.env.WEBHOOK_SECRET;
    if (!secret) return { ok: false, error: "BadSignature" };
    const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
    if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(rawSig))) {
      return { ok: false, error: "BadSignature" };
    }
    const parsed = UuidSchema.safeParse(rawBody);
    if (!parsed.success) return { ok: false, error: "InvalidUuid" };
    await db.execute(
      "UPDATE orders SET status = $1 WHERE id = $2",
      ["paid", parsed.data],
      { signal: controller.signal }
    );
    return { ok: true, value: { order_id: parsed.data, status: "paid" } };
  } catch {
    return { ok: false, error: "DbError" };
  } finally {
    clearTimeout(timer);
  }
}

export const routes = [{ method: "POST", path: "/api/webhooks/stripe", handler: handleWebhook }];`,
  },
  {
    id: 'rbac_notify',
    nameEn: 'RBAC + Batch Notification',
    nameRu: 'RBAC + рассылка уведомлений',
    elangue: `type Role = "admin" | "editor" | "user"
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
    baselineTs: `export type Role = "admin" | "editor" | "user";
export type Err = "Forbidden" | "NetErr";
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export function checkRole(role: Role): Result<string, Err> {
  switch (role) {
    case "admin":
      return { ok: true, value: "full" };
    case "editor":
      return { ok: true, value: "write" };
    case "user":
      return { ok: true, value: "read" };
    default:
      return { ok: false, error: "Forbidden" };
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
  },
];

const results = TASKS.map((task) => {
  const compiled = compile(task.elangue);
  if (!compiled.ok) {
    throw new Error(`Benchmark task ${task.id} failed to compile: ${JSON.stringify(compiled.diagnostics)}`);
  }
  const elTokens = estimateTokens(task.elangue);
  const tsTokens = estimateTokens(task.baselineTs);
  const elLines = task.elangue.trim().split('\n').length;
  const tsLines = task.baselineTs.trim().split('\n').length;
  const econ = calculateEconomics({
    elangueCode: task.elangue,
    compiledTsCode: task.baselineTs,
    tasksPerMonth: 1000,
    useModelDownscaling: true,
  });

  return {
    id: task.id,
    nameEn: task.nameEn,
    nameRu: task.nameRu,
    elTokens,
    tsTokens,
    tokenReductionPct: Math.round((1 - elTokens / tsTokens) * 100),
    elLines,
    tsLines,
    lineReductionPct: Math.round((1 - elLines / tsLines) * 100),
    savingsFactor: econ.monthly.savingsFactor,
    monthlyTradUsd: Number(econ.monthly.traditionalUsd.toFixed(2)),
    monthlyElUsd: Number(econ.monthly.elangueUsd.toFixed(2)),
  };
});

const summary = {
  generatedAt: new Date().toISOString(),
  avgTokenReductionPct: Math.round(results.reduce((s, r) => s + r.tokenReductionPct, 0) / results.length),
  avgLineReductionPct: Math.round(results.reduce((s, r) => s + r.lineReductionPct, 0) / results.length),
  avgSavingsFactor: Number((results.reduce((s, r) => s + r.savingsFactor, 0) / results.length).toFixed(1)),
  tasks: results,
};

writeFileSync(join(DIR, 'benchmark-results.json'), JSON.stringify(summary, null, 2), 'utf8');
console.log(JSON.stringify(summary, null, 2));
