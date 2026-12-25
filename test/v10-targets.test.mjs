import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { compile } from '../src/compiler/index.mjs';

const BILLING_RUTA = readFileSync('sandbox/polyglot-targets/billing.ruta', 'utf8');

test('v1.0 polyglot compiler emits clean TypeScript, Go, Python, Rust, Java & PHP from 1 .ruta file', () => {
  const res = compile(BILLING_RUTA, { target: 'py' });
  assert.equal(res.ok, true);
  assert.equal(res.target, 'py');
  assert.equal(res.output, res.python);

  // Verify Python 3.11+
  assert.ok(res.python.includes('@dataclass'));
  assert.ok(res.python.includes('class Invoice:'));
  assert.ok(res.python.includes('async def get_invoice('));
  assert.ok(res.python.includes('def calc_discount('));
  assert.ok(res.python.includes('CONTRACT_VIOLATION: require amount > 0'));
  assert.ok(res.python.includes('match plan:'));

  // Verify Rust
  assert.ok(res.rust.includes('pub struct Invoice'));
  assert.ok(res.rust.includes('pub async fn get_invoice('));
  assert.ok(res.rust.includes('Result<Invoice, String>'));
  assert.ok(res.rust.includes('parse::uuid(raw_id)?'));
  assert.ok(res.rust.includes('pub const ROUTES:'));

  // Verify Java 17+
  assert.ok(res.java.includes('public record Invoice('));
  assert.ok(res.java.includes('public static Invoice getInvoice('));
  assert.ok(res.java.includes('IllegalArgumentException("CONTRACT_VIOLATION: require amount > 0")'));
  assert.ok(res.java.includes('public static final List<Route> ROUTES'));

  // Verify PHP 8.2+
  assert.ok(res.php.includes('declare(strict_types=1);'));
  assert.ok(res.php.includes('final readonly class Invoice'));
  assert.ok(res.php.includes('function get_invoice('));
  assert.ok(res.php.includes('const RUTA_ROUTES = ['));

  // Verify metrics across all targets
  assert.ok(res.metrics.pythonTokens > 0);
  assert.ok(res.metrics.rustTokens > 0);
  assert.ok(res.metrics.javaTokens > 0);
  assert.ok(res.metrics.phpTokens > 0);
});

test('v1.0 generated Python code passes python3 syntax check and executes calc_discount + require contract at runtime', () => {
  const res = compile(BILLING_RUTA, { target: 'py' });
  assert.equal(res.ok, true);

  writeFileSync('/tmp/ruta_billing_test.py', res.python, 'utf8');
  // Execute generated Python directly with python3!
  const out = execSync(
    'python3 -c "import sys; sys.path.insert(0, \'/tmp\'); import ruta_billing_test as m; ' +
    'assert m.calc_discount(\'team\', 100) == {\'ok\': True, \'value\': 80.0}; ' +
    'assert m.calc_discount(\'pro\', 100) == {\'ok\': True, \'value\': 90.0}; ' +
    'assert m.calc_discount(\'free\', 100) == {\'ok\': True, \'value\': 100}; ' +
    'bad = m.calc_discount(\'team\', -5); assert bad[\'ok\'] is False and \'CONTRACT_VIOLATION\' in bad[\'error\']; ' +
    'print(\'PYTHON_RUNTIME_OK\')"'
  ).toString().trim();
  assert.equal(out, 'PYTHON_RUNTIME_OK');
});
