// Ruta v0.3 Live Runtime, Test Runner & Hot-Reload Dev Server
import http from 'node:http';
import { readFileSync, watch } from 'node:fs';
import { resolve } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { compile } from '../compiler/index.mjs';
import { parse, sanitize, crypto, jwt, createCache, createQueue, ok, err } from '../stdlib/index.mjs';

/**
 * Compiles a .ruta source string and loads its executable module in-memory
 * with Ruta's safe stdlib injected.
 */
export async function loadRutaModule(source) {
  const compiled = compile(source);
  if (!compiled.ok) {
    return { ok: false, diagnostics: compiled.diagnostics, module: null };
  }

  const jsCode = stripTypeScriptTypes(compiled.typescript, { mode: 'strip' });
  const wrapped = `
const { parse, sanitize, crypto, jwt } = globalThis.__RUTA_STDLIB__;
${jsCode}
`;
  globalThis.__RUTA_STDLIB__ = { parse, sanitize, crypto, jwt };
  const dataUrl = `data:text/javascript;base64,${Buffer.from(wrapped, 'utf8').toString('base64')}`;
  const mod = await import(dataUrl);
  return { ok: true, diagnostics: [], module: mod, compiled };
}

/**
 * Creates default in-memory safe capability providers for `ruta dev`.
 */
export function createDevCapabilities() {
  const cache = createCache();
  const queue = createQueue();
  const mockDb = new Map([
    ['550e8400-e29b-41d4-a716-446655440000', { id: '550e8400-e29b-41d4-a716-446655440000', name: 'Ada Lovelace', role: 'admin' }],
  ]);

  return {
    db: {
      async one(_sql, id) {
        return ok(mockDb.get(String(id)) || null);
      },
      async many() {
        return ok(Array.from(mockDb.values()));
      },
      async query(_sql, id) {
        return ok(id ? mockDb.get(String(id)) || null : Array.from(mockDb.values()));
      },
      async exec() {
        return ok({ affected: 1 });
      },
    },
    env: {
      get(key) {
        return process.env[key] || `dev_${key}`;
      },
    },
    http: {
      async get(url) {
        return ok({ status: 200, url, mock: true });
      },
      async post(url, body) {
        return ok({ status: 200, url, body, mock: true });
      },
    },
    cache,
    queue,
  };
}

/**
 * Matches a route pattern like "/api/users/:id" against a URL path.
 */
export function matchRoute(pattern, pathname) {
  const pParts = pattern.split('/').filter(Boolean);
  const uParts = pathname.split('/').filter(Boolean);
  if (pParts.length !== uParts.length) return null;
  const params = [];
  for (let i = 0; i < pParts.length; i++) {
    if (pParts[i].startsWith(':')) {
      params.push(decodeURIComponent(uParts[i]));
    } else if (pParts[i] !== uParts[i]) {
      return null;
    }
  }
  return params;
}

/**
 * Runs all inline `test "..."` blocks in a .ruta source file.
 */
export async function runRutaTests(source) {
  const loaded = await loadRutaModule(source);
  if (!loaded.ok) {
    return { ok: false, diagnostics: loaded.diagnostics, passed: 0, failed: 0, results: [] };
  }

  const testFns = Object.entries(loaded.module).filter(([k, v]) => k.startsWith('__test_') && typeof v === 'function');
  const results = [];
  let passed = 0;
  let failed = 0;

  for (const [name, fn] of testFns) {
    const label = name.replace(/^__test_/, '').replace(/_/g, ' ');
    try {
      await fn();
      passed++;
      results.push({ name: label, ok: true });
    } catch (e) {
      failed++;
      results.push({ name: label, ok: false, error: e.message || String(e) });
    }
  }

  return { ok: failed === 0, diagnostics: [], passed, failed, results };
}

/**
 * Creates an in-process route dispatcher for a .ruta source (used by both `ruta dev` and tests).
 */
export async function createRouteDispatcher(source, customCaps = null) {
  const loaded = await loadRutaModule(source);
  if (!loaded.ok) {
    return { ok: false, diagnostics: loaded.diagnostics, dispatch: null };
  }
  const caps = customCaps || createDevCapabilities();
  const routes = Array.isArray(loaded.module.routes) ? loaded.module.routes : [];

  async function dispatch(method, pathname) {
    const upper = String(method || 'GET').toUpperCase();
    for (const r of routes) {
      if (r.method !== upper) continue;
      const params = matchRoute(r.path, pathname);
      if (params !== null) {
        try {
          const body = await r.handler(...params, caps);
          const status = body && body.ok === false ? 400 : 200;
          return { status, body };
        } catch (e) {
          return { status: 500, body: err(e.message || 'InternalError') };
        }
      }
    }
    return { status: 404, body: { ok: false, error: 'RouteNotFound', routes: routes.map((r) => `${r.method} ${r.path}`) } };
  }

  return { ok: true, diagnostics: [], routes, dispatch };
}

/**
 * Starts a live hot-reload HTTP dev server for a .ruta file.
 */
export async function startDevServer(filePath, { port = 3000, watchFile = true } = {}) {
  const absPath = resolve(filePath);
  const caps = createDevCapabilities();
  let activeRoutes = [];
  let lastError = null;

  async function reload() {
    const src = readFileSync(absPath, 'utf8');
    const loaded = await loadRutaModule(src);
    if (!loaded.ok) {
      lastError = loaded.diagnostics;
      console.error(`✖ Reload blocked by Ruta security/syntax check (${loaded.diagnostics.length} errors):`);
      for (const d of loaded.diagnostics) {
        console.error(`  [${d.code}] line ${d.line}:${d.col} — ${d.message}`);
      }
      return false;
    }
    lastError = null;
    activeRoutes = Array.isArray(loaded.module.routes) ? loaded.module.routes : [];
    console.log(`✔ Ruta loaded (${activeRoutes.length} route${activeRoutes.length === 1 ? '' : 's'}) from ${filePath}`);
    for (const r of activeRoutes) {
      console.log(`  → ${r.method} http://127.0.0.1:${port}${r.path}`);
    }
    return true;
  }

  await reload();

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://127.0.0.1:${port}`);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');

    if (lastError) {
      res.writeHead(500);
      res.end(JSON.stringify({ ok: false, error: 'COMPILE_ERROR', diagnostics: lastError }, null, 2));
      return;
    }

    for (const r of activeRoutes) {
      if (r.method !== (req.method || 'GET').toUpperCase()) continue;
      const params = matchRoute(r.path, url.pathname);
      if (params !== null) {
        try {
          const result = await r.handler(...params, caps);
          const status = result && result.ok === false ? 400 : 200;
          res.writeHead(status);
          res.end(JSON.stringify(result, null, 2));
        } catch (e) {
          res.writeHead(500);
          res.end(JSON.stringify(err(e.message || 'InternalError')));
        }
        return;
      }
    }

    res.writeHead(404);
    res.end(JSON.stringify({ ok: false, error: 'RouteNotFound', routes: activeRoutes.map((r) => `${r.method} ${r.path}`) }));
  });

  await new Promise((resolveListen) => server.listen(port, '127.0.0.1', resolveListen));
  console.log(`⚡ Ruta dev server listening on http://127.0.0.1:${port} (hot-reload ${watchFile ? 'ON' : 'OFF'})`);

  let watcher = null;
  if (watchFile) {
    let debounce = null;
    watcher = watch(absPath, () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => {
        console.log('\n↻ File changed, recompiling...');
        reload();
      }, 120);
    });
  }

  return {
    server,
    port,
    close() {
      if (watcher) watcher.close();
      return new Promise((r) => server.close(r));
    },
  };
}
