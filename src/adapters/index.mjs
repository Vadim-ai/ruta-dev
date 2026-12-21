// Ruta v0.4 Production Adapters — drop-in integration for Postgres/Supabase, Express, and Next.js/Hono/Edge
import { ok, err } from '../stdlib/index.mjs';
import { matchRoute } from '../runtime/dev-server.mjs';

/**
 * Wraps any standard PostgreSQL client/pool (`pg`, Supabase, Neon) into a safe Ruta `db` capability.
 */
export function createPostgresCap(pool) {
  return {
    async one(sql, ...args) {
      const opts = args.length && typeof args[args.length - 1] === 'object' && args[args.length - 1]?.signal ? args.pop() : null;
      if (opts?.signal?.aborted) return err('Timeout');
      try {
        const res = await pool.query(sql, args);
        return ok(res.rows?.[0] ?? null);
      } catch {
        return err('DbError');
      }
    },
    async many(sql, ...args) {
      const opts = args.length && typeof args[args.length - 1] === 'object' && args[args.length - 1]?.signal ? args.pop() : null;
      if (opts?.signal?.aborted) return err('Timeout');
      try {
        const res = await pool.query(sql, args);
        return ok(res.rows ?? []);
      } catch {
        return err('DbError');
      }
    },
    async exec(sql, ...args) {
      const opts = args.length && typeof args[args.length - 1] === 'object' && args[args.length - 1]?.signal ? args.pop() : null;
      if (opts?.signal?.aborted) return err('Timeout');
      try {
        const res = await pool.query(sql, args);
        return ok({ affected: res.rowCount ?? 0 });
      } catch {
        return err('DbError');
      }
    },
  };
}

/**
 * Drop-in Web Fetch API handler for Next.js App Router, Hono, Bun, Deno, and Cloudflare Workers.
 */
export function createFetchHandler(routes, caps) {
  return async function handleFetch(request) {
    const url = new URL(request.url);
    const method = (request.method || 'GET').toUpperCase();

    for (const r of routes) {
      if (r.method !== method) continue;
      const params = matchRoute(r.path, url.pathname);
      if (params !== null) {
        const result = await r.handler(...params, caps);
        const status = result && result.ok === false ? 400 : 200;
        return new Response(JSON.stringify(result), {
          status,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        });
      }
    }

    return new Response(JSON.stringify({ ok: false, error: 'RouteNotFound' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  };
}

/**
 * Drop-in Express / Node HTTP middleware for compiled Ruta routes.
 */
export function createExpressMiddleware(routes, caps) {
  return async function rutaMiddleware(req, res, next) {
    const pathname = (req.path || req.url || '/').split('?')[0];
    const method = (req.method || 'GET').toUpperCase();

    for (const r of routes) {
      if (r.method !== method) continue;
      const params = matchRoute(r.path, pathname);
      if (params !== null) {
        const result = await r.handler(...params, caps);
        const status = result && result.ok === false ? 400 : 200;
        res.status(status).json(result);
        return;
      }
    }
    if (typeof next === 'function') next();
  };
}
