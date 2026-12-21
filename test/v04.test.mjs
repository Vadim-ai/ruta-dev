import test from 'node:test';
import assert from 'node:assert/strict';
import { createPostgresCap, createFetchHandler } from '../src/adapters/index.mjs';
import { loadRutaModule } from '../src/runtime/dev-server.mjs';

test('v0.4 createPostgresCap & createFetchHandler work end-to-end with compiled Ruta routes', async () => {
  const src = `type User = { id: Uuid, name: str, role: "admin" | "user" }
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
  const loaded = await loadRutaModule(src);
  assert.equal(loaded.ok, true);

  // Mock pg Pool
  const mockPool = {
    async query(_sql, params) {
      if (params[0] === '550e8400-e29b-41d4-a716-446655440000') {
        return { rows: [{ id: params[0], name: 'Grace Hopper', role: 'admin' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
  };

  const db = createPostgresCap(mockPool);
  const fetchHandler = createFetchHandler(loaded.module.routes, { db });

  const okResp = await fetchHandler(new Request('https://ruta-dev.space/api/users/550e8400-e29b-41d4-a716-446655440000'));
  assert.equal(okResp.status, 200);
  const okBody = await okResp.json();
  assert.equal(okBody.ok, true);
  assert.equal(okBody.value.name, 'Grace Hopper');

  const badResp = await fetchHandler(new Request('https://ruta-dev.space/api/users/not-a-uuid'));
  assert.equal(badResp.status, 400);
  const badBody = await badResp.json();
  assert.equal(badBody.error, 'InvalidUuid');
});
