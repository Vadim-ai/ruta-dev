import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compile } from '../src/compiler/index.mjs';

test('v0.5 compiles Ruta API to idiomatic Go with context.WithTimeout and Routes', () => {
  const src = `type Role = "admin" | "user"
type User = { id: Uuid, name: str, role: Role }
type ApiErr = NotFound | InvalidUuid | DbError

fn get_user(raw_id: Untrusted<str>) -> Result<User, ApiErr>
  uses db.read<Users>
  limit time=500ms
:
  id = parse.uuid(raw_id)?
  row = db.one("SELECT id, name, role FROM users WHERE id = $1", id)?
  return row ?? err(NotFound)

route GET "/api/users/:id" -> get_user
`;
  const res = compile(src, { target: 'go' });
  assert.equal(res.ok, true, JSON.stringify(res.diagnostics));
  assert.match(res.go, /package ruta/);
  assert.match(res.go, /type User struct/);
  assert.match(res.go, /func Get_user\(ctx context\.Context/);
  assert.match(res.go, /context\.WithTimeout\(ctx, 500 \* time\.Millisecond\)/);
  assert.match(res.go, /var Routes = \[\]Route/);
  assert.ok(res.metrics.goTokens > res.metrics.elangueTokens);
});

test('v0.5 GBNF grammar and diagnostics JSON schema exist and are well-formed', () => {
  const gbnf = readFileSync('grammars/ruta.gbnf', 'utf8');
  assert.match(gbnf, /root\s*::=/);
  assert.match(gbnf, /fn-decl\s*::=/);
  const schema = JSON.parse(readFileSync('grammars/ruta-diagnostics.schema.json', 'utf8'));
  assert.equal(schema.type, 'object');
  assert.ok(schema.required.includes('diagnostics'));
});
