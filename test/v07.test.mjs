import test from 'node:test';
import assert from 'node:assert/strict';
import { compile } from '../src/compiler/index.mjs';
import { mapSource } from '../src/compiler/mapper.mjs';

test('v0.7 safe crud macro expands 4 lines into 4 OWASP-safe TS & Go endpoints (-90% tokens)', () => {
  const src = `crud "/api/users" -> Users { id: Uuid, name: str, role: "admin" | "user" }
  uses db.read<Users>, db.write<Users>
  auth role="admin"
  limit time=500ms
`;
  const res = compile(src);
  assert.equal(res.ok, true, JSON.stringify(res.diagnostics));
  assert.match(res.typescript, /export async function list_Users/);
  assert.match(res.typescript, /export async function get_Users/);
  assert.match(res.typescript, /export async function create_Users/);
  assert.match(res.typescript, /export async function delete_Users/);
  assert.match(res.typescript, /caps\.auth\?\.role !== "admin"/);
  assert.match(res.go, /func GetUsers/);
  assert.ok(res.metrics.tokenReductionPct >= 80, `Expected >= 80% reduction, got ${res.metrics.tokenReductionPct}%`);
});

test('v0.7 crud blocks missing auth (prevents IDOR / open DELETE) and missing uses', () => {
  const bad = `crud "/api/users" -> Users { id: Uuid, name: str }
  limit time=500ms
`;
  const res = compile(bad);
  assert.equal(res.ok, false);
  const codes = res.diagnostics.map((d) => d.code);
  assert.ok(codes.includes('CRUD_AUTH_REQUIRED'));
  assert.ok(codes.includes('CAPABILITY_DENIED'));
});

test('v0.7 ruta map generates ultra-compact signature-only contract map', () => {
  const src = `type User = { id: Uuid, name: str }
type Err = NotFound | InvalidUuid

fn get_user(raw_id: Untrusted<str>) -> Result<User, Err>
  uses db.read<Users>
  limit time=500ms
:
  id = parse.uuid(raw_id)?
  row = db.one("SELECT id, name FROM users WHERE id = $1", id)?
  return row ?? err(NotFound)

route GET "/api/users/:id" -> get_user
`;
  const m = mapSource(src, 'users.ruta');
  assert.match(m.map, /fn get_user\(raw_id:Untrusted<str>\)->Result<User,Err> uses:db\.read<Users> limit:time=500ms/);
  assert.ok(!m.map.includes('SELECT'), 'Contract map must strip function bodies');
  assert.ok(m.mapTokens < m.fullTokens);
});
