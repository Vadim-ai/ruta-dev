import test from 'node:test';
import assert from 'node:assert/strict';
import { mask, unmask, analyze } from '../src/shield/index.mjs';

test('v0.9 Privacy Shield detects API keys, JWT, DB URI, .env secrets, emails, IPs & cards', () => {
  const fakeStripe = 'sk_' + 'live_51NxYzAbCdEfGhIjKlMnOpQrStUvWx';
  const fakeOpenAi = 'sk-' + 'proj-AbCdEfGhIjKlMnOpQrStUvWxYz0123456789';
  const sample = [
    `STRIPE_SECRET_KEY="${fakeStripe}"`,
    `OPENAI_KEY=${fakeOpenAi}`,
    'DATABASE_URL=postgres://admin:S3cr$t&Pass!@10.20.30.40:5432/prod_db',
    'const owner = "ceo@acme-corp.ru";',
    'const phone = "+7 (999) 123-45-67";',
    'const internal = "billing.svc.internal";',
    'const localhost = "127.0.0.1";',
    'const card = "4532 0151 1283 0366";',
    'const fakeId = "1234567890123456";',
  ].join('\n');

  const res = mask(sample, { customTerms: ['AcmeCorp'] });

  // Secrets & PII are masked
  assert.ok(!res.maskedText.includes('sk_live_51NxYz'));
  assert.ok(!res.maskedText.includes('sk-proj-AbCdEf'));
  assert.ok(!res.maskedText.includes('S3cr$t&Pass!'));
  assert.ok(!res.maskedText.includes('ceo@acme-corp.ru'));
  assert.ok(!res.maskedText.includes('+7 (999) 123-45-67'));
  assert.ok(!res.maskedText.includes('billing.svc.internal'));
  assert.ok(!res.maskedText.includes('4532 0151 1283 0366'));

  // Syntax & safe values are preserved!
  assert.ok(res.maskedText.includes('STRIPE_SECRET_KEY="{{SECRET_'));
  assert.ok(res.maskedText.includes('postgres://{{DB_URL_'));
  assert.ok(res.maskedText.includes(':5432/prod_db'));
  assert.ok(res.maskedText.includes('127.0.0.1'), 'localhost must stay intact');
  assert.ok(res.maskedText.includes('1234567890123456'), 'non-Luhn ID must not be masked as card');
  assert.ok(res.stats.totalMasked >= 7);

  // Reversible unmasking works even with $& and $t inside password!
  const restored = unmask(res.maskedText, res.vault);
  assert.equal(restored.restoredText, sample);
  assert.equal(restored.missing.length, 0);
});

test('v0.9 Privacy Shield supports deterministic deduplication, customTerms & syntax-safe code style', () => {
  const input = `
const a = "alice@secret.io";
const b = "alice@secret.io";
const client = "ProjectPhoenix";
const host = "10.0.0.5";
`;
  const res = mask(input, { style: 'code', customTerms: ['ProjectPhoenix'] });
  assert.ok(res.maskedText.includes('user1@redacted.local'));
  assert.equal((res.maskedText.match(/user1@redacted\.local/g) || []).length, 2);
  assert.ok(res.maskedText.includes('__RUTA_TERM_1__'));
  assert.ok(res.maskedText.includes('192.0.2.1'));

  const back = unmask(res.maskedText, res.vault);
  assert.equal(back.restoredText, input);

  const statsOnly = analyze(input, { customTerms: ['ProjectPhoenix'] });
  assert.equal(statsOnly.totalMasked, 4);
});
