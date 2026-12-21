import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parse, sanitize, crypto, jwt, createCache, createQueue } from '../src/stdlib/index.mjs';
import { runRutaTests, createRouteDispatcher } from '../src/runtime/dev-server.mjs';

test('stdlib parse & sanitize enforce OWASP rules (UUID, XSS, SSRF, Path Traversal)', () => {
  assert.equal(parse.uuid('550e8400-e29b-41d4-a716-446655440000').ok, true);
  assert.equal(parse.uuid('not-a-uuid').ok, false);
  assert.equal(parse.email('Vadim@Ruta-Dev.Space').value, 'vadim@ruta-dev.space');
  assert.equal(sanitize.html('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
  assert.equal(sanitize.path('../../etc/passwd').value, 'etc/passwd');
  assert.equal(sanitize.url('http://169.254.169.254/latest/meta-data').error, 'SsrfBlocked');
  assert.equal(sanitize.url('https://api.stripe.com/v1/charges').ok, true);
});

test('stdlib jwt, crypto, cache, and queue work with zero dependencies', () => {
  const signed = jwt.sign({ sub: 'u1', role: 'admin' }, 'super-secret', 60);
  assert.equal(signed.ok, true);
  const verified = jwt.verify(signed.value, 'super-secret');
  assert.equal(verified.ok, true);
  assert.equal(verified.value.role, 'admin');
  assert.equal(jwt.verify(signed.value, 'wrong-secret').ok, false);

  const cache = createCache();
  cache.set('k1', { n: 42 }, 5000);
  assert.deepEqual(cache.get('k1').value, { n: 42 });

  const q = createQueue();
  q.push({ job: 'email' });
  assert.equal(q.size(), 1);
  assert.deepEqual(q.pop().value, { job: 'email' });
});

test('ruta test runner executes inline test blocks in .ruta files', async () => {
  const src = `
type Role = "admin" | "user"
fn check_access(role: Role) -> Result<str, Forbidden>:
  match role:
    "admin" => return ok("full")
    "user" => return ok("read")
    _ => return err(Forbidden)

test "admin gets full access":
  res = check_access("admin")
  assert res.ok == true
`;
  const report = await runRutaTests(src);
  assert.equal(report.ok, true);
  assert.equal(report.passed, 1);
  assert.equal(report.failed, 0);
});

test('ruta dev route dispatcher serves valid UUIDs and blocks invalid untrusted input', async () => {
  const src = `type User = { id: Uuid, name: str, role: "admin" | "user" }
type ApiErr = NotFound | InvalidUuid

fn get_user(raw_id: Untrusted<str>) -> Result<User, ApiErr>
  uses db.read<Users>
  limit time=500ms
:
  id = parse.uuid(raw_id)?
  row = db.one("SELECT id, name, role FROM users WHERE id = $1", id)?
  return row ?? err(NotFound)

route GET "/api/users/:id" -> get_user
`;

  const app = await createRouteDispatcher(src);
  assert.equal(app.ok, true);

  const goodRes = await app.dispatch('GET', '/api/users/550e8400-e29b-41d4-a716-446655440000');
  assert.equal(goodRes.status, 200);
  assert.equal(goodRes.body.ok, true);
  assert.equal(goodRes.body.value.name, 'Ada Lovelace');

  const badRes = await app.dispatch('GET', '/api/users/DROP-TABLE-USERS');
  assert.equal(badRes.status, 400);
  assert.equal(badRes.body.ok, false);
  assert.equal(badRes.body.error, 'InvalidUuid');

  const notFoundRes = await app.dispatch('GET', '/api/unknown');
  assert.equal(notFoundRes.status, 404);
});
