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

test('v0.9.1 Privacy Shield tags readable base64_text reason and supports per-item allowValues', () => {
  const b64Phrase = Buffer.from('Connection timeout retrying payment worker 3', 'utf8').toString('base64');
  const fakeKey = 'sk_' + 'live_51NxYzAbCdEfGhIjKlMnOpQrStUvWx';
  const logLine = `msg="${b64Phrase}" api="${fakeKey}"`;

  // By default (fail-closed), BOTH are masked, and base64 phrase carries clear ruleId = base64_text
  const res1 = mask(logLine);
  assert.ok(!res1.maskedText.includes(b64Phrase));
  assert.ok(!res1.maskedText.includes(fakeKey));
  const b64Item = res1.items.find((i) => i.original === b64Phrase);
  assert.ok(b64Item, 'b64 item must appear in items list');
  assert.equal(b64Item.ruleId, 'base64_text');
  assert.equal(b64Item.allowed, false);

  // User reviews locally and allows the safe base64 log phrase while keeping API key strictly masked
  const res2 = mask(logLine, { allowValues: [b64Phrase] });
  assert.ok(res2.maskedText.includes(b64Phrase), 'allowed value must stay visible');
  assert.ok(!res2.maskedText.includes(fakeKey), 'real API key must stay masked');
  assert.equal(res2.stats.allowedCount, 1);
  assert.equal(res2.stats.totalMasked, 1);
});

test('v0.9.2 Privacy Shield catches UK/RU phones, IPv6, ФИО, address, DOB, SNILS/passport & medical context', () => {
  const sample = [
    'UK: +44 7700 900123',
    'RU1: 8 (999) 000-00-00',
    'RU2: 79990000000',
    'IPv6: 2001:0db8:85a3:0000:0000:8a2e:0370:7334 and fe80::1ff:fe23:4567:890a',
    'Пациент: Иванов Иван Иванович',
    'Дата рождения: 12.05.1990',
    'СНИЛС: 123-456-789 01, паспорт 4512 123456',
    'Адрес: г. Москва, ул. Ленина, д. 10, кв. 5',
    'Диагноз: J06.9 Острая респираторная инфекция',
  ].join('\n');

  const res = mask(sample);
  for (const leak of [
    '+44 7700 900123',
    '8 (999) 000-00-00',
    '79990000000',
    '2001:0db8:85a3:0000:0000:8a2e:0370:7334',
    'fe80::1ff:fe23:4567:890a',
    'Иванов Иван Иванович',
    '12.05.1990',
    '123-456-789 01',
    '4512 123456',
    'ул. Ленина, д. 10, кв. 5',
    'Острая респираторная инфекция',
  ]) {
    assert.ok(!res.maskedText.includes(leak), `Must mask: ${leak}\nGot:\n${res.maskedText}`);
  }

  const back = unmask(res.maskedText, res.vault);
  assert.equal(back.restoredText, sample);
});
