import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { compile } from '../src/compiler/index.mjs';
import { compileFile } from '../src/compiler/bundler.mjs';
import { loadRutaModule } from '../src/runtime/dev-server.mjs';

test('v0.6 multi-file import resolves modules, enforces OWASP across files, and detects cycles', () => {
  const dir = join(tmpdir(), `ruta-v06-${Date.now()}`);
  mkdirSync(dir, { recursive: true });

  try {
    writeFileSync(
      join(dir, 'types.ruta'),
      `type User = { id: Uuid, name: str }
type ApiErr = NotFound | InvalidUuid | DbError
`,
      'utf8'
    );

    writeFileSync(
      join(dir, 'main.ruta'),
      `import "./types.ruta"

fn get_user(raw_id: Untrusted<str>) -> Result<User, ApiErr>
  uses db.read<Users>
  limit time=500ms
:
  id = parse.uuid(raw_id)?
  row = db.one("SELECT id, name FROM users WHERE id = $1", id)?
  return row ?? err(NotFound)

route GET "/api/users/:id" -> get_user
`,
      'utf8'
    );

    const res = compileFile(join(dir, 'main.ruta'));
    assert.equal(res.ok, true, JSON.stringify(res.diagnostics));
    assert.equal(res.files.length, 2);
    assert.match(res.typescript, /export type User =/);
    assert.match(res.typescript, /export async function get_user/);
    assert.match(res.go, /type User struct/);

    // Circular import detection
    writeFileSync(join(dir, 'a.ruta'), 'import "./b.ruta"\n', 'utf8');
    writeFileSync(join(dir, 'b.ruta'), 'import "./a.ruta"\n', 'utf8');
    const cyc = compileFile(join(dir, 'a.ruta'));
    assert.equal(cyc.ok, false);
    assert.equal(cyc.diagnostics[0].code, 'CIRCULAR_IMPORT');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('v0.6 require contracts compile to TS + Go guards and enforce business rules at runtime', async () => {
  const src = `type PayErr = InvalidAmount | InvalidUuid

fn charge(amount: float) -> Result<float, PayErr>
  require amount > 0
  require amount <= 10000
:
  return ok(amount)
`;
  const res = compile(src);
  assert.equal(res.ok, true, JSON.stringify(res.diagnostics));
  assert.equal(res.securityReport.contractsChecked, 2);
  assert.match(res.typescript, /CONTRACT_VIOLATION: require amount > 0/);
  assert.match(res.go, /CONTRACT_VIOLATION: require amount > 0/);

  const loaded = await loadRutaModule(src);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.module.charge(50).ok, true);
  assert.equal(loaded.module.charge(-5).ok, false);
  assert.match(loaded.module.charge(-5).error, /CONTRACT_VIOLATION/);
  assert.equal(loaded.module.charge(99999).ok, false);
});

test('v0.6 LSP server publishes real-time OWASP SQLi diagnostics over JSON-RPC stdio', async () => {
  const lsp = spawn(process.execPath, ['bin/lsp-server.mjs'], { stdio: ['pipe', 'pipe', 'pipe'] });

  function frame(obj) {
    const body = JSON.stringify(obj);
    return `Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n${body}`;
  }

  const received = [];
  let buf = '';
  const done = new Promise((resolveDone, rejectDone) => {
    const timer = setTimeout(() => rejectDone(new Error('LSP timeout')), 4000);
    lsp.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      while (true) {
        const idx = buf.indexOf('\r\n\r\n');
        if (idx === -1) break;
        const m = buf.slice(0, idx).match(/Content-Length:\s*(\d+)/i);
        if (!m) break;
        const len = Number(m[1]);
        if (buf.length < idx + 4 + len) break;
        const msg = JSON.parse(buf.slice(idx + 4, idx + 4 + len));
        buf = buf.slice(idx + 4 + len);
        received.push(msg);
        if (msg.method === 'textDocument/publishDiagnostics') {
          clearTimeout(timer);
          resolveDone(msg);
        }
      }
    });
  });

  lsp.stdin.write(frame({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }));
  lsp.stdin.write(
    frame({
      jsonrpc: '2.0',
      method: 'textDocument/didOpen',
      params: {
        textDocument: {
          uri: 'file:///test.ruta',
          languageId: 'ruta',
          version: 1,
          text: `fn bad(x: Untrusted<str>) -> Result<str, Err>\n  uses db.read<Users>\n:\n  return db.one("SELECT * FROM users WHERE id = " + x)?\n`,
        },
      },
    })
  );

  const diagMsg = await done;
  lsp.kill();

  assert.equal(diagMsg.params.uri, 'file:///test.ruta');
  const codes = diagMsg.params.diagnostics.map((d) => d.code);
  assert.ok(codes.includes('SQL_INJECTION_RISK'), `Expected SQL_INJECTION_RISK in LSP diagnostics, got ${codes}`);
  assert.ok(codes.includes('TAINT_VIOLATION'), `Expected TAINT_VIOLATION in LSP diagnostics, got ${codes}`);
});
