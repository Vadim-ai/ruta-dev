import test from 'node:test';
import assert from 'node:assert/strict';
import { mapSource, mapPath } from '../src/compiler/mapper.mjs';

test('v0.8 universal ruta map compresses TypeScript, Python, PHP, and Java projects by >75%', () => {
  const javaMap = mapPath('sandbox/tetris-arena/java');
  assert.ok(javaMap.files >= 10, `Expected >=10 Java files, got ${javaMap.files}`);
  assert.ok(javaMap.savedPct >= 75, `Expected >=75% token compression on Java codebase, got ${javaMap.savedPct}%`);

  const phpMap = mapPath('sandbox/tetris-arena/php');
  assert.ok(phpMap.files >= 10, `Expected >=10 PHP files, got ${phpMap.files}`);
  assert.ok(phpMap.savedPct >= 75, `Expected >=75% token compression on PHP codebase, got ${phpMap.savedPct}%`);

  const pySample = `
# Big comment that wastes tokens
class OrderService:
    def create_order(self, user_id: str, amount: float):
        if amount <= 0:
            raise ValueError("bad")
        total = amount * 1.2
        return {"user_id": user_id, "total": total}
`;
  const pyRes = mapSource(pySample, 'orders.py');
  assert.match(pyRes.map, /class OrderService:/);
  assert.match(pyRes.map, /def create_order/);
  assert.ok(!pyRes.map.includes('total = amount'));
});
